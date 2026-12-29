"""Generate history.json: what changed in the catalog, read from its git commits.

Each version of the records is compared with the one before it. Only facts a reader would care about
become events: formatting, moved files, new schema versions and reworded text do not. Git shows WHAT
changed in this catalog, not why, so events never say whether a provider or this project was the cause.
"""

from __future__ import annotations

import argparse
import json
import subprocess
import sys
from collections.abc import Callable
from pathlib import Path
from typing import Any

from catalog_lib import ROOT, CatalogError, evidence_checked, hybrid_capability, load_and_validate, parse_record
from report_changes import source_key

DEFAULT_OUTPUT = ROOT / "dashboard" / "public" / "history.json"
FORMAT_VERSION = "1.0"
SCOPES = ("supported", "not_covered", "not_verified")

Records = dict[str, dict[str, Any]]
Event = dict[str, Any]


class HistoryError(Exception):
    pass


def git(repo: Path, *args: str, stdin: bytes | None = None) -> bytes:
    done = subprocess.run(["git", "-C", str(repo), *args], input=stdin, capture_output=True, check=False)
    if done.returncode != 0:
        raise HistoryError(f"git {args[0]} failed: {done.stderr.decode('utf-8', 'replace').strip()}")
    return done.stdout


def read_blobs(repo: Path, ids: list[str]) -> dict[str, str]:
    """Read many files with one git process."""
    output = git(repo, "cat-file", "--batch", stdin="".join(f"{blob}\n" for blob in ids).encode())
    blobs, position = {}, 0
    for blob in ids:
        end = output.index(b"\n", position)
        size = int(output[position:end].split()[2])
        blobs[blob] = output[end + 1 : end + 1 + size].decode("utf-8", "replace")
        position = end + 1 + size + 1
    return blobs


def catalog_versions(repo: Path, warn: Callable[[str], None]) -> list[tuple[str, str, Records]]:
    """(commit, date, records) for every commit on the main line that touched the catalog, oldest first."""
    if git(repo, "rev-parse", "--is-shallow-repository").strip() == b"true":
        raise HistoryError("this is a shallow clone, so the history would be incomplete. Run: git fetch --unshallow")
    commits = [line.split(" ") for line in git(repo, "log", "--first-parent", "--reverse", "--format=%H %cs", "--", "catalog").decode().splitlines()]
    trees = {}
    for commit, _ in commits:
        rows = git(repo, "ls-tree", "-r", "-z", commit, "--", "catalog").decode().split("\0")
        entries = [row.split("\t", 1) for row in rows if row]
        trees[commit] = {path: meta.split()[2] for meta, path in entries if path.endswith((".yaml", ".yml"))}
    blobs = read_blobs(repo, sorted({blob for tree in trees.values() for blob in tree.values()}))

    versions: list[tuple[str, str, Records]] = []
    last_good: Records = {}
    parsed: dict[str, dict[str, Any] | None] = {}
    for commit, date in commits:
        records: Records = {}
        for path, blob in trees[commit].items():
            if blob not in parsed:
                try:
                    record = parse_record(blobs[blob])
                    evidence_checked(record)  # touches the parts that every comparison needs
                    parsed[blob] = record if hybrid_capability(record) else None
                except (CatalogError, ValueError, KeyError, TypeError, AttributeError):
                    parsed[blob] = None
            if (record := parsed[blob]) is not None:
                records[record["service"]["id"]] = record
            else:
                # An old broken file cannot be repaired, so it must not block every later build.
                service = Path(path).stem
                warn(f"{commit[:12]}:{path} could not be read. Its previous version is used.")
                if service in last_good:
                    records[service] = last_good[service]
        versions.append((commit, date, records))
        last_good = records
    return versions


def _scope(cap: dict[str, Any]) -> dict[str, str]:
    return {item["connection"]: state for state in SCOPES for item in cap["connection_scope"].get(state, [])}


def _lists(old: list[str], new: list[str]) -> dict[str, list[str]]:
    return {"added": [item for item in new if item not in old], "removed": [item for item in old if item not in new]}


def _requirements(cap: dict[str, Any]) -> list[str]:
    """The conditions for using a capability. A new minimum version or platform matters as much as a reworded requirement."""
    applies = cap.get("applies_to", {})
    versions = [f"{item['product']} {item['version']} or later" for item in applies.get("minimum_versions", [])]
    return [*versions, *(f"Platform: {name}" for name in applies.get("platforms", [])), *cap.get("requirements", [])]


def capability_events(old: dict[str, Any], new: dict[str, Any]) -> list[Event]:
    events: list[Event] = []
    for field in ("status", "evidence_status"):
        if old[field] != new[field]:
            events.append({"kind": field, "from": old[field], "to": new[field]})
    before, after = _scope(old), _scope(new)
    for connection in [*after, *(key for key in before if key not in after)]:
        if before.get(connection) != after.get(connection):
            events.append({"kind": "connection", "connection": connection, "from": before.get(connection), "to": after.get(connection)})
    if any((change := _lists(_requirements(old), _requirements(new))).values()):
        events.append({"kind": "requirements", **change})
    if any((change := _lists(old.get("limitations", []), new.get("limitations", []))).values()):
        events.append({"kind": "limitations", **change})
    names = [[item["name"] for item in cap["algorithms"]] for cap in (old, new)]
    if any((change := _lists(*names)).values()):
        events.append({"kind": "algorithms", **change})
    common = {"capability": new["id"], "capability_name": new["name"], "evidence": new["evidence_refs"]}
    return [{**event, **common} for event in events]


