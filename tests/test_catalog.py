"""Cross-field rules, the published records, and the validation command."""

import copy

import pytest

import catalog_lib as lib
import validate_catalog


def has(errors, text):
    assert any(text in e for e in errors), errors


# --- Rules ---


def test_duplicate_service_ids(record, check):
    has(check(record, copy.deepcopy(record), names=["valid-service.yaml", "zz.yaml"]), "already used by azure/valid-service.yaml")


def test_duplicate_capability_ids(record, check):
    record["capabilities"][1]["id"] = record["capabilities"][0]["id"]
    has(check(record), "duplicate capability id")


def test_missing_evidence_reference(record, check):
    record["capabilities"][0]["evidence_refs"] = []
    has(check(record), "at least one official public reference is required")


def test_dangling_evidence_reference(record, check):
    record["capabilities"][0]["evidence_refs"] = ["doc", "ghost"]
    has(check(record), "'ghost' does not match any evidence id")


def test_unchecked_page_cannot_confirm(record, check):
    record["evidence"][0]["last_checked"] = None
    has(check(record), "has never been checked")


@pytest.mark.parametrize(
    ("url", "message"),
    [
        ("https://example.com/azure", "not an approved official"),
        ("https://learn.microsoft.com.evil.example/x", "not an approved official"),
        ("https://user:pw@learn.microsoft.com/x", "credentials"),
        ("https://learn.microsoft.com:8443/x", "custom port"),
        ("https://learn.microsoft.com/en-us/answers/questions/1/x", "Q&A"),
        ("https://learn.microsoft.com/answers/a/1", "Q&A"),
        ("https://azure.github.io/SomeoneElse/x", "not an approved official"),
        ("https://azure.github.io/AppService/x", "does not match evidence type"),
        ("https://[bad", "not a valid URL"),
    ],
)
def test_unofficial_or_unsafe_urls(record, check, url, message):
    record["evidence"][0]["url"] = url
    has(check(record), message)


def test_scope_must_name_a_connection(record, check):
    record["capabilities"][0]["connection_scope"] = {"supported": [], "not_covered": [], "not_verified": []}
    has(check(record), "must name at least one connection")


def test_connection_cannot_be_both_supported_and_not_covered(record, check):
    scope = record["capabilities"][0]["connection_scope"]
    scope["not_covered"] = copy.deepcopy(scope["supported"])
    has(check(record), "'client_to_edge' is listed more than once")


def test_private_preview_is_rejected(record, check):
    record["capabilities"][0]["status"] = "private_preview"
    has(check(record), "must not be published")


@pytest.mark.parametrize("text", ["Microsoft Confidential", "internal only", "Shared under NDA", "in private preview"])
def test_confidential_markers_are_found_even_in_comments(tmp_path, schema, record, check, text):
    check(record)
    path = tmp_path / "azure" / "valid-service.yaml"
    path.write_text(path.read_text(encoding="utf-8") + f"# {text}\n", encoding="utf-8")
    has([str(i) for i in lib.load_and_validate(tmp_path, schema).issues], "possible confidential")


@pytest.mark.parametrize("text", ["TBD", "unknown", "N/A", " todo "])
def test_placeholders_are_rejected(record, check, text):
    record["capabilities"][0]["protocol_version"] = text
    has(check(record), "is a placeholder")


def test_unconfirmed_capability_cannot_claim_support(record, check):
    cap = record["capabilities"][0]
    cap["status"], cap["evidence_status"] = "not_publicly_confirmed", "insufficient_for_confirmation"
    errors = check(record)
    has(errors, "connection_scope.supported: must be empty")
    has(errors, "algorithms: must be empty")


def test_claim_without_sufficient_evidence(record, check):
    record["capabilities"][0]["evidence_status"] = "insufficient_for_confirmation"
    has(check(record), "use not_publicly_confirmed")


def test_tls_1_3_cannot_be_labelled_hybrid(record, check):
    cap = record["capabilities"][1]
    cap["algorithms"] = [{"name": "X25519MLKEM768", "class": "hybrid_pqc"}]
    has(check(record), "must be hybrid_pqc when a hybrid algorithm is listed")


@pytest.mark.parametrize(("name", "cls"), [("AES-256-GCM", "hybrid_pqc"), ("X25519MLKEM768", "classical"), ("ML-KEM-768", "hybrid_pqc")])
def test_algorithm_class_must_fit_name(record, check, name, cls):
    record["capabilities"][0]["algorithms"].append({"name": name, "class": cls})
    has(check(record), "does not fit class")


