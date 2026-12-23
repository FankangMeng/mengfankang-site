#!/usr/bin/env python3
"""
Generate custom 1200x630 Bio-Lab Minimal × REGENESIS VI Open Graph PNG share cards
for all essays and core pages.

Outputs: website/public/og/<slug>.png
"""

from __future__ import annotations
import pathlib
import re
from PIL import Image, ImageDraw, ImageFont

W, H = 1200, 630
BG = (239, 239, 233)          # #EFEFE9 Archival Lab Bone
SURFACE = (247, 247, 242)     # #F7F7F2
INK = (13, 11, 11)            # #0D0B0B
INK_2 = (71, 68, 65)          # #474441
MUTED = (118, 114, 107)       # #76726B
SIGNAL = (231, 20, 27)        # #E7141B Regenesis Signal Red
RULE = (209, 207, 199)        # Hairline grid rule

ROOT = pathlib.Path(__file__).resolve().parent.parent
ESSAYS_DIR = ROOT / "src" / "content" / "essays"
ART_DIR = ROOT / "public" / "images" / "essays"
OUT_DIR = ROOT / "public" / "og"
AVATAR_PATH = ROOT / "public" / "images" / "fankang-avatar.webp"
# VI 2.0 标志：精修版 R 徽标（纸色方块）和 L2 双语小号组合标（与网站页眉同一文件）。
# 由 scripts/assets/render-brand.mjs 从 SVG 生成并放在仓库里，全新克隆或在副本里构建时也不会缺。
LOGO_PATH = ROOT / "scripts" / "assets" / "regenesis-mark.png"
LOCKUP_PATH = ROOT / "scripts" / "assets" / "regenesis-lockup-l2.png"


def load_font(candidates: list[tuple[str, int]], size: int) -> ImageFont.FreeTypeFont:
    for path, index in candidates:
        p = pathlib.Path(path)
        if p.exists():
            try:
                return ImageFont.truetype(str(p), size=size, index=index)
            except Exception:
                pass
    # 退回 PIL 默认字体会画出缺字的分享图，宁可让构建失败
    tried = "、".join(dict.fromkeys(path for path, _ in candidates))
    raise SystemExit(f"generate_og: 没有可用的字体（试过 {tried}）。分享图需要在带这些字体的 macOS 上生成。")


SERIF_BOLD = [
    ("/System/Library/Fonts/Supplemental/Songti.ttc", 6),
    ("/System/Library/Fonts/Supplemental/Songti.ttc", 1),
    ("/System/Library/Fonts/Supplemental/Songti.ttc", 0),
    ("/System/Library/Fonts/STHeiti Medium.ttc", 0),
]
SANS_MED = [
    ("/System/Library/Fonts/Hiragino Sans GB.ttc", 1),
    ("/System/Library/Fonts/Hiragino Sans GB.ttc", 0),
    ("/System/Library/Fonts/STHeiti Medium.ttc", 0),
]
SANS_REG = [
    ("/System/Library/Fonts/Hiragino Sans GB.ttc", 0),
    ("/System/Library/Fonts/STHeiti Light.ttc", 0),
]
MONO = [
    ("/System/Library/Fonts/Menlo.ttc", 0),
    ("/System/Library/Fonts/Helvetica.ttc", 0),
]


def wrap_text(draw: ImageDraw.ImageDraw, text: str, font: ImageFont.FreeTypeFont, max_w: int, max_lines: int) -> list[str]:
    # Tokenize so Latin/numeric words never split mid-word, while CJK wraps cleanly per char
    tokens = re.findall(r"[A-Za-z0-9._/@-]+|\s+|.", text)
    lines: list[str] = []
    cur = ""
    for tok in tokens:
        if tok == "\n":
            lines.append(cur.rstrip())
            cur = ""
            continue
        if not cur and tok.isspace():
            continue
        test = cur + tok
        if draw.textlength(test, font=font) <= max_w:
            cur = test
        else:
            if cur:
                lines.append(cur.rstrip())
            cur = tok.lstrip()
            if len(lines) >= max_lines:
                break
    if cur and len(lines) < max_lines:
        lines.append(cur.rstrip())
    if len(lines) == max_lines:
        joined_len = sum(len(l) for l in lines)
        if joined_len + 2 < len(text.replace("\n", "")):
            lines[-1] = lines[-1].rstrip()[:-1] + "…"
    return lines


