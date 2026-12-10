#!/usr/bin/env python3
"""
Fetch metadata (title, description, cover, direct .m4a audio stream) from a Xiaoyuzhou episode URL.
Usage:
  python3 website/scripts/fetch_xiaoyuzhou.py "https://www.xiaoyuzhoufm.com/episode/67297c8733c798676f7e79f8"
"""
import html
import ipaddress
import json
import re
import socket
import sys
import urllib.error
import urllib.parse
import urllib.request

ALLOWED_HOSTS = frozenset({"xiaoyuzhoufm.com", "www.xiaoyuzhoufm.com"})
ALLOWED_PORTS = frozenset({None, 443})
MAX_REDIRECTS = 5
MAX_RESPONSE_BYTES = 2 * 1024 * 1024  # 2 MiB
REQUEST_TIMEOUT = 15
USER_AGENT = "Mozilla/5.0"


def _is_public_ip(ip_str: str) -> bool:
    """Return True only if ip_str is a globally routable unicast IP address."""
    try:
        ip = ipaddress.ip_address(ip_str.split("%", 1)[0])
    except ValueError:
        return False

    if isinstance(ip, ipaddress.IPv6Address):
        if ip.ipv4_mapped is not None:
            ip = ip.ipv4_mapped
        elif ip.sixtofour is not None and not _is_public_ip(str(ip.sixtofour)):
            return False
        elif ip.teredo is not None:
            server, client = ip.teredo
            if not (_is_public_ip(str(server)) and _is_public_ip(str(client))):
                return False

    return (
        ip.is_global
        and not ip.is_private
        and not ip.is_loopback
        and not ip.is_link_local
        and not ip.is_multicast
        and not ip.is_reserved
        and not ip.is_unspecified
    )


def validate_url(url: str) -> str:
    """Validate that url is a safe https:// Xiaoyuzhou URL resolving only to public IPs."""
    if not isinstance(url, str) or not url:
        raise ValueError("URL must be a non-empty string")
    if any(ch.isspace() or ord(ch) < 0x20 or ord(ch) == 0x7F for ch in url):
        raise ValueError("URL must not contain whitespace or control characters")
    if not url.startswith("https://"):
        raise ValueError("URL must use lowercase https:// scheme")

    parsed = urllib.parse.urlsplit(url)
    if parsed.scheme != "https":
        raise ValueError("URL must use https scheme")
    if parsed.username is not None or parsed.password is not None or "@" in parsed.netloc:
        raise ValueError("URL must not contain embedded credentials")

    hostname = parsed.hostname
    if not hostname or hostname not in ALLOWED_HOSTS:
        raise ValueError(f"Host {hostname!r} is not in the Xiaoyuzhou allowlist")

    try:
        port = parsed.port
    except ValueError as exc:
        raise ValueError("URL contains an invalid port") from exc
    if port not in ALLOWED_PORTS:
        raise ValueError(f"Port {port!r} is not allowed")

    resolve_port = port or 443
    try:
        addrinfos = socket.getaddrinfo(hostname, resolve_port, type=socket.SOCK_STREAM)
    except socket.gaierror as exc:
        raise ValueError(f"Failed to resolve host {hostname!r}: {exc}") from exc

    if not addrinfos:
        raise ValueError(f"Host {hostname!r} resolved to no IP addresses")

    for info in addrinfos:
        sockaddr = info[4]
        ip_str = sockaddr[0]
        if not _is_public_ip(ip_str):
            raise ValueError(f"Host {hostname!r} resolved to non-public IP address {ip_str!r}")

    return url


class SafeRedirectHandler(urllib.request.HTTPRedirectHandler):
    """HTTPRedirectHandler that re-validates every redirect target and caps hop count."""

    max_redirections = MAX_REDIRECTS
    max_repeats = 2

    def redirect_request(self, req, fp, code, msg, headers, newurl):
        hops = getattr(req, "_redirect_hops", 0) + 1
        if hops > self.max_redirections:
            raise urllib.error.HTTPError(
                req.full_url,
                code,
                f"Exceeded maximum redirects ({self.max_redirections})",
                headers,
                fp,
            )

        resolved_url = urllib.parse.urljoin(req.full_url, newurl)
        validate_url(resolved_url)

        new_req = super().redirect_request(req, fp, code, msg, headers, resolved_url)
        if new_req is not None:
            new_req._redirect_hops = hops
        return new_req


def build_safe_opener() -> urllib.request.OpenerDirector:
    """Build a urllib opener with redirect validation enabled."""
    return urllib.request.build_opener(SafeRedirectHandler())


def fetch_html(url: str) -> str:
    """Validate and fetch HTML from a Xiaoyuzhou episode URL with bounded size."""
    validated_url = validate_url(url)
    req = urllib.request.Request(validated_url, headers={"User-Agent": USER_AGENT})
    opener = build_safe_opener()
    with opener.open(req, timeout=REQUEST_TIMEOUT) as resp:
        raw = resp.read(MAX_RESPONSE_BYTES + 1)
    if len(raw) > MAX_RESPONSE_BYTES:
        raise ValueError(f"Response exceeded maximum allowed size of {MAX_RESPONSE_BYTES} bytes")
    return raw.decode("utf-8", errors="ignore")


def parse_episode_metadata(body: str, url: str) -> dict[str, str]:
    """Extract OpenGraph episode metadata from HTML."""
    def meta(prop: str) -> str:
        m = re.search(rf'<meta[^>]+property=["\']{re.escape(prop)}["\'][^>]+content=["\']([^"\']*)["\']', body)
        if not m:
            m = re.search(rf'<meta[^>]+content=["\']([^"\']*)["\'][^>]+property=["\']{re.escape(prop)}["\']', body)
        return html.unescape(m.group(1)).strip() if m else ""

    return {
        "title": meta("og:title"),
        "description": meta("og:description"),
        "cover": meta("og:image"),
        "audioUrl": meta("og:audio"),
        "xiaoyuzhouUrl": url,
    }


def main(argv: list[str] | None = None) -> int:
    args = sys.argv[1:] if argv is None else argv
    if len(args) < 1:
        print("Usage: python3 fetch_xiaoyuzhou.py <xiaoyuzhou_episode_url>")
        return 1
    url = args[0]
    try:
        body = fetch_html(url)
    except (ValueError, urllib.error.URLError, OSError) as exc:
        print(f"Error: {exc}", file=sys.stderr)
        return 1

    out = parse_episode_metadata(body, url)
    print(json.dumps(out, ensure_ascii=False, indent=2))
    return 0

if __name__ == "__main__":
    raise SystemExit(main())
