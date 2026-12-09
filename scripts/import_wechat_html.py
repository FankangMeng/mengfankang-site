#!/usr/bin/env python3
"""
WeChat Browser-Saved HTML -> Astro Essay Importer (for mengfankang.com)

Usage:
  1. 在浏览器打开微信公众号文章，菜单选择「另存为 -> 网页，完整（Webpage, Complete）」
     得到 `文章标题.html` 和同级目录 `文章标题_files/`
  2. 运行本脚本：
     python3 website/scripts/import_wechat_html.py "/path/to/文章标题.html" \
       --slug "bioai-physical-economics" \
       --id-code "RG-006" \
       --category "深度专题" \
       --tags "BioAI,DNA合成,高通量测量,DBTL,物理经济学" \
       --url "https://mp.weixin.qq.com/s/8Enl44Pioodtlhy3VGCfgA" \
       --skip-first-img \
       --featured
"""

from __future__ import annotations
import argparse
import datetime
import html as html_lib
import json
import pathlib
import re
import sys
from html.parser import HTMLParser
from urllib.parse import unquote, urlsplit
from PIL import Image

VOID_TAGS = frozenset({
    "area", "base", "br", "col", "embed", "hr", "img", "input",
    "link", "meta", "param", "source", "track", "wbr",
})


def yaml_scalar(value: str) -> str:
    """Encode a string as a strict JSON-quoted YAML 1.2 scalar."""
    return json.dumps(value, ensure_ascii=False)


def validate_source_url(raw: str) -> str:
    """Allow only http/https URLs with a netloc and no whitespace or control chars."""
    if not raw:
        return ""
    if any(c.isspace() or ord(c) < 0x20 or 0x7F <= ord(c) <= 0x9F for c in raw):
        return ""
    parsed = urlsplit(raw)
    if parsed.scheme.lower() not in ("http", "https") or not parsed.netloc:
        return ""
    return raw


def is_http_url(url: str) -> bool:
    return bool(validate_source_url(url))


def sanitize_alt_text(raw: str, fallback: str) -> str:
    """Strip newlines and escape Markdown/HTML delimiters in image alt text."""
    alt = re.sub(r"[\r\n]+", " ", raw).strip()
    if not alt or alt.lower() == "image":
        alt = fallback
    alt = html_lib.escape(alt, quote=False)
    alt = alt.replace("\\", "\\\\").replace("[", "\\[").replace("]", "\\]")
    return alt


def escape_pre_backticks(text: str) -> str:
    """Escape runs of 3+ backticks inside fenced code blocks so they cannot close early."""
    return re.sub(r"`{3,}", lambda m: "\\`" * len(m.group(0)), text)


def parse_wechat_date(raw: str) -> str | None:
    raw = raw.strip()
    if not raw:
        return None
    m = re.search(r"(\d{4})[-/年](\d{1,2})[-/月](\d{1,2})", raw)
    if m:
        return f"{int(m.group(1)):04d}-{int(m.group(2)):02d}-{int(m.group(3)):02d}"
    for fmt in ("%b %d, %Y, %I:%M %p", "%b %d, %Y", "%B %d, %Y"):
        try:
            dt = datetime.datetime.strptime(raw, fmt)
            return dt.strftime("%Y-%m-%d")
        except ValueError:
            continue
    return None


