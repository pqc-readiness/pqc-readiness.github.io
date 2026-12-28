import json
import socket
import subprocess
import sys
import threading

import pytest

import serve

HYBRID = "CONNECTED(1)\nNegotiated TLS1.3 group: X25519MLKEM768\nNew, TLSv1.3, Cipher is TLS_AES_256_GCM_SHA384\n"
CLASSICAL = "CONNECTED(1)\nPeer Temp Key: X25519, 253 bits\nNew, TLSv1.3, Cipher is TLS_AES_256_GCM_SHA384\n"
NONE = "Negotiated TLS1.3 group: <NULL>\nNew, (NONE), Cipher is (NONE)\n"
REFUSED = "1C:error:0A000410:SSL routines:ssl3_read_bytes:ssl/tls alert handshake failure:x.c:918:SSL alert number 40\nCONNECTED(1)\n" + NONE
CLOSED = "CONNECTED(1)\n" + NONE
OWN = {"Host": "localhost:4173", "Origin": "http://localhost:4173", "X-PQC-Test": "1"}


@pytest.fixture
def openssl(monkeypatch):
    """Answer each group with prepared output and record the commands."""
    commands = []

    def use(answers, default=REFUSED):
        def run(command, **_kwargs):
            commands.append(command)
            answer = answers.get(command[-1], default)
            if isinstance(answer, Exception):
                raise answer
            return type("Run", (), {"stdout": answer.encode()})()

        monkeypatch.setattr(serve.subprocess, "run", run)
        return commands

    return use


def test_reports_the_hybrid_group_that_worked(openssl):
    commands = openssl({"X25519MLKEM768": HYBRID, serve.CLASSICAL_GROUPS: CLASSICAL})
    result = serve.probe_endpoint("openssl", "a.example", 443)
    assert result["verdict"] == "hybrid"
    assert [item["result"] for item in result["hybrid"]] == ["accepted", "refused", "refused"]
    assert sorted(command[-1] for command in commands) == sorted([*serve.HYBRID_GROUPS, serve.CLASSICAL_GROUPS])
    assert all("-tls1_3" in command and "a.example:443" in command for command in commands)


def test_says_no_only_when_classical_works_and_every_hybrid_group_is_refused(openssl):
    openssl({serve.CLASSICAL_GROUPS: CLASSICAL})
    assert serve.probe_endpoint("openssl", "a.example", 443)["verdict"] == "no_hybrid"


@pytest.mark.parametrize(
    "answers",
    [
        {},  # Classical refused too.
        {serve.CLASSICAL_GROUPS: CLASSICAL, "SecP384r1MLKEM1024": CLOSED},
        {serve.CLASSICAL_GROUPS: CLASSICAL, "X25519MLKEM768": subprocess.TimeoutExpired("openssl", 10)},
    ],
)
def test_unclear_answers_stay_inconclusive(openssl, answers):
    openssl(answers)
    assert serve.probe_endpoint("openssl", "a.example", 443)["verdict"] == "inconclusive"


def test_explains_a_missing_answer():
    assert "not found" in serve.no_answer_reason("error:10080002:BIO routines:BIO_lookup_ex:system lib")
    assert "Could not connect" in serve.no_answer_reason("BIO_connect:connect error")
    assert "closed" in serve.no_answer_reason(CLOSED)


def test_accepts_only_a_host_and_port():
    assert serve.parse_endpoint("a.example:8443") == ("a.example", 8443)
    for bad in [None, 5, "", "a.example", "-help:443", "a.example:0", "a.example:70000", "a.example:443\n", "a b:443", "a;b:443", "$(x):443", "https://a.example:443"]:
        assert serve.parse_endpoint(bad) is None, bad


@pytest.mark.parametrize(
    "change",
    [
        {"Host": "evil.example:4173", "Origin": "http://evil.example:4173"},  # A name pointed at this computer.
        {"Origin": "https://evil.example"},
        {"Origin": None},
        {"X-PQC-Test": None},
        {"Host": "localhost:9999"},
    ],
)
def test_refuses_other_websites(change):
    assert serve.is_own_page(OWN, 4173)
    assert not serve.is_own_page({**OWN, **change}, 4173)


