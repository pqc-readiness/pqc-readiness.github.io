"""Documentation monitoring, using a fake HTTP session."""

import hashlib
import json

import pytest
import requests

import check_documentation as docs
from catalog_lib import CATALOG_DIR

URL = "https://learn.microsoft.com/en-us/azure/example"
SOURCE = docs.Source(URL, "Example page", ("azure/azure-example",))
FILLER = "This page describes how the example service works in enough detail to be compared. " * 4

PAGE = """<html><head><title>x</title><script>var a={n};</script></head><body>
<nav>Menu {n}</nav><header>Banner {n}</header>
<main><div class="content"><h1>Example TLS</h1><p>{date}</p><p>""" + FILLER + """</p>
<h2>Key exchange</h2><p>{claim}</p><table><tr><td>Client</td><td>Uses TLS 1.3</td></tr></table>
<h2>Billing</h2><p>{billing}</p></div></main>
<footer>Footer {n}</footer><img src="https://t.example/p?{n}"></body></html>"""


def page(n=1, claim="Hybrid key exchange is not mentioned.", billing="Costs vary.", date="Last updated on 01/02/2026"):
    return PAGE.format(n=n, claim=claim, billing=billing, date=date)


class FakeResponse:
    def __init__(self, status=200, body="", headers=None):
        self.status_code = status
        self.headers = {"Content-Type": "text/html; charset=utf-8", **(headers or {})}
        self._body = body.encode()

    def iter_content(self, size):
        yield from (self._body[i : i + size] for i in range(0, len(self._body), size))

    def __enter__(self):
        return self

    def __exit__(self, *_args):
        return False


class FakeSession:
    """Replays a list of responses or exceptions; the last one repeats."""

    def __init__(self, *replies):
        self.replies = list(replies)
        self.calls = []

    def get(self, url, **kwargs):
        self.calls.append((url, kwargs))
        reply = self.replies.pop(0) if len(self.replies) > 1 else self.replies[0]
        if isinstance(reply, Exception):
            raise reply
        return reply


def fetcher(*replies):
    session, sleeps = FakeSession(*replies), []
    result = docs.Fetcher(session=session, sleep=sleeps.append, clock=lambda: 0.0)
    result.test_session, result.test_sleeps = session, sleeps
    return result


def run(tmp_path, *replies, accept=False):
    return docs.check_source(SOURCE, fetcher(*replies), tmp_path, accept)


@pytest.fixture
def baseline(tmp_path):
    finding = run(tmp_path, FakeResponse(body=page(), headers={"ETag": '"v1"', "Last-Modified": "Fri, 02 Jan 2026 00:00:00 GMT"}), accept=True)
    assert finding.outcome == "no_baseline"
    return tmp_path


# --- Change detection ---


def test_identical_page_is_unchanged(baseline):
    assert run(baseline, FakeResponse(body=page())).outcome == "unchanged"


def test_page_furniture_dates_and_formatting_do_not_count(baseline):
    html = page(n=99, date="Last updated on 12/31/2026").replace("<h2>", "\n\n<h2 class='new' id='z'>").replace("Uses TLS 1.3", "<b>uses</b>&nbsp; TLS   1.3")
    finding = run(baseline, FakeResponse(body=html))
    assert (finding.outcome, finding.other_changes) == ("unchanged", 0)


@pytest.mark.parametrize("text", ["Updated Nov 10, 2026", "Nov 06, 2026", "3 MIN READ", "Version 2.0", "1.2K Views", "12 likes"])
def test_byline_text_outside_paragraphs_is_ignored(text):
    html = f"<body><div><div>{text}</div><p>Hybrid key exchange.</p></div></body>"
    assert [b["text"] for b in docs.extract_blocks(html)] == ["Hybrid key exchange."]


def test_reordered_sections_are_unchanged(baseline):
    first, second = "<h2>Key exchange</h2><p>Hybrid key exchange is not mentioned.</p>", "<h2>Billing</h2><p>Costs vary.</p>"
    html = page().replace(first, "").replace(second, second + first)
    assert run(baseline, FakeResponse(body=html)).outcome == "unchanged"


