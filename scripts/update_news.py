"""Collect recent post-quantum headlines from official feeds into news/items.json.

News is separate from the catalog: nothing here reads or changes a service record. Only the
headline, link, date and source are kept. A feed that cannot be read keeps its earlier items.
"""

from __future__ import annotations

import argparse
import json
import re
import sys
import xml.etree.ElementTree as ET
from collections.abc import Callable
from concurrent.futures import ThreadPoolExecutor
from datetime import date, datetime, timedelta, timezone
from email.utils import parsedate_to_datetime
from html import unescape
from pathlib import Path
from typing import Any
from urllib.parse import urlsplit, urlunsplit

import requests
import yaml

from catalog_lib import PROVIDERS, ROOT

SOURCES_PATH = ROOT / "news" / "sources.yaml"
ITEMS_PATH = ROOT / "news" / "items.json"
FORMAT_VERSION = "1.0"
USER_AGENT = "pqc-readiness-news/1.0 (feed reader)"
TIMEOUT = (10, 30)
MAX_BYTES = 15_000_000
MAX_AGE = timedelta(days=365)
MAX_ITEMS = 100
MAX_TITLE = 200

PUBLISHERS = {**PROVIDERS, "standards": "Standards and government"}
ON_TOPIC = re.compile(
    r"post-?\s?quantum|quantum[- ](safe|resistan|secur)|\bPQC?\b|\bPQ-?TLS\b|\bML-?(KEM|DSA)\b|\bSLH-?DSA\b|FIPS 20[3-6]\b", re.IGNORECASE
)
Fetch = Callable[[str], bytes]


class NewsError(Exception):
    """A feed or news file cannot be used."""


def load_sources(path: Path = SOURCES_PATH) -> list[dict[str, Any]]:
    sources = (yaml.safe_load(path.read_text(encoding="utf-8")) or {}).get("sources") or []
    keys, seen = {"id", "name", "publisher", "url", "match", "hosts"}, set()
    for source in sources:
        if set(source) != keys:
            raise NewsError(f"{source.get('id', '(no id)')}: needs exactly these fields: {', '.join(sorted(keys))}")
        if source["id"] in seen:
            raise NewsError(f"{source['id']}: duplicate id")
        if source["publisher"] not in PUBLISHERS or source["match"] not in {"title", "text"} or not source["hosts"]:
            raise NewsError(f"{source['id']}: unknown publisher or match value, or no hosts")
        if not source["url"].startswith("https://"):
            raise NewsError(f"{source['id']}: url must use HTTPS")
        seen.add(source["id"])
    if not sources:
        raise NewsError("no news sources are configured")
    return sources


def fetch(url: str) -> bytes:
    """Download one feed. Only HTTPS is followed, and the size is capped."""
    with requests.get(url, headers={"User-Agent": USER_AGENT}, timeout=TIMEOUT, stream=True) as response:
        if any(not hop.url.startswith("https://") for hop in [*response.history, response]):
            raise NewsError("redirected to an address without HTTPS")
        if response.status_code != 200:
            raise NewsError(f"HTTP {response.status_code}")
        body = bytearray()
        for chunk in response.iter_content(65536):
            body += chunk
            if len(body) > MAX_BYTES:
                raise NewsError("feed is too large")
        return bytes(body)


def _local(element: ET.Element) -> str:
    return element.tag.rsplit("}", 1)[-1]


def _child_text(item: ET.Element, *names: str) -> str:
    for name in names:
        for child in item:
            if _local(child) == name and (child.text or "").strip():
                return child.text or ""
    return ""


def plain(text: str) -> str:
    """Feed text as one plain line. Markup is dropped, never rendered."""
    without_tags = re.sub(r"<[^>]{0,2000}>", " ", unescape(text))
    return re.sub(r"\s+", " ", "".join(c if c.isprintable() else " " for c in without_tags)).strip()


def _link(item: ET.Element) -> str:
    links = [child for child in item if _local(child) == "link"]
    for link in links:  # Atom: skip links to comments and edit pages.
        if link.get("href") and link.get("rel", "alternate") == "alternate":
            return link.get("href", "")
    return next((link.text.strip() for link in links if link.text and link.text.strip()), "")


def clean_url(url: str, hosts: list[str]) -> str | None:
    """The HTTPS form of a link to one of the source's own hosts, or None."""
    try:
        parts = urlsplit(url.strip())
        port = parts.port
    except ValueError:
        return None
    if parts.scheme not in {"http", "https"} or parts.hostname not in hosts or parts.username or parts.password or port:
        return None
    return urlunsplit(("https", parts.hostname, parts.path, parts.query, ""))


def parse_date(text: str) -> date | None:
    text = text.strip()
    try:
        return datetime.fromisoformat(text.replace("Z", "+00:00")).date()
    except ValueError:
        pass
    try:
        # Some feeds append "Z" where RFC 822 expects a zone name.
        return parsedate_to_datetime(re.sub(r"\sZ$", " GMT", text)).date()
    except (ValueError, TypeError, IndexError):
        return None


