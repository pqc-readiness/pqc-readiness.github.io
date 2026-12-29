"""Generate the static JSON files that the dashboard reads: catalog.json and news.json.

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

from catalog_lib import CATALOG_DIR, PROVIDERS, ROOT, evidence_checked, has_confirmed_hybrid_pqc, hybrid_capability, load_and_validate, requires_review
from update_news import ITEMS_PATH, NewsError, load_news
from update_news import render as render_news

DEFAULT_OUTPUT = ROOT / "dashboard" / "public" / "catalog.json"
FORMAT_VERSION = "2.2"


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
            "evidence_checked": evidence_checked(record),
            "review_state": "reviewed" if record["verification"]["reviewed_by"] else "pending",
        },
    }


def build_summary(services: list[dict[str, Any]]) -> dict[str, Any]:
    statuses = Counter(service["derived"]["hybrid_pqc_status"] for service in services)
    used = {service["service"]["provider"] for service in services}
    dates = sorted(d for service in services if (d := service["verification"]["last_verified"]))
    checked = sorted(d for service in services if (d := service["derived"]["evidence_checked"]))
    return {
        "total_services": len(services),
        "confirmed_hybrid_pqc": sum(service["derived"]["confirmed_hybrid_pqc"] for service in services),
        "public_preview": statuses["public_preview"],
        "phased_rollout": statuses["phased_rollout"],
        "not_publicly_confirmed": statuses["not_publicly_confirmed"],
        "documented_unsupported": statuses["documented_unsupported"],
        "requires_review": sum(service["derived"]["requires_review"] for service in services),
        "pending_human_review": sum(service["derived"]["review_state"] == "pending" for service in services),
        "last_checked": checked[-1] if checked else None,
        "oldest_checked": checked[0] if checked else None,
        "last_verified": dates[-1] if dates else None,
        "oldest_verified": dates[0] if dates else None,
        "providers": [{"id": key, "name": name} for key, name in sorted(PROVIDERS.items(), key=lambda p: p[1].lower()) if key in used],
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
    parser.add_argument("--news", type=Path, default=ITEMS_PATH, help="news file to publish next to the catalog")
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
    try:
        news = load_news(args.news.read_bytes())
    except (OSError, NewsError) as exc:
        print(f"ERROR {args.news}: {exc}", file=sys.stderr)
        return 1
    news_output = args.output.with_name("news.json")
    news_output.write_bytes(render_news(news))
    print(f"Wrote {news_output} ({len(news['items'])} news items).")
    return 0


if __name__ == "__main__":
    sys.exit(main())
