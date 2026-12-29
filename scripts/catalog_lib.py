"""Shared catalog logic: loading, validation and derived status.

Used by validate_catalog.py, build_catalog.py and check_documentation.py. Rules that JSON
Schema can express live in schema/service.schema.json; the rest live here.
"""

from __future__ import annotations

import json
import re
from collections import Counter
from collections.abc import Iterator
from dataclasses import dataclass, field
from datetime import date, datetime, timedelta, timezone
from pathlib import Path
from typing import Any
from urllib.parse import urlsplit

import yaml
from jsonschema import Draft202012Validator

ROOT = Path(__file__).resolve().parent.parent
CATALOG_DIR = ROOT / "catalog"
SCHEMA_PATH = ROOT / "schema" / "service.schema.json"

# Statuses that assert something about availability, so they need supporting evidence.
CLAIMED_STATUSES = {"generally_available", "public_preview", "phased_rollout", "planned", "deprecated"}
# Statuses under which customers can use the capability today, at least in part.
AVAILABLE_STATUSES = {"generally_available", "public_preview", "phased_rollout"}

PROVIDERS = {
    "azure": "Microsoft Azure", "aws": "AWS", "google-cloud": "Google Cloud", "cloudflare": "Cloudflare",
    "akamai": "Akamai", "fastly": "Fastly", "ibm-cloud": "IBM Cloud", "oracle-cloud": "Oracle Cloud",
    "palo-alto-networks": "Palo Alto Networks",
}

# (provider, host, path prefix) -> evidence types that may use it. Anything else is not official evidence.
OFFICIAL_SOURCES: dict[tuple[str, str, str], set[str]] = {
    ("azure", "learn.microsoft.com", "/"): {"documentation"},
    ("azure", "azure.microsoft.com", "/"): {"announcement", "blog"},
    ("azure", "techcommunity.microsoft.com", "/blog/"): {"blog"},
    ("azure", "devblogs.microsoft.com", "/"): {"blog"},
    ("azure", "www.microsoft.com", "/"): {"announcement", "blog"},
    # The App Service product team's blog. Other azure.github.io sites are not assumed official.
    ("azure", "azure.github.io", "/AppService/"): {"blog"},
    ("aws", "docs.aws.amazon.com", "/"): {"documentation"},
    ("aws", "aws.amazon.com", "/about-aws/whats-new/"): {"announcement"},
    ("aws", "aws.amazon.com", "/blogs/"): {"blog"},
    ("aws", "aws.amazon.com", "/security/"): {"documentation"},
    ("google-cloud", "docs.cloud.google.com", "/"): {"documentation"},
    ("google-cloud", "cloud.google.com", "/blog/"): {"blog"},
    ("google-cloud", "cloud.google.com", "/"): {"documentation"},
    ("cloudflare", "developers.cloudflare.com", "/changelog/"): {"announcement"},
    ("cloudflare", "developers.cloudflare.com", "/"): {"documentation"},
    ("cloudflare", "blog.cloudflare.com", "/"): {"blog"},
    ("akamai", "techdocs.akamai.com", "/property-mgr/changelog/"): {"announcement"},
    ("akamai", "techdocs.akamai.com", "/"): {"documentation"},
    ("akamai", "www.akamai.com", "/blog/"): {"blog"},
    ("fastly", "www.fastly.com", "/documentation/"): {"documentation"},
    ("fastly", "www.fastly.com", "/blog/"): {"blog"},
    ("ibm-cloud", "cloud.ibm.com", "/docs/"): {"documentation"},
    ("oracle-cloud", "docs.oracle.com", "/"): {"documentation"},
    ("oracle-cloud", "blogs.oracle.com", "/"): {"blog"},
    ("palo-alto-networks", "docs.paloaltonetworks.com", "/"): {"documentation"},
    ("palo-alto-networks", "www.paloaltonetworks.com", "/blog/"): {"blog"},
}
RESOURCE_TYPES = {
    "azure": re.compile(r"Microsoft\.[A-Za-z]+(/[A-Za-z]+)+"),
    "aws": re.compile(r"AWS::[A-Za-z0-9]+::[A-Za-z0-9]+"),
    "google-cloud": re.compile(r"[a-z]+\.googleapis\.com/[A-Za-z]+"),
}
# Joined names such as X25519MLKEM768 or p384_kyber768, pairs such as "DH + ML-KEM-768", X-Wing, and SSH names such as mlkem768x25519-sha256.
HYBRID_NAME = re.compile(r"\w+ML-?KEM|\+\s*ML-?KEM|\w+_kyber|X-?Wing|mlkem\d+(x25519|nistp)", re.IGNORECASE)
# Microsoft Q&A is community content even though it is hosted on Microsoft Learn.
QA_PATH = re.compile(r"^/([a-z]{2}-[a-z]{2}/)?answers(/|$)", re.IGNORECASE)