def test_every_service_must_classify_hybrid_pqc(record, check):
    record["capabilities"].pop(0)
    has(check(record), "exactly one capability must have pqc_relevance hybrid_pqc")


@pytest.mark.parametrize("path", [("evidence", 0, "last_checked"), ("evidence", 0, "published_date")])
def test_future_dates(record, check, path):
    record[path[0]][path[1]][path[2]] = "2026-06-02"
    has(check(record), "is in the future")


def test_verification_cannot_postdate_the_evidence_check(record, check):
    record["verification"]["last_verified"] = "2026-01-11"
    has(check(record), "later than every evidence last_checked")


def test_malformed_yaml_and_duplicate_keys(tmp_path, schema):
    (tmp_path / "broken.yaml").write_text("service: [", encoding="utf-8")
    (tmp_path / "twice.yaml").write_text("notes: []\nnotes: []\n", encoding="utf-8")
    (tmp_path / "list.yaml").write_text("- 1\n", encoding="utf-8")
    errors = [str(i) for i in lib.load_and_validate(tmp_path, schema).issues]
    assert [e.split(":")[0] for e in errors] == ["broken.yaml", "list.yaml", "twice.yaml"]
    has(errors, "duplicate key 'notes'")


def test_empty_catalog_fails(tmp_path, schema):
    has([str(i) for i in lib.load_and_validate(tmp_path, schema).issues], "no YAML records found")


def test_review_flag(record):
    cap = record["capabilities"][0]
    assert not lib.requires_review(cap)
    cap["evidence_status"] = "conflicting_evidence"
    assert lib.requires_review(cap)
    assert not lib.has_confirmed_hybrid_pqc(record)
    cap.update(status="not_publicly_confirmed", evidence_status="insufficient_for_confirmation")
    assert not lib.requires_review(cap)


# --- Several providers ---


def test_a_provider_cannot_be_supported_by_another_providers_page(record, check):
    record["evidence"][0]["url"] = "https://docs.aws.amazon.com/kms/latest/developerguide/pqtls.html"
    has(check(record), "belongs to AWS, so it cannot support a claim about Microsoft Azure")


@pytest.mark.parametrize(
    ("provider", "url", "evidence_type"),
    [
        ("aws", "https://docs.aws.amazon.com/x", "documentation"),
        ("google-cloud", "https://docs.cloud.google.com/x", "documentation"),
        ("google-cloud", "https://cloud.google.com/blog/x", "blog"),
        ("cloudflare", "https://developers.cloudflare.com/x", "documentation"),
        ("cloudflare", "https://developers.cloudflare.com/changelog/post/x", "announcement"),
        ("akamai", "https://techdocs.akamai.com/property-mgr/docs/x", "documentation"),
        ("akamai", "https://techdocs.akamai.com/property-mgr/changelog/x", "announcement"),
        ("akamai", "https://www.akamai.com/blog/x", "blog"),
        ("fastly", "https://www.fastly.com/documentation/x", "documentation"),
        ("fastly", "https://www.fastly.com/blog/x", "blog"),
        ("ibm-cloud", "https://cloud.ibm.com/docs/x", "documentation"),
        ("oracle-cloud", "https://docs.oracle.com/x", "documentation"),
        ("oracle-cloud", "https://blogs.oracle.com/x", "blog"),
        ("palo-alto-networks", "https://docs.paloaltonetworks.com/x", "documentation"),
        ("palo-alto-networks", "https://www.paloaltonetworks.com/blog/x", "blog"),
    ],
)
def test_official_sources_of_each_provider(provider, url, evidence_type):
    assert lib.official_source_problem(url, provider, evidence_type) is None
    assert lib.official_source_problem(url, "azure", evidence_type)


@pytest.mark.parametrize("url", ["https://repost.aws/x", "https://community.cloudflare.com/x", "https://medium.com/google-cloud/x", "https://aws.amazon.com/partners/x", "https://www.fastly.com/products/x", "https://www.akamai.com/products/x", "https://cloud.ibm.com/catalog/x", "https://www.paloaltonetworks.com/products/x", "https://live.paloaltonetworks.com/x"])
def test_community_and_marketing_pages_are_not_evidence(url):
    assert "not an approved official" in lib.official_source_problem(url)


def test_record_must_be_in_its_providers_folder(record, check):
    record["service"].update(provider="aws", resource_types=[])
    has(check(record), "the file must be in catalog/aws/")


