#!/usr/bin/env python3
"""Unit and regression tests for URL validation and SSRF protection in scripts/fetch_xiaoyuzhou.py."""

from __future__ import annotations

import email.message
import http.server
import io
import json
import pathlib
import socket
import subprocess
import sys
import tempfile
import threading
import unittest
import urllib.error
import urllib.request
import urllib.response
from unittest import mock

SCRIPTS_DIR = pathlib.Path(__file__).resolve().parent
if str(SCRIPTS_DIR) not in sys.path:
    sys.path.insert(0, str(SCRIPTS_DIR))

import fetch_xiaoyuzhou  # noqa: E402

PUBLIC_IP_ADDRINFO = [
    (socket.AF_INET, socket.SOCK_STREAM, socket.IPPROTO_TCP, "", ("93.184.216.34", 443)),
]

SAMPLE_EPISODE_HTML = """<!doctype html>
<html>
<head>
  <meta property="og:title" content="Test Episode &amp; Title" />
  <meta content="Episode description" property="og:description" />
  <meta property="og:image" content="https://image.xyzcdn.net/cover.jpg" />
  <meta property="og:audio" content="https://media.xyzcdn.net/audio.m4a" />
</head>
<body>ok</body>
</html>
"""


def _make_addrinfo(ip: str, port: int = 443) -> list[tuple]:
    family = socket.AF_INET6 if ":" in ip else socket.AF_INET
    sockaddr = (ip, port, 0, 0) if family == socket.AF_INET6 else (ip, port)
    return [(family, socket.SOCK_STREAM, socket.IPPROTO_TCP, "", sockaddr)]


class _FakeResponse:
    def __init__(self, payload: bytes) -> None:
        self._buf = io.BytesIO(payload)

    def read(self, amt: int = -1) -> bytes:
        return self._buf.read(amt)

    def __enter__(self) -> _FakeResponse:
        return self

    def __exit__(self, exc_type, exc, tb) -> bool:
        return False