# A backstop for obvious mistakes. It does not replace human review.
CONFIDENTIAL_MARKERS = re.compile(
    r"(microsoft|amazon|aws|google|cloudflare|akamai|fastly|ibm|oracle|palo\s+alto\s+networks|company)\s+confidential|internal\s+(use\s+)?only|under\s+(an?\s+)?NDA\b|do\s+not\s+(share|distribute)"
    r"|not\s+for\s+(public|external)\s+(release|distribution)|private[\s_]preview"
    r"|\.corp\.microsoft\.com|microsoft\.sharepoint\.com|\bmsft\s*internal\b",
    re.IGNORECASE,
)
PLACEHOLDERS = {"tbd", "todo", "tba", "unknown", "n/a", "na", "?", "xxx", "fixme"}


class CatalogError(Exception):
    """Raised when a file cannot be read as a catalog record."""


@dataclass(frozen=True, order=True)
class Issue:
    file: str
    field: str
    message: str

    def __str__(self) -> str:
        return f"{self.file}: {self.field}: {self.message}"


@dataclass
class LoadedCatalog:
    records: dict[str, dict[str, Any]] = field(default_factory=dict)
    issues: list[Issue] = field(default_factory=list)


class _Loader(yaml.SafeLoader):
    """SafeLoader that keeps dates as text and rejects duplicate keys."""


_Loader.yaml_implicit_resolvers = {
    key: [(tag, regex) for tag, regex in resolvers if tag != "tag:yaml.org,2002:timestamp"]
    for key, resolvers in yaml.SafeLoader.yaml_implicit_resolvers.items()
}


def _construct_mapping(loader: _Loader, node: yaml.MappingNode, deep: bool = False) -> dict[Any, Any]:
    seen: set[Any] = set()
    for key_node, _ in node.value:
        key = loader.construct_object(key_node, deep=True)
        if key in seen:
            raise yaml.constructor.ConstructorError(None, None, f"duplicate key '{key}'", key_node.start_mark)
        seen.add(key)
    return yaml.SafeLoader.construct_mapping(loader, node, deep)


_Loader.add_constructor(
    yaml.resolver.BaseResolver.DEFAULT_MAPPING_TAG,
    lambda loader, node: _construct_mapping(loader, node, deep=True),
)


def parse_record(text: str) -> dict[str, Any]:
    try:
        data = yaml.load(text, Loader=_Loader)  # noqa: S506 - _Loader derives from SafeLoader
    except (yaml.YAMLError, TypeError, ValueError) as exc:
        raise CatalogError(" ".join(str(exc).split())) from exc
    if not isinstance(data, dict):
        raise CatalogError("expected a mapping at the top level")
    return data


def load_schema(path: Path = SCHEMA_PATH) -> dict[str, Any]:
    schema = json.loads(path.read_text(encoding="utf-8"))
    Draft202012Validator.check_schema(schema)
    return schema


def latest_calendar_date() -> date:
    """Today in the time zone furthest ahead, so contributors anywhere can use their local date."""
    return (datetime.now(timezone.utc) + timedelta(hours=14)).date()


def parse_iso_date(value: Any) -> date | None:
    if not isinstance(value, str) or not re.fullmatch(r"\d{4}-\d{2}-\d{2}", value):
        return None
    try:
        return date.fromisoformat(value)
    except ValueError:
        return None


def official_source_problem(url: str, provider: str | None = None, evidence_type: str | None = None) -> str | None:
    """Explain why a URL is not acceptable evidence, or return None if it is."""
    try:
        parts = urlsplit(url)
        port = parts.port
    except ValueError:
        return "is not a valid URL"
    if parts.scheme != "https":
        return "must use HTTPS"
    if not parts.hostname:
        return "is not a valid URL"
    if parts.username or parts.password or port not in (None, 443):
        return "must not contain credentials or a custom port"
    host = parts.hostname.lower()
    if host == "learn.microsoft.com" and QA_PATH.match(parts.path):
        return "is Microsoft Q&A community content, which cannot be used as evidence"
    for (owner, allowed_host, prefix), types in OFFICIAL_SOURCES.items():
        if host == allowed_host and parts.path.startswith(prefix):
            if provider is not None and provider != owner:
                return f"belongs to {PROVIDERS[owner]}, so it cannot support a claim about {PROVIDERS[provider]}"
            if evidence_type is not None and evidence_type not in types:
                return f"does not match evidence type '{evidence_type}' (expected {' or '.join(sorted(types))})"
            return None
    return "is not an approved official source"


