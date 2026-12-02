#!/usr/bin/env python3
"""
Fetch metadata (title, description, cover, direct .m4a audio stream) from a Xiaoyuzhou episode URL.
Usage:
  python3 website/scripts/fetch_xiaoyuzhou.py "https://www.xiaoyuzhoufm.com/episode/67297c8733c798676f7e79f8"
"""
import html, json, re, sys, urllib.request

def main() -> int:
    if len(sys.argv) < 2:
        print("Usage: python3 fetch_xiaoyuzhou.py <xiaoyuzhou_episode_url>")
        return 1
    url = sys.argv[1]
    req = urllib.request.Request(url, headers={"User-Agent": "Mozilla/5.0"})
    with urllib.request.urlopen(req, timeout=15) as resp:
        body = resp.read().decode("utf-8", errors="ignore")

    def meta(prop: str) -> str:
        m = re.search(rf'<meta[^>]+property=["\']{re.escape(prop)}["\'][^>]+content=["\']([^"\']*)["\']', body)
        if not m:
            m = re.search(rf'<meta[^>]+content=["\']([^"\']*)["\'][^>]+property=["\']{re.escape(prop)}["\']', body)
        return html.unescape(m.group(1)).strip() if m else ""

    out = {
        "title": meta("og:title"),
        "description": meta("og:description"),
        "cover": meta("og:image"),
        "audioUrl": meta("og:audio"),
        "xiaoyuzhouUrl": url,
    }
    print(json.dumps(out, ensure_ascii=False, indent=2))
    return 0

if __name__ == "__main__":
    raise SystemExit(main())