def test_resource_types_follow_the_providers_naming(record, check):
    record["service"]["resource_types"] = ["AWS::S3::Bucket"]
    has(check(record), "is not a Microsoft Azure resource type name")


def test_documented_unsupported_needs_confirmed_evidence_and_no_scope(record, check):
    cap = record["capabilities"][0]
    cap["status"] = "documented_unsupported"
    errors = check(record)
    has(errors, "must be empty when status is documented_unsupported")
    cap["evidence_status"] = "insufficient_for_confirmation"
    has(check(record), "needs a page that explicitly says so")
    assert not lib.has_confirmed_hybrid_pqc(record)


def test_ikev2_hybrids_name_both_exchanges(record, check):
    algorithms = record["capabilities"][0]["algorithms"]
    algorithms[:] = [{"name": "DH group 20 + ML-KEM-768", "class": "hybrid_pqc"}]
    assert not any("does not fit class" in error for error in check(record))
    algorithms[:] = [{"name": "ML-KEM-768", "class": "pqc"}]
    has(check(record), "must name a hybrid algorithm")


def test_reviewer_must_look_like_a_username(record, check):
    record["verification"].update(reviewed_by="octocat", reviewed_on="2026-01-11")
    assert check(record) == []
    record["verification"]["reviewed_by"] = "Jane Doe <jane@example.com>"
    has(check(record), "verification.reviewed_by")


# --- Command ---


def test_a_human_review_has_a_person_and_a_day(record, check):
    verification = record["verification"]
    verification["reviewed_by"] = "octocat"
    has(check(record), "must both be set or both be null")
    verification.update(reviewed_by=None, reviewed_on="2026-01-11")
    has(check(record), "must both be set or both be null")
    verification.update(reviewed_by="octocat", reviewed_on="2027-01-11")
    has(check(record), "is in the future")
    verification.update(reviewed_on="2026-01-11", method="AI-assisted review. Maintainer review pending.")
    has(check(record), "still says that review is pending")


def test_available_key_exchange_must_cover_a_connection(record, check):
    scope = record["capabilities"][0]["connection_scope"]
    scope["not_verified"], scope["supported"] = scope["supported"], []
    has(check(record), "must name a covered connection")
    # Encryption at rest covers no connection, and saying so is correct.
    record["capabilities"][0]["connection_scope"] = {"supported": [{"connection": "client_to_edge", "detail": "x"}], "not_covered": [], "not_verified": []}
    record["capabilities"][1].update(type="symmetric_encryption")
    record["capabilities"][1]["connection_scope"] = {"supported": [], "not_covered": [{"connection": "client_to_edge", "detail": "x"}], "not_verified": []}
    assert check(record) == []


def test_a_page_is_cited_once(record, check):
    record["evidence"].append({**record["evidence"][0], "id": "again", "url": record["evidence"][0]["url"] + "/"})
    record["capabilities"][0]["evidence_refs"].append("again")
    has(check(record), "is cited more than once")


@pytest.mark.parametrize("edit", [{"protocol": "TSL"}, {"algorithms": [{"name": "X25519MLKEM786", "class": "hybrid_pqc"}]}])
def test_misspelled_protocols_and_algorithms(record, check, edit):
    record["capabilities"][0].update(edit)
    has(check(record), "is not one of")


def test_provider_statement_is_required_and_uses_the_capabilitys_evidence(record, check):
    record["capabilities"][0]["provider_statement"]["evidence_refs"] = ["elsewhere"]
    has(check(record), "'elsewhere' is not in the evidence_refs")
    del record["capabilities"][0]["provider_statement"]
    has(check(record), "is required for the hybrid PQC capability")


def test_older_and_newer_schema_versions_are_rejected(record, check):
    for version in ("2.0", "3.0"):
        record["schema_version"] = version
        has(check(record), "schema_version")


def test_freshness_follows_the_oldest_page_behind_the_claim(record):
    page = record["evidence"][0]
    record["evidence"] += [{**page, "id": "old", "last_checked": "2020-01-01"}, {**page, "id": "unrelated", "last_checked": "2010-01-01"}]
    record["capabilities"][0]["evidence_refs"].append("old")
    record["capabilities"][1]["evidence_refs"].append("unrelated")
    assert lib.evidence_checked(record) == "2020-01-01"
    record["evidence"][1]["last_checked"] = None
    assert lib.evidence_checked(record) is None


def test_command_exit_codes(tmp_path, record, check, capsys):
    assert validate_catalog.main([]) == 0
    record["capabilities"][0]["status"] = "maybe"
    check(record)
    assert validate_catalog.main(["--catalog", str(tmp_path)]) == 1
    assert "valid-service.yaml: capabilities[0].status" in capsys.readouterr().err