def test_meaningful_change_is_reported_with_a_diff(baseline):
    finding = run(baseline, FakeResponse(body=page(claim="Hybrid key exchange uses X25519MLKEM768.")))
    assert finding.outcome == "changed"
    assert finding.services == ["azure/azure-example"]
    assert finding.added == [{"heading": "Key exchange", "excerpt": "Hybrid key exchange uses X25519MLKEM768."}]
    assert finding.removed == [{"heading": "Key exchange", "excerpt": "Hybrid key exchange is not mentioned."}]
    report = docs.render_report([finding])
    assert "+ [Key exchange] Hybrid key exchange uses X25519MLKEM768." in report
    assert URL in report and "azure-example" in report


def test_unrelated_text_change_is_counted_but_not_raised(baseline):
    finding = run(baseline, FakeResponse(body=page(billing="Costs vary by region.")))
    assert (finding.outcome, finding.other_changes) == ("unchanged", 2)


def test_fingerprint_is_stable_and_specific(baseline):
    a1, a2, b = (run(baseline, FakeResponse(body=page(claim=c))) for c in ("Uses ML-KEM.", "Uses ML-KEM.", "Uses ML-DSA."))
    assert a1.fingerprint == a2.fingerprint != b.fingerprint


def test_checking_never_writes_without_accept(baseline):
    before = {p.name: p.read_bytes() for p in baseline.iterdir()}
    run(baseline, FakeResponse(body=page(claim="Uses ML-KEM.")))
    assert {p.name: p.read_bytes() for p in baseline.iterdir()} == before
    run(baseline, FakeResponse(body=page(claim="Uses ML-KEM.")), accept=True)
    assert run(baseline, FakeResponse(body=page(claim="Uses ML-KEM."))).outcome == "unchanged"


def test_snapshot_keeps_excerpts_not_the_page(baseline):
    text = next(baseline.iterdir()).read_text(encoding="utf-8")
    assert FILLER.strip() not in text
    assert all(len(b.get("excerpt", "")) <= docs.EXCERPT_LENGTH for b in json.loads(text)["blocks"])


# --- HTTP behavior ---


def test_conditional_request_and_304(baseline):
    f = fetcher(FakeResponse(304))
    assert docs.check_source(SOURCE, f, baseline).outcome == "unchanged"
    headers = f.test_session.calls[0][1]["headers"]
    assert headers["If-None-Match"] == '"v1"'
    assert headers["If-Modified-Since"] == "Fri, 02 Jan 2026 00:00:00 GMT"
    assert "pqc-readiness-monitor" in headers["User-Agent"]
    assert f.test_session.calls[0][1]["timeout"] == docs.TIMEOUT


@pytest.mark.parametrize(
    ("reply", "reason", "attempts"),
    [
        (FakeResponse(404), "missing", 1),
        (FakeResponse(410), "missing", 1),
        (FakeResponse(403), "blocked", 1),
        (FakeResponse(500), "server_error", docs.MAX_ATTEMPTS),
        (FakeResponse(429), "rate_limited", docs.MAX_ATTEMPTS),
        (requests.ConnectionError("down"), "network_error", docs.MAX_ATTEMPTS),
        (requests.Timeout("slow"), "timeout", docs.MAX_ATTEMPTS),
        (FakeResponse(200, "{}", {"Content-Type": "application/json"}), "not_html", 1),
        (FakeResponse(200, "<body><p>Sign in</p></body>"), "no_content", 1),
    ],
)
def test_failures_are_never_changes(baseline, reply, reason, attempts):
    f = fetcher(reply)
    finding = docs.check_source(SOURCE, f, baseline, accept=True)
    assert (finding.outcome, finding.reason, finding.fingerprint) == ("failed", reason, "")
    assert len(f.test_session.calls) == attempts
    assert run(baseline, FakeResponse(body=page())).outcome == "unchanged"  # the baseline survived