def check_assets() -> None:
    """素材缺任何一个就直接报错，不生成缺件的分享图。"""
    missing = [str(p) for p in (LOGO_PATH, LOCKUP_PATH, AVATAR_PATH) if not p.is_file()]
    if missing:
        raise SystemExit("generate_og: 缺少素材：" + "、".join(missing))


def load_logo_badge(size: int = 84) -> Image.Image:
    sq = Image.open(LOGO_PATH).convert("RGBA")
    sq.thumbnail((size, size), Image.Resampling.LANCZOS)
    return sq


def load_lockup(height: int = 30) -> Image.Image:
    im = Image.open(LOCKUP_PATH).convert("RGBA")
    return im.resize((round(im.width * height / im.height), height), Image.Resampling.LANCZOS)


def make_circular_avatar(size: int = 112) -> Image.Image:
    im = Image.open(AVATAR_PATH).convert("RGBA").resize((size, size), Image.Resampling.LANCZOS)
    mask = Image.new("L", (size, size), 0)
    ImageDraw.Draw(mask).ellipse((0, 0, size - 1, size - 1), fill=255)
    out = Image.new("RGBA", (size, size), (0, 0, 0, 0))
    out.paste(im, (0, 0), mask)
    return out


def render_card(
    out_path: pathlib.Path,
    *,
    code: str,
    category: str,
    title: str,
    subtitle: str,
    date_str: str,
    show_avatar: bool = False,
) -> None:
    img = Image.new("RGBA", (W, H), BG + (255,))
    draw = ImageDraw.Draw(img)

    # Subtle archival millimeter dot grid
    for x in range(28, W, 28):
        for y in range(28, H, 28):
            draw.point((x, y), fill=(13, 11, 11, 22))

    # Outer Swiss structural frame
    m = 44
    draw.rectangle((m, m, W - m, H - m), fill=SURFACE + (255,), outline=INK, width=2)

    # Registration crosshair marks (+) at corners
    f_cross = load_font(MONO, 16)
    for cx, cy in [(m - 12, m - 16), (W - m + 2, m - 16), (m - 12, H - m - 2), (W - m + 2, H - m - 2)]:
        draw.text((cx, cy), "+", fill=MUTED, font=f_cross)

    # Top telemetry bar inside frame
    top_y = m + 56
    draw.line((m, top_y, W - m, top_y), fill=RULE, width=2)

    # Pulsing-style red origin dot + domain
    draw.ellipse((m + 28, m + 21, m + 42, m + 35), fill=SIGNAL)
    f_mono_sm = load_font(MONO, 17)
    f_mono_bold = load_font(MONO, 18)
    draw.text((m + 54, m + 18), "MENGFANKANG.COM  //  REGENESIS LAB NOTES", fill=INK, font=f_mono_bold)

    # Right side of top bar: Specimen Code + Date
    right_meta = f"{code}  ·  {date_str}"
    rm_w = draw.textlength(right_meta, font=f_mono_sm)
    draw.text((W - m - 28 - rm_w, m + 19), right_meta, fill=MUTED, font=f_mono_sm)

    # Category pill
    f_cat = load_font(SANS_MED, 20)
    cat_y = top_y + 38
    cat_w = int(draw.textlength(category, font=f_cat)) + 34
    draw.rectangle((m + 32, cat_y, m + 32 + cat_w, cat_y + 38), fill=BG, outline=INK, width=1)
    draw.rectangle((m + 32, cat_y, m + 38, cat_y + 38), fill=SIGNAL)
    draw.text((m + 50, cat_y + 7), category, fill=INK, font=f_cat)

    # Title area
    text_max_w = W - 2 * m - 64 - (170 if show_avatar else 120)
    f_title = load_font(SERIF_BOLD, 54 if len(title) <= 18 else 46)
    title_lines = wrap_text(draw, title, f_title, text_max_w, max_lines=3)
    ty = cat_y + 66
    line_h = 68 if len(title) <= 18 else 60
    for ln in title_lines:
        draw.text((m + 32, ty), ln, fill=INK, font=f_title)
        ty += line_h

    # Signal red accent bar under title
    draw.rectangle((m + 32, ty + 10, m + 112, ty + 15), fill=SIGNAL)

    # Subtitle / Summary
    f_sub = load_font(SANS_REG, 22)
    sub_lines = wrap_text(draw, subtitle, f_sub, W - 2 * m - 220, max_lines=2)
    sy = ty + 32
    for ln in sub_lines:
        draw.text((m + 32, sy), ln, fill=INK_2, font=f_sub)
        sy += 34

    # Right decorative mark or circular avatar
    if show_avatar:
        av = make_circular_avatar(126)
        ax, ay = W - m - 160, top_y + 42
        draw.ellipse((ax - 6, ay - 6, ax + 132, ay + 132), fill=BG, outline=RULE, width=2)
        img.paste(av, (ax, ay), av)
    else:
        logo = load_logo_badge(100)
        img.paste(logo, (W - m - 128, top_y + 34), logo)

    # Bottom bar inside frame
    bot_y = H - m - 68
    draw.line((m, bot_y, W - m, bot_y), fill=INK, width=2)
    f_author = load_font(SANS_MED, 21)
    draw.text((m + 32, bot_y + 21), "孟凡康 · Fankang Meng", fill=INK, font=f_author)

    # Brand lockup bottom right: VI 2.0 L2 双语小号组合标
    lockup = load_lockup(34)
    img.paste(lockup, (W - m - 32 - lockup.width, bot_y + 17), lockup)

    OUT_DIR.mkdir(parents=True, exist_ok=True)
    img.convert("RGB").save(out_path, "PNG", optimize=True)
    print(f"Generated OG card: {out_path.name}")


