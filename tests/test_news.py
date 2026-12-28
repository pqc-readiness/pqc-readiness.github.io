from __future__ import annotations

import json
from datetime import date

import pytest

import update_news as news

TODAY = date(2026, 6, 1)
SOURCE = {"id": "example", "name": "Example", "publisher": "standards", "url": "https://example.org/feed", "match": "title", "hosts": ["example.org"]}


def rss(*items: str) -> bytes:
    return f"<rss><channel><title>Feed</title>{''.join(items)}</channel></rss>".encode()


def item(title="ML-KEM is here", link="https://example.org/a", published="Mon, 25 May 2026 10:00:00 GMT", extra="") -> str:
    return f"<item><title>{title}</title><link>{link}</link><pubDate>{published}</pubDate>{extra}</item>"


def merge(found, previous=(), today=TODAY):
    return news.merge(list(previous), [SOURCE], {"example": found}, today)


def test_configured_sources_are_valid():
    sources = news.load_sources()
    assert {s["publisher"] for s in sources} == set(news.PUBLISHERS)


def test_reads_rss_items():
    assert news.parse_feed(rss(item()), SOURCE) == [
        {"title": "ML-KEM is here", "url": "https://example.org/a", "published": "2026-05-25", "source": "example"}
    ]


def test_reads_atom_and_skips_comment_links():
    body = b"""<feed xmlns="http://www.w3.org/2005/Atom"><entry><title>Post-quantum HTTPS</title><published>2026-05-20T09:00:00.007-07:00</published>
    <link rel="replies" href="https://example.org/comments"/><link rel="alternate" href="http://example.org/post"/></entry></feed>"""
    assert news.parse_feed(body, SOURCE)[0] == {
        "title": "Post-quantum HTTPS", "url": "https://example.org/post", "published": "2026-05-20", "source": "example"
    }  # fmt: skip


@pytest.mark.parametrize("title", ["Post-quantum TLS", "Quantum-safe keys", "PQC migration", "X25519MLKEM768 and ML-KEM", "ML-DSA certificates", "FIPS 204 update"])
def test_keeps_on_topic_titles(title):
    assert news.parse_feed(rss(item(title)), SOURCE)


@pytest.mark.parametrize("title", ["TLS 1.3 everywhere", "AES-256 by default", "Quantum computing chip announced"])
def test_drops_off_topic_titles(title):
    assert news.parse_feed(rss(item(title, extra="<description>ML-KEM</description>")), SOURCE) == []


def test_text_match_reads_the_summary_but_not_tags():
    source = {**SOURCE, "match": "text"}
    assert news.parse_feed(rss(item("Stronger keys", extra="<description>About ML-KEM</description>")), source)
    assert not news.parse_feed(rss(item("Awards", extra="<category>Post-Quantum</category>")), source)


@pytest.mark.parametrize(
    "link", ["https://evil.example/a", "javascript:alert(1)", "https://example.org.evil.example/", "https://user:pw@example.org/a", "https://example.org:8443/a", "", "https://[bad"]
)
def test_rejects_links_to_other_places(link):
    assert news.parse_feed(rss(item(link=link)), SOURCE) == []


def test_titles_become_plain_text():
    found = news.parse_feed(rss(item("&lt;script&gt;x&lt;/script&gt; PQC &amp;amp; you\u202e\n now")), SOURCE)
    assert found[0]["title"] == "x PQC & you now"
    assert len(news.parse_feed(rss(item("PQC " + "a" * 500)), SOURCE)[0]["title"]) == news.MAX_TITLE


@pytest.mark.parametrize("body", [b"<html><body/></html>", b"not xml", b'<!DOCTYPE x [<!ENTITY a "b">]><rss/>'])
def test_rejects_what_is_not_a_plain_feed(body):
    with pytest.raises(news.NewsError):
        news.parse_feed(body, SOURCE)


@pytest.mark.parametrize("text", ["Mon, 07 Dec 2026 18:20:41 Z", "2026-12-07T18:20:41Z", "Mon, 07 Dec 2026 18:20:41 GMT"])
def test_reads_feed_dates(text):
    assert news.parse_date(text) == date(2026, 12, 7)


def test_items_without_a_date_are_dropped_not_dated_today():
    assert news.parse_feed(rss(item(published="soon")), SOURCE) == []


def test_failed_feed_keeps_items_and_check_date():
    first = merge(news.parse_feed(rss(item()), SOURCE), today=date(2026, 5, 30))
    second = merge(None, [first])
    assert second["items"] == first["items"]
    assert second["sources"][0]["last_checked"] == "2026-05-30"


def test_merge_removes_duplicates_old_and_future_items_and_sorts():
    make = lambda url, day: {"title": "PQC", "url": f"https://example.org/{url}", "published": day, "source": "example"}  # noqa: E731
    previous = {"items": [make("a", "2026-05-01"), make("old", "2025-01-01")]}
    result = merge([make("a", "2026-05-01"), make("b", "2026-05-09"), make("future", "2026-07-01")], [previous])
    assert [i["url"][-1] for i in result["items"]] == ["b", "a"]


def test_earlier_items_are_validated_again():
    good = {"title": "PQC", "url": "https://example.org/a", "published": "2026-05-01", "source": "example"}
    bad = [{**good, "url": "https://evil.example/"}, {**good, "source": "gone"}, {**good, "extra": "x"}, {**good, "title": 5}, "text", None]
    assert merge([], [{"items": [*bad, good]}])["items"] == [good]


def run(tmp_path, get, *args):
    output = tmp_path / "items.json"
    return news.main(["--output", str(output), *args], get=get, today=TODAY), output


def test_repeat_run_with_the_same_feeds_changes_nothing(tmp_path):
    body = rss(item("ML-KEM", "https://aws.amazon.com/a"))
    code, output = run(tmp_path, lambda _url: body)
    before = output.read_bytes()
    assert code == 0 and json.loads(before)["items"]
    assert run(tmp_path, lambda _url: body)[0] == 0
    assert output.read_bytes() == before


def test_all_feeds_failing_is_an_error_but_keeps_items(tmp_path):
    run(tmp_path, lambda _url: rss(item("ML-KEM", "https://aws.amazon.com/a")))

    def fail(_url):
        raise news.NewsError("HTTP 503")

    code, output = run(tmp_path, fail)
    assert code == 1 and json.loads(output.read_bytes())["items"]


def test_published_news_may_be_missing_but_not_broken(tmp_path):
    def get(status):
        def inner(url):
            if url == "https://site.example/news.json":
                raise news.NewsError(status)
            return rss()

        return inner

    args = ("--previous", "https://site.example/news.json")
    assert run(tmp_path, get("HTTP 404"), *args)[0] == 0
    assert run(tmp_path, get("HTTP 500"), *args)[0] == 1
