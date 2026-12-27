"""Generate the static JSON catalog that the dashboard reads.

The output depends only on the records. It holds a content hash instead of a build time, so
the same input always produces the same bytes.
"""

from __future__ import annotations

import argparse
import hashlib
import json
import sys
from collections import Counter
from pathlib import Path
from typing import Any

from catalog_lib import CATALOG_DIR, ROOT, has_confirmed_hybrid_pqc, hybrid_capability, load_and_validate, requires_review

DEFAULT_OUTPUT = ROOT / "dashboard" / "public" / "catalog.json"
FORMAT_VERSION = "1.0"


def build_service(record: dict[str, Any]) -> dict[str, Any]:
    hybrid = hybrid_capability(record)
    assert hybrid is not None  # guaranteed by validation
    capabilities = [{**cap, "requires_review": requires_review(cap)} for cap in record["capabilities"]]
    return {
        **record,
        "capabilities": capabilities,
        "derived": {
            "hybrid_pqc_capability_id": hybrid["id"],
            "hybrid_pqc_status": hybrid["status"],
            "confirmed_hybrid_pqc": has_confirmed_hybrid_pqc(record),
            "requires_review": any(cap["requires_review"] for cap in capabilities),
        },
    }


def build_summary(services: list[dict[str, Any]]) -> dict[str, Any]:
    statuses = Counter(service["derived"]["hybrid_pqc_status"] for service in services)
    dates = sorted(d for service in services if (d := service["verification"]["last_verified"]))
    return {
        "total_services": len(services),
        "confirmed_hybrid_pqc": sum(service["derived"]["confirmed_hybrid_pqc"] for service in services),
        "public_preview": statuses["public_preview"],
        "phased_rollout": statuses["phased_rollout"],
        "not_publicly_confirmed": statuses["not_publicly_confirmed"],
        "requires_review": sum(service["derived"]["requires_review"] for service in services),
        "last_verified": dates[-1] if dates else None,
        "oldest_verified": dates[0] if dates else None,
        "categories": sorted({service["service"]["category"] for service in services}),
    }


def build_catalog(records: list[dict[str, Any]]) -> dict[str, Any]:
    services = sorted((build_service(record) for record in records), key=lambda s: s["service"]["id"])
    body = {"summary": build_summary(services), "services": services}
    canonical = json.dumps(body, sort_keys=True, ensure_ascii=False, separators=(",", ":"))
    return {
        "format_version": FORMAT_VERSION,
        "content_hash": hashlib.sha256(canonical.encode("utf-8")).hexdigest(),
        **body,
    }


def render(catalog: dict[str, Any]) -> bytes:
    return (json.dumps(catalog, sort_keys=True, ensure_ascii=False, indent=2) + "\n").encode("utf-8")


def main(argv: list[str] | None = None) -> int:
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--catalog", type=Path, default=CATALOG_DIR, help="directory of YAML records")
    parser.add_argument("--output", type=Path, default=DEFAULT_OUTPUT, help="JSON file to write")
    args = parser.parse_args(argv)

    result = load_and_validate(args.catalog)
    if result.issues:
        for issue in result.issues:
            print(f"ERROR {issue}", file=sys.stderr)
        print("\nCatalog not built because validation failed.", file=sys.stderr)
        return 1

    catalog = build_catalog(list(result.records.values()))
    args.output.parent.mkdir(parents=True, exist_ok=True)
    args.output.write_bytes(render(catalog))
    print(f"Wrote {args.output} ({catalog['summary']['total_services']} services, {catalog['content_hash'][:12]}).")
    return 0


if __name__ == "__main__":
    sys.exit(main())