def test_powershell_output_uses_the_same_verdict_rules(monkeypatch):
    refused = [{"groups": group, "result": "refused", "group": None, "output": []} for group in serve.HYBRID_GROUPS]
    answer = {"hybrid": refused, "classical": {"result": "accepted"}, "windows": None}
    monkeypatch.setattr(serve.subprocess, "run", lambda *_args, **_kwargs: type("Run", (), {"stdout": json.dumps(answer).encode()})())
    assert serve.probe_with_powershell("powershell", "a.example", 443)["verdict"] == "no_hybrid"


@pytest.mark.parametrize("output", [b"", b"not json", b"{}", b"[]"])
def test_a_broken_powershell_run_is_an_error_not_a_verdict(monkeypatch, output):
    monkeypatch.setattr(serve.subprocess, "run", lambda *_args, **_kwargs: type("Run", (), {"stdout": output})())
    with pytest.raises(serve.ProbeError):
        serve.probe_with_powershell("powershell", "a.example", 443)


RETRY = bytes.fromhex("CF21AD74E59A6111BE1D8C021E65B891C2A211167ABB8C5E079E09E2C8A8339C")


def server_hello(group, random=RETRY):
    extensions = bytes.fromhex("002b00020304") + b"\x00\x33\x00\x02" + group
    body = b"\x03\x03" + random + b"\x00" + b"\x13\x01\x00" + len(extensions).to_bytes(2, "big") + extensions
    message = b"\x02" + len(body).to_bytes(3, "big") + body
    return b"\x16\x03\x03" + len(message).to_bytes(2, "big") + message


ALERT_40, ALERT_80 = bytes.fromhex("15030300020228"), bytes.fromhex("15030300020250")
X25519, HYBRID_ID = b"\x00\x1d", b"\x11\xec"


@pytest.mark.skipif(sys.platform != "win32", reason="needs Windows PowerShell")
@pytest.mark.parametrize(
    ("classical", "hybrid", "expected"),
    [
        (server_hello(X25519), server_hello(HYBRID_ID), "hybrid"),
        (server_hello(X25519), ALERT_40, "no_hybrid"),
        (server_hello(X25519), ALERT_80, "inconclusive"),  # Internal error, not a refusal.
        (server_hello(X25519), server_hello(X25519), "inconclusive"),  # A group that was not offered.
        (server_hello(X25519), server_hello(HYBRID_ID, b"1" * 32), "inconclusive"),  # Not a HelloRetryRequest.
        (server_hello(X25519), b"HTTP/1.1 400 Bad Request\r\n\r\n", "inconclusive"),
        (server_hello(X25519), b"", "inconclusive"),
        (ALERT_40, ALERT_40, "inconclusive"),
    ],
)
def test_powershell_script_reads_server_answers(classical, hybrid, expected):
    """Run the real script against a server on this computer that sends prepared bytes."""
    with socket.create_server(("127.0.0.1", 0)) as server:

        def answer():
            for reply in [classical, hybrid, hybrid, hybrid]:
                connection, _ = server.accept()
                with connection:
                    connection.recv(4096)
                    connection.sendall(reply)

        threading.Thread(target=answer, daemon=True).start()
        result = serve.probe_with_powershell(serve.find_powershell(), "127.0.0.1", server.getsockname()[1])
    assert result["verdict"] == expected
    assert result["classical"]["groups"] == serve.CLASSICAL_GROUPS
    assert [item["groups"] for item in result["hybrid"]] == serve.HYBRID_GROUPS


HELLO = bytes.fromhex("160301000a01000006") + b"\x00" * 6


def test_relays_only_a_client_hello():
    assert serve.parse_hello(HELLO.hex()) == HELLO
    http = b"GET / HTTP/1.1\r\n\r\n"
    for bad in [None, 5, "", "zz", http.hex(), (HELLO + b"x").hex(), HELLO[:-1].hex(), b"\x17".hex() + HELLO[1:].hex(), (HELLO + http).hex()]:
        assert serve.parse_hello(bad) is None, bad


class FakeConnection:
    def __init__(self, *chunks):
        self.chunks, self.sent = list(chunks), b""

    def __enter__(self):
        return self

    def __exit__(self, *_error):
        return None

    def sendall(self, data):
        self.sent += data

    def recv(self, size):
        if not self.chunks:
            return b""
        if isinstance(self.chunks[0], Exception):
            raise self.chunks.pop(0)
        chunk, rest = self.chunks[0][:size], self.chunks[0][size:]
        self.chunks[:1] = [rest] if rest else []
        return chunk


