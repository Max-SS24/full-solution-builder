#!/usr/bin/env python3
"""VA Navigator local checker. Python 3.9+, OpenSSH, curl; no pip packages.

Runs only a script-owned SSH SOCKS5 tunnel. Provider DNS queries and traffic
go through it. Reports are untrusted observations requiring admin review.
No account credentials are downloaded, transmitted or needed by this script.
"""
import argparse
import ipaddress
import json
import os
from pathlib import Path
import re
import shutil
import signal
import socket
import subprocess
import tempfile
import time
from datetime import datetime, timezone
from urllib.parse import urlsplit, urljoin, quote

SHUTDOWN_SECONDS = 5
LIMIT = 25
MAX_BODY = 200000


def safe_url(raw):
    u = urlsplit(raw)
    if u.scheme not in ("http", "https") or not u.hostname or u.username or u.password or u.port or u.fragment:
        raise ValueError("Unsafe website address")
    if u.hostname == "localhost" or u.hostname.endswith((".local", ".localhost")):
        raise ValueError("Local addresses are not allowed")
    try:
        if not ipaddress.ip_address(u.hostname).is_global:
            raise ValueError("Private addresses are not allowed")
    except ValueError as error:
        if ":" in u.hostname or re.fullmatch(r"[\d.]+", u.hostname):
            raise error
    return u


def cleanup(child, successful, wait=time.sleep):
    """Only terminate the child this run owns, never an existing VPN/tunnel."""
    if child is None:
        return
    try:
        if successful:
            print("Report saved. Closing this check's proxy in 5 seconds...", flush=True)
            wait(SHUTDOWN_SECONDS)
    finally:
        if child.poll() is None:
            child.terminate()
            try:
                child.wait(timeout=3)
            except subprocess.TimeoutExpired:
                child.kill()
                child.wait(timeout=3)


class Checker:
    def __init__(self, port, child):
        self.port = port
        self.child = child
        self.proxy = f"socks5h://127.0.0.1:{port}"

    def curl(self, url, pinned_ip=None):
        # -q disables ~/.curlrc; explicit proxy and empty no-proxy override env.
        # Never follow redirects here; inspect every hop before requesting it.
        if self.child.poll() is not None:
            raise RuntimeError("Proxy stopped; direct connections are forbidden")
        u = safe_url(url)
        with tempfile.TemporaryDirectory(prefix="va-local-check-") as folder:
            headers = Path(folder) / "headers"
            body = Path(folder) / "body"
            args = ["curl", "-q", "--silent", "--show-error", "--proxy", self.proxy,
                    "--noproxy", "", "--proto", "=http,https", "--max-time", "20",
                    "--connect-timeout", "8", "--max-filesize", str(MAX_BODY),
                    "--user-agent", "VA-Navigator-LinkCheck/1.0 (+https://va-navigator.lovable.app)",
                    "--header", "Accept: text/html,application/xhtml+xml,application/json",
                    "--dump-header", str(headers), "--output", str(body), "--write-out", "%{http_code}"]
            if pinned_ip:
                port = 443 if u.scheme == "https" else 80
                ip = f"[{pinned_ip}]" if ":" in pinned_ip else pinned_ip
                args += ["--connect-to", f"{u.hostname}:{port}:{ip}:{port}"]
            args += ["--url", url]
            env = {k: v for k, v in os.environ.items() if k.lower() not in ("http_proxy", "https_proxy", "all_proxy", "no_proxy")}
            # HOME retained for CA trust; curl config cannot override routing.
            result = subprocess.run(args, capture_output=True, text=True, timeout=25, env=env)
            if result.returncode not in (0, 63):
                # Don't print stderr: a proxy or remote response may contain secrets.
                return 0, {}, "", result.returncode
            text = headers.read_text(errors="replace") if headers.exists() else ""
            block = re.split(r"\r?\n\r?\n", text.strip())[-1]
            parsed = {}
            for line in block.splitlines()[1:]:
                if ":" in line:
                    key, value = line.split(":", 1)
                    parsed[key.lower()] = value.strip()
            content = body.read_bytes()[:MAX_BODY].decode("utf-8", "replace") if body.exists() else ""
            return int(result.stdout or "0"), parsed, content, result.returncode

    def resolve_public(self, host):
        try:
            address = ipaddress.ip_address(host)
            if not address.is_global:
                raise ValueError("Non-public address")
            return str(address)
        except ValueError:
            if re.fullmatch(r"[\d.]+", host) or ":" in host:
                raise ValueError("Non-public address")
        # DoH goes through the proxy; no provider hostname is resolved locally.
        status, _, body, code = self.curl(f"https://dns.google/resolve?name={quote(host)}&type=A")
        if status != 200 or code:
            raise ValueError("Public DNS lookup could not be confirmed")
        answers = json.loads(body).get("Answer", [])
        ips = [a["data"] for a in answers if a.get("type") == 1]
        if not ips or any(not ipaddress.ip_address(ip).is_global for ip in ips):
            raise ValueError("Website does not resolve exclusively to public addresses")
        return ips[0]

    def check(self, target):
        result = {"id": target["id"], "url": target["url"], "checkedAt": datetime.now(timezone.utc).isoformat().replace("+00:00", "Z")}
        original = safe_url(target["url"])
        current = target["url"]
        seen = set()
        status, reason = "unconfirmed", "Not checked"
        try:
            for _ in range(6):
                u = safe_url(current)
                if u.hostname.removeprefix("www.") != original.hostname.removeprefix("www.") or current in seen:
                    status, reason = "unexpected_redirect", "Redirect leaves the provider website or loops"
                    break
                seen.add(current)
                ip = self.resolve_public(u.hostname)
                code, headers, body, error = self.curl(current, ip)
                if error not in (0, 63):
                    reason = "Certificate could not be verified" if error in (35, 51, 60) else "Proxy check could not confirm a response"
                    break
                if 300 <= code < 400:
                    if not headers.get("location"):
                        status, reason = "unexpected_redirect", "Redirect has no destination"
                        break
                    current = urljoin(current, headers["location"])
                    continue
                if original.scheme == "https" and u.scheme != "https":
                    status, reason = "unexpected_redirect", "Secure link ends on an insecure page"
                elif code in (401, 403, 406, 429, 451) or (code == 503 and (re.search("cloudflare|akamai|sucuri|incapsula", headers.get("server", ""), re.I) or "cf-mitigated" in headers)):
                    reason = "Site refused automated checks; remains unconfirmed"
                elif code in (520, 525, 526):
                    reason = "Connection or certificate remains unconfirmed"
                elif 200 <= code < 300:
                    if re.search(r"<title>[^<]*(404|not found|page unavailable|error)[^<]*</title>", body, re.I):
                        status, reason = "unavailable", "Page reports an error"
                    elif "html" not in headers.get("content-type", "") or not body.strip() or re.search(r"just a moment|cf-chl-|captcha|checking your browser|access denied", body, re.I):
                        reason = "Page content or browser challenge could not be confirmed"
                    else:
                        status, reason = "working", "HTTPS page loaded through the local SOCKS5 tunnel"
                elif code in (404, 410) or code >= 500:
                    status, reason = "unavailable", f"Site returned HTTP {code}"
                else:
                    reason = f"Response could not confirm the website (HTTP {code})"
                break
            else:
                status, reason = "unexpected_redirect", "Too many redirects"
        except (ValueError, RuntimeError, subprocess.TimeoutExpired):
            reason = "Public address or proxy response could not be confirmed"
        return {**result, "status": status, "reason": reason}