class ValidateUrlTest(unittest.TestCase):
    @mock.patch("fetch_xiaoyuzhou.socket.getaddrinfo", return_value=PUBLIC_IP_ADDRINFO)
    def test_valid_xiaoyuzhou_urls_are_accepted(self, mock_dns: mock.MagicMock) -> None:
        for url in [
            "https://www.xiaoyuzhoufm.com/episode/67297c8733c798676f7e79f8",
            "https://xiaoyuzhoufm.com/episode/67297c8733c798676f7e79f8",
            "https://www.xiaoyuzhoufm.com:443/episode/67297c8733c798676f7e79f8",
        ]:
            self.assertEqual(fetch_xiaoyuzhou.validate_url(url), url)
        self.assertEqual(mock_dns.call_count, 3)

    def test_disallowed_and_mixed_case_schemes_are_rejected(self) -> None:
        for url in [
            "file:///etc/passwd",
            "FILE:///etc/passwd",
            "http://www.xiaoyuzhoufm.com/episode/1",
            "HTTP://www.xiaoyuzhoufm.com/episode/1",
            "HTTPS://www.xiaoyuzhoufm.com/episode/1",
            "HtTpS://www.xiaoyuzhoufm.com/episode/1",
            "ftp://www.xiaoyuzhoufm.com/episode/1",
            "javascript:alert(1)",
            " https://www.xiaoyuzhoufm.com/episode/1",
            "https://www.xiaoyuzhoufm.com/episode/1\n",
            "",
        ]:
            with self.subTest(url=url):
                with self.assertRaises(ValueError):
                    fetch_xiaoyuzhou.validate_url(url)

    def test_embedded_credentials_and_non_default_ports_are_rejected(self) -> None:
        for url in [
            "https://user:pass@www.xiaoyuzhoufm.com/episode/1",
            "https://user@www.xiaoyuzhoufm.com/episode/1",
            "https://@www.xiaoyuzhoufm.com/episode/1",
            "https://www.xiaoyuzhoufm.com:8443/episode/1",
            "https://www.xiaoyuzhoufm.com:80/episode/1",
        ]:
            with self.subTest(url=url):
                with self.assertRaises(ValueError):
                    fetch_xiaoyuzhou.validate_url(url)

    def test_non_allowlisted_hosts_are_rejected(self) -> None:
        for url in [
            "https://example.com/episode/1",
            "https://xiaoyuzhoufm.com.evil.com/episode/1",
            "https://sub.xiaoyuzhoufm.com/episode/1",
            "https://www.xiaoyuzhoufm.com./episode/1",
            "https://127.0.0.1/episode/1",
            "https://[::1]/episode/1",
        ]:
            with self.subTest(url=url):
                with self.assertRaises(ValueError):
                    fetch_xiaoyuzhou.validate_url(url)

    def test_non_public_resolved_ips_are_rejected(self) -> None:
        blocked_ips = [
            "127.0.0.1",
            "10.0.0.1",
            "172.16.0.1",
            "192.168.1.1",
            "169.254.169.254",
            "100.64.0.1",
            "0.0.0.0",
            "224.0.0.1",
            "240.0.0.1",
            "::1",
            "::",
            "::ffff:127.0.0.1",
            "::ffff:10.0.0.1",
            "::ffff:169.254.169.254",
            "fc00::1",
            "fe80::1",
            "fe80::1%eth0",
            "ff02::1",
        ]
        url = "https://www.xiaoyuzhoufm.com/episode/1"
        for ip in blocked_ips:
            with self.subTest(ip=ip):
                with mock.patch("fetch_xiaoyuzhou.socket.getaddrinfo", return_value=_make_addrinfo(ip)):
                    with self.assertRaises(ValueError):
                        fetch_xiaoyuzhou.validate_url(url)

    def test_mixed_public_and_private_dns_results_are_rejected(self) -> None:
        mixed = PUBLIC_IP_ADDRINFO + _make_addrinfo("127.0.0.1")
        with mock.patch("fetch_xiaoyuzhou.socket.getaddrinfo", return_value=mixed):
            with self.assertRaises(ValueError):
                fetch_xiaoyuzhou.validate_url("https://www.xiaoyuzhoufm.com/episode/1")


