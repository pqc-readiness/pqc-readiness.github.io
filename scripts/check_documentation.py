"""Detect meaningful changes in the official pages that the catalog cites.

Each page is compared with an accepted baseline in monitoring/snapshots/. The script never edits
service records: a person reviews each change, updates the record if needed, and then accepts the
new baseline with --accept.

Baselines hold a hash, heading and short excerpt per text block, not a copy of the page. Fetched
pages are only ever parsed as text.
"""

from __future__ import annotations

import argparse
import hashlib
import json
import os
import random
import re
import sys
import time
import unicodedata
from collections import Counter
from collections.abc import Callable
from dataclasses import asdict, dataclass, field
from datetime import datetime, timezone
from email.utils import parsedate_to_datetime
from itertools import takewhile
from pathlib import Path
from typing import Any
from urllib.parse import urljoin, urlsplit

import requests
from bs4 import BeautifulSoup, Comment, NavigableString, Tag

from catalog_lib import CATALOG_DIR, ROOT, load_and_validate, official_source_problem

SNAPSHOT_DIR = ROOT / "monitoring" / "snapshots"
REPORT_DIR = ROOT / "reports"
EXTRACTOR_VERSION = 2  # Bump when normalization changes; older baselines are then replaced.

DEFAULT_USER_AGENT = "pqc-readiness-monitor/1.0 (documentation change monitor)"
TIMEOUT = (10, 30)
MAX_ATTEMPTS = 4
MAX_WAIT_SECONDS = 60.0
MAX_REDIRECTS = 5
MAX_BYTES = 5 * 1024 * 1024
HOST_DELAY_SECONDS = 1.0
RECHECK_SECONDS = 30.0
RETRY_STATUSES = {429, 500, 502, 503, 504}
EXCERPT_LENGTH = 100
DIFF_LIMIT = 10

HEADINGS = {"h1", "h2", "h3", "h4", "h5", "h6"}
BLOCKS = HEADINGS | {"p", "li", "tr", "pre", "blockquote", "dt", "dd", "figcaption", "summary"}
CONTAINERS = {"div", "section", "span", "time"}  # Used only for text outside any block element, such as bylines.
# <aside> stays: Cloudflare and Google put notes in it, and one of them is the only page text that calls a
# feature generally available. Hidden tab panels stay too, because Microsoft hides all but the first tab.
REMOVED_ELEMENTS = [
    "script", "style", "noscript", "template", "nav", "header", "footer", "form", "button", "svg", "iframe",
    "[hidden]:not([role=tabpanel])", "[role=navigation]", "[role=banner]", "[role=contentinfo]",
    "#ms--in-this-article", "#ms--additional-resources", ".feedback-section", ".page-metadata", ".contributors",
]  # fmt: skip
# Whole blocks that carry dates or page furniture rather than content.
_DATE = r"((jan|feb|mar|apr|may|jun|jul|aug|sep|oct|nov|dec)[a-z]* \d{1,2},? \d{4}|\d{1,2} [a-z]{3,9} \d{4}|\d{1,4}[/-]\d{1,2}[/-]\d{1,4})"
NOISE = re.compile(
    rf"^((last |page )?(updated|modified|reviewed|published|posted)( on)?:?( {_DATE})?( utc)?\.?|{_DATE}|version \d+(\.\d+)*"
    r"|\d+ (min|minutes?) (to )?read|feedback|in this article|additional resources|was this page helpful\??|yes|no|share"
    r"|[\d,.]+k? (views?|likes?|comments?|replies)|(views?|likes?|comments?):? [\d,.]+k?)$",
    re.IGNORECASE,
)
RELEVANT = re.compile(
    r"quantum|\bpqc?\b|ml-?kem|ml-?dsa|slh-?dsa|kyber|dilithium|hybrid key|key[- ]exchange|supported groups?|x25519|secp\d|prime256"
    r"|\btls ?v?1[._]\d|cipher suites?|oct-hsm|diffie|\bdh ?group|\becp\d|\bike(v2)?\b|wireguard|mutual (tls|transport)|\bmtls\b"
    r"|aes-?(128|192|256)|channel encryption",
    re.IGNORECASE,
)


