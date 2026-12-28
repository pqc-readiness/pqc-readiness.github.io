"""Record real OpenSSL handshakes for the dashboard's simulator.

Every combination runs between an OpenSSL client and server on this computer (127.0.0.1).
Nothing is sent to the internet. The simulator replays these results, so it never guesses an outcome.

Needs OpenSSL 3.5 or later: python scripts/record_handshakes.py [--openssl PATH]
"""

from __future__ import annotations

import argparse
import json
import re
import shutil
import socket
import subprocess
import sys
import tempfile
import time
from pathlib import Path
from typing import Any

OUTPUT = Path(__file__).resolve().parent.parent / "dashboard" / "src" / "handshakes.json"

SERVERS: dict[str, list[str]] = {
    "hybrid_and_classical": ["-groups", "X25519MLKEM768:X25519"],
    "classical_only": ["-groups", "X25519"],
    "hybrid_only": ["-tls1_3", "-groups", "X25519MLKEM768"],
    "tls12_only": ["-tls1_2", "-groups", "X25519"],
}
OFFERS = ["X25519MLKEM768", "SecP256r1MLKEM768", "SecP384r1MLKEM1024", "X25519MLKEM768:X25519", "X25519"]


def find_openssl(path: str | None = None) -> tuple[str, str] | None:
    """Return the path and version of the first OpenSSL 3.5 or later. Git for Windows includes one that is often not on PATH."""
    for candidate in [path] if path else [shutil.which("openssl"), r"C:\Program Files\Git\mingw64\bin\openssl.exe"]:
        try:
            version = subprocess.run([candidate, "version"], capture_output=True, text=True, timeout=10).stdout if candidate else ""
        except OSError:
            continue
        match = re.match(r"OpenSSL (\d+)\.(\d+)\.\d+", version)
        if match and (int(match[1]), int(match[2])) >= (3, 5):
            return candidate, match[0]
    return None


def parse_output(text: str) -> dict[str, Any]:
    """Reduce s_client output to the outcome and the lines that show it."""
    lines = [line.strip() for line in text.replace("\r", "").split("\n")]
    # The start (thread id) and end (source file) of an error line differ between computers.
    errors = [m[1] for line in lines if (m := re.search(r"(error:[0-9A-F]+:SSL routines:[^:]*:[^:]+)", line))]
    shown = [line for line in lines if re.match(r"(Negotiated TLS1\.3 group|Peer Temp Key|Server Temp Key|New, )", line)]
    protocol = next((m[1] for line in shown if (m := re.match(r"New, (TLSv[\d.]+)", line))), None)
    group = next((m[1] for line in shown if (m := re.match(r"(?:Negotiated TLS1\.3 group|(?:Peer|Server) Temp Key): (\w+)", line))), None)
    return {"protocol": protocol, "group": group if protocol else None, "output": list(dict.fromkeys(errors + shown))}


def free_port() -> int:
    with socket.socket() as probe:
        probe.bind(("127.0.0.1", 0))
        return probe.getsockname()[1]


def wait_until_listening(port: int, server: subprocess.Popen[bytes]) -> None:
    for _ in range(50):
        if server.poll() is not None:
            break
        with socket.socket() as probe:
            probe.settimeout(0.2)
            if probe.connect_ex(("127.0.0.1", port)) == 0:
                return
        time.sleep(0.1)
    raise RuntimeError("The local OpenSSL server did not start.")


def record(openssl: str) -> list[dict[str, Any]]:
    results = []
    with tempfile.TemporaryDirectory() as folder:
        key, cert = str(Path(folder) / "key.pem"), str(Path(folder) / "cert.pem")
        subprocess.run(
            [openssl, "req", "-x509", "-newkey", "rsa:2048", "-nodes", "-keyout", key, "-out", cert, "-days", "1", "-subj", "/CN=localhost"],
            check=True, capture_output=True, timeout=30,
        )  # fmt: skip
        for server_id, options in SERVERS.items():
            port = free_port()
            server = subprocess.Popen(
                [openssl, "s_server", "-accept", f"127.0.0.1:{port}", "-key", key, "-cert", cert, "-quiet", *options],
                stdin=subprocess.DEVNULL, stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL,
            )  # fmt: skip
            try:
                wait_until_listening(port, server)
                for groups in OFFERS:
                    for tls13_only in (True, False):
                        command = [openssl, "s_client", "-connect", f"127.0.0.1:{port}", *(["-tls1_3"] if tls13_only else []), "-groups", groups]
                        run = subprocess.run(command, input=b"Q\n", stdout=subprocess.PIPE, stderr=subprocess.STDOUT, timeout=20)
                        outcome = parse_output(run.stdout.decode("utf-8", "replace"))
                        if not outcome["output"] or (run.returncode == 0) != bool(outcome["protocol"]):
                            raise RuntimeError(f"Unexpected OpenSSL output for {server_id} and {groups}.")
                        results.append({"server": server_id, "groups": groups, "tls13_only": tls13_only, **outcome})
            finally:
                server.terminate()
                server.wait(timeout=10)
    return results


def main(argv: list[str] | None = None) -> int:
    parser = argparse.ArgumentParser(description="Record local OpenSSL handshakes for the simulator.")
    parser.add_argument("--openssl", help="Path to OpenSSL 3.5 or later")
    parser.add_argument("--output", type=Path, default=OUTPUT)
    args = parser.parse_args(argv)
    found = find_openssl(args.openssl)
    if not found:
        print("OpenSSL 3.5 or later was not found. Pass its path with --openssl.", file=sys.stderr)
        return 1
    openssl, version = found
    data = {"openssl_version": version, "handshakes": record(openssl)}
    args.output.write_text(json.dumps(data, indent=2) + "\n", encoding="utf-8", newline="\n")
    print(f"Wrote {args.output} ({len(data['handshakes'])} handshakes, {version}).")
    return 0


if __name__ == "__main__":
    sys.exit(main())
