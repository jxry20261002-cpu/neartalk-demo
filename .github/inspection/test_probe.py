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
print("TLS fixture, manifest, retries, expiry and redaction passed")