def test_backoff_grows_and_recovers():
    f = fetcher(FakeResponse(503), FakeResponse(503), FakeResponse(body=page()))
    assert f.fetch(URL).status == "ok"
    waits = [s for s in f.test_sleeps if s != docs.HOST_DELAY_SECONDS]
    assert len(waits) == 2 and 1 <= waits[0] <= 2 <= waits[1] <= 3


def test_retry_after_is_respected():
    f = fetcher(FakeResponse(429, headers={"Retry-After": "7"}), FakeResponse(body=page()))
    assert f.fetch(URL).status == "ok"
    assert 7 in f.test_sleeps
    f = fetcher(FakeResponse(429, headers={"Retry-After": "3600"}))
    assert f.fetch(URL).reason == "rate_limited"
    assert len(f.test_session.calls) == 1


def test_same_host_requests_are_spaced():
    f = fetcher(FakeResponse(body=page()))
    f.fetch(URL)
    f.fetch(URL + "/2")
    assert f.test_sleeps == [docs.HOST_DELAY_SECONDS]


def test_redirect_within_official_sources_is_followed_and_reported(baseline):
    target = "https://learn.microsoft.com/en-us/azure/moved"
    finding = run(baseline, FakeResponse(301, headers={"Location": "/en-us/azure/moved"}), FakeResponse(body=page()))
    assert (finding.outcome, finding.redirected_to) == ("unchanged", target)
    assert target in docs.render_report([finding])


@pytest.mark.parametrize("target", ["https://evil.example/", "http://learn.microsoft.com/x", "https://127.0.0.1/"])
def test_redirect_off_the_allowlist_is_refused(baseline, target):
    f = fetcher(FakeResponse(302, headers={"Location": target}))
    finding = docs.check_source(SOURCE, f, baseline)
    assert (finding.outcome, finding.reason) == ("failed", "unsafe_redirect")
    assert len(f.test_session.calls) == 1


def test_redirect_loop_and_oversized_page_stop():
    assert fetcher(FakeResponse(302, headers={"Location": URL})).fetch(URL).reason == "too_many_redirects"
    assert fetcher(FakeResponse(body="x" * (docs.MAX_BYTES + 1))).fetch(URL).reason == "too_large"


# --- Safety ---


def test_page_text_cannot_break_out_of_the_report(baseline):
    hostile = "ML-KEM ``` &lt;img src=x onerror=alert(1)&gt; @everyone <script>alert(1)</script>"
    finding = run(baseline, FakeResponse(body=page(claim=hostile)))
    diff = docs.render_diff(finding)
    assert diff.count("```") == 2
    assert "<script>" not in diff and "alert(1)</" not in diff


def test_command_never_modifies_catalog_records(tmp_path, monkeypatch):
    def digest():
        return {p: hashlib.sha256(p.read_bytes()).hexdigest() for p in CATALOG_DIR.rglob("*.yaml")}

    before = digest()
    replies = fetcher(FakeResponse(body=page(claim="Now supports ML-KEM.")))
    monkeypatch.setattr(docs, "Fetcher", lambda: replies)
    args = ["--service", "azure-front-door", "--snapshots", str(tmp_path / "s"), "--reports", str(tmp_path / "r")]
    assert docs.main([*args, "--accept"]) == 0
    replies.test_session.replies = [FakeResponse(body=page(claim="Now supports ML-DSA."))]
    assert docs.main(args) == 0
    report = json.loads((tmp_path / "r" / "report.json").read_text(encoding="utf-8"))
    assert {f["outcome"] for f in report["findings"]} == {"changed"}
    assert digest() == before


def test_command_fails_only_when_nothing_could_be_checked(tmp_path, monkeypatch):
    args = ["--service", "azure-front-door", "--snapshots", str(tmp_path / "s"), "--reports", str(tmp_path / "r")]
    some_fail, all_fail = fetcher(FakeResponse(404), FakeResponse(body=page())), fetcher(FakeResponse(404))
    monkeypatch.setattr(docs, "Fetcher", lambda: some_fail)
    assert docs.main(args) == 0
    monkeypatch.setattr(docs, "Fetcher", lambda: all_fail)
    assert docs.main(args) == 1


