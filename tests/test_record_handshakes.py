import record_handshakes as recorder

HYBRID = """CONNECTED(00000164)\r
Negotiated TLS1.3 group: X25519MLKEM768\r
New, TLSv1.3, Cipher is TLS_AES_256_GCM_SHA384\r
"""
CLASSICAL = "Peer Temp Key: X25519, 253 bits\nNew, TLSv1.2, Cipher is ECDHE-RSA-AES256-GCM-SHA384\n"
FAILED = """1C690000:error:0A000410:SSL routines:ssl3_read_bytes:ssl/tls alert handshake failure:../ssl/record/rec_layer_s3.c:918:SSL alert number 40
Negotiated TLS1.3 group: <NULL>
New, (NONE), Cipher is (NONE)
"""


def test_reads_the_negotiated_group():
    assert recorder.parse_output(HYBRID) == {
        "protocol": "TLSv1.3",
        "group": "X25519MLKEM768",
        "output": ["Negotiated TLS1.3 group: X25519MLKEM768", "New, TLSv1.3, Cipher is TLS_AES_256_GCM_SHA384"],
    }
    assert recorder.parse_output(CLASSICAL)["group"] == "X25519"


def test_a_failed_handshake_has_no_group_and_no_local_details():
    result = recorder.parse_output(FAILED)
    assert result["protocol"] is None and result["group"] is None
    assert result["output"][0] == "error:0A000410:SSL routines:ssl3_read_bytes:ssl/tls alert handshake failure"


def test_an_old_openssl_is_refused(monkeypatch, tmp_path, capsys):
    monkeypatch.setattr(recorder.subprocess, "run", lambda *a, **k: type("Run", (), {"stdout": "OpenSSL 1.1.1f  31 Mar 2020"})())
    assert recorder.main(["--openssl", "openssl", "--output", str(tmp_path / "out.json")]) == 1
    assert "3.5 or later" in capsys.readouterr().err
    assert not (tmp_path / "out.json").exists()