@pytest.mark.parametrize(
    ("chunks", "answer"),
    [
        ([ALERT_40], ALERT_40),
        ([ALERT_40[:3], ALERT_40[3:], b"more"], ALERT_40),  # Split, and followed by data that is not needed.
        ([ALERT_40[:6]], b""),  # Cut off.
        ([ConnectionResetError()], b""),
        ([b"\x16\x03\x03\xff\xff" + b"x" * 100], b""),  # Too large to be TLS.
        ([], b""),
    ],
)
def test_relay_returns_one_whole_record(monkeypatch, chunks, answer):
    connection = FakeConnection(*chunks)
    monkeypatch.setattr(serve.socket, "create_connection", lambda *_args, **_kwargs: connection)
    assert serve.relay("a.example", 443, HELLO) == {"reached": True, "answer": answer.hex()}
    assert connection.sent == HELLO


def test_relay_says_when_a_host_cannot_be_reached(monkeypatch):
    def fail(*_args, **_kwargs):
        raise socket.gaierror("not found")

    monkeypatch.setattr(serve.socket, "create_connection", fail)
    assert serve.relay("a.example", 443, HELLO) == {"reached": False, "answer": ""}


def handshake_output(peer, *chain):
    lines = ["Certificate chain"]
    for index, (subject, issuer, signature) in enumerate(chain):
        lines += [f" {index} s:CN={subject}", f"   i:CN={issuer}", f"   a:PKEY: KEY, 256 (bit); sigalg: {signature}", "   v:NotBefore: Jan  1 00:00:00 2026 GMT"]
    return "\r\n".join([*lines, f"Peer signature type: {peer}", ""])


@pytest.mark.parametrize(
    ("peer", "chain", "overall"),
    [
        ("rsa_pss_rsae_sha256", [("a", "ca", "sha384WithRSAEncryption")], "classical"),
        ("ecdsa_secp256r1_sha256", [("a", "ca", "ecdsa-with-SHA384"), ("ca", "root", "sha256WithRSAEncryption")], "classical"),
        ("ed25519", [("a", "ca", "ED25519")], "classical"),
        ("mldsa65", [("a", "ca", "ML-DSA-65"), ("ca", "root", "ML-DSA-87")], "pqc"),
        ("mldsa65", [("a", "ca", "ML-DSA-65"), ("ca", "root", "sha256WithRSAEncryption")], "mixed"),
        ("rsa_pss_rsae_sha256", [("a", "ca", "ML-DSA-65")], "mixed"),
        ("mldsa65", [("a", "root", "ML-DSA-65"), ("root", "root", "sha256WithRSAEncryption")], "pqc"),  # A root is not counted.
        ("mldsa65", [("a", "ca", "1.3.6.1.4.1.44363.47.0")], "unknown"),
        ("rsa_pss_rsae_sha256", [("a", "a", "sha256WithRSAEncryption")], "classical"),  # Self-signed site certificate.
    ],
)
def test_reads_certificate_signatures(peer, chain, overall):
    result = serve.read_certificate(handshake_output(peer, *chain))
    assert result["overall"] == overall
    assert result["certificates"][0]["role"] == "site"
    assert [item["signature"] for item in result["certificates"]] == [signature for *_names, signature in chain]


def test_makes_no_certificate_claim_without_both_facts():
    assert serve.read_certificate("") is None
    assert serve.read_certificate("Peer signature type: mldsa65\n") is None
    assert serve.read_certificate(handshake_output("x", ("a", "ca", "ML-DSA-65")).replace("Peer signature type", "Other")) is None


def test_certificate_comes_from_a_completed_connection(openssl):
    chain = handshake_output("mldsa65", ("a", "ca", "ML-DSA-65"))
    openssl({"X25519MLKEM768": HYBRID + chain, serve.CLASSICAL_GROUPS: CLASSICAL})
    result = serve.probe_endpoint("openssl", "a.example", 443)
    assert result["certificate"]["overall"] == "pqc"
    assert "certificate" not in result["classical"]
    openssl({}, default=REFUSED + chain)
    assert serve.probe_endpoint("openssl", "a.example", 443)["certificate"] is None
