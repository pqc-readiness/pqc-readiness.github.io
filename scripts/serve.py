"""Serve the built dashboard on this computer and let its Simulator page test real endpoints.

A browser never tells a page which TLS group a connection used, or lets it open a raw connection. The page does
its own TLS test in JavaScript and this server carries the bytes. It can also run OpenSSL or, on Windows, PowerShell.
It listens on 127.0.0.1 only and answers only its own page. It connects to an endpoint only when you ask.

The OpenSSL test needs version 3.5 or later: python scripts/serve.py [--port 4173] [--openssl PATH]
"""

from __future__ import annotations

import argparse
import json
import re
import shutil
import socket
import subprocess
import sys
import threading
import time
from concurrent.futures import ThreadPoolExecutor
from functools import partial
from http.server import SimpleHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path
from typing import Any

from record_handshakes import find_openssl, parse_output

SITE = Path(__file__).resolve().parent.parent / "dashboard" / "dist"
POWERSHELL_SCRIPT = Path(__file__).resolve().with_name("Test-PqcEndpoint.ps1")
HYBRID_GROUPS = ["X25519MLKEM768", "SecP256r1MLKEM768", "SecP384r1MLKEM1024"]
CLASSICAL_GROUPS = "X25519:P-256:P-384"  # The baseline: does this endpoint speak ordinary TLS 1.3 at all?
TIMEOUT = 10
POWERSHELL_TIMEOUT = 45  # The script makes up to four attempts, one after another.
MAX_BODY = 4096
RELAY_TIMEOUT = 5
MAX_RECORD = 16640  # The largest TLS record

_LABEL = r"[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?"
_ENDPOINT = re.compile(rf"({_LABEL}(?:\.{_LABEL})*):(\d{{1,5}})", re.IGNORECASE)


def parse_endpoint(value: Any) -> tuple[str, int] | None:
    """Accept only "host:port". Nothing else can reach the OpenSSL command."""
    match = _ENDPOINT.fullmatch(value) if isinstance(value, str) else None
    if not match or len(match[1]) > 253 or not 1 <= int(match[2]) <= 65535:
        return None
    return match[1], int(match[2])


def is_own_page(headers: Any, port: int) -> bool:
    """Refuse other websites, including ones that point their own name at this computer."""
    host = headers.get("Host", "")
    return host in (f"127.0.0.1:{port}", f"localhost:{port}") and headers.get("Origin") == f"http://{host}" and headers.get("X-PQC-Test") == "1"


def no_answer_reason(text: str) -> str:
    if "BIO_lookup" in text:
        return "The host name was not found."
    if "CONNECTED(" not in text:
        return "Could not connect to this host and port."
    return "Connected, but the connection closed without a clear TLS answer."


_CERTIFICATE = re.compile(r"^ *\d+ s:(?P<subject>.*)\n +i:(?P<issuer>.*)\n +a:PKEY: (?P<key>[^;\n]*); sigalg: (?P<signature>.*)$", re.MULTILINE)
_PQC_SIGNATURE = re.compile(r"ml-?dsa|slh-?dsa", re.IGNORECASE)
_CLASSICAL_SIGNATURE = re.compile(r"rsa|ecdsa|ed25519|ed448", re.IGNORECASE)


def signature_kind(name: str) -> str:
    if _PQC_SIGNATURE.search(name):
        return "pqc"
    return "classical" if _CLASSICAL_SIGNATURE.search(name) else "unknown"


def read_certificate(text: str) -> dict[str, Any] | None:
    """Say how the server proved its identity: its handshake signature, then the signature on each certificate it sent."""
    text = text.replace("\r\n", "\n")
    handshake = re.search(r"^Peer signature type: (\S+)$", text, re.MULTILINE)
    chain = [match.groupdict() for match in _CERTIFICATE.finditer(text)]
    if not handshake or not chain:
        return None
    certificates = [
        {
            "role": "site" if index == 0 else "root" if item["subject"] == item["issuer"] else "intermediate",
            "key": item["key"].strip(),
            "signature": item["signature"].strip(),
            "kind": signature_kind(item["signature"]),
        }
        for index, item in enumerate(chain)
    ]
    # A client trusts a root because it already has it, so the signature on a root proves nothing either way.
    kinds = {signature_kind(handshake[1]), *(item["kind"] for item in certificates if item["role"] != "root")}
    if "unknown" in kinds:
        overall = "unknown"
    else:
        overall = kinds.pop() if len(kinds) == 1 else "mixed"
    return {"overall": overall, "handshake": handshake[1], "handshake_kind": signature_kind(handshake[1]), "certificates": certificates}