def _walk_text(value: Any, path: str = "") -> Iterator[tuple[str, str]]:
    if isinstance(value, str):
        yield path or "(root)", value
    elif isinstance(value, dict):
        for key, child in value.items():
            yield from _walk_text(child, f"{path}.{key}" if path else str(key))
    elif isinstance(value, list):
        for index, child in enumerate(value):
            yield from _walk_text(child, f"{path}[{index}]")


def _schema_path(parts: Any) -> str:
    path = ""
    for part in parts:
        path += f"[{part}]" if isinstance(part, int) else (f".{part}" if path else str(part))
    return path or "(root)"


def _duplicates(values: list[Any]) -> list[Any]:
    return sorted(value for value, count in Counter(values).items() if count > 1)


def schema_issues(name: str, record: dict[str, Any], schema: dict[str, Any]) -> list[Issue]:
    validator = Draft202012Validator(schema, format_checker=Draft202012Validator.FORMAT_CHECKER)
    return [Issue(name, _schema_path(e.absolute_path), e.message) for e in validator.iter_errors(record)]


def rule_issues(name: str, record: dict[str, Any], today: date | None = None) -> list[Issue]:
    """Check cross-field rules. The record must already satisfy the JSON Schema."""
    today = today or latest_calendar_date()
    issues: list[Issue] = []

    def add(where: str, message: str) -> None:
        issues.append(Issue(name, where, message))

    for where, text in _walk_text(record):
        if text.strip().lower() in PLACEHOLDERS:
            add(where, f"'{text}' is a placeholder; use null or remove the entry when a value is not known")

    provider = record["service"]["provider"]
    for index, resource_type in enumerate(record["service"]["resource_types"]):
        pattern = RESOURCE_TYPES.get(provider)
        if pattern and not pattern.fullmatch(resource_type):
            add(f"service.resource_types[{index}]", f"'{resource_type}' is not a {PROVIDERS[provider]} resource type name")

    evidence = {item["id"]: item for item in record["evidence"]}
    for duplicate in _duplicates([item["id"] for item in record["evidence"]]):
        add("evidence", f"duplicate evidence id '{duplicate}'")
    for duplicate in _duplicates([item["url"].rstrip("/") for item in record["evidence"]]):
        add("evidence", f"{duplicate} is cited more than once; use one entry")
    for index, item in enumerate(record["evidence"]):
        where = f"evidence[{index}]"
        if problem := official_source_problem(item["url"], record["service"]["provider"], item["type"]):
            add(f"{where}.url", f"{item['url']} {problem}")
        published, checked = parse_iso_date(item["published_date"]), parse_iso_date(item["last_checked"])
        for key, value in (("published_date", published), ("last_checked", checked)):
            if value and value > today:
                add(f"{where}.{key}", f"{value} is in the future")
        if published and checked and checked < published:
            add(f"{where}.last_checked", "is earlier than published_date")

    capabilities = record["capabilities"]
    for duplicate in _duplicates([cap["id"] for cap in capabilities]):
        add("capabilities", f"duplicate capability id '{duplicate}'")

    used_refs: set[str] = set()
    for index, cap in enumerate(capabilities):
        where = f"capabilities[{index}]({cap['id']})"
        used_refs.update(cap["evidence_refs"])
        for ref in cap["evidence_refs"]:
            if ref not in evidence:
                add(f"{where}.evidence_refs", f"'{ref}' does not match any evidence id")
        if not cap["evidence_refs"]:
            add(f"{where}.evidence_refs", "at least one official public reference is required")
        if cap["evidence_status"] == "confirmed":
            for ref in cap["evidence_refs"]:
                if ref in evidence and evidence[ref]["last_checked"] is None:
                    add(f"{where}.evidence_refs", f"'{ref}' has never been checked, so it cannot confirm a capability")

        status = cap["status"]
        scope = cap["connection_scope"]
        if status == "private_preview":
            add(f"{where}.status", "private-preview information must not be published in this catalog")
        if status in CLAIMED_STATUSES and cap["evidence_status"] == "insufficient_for_confirmation":
            add(f"{where}.status", f"'{status}' needs evidence; use not_publicly_confirmed")
        if status == "not_publicly_confirmed" and cap["evidence_status"] == "confirmed":
            add(f"{where}.evidence_status", "cannot be 'confirmed' when status is not_publicly_confirmed")
        # Only capabilities of a connection. Encryption at rest and key types correctly cover no connection.
        on_connections = cap["type"] in {"key_exchange", "transport_security"}
        if on_connections and status in AVAILABLE_STATUSES and not scope["supported"]:
            add(f"{where}.connection_scope.supported", f"must name a covered connection when status is {status}")
        if statement := cap.get("provider_statement"):
            for ref in statement["evidence_refs"]:
                if ref not in cap["evidence_refs"]:
                    add(f"{where}.provider_statement.evidence_refs", f"'{ref}' is not in the evidence_refs of this capability")
        elif cap["pqc_relevance"] == "hybrid_pqc":
            add(f"{where}.provider_statement", "is required for the hybrid PQC capability")
        if applies := cap.get("applies_to"):
            if record["schema_version"] == "2.1":
                add(f"{where}.applies_to", "needs schema_version 2.2")
            for ref in applies["evidence_refs"]:
                if ref not in cap["evidence_refs"]:
                    add(f"{where}.applies_to.evidence_refs", f"'{ref}' is not in the evidence_refs of this capability")
            for duplicate in _duplicates([item["product"] for item in applies.get("minimum_versions", [])]):
                add(f"{where}.applies_to.minimum_versions", f"'{duplicate}' has more than one minimum version")
            if status in {"not_publicly_confirmed", "documented_unsupported"}:
                add(f"{where}.applies_to", f"must be left out when status is {status}")
        if status == "documented_unsupported" and cap["evidence_status"] != "confirmed":
            add(f"{where}.status", "needs a page that explicitly says so; otherwise use not_publicly_confirmed")
        if status in {"not_publicly_confirmed", "documented_unsupported"}:
            if scope["supported"]:
                add(f"{where}.connection_scope.supported", f"must be empty when status is {status}")
            if cap["algorithms"]:
                add(f"{where}.algorithms", f"must be empty when status is {status}")

        listed = [entry["connection"] for group in scope.values() for entry in group]
        if not listed:
            add(f"{where}.connection_scope", "must name at least one connection")
        for duplicate in _duplicates(listed):
            add(f"{where}.connection_scope", f"'{duplicate}' is listed more than once")

        classes = {algorithm["class"] for algorithm in cap["algorithms"]}
        for algorithm in cap["algorithms"]:
            is_hybrid_name = bool(HYBRID_NAME.search(algorithm["name"]))
            if is_hybrid_name != (algorithm["class"] == "hybrid_pqc"):
                add(f"{where}.algorithms", f"'{algorithm['name']}' does not fit class '{algorithm['class']}'")
        if cap["pqc_relevance"] == "hybrid_pqc":
            if cap["type"] != "key_exchange":
                add(f"{where}.type", "must be key_exchange when pqc_relevance is hybrid_pqc")
            if status in CLAIMED_STATUSES and "hybrid_pqc" not in classes:
                add(f"{where}.algorithms", "a claimed hybrid PQC capability must name a hybrid algorithm")
        elif "hybrid_pqc" in classes and cap["type"] != "key_encapsulation":
            add(f"{where}.pqc_relevance", "must be hybrid_pqc when a hybrid algorithm is listed")

    for unused in sorted(set(evidence) - used_refs):
        add("evidence", f"'{unused}' is not referenced by any capability")

    config, hybrid = record["configuration"], hybrid_capability(record)
    if hybrid is None:
        add("capabilities", "exactly one capability must have pqc_relevance hybrid_pqc, even if unconfirmed")
    else:
        verification = record["verification"]
        if verification["evidence_status"] != hybrid["evidence_status"]:
            add("verification.evidence_status", f"must match the '{hybrid['id']}' capability")
        flags_known = config["customer_action_required"] is not None and config["configurable"] is not None
        if (hybrid["status"] in CLAIMED_STATUSES) != flags_known:
            add("configuration", "flags must be true/false for a claimed hybrid capability and null otherwise")
        documented = {a["name"] for a in hybrid["algorithms"]}
        for index, policy in enumerate(config["policies"]):
            for group in policy["hybrid_groups"]:
                if group not in documented:
                    add(f"configuration.policies[{index}].hybrid_groups", f"'{group}' is not a documented algorithm")
        if hybrid["evidence_status"] == "confirmed" and verification["last_verified"] is None:
            add("verification.last_verified", "is required when evidence_status is confirmed")

    reviewer, reviewed = record["verification"]["reviewed_by"], parse_iso_date(record["verification"]["reviewed_on"])
    if (reviewer is None) != (reviewed is None):
        add("verification.reviewed_on", "reviewed_by and reviewed_on must both be set or both be null")
    if reviewed and reviewed > today:
        add("verification.reviewed_on", f"{reviewed} is in the future")
    if reviewer and re.search(r"\bpending\b", record["verification"]["method"], re.IGNORECASE):
        add("verification.method", "still says that review is pending, but reviewed_by is set")

    verified = parse_iso_date(record["verification"]["last_verified"])
    if verified:
        if verified > today:
            add("verification.last_verified", f"{verified} is in the future")
        checks = [d for item in record["evidence"] if (d := parse_iso_date(item["last_checked"]))]
        if not checks or verified > max(checks):
            add("verification.last_verified", "is later than every evidence last_checked date")
    return issues