def render_card_art(
    out_path: pathlib.Path,
    *,
    code: str,
    category: str,
    title: str,
    subtitle: str,
    date_str: str,
    art_path: pathlib.Path,
) -> None:
    """带版画底图的分享卡：整幅地形图作背景，左侧压一块纸色面板放标题。"""
    img = Image.new("RGBA", (W, H), BG + (255,))
    art = Image.open(art_path).convert("RGB")
    scale = max(W / art.width, H / art.height)
    art = art.resize((int(art.width * scale), int(art.height * scale)), Image.Resampling.LANCZOS)
    img.paste(art, ((W - art.width) // 2, (H - art.height) // 2))
    draw = ImageDraw.Draw(img)
    m = 44
    pw = 612
    draw.rectangle((m, m, m + pw, H - m), fill=SURFACE + (255,), outline=INK, width=2)

    draw.ellipse((m + 28, m + 24, m + 42, m + 38), fill=SIGNAL)
    f_mono = load_font(MONO, 17)
    f_mono_b = load_font(MONO, 18)
    draw.text((m + 54, m + 21), "MENGFANKANG.COM", fill=INK, font=f_mono_b)
    meta = f"{code} · {date_str}"
    draw.text((m + pw - 28 - draw.textlength(meta, font=f_mono), m + 22), meta, fill=MUTED, font=f_mono)
    draw.line((m, m + 62, m + pw, m + 62), fill=RULE, width=2)

    f_cat = load_font(SANS_MED, 20)
    cat_y = m + 90
    cat_w = int(draw.textlength(category, font=f_cat)) + 34
    draw.rectangle((m + 32, cat_y, m + 32 + cat_w, cat_y + 38), fill=BG, outline=INK, width=1)
    draw.rectangle((m + 32, cat_y, m + 38, cat_y + 38), fill=SIGNAL)
    draw.text((m + 50, cat_y + 7), category, fill=INK, font=f_cat)

    f_title = load_font(SERIF_BOLD, 58 if len(title) <= 10 else 50)
    lines = wrap_text(draw, title, f_title, pw - 64, max_lines=3)
    ty = cat_y + 70
    lh = 78 if len(title) <= 10 else 66
    for ln in lines:
        draw.text((m + 32, ty), ln, fill=INK, font=f_title)
        ty += lh
    draw.rectangle((m + 32, ty + 6, m + 112, ty + 11), fill=SIGNAL)

    f_sub = load_font(SANS_REG, 22)
    sy = ty + 34
    for ln in wrap_text(draw, subtitle, f_sub, pw - 64, max_lines=3):
        draw.text((m + 32, sy), ln, fill=INK_2, font=f_sub)
        sy += 34

    bot = H - m - 62
    draw.line((m, bot, m + pw, bot), fill=INK, width=2)
    f_a = load_font(SANS_MED, 21)
    draw.text((m + 32, bot + 18), "孟凡康 · Fankang Meng", fill=INK, font=f_a)
    lockup = load_lockup(34)
    img.paste(lockup, (m + pw - 32 - lockup.width, bot + 14), lockup)
    OUT_DIR.mkdir(parents=True, exist_ok=True)
    img.convert("RGB").save(out_path, "PNG", optimize=True)
    print(f"Generated OG card (art): {out_path.name}")


def parse_frontmatter(path: pathlib.Path) -> dict[str, str]:
    text = path.read_text(encoding="utf-8")
    m = re.match(r"^---\s*\n([\s\S]*?)\n---", text)
    if not m:
        return {}
    data: dict[str, str] = {}
    for line in m.group(1).splitlines():
        kv = re.match(r"^([a-zA-Z0-9_]+):\s*(.*)$", line.strip())
        if kv:
            k, v = kv.group(1), kv.group(2).strip()
            if (v.startswith("'") and v.endswith("'")) or (v.startswith('"') and v.endswith('"')):
                v = v[1:-1]
            data[k] = v
    return data


def main() -> int:
    check_assets()

    # Core static pages
    render_card(
        OUT_DIR / "home.png",
        code="MFK-01",
        category="个人品牌档案",
        title="机器，正在生物化；而生物，正在工程化。",
        subtitle="孟凡康（Fankang Meng）· 合成生物学、人工智能与深空生命工程 · 再创丨Regenesis",
        date_str="2026",
        show_avatar=True,
    )
    render_card(
        OUT_DIR / "essays.png",
        code="WRITING",
        category="文章与思考",
        title="合成生物学与 BioAI 文章索引",
        subtitle="孟凡康（Fankang Meng）· 2018–2026 深度专题、科技评论、前沿进展与演讲实录",
        date_str="2018–2026",
        show_avatar=False,
    )
    render_card(
        OUT_DIR / "podcast.png",
        code="AUDIO",
        category="再创播客",
        title="再创丨Regenesis Podcast",
        subtitle="聚焦合成生物学、人工智能与前沿生物技术产业化观察。",
        date_str="小宇宙 FM",
        show_avatar=False,
    )
    render_card(
        OUT_DIR / "about.png",
        code="DOSSIER",
        category="个人档案",
        title="孟凡康 · Fankang Meng",
        subtitle="帝国理工学院生物工程博士 · 涌源合生联合创始人兼首席科学家 · 再创丨Regenesis 创办者与主编",
        date_str="MENGFANKANG.COM",
        show_avatar=True,
    )

    # All essays
    for md in sorted([*ESSAYS_DIR.glob("*.md"), *ESSAYS_DIR.glob("*.mdx")]):
        fm = parse_frontmatter(md)
        # 科幻小说用故事自己的封面（1200 × 630），不套通用卡片
        share = ART_DIR / md.stem / "share.webp"
        if share.exists():
            OUT_DIR.mkdir(parents=True, exist_ok=True)
            Image.open(share).convert("RGB").save(OUT_DIR / f"{md.stem}.png", "PNG", optimize=True)
            print(f"Copied OG cover: {md.stem}.png")
            continue
        art = ART_DIR / md.stem / "hero-wide.webp"
        if art.exists():
            render_card_art(
                OUT_DIR / f"{md.stem}.png",
                code=fm.get("idCode", "RG-000"),
                category=fm.get("category", "文章"),
                title=fm.get("title", md.stem),
                subtitle=fm.get("subtitle") or fm.get("summary", ""),
                date_str=fm.get("date", "2026").replace("-", "."),
                art_path=art,
            )
            continue
        render_card(
            OUT_DIR / f"{md.stem}.png",
            code=fm.get("idCode", "RG-000"),
            category=fm.get("category", "文章"),
            title=fm.get("title", md.stem),
            subtitle=fm.get("subtitle") or fm.get("summary", ""),
            date_str=fm.get("date", "2026").replace("-", "."),
            show_avatar=False,
        )
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