def probe(openssl: str, host: str, port: int, groups: str) -> dict[str, Any]:
    """Offer only these groups over TLS 1.3 and report what the endpoint did."""
    command = [openssl, "s_client", "-connect", f"{host}:{port}", "-tls1_3", "-groups", groups]
    try:
        run = subprocess.run(command, input=b"Q\n", stdout=subprocess.PIPE, stderr=subprocess.STDOUT, timeout=TIMEOUT)
    except subprocess.TimeoutExpired:
        return {"groups": groups, "result": "no_answer", "group": None, "output": [f"No answer within {TIMEOUT} seconds."], "certificate": None}
    text = run.stdout.decode("utf-8", "replace")
    outcome = parse_output(text)
    if outcome["protocol"] == "TLSv1.3":
        result = "accepted"
    # Only these two alerts are a plain "no". Anything else could be the network, so it stays open.
    elif any("alert handshake failure" in line or "alert protocol version" in line for line in outcome["output"]):
        result = "refused"
    else:
        result = "no_answer"
    output = [line for line in outcome["output"] if "(NONE)" not in line and "<NULL>" not in line]
    return {"groups": groups, "result": result, "group": outcome["group"], "output": output or [no_answer_reason(text)], "certificate": read_certificate(text) if result == "accepted" else None}


def verdict(hybrid: list[dict[str, Any]], classical: dict[str, Any]) -> str:
    if any(item["result"] == "accepted" for item in hybrid):
        return "hybrid"
    # Without a working baseline, a refusal may have nothing to do with the groups.
    if classical["result"] == "accepted" and all(item["result"] == "refused" for item in hybrid):
        return "no_hybrid"
    return "inconclusive"


def probe_endpoint(openssl: str, host: str, port: int) -> dict[str, Any]:
    with ThreadPoolExecutor(max_workers=4) as pool:
        *hybrid, classical = pool.map(partial(probe, openssl, host, port), [*HYBRID_GROUPS, CLASSICAL_GROUPS])
    # The certificate comes from a connection that already completed, a hybrid one when there is one.
    found = [item.pop("certificate") for item in [*hybrid, classical]]
    certificate = next((item for item in found if item), None)
    return {"endpoint": f"{host}:{port}", "verdict": verdict(hybrid, classical), "hybrid": hybrid, "classical": classical, "certificate": certificate}


def parse_hello(value: Any) -> bytes | None:
    """Accept only one TLS ClientHello record, so the page cannot send anything else through this server."""
    try:
        hello = bytes.fromhex(value) if isinstance(value, str) else b""
    except ValueError:
        return None
    whole = len(hello) > 9 and int.from_bytes(hello[3:5], "big") == len(hello) - 5 and int.from_bytes(hello[6:9], "big") == len(hello) - 9
    return hello if whole and hello[:3] == b"\x16\x03\x01" and hello[5] == 1 else None


def relay(host: str, port: int, hello: bytes) -> dict[str, Any]:
    """Send the ClientHello and return the first TLS record of the answer. The page decides what it means."""
    try:
        connection = socket.create_connection((host, port), timeout=RELAY_TIMEOUT)
    except (OSError, UnicodeError):
        return {"reached": False, "answer": ""}
    answer, wanted, deadline = b"", 5, time.monotonic() + RELAY_TIMEOUT
    with connection:
        try:
            connection.sendall(hello)
            while len(answer) < wanted and time.monotonic() < deadline:
                chunk = connection.recv(wanted - len(answer))
                if not chunk:
                    break
                answer += chunk
                if len(answer) == 5:
                    wanted = 5 + int.from_bytes(answer[3:5], "big")
                    if wanted > MAX_RECORD:
                        break
        except OSError:
            pass  # A reset or timeout. An incomplete answer is dropped below.
    return {"reached": True, "answer": answer.hex() if len(answer) == wanted else ""}


def find_powershell() -> str | None:
    """Windows PowerShell comes with Windows. The script also needs Windows to list the groups that Windows offers."""
    return shutil.which("powershell.exe") if sys.platform == "win32" else None


def probe_with_powershell(powershell: str, host: str, port: int) -> dict[str, Any]:
    """Run the script, which needs no other software. The policy applies to this one process only."""
    command = [powershell, "-NoProfile", "-NonInteractive", "-ExecutionPolicy", "Bypass", "-File", str(POWERSHELL_SCRIPT), "-Endpoint", f"{host}:{port}", "-Json"]
    try:
        run = subprocess.run(command, stdin=subprocess.DEVNULL, capture_output=True, timeout=POWERSHELL_TIMEOUT)
        answer = json.loads(run.stdout.decode("utf-8", "replace"))
        hybrid, classical, windows = answer["hybrid"], answer["classical"], answer["windows"]
    except (subprocess.TimeoutExpired, ValueError, KeyError, TypeError) as error:
        raise ProbeError("The PowerShell test did not finish.") from error
    return {"endpoint": f"{host}:{port}", "verdict": verdict(hybrid, classical), "hybrid": hybrid, "classical": classical, "windows": windows}