@dataclass(frozen=True)
class Source:
    url: str
    title: str
    services: tuple[str, ...]


@dataclass
class FetchResult:
    status: str  # ok | not_modified | failed
    html: str = ""
    final_url: str = ""
    etag: str | None = None
    last_modified: str | None = None
    reason: str = ""
    detail: str = ""


@dataclass
class Finding:
    url: str
    title: str
    services: list[str]
    outcome: str  # unchanged | changed | no_baseline | failed
    fingerprint: str = ""
    added: list[dict[str, str]] = field(default_factory=list)
    removed: list[dict[str, str]] = field(default_factory=list)
    added_total: int = 0
    removed_total: int = 0
    other_changes: int = 0
    redirected_to: str = ""
    reason: str = ""
    detail: str = ""
    confirmed: bool = False  # A missing or moved page was still missing or moved on a second look.

    @property
    def problem(self) -> str:
        """What a person must look at: changed, missing, moved, or nothing. Timeouts and blocks say nothing about the page."""
        if self.outcome == "changed":
            return "changed"
        if self.confirmed and self.outcome == "failed" and self.reason == "missing":
            return "missing"
        return "moved" if self.confirmed and self.redirected_to else ""


def collect_sources(records: list[dict[str, Any]]) -> list[Source]:
    """One source per URL, listing every service that cites it."""
    services: dict[str, set[str]] = {}
    titles: dict[str, str] = {}
    for record in records:
        for item in record["evidence"]:
            services.setdefault(item["url"], set()).add(f"{record['service']['provider']}/{record['service']['id']}")
            titles.setdefault(item["url"], item["title"])
    return [Source(url, titles[url], tuple(sorted(services[url]))) for url in sorted(services)]


# --- Fetching ---


def retry_after_seconds(value: str | None) -> float | None:
    if not value:
        return None
    if value.strip().isdigit():
        return float(value)
    try:
        when = parsedate_to_datetime(value)
    except (TypeError, ValueError):
        return None
    if when.tzinfo is None:
        when = when.replace(tzinfo=timezone.utc)
    return max(0.0, (when - datetime.now(timezone.utc)).total_seconds())