def test_shared_source_lists_every_service():
    records = [{"service": {"id": i, "provider": "aws"}, "evidence": [{"url": URL, "title": "t"}]} for i in ("b", "a")]
    assert docs.collect_sources(records) == [docs.Source(URL, "t", ("aws/a", "aws/b"))]


def test_aws_pages_are_read_from_their_own_container():
    html = "<body><div class='content'>Widget</div><div id='main-col-body'><h1>TLS</h1><p>Supports X25519MLKEM768.</p></div></body>"
    assert [b["text"] for b in docs.extract_blocks(html)] == ["TLS", "Supports X25519MLKEM768."]


def test_a_small_article_does_not_hide_the_page():
    bio = "<article><p>The author writes about TLS.</p></article>"
    body = "<h1>TLS</h1><p>Supports X25519MLKEM768.</p>" + "<p>More about hybrid key exchange.</p>" * 20
    texts = [b["text"] for b in docs.extract_blocks(f"<body><main>{body}{bio}</main></body>")]
    assert "Supports X25519MLKEM768." in texts
    # An article that holds the page's text still wins over the menus around it.
    texts = [b["text"] for b in docs.extract_blocks(f"<body><main><p>Menu for TLS.</p><article>{body}</article></main></body>")]
    assert "Supports X25519MLKEM768." in texts and "Menu for TLS." not in texts


def test_notes_and_hidden_tabs_are_read_and_menus_are_not():
    html = page().replace("Costs vary.</p>", '''Costs vary.</p><aside aria-label="Note"><p>Hybrid key exchange is generally available.</p></aside>
        <section role="tabpanel" hidden><p>Set the minimum to TLS 1.2 with the CLI.</p></section>
        <div hidden><p>Hidden TLS 1.2 template.</p></div><nav><p>Menu for TLS 1.2</p></nav>''')
    texts = " ".join(block["text"] for block in docs.extract_blocks(html))
    assert "generally available" in texts and "with the CLI" in texts
    assert "template" not in texts and "Menu" not in texts


def confirm(first, *replies):
    fetch = fetcher(*replies)
    docs.confirm_problems([first], fetch)
    return first.problem, fetch.test_sleeps


def test_missing_and_moved_pages_need_a_second_look():
    url = "https://learn.microsoft.com/en-us/x"
    gone = lambda: docs.Finding(url, "Page", ["azure/a"], "failed", reason="missing")  # noqa: E731
    assert gone().problem == ""
    problem, sleeps = confirm(gone(), FakeResponse(404))
    assert problem == "missing" and sleeps[0] == docs.RECHECK_SECONDS
    assert confirm(gone(), FakeResponse(body=page()))[0] == ""

    target = "https://learn.microsoft.com/en-us/y"
    moved = lambda: docs.Finding(url, "Page", ["azure/a"], "unchanged", redirected_to=target)  # noqa: E731
    assert confirm(moved(), FakeResponse(301, headers={"Location": target}), FakeResponse(body=page()))[0] == "moved"
    assert confirm(moved(), FakeResponse(body=page()))[0] == ""


def test_a_timeout_is_never_a_problem():
    for reason in ("timeout", "blocked", "server_error", "rate_limited", "no_content"):
        finding = docs.Finding("https://learn.microsoft.com/en-us/x", "Page", ["azure/a"], "failed", reason=reason)
        assert confirm(finding) == ("", [])  # Not even asked again.


def test_every_cited_page_has_a_baseline_and_no_baseline_is_left_over():
    urls = {source.url for source in docs.collect_sources(list(docs.load_and_validate(docs.CATALOG_DIR).records.values()))}
    missing = [url for url in urls if docs.load_snapshot(url) is None]
    assert not missing, f"Read the page, then run check_documentation.py --accept --url for: {missing}"
    assert {path.name for path in docs.SNAPSHOT_DIR.glob("*.json")} == {docs.snapshot_path(url).name for url in urls}