def load_and_validate(
    catalog_dir: Path = CATALOG_DIR, schema: dict[str, Any] | None = None, today: date | None = None
) -> LoadedCatalog:
    """Load every record and collect all problems instead of stopping at the first one."""
    schema = schema or load_schema()
    result = LoadedCatalog()
    paths = sorted(p for p in catalog_dir.rglob("*") if p.suffix in {".yaml", ".yml"}) if catalog_dir.is_dir() else []
    if not paths:
        result.issues.append(Issue(str(catalog_dir), "(directory)", "no YAML records found"))

    owners: dict[str, str] = {}
    for path in paths:
        name = path.relative_to(catalog_dir).as_posix()
        try:
            text = path.read_text(encoding="utf-8")
            record = parse_record(text)
        except (CatalogError, UnicodeDecodeError) as exc:
            result.issues.append(Issue(name, "(file)", str(exc)))
            continue
        # The raw text is scanned so that YAML comments are covered too.
        for number, line in enumerate(text.splitlines(), start=1):
            if match := CONFIDENTIAL_MARKERS.search(line):
                result.issues.append(
                    Issue(name, f"line {number}", f"possible confidential or private-preview text: '{match.group(0)}'")
                )
        problems = schema_issues(name, record, schema)
        if not problems:
            problems = rule_issues(name, record, today)
            service_id = record["service"]["id"]
            if service_id in owners:
                problems.append(Issue(name, "service.id", f"'{service_id}' is already used by {owners[service_id]}"))
            owners.setdefault(service_id, name)
            if service_id != path.stem:
                problems.append(Issue(name, "service.id", f"'{service_id}' must match the file name"))
            if path.parent != catalog_dir / record["service"]["provider"]:
                problems.append(Issue(name, "service.provider", f"the file must be in catalog/{record['service']['provider']}/"))
        result.issues.extend(problems)
        result.records[name] = record
    result.issues.sort()
    return result