def parse_feed(body: bytes, source: dict[str, Any]) -> list[dict[str, str]]:
    if re.search(rb"<!(DOCTYPE|ENTITY)", body, re.IGNORECASE):
        raise NewsError("feed contains a document type declaration, which is not accepted")
    try:
        root = ET.fromstring(body)
    except ET.ParseError as exc:
        raise NewsError(f"not valid XML: {exc}") from exc
    if _local(root) not in {"rss", "feed", "RDF"}:
        raise NewsError("not an RSS or Atom feed")
    items = []
    for element in root.iter():
        if _local(element) not in {"item", "entry"}:
            continue
        title = plain(_child_text(element, "title"))
        text = title
        if source["match"] == "text":
            text = f"{title} {plain(_child_text(element, 'description', 'summary'))}"
        url = clean_url(_link(element), source["hosts"])
        published = parse_date(_child_text(element, "pubDate", "published", "date", "updated"))
        if title and url and published and ON_TOPIC.search(text):
            title = title if len(title) <= MAX_TITLE else title[: MAX_TITLE - 1].rstrip() + "…"
            items.append({"title": title, "url": url, "published": published.isoformat(), "source": source["id"]})
    return items


def _valid_item(item: Any, sources: dict[str, dict[str, Any]]) -> bool:
    """Earlier items are checked again, because they can come from the published site."""
    return (
        isinstance(item, dict)
        and set(item) == {"title", "url", "published", "source"}
        and all(isinstance(value, str) for value in item.values())
        and item["source"] in sources
        and clean_url(item["url"], sources[item["source"]]["hosts"]) == item["url"]
        and bool(re.fullmatch(r"\d{4}-\d{2}-\d{2}", item["published"]))
        and parse_date(item["published"]) is not None
        and 0 < len(item["title"]) <= MAX_TITLE
    )


def merge(previous: list[dict[str, Any]], sources: list[dict[str, Any]], found: dict[str, list[dict[str, str]] | None], today: date) -> dict[str, Any]:
    """Combine earlier files with this run. A value of None in found means the feed failed."""
    by_id = {source["id"]: source for source in sources}
    items: dict[str, dict[str, str]] = {}
    checked: dict[str, str] = {}
    for old in previous:
        for item in old.get("items") or []:
            if _valid_item(item, by_id):
                items[item["url"]] = item
        for entry in old.get("sources") or []:
            if isinstance(entry, dict) and entry.get("id") in by_id and (day := parse_date(str(entry.get("last_checked") or ""))) and day <= today:
                checked[entry["id"]] = max(checked.get(entry["id"], ""), day.isoformat())
    for source_id, fresh in found.items():
        if fresh is not None:
            checked[source_id] = today.isoformat()
            items.update({item["url"]: item for item in fresh})
    # One day of tolerance, because feeds use different time zones.
    oldest, newest = (today - MAX_AGE).isoformat(), (today + timedelta(days=1)).isoformat()
    recent = sorted((i for i in items.values() if oldest <= i["published"] <= newest), key=lambda i: (i["title"], i["url"]))
    recent.sort(key=lambda i: i["published"], reverse=True)
    return {
        "format_version": FORMAT_VERSION,
        "publishers": [{"id": key, "name": name} for key, name in sorted(PUBLISHERS.items(), key=lambda p: (p[0] == "standards", p[1].lower()))],
        "sources": [{"id": s["id"], "name": s["name"], "publisher": s["publisher"], "last_checked": checked.get(s["id"])} for s in sources],
        "items": recent[:MAX_ITEMS],
    }


def render(news: dict[str, Any]) -> bytes:
    return (json.dumps(news, ensure_ascii=False, indent=2) + "\n").encode("utf-8")


def load_news(body: bytes) -> dict[str, Any]:
    try:
        news = json.loads(body)
    except ValueError as exc:
        raise NewsError(f"not valid JSON: {exc}") from exc
    if not isinstance(news, dict) or str(news.get("format_version", "")).split(".")[0] != FORMAT_VERSION.split(".")[0]:
        raise NewsError("unsupported news format")
    return news


def main(argv: list[str] | None = None, get: Fetch = fetch, today: date | None = None) -> int:
    sys.stdout.reconfigure(errors="replace")  # type: ignore[union-attr]
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--output", type=Path, default=ITEMS_PATH)
    parser.add_argument("--previous", metavar="URL", help="also keep items from an already published news.json")
    args = parser.parse_args(argv)
    today = today or datetime.now(timezone.utc).date()

    try:
        sources = load_sources()
        previous = [load_news(args.output.read_bytes())] if args.output.exists() else []
        if args.previous:
            try:
                previous.append(load_news(get(args.previous)))
            except NewsError as exc:
                if str(exc) != "HTTP 404":  # 404 is normal before the first deployment.
                    raise NewsError(f"published news could not be read: {exc}") from exc
    except (NewsError, requests.RequestException) as exc:
        print(f"ERROR {exc}", file=sys.stderr)
        return 1

    def collect(source: dict[str, Any]) -> list[dict[str, str]] | str:
        try:
            return parse_feed(get(source["url"]), source)
        except (NewsError, requests.RequestException) as exc:
            return plain(str(exc))[:200] or type(exc).__name__

    with ThreadPoolExecutor(max_workers=4) as pool:
        results = dict(zip((s["id"] for s in sources), pool.map(collect, sources), strict=True))
    for source in sources:
        result = results[source["id"]]
        print(f"FAILED {source['name']}: {result}" if isinstance(result, str) else f"OK     {source['name']}: {len(result)} matching items")
    failed = [source["id"] for source in sources if isinstance(results[source["id"]], str)]
    news = merge(previous, sources, {key: None if isinstance(value, str) else value for key, value in results.items()}, today)
    args.output.parent.mkdir(parents=True, exist_ok=True)
    args.output.write_bytes(render(news))
    print(f"\nWrote {len(news['items'])} items to {args.output}. {len(failed)} of {len(sources)} feeds could not be read.")
    return 1 if len(failed) == len(sources) else 0


if __name__ == "__main__":
    sys.exit(main())