class Fetcher:
    def __init__(
        self,
        session: requests.Session | None = None,
        sleep: Callable[[float], None] = time.sleep,
        clock: Callable[[], float] = time.monotonic,
        user_agent: str | None = None,
    ) -> None:
        self.session = session or requests.Session()
        self.sleep = sleep
        self.clock = clock
        self.user_agent = user_agent or os.environ.get("MONITOR_USER_AGENT") or DEFAULT_USER_AGENT
        self._last_request: dict[str, float] = {}

    def fetch(self, url: str, etag: str | None = None, last_modified: str | None = None) -> FetchResult:
        headers = {"User-Agent": self.user_agent, "Accept": "text/html", "Accept-Language": "en-US"}
        if etag:
            headers["If-None-Match"] = etag
        if last_modified:
            headers["If-Modified-Since"] = last_modified

        result = FetchResult("failed", reason="network_error")
        for attempt in range(MAX_ATTEMPTS):
            wait: float | None = None
            try:
                result, wait = self._attempt(url, headers)
            except requests.Timeout:
                result = FetchResult("failed", reason="timeout", detail="The request timed out.")
            except requests.RequestException as exc:
                result = FetchResult("failed", reason="network_error", detail=type(exc).__name__)
            else:
                if wait is None:
                    return result
            if attempt == MAX_ATTEMPTS - 1:
                break
            delay = max(wait or 0.0, 2.0**attempt + random.uniform(0, 1))
            if delay > MAX_WAIT_SECONDS:
                break  # The server asked for a long pause. Respect it and leave this page for the next run.
            self.sleep(delay)
        return result

    def _pace(self, host: str) -> None:
        last = self._last_request.get(host)
        if last is not None and (remaining := HOST_DELAY_SECONDS - (self.clock() - last)) > 0:
            self.sleep(remaining)
        self._last_request[host] = self.clock()

    def _attempt(self, url: str, headers: dict[str, str]) -> tuple[FetchResult, float | None]:
        """Return a result and, only when a retry is worthwhile, the minimum wait in seconds."""
        current = url
        for _ in range(MAX_REDIRECTS + 1):
            if problem := official_source_problem(current):
                return FetchResult("failed", reason="unsafe_redirect", detail=f"Redirect target {problem}."), None
            self._pace(urlsplit(current).hostname or "")
            with self.session.get(
                current, headers=headers, timeout=TIMEOUT, allow_redirects=False, stream=True
            ) as response:
                code = response.status_code
                if code in {301, 302, 303, 307, 308} and response.headers.get("Location"):
                    current = urljoin(current, response.headers["Location"])
                    continue
                if code == 304:
                    return FetchResult("not_modified", final_url=current), None
                if code in RETRY_STATUSES:
                    reason = "rate_limited" if code == 429 else "server_error"
                    wait = retry_after_seconds(response.headers.get("Retry-After")) or 0.0
                    return FetchResult("failed", reason=reason, detail=f"HTTP {code}"), wait
                if code != 200:
                    reason = {401: "blocked", 403: "blocked", 404: "missing", 410: "missing"}.get(code, "http_error")
                    return FetchResult("failed", reason=reason, detail=f"HTTP {code}"), None
                if "html" not in response.headers.get("Content-Type", "").lower():
                    return FetchResult("failed", reason="not_html", detail="The response is not an HTML page."), None
                body = bytearray()
                for chunk in response.iter_content(64 * 1024):
                    body += chunk
                    if len(body) > MAX_BYTES:
                        return FetchResult("failed", reason="too_large", detail="The page exceeds the size limit."), None
                return (
                    FetchResult(
                        "ok",
                        html=body.decode("utf-8", errors="replace"),
                        final_url=current,
                        etag=response.headers.get("ETag"),
                        last_modified=response.headers.get("Last-Modified"),
                    ),
                    None,
                )
        return FetchResult("failed", reason="too_many_redirects", detail=f"More than {MAX_REDIRECTS} redirects."), None


# --- Normalizing ---


def clean_text(text: str) -> str:
    text = unicodedata.normalize("NFKC", text)
    text = "".join(c for c in text if c.isspace() or unicodedata.category(c)[0] != "C")
    return re.sub(r"\s+", " ", text).strip()


def block_hash(text: str) -> str:
    """Hash words and symbols only, so spacing, case and quote style do not matter."""
    text = text.casefold().translate(str.maketrans({"’": "'", "‘": "'", "“": '"', "”": '"', "–": "-", "—": "-"}))
    return hashlib.sha256(re.sub(r"\s+", "", text).encode("utf-8")).hexdigest()[:32]


def shorten(text: str, limit: int = EXCERPT_LENGTH) -> str:
    return text if len(text) <= limit else text[: limit - 1].rstrip() + "…"


SLIVER = 10  # an <article> with less than a tenth of the text in <main> is a widget


def content_root(soup: BeautifulSoup) -> Tag:
    # AWS pages keep their text in #main-col-body and use div.content for small widgets.
    main = max((len(tag.get_text()) for tag in soup.select("main")), default=0)
    for selector in ("#main-col-body", "div.content", "article", "main", "body"):
        if candidates := soup.select(selector):
            root = max(candidates, key=lambda tag: len(tag.get_text()))
            # Akamai marks only the author's bio as an article. A sliver of the page is not its content.
            if selector != "article" or len(root.get_text()) * SLIVER >= main:
                return root
    return soup