# --- Published records ---


@pytest.fixture(scope="module")
def published():
    loaded = lib.load_and_validate()
    assert loaded.issues == []
    return {r["service"]["id"]: r for r in loaded.records.values()}


def test_required_services_are_present(published):
    assert {
        "azure-front-door", "azure-app-service", "azure-functions", "azure-storage", "azure-key-vault",
        "azure-application-gateway", "azure-vpn-gateway", "azure-cosmos-db", "azure-sql", "azure-aks",
    } <= set(published)  # fmt: skip


def test_front_door_policies_differ_as_documented(published):
    groups = {p["name"]: set(p["hybrid_groups"]) for p in published["azure-front-door"]["configuration"]["policies"]}
    assert groups == {
        "Standard": {"SecP256r1MLKEM768", "X25519MLKEM768"},
        "Enhanced": {"SecP256r1MLKEM768"},
        "Custom": {"SecP256r1MLKEM768", "SecP384r1MLKEM1024", "X25519MLKEM768"},
    }
    scope = lib.hybrid_capability(published["azure-front-door"])["connection_scope"]
    assert [c["connection"] for c in scope["supported"]] == ["client_to_edge"]
    assert [c["connection"] for c in scope["not_covered"]] == ["edge_to_origin"]


def test_storage_tls_1_3_is_not_treated_as_pqc(published):
    storage = published["azure-storage"]
    tls = next(c for c in storage["capabilities"] if c["id"] == "tls-1-3")
    assert (tls["status"], tls["evidence_status"]) == ("generally_available", "confirmed")
    assert lib.hybrid_capability(storage)["status"] == "not_publicly_confirmed"
    assert not lib.has_confirmed_hybrid_pqc(storage)


def test_key_vault_aes_256_is_not_counted_as_hybrid(published):
    assert any(c["pqc_relevance"] == "quantum_resistant" for c in published["azure-key-vault"]["capabilities"])
    assert not lib.has_confirmed_hybrid_pqc(published["azure-key-vault"])


def test_every_provider_has_records(published):
    assert {r["service"]["provider"] for r in published.values()} == set(lib.PROVIDERS)


def test_rds_proxy_is_not_counted_as_support(published):
    assert lib.hybrid_capability(published["amazon-rds-proxy"])["status"] == "documented_unsupported"
    assert not lib.has_confirmed_hybrid_pqc(published["amazon-rds-proxy"])


def test_kms_key_types_do_not_confirm_the_connection(published):
    kms = published["google-cloud-kms"]
    assert any(c["type"] == "key_encapsulation" and c["evidence_status"] == "confirmed" for c in kms["capabilities"])
    assert not lib.has_confirmed_hybrid_pqc(kms)


@pytest.mark.parametrize("service", ["aws-elastic-load-balancing", "amazon-cloudfront", "google-cloud-load-balancing"])
def test_backend_connections_are_not_claimed(published, service):
    supported = {c["connection"] for c in lib.hybrid_capability(published[service])["connection_scope"]["supported"]}
    assert not supported & {"load_balancer_to_backend", "edge_to_origin"}


def with_version(record):
    record["schema_version"] = "2.2"
    record["capabilities"][0]["applies_to"] = {"minimum_versions": [{"product": "PAN-OS", "version": "11.2"}], "evidence_refs": ["doc"]}
    return record["capabilities"][0]


def test_versions_need_the_schema_version_that_added_them(record, check):
    with_version(record)
    record["schema_version"] = "2.1"
    assert any("applies_to: needs schema_version 2.2" in e for e in check(record))


def test_versions_need_evidence_the_capability_cites(record, check):
    with_version(record)["applies_to"]["evidence_refs"] = ["other"]
    assert any("applies_to.evidence_refs: 'other' is not in the evidence_refs" in e for e in check(record))


def test_one_minimum_version_per_product(record, check):
    with_version(record)["applies_to"]["minimum_versions"].append({"product": "PAN-OS", "version": "12.1"})
    assert any("'PAN-OS' has more than one minimum version" in e for e in check(record))


@pytest.mark.parametrize("status", ["not_publicly_confirmed", "documented_unsupported"])
def test_an_unconfirmed_capability_has_no_minimum_version(record, check, status):
    with_version(record)["status"] = status
    assert any(f"applies_to: must be left out when status is {status}" in e for e in check(record))