def record_events(old: dict[str, Any] | None, new: dict[str, Any] | None) -> list[Event]:
    if old is None and new is not None:
        hybrid = hybrid_capability(new)
        assert hybrid is not None
        return [{"kind": "service_added", "to": hybrid["status"], "evidence": hybrid["evidence_refs"]}]
    if new is None or old is None:
        return [{"kind": "service_removed", "evidence": []}]

    events: list[Event] = []
    before, after = ({cap["id"]: cap for cap in record["capabilities"]} for record in (old, new))
    for key, cap in after.items():
        if key in before:
            events += capability_events(before[key], cap)
        else:
            events.append({"kind": "capability_added", "to": cap["status"], "capability": key, "capability_name": cap["name"], "evidence": cap["evidence_refs"]})
    events += [{"kind": "capability_removed", "capability": key, "capability_name": cap["name"], "evidence": []} for key, cap in before.items() if key not in after]

    for field in ("customer_action_required", "configurable"):
        if old["configuration"].get(field) != new["configuration"].get(field):
            events.append({"kind": field, "from": old["configuration"].get(field), "to": new["configuration"].get(field), "evidence": []})
    if any((change := _lists(old["configuration"].get("prerequisites", []), new["configuration"].get("prerequisites", []))).values()):
        events.append({"kind": "requirements", **change, "evidence": []})

    sources = [{item["url"]: item for item in record["evidence"]} for record in (old, new)]
    added = [item for url, item in sources[1].items() if url not in sources[0]]
    removed = [item for url, item in sources[0].items() if url not in sources[1]]
    if added or removed:
        events.append({"kind": "sources", "added": [item["title"] for item in added], "removed": [item["title"] for item in removed], "evidence": [item["id"] for item in added]})

    dates = evidence_checked(old), evidence_checked(new)
    if dates[1] and dates[0] != dates[1]:
        events.append({"kind": "checked", "from": dates[0], "to": dates[1], "evidence": []})
    reviews = [(record["verification"].get("reviewed_by"), record["verification"].get("reviewed_on")) for record in (old, new)]
    if reviews[0] != reviews[1]:
        events.append({"kind": "review", "from": reviews[0][0], "to": reviews[1][0], "date_reviewed": reviews[1][1], "evidence": []})
    return events


def build_events(versions: list[tuple[str, str, Records]]) -> list[Event]:
    """Newest first. Within one commit, by service name."""
    events: list[Event] = []
    previous: Records = {}
    for commit, date, records in versions:
        batch = []
        for service in sorted({*previous, *records}, key=lambda key: (records.get(key) or previous[key])["service"]["name"]):
            record = records.get(service) or previous[service]
            batch += [
                {"commit": commit, "date": date, "service": service, "service_name": record["service"]["name"], **event}
                for event in record_events(previous.get(service), records.get(service))
            ]
        events = batch + events
        previous = records
    return events


def open_changes(path: Path | None, urls: set[str]) -> list[dict[str, Any]] | None:
    """Pages with an open monitoring issue, or None when nobody looked. None must never read as "no changes"."""
    if path is None:
        return None
    issues = {item["source"]: item for item in json.loads(path.read_text(encoding="utf-8"))}
    return [{"url": url, "issue": issues[key]["number"], "kind": issues[key]["kind"]} for url in sorted(urls) if (key := source_key(url)) in issues]


def build_history(repo: Path, pending: list[dict[str, Any]] | None, warn: Callable[[str], None] = lambda _: None) -> dict[str, Any]:
    return {"format_version": FORMAT_VERSION, "events": build_events(catalog_versions(repo, warn)), "documentation_changes": pending}


def main(argv: list[str] | None = None) -> int:
    parser = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    parser.add_argument("--repo", type=Path, default=ROOT)
    parser.add_argument("--output", type=Path, default=DEFAULT_OUTPUT)
    parser.add_argument("--open-issues", type=Path, help="file written by report_changes.py --export-open")
    args = parser.parse_args(argv)
    # An old file next to a new catalog would tell a wrong story.
    args.output.unlink(missing_ok=True)
    try:
        urls = {item["url"] for record in load_and_validate(args.repo / "catalog").records.values() for item in record["evidence"]}
        history = build_history(args.repo, open_changes(args.open_issues, urls), lambda message: print(f"WARNING {message}", file=sys.stderr))
    except (HistoryError, OSError, ValueError, KeyError) as exc:
        print(f"ERROR history not built: {exc}", file=sys.stderr)
        return 1
    args.output.parent.mkdir(parents=True, exist_ok=True)
    args.output.write_bytes((json.dumps(history, indent=1, ensure_ascii=False, sort_keys=True) + "\n").encode("utf-8"))
    print(f"Wrote {args.output} ({len(history['events'])} changes).")
    return 0


if __name__ == "__main__":
    sys.exit(main())