def extract_blocks(html: str) -> list[dict[str, Any]]:
    """Split a page into normalized text blocks, without navigation, footers or dates."""
    soup = BeautifulSoup(html, "html.parser")
    root = content_root(soup)
    # Collect first: removing an element also invalidates the ones nested inside it.
    for element in root.select(", ".join(REMOVED_ELEMENTS)):
        element.extract()

    pieces: dict[int, list[str]] = {}
    order: list[Tag] = []
    for node in root.descendants:
        if not isinstance(node, NavigableString) or isinstance(node, Comment):
            continue
        inside = list(takewhile(lambda parent: parent is not root, node.parents))
        owner = next((p for p in inside if p.name in BLOCKS), None) or next((p for p in inside if p.name in CONTAINERS), root)
        if id(owner) not in pieces:
            pieces[id(owner)] = []
            order.append(owner)
        pieces[id(owner)].append(str(node))

    blocks: list[dict[str, Any]] = []
    heading = ""
    for owner in order:
        text = clean_text(" ".join(pieces[id(owner)]))
        if not text or NOISE.match(text):
            continue
        if owner.name in HEADINGS:
            heading = text
        blocks.append(
            {
                "heading": shorten(heading),
                "hash": block_hash(text),
                "relevant": bool(RELEVANT.search(text) or RELEVANT.search(heading)),
                "text": text,
            }
        )
    return blocks


# --- Baselines and comparison ---


def snapshot_path(url: str, directory: Path = SNAPSHOT_DIR) -> Path:
    slug = re.sub(r"[^a-z0-9]+", "-", urlsplit(url).path.lower()).strip("-")[-60:].strip("-")
    return directory / f"{slug}-{hashlib.sha256(url.encode()).hexdigest()[:8]}.json"


def load_snapshot(url: str, directory: Path = SNAPSHOT_DIR) -> dict[str, Any] | None:
    path = snapshot_path(url, directory)
    if not path.is_file():
        return None
    snapshot = json.loads(path.read_text(encoding="utf-8"))
    return snapshot if snapshot.get("extractor_version") == EXTRACTOR_VERSION and snapshot.get("url") == url else None


def make_snapshot(source: Source, fetched: FetchResult, blocks: list[dict[str, Any]]) -> dict[str, Any]:
    return {
        "extractor_version": EXTRACTOR_VERSION,
        "url": source.url,
        "retrieved_on": datetime.now(timezone.utc).date().isoformat(),
        "etag": fetched.etag,
        "last_modified": fetched.last_modified,
        "blocks": [
            {
                "heading": block["heading"],
                "hash": block["hash"],
                "relevant": block["relevant"],
                # Excerpts are kept only where a reviewer needs to recognise a removed block.
                **({"excerpt": shorten(block["text"])} if block["relevant"] else {}),
            }
            for block in blocks
        ],
    }


def save_snapshot(snapshot: dict[str, Any], directory: Path = SNAPSHOT_DIR) -> None:
    directory.mkdir(parents=True, exist_ok=True)
    text = json.dumps(snapshot, indent=1, ensure_ascii=False, sort_keys=True) + "\n"
    snapshot_path(snapshot["url"], directory).write_bytes(text.encode("utf-8"))


def _only_in(blocks: list[dict[str, Any]], other: list[dict[str, Any]]) -> list[dict[str, Any]]:
    """Blocks missing from `other`, respecting repeats and ignoring order."""
    remaining = Counter(block["hash"] for block in other)
    result = []
    for block in blocks:
        if remaining[block["hash"]] > 0:
            remaining[block["hash"]] -= 1
        else:
            result.append(block)
    return result


