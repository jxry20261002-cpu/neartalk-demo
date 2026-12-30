"""Public read-only checks. Never log endpoints, response bodies, or exception details."""
import hashlib
import http.client
import ipaddress
import json
import os
from pathlib import Path
import ssl
import time

PIN = "527bcc4a67749b14a9bfb1de02ac33b049d73d25c8f5ae7ce82380fdc2bf466f"
# Public certificate fingerprints only. Remove the original after rollback closes.
NEXT_PIN = 'bc4bc774daf9ecc02e5fba631dd4a98cd5be20cc2df040c3f353d26309c09be4'
TIMEOUT = 7


class Failure(Exception):
    pass


def manifest(folder):
    meta = json.loads((folder / "large.json").read_bytes())
    blob = folder / "large.bin"
    if (type(meta["code"]) is not int or blob.stat().st_size != meta["wire"]
            or hashlib.sha256(blob.read_bytes()).hexdigest() != meta["digest"]):
        raise Failure("仓库加密更新包与清单不一致")
    return meta


def probe(host, meta, port=18443, pins=(PIN, NEXT_PIN)):
    start = time.monotonic()
    pem = ssl.get_server_certificate((host, port), timeout=TIMEOUT)
    fingerprint = hashlib.sha256(ssl.PEM_cert_to_DER_cert(pem)).hexdigest()
    if fingerprint not in pins:
        raise Failure("证书指纹不匹配，已停止请求")
    ctx = ssl.SSLContext(ssl.PROTOCOL_TLS_CLIENT)
    ctx.load_verify_locations(cadata=pem)
    conn = http.client.HTTPSConnection(host, port, context=ctx, timeout=TIMEOUT)

    def get(path):
        conn.request("GET", path, headers={"X-NT-Inspect": "1"})
        response = conn.getresponse()
        body = response.read(8193)
        if response.status != 200 or len(body) > 8192:
            raise Failure("健康检查或更新接口响应异常")
        if path == "/health" and response.getheader("X-NT-Inspection") != "ready":
            raise Failure("服务端自动巡检未启动或采样已中断")
        return body

    try:
        conn.connect()
        if hashlib.sha256(conn.sock.getpeercert(binary_form=True)).hexdigest() != fingerprint:
            raise Failure("握手证书发生变化")
        expiry = ssl.cert_time_to_seconds(conn.sock.getpeercert()["notAfter"])
        days = int((expiry - time.time()) // 86400)
        if get("/health") != b"NTLAB03_OK":
            raise Failure("健康检查响应不符")
        ms = round(1000 * (time.monotonic() - start))
        if json.loads(get("/lab/v2/version")) != meta:
            raise Failure("线上版本清单与内测分支不一致")
        role = "原证书" if fingerprint == pins[0] else "备用证书"
        if days < 14:
            raise Failure(f"{role}有效期不足 14 天（剩余 {days} 天），健康和更新清单验证通过")
        return f"{role} · 公网与服务端巡检心跳通过（含证书握手 {ms} ms），证书剩余 {days} 天，线上清单与发布记录一致，版本码 {meta['code']}"
    finally:
        conn.close()


def check():
    try:
        host = str(ipaddress.IPv4Address(os.environ["NTLAB_HOST"]))
        cached = manifest(Path("lab"))
        meta = json.loads(Path("lab/published.json").read_bytes())
        if type(meta.get("code")) is not int or meta["code"] < 1:
            raise Failure("发布记录版本无效")
    except Failure as exc:
        return False, str(exc)
    except Exception:
        return False, "检查内测环境设置或仓库更新清单"
    for attempt in range(3):
        if attempt:
            time.sleep(5 * attempt)
        try:
            status = probe(host, meta)
            if cached != meta:
                return False, (status + f"。仓库加密包仍对应版本码 {cached['code']}，"
                               "与已发布版本不一致，需核对密文和配套清单。")
            return True, status + f"。仓库加密包一致（第 {attempt + 1} 次）"
        except Failure as exc:
            error = str(exc)
        except ssl.SSLCertVerificationError:
            return False, "证书有效期或主机校验失败"
        except Exception:
            error = "公网连接、TLS 或响应解析异常"
    return False, error


if __name__ == "__main__":
    ok, message = check()
    print(("::notice::" if ok else "::error::") + message)
    if "GITHUB_STEP_SUMMARY" in os.environ:
        with open(os.environ["GITHUB_STEP_SUMMARY"], "a", encoding="utf8") as out:
            print(message, file=out)
    raise SystemExit(0 if ok else 1)