class WeChatContentParser(HTMLParser):
    def __init__(
        self,
        html_dir: pathlib.Path,
        img_out_dir: pathlib.Path,
        img_url_prefix: str,
        *,
        skip_first_img: bool = False,
    ):
        super().__init__(convert_charrefs=True)
        self.html_dir = html_dir.resolve()
        self.img_out_dir = img_out_dir
        self.img_url_prefix = img_url_prefix
        self.skip_first_img = skip_first_img

        self.in_content = False
        self.content_depth = 0
        self.skip_depth = 0
        self.tag_stack: list[tuple[str, str]] = []  # (tag, special_role)

        self.chunks: list[str] = []
        self.list_stack: list[str] = []
        self.in_li_depth = 0
        self.blockquote_depth = 0
        self.in_pre = False
        self._pre_start_idx: int | None = None
        self.bold_depth = 0

        self.seen_large_imgs = 0
        self.img_counter = 0
        self.saved_images: list[str] = []

    def _attr(self, attrs: list[tuple[str, str | None]], name: str) -> str:
        for k, v in attrs:
            if k == name and v is not None:
                return v
        return ""

    def _parse_px(self, val: str) -> float | None:
        m = re.search(r"(\d+(?:\.\d+)?)\s*px", val)
        return float(m.group(1)) if m else None

    def _save_local_image(self, attrs: list[tuple[str, str | None]]) -> str | None:
        src = self._attr(attrs, "src")
        if not src or src.startswith("data:") or src.startswith("http://") or src.startswith("https://"):
            return None

        # Skip tiny inline icons / avatar badges based on rendered _width
        w_hint = self._parse_px(self._attr(attrs, "_width"))
        if w_hint is not None and w_hint < 120:
            return None

        decoded = unquote(src).split("?")[0].split("#")[0]
        while decoded.startswith("./"):
            decoded = decoded[2:]
        if (
            not decoded
            or "\x00" in decoded
            or "\\" in decoded
            or pathlib.Path(decoded).is_absolute()
            or bool(pathlib.PureWindowsPath(decoded).drive)
        ):
            return None
        try:
            candidate = (self.html_dir / decoded).resolve()
        except (OSError, RuntimeError, ValueError):
            return None
        if not candidate.is_relative_to(self.html_dir):
            return None
        if not candidate.exists() or not candidate.is_file():
            return None

        try:
            with Image.open(candidate) as im:
                w, h = im.size
                # Skip thin horizontal dividers / tiny icons
                if w < 140 or h < 90:
                    return None
                self.seen_large_imgs += 1
                # Auto-skip wide WeChat column banner as first image (aspect >= 2.15) when skip_first_img is enabled
                if self.skip_first_img and self.seen_large_imgs == 1 and (w / h >= 2.0):
                    return None
                # Skip known Regenesis WeChat footer banners (very wide >= 2.9 ratio banners like 作者信息/更多内容)
                if w >= 800 and (w / h >= 3.1):
                    return None

                self.img_counter += 1
                self.img_out_dir.mkdir(parents=True, exist_ok=True)
                # Properly composite transparent RGBA/LA/P images onto white (never black!)
                rgba = im.convert("RGBA")
                rgb = Image.new("RGB", rgba.size, (255, 255, 255))
                rgb.paste(rgba, mask=rgba.split()[3])
                if rgb.width > 1600:
                    ratio = 1600 / rgb.width
                    rgb = rgb.resize((1600, int(rgb.height * ratio)), Image.Resampling.LANCZOS)
                fname = f"fig_{self.img_counter:02d}.webp"
                rgb.save(self.img_out_dir / fname, "WEBP", quality=90)
                url = f"{self.img_url_prefix}/{fname}"
                self.saved_images.append(url)
                alt = sanitize_alt_text(self._attr(attrs, "alt"), f"配图 {self.img_counter}")
                return f"\n\n![{alt}]({url})\n\n"
        except Exception:
            return None

    def handle_starttag(self, tag: str, attrs: list[tuple[str, str | None]]) -> None:
        if not self.in_content:
            if self._attr(attrs, "id") == "js_content":
                self.in_content = True
                self.content_depth = 1
                self.tag_stack.append((tag, "root"))
            return

        # Handle HTML5 void elements WITHOUT pushing onto tag_stack or incrementing content_depth
        if tag in VOID_TAGS:
            if self.skip_depth > 0:
                return
            if tag == "img":
                md_img = self._save_local_image(attrs)
                if md_img:
                    self.chunks.append(md_img)
            elif tag == "br":
                if self.in_li_depth == 0:
                    self.chunks.append("\n> " if self.blockquote_depth > 0 else "\n")
            elif tag == "hr":
                self.chunks.append("\n\n---\n\n")
            return

        self.content_depth += 1

        if tag in ("script", "style", "svg", "noscript"):
            self.skip_depth += 1
            self.tag_stack.append((tag, "skip"))
            return
        if self.skip_depth > 0:
            self.tag_stack.append((tag, "skip-child"))
            return

        style = self._attr(attrs, "style").lower()
        md_key = self._attr(attrs, "data-mpa-md-key").lower()
        role = ""

        font_sz = None
        m_fs = re.search(r"font-size:\s*(\d+(?:\.\d+)?)px", style)
        if m_fs:
            font_sz = float(m_fs.group(1))
        is_bold_style = ("font-weight: bold" in style) or ("font-weight:bold" in style) or ("font-weight: 700" in style)

        if tag in ("h1", "h2") or md_key in ("heading-1", "heading-2") or (
            tag in ("section", "p", "div") and font_sz is not None and font_sz >= 17.5 and is_bold_style
        ):
            role = "h2"
            self.chunks.append("\n\n## ")
        elif tag == "h3" or md_key == "heading-3":
            role = "h3"
            self.chunks.append("\n\n### ")
        elif tag == "h4":
            role = "h4"
            self.chunks.append("\n\n#### ")
        elif tag == "blockquote" or md_key == "blockquote":
            role = "blockquote"
            self.blockquote_depth += 1
            self.chunks.append("\n\n> ")
        elif tag == "pre":
            role = "pre"
            self.in_pre = True
            self.chunks.append("\n\n```\n")
            self._pre_start_idx = len(self.chunks)
        elif tag == "code" and not self.in_pre:
            role = "code"
            self.chunks.append("`")
        elif tag in ("ul", "ol"):
            role = "list"
            self.list_stack.append(tag)
            self.chunks.append("\n")
        elif tag == "li":
            role = "li"
            self.in_li_depth += 1
            bullet = "1. " if (self.list_stack and self.list_stack[-1] == "ol") else "- "
            self.chunks.append(f"\n{bullet}")
        elif tag in ("p", "section", "div"):
            if self.in_li_depth > 0:
                pass
            elif self.blockquote_depth > 0:
                self.chunks.append("\n> ")
            else:
                self.chunks.append("\n\n")
        elif tag in ("strong", "b") or (tag == "span" and is_bold_style and self.bold_depth == 0):
            role = "bold"
            self.bold_depth += 1
            self.chunks.append("**")

        self.tag_stack.append((tag, role))

    def handle_endtag(self, tag: str) -> None:
        if not self.in_content or tag in VOID_TAGS:
            return

        # Pop matching tag (tolerant to minor malformed nesting)
        role = ""
        if self.tag_stack:
            popped_tag, role = self.tag_stack.pop()
            if popped_tag != tag:
                # Search shallowly up stack if browser HTML had stray tag mismatch
                for i in range(len(self.tag_stack) - 1, max(-1, len(self.tag_stack) - 5), -1):
                    if self.tag_stack[i][0] == tag:
                        # Unwind roles cleanly
                        self.tag_stack.append((popped_tag, role))
                        while len(self.tag_stack) > i:
                            _, r = self.tag_stack.pop()
                            self._close_role(r)
                            self.content_depth -= 1
                        if self.content_depth <= 0:
                            self.in_content = False
                        return

        self._close_role(role)
        self.content_depth -= 1
        if self.content_depth <= 0:
            self.in_content = False

    def _close_role(self, role: str) -> None:
        if role == "skip":
            self.skip_depth = max(0, self.skip_depth - 1)
        elif self.skip_depth == 0:
            if role == "bold":
                self.bold_depth = max(0, self.bold_depth - 1)
                self.chunks.append("**")
            elif role == "blockquote":
                self.blockquote_depth = max(0, self.blockquote_depth - 1)
                self.chunks.append("\n\n")
            elif role == "pre":
                if self._pre_start_idx is not None:
                    pre_body = "".join(self.chunks[self._pre_start_idx:])
                    self.chunks[self._pre_start_idx:] = [escape_pre_backticks(pre_body)]
                    self._pre_start_idx = None
                self.in_pre = False
                self.chunks.append("\n```\n\n")
            elif role == "code":
                self.chunks.append("`")
            elif role == "li":
                self.in_li_depth = max(0, self.in_li_depth - 1)
            elif role == "list" and self.list_stack:
                self.list_stack.pop()
                self.chunks.append("\n\n")
            elif role in ("h2", "h3", "h4"):
                self.chunks.append("\n\n")

    def handle_data(self, data: str) -> None:
        if not self.in_content or self.skip_depth > 0:
            return
        if not self.in_pre:
            text = re.sub(r"[ \t\r\n]+", " ", data).replace("\u00a0", " ")
            text = html_lib.escape(text, quote=False)
        else:
            text = escape_pre_backticks(data)
        if not text:
            return
        self.chunks.append(text)

    def get_markdown(self, strip_footer: bool = True) -> str:
        if self.in_pre and self._pre_start_idx is not None:
            pre_body = "".join(self.chunks[self._pre_start_idx:])
            self.chunks[self._pre_start_idx:] = [escape_pre_backticks(pre_body)]
            self._pre_start_idx = None
            self.in_pre = False
            self.chunks.append("\n```\n\n")
        raw = "".join(self.chunks)

        # Clean empty bold markers and tidy inner spaces
        raw = re.sub(r"\*\*\s*\*\*", "", raw)
        raw = re.sub(r"\*\*([^\n*]+?)\*\*", lambda m: f"**{m.group(1).strip()}**" if m.group(1).strip() else "", raw)

        lines = []
        for line in raw.splitlines():
            s = line.strip()
            if s == ">":
                lines.append("")
                continue
            if s.startswith("## ") or s.startswith("### "):
                prefix, rest = s.split(" ", 1)
                rest = rest.replace("**", "").strip()
                s = f"{prefix} {rest}"
            lines.append(s)

        text = "\n".join(lines)

        # Promote standalone bold numbered subheadings (e.g. **01 ...**, **一、...**) to ### headings
        text = re.sub(
            r"(?m)^\*\*((?:0?\d{1,2}\s+|[一二三四五六七八九十]+、)[^\n*]{2,55})\*\*$",
            r"### \1",
            text,
        )

        # Strip trailing WeChat author card boilerplate if present
        if strip_footer:
            for marker in ["\n//作者", "\n**//作者**", "\n作者信息"]:
                idx = text.find(marker)
                if idx != -1 and idx > len(text) * 0.7:
                    text = text[:idx]
                    break

        text = re.sub(r"(?m)^##+\s*$", "", text)
        text = re.sub(r"\n{3,}", "\n\n", text).strip()

        # Escape literal currency $ followed by digits so KaTeX doesn't misparse prices
        text = re.sub(r"(?<!\\)\$(?=\d)", r"\$", text)
        return text