def run(args):
    if not re.fullmatch(r"(?:[a-zA-Z0-9_.-]+@)?[a-zA-Z0-9][a-zA-Z0-9.-]*", args.ssh):
        raise ValueError("Use an SSH destination, not a shell command")
    if not 1024 <= args.port <= 65535:
        raise ValueError("Local port must be between 1024 and 65535")
    if not shutil.which("ssh") or not shutil.which("curl"):
        raise ValueError("Install OpenSSH and curl first")
    job = json.loads(Path(args.job).read_text())
    targets = job.get("targets", [])
    if job.get("version") != 1 or not 1 <= len(targets) <= LIMIT:
        raise ValueError("Job must contain 1 to 25 websites")
    for target in targets:
        if safe_url(target["url"]).scheme != "https":
            raise ValueError("Initial websites must use HTTPS")
    # Reject occupied ports instead of reusing/killing someone else's proxy.
    with socket.socket() as probe:
        probe.bind(("127.0.0.1", args.port))
    child = None
    success = False
    try:
        child = subprocess.Popen(["ssh", "-N", "-D", f"127.0.0.1:{args.port}",
                                  "-o", "ExitOnForwardFailure=yes", "-o", "BatchMode=yes",
                                  "-o", "ServerAliveInterval=15", "-o", "ServerAliveCountMax=2",
                                  "-o", "ControlMaster=no", "-o", "ControlPath=none",
                                  "-o", "ForkAfterAuthentication=no", args.ssh])
        for _ in range(100):
            if child.poll() is not None:
                raise RuntimeError("SSH exited; configure key-based SSH access and trust the server first")
            try:
                with socket.create_connection(("127.0.0.1", args.port), timeout=.2):
                    break
            except OSError:
                time.sleep(.1)
        else:
            raise RuntimeError("Tunnel did not start")
        checker = Checker(args.port, child)
        # Check only through the proxy; no direct-IP comparison/leak probe.
        status, _, _, code = checker.curl("https://dns.google/resolve?name=example.org&type=A")
        if status != 200 or code:
            raise RuntimeError("Proxy preflight failed; no provider checks were sent")
        results = []
        for n, target in enumerate(targets, 1):
            results.append(checker.check(target))
            print(f"{n}/{len(targets)}: {results[-1]['status']}", flush=True)
            time.sleep(1)
        output = Path("local-check-report.json")
        temporary = output.with_suffix(".tmp")
        temporary.write_text(json.dumps({"version": 1, "jobId": job["jobId"], "results": results}, indent=2))
        temporary.replace(output)
        success = True
    finally:
        cleanup(child, success)
    print("Proxy closed. Import local-check-report.json into the same admin check dialog for review.")


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--job", required=True)
    parser.add_argument("--ssh", required=True, help="Key-based SSH destination, e.g. admin@server.example")
    parser.add_argument("--port", type=int, default=1080)
    options = parser.parse_args()
    def stop(_signum, _frame):
        raise KeyboardInterrupt()
    signal.signal(signal.SIGTERM, stop)
    try:
        run(options)
    except (Exception, KeyboardInterrupt):
        print("Check stopped. The script-owned tunnel was closed; no direct-network fallback was used.")
        raise SystemExit(1)