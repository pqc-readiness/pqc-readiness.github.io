"""Issue creation is idempotent and limited to real changes. GitHub is never contacted."""

import json

import report_changes as rc
from check_documentation import Finding


def finding(fingerprint="a" * 16, outcome="changed", url="https://learn.microsoft.com/en-us/x"):
    entry = [{"heading": "H", "excerpt": "Uses ML-KEM."}]
    return Finding(url, "Page", ["azure/azure-example"], outcome, fingerprint=fingerprint, added=entry, added_total=1)


class FakeGitHub:
    def __init__(self):
        self.issues, self.comments = [], []

    def __call__(self, args, stdin):
        if args[:2] == ["issue", "list"]:
            assert args[args.index("--label") + 1] == rc.LABEL
            return json.dumps(self.issues)
        if args[:2] == ["issue", "create"]:
            self.issues.append({"number": len(self.issues) + 1, "state": "OPEN", "title": args[args.index("--title") + 1], "body": stdin})
        elif args[:2] == ["issue", "edit"]:
            self.issues[int(args[2]) - 1].update(body=stdin, title=args[args.index("--title") + 1])
        elif args[:2] == ["issue", "comment"]:
            self.comments.append(args[2])
        return ""


def test_repeated_runs_do_not_duplicate():
    gh = FakeGitHub()
    assert rc.sync([finding()], gh)[0].startswith("created")
    assert rc.sync([finding()], gh)[0].startswith("skipped")
    assert len(gh.issues) == 1 and gh.comments == []


def test_new_content_updates_the_open_issue():
    gh = FakeGitHub()
    rc.sync([finding()], gh)
    assert rc.sync([finding("b" * 16)], gh)[0].startswith("updated #1")
    assert len(gh.issues) == 1 and "b" * 16 in gh.issues[0]["body"] and gh.comments == ["1"]


def test_closed_issue_suppresses_only_the_same_finding():
    gh = FakeGitHub()
    rc.sync([finding()], gh)
    gh.issues[0]["state"] = "CLOSED"
    assert rc.sync([finding()], gh)[0].startswith("skipped")
    assert rc.sync([finding("b" * 16)], gh)[0].startswith("created")


def test_failures_and_unchanged_pages_create_nothing():
    gh = FakeGitHub()
    assert rc.sync([finding(outcome="failed"), finding(outcome="unchanged"), finding(outcome="no_baseline")], gh) == []
    assert gh.issues == []


def test_body_names_service_source_and_diff():
    body = rc.issue_body(finding())
    for text in ("catalog/azure/azure-example.yaml", "https://learn.microsoft.com/en-us/x", "+ [H] Uses ML-KEM.", "No service status was modified"):
        assert text in body


def test_marker_in_page_text_is_not_trusted():
    gh = FakeGitHub()
    gh.issues.append({"number": 1, "state": "OPEN", "body": "text\n" + rc.issue_body(finding())})
    assert rc.sync([finding()], gh)[0].startswith("created")


def gone(**fields):
    return Finding("https://learn.microsoft.com/en-us/x", "Page", ["azure/azure-example"], **{"outcome": "failed", "reason": "missing", "confirmed": True, **fields})


def test_missing_pages_are_reported_once():
    gh = FakeGitHub()
    assert rc.sync([gone(confirmed=False)], gh) == []
    assert rc.sync([gone(reason="timeout")], gh) == []
    assert rc.sync([gone()], gh)[0].startswith("created")
    assert rc.sync([gone()], gh)[0].startswith("skipped")
    assert gh.issues[0]["title"] == "Cited page is missing: Page"
    assert "No service status was modified" in gh.issues[0]["body"]


def test_moved_pages_are_reported_once_per_target():
    def moved(target):
        return gone(outcome="unchanged", reason="", redirected_to=target)

    gh = FakeGitHub()
    assert rc.sync([moved("https://learn.microsoft.com/en-us/y?session=1")], gh)[0].startswith("created")
    assert rc.sync([moved("https://learn.microsoft.com/en-us/y?session=2")], gh)[0].startswith("skipped")
    assert rc.sync([moved("https://learn.microsoft.com/en-us/z")], gh)[0].startswith("updated")


def test_open_findings_leave_out_closed_issues_and_page_text():
    gh = FakeGitHub()
    rc.sync([finding(), gone().__class__(**{**gone().__dict__, "url": "https://learn.microsoft.com/en-us/gone"})], gh)
    assert [(item["number"], item["kind"]) for item in rc.open_findings(gh)] == [(1, "changed"), (2, "missing")]
    assert set(rc.open_findings(gh)[0]) == {"source", "number", "kind"}
    gh.issues[0]["state"] = "CLOSED"
    assert [item["number"] for item in rc.open_findings(gh)] == [2]
