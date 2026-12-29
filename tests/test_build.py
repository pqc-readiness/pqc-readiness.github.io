"""Catalog generation is deterministic, complete and refuses invalid input."""

import copy
import json

import build_catalog as build
import catalog_lib as lib


def load():
    return list(lib.load_and_validate().records.values())


def test_output_is_byte_identical_and_independent_of_input_order(tmp_path):
    records = load()
    first = build.render(build.build_catalog(copy.deepcopy(records)))
    assert first == build.render(build.build_catalog(list(reversed(records))))
    outputs = [tmp_path / "a.json", tmp_path / "b.json"]
    for output in outputs:
        assert build.main(["--output", str(output)]) == 0
    assert outputs[0].read_bytes() == outputs[1].read_bytes() == first


def test_hash_changes_with_content():
    records = load()
    before = build.build_catalog(copy.deepcopy(records))["content_hash"]
    records[0]["notes"].append("Changed.")
    assert build.build_catalog(records)["content_hash"] != before


def test_records_and_evidence_are_preserved():
    records = {r["service"]["id"]: r for r in load()}
    services = build.build_catalog(copy.deepcopy(list(records.values())))["services"]
    assert [s["service"]["id"] for s in services] == sorted(records)
    for service in services:
        source = records[service["service"]["id"]]
        assert service["evidence"] == source["evidence"]
        assert [c["evidence_refs"] for c in service["capabilities"]] == [c["evidence_refs"] for c in source["capabilities"]]


def test_summary_is_computed_from_records(record):
    preview, phased, unconfirmed, unsupported = (copy.deepcopy(record) for _ in range(4))
    for index, item in enumerate((preview, phased, unconfirmed, unsupported)):
        item["service"]["id"] = f"service-{index}"
        item["verification"]["last_verified"] = f"2026-01-0{index + 1}"
    preview["capabilities"][0]["status"] = "public_preview"
    phased["capabilities"][0]["status"] = "phased_rollout"
    unconfirmed["capabilities"][0].update(
        status="not_publicly_confirmed", evidence_status="insufficient_for_confirmation", algorithms=[]
    )
    unconfirmed["capabilities"][1]["evidence_status"] = "conflicting_evidence"
    unsupported["capabilities"][0].update(status="documented_unsupported", algorithms=[])
    preview["verification"].update(reviewed_by="octocat", reviewed_on="2026-01-11")
    summary = build.build_catalog([record, preview, phased, unconfirmed, unsupported])["summary"]
    assert summary == {
        "total_services": 5,
        "confirmed_hybrid_pqc": 3,
        "public_preview": 1,
        "phased_rollout": 1,
        "not_publicly_confirmed": 1,
        "documented_unsupported": 1,
        "requires_review": 1,
        "pending_human_review": 4,
        "last_checked": "2026-01-10",
        "oldest_checked": "2026-01-10",
        "last_verified": "2026-01-10",
        "oldest_verified": "2026-01-01",
        "providers": [{"id": "azure", "name": "Microsoft Azure"}],
        "categories": ["networking"],
    }


def test_build_fails_on_invalid_catalog_and_writes_nothing(tmp_path, record, check):
    record["capabilities"][0]["evidence_refs"] = []
    check(record)
    output = tmp_path / "out.json"
    assert build.main(["--catalog", str(tmp_path), "--output", str(output)]) == 1
    assert not output.exists()


def test_news_is_published_next_to_the_catalog(tmp_path):
    output = tmp_path / "catalog.json"
    assert build.main(["--output", str(output)]) == 0
    published = json.loads((tmp_path / "news.json").read_text(encoding="utf-8"))
    assert published == json.loads(build.ITEMS_PATH.read_text(encoding="utf-8"))
    assert build.main(["--output", str(output), "--news", str(tmp_path / "missing.json")]) == 1


def test_output_is_valid_utf8_json(tmp_path):
    output = tmp_path / "catalog.json"
    build.main(["--output", str(output)])
    assert json.loads(output.read_text(encoding="utf-8"))["format_version"] == build.FORMAT_VERSION
