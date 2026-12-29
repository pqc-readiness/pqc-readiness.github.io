"""The JSON Schema accepts valid records and rejects malformed ones."""

import json

import pytest
from jsonschema import Draft202012Validator

import catalog_lib as lib


def test_schema_is_valid_draft_2020_12():
    raw = json.loads(lib.SCHEMA_PATH.read_text(encoding="utf-8"))
    assert raw["$schema"] == "https://json-schema.org/draft/2020-12/schema"
    Draft202012Validator.check_schema(raw)


def test_valid_record_passes(record, check):
    assert check(record) == []


@pytest.mark.parametrize(
    "section", ["schema_version", "service", "capabilities", "configuration", "evidence", "verification", "notes"]
)
def test_top_level_sections_are_required(record, check, section):
    del record[section]
    errors = check(record) if section != "service" else check(record, names=["x.yaml"])
    assert any(f"'{section}' is a required property" in e for e in errors)


@pytest.mark.parametrize(
    ("path", "value", "expected"),
    [
        (("capabilities", 0, "status"), "supported", "capabilities[0].status"),
        (("capabilities", 0, "status"), "unsupported", "capabilities[0].status"),
        (("capabilities", 0, "type"), "magic", "capabilities[0].type"),
        (("capabilities", 0, "evidence_status"), "probably", "capabilities[0].evidence_status"),
        (("capabilities", 0, "id"), "Not A Slug", "capabilities[0].id"),
        (("service", "category"), "misc", "service.category"),
        (("service", "resource_types"), [""], "service.resource_types[0]"),
        (("service", "provider"), "example-cloud", "service.provider"),
        (("verification", "last_verified"), "26/12/2026", "verification.last_verified"),
        (("verification", "last_verified"), "2026-02-30", "verification.last_verified"),
        (("evidence", 0, "last_checked"), "yesterday", "evidence[0].last_checked"),
        (("evidence", 0, "url"), "http://learn.microsoft.com/x", "evidence[0].url"),
        (("evidence", 0, "type"), "rumor", "evidence[0].type"),
    ],
)
def test_invalid_values_name_the_file_and_field(record, check, path, value, expected):
    target = record
    for part in path[:-1]:
        target = target[part]
    target[path[-1]] = value
    errors = check(record)
    assert any(e.startswith(f"valid-service.yaml: {expected}: ") for e in errors), errors


@pytest.mark.parametrize("key", ["connection_scope", "evidence_refs", "fallback", "status_basis", "requirements"])
def test_capability_fields_are_required(record, check, key):
    del record["capabilities"][0][key]
    assert any(f"'{key}' is a required property" in e for e in check(record))


@pytest.mark.parametrize("key", ["supported", "not_covered", "not_verified"])
def test_every_scope_list_is_required(record, check, key):
    del record["capabilities"][0]["connection_scope"][key]
    assert any(f"'{key}' is a required property" in e for e in check(record))


def test_unknown_fields_are_rejected(record, check):
    record["capabilities"][0]["roadmap"] = "soon"
    assert any("'roadmap' was unexpected" in e for e in check(record))


APPLIES = {"minimum_versions": [{"product": "PAN-OS", "version": "11.2"}], "platforms": ["VM-Series"], "evidence_refs": ["doc"]}


def with_applies(record, **changes):
    applies = {**APPLIES, **changes}
    record["schema_version"] = "2.2"
    record["capabilities"][0]["applies_to"] = {key: value for key, value in applies.items() if value is not None}
    return record


def test_versions_and_platforms_are_optional_and_older_records_stay_valid(record, check):
    assert record["schema_version"] == "2.1" and check(record) == []
    record["schema_version"] = "2.2"
    assert check(record) == []


@pytest.mark.parametrize("changes", [{}, {"platforms": None}, {"minimum_versions": None}])
def test_a_capability_may_state_a_version_a_platform_or_both(record, check, changes):
    assert check(with_applies(record, **changes)) == []


@pytest.mark.parametrize(
    "changes",
    [
        {"minimum_versions": None, "platforms": None},
        {"minimum_versions": []},
        {"platforms": []},
        {"platforms": ["VM-Series", "VM-Series"]},
        {"evidence_refs": None},
        {"evidence_refs": []},
        {"license": "Premium"},
        {"minimum_versions": [{"product": "PAN-OS", "version": 11.1}]},  # an unquoted 11.10
        {"minimum_versions": [{"product": "PAN-OS", "version": "11.2 or later"}]},
        {"minimum_versions": [{"version": "11.2"}]},
    ],
)
def test_malformed_versions_and_platforms_are_rejected(record, check, changes):
    assert any("capabilities[0].applies_to" in e for e in check(with_applies(record, **changes)))


@pytest.mark.parametrize(("name", "hybrid"), [
    ("mlkem768x25519-sha256", True), ("mlkem768nistp256-sha256", True), ("mlkem1024nistp384-sha384", True),
    ("X25519MLKEM768", True), ("ML-KEM-768", False), ("X25519", False),
])
def test_hybrid_names_are_told_from_pure_and_classical_ones(name, hybrid):
    assert bool(lib.HYBRID_NAME.search(name)) is hybrid