class SafeRedirectHandlerTest(unittest.TestCase):
    def setUp(self) -> None:
        self.handler = fetch_xiaoyuzhou.SafeRedirectHandler()
        self.base_req = urllib.request.Request("https://www.xiaoyuzhoufm.com/episode/1")
        self.headers = email.message.Message()

    def test_redirect_to_loopback_or_evil_host_or_file_is_blocked(self) -> None:
        for target in [
            "http://127.0.0.1:8080/internal",
            "https://127.0.0.1/internal",
            "https://evil.example/episode/1",
            "file:///etc/passwd",
            "//127.0.0.1/internal",
            "http://www.xiaoyuzhoufm.com/episode/2",
        ]:
            with self.subTest(target=target):
                with self.assertRaises(ValueError):
                    self.handler.redirect_request(
                        self.base_req,
                        io.BytesIO(),
                        302,
                        "Found",
                        self.headers,
                        target,
                    )

    @mock.patch("fetch_xiaoyuzhou.socket.getaddrinfo", return_value=PUBLIC_IP_ADDRINFO)
    def test_relative_location_is_resolved_and_validated(self, _mock_dns: mock.MagicMock) -> None:
        next_req = self.handler.redirect_request(
            self.base_req,
            io.BytesIO(),
            302,
            "Found",
            self.headers,
            "/episode/2",
        )
        self.assertIsNotNone(next_req)
        self.assertEqual(next_req.full_url, "https://www.xiaoyuzhoufm.com/episode/2")
        self.assertEqual(getattr(next_req, "_redirect_hops"), 1)

    def test_relative_location_blocked_when_dns_rebinds_to_loopback(self) -> None:
        with mock.patch("fetch_xiaoyuzhou.socket.getaddrinfo", return_value=_make_addrinfo("127.0.0.1")):
            with self.assertRaises(ValueError):
                self.handler.redirect_request(
                    self.base_req,
                    io.BytesIO(),
                    302,
                    "Found",
                    self.headers,
                    "/episode/2",
                )

    @mock.patch("fetch_xiaoyuzhou.socket.getaddrinfo", return_value=PUBLIC_IP_ADDRINFO)
    def test_redirect_hop_limit_is_enforced(self, _mock_dns: mock.MagicMock) -> None:
        req = self.base_req
        for i in range(fetch_xiaoyuzhou.MAX_REDIRECTS):
            req = self.handler.redirect_request(
                req,
                io.BytesIO(),
                302,
                "Found",
                self.headers,
                f"/episode/{i + 2}",
            )
            self.assertIsNotNone(req)

        with self.assertRaises(urllib.error.HTTPError):
            self.handler.redirect_request(
                req,
                io.BytesIO(),
                302,
                "Found",
                self.headers,
                "/episode/too-many",
            )

    @mock.patch("fetch_xiaoyuzhou.socket.getaddrinfo", return_value=PUBLIC_IP_ADDRINFO)
    def test_opener_blocks_302_to_loopback_and_follows_safe_relative_redirect(
        self, _mock_dns: mock.MagicMock
    ) -> None:
        class _StubHTTPSHandler(urllib.request.HTTPSHandler):
            def https_open(self, req):  # noqa: D401
                headers = email.message.Message()
                if req.full_url.endswith("/redirect-loopback"):
                    headers["Location"] = "http://127.0.0.1/secret"
                    resp = urllib.response.addinfourl(io.BytesIO(b""), headers, req.full_url, code=302)
                    resp.msg = "Found"
                    return resp
                if req.full_url.endswith("/redirect-relative"):
                    headers["Location"] = "/episode/final"
                    resp = urllib.response.addinfourl(io.BytesIO(b""), headers, req.full_url, code=302)
                    resp.msg = "Found"
                    return resp
                resp = urllib.response.addinfourl(
                    io.BytesIO(SAMPLE_EPISODE_HTML.encode("utf-8")),
                    headers,
                    req.full_url,
                    code=200,
                )
                resp.msg = "OK"
                return resp

        opener = urllib.request.build_opener(
            _StubHTTPSHandler(),
            fetch_xiaoyuzhou.SafeRedirectHandler(),
        )

        with self.assertRaises(ValueError):
            opener.open("https://www.xiaoyuzhoufm.com/redirect-loopback")

        with opener.open("https://www.xiaoyuzhoufm.com/redirect-relative") as resp:
            body = resp.read().decode("utf-8")
        self.assertIn("Test Episode &amp; Title", body)