def compare(snapshot: dict[str, Any], blocks: list[dict[str, Any]]) -> dict[str, Any]:
    added = _only_in(blocks, snapshot["blocks"])
    removed = _only_in(snapshot["blocks"], blocks)
    key_added = [block for block in added if block["relevant"]]
    key_removed = [block for block in removed if block["relevant"]]
    fingerprint = ""
    if key_added or key_removed:
        parts = [snapshot["url"], *sorted("+" + b["hash"] for b in key_added), *sorted("-" + b["hash"] for b in key_removed)]
        fingerprint = hashlib.sha256("\n".join(parts).encode()).hexdigest()[:16]
    return {
        "fingerprint": fingerprint,
        "added": [{"heading": b["heading"], "excerpt": shorten(b["text"], 200)} for b in key_added[:DIFF_LIMIT]],
        "removed": [{"heading": b["heading"], "excerpt": b["excerpt"]} for b in key_removed[:DIFF_LIMIT]],
        "added_total": len(key_added),
        "removed_total": len(key_removed),
        "other_changes": len(added) + len(removed) - len(key_added) - len(key_removed),
    }


def check_source(source: Source, fetcher: Fetcher, directory: Path = SNAPSHOT_DIR, accept: bool = False) -> Finding:
    finding = Finding(source.url, source.title, list(source.services), "unchanged")
    snapshot = load_snapshot(source.url, directory)
    fetched = fetcher.fetch(
        source.url, snapshot["etag"] if snapshot else None, snapshot["last_modified"] if snapshot else None
    )
    if fetched.status == "failed":
        finding.outcome, finding.reason, finding.detail = "failed", fetched.reason, fetched.detail
        return finding
    if urlsplit(fetched.final_url).path.rstrip("/") != urlsplit(source.url).path.rstrip("/"):
        finding.redirected_to = fetched.final_url
    if fetched.status == "not_modified":
        return finding

    blocks = extract_blocks(fetched.html)
    if sum(len(block["text"]) for block in blocks) < 200:
        finding.outcome, finding.reason = "failed", "no_content"
        finding.detail = "The page has too little readable text to compare."
        return finding
    if snapshot is None:
        finding.outcome = "no_baseline"
    else:
        for key, value in compare(snapshot, blocks).items():
            setattr(finding, key, value)
        finding.outcome = "changed" if finding.fingerprint else "unchanged"
    if accept:
        save_snapshot(make_snapshot(source, fetched, blocks), directory)
    return finding


def confirm_problems(findings: list[Finding], fetcher: Fetcher, pause: float = RECHECK_SECONDS) -> None:
    """Look again at missing and moved pages, because a site can answer wrongly for a moment."""
    doubtful = [finding for finding in findings if finding.reason == "missing" or finding.redirected_to]
    if doubtful:
        fetcher.sleep(pause)
    for finding in doubtful:
        again = fetcher.fetch(finding.url)
        finding.confirmed = again.reason == "missing" if finding.reason == "missing" else again.final_url == finding.redirected_to


# --- Reporting ---


def fenced(text: str) -> str:
    """Make page text safe inside a code fence, where Markdown, HTML and @mentions are inert."""
    return clean_text(text).replace("`", "'")


def inline(text: str) -> str:
    """Make short text safe in a Markdown line."""
    return re.sub(r"([\\`*_{}\[\]<>#|@!])", r"\\\1", clean_text(text))


def render_diff(finding: Finding) -> str:
    lines = ["```diff"]
    for sign, entries, total in (
        ("-", finding.removed, finding.removed_total),
        ("+", finding.added, finding.added_total),
    ):
        for entry in entries:
            lines.append(f"{sign} [{fenced(entry['heading'])}] {fenced(entry['excerpt'])}")
        if total > len(entries):
            lines.append(f"  ({total - len(entries)} more not shown)")
    return "\n".join([*lines, "```"])


def render_report(findings: list[Finding]) -> str:
    groups = {name: [f for f in findings if f.outcome == name and f.problem != "missing"] for name in ("changed", "failed", "no_baseline", "unchanged")}
    lines = [
        "# Documentation change report",
        "",
        f"Checked {len(findings)} sources: {len(groups['changed'])} changed, {len(groups['unchanged'])} unchanged, "
        f"{sum(f.problem == 'missing' for f in findings)} missing, {len(groups['failed'])} could not be checked, {len(groups['no_baseline'])} without a baseline.",
        "",
        "No service status was modified. A person must review each change.",
    ]
    if gone := [f for f in findings if f.problem == "missing"]:
        lines += ["", "## Missing: needs review", "", "These pages answered twice that they no longer exist.", ""]
        lines += [f"- {inline(f.title)}: <{f.url}> (used by {', '.join(f.services)})" for f in gone]
    if groups["changed"]:
        lines += ["", "## Changed: needs review"]
        for f in groups["changed"]:
            lines += ["", f"### {inline(f.title)}", "", f"- Source: <{f.url}>", f"- Services: {', '.join(f.services)}"]
            if f.other_changes:
                lines.append(f"- Other text changes not related to cryptography: {f.other_changes}")
            lines += ["", render_diff(f)]
    if groups["failed"]:
        lines += ["", "## Could not be checked", "", "These are not documentation changes. Check them by hand.", ""]
        lines += [f"- {inline(f.title)} ({f.reason}: {inline(f.detail)}): <{f.url}>" for f in groups["failed"]]
    if groups["no_baseline"]:
        lines += ["", "## No baseline yet", "", "Review the page, then run the script with `--accept`.", ""]
        lines += [f"- {inline(f.title)}: <{f.url}>" for f in groups["no_baseline"]]
    if moved := [f for f in findings if f.redirected_to]:
        lines += ["", "## Moved", "", "Update the catalog URL after checking the new page.", ""]
        lines += [f"- <{f.url}> now redirects to <{f.redirected_to}>" for f in moved]
    return "\n".join(lines) + "\n"


def main(argv: list[str] | None = None) -> int:
    parser = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    parser.add_argument("--accept", action="store_true", help="save the current pages as the new accepted baseline")
    parser.add_argument("--url", action="append", help="only check this catalog URL (repeatable)")
    parser.add_argument("--service", action="append", help="only check sources cited by this service id (repeatable)")
    parser.add_argument("--catalog", type=Path, default=CATALOG_DIR)
    parser.add_argument("--snapshots", type=Path, default=SNAPSHOT_DIR)
    parser.add_argument("--reports", type=Path, default=REPORT_DIR)
    args = parser.parse_args(argv)

    loaded = load_and_validate(args.catalog)
    if loaded.issues:
        for issue in loaded.issues:
            print(f"ERROR {issue}", file=sys.stderr)
        return 1
    sources = [
        source
        for source in collect_sources(list(loaded.records.values()))
        if (not args.url or source.url in args.url) and (not args.service or set(args.service) & {name.rsplit("/", 1)[-1] for name in source.services})
    ]
    if not sources:
        print("ERROR no catalog source matches the given filters", file=sys.stderr)
        return 1

    fetcher = Fetcher()
    findings = []
    for source in sources:
        finding = check_source(source, fetcher, args.snapshots, args.accept)
        print(f"{finding.outcome:12} {source.url}" + (f" ({finding.reason} {finding.detail})" if finding.reason else ""))
        findings.append(finding)
    confirm_problems(findings, fetcher)

    args.reports.mkdir(parents=True, exist_ok=True)
    (args.reports / "report.md").write_text(render_report(findings), encoding="utf-8")
    (args.reports / "report.json").write_text(
        json.dumps({"findings": [asdict(f) for f in findings]}, indent=2, ensure_ascii=False) + "\n", encoding="utf-8"
    )
    # Individual failures are reported, not fatal. If nothing could be checked, the run itself failed.
    return 1 if all(f.outcome == "failed" for f in findings) else 0


if __name__ == "__main__":
    sys.exit(main())
