"""History is read from real commits in a temporary repository."""

import copy
import json
import subprocess

import pytest
import yaml

import build_history as bh
from report_changes import source_key


class Repo:
    def __init__(self, path):
        self.path = path
        self.git("init", "-q", "-b", "main")

    def git(self, *args):
        identity = ["-c", "user.name=Test", "-c", "user.email=test@example.com", "-c", "commit.gpgsign=false", "-c", "core.autocrlf=false"]
        subprocess.run(["git", "-C", str(self.path), *identity, *args], check=True, capture_output=True)

    def commit(self, files):
        for name, content in files.items():
            path = self.path / "catalog" / name
            if content is None:
                path.unlink()
                continue
            path.parent.mkdir(parents=True, exist_ok=True)
            path.write_text(content if isinstance(content, str) else yaml.safe_dump(content, sort_keys=False), encoding="utf-8")
        self.git("add", "-A")
        self.git("commit", "-q", "--allow-empty", "-m", "x")

    def events(self, warnings=None):
        found = bh.build_history(self.path, None, (warnings if warnings is not None else []).append)["events"]
        return found


@pytest.fixture
def repo(tmp_path):
    return Repo(tmp_path)


def hybrid(record):
    return next(cap for cap in record["capabilities"] if cap["pqc_relevance"] == "hybrid_pqc")


def test_formatting_moves_and_schema_versions_are_not_changes(repo, record):
    old = copy.deepcopy(record)
    old["schema_version"] = "1.0"
    old["service"]["provider"] = "Microsoft Azure"
    del old["verification"]["reviewed_on"], hybrid(old)["provider_statement"]
    repo.commit({"azure-example.yaml": old})
    repo.commit({"azure-example.yaml": None, "azure/azure-example.yaml": record})
    repo.commit({"azure/azure-example.yaml": "# A comment\n" + yaml.safe_dump(record, sort_keys=True, width=40)})
    reworded = copy.deepcopy(record)
    hybrid(reworded)["status_basis"] += " Reworded."
    repo.commit({"azure/azure-example.yaml": reworded})
    assert [event["kind"] for event in repo.events()] == ["service_added"]


def test_each_meaningful_change_is_one_event_with_its_commit_and_sources(repo, record):
    repo.commit({"azure/a.yaml": record})
    new = copy.deepcopy(record)
    cap = hybrid(new)
    cap["status"] = "deprecated" if cap["status"] != "deprecated" else "planned"
    scope = cap["connection_scope"]
    moved = next(scope[key] for key in bh.SCOPES if scope[key]).pop(0)
    target = "not_verified" if moved not in scope["not_verified"] and moved["connection"] not in [c["connection"] for c in hybrid(record)["connection_scope"]["not_verified"]] else "supported"
    scope[target].append(moved)
    cap["requirements"] = [*cap["requirements"], "A new requirement."]
    new["evidence"].append({**new["evidence"][0], "id": "new-page", "title": "New page", "url": "https://learn.microsoft.com/en-us/new"})
    new["verification"].update(reviewed_by="example-user", reviewed_on="2026-01-10")
    repo.commit({"azure/a.yaml": new})

    events = {event["kind"]: event for event in repo.events()}
    assert set(events) == {"service_added", "status", "connection", "requirements", "sources", "review"}
    assert (events["status"]["from"], events["status"]["to"]) == (hybrid(record)["status"], cap["status"])
    assert events["status"]["evidence"] == cap["evidence_refs"]
    assert events["connection"]["connection"] == moved["connection"] and events["connection"]["to"] == target
    assert events["requirements"]["added"] == ["A new requirement."] and events["requirements"]["removed"] == []
    assert events["sources"]["added"] == ["New page"]
    assert (events["review"]["from"], events["review"]["to"]) == (None, "example-user")
    assert events["status"]["commit"] != events["service_added"]["commit"]
    assert all(len(event["commit"]) == 40 and event["date"] for event in events.values())
    # Newest first.
    assert repo.events()[-1]["kind"] == "service_added"


def test_removed_services_stay_in_the_history(repo, record):
    repo.commit({"azure/a.yaml": record})
    repo.commit({"azure/a.yaml": None})
    assert [event["kind"] for event in repo.events()] == ["service_removed", "service_added"]


def test_a_broken_old_file_changes_nothing_and_is_named(repo, record):
    name = f"azure/{record['service']['id']}.yaml"
    repo.commit({name: record})
    repo.commit({name: "service: [broken"})
    repo.commit({name: record})
    warnings = []
    assert [event["kind"] for event in repo.events(warnings)] == ["service_added"]
    assert len(warnings) == 1 and name in warnings[0]


def test_an_incomplete_clone_stops_the_build(repo, record, tmp_path, capsys):
    repo.commit({"azure/a.yaml": record})
    repo.commit({"azure/a.yaml": "# Later\n" + yaml.safe_dump(record)})
    clone, output = tmp_path / "clone", tmp_path / "history.json"
    subprocess.run(["git", "clone", "-q", "--depth", "1", repo.path.as_uri(), str(clone)], check=True, capture_output=True)
    output.write_text("old", encoding="utf-8")
    assert bh.main(["--repo", str(clone), "--output", str(output)]) == 1
    assert "shallow" in capsys.readouterr().err and not output.exists()


def test_open_findings_are_matched_to_cited_pages_and_unknown_is_not_none(tmp_path):
    url = "https://learn.microsoft.com/en-us/x"
    path = tmp_path / "open.json"
    path.write_text(json.dumps([{"source": source_key(url), "number": 7, "kind": "changed"}, {"source": "0" * 16, "number": 8, "kind": "moved"}]), encoding="utf-8")
    assert bh.open_changes(path, {url, "https://learn.microsoft.com/en-us/y"}) == [{"url": url, "issue": 7, "kind": "changed"}]
    assert bh.open_changes(None, {url}) is None


def test_a_new_minimum_version_or_platform_is_a_changed_requirement(repo, record):
    record["schema_version"] = "2.2"
    applies = hybrid(record)["applies_to"] = {"minimum_versions": [{"product": "PAN-OS", "version": "11.2"}], "evidence_refs": ["doc"]}
    repo.commit({"azure/valid-service.yaml": record})
    applies["minimum_versions"][0]["version"] = "12.1"
    applies["platforms"] = ["VM-Series"]
    repo.commit({"azure/valid-service.yaml": record})
    change = next(event for event in repo.events() if event["kind"] == "requirements")
    assert change["added"] == ["PAN-OS 12.1 or later", "Platform: VM-Series"]
    assert change["removed"] == ["PAN-OS 11.2 or later"]