# --- Derived values. The dashboard displays these and never recomputes them. ---


def hybrid_capability(record: dict[str, Any]) -> dict[str, Any] | None:
    matches = [cap for cap in record["capabilities"] if cap["pqc_relevance"] == "hybrid_pqc"]
    return matches[0] if len(matches) == 1 else None


def evidence_checked(record: dict[str, Any]) -> str | None:
    """The oldest check among the pages behind the hybrid claim. One stale page makes the claim stale."""
    cap = hybrid_capability(record)
    refs = set(cap["evidence_refs"]) if cap else set()
    dates = [item["last_checked"] for item in record["evidence"] if item["id"] in refs]
    return min(dates) if dates and all(dates) else None


def requires_review(capability: dict[str, Any]) -> bool:
    """True when the evidence does not settle the recorded status."""
    if capability["status"] in CLAIMED_STATUSES:
        return capability["evidence_status"] != "confirmed"
    return capability["evidence_status"] in {"conflicting_evidence", "partially_confirmed"}


def has_confirmed_hybrid_pqc(record: dict[str, Any]) -> bool:
    """Documented, usable hybrid PQC key exchange. TLS 1.3 or AES-256 alone never qualifies."""
    cap = hybrid_capability(record)
    return (
        cap is not None
        and cap["type"] == "key_exchange"
        and cap["status"] in AVAILABLE_STATUSES
        and cap["evidence_status"] == "confirmed"
        and any(algorithm["class"] == "hybrid_pqc" for algorithm in cap["algorithms"])
    )