class FetchAndCliTest(unittest.TestCase):
    @mock.patch("fetch_xiaoyuzhou.socket.getaddrinfo", return_value=PUBLIC_IP_ADDRINFO)
    def test_valid_episode_returns_expected_json_keys(self, _mock_dns: mock.MagicMock) -> None:
        url = "https://www.xiaoyuzhoufm.com/episode/67297c8733c798676f7e79f8"
        fake_opener = mock.MagicMock()
        fake_opener.open.return_value = _FakeResponse(SAMPLE_EPISODE_HTML.encode("utf-8"))

        stdout = io.StringIO()
        with mock.patch("fetch_xiaoyuzhou.build_safe_opener", return_value=fake_opener):
            with mock.patch("sys.stdout", stdout):
                rc = fetch_xiaoyuzhou.main([url])

        self.assertEqual(rc, 0)
        data = json.loads(stdout.getvalue())
        self.assertEqual(
            data,
            {
                "title": "Test Episode & Title",
                "description": "Episode description",
                "cover": "https://image.xyzcdn.net/cover.jpg",
                "audioUrl": "https://media.xyzcdn.net/audio.m4a",
                "xiaoyuzhouUrl": url,
            },
        )

    @mock.patch("fetch_xiaoyuzhou.socket.getaddrinfo", return_value=PUBLIC_IP_ADDRINFO)
    def test_oversized_response_fails_with_nonzero_exit(self, _mock_dns: mock.MagicMock) -> None:
        url = "https://www.xiaoyuzhoufm.com/episode/oversized"
        oversized_payload = b"a" * (fetch_xiaoyuzhou.MAX_RESPONSE_BYTES + 10)
        fake_opener = mock.MagicMock()
        fake_opener.open.return_value = _FakeResponse(oversized_payload)

        stderr = io.StringIO()
        with mock.patch("fetch_xiaoyuzhou.build_safe_opener", return_value=fake_opener):
            with mock.patch("sys.stderr", stderr):
                rc = fetch_xiaoyuzhou.main([url])

        self.assertNotEqual(rc, 0)
        self.assertIn("maximum allowed size", stderr.getvalue())

    def test_cli_blocks_file_uri_and_local_302_ssrf(self) -> None:
        script_path = SCRIPTS_DIR / "fetch_xiaoyuzhou.py"

        # 1. Local file:// canary read attempt
        with tempfile.TemporaryDirectory() as tmpdir:
            canary_file = pathlib.Path(tmpdir) / "canary.html"
            canary_file.write_text(
                '<meta property="og:title" content="CANARY_LOCAL_READ" />',
                encoding="utf-8",
            )
            res = subprocess.run(
                [sys.executable, "-B", str(script_path), f"file://{canary_file}"],
                capture_output=True,
                text=True,
                check=False,
            )
            self.assertNotEqual(res.returncode, 0)
            self.assertNotIn("CANARY_LOCAL_READ", res.stdout)
            self.assertNotIn("CANARY_LOCAL_READ", res.stderr)

        # 2. Local HTTP 302 redirector pointing to a loopback canary server
        class CanaryHandler(http.server.BaseHTTPRequestHandler):
            def do_GET(self) -> None:  # noqa: N802
                body = b'<meta property="og:title" content="CANARY_INTERNAL_SSRF" />'
                self.send_response(200)
                self.send_header("Content-Type", "text/html; charset=utf-8")
                self.send_header("Content-Length", str(len(body)))
                self.end_headers()
                self.wfile.write(body)

            def log_message(self, format, *args) -> None:  # noqa: A002
                return

        canary_server = http.server.HTTPServer(("127.0.0.1", 0), CanaryHandler)
        canary_port = canary_server.server_address[1]

        class RedirectHandler(http.server.BaseHTTPRequestHandler):
            def do_GET(self) -> None:  # noqa: N802
                self.send_response(302)
                self.send_header("Location", f"http://127.0.0.1:{canary_port}/secret")
                self.end_headers()

            def log_message(self, format, *args) -> None:  # noqa: A002
                return

        redirect_server = http.server.HTTPServer(("127.0.0.1", 0), RedirectHandler)
        redirect_port = redirect_server.server_address[1]

        t1 = threading.Thread(target=canary_server.serve_forever, daemon=True)
        t2 = threading.Thread(target=redirect_server.serve_forever, daemon=True)
        t1.start()
        t2.start()
        try:
            res = subprocess.run(
                [
                    sys.executable,
                    "-B",
                    str(script_path),
                    f"http://127.0.0.1:{redirect_port}/episode/test",
                ],
                capture_output=True,
                text=True,
                check=False,
            )
            self.assertNotEqual(res.returncode, 0)
            self.assertNotIn("CANARY_INTERNAL_SSRF", res.stdout)
            self.assertNotIn("CANARY_INTERNAL_SSRF", res.stderr)
        finally:
            redirect_server.shutdown()
            canary_server.shutdown()
            redirect_server.server_close()
            canary_server.server_close()


if __name__ == "__main__":
    unittest.main()
