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