def main() -> int:
    parser = argparse.ArgumentParser(description="Convert browser-saved WeChat HTML into an Astro essay.")
    parser.add_argument("html_file", help="Path to browser-saved WeChat .html file")
    parser.add_argument("--slug", required=True, help="URL slug (e.g. bioai-physical-economics)")
    parser.add_argument("--id-code", default="RG-007", help="Specimen ID code (e.g. RG-007)")
    parser.add_argument("--date", default="", help="Override publish date YYYY-MM-DD")
    parser.add_argument("--category", default="深度专题", choices=["深度专题", "科技评论", "前沿进展", "人物史话", "随笔与演讲"])
    parser.add_argument("--tags", default="合成生物学", help="Comma-separated tags")
    parser.add_argument("--title", default="", help="Override extracted title")
    parser.add_argument("--subtitle", default="", help="Optional subtitle")
    parser.add_argument("--summary", default="", help="Optional one-sentence summary")
    parser.add_argument("--url", default="", help="Original WeChat article URL")
    parser.add_argument("--skip-first-img", action="store_true", help="Skip first large image (WeChat top banner)")
    parser.add_argument("--featured", action="store_true", help="Mark essay as featured")
    parser.add_argument("--keep-footer", action="store_true", help="Keep trailing //作者 footer block")
    args = parser.parse_args()

    cli_url = args.url.strip()
    if cli_url and not is_http_url(cli_url):
        print(
            f"Error: --url must use http:// or https:// protocol: {cli_url}",
            file=sys.stderr,
        )
        return 1

    html_path = pathlib.Path(args.html_file).resolve()
    if not html_path.exists():
        print(f"Error: HTML file not found: {html_path}", file=sys.stderr)
        return 1

    repo_website = pathlib.Path(__file__).resolve().parent.parent
    img_out_dir = repo_website / "public" / "images" / "essays" / args.slug
    img_url_prefix = f"/images/essays/{args.slug}"

    full_html = html_path.read_text(encoding="utf-8", errors="ignore")

    m_title = re.search(r'id="activity-name"[^>]*>([\s\S]*?)</h1>', full_html)
    extracted_title = re.sub(r"<[^>]+>", "", html_lib.unescape(m_title.group(1))).strip() if m_title else html_path.stem
    extracted_title = re.sub(r"^[再创]+[丨|]\s*", "", extracted_title).strip()
    extracted_title = re.sub(r"[丨|]\s*再创\s*$", "", extracted_title).strip()

    m_time = re.search(r'id="publish_time"[^>]*>([\s\S]*?)</em>', full_html)
    extracted_date = parse_wechat_date(re.sub(r"<[^>]+>", "", m_time.group(1))) if m_time else None

    m_url = re.search(r'property="og:url"\s+content="([^"]+)"', full_html) or re.search(r'var\s+msg_link\s*=\s*"([^"]+)"', full_html)
    extracted_url = ""
    if m_url:
        u = html_lib.unescape(m_url.group(1)).replace("\\x26amp;", "&").replace("\\x26", "&").split("#")[0].strip()
        extracted_url = validate_source_url(u)

    js_start = full_html.find('id="js_content"')
    if js_start == -1:
        print("Error: Could not find id=\"js_content\" in HTML.", file=sys.stderr)
        return 1
    div_start = full_html.rfind("<div", max(0, js_start - 200), js_start)
    js_end = full_html.find('id="content_bottom_area"', js_start)
    if js_end == -1:
        js_end = len(full_html)
    target_html = full_html[div_start:js_end]

    if img_out_dir.exists():
        for old_f in img_out_dir.glob("*.webp"):
            old_f.unlink()

    wx = WeChatContentParser(
        html_path.parent,
        img_out_dir,
        img_url_prefix,
        skip_first_img=args.skip_first_img,
    )
    wx.feed(target_html)

    title = args.title.strip() or extracted_title
    pub_date = args.date.strip() or extracted_date or "2026-01-01"
    md_body = wx.get_markdown(strip_footer=not args.keep_footer)
    chars = len(re.sub(r"\s+", "", md_body))
    mins = max(3, round(chars / 450))
    summary = args.summary.strip() or re.sub(r"[#>*`!\[\]\(\)]", "", md_body).replace("\n", " ").strip()[:115] + "…"
    tags = [t.strip() for t in args.tags.split(",") if t.strip()]

    date_yaml = pub_date if re.fullmatch(r"\d{4}-\d{2}-\d{2}", pub_date) else yaml_scalar(pub_date)
    fm = [
        "---",
        f"idCode: {yaml_scalar(args.id_code)}",
        f"title: {yaml_scalar(title)}",
    ]
    if args.subtitle:
        fm.append(f"subtitle: {yaml_scalar(args.subtitle)}")
    fm.extend([
        f"date: {date_yaml}",
        f"category: {yaml_scalar(args.category)}",
        "tags: [" + ", ".join(yaml_scalar(t) for t in tags) + "]",
        f"summary: {yaml_scalar(summary)}",
        f"featured: {'true' if args.featured else 'false'}",
        f"readingMinutes: {mins}",
    ])
    source_url = validate_source_url(cli_url) or extracted_url
    if source_url:
        fm.append(f"sourceUrl: {yaml_scalar(source_url)}")
    if wx.saved_images:
        fm.append(f"coverImage: {yaml_scalar(wx.saved_images[0])}")
    fm.append("---")

    out_md = repo_website / "src" / "content" / "essays" / f"{args.slug}.md"
    out_md.write_text("\n".join(fm) + "\n\n" + md_body + "\n", encoding="utf-8")
    print(f"Imported: {out_md}")
    print(f"Title:    {title}")
    print(f"Date:     {pub_date}")
    print(f"Images:   {len(wx.saved_images)} figures saved to {img_out_dir}")
    print(f"Length:   {chars} chars (~{mins} min read)")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
