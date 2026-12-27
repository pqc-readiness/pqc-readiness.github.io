"""Create or update one GitHub review issue per changed source, from reports/report.json.

Uses the GitHub CLI. Repeated runs with the same finding do nothing, because each issue starts with
a marker that identifies the source and the exact change.
"""

from __future__ import annotations

import argparse
import hashlib
import json
import re
import subprocess
import sys
from collections.abc import Callable
from pathlib import Path
from typing import Any

from check_documentation import REPORT_DIR, Finding, clean_text, render_diff

LABEL = "documentation-change"
MARKER = re.compile(r"\A<!-- pqc-monitor source=([0-9a-f]{16}) fingerprint=([0-9a-f]{16}) -->")

Runner = Callable[[list[str], str | None], str]


def run_gh(args: list[str], stdin: str | None = None) -> str:
    done = subprocess.run(["gh", *args], input=stdin, capture_output=True, text=True, encoding="utf-8", check=False)
    if done.returncode != 0:
        raise RuntimeError(f"gh {args[0]} {args[1]} failed: {done.stderr.strip()}")
    return done.stdout


def source_key(url: str) -> str:
    return hashlib.sha256(url.encode()).hexdigest()[:16]


def issue_title(finding: Finding) -> str:
    return f"Review documentation change: {clean_text(finding.title)}"[:200]


def issue_body(finding: Finding) -> str:
    services = "\n".join(f"- `catalog/{service}.yaml`" for service in finding.services)
    return f"""<!-- pqc-monitor source={source_key(finding.url)} fingerprint={finding.fingerprint} -->
A Microsoft page cited by the catalog has changed. **No service status was modified.** A person needs to review this.

**Source:** <{finding.url}>

**Affected records:**
{services}

**What changed** (short excerpts; read the page for full context):

{render_diff(finding)}

**To resolve**

- [ ] Read the current page.
- [ ] Update the affected records if the documented capability, status or scope changed.
- [ ] Update `last_checked`, and `last_verified` if you re-verified the claim.
- [ ] Accept the new baseline: `python scripts/check_documentation.py --accept --url "{finding.url}"`
- [ ] Open a pull request with the record and baseline changes.
"""


def existing_issues(gh: Runner) -> list[dict[str, Any]]:
    # Filtering by label matters: only people with triage access can add it, so an outsider cannot
    # suppress an alert by opening an issue that contains a copied marker.
    output = gh(
        ["issue", "list", "--label", LABEL, "--state", "all", "--limit", "500", "--json", "number,state,body"], None
    )
    issues = []
    for issue in json.loads(output):
        if match := MARKER.match(issue["body"] or ""):
            issues.append({**issue, "source": match.group(1), "fingerprint": match.group(2)})
    return issues


def sync(findings: list[Finding], gh: Runner = run_gh) -> list[str]:
    changed = [finding for finding in findings if finding.outcome == "changed"]
    if not changed:
        return []
    gh(["label", "create", LABEL, "--force", "--color", "B45309", "--description", "A cited Microsoft page changed"], None)
    issues = existing_issues(gh)
    actions = []
    for finding in changed:
        related = [issue for issue in issues if issue["source"] == source_key(finding.url)]
        if any(issue["fingerprint"] == finding.fingerprint for issue in related):
            actions.append(f"skipped {finding.url} (already reported)")
            continue
        body = issue_body(finding)
        if open_issue := next((issue for issue in related if issue["state"] == "OPEN"), None):
            number = str(open_issue["number"])
            gh(["issue", "edit", number, "--body-file", "-"], body)
            gh(["issue", "comment", number, "--body", "The page changed again. The description now shows the latest difference."], None)
            actions.append(f"updated #{number} {finding.url}")
        else:
            gh(["issue", "create", "--title", issue_title(finding), "--label", LABEL, "--body-file", "-"], body)
            actions.append(f"created {finding.url}")
    return actions


def main(argv: list[str] | None = None) -> int:
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--report", type=Path, default=REPORT_DIR / "report.json")
    parser.add_argument("--dry-run", action="store_true", help="print the issues without contacting GitHub")
    args = parser.parse_args(argv)
    if hasattr(sys.stdout, "reconfigure"):  # Page text can contain characters a Windows console cannot encode.
        sys.stdout.reconfigure(errors="replace")

    findings = [Finding(**item) for item in json.loads(args.report.read_text(encoding="utf-8"))["findings"]]
    if args.dry_run:
        for finding in findings:
            if finding.outcome == "changed":
                print(f"{issue_title(finding)}\n\n{issue_body(finding)}")
        return 0
    for action in sync(findings) or ["no documentation changes to report"]:
        print(action)
    return 0


if __name__ == "__main__":
    sys.exit(main())
