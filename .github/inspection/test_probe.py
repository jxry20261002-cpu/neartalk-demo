"""Use only a loopback TLS fixture."""
import hashlib
from http.server import BaseHTTPRequestHandler, HTTPServer
import json
import os
from pathlib import Path
import ssl
import subprocess
import tempfile
import threading
from unittest.mock import patch

import probe

meta = probe.manifest(Path("lab"))
host = "127.0.0.1"

# A different payload of the same length must never pass by matching size alone.
with tempfile.TemporaryDirectory() as td:
    folder = Path(td)
    blob = bytearray(Path("lab/large.bin").read_bytes())
    blob[-1] ^= 1
    (folder / "large.json").write_bytes(Path("lab/large.json").read_bytes())
    for invalid in (blob, blob[:-1]):
        (folder / "large.bin").write_bytes(invalid)
        try:
            probe.manifest(folder)
        except probe.Failure:
            pass
        else:
            raise AssertionError("Wrong encrypted update accepted")


class Handler(BaseHTTPRequestHandler):
    def handle(self):
        try:
            super().handle()
        except ConnectionError:
            pass  # Pin and expiry checks disconnect before sending HTTP.

    def do_GET(self):
        self.send_response(200)
        if self.headers.get("X-NT-Inspect") == "1" and getattr(self.server, "fresh", True):
            self.send_header("X-NT-Inspection", "ready")
        self.end_headers()
        self.wfile.write(b"NTLAB03_OK" if self.path == "/health" else json.dumps(meta).encode())

    def log_message(self, *args):
        pass


with tempfile.TemporaryDirectory() as tmp, HTTPServer((host, 0), Handler) as server:
    subprocess.run(["openssl", "req", "-x509", "-nodes", "-newkey", "ec",
                    "-pkeyopt", "ec_paramgen_curve:prime256v1", "-days", "30",
                    "-subj", "/CN=localhost", "-addext", "subjectAltName=IP:" + host,
                    "-keyout", "key", "-out", "cert"], cwd=tmp, check=True)
    pem = Path(tmp, "cert").read_text()
    pin = hashlib.sha256(ssl.PEM_cert_to_DER_cert(pem)).hexdigest()
    ctx = ssl.SSLContext(ssl.PROTOCOL_TLS_SERVER)
    ctx.load_cert_chain(Path(tmp, "cert"), Path(tmp, "key"))
    server.socket = ctx.wrap_socket(server.socket, server_side=True)
    threading.Thread(target=server.serve_forever, daemon=True).start()
    port = server.server_port
    other = "f" * 64
    assert "原证书" in probe.probe(host, meta, port, (pin, other))
    assert "备用证书" in probe.probe(host, meta, port, (other, pin))
    assert "原证书" in probe.probe(host, meta, port, (pin, other))
    assert probe.NEXT_PIN != probe.PIN and len(probe.NEXT_PIN) == 64
    for expected, cert, build, shift in [
            ("采样", pin, meta, 0),
            ("指纹", "0" * 64, meta, 0),
            ("有效期", pin, meta, 20 * 86400),
            ("清单", pin, {}, 20 * 86400),
            ("清单", pin, dict(meta, code=meta["code"] - 1), 0),
            ("清单", pin, dict(meta, digest="0" * 64), 0),
            ("清单", pin, {}, 0)]:
        server.fresh = expected != "采样"
        with patch("probe.time.time", return_value=probe.time.time() + shift):
            try:
                probe.probe(host, build, port, (cert, other))
                raise AssertionError(expected)
            except probe.Failure as exc:
                assert expected in str(exc)
    server.shutdown()
with patch.dict(os.environ, NTLAB_HOST=host), patch("probe.time.sleep"), \
        patch("probe.probe", side_effect=TimeoutError(host)) as call:
    ok, message = probe.check()
    assert not ok and host not in message and call.call_count == 3
published = json.loads(Path("lab/published.json").read_bytes())
with patch.dict(os.environ, NTLAB_HOST=host), patch("probe.probe", return_value="OK") as call:
    with patch("probe.manifest", return_value=dict(published, code=published["code"] - 1)):
        ok, message = probe.check()
        assert not ok and "仓库加密包" in message
        call.assert_called_once_with(host, published)
    with patch("probe.manifest", return_value=published):
        ok, message = probe.check()
        assert ok and "加密包一致" in message
print("TLS fixture, manifest, retries, expiry and redaction passed")