class ProbeError(Exception):
    """A test that could not run. This says nothing about the endpoint."""


class Handler(SimpleHTTPRequestHandler):
    openssl: tuple[str, str] | None = None
    powershell: str | None = None
    busy = threading.Lock()
    relays = threading.BoundedSemaphore(4)
    # Windows can map .js to a type that browsers refuse to run.
    extensions_map = {**SimpleHTTPRequestHandler.extensions_map, ".js": "text/javascript", ".css": "text/css", ".json": "application/json", ".svg": "image/svg+xml", ".woff2": "font/woff2"}  # fmt: skip

    def end_headers(self) -> None:
        self.send_header("X-Content-Type-Options", "nosniff")
        self.send_header("Cache-Control", "no-store")
        super().end_headers()

    def log_message(self, *_args: Any) -> None:
        """Keep tested host names out of the terminal."""

    def reply(self, status: int, body: dict[str, Any]) -> None:
        data = json.dumps(body).encode()
        self.send_response(status)
        self.send_header("Content-Type", "application/json")
        self.send_header("Content-Length", str(len(data)))
        self.end_headers()
        self.wfile.write(data)

    def do_GET(self) -> None:
        if self.path == "/api/status":
            self.reply(200, {"openssl": self.openssl[1] if self.openssl else None, "powershell": self.powershell is not None})
        else:
            super().do_GET()

    def do_POST(self) -> None:
        length = self.headers.get("Content-Length", "")
        if self.path not in ("/api/test", "/api/relay"):
            return self.reply(404, {"error": "Not found."})
        if not is_own_page(self.headers, self.server.server_address[1]):
            return self.reply(403, {"error": "Only the page served by this program can start a test."})
        if not length.isdecimal() or int(length) > MAX_BODY:
            return self.reply(400, {"error": "The request is not valid."})
        try:
            body = json.loads(self.rfile.read(int(length)))
        except ValueError:
            body = None
        endpoint = parse_endpoint(body.get("endpoint") if isinstance(body, dict) else None)
        if not endpoint:
            return self.reply(400, {"error": "Enter a host name, with a port if it is not 443."})
        if self.path == "/api/relay":
            hello = parse_hello(body.get("hello"))
            if not hello:
                return self.reply(400, {"error": "The request is not valid."})
            with self.relays:
                answer = relay(*endpoint, hello)
            return self.reply(200, answer)
        tool = body.get("tool")
        if tool not in ("openssl", "powershell"):
            return self.reply(400, {"error": "Choose OpenSSL or PowerShell."})
        if tool == "openssl" and not self.openssl:
            return self.reply(503, {"error": "OpenSSL 3.5 or later was not found on this computer."})
        if tool == "powershell" and not self.powershell:
            return self.reply(503, {"error": "The PowerShell test works only on Windows."})
        if not self.busy.acquire(blocking=False):
            return self.reply(429, {"error": "Another test is still running. Try again in a moment."})
        try:
            result = probe_endpoint(self.openssl[0], *endpoint) if tool == "openssl" else probe_with_powershell(self.powershell, *endpoint)
        except ProbeError as error:
            return self.reply(500, {"error": str(error)})
        finally:
            self.busy.release()
        return self.reply(200, result)


def main(argv: list[str] | None = None) -> int:
    parser = argparse.ArgumentParser(description="Serve the built dashboard on this computer, with the endpoint test.")
    parser.add_argument("--port", type=int, default=4173)
    parser.add_argument("--openssl", help="Path to OpenSSL 3.5 or later")
    args = parser.parse_args(argv)
    if not (SITE / "index.html").exists():
        print("The site is not built yet. Run: npm run build --prefix dashboard", file=sys.stderr)
        return 1
    Handler.openssl = find_openssl(args.openssl)
    Handler.powershell = find_powershell()
    print(f"PowerShell test: {'on' if Handler.powershell else 'off, because it needs Windows'}")
    print(f"OpenSSL test: {'on, ' + Handler.openssl[1] if Handler.openssl else 'off, because OpenSSL 3.5 or later was not found'}")
    with ThreadingHTTPServer(("127.0.0.1", args.port), partial(Handler, directory=str(SITE))) as server:
        print(f"Open http://localhost:{args.port} (press Ctrl+C to stop)", flush=True)
        try:
            server.serve_forever()
        except KeyboardInterrupt:
            pass
    return 0


if __name__ == "__main__":
    sys.exit(main())
