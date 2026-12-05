# /// script
# requires-python = ">=3.12"
# dependencies = [
#   "numpy>=2.2,<3",
#   "opencv-python-headless>=4.11,<5",
# ]
# ///
"""
《把生物数据做成产品》的版画：题图、章首图、尾图与分享图底图。

地形来自 src/lib/daap/sim.ts（与网页交互图同一份高度场），本脚本只负责“刻版”：
等高线（距离场抗锯齿）、莱曼晕滃线（沿梯度的楔形短线，西北打光）、
失活区的水纹线、未测绘区域的虚线，以及朱红套色的旗帜、基准点与样本。
图里不烙任何文字，中文标签一律由网页排版。

运行：uv run scripts/art/render_terrain.py [--seed N] [--only 名称]
产物写入 public/images/essays/bio-data-as-a-product/，需入库；不属于 npm run build。
"""

from __future__ import annotations

import argparse
import json
import math
import pathlib
import subprocess
import tempfile

import cv2
import numpy as np

ROOT = pathlib.Path(__file__).resolve().parents[2]
OUT = ROOT / "public" / "images" / "essays" / "bio-data-as-a-product"
EXPORT = ROOT / "scripts" / "art" / "export-field.ts"
DEFAULT_SEED_FILE = ROOT / "src" / "data" / "daap" / "seed.json"

# BGR
PAPER = np.array([233, 239, 239], np.float32)  # #EFEFE9，与页面底色一致
SAND = np.array([199, 214, 221], np.float32)  # 已测绘高地的淡赭底色
INK = np.array([20, 23, 26], np.float32)
INK_SOFT = np.array([96, 100, 106], np.float32)
RED = np.array([27, 20, 224], np.float32)
BLUE = np.array([214, 95, 47], np.float32)  # 钴蓝 #2F5FD6：模型认知

STEP = 0.05
BASE = 0.123
SHIFT = 4  # cv2 亚像素定点位数


def fx(p) -> np.ndarray:
    return np.round(np.asarray(p, np.float64) * (1 << SHIFT)).astype(np.int32)


# --------------------------------------------------------------------- 场


class Field:
    def __init__(self, seed: int, view, w: int, h: int, ss_div: int = 3):
        """w、h 为超采样画布尺寸；高度场按 1/ss_div 导出后三次插值放大（场本身很平滑）。"""
        lw, lh = w // ss_div, h // ss_div
        with tempfile.TemporaryDirectory() as tmp:
            subprocess.run(
                ["node", str(EXPORT), tmp, str(seed), *[str(v) for v in view], str(lw), str(lh)],
                check=True,
                cwd=ROOT,
            )
            H = np.fromfile(f"{tmp}/height.f32", np.float32).reshape(lh, lw)
            A = np.fromfile(f"{tmp}/alive.f32", np.float32).reshape(lh, lw)
            MU = np.fromfile(f"{tmp}/mu.f32", np.float32).reshape(lh, lw)
            self.pts = json.loads(pathlib.Path(f"{tmp}/points.json").read_text())
        self.w, self.h, self.view = w, h, view
        self.H = cv2.resize(H, (w, h), interpolation=cv2.INTER_CUBIC)
        self.A = np.clip(cv2.resize(A, (w, h), interpolation=cv2.INTER_CUBIC), 0, 1)
        self.mu = cv2.resize(MU, (w, h), interpolation=cv2.INTER_CUBIC)
        gy, gx = np.gradient(self.H)
        self.gx, self.gy = gx.astype(np.float32), gy.astype(np.float32)
        self.g = np.sqrt(self.gx**2 + self.gy**2)

    def px(self, p) -> tuple[float, float]:
        x0, y0, x1, y1 = self.view
        return ((p["x"] - x0) / (x1 - x0) * self.w, (p["y"] - y0) / (y1 - y0) * self.h)

    def at(self, arr, x: float, y: float) -> float:
        xi = min(max(int(x), 0), self.w - 1)
        yi = min(max(int(y), 0), self.h - 1)
        return float(arr[yi, xi])


def noise(w: int, h: int, cell: float, seed: int) -> np.ndarray:
    rng = np.random.default_rng(seed)
    small = rng.random((int(h / cell) + 3, int(w / cell) + 3), dtype=np.float32)
    return cv2.resize(small, (w, h), interpolation=cv2.INTER_CUBIC)


def fractal(w: int, h: int, cell: float, seed: int) -> np.ndarray:
    n = noise(w, h, cell, seed) * 0.6 + noise(w, h, cell / 2.7, seed + 1) * 0.27 + noise(w, h, cell / 7, seed + 2) * 0.13
    return np.clip(n, 0, 1)


# --------------------------------------------------------------------- 线


def contour_alpha(f: Field, step=STEP, minor=2.2, major=4.4) -> np.ndarray:
    k = np.round((f.H - BASE) / step)
    level = BASE + k * step
    d = np.abs(f.H - level) / np.maximum(f.g, 2e-6)
    width = np.where(np.mod(k, 5) == 0, major, minor).astype(np.float32)
    a = np.clip(width / 2 + 0.5 - d, 0, 1)
    a[(k < 0) | (f.A < 0.55)] = 0
    return a.astype(np.float32)


def resample(poly: np.ndarray, spacing: float, rng) -> np.ndarray:
    seg = np.diff(poly, axis=0)
    ln = np.hypot(seg[:, 0], seg[:, 1])
    s = np.concatenate([[0], np.cumsum(ln)])
    if s[-1] < spacing:
        return np.empty((0, 2))
    t = np.arange(rng.random() * spacing, s[-1], spacing)
    t = t + rng.normal(0, spacing * 0.08, t.shape)
    return np.stack([np.interp(t, s, poly[:, 0]), np.interp(t, s, poly[:, 1])], 1)


def hachures(f: Field, css: float, mask: np.ndarray | None = None, seed=3, density=1.0) -> np.ndarray:
    """莱曼式晕滃线：沿每条等高线等距起笔，顺坡向下刻到下一条等高线前停笔。"""
    canvas = np.zeros((f.h, f.w), np.uint8)
    rng = np.random.default_rng(seed)
    spacing = 2.65 * css / density
    g_ref = float(np.percentile(f.g[f.A > 0.9], 92))
    light = np.array([-0.6, -0.8])
    levels = np.arange(BASE + STEP, float(f.H.max()), STEP)
    for level in levels:
        region = (f.H >= level).astype(np.uint8)
        contours, _ = cv2.findContours(region, cv2.RETR_LIST, cv2.CHAIN_APPROX_NONE)
        for c in contours:
            pts = c[:, 0, :].astype(np.float64)
            if len(pts) < 12:
                continue
            for p in resample(pts, spacing, rng):
                x, y = p
                if not (2 <= x < f.w - 2 and 2 <= y < f.h - 2):
                    continue
                if f.at(f.A, x, y) < 0.7:
                    continue
                if mask is not None and f.at(mask, x, y) < 0.5:
                    continue
                g0 = f.at(f.g, x, y)
                steep = min(g0 / g_ref, 1.25)
                if steep < 0.17 or rng.random() > min(1.0, 0.25 + steep * 1.3):
                    continue
                path = [(x, y)]
                length = 0.0
                limit = 17 * css
                direction = None
                while length < limit:
                    gx, gy = f.at(f.gx, x, y), f.at(f.gy, x, y)
                    m = math.hypot(gx, gy)
                    if m < 1e-7:
                        break
                    direction = (-gx / m, -gy / m)
                    x += direction[0] * 1.6
                    y += direction[1] * 1.6
                    length += 1.6
                    if f.at(f.H, x, y) <= level - STEP * 0.8 or f.at(f.A, x, y) < 0.6:
                        break
                    path.append((x, y))
                if len(path) < 3 or direction is None:
                    continue
                gx, gy = f.at(f.gx, path[0][0], path[0][1]), f.at(f.gy, path[0][0], path[0][1])
                m = math.hypot(gx, gy) or 1.0
                shade = (1 - ((-gx / m) * light[0] + (-gy / m) * light[1])) / 2
                width = css * (0.2 + 1.2 * shade**1.8) * (0.36 + 0.74 * min(steep, 1.0))
                P = np.array(path)
                T = np.gradient(P, axis=0)
                T /= np.maximum(np.linalg.norm(T, axis=1, keepdims=True), 1e-9)
                N = np.stack([-T[:, 1], T[:, 0]], 1)
                taper = np.linspace(1.0, 0.12, len(P))[:, None]
                left = P + N * taper * width / 2
                right = P - N * taper * width / 2
                cv2.fillPoly(canvas, [fx(np.concatenate([left, right[::-1]]))], 255, cv2.LINE_AA, SHIFT)
    return canvas.astype(np.float32) / 255


def waterlines(f: Field, css: float) -> np.ndarray:
    inside = (f.A < 0.55).astype(np.uint8)
    dist = cv2.distanceTransform(inside, cv2.DIST_L2, 5)
    a = np.zeros_like(f.H)
    gap, at = 2.8, 0.0
    width = 1.25
    for _ in range(9):
        a = np.maximum(a, np.clip(width * css / 2 + 0.5 - np.abs(dist - at * css), 0, 1) * inside)
        at += gap
        gap *= 1.24
        width = max(width * 0.84, 0.35)
    # 岸线
    edge = cv2.morphologyEx(inside, cv2.MORPH_GRADIENT, np.ones((3, 3), np.uint8))
    edge = cv2.GaussianBlur(cv2.dilate(edge, np.ones((int(css * 0.9) | 1,) * 2, np.uint8)).astype(np.float32), (0, 0), 0.8)
    return np.clip(np.maximum(a, edge), 0, 1).astype(np.float32)


def survey_mask(f: Field, points, radius: float, css: float, seed=11) -> np.ndarray:
    """已测绘区域：样本周围一圈，边界用噪声揉毛。radius 以画布高度为单位。"""
    img = np.ones((f.h, f.w), np.uint8)
    for p in points:
        x, y = f.px(p)
        if 0 <= x < f.w and 0 <= y < f.h:
            img[int(y), int(x)] = 0
    if img.min() != 0:
        return np.zeros((f.h, f.w), np.float32)
    dist = cv2.distanceTransform(img, cv2.DIST_L2, 5)
    r = radius * f.h
    wobble = (fractal(f.w, f.h, r * 0.9, seed) - 0.5) * r * 1.25
    soft = r * 0.16
    return np.clip((r + soft - (dist + wobble)) / (2 * soft), 0, 1).astype(np.float32)


def dashed_form_lines(f: Field, css: float) -> np.ndarray:
    a = contour_alpha(f, step=STEP * 2, minor=0.8 * css, major=0.8 * css)
    yy, xx = np.mgrid[0 : f.h, 0 : f.w]
    phase = ((xx * 0.83 + yy * 0.56) / (6.2 * css) + noise(f.w, f.h, 80 * css, 5) * 3) % 1
    return (a * (phase < 0.52)).astype(np.float32)


def hatch(w, h, spacing, width, angle) -> np.ndarray:
    yy, xx = np.mgrid[0:h, 0:w]
    t = (xx * math.cos(angle) + yy * math.sin(angle)) % spacing
    return np.clip(width / 2 + 0.5 - np.abs(t - spacing / 2), 0, 1).astype(np.float32)


# --------------------------------------------------------------------- 红版


class Plate:
    def __init__(self, w, h):
        self.a = np.zeros((h, w), np.uint8)
        self.knock = np.zeros((h, w), np.uint8)  # 让墨版在符号周围让位

    def alpha(self):
        return self.a.astype(np.float32) / 255

    def clear(self, c, r):
        cv2.circle(self.knock, fx(c), int(r * (1 << SHIFT)), 255, -1, cv2.LINE_AA, SHIFT)

    def dot(self, c, r, filled=True, width=2.0):
        if filled:
            cv2.circle(self.a, fx(c), int(r * (1 << SHIFT)), 255, -1, cv2.LINE_AA, SHIFT)
        else:
            cv2.circle(self.a, fx(c), int(r * (1 << SHIFT)), 255, max(1, int(width)), cv2.LINE_AA, SHIFT)

    def line(self, p, q, width):
        cv2.line(self.a, fx(p), fx(q), 255, max(1, int(round(width))), cv2.LINE_AA, SHIFT)

    def poly(self, pts):
        cv2.fillPoly(self.a, [fx(pts)], 255, cv2.LINE_AA, SHIFT)

    def flag(self, c, css, scale=1.0):
        x, y = c
        s = css * scale
        self.clear((x, y), 4.5 * s)
        self.line((x, y), (x, y - 26 * s), 1.5 * s)
        self.poly([(x, y - 26 * s), (x + 17 * s, y - 21.5 * s), (x + 11 * s, y - 19 * s), (x, y - 15.5 * s)])
        self.dot((x, y), 2.8 * s)

    def benchmark(self, c, css, scale=1.0):
        """三角点：内参锚点。"""
        x, y = c
        s = css * scale
        R = 8.2 * s
        tri = [(x, y - R), (x + R * 0.9, y + R * 0.55), (x - R * 0.9, y + R * 0.55)]
        self.clear(c, R * 1.25)
        for i in range(3):
            self.line(tri[i], tri[(i + 1) % 3], 1.5 * s)
        self.dot((x, y), 1.9 * s)


def distinct(points, k, gap):
    out = []
    for p in sorted(points, key=lambda q: -q["v"]):
        if all(math.hypot(p["x"] - q["x"], p["y"] - q["y"]) > gap for q in out):
            out.append(p)
        if len(out) == k:
            break
    return out


# --------------------------------------------------------------------- 合成


def paper(w, h, css, seed=2) -> np.ndarray:
    tone = (fractal(w, h, 260 * css, seed) - 0.5) * 3.2
    return PAPER[None, None, :] + tone[:, :, None]


def lay(img, alpha, color):
    a = alpha[:, :, None]
    return img * (1 - a) + color[None, None, :] * a


def engrave(f: Field, css: float, surveyed: np.ndarray, *, faint=True, seed=3) -> np.ndarray:
    ink = np.maximum(contour_alpha(f, minor=0.55 * css, major=1.15 * css) * 0.82, hachures(f, css, surveyed, seed) * 0.95)
    ink = np.maximum(ink, waterlines(f, css) * 0.78)
    ink *= surveyed
    ink *= 0.9 + 0.1 * fractal(f.w, f.h, 9 * css, 31)  # 墨色不匀
    img = paper(f.w, f.h, css)
    # 分层设色：只在测过的地方，越高越暖
    band = np.floor(np.clip((f.H - 0.2) / 0.16, 0, 4)) / 4
    img = lay(img, (cv2.GaussianBlur(band.astype(np.float32), (0, 0), css) * surveyed * (f.A > 0.55) * 0.85).astype(np.float32), SAND)
    if faint:
        ghost = dashed_form_lines(f, css) * (1 - surveyed) * 0.34
        shore = waterlines(f, css) * (1 - surveyed) * 0.07
        img = lay(img, np.maximum(ghost, shore), INK_SOFT)
    return lay(img, np.clip(ink, 0, 1), INK)


def print_red(img, plate: Plate, offset=(0, 0)):
    knock = plate.knock.astype(np.float32) / 255
    img = lay(img, knock * 0.88, PAPER)
    red = plate.alpha()
    if offset != (0, 0):
        M = np.float32([[1, 0, offset[0]], [0, 1, offset[1]]])
        red = cv2.warpAffine(red, M, (red.shape[1], red.shape[0]))
    return lay(img, red, RED)


def neatline(img, css, margin=5.6):
    """图廓：内外双线与刻度，向内收一圈。"""
    h, w = img.shape[:2]
    m = int(margin * css)
    cv2.rectangle(img, (0, 0), (w - 1, h - 1), PAPER.tolist(), m * 2)
    ink = INK.tolist()
    cv2.rectangle(img, (int(css * 0.5), int(css * 0.5)), (w - int(css * 0.8), h - int(css * 0.8)), ink, max(1, int(css * 0.7)))
    cv2.rectangle(img, (m, m), (w - m, h - m), ink, max(1, int(css * 0.5)))
    step = 18 * css
    for i, x in enumerate(np.arange(m, w - m - 1, step)):
        if i % 2 == 0:
            for y0 in (int(css * 2.2), h - m + int(css * 1.7)):
                cv2.rectangle(img, (int(x), y0), (int(min(x + step, w - m)), y0 + int(css * 1.4)), ink, -1)
    for i, y in enumerate(np.arange(m, h - m - 1, step)):
        if i % 2 == 0:
            for x0 in (int(css * 2.2), w - m + int(css * 1.7)):
                cv2.rectangle(img, (x0, int(y)), (x0 + int(css * 1.4), int(min(y + step, h - m))), ink, -1)
    return img


def save(img, name: str, out_w: int, out_h: int, quality=80):
    small = cv2.resize(np.clip(img, 0, 255).astype(np.float32), (out_w, out_h), interpolation=cv2.INTER_AREA)
    path = OUT / f"{name}.webp"
    cv2.imwrite(str(path), np.round(small).astype(np.uint8), [cv2.IMWRITE_WEBP_QUALITY, quality])
    print(f"{path.name}  {out_w}x{out_h}  {path.stat().st_size / 1024:.0f} KB")


def rel(f: Field, p) -> dict:
    x, y = f.px(p)
    return {"x": round(x / f.w, 4), "y": round(y / f.h, 4)}


# --------------------------------------------------------------------- 各图版


def hero(seed: int, name: str, view, out_w, out_h, css_w):
    ss = 2
    w, h = out_w * ss, out_h * ss
    css = w / css_w
    f = Field(seed, view, w, h)
    # 四个历史来源各自的“赢家”，加上老项目山头周围的副产品点
    winners = [max((p for p in f.pts["commodity"] if p["batch"] == k), key=lambda p: p["v"]) for k in range(4)]
    patch = winners + distinct(f.pts["byproduct"], 5, 0.045)
    mask = survey_mask(f, patch, 0.083, css)
    img = engrave(f, css, mask)
    plate = Plate(w, h)
    for p in distinct(f.pts["byproduct"], 26, 0.016):
        plate.clear(f.px(p), 3.6 * css)
        plate.dot(f.px(p), 2.0 * css)
    flags = Plate(w, h)
    for p in winners:
        flags.flag(f.px(p), css, 1.18)
    img = print_red(img, plate)
    img = print_red(img, flags, (0.7 * css, 0.35 * css))
    img = neatline(img.astype(np.float32).copy(), css)
    save(img, name, out_w, out_h)


def closing(seed: int, name: str, view, out_w, out_h, css_w):
    ss = 2
    w, h = out_w * ss, out_h * ss
    css = w / css_w
    f = Field(seed, view, w, h)
    img = engrave(f, css, np.ones((h, w), np.float32), faint=False, seed=5)
    # 模型认知：模型以为的功能边界（钴蓝），与墨色的真实海岸线几乎重合
    gmu = np.sqrt(sum(g**2 for g in np.gradient(f.mu)))
    d = np.abs(f.mu - f.pts["tau"]) / np.maximum(gmu, 2e-6)
    blue = np.clip(3.4 * css / 2 + 0.5 - d, 0, 1).astype(np.float32)
    # 模型只在 [0,1]² 内有数据，域外不画
    x0, y0, x1, y1 = f.view
    gx_ = x0 + (np.arange(f.w) + 0.5) / f.w * (x1 - x0)
    gy_ = y0 + (np.arange(f.h) + 0.5) / f.h * (y1 - y0)
    inside = ((gy_[:, None] >= 0) & (gy_[:, None] <= 1) & (gx_[None, :] >= 0) & (gx_[None, :] <= 1)).astype(np.float32)
    blue *= inside
    img = lay(img, blue * 0.95, BLUE).astype(np.float32)
    plate = Plate(w, h)
    for p in f.pts["survey"]:
        if p.get("anchor"):
            continue
        c = f.px(p)
        plate.clear(c, 3.4 * css)
        plate.dot(c, 2.1 * css, filled=p["v"] > f.pts["tau"], width=0.9 * css)
    for a in f.pts["anchors"]:
        plate.benchmark(f.px(a), css, 1.15)
    img = print_red(img, plate)
    img = neatline(img.astype(np.float32).copy(), css)
    save(img, name, out_w, out_h, quality=64)


def plate_strata(seed, name, out_w, out_h, css_w):
    """§一：沿“老山头 → 高峰”的测线切开地形，自下而上是 DNA、数据、模型、应用四层。"""
    ss = 2
    w, h = out_w * ss, out_h * ss
    css = w / css_w
    f = Field(seed, (-0.15, -0.15, 1.15, 1.15), 1500, 1500)
    peaks = f.pts["peaks"]
    p0, p1 = peaks[0], peaks[1]
    ext = 0.16
    xs_line = np.linspace(p0["x"] - (p1["x"] - p0["x"]) * ext, p1["x"] + (p1["x"] - p0["x"]) * ext, w).astype(np.float32)
    ys_line = np.linspace(p0["y"] - (p1["y"] - p0["y"]) * ext, p1["y"] + (p1["y"] - p0["y"]) * ext, w).astype(np.float32)
    mx = ((xs_line - f.view[0]) / (f.view[2] - f.view[0]) * f.w).astype(np.float32)
    my = ((ys_line - f.view[1]) / (f.view[3] - f.view[1]) * f.h).astype(np.float32)
    prof = cv2.remap(f.H, mx[None, :], my[None, :], cv2.INTER_CUBIC)[0]
    prof = cv2.GaussianBlur(prof[None, :], (0, 0), 1.6)[0]
    xs = np.arange(w)
    top = h * 0.62 - (prof - prof.min()) / (prof.max() - prof.min()) * h * 0.5
    yy, xx = np.mgrid[0:h, 0:w]
    below = (yy >= top[None, :]).astype(np.float32)
    wav = np.sin(xs / w * 7.3) * h * 0.012 + np.sin(xs / w * 17.0 + 1) * h * 0.006
    b1 = np.maximum(h * 0.66 + wav, top + h * 0.075)  # 应用 / 模型
    b2 = np.maximum(h * 0.76 + wav * 0.8, b1 + h * 0.07)  # 模型 / 数据
    b3 = np.maximum(h * 0.9 - wav * 0.6, b2 + h * 0.1)  # 数据 / DNA
    L_app = below * (yy < b1[None, :])
    L_model = (yy >= b1[None, :]) * (yy < b2[None, :])
    L_data = (yy >= b2[None, :]) * (yy < b3[None, :])
    L_dna = (yy >= b3[None, :]).astype(np.float32)
    ink = np.zeros((h, w), np.float32)
    d = yy - top[None, :]
    slope = np.abs(np.gradient(top))
    comb = hatch(w, h, 4.2 * css, 0.8 * css, 0.0)
    depth = (9 + np.clip(slope * 34, 0, 26)) * css
    ink = np.maximum(ink, comb * L_app * np.clip(1 - d / depth[None, :], 0, 1) ** 0.6 * 0.9)
    ink = np.maximum(ink, hatch(w, h, 6.5 * css, 0.6 * css, math.radians(55)) * L_model * 0.62)
    ink = np.maximum(ink, hatch(w, h, 7.5 * css, 0.65 * css, math.radians(90)) * L_data * 0.5)
    cross = np.maximum(hatch(w, h, 6.0 * css, 0.8 * css, math.radians(45)), hatch(w, h, 6.0 * css, 0.8 * css, math.radians(-45)))
    ink = np.maximum(ink, cross * L_dna * 0.72)
    ink *= 0.88 + 0.12 * fractal(w, h, 12 * css, 41)
    img = lay(paper(w, h, css), ink, INK).astype(np.float32)
    for line, t in ((top, 1.9), (b1, 0.9), (b2, 1.2), (b3, 1.5)):
        pts = np.stack([xs, line], 1)
        cv2.polylines(img, [fx(pts)], False, INK.tolist(), max(1, int(t * css)), cv2.LINE_AA, SHIFT)
    plate = Plate(w, h)
    rng = np.random.default_rng(9)
    for i in range(80):
        px = rng.uniform(0.02, 0.98) * w
        py = rng.uniform(b2[int(px)] + 5 * css, b3[int(px)] - 5 * css)
        plate.clear((px, py), 4.4 * css)
        plate.dot((px, py), 2.5 * css, filled=rng.random() > 0.42, width=1.0 * css)
    order = np.argsort(top)
    picked = []
    for i in order:
        if all(abs(i - j) > w * 0.2 for j in picked) and w * 0.05 < i < w * 0.95:
            picked.append(int(i))
        if len(picked) == 2:
            break
    for i in picked:
        plate.flag((i, top[i]), css, 1.05)
    img = print_red(img, plate)
    save(img, name, out_w, out_h)


def plate_stage(seed, name, stage, view, out_w, out_h, css_w):
    """章首窄幅图：同一片地形在不同的测绘阶段。"""
    ss = 2
    w, h = out_w * ss, out_h * ss
    css = w / css_w
    f = Field(seed, view, w, h)
    pts = f.pts
    plate = Plate(w, h)
    social = name.endswith("-social")  # 3:2 画幅：边缘留白和罗盘大小单独处理
    if stage == "seams":
        # §二：同一片地面被四张图幅分段画出。每张图幅的“海平面”各不相同，所以等高线在接缝处对不上
        import copy

        img = paper(w, h, css).astype(np.float32)
        img = lay(img, dashed_form_lines(f, css) * 0.22, INK_SOFT).astype(np.float32)
        gains = [1.0, 1.22, 0.84, 1.12]
        shifts = [0.0, 0.075, -0.06, 0.1]
        angles = [-1.6, 1.4, -0.9, 1.8]
        moves = [(0, 7), (-9, -7), (8, 9), (-5, -4)]
        n = 4
        sheet_w = w / n * 1.2
        for k in range(n):
            fk = copy.copy(f)
            fk.H = f.H * gains[k] + shifts[k]
            fk.gx, fk.gy, fk.g = f.gx * gains[k], f.gy * gains[k], f.g * gains[k]
            full = engrave(fk, css, np.ones((h, w), np.float32), faint=False, seed=8 + k)
            cx = (k + 0.5) / n * w
            box = cv2.boxPoints(((cx, h / 2), (sheet_w, h * 0.9), angles[k]))
            m = np.zeros((h, w), np.uint8)
            cv2.fillPoly(m, [fx(box)], 255, cv2.LINE_AA, SHIFT)
            m = m.astype(np.float32) / 255
            dx, dy = moves[k][0] * css, moves[k][1] * css
            M = np.float32([[1, 0, dx], [0, 1, dy]])
            moved = cv2.warpAffine(full.astype(np.float32), M, (w, h), borderValue=PAPER.tolist())
            m = cv2.warpAffine(m, M, (w, h))
            shadow = cv2.GaussianBlur(cv2.warpAffine(m, np.float32([[1, 0, 3 * css], [0, 1, 4 * css]]), (w, h)), (0, 0), 3 * css)
            img = lay(img, shadow * 0.22 * (1 - m), INK).astype(np.float32)
            img = img * (1 - m[:, :, None]) + moved * m[:, :, None]
            moved_box = box + np.array([dx, dy])
            cv2.polylines(img, [fx(moved_box)], True, INK.tolist(), max(1, int(0.9 * css)), cv2.LINE_AA, SHIFT)
            for p in pts["commodity"]:
                if p["batch"] != k:
                    continue
                qx, qy = f.px(p)
                c = (qx + dx, qy + dy)
                if cv2.pointPolygonTest(moved_box.astype(np.float32), (float(c[0]), float(c[1])), False) >= 0:
                    plate.clear(c, 3.6 * css)
                    plate.dot(c, 2.2 * css, filled=p["v"] > pts["tau"], width=0.9 * css)
        img = print_red(img, plate)
    elif stage == "frontier":
        # §三：测绘边界向未知处推进，新样本落在前沿上（已知与未知的交界）
        known = survey_mask(f, pts["byproduct"] + pts["product"][:40], 0.1, css, seed=23)
        img = engrave(f, css, known, seed=9)
        edge = (known > 0.5).astype(np.uint8)
        contours, _ = cv2.findContours(edge, cv2.RETR_EXTERNAL, cv2.CHAIN_APPROX_NONE)
        rng = np.random.default_rng(17)
        placed = []
        for c in contours:
            line = c[:, 0, :].astype(np.float64)
            if len(line) < 240:
                continue
            for p in resample(line, 52 * css, rng):
                q = p + rng.normal(0, 9 * css, 2)
                if not (12 * css < q[0] < f.w - 12 * css and 12 * css < q[1] < f.h - 12 * css):
                    continue
                if all(math.hypot(q[0] - o[0], q[1] - o[1]) > 22 * css for o in placed):
                    placed.append(q)
        for q in placed:
            plate.clear(tuple(q), 3.6 * css)
            plate.dot(tuple(q), 2.2 * css, filled=f.at(f.H, q[0], q[1]) > pts["tau"], width=0.9 * css)
        img = print_red(img, plate)
    elif stage == "network":
        # §四：控制测量网
        img = engrave(f, css, np.ones((h, w), np.float32), faint=False, seed=10)
        img = lay(img, np.full((h, w), 0.42, np.float32), PAPER).astype(np.float32)
        anchors = list(pts["anchors"])
        for ax, ay in ((-0.14, 0.2), (-0.1, 0.86), (0.28, 0.08), (1.14, 0.16), (1.1, 0.9), (0.5, 0.96), (1.32, 0.55), (-0.32, 0.52)):
            if view[0] < ax < view[2]:
                anchors.append({"x": ax, "y": ay})
        sub = cv2.Subdiv2D((0, 0, w, h))
        inside = []
        for a in anchors:
            x, y = f.px(a)
            edge = 14 * css if social else 2
            if edge < x < w - edge and edge < y < h - edge:
                sub.insert((float(x), float(y)))
                inside.append((x, y))
        for t in sub.getTriangleList():
            tri = t.reshape(3, 2)
            if np.all((tri[:, 0] >= 0) & (tri[:, 0] <= w) & (tri[:, 1] >= 0) & (tri[:, 1] <= h)):
                for i in range(3):
                    p, q = tri[i], tri[(i + 1) % 3]
                    if np.linalg.norm(p - q) < h * 1.5:
                        plate.line(p, q, 0.8 * css)
        for c in inside:
            plate.benchmark(c, css, 1.2)
        img = print_red(img, plate)
    elif stage == "incognita":
        # §五：可测的地方画实，不可测的地方留作“未知地带”
        yy, xx = np.mgrid[0:h, 0:w]
        boundary = w * 0.6 + (fractal(w, h, h * 0.5, 51) - 0.5) * w * 0.11
        beyond = np.clip((xx - boundary) / (2 * css), 0, 1).astype(np.float32)
        img = engrave(f, css, 1 - beyond, faint=False, seed=12)
        lines = hatch(w, h, 7.5 * css, 0.7 * css, math.radians(45)) * beyond
        fade = np.clip((xx - boundary) / (w * 0.05), 0.35, 1)
        img = lay(img, (lines * 0.36 * fade).astype(np.float32), INK).astype(np.float32)
        edge = np.clip(1.4 * css / 2 + 0.5 - np.abs(xx - boundary), 0, 1) * (((yy / (9 * css)) % 1) < 0.62)
        img = lay(img, edge.astype(np.float32), RED).astype(np.float32)
        # 罗盘花
        cx, cy, r = w * 0.885, h * 0.5, min(h * 0.25, w * 0.08) if social else h * 0.25
        cv2.circle(img, fx((cx, cy)), int(r * 1.2 * (1 << SHIFT)), PAPER.tolist(), -1, cv2.LINE_AA, SHIFT)
        for radius, t in ((r * 1.2, 0.8), (r * 0.78, 0.5)):
            cv2.circle(img, fx((cx, cy)), int(radius * (1 << SHIFT)), INK.tolist(), max(1, int(t * css)), cv2.LINE_AA, SHIFT)
        for i in range(32):
            a = i * math.pi / 16
            inner = r * (1.2 if i % 4 else 1.08)
            cv2.line(img, fx((cx + math.cos(a) * inner, cy + math.sin(a) * inner)), fx((cx + math.cos(a) * r * 1.31, cy + math.sin(a) * r * 1.31)), INK.tolist(), max(1, int(0.6 * css)), cv2.LINE_AA, SHIFT)
        for i in range(8):
            a = i * math.pi / 4 - math.pi / 2
            length = r * (1.08 if i % 2 == 0 else 0.62)
            tip = (cx + math.cos(a) * length, cy + math.sin(a) * length)
            side = r * 0.15
            left = (cx + math.cos(a - math.pi / 2) * side, cy + math.sin(a - math.pi / 2) * side)
            right = (cx + math.cos(a + math.pi / 2) * side, cy + math.sin(a + math.pi / 2) * side)
            cv2.fillPoly(img, [fx([tip, left, (cx, cy)])], (RED if i == 0 else INK).tolist(), cv2.LINE_AA, SHIFT)
            cv2.fillPoly(img, [fx([tip, right, (cx, cy)])], PAPER.tolist(), cv2.LINE_AA, SHIFT)
            cv2.polylines(img, [fx([tip, right, (cx, cy), left])], True, INK.tolist(), max(1, int(0.7 * css)), cv2.LINE_AA, SHIFT)
    else:
        raise ValueError(stage)
    img = neatline(img.astype(np.float32).copy(), css, 4.6)
    save(img, name, out_w, out_h)


def main() -> None:
    ap = argparse.ArgumentParser()
    ap.add_argument("--seed", type=int, default=None)
    ap.add_argument("--only", default="")
    ap.add_argument("--social", default="", help="只渲染社交平台用的 3:2 章首图到这个目录")
    args = ap.parse_args()
    seed = args.seed if args.seed is not None else json.loads(DEFAULT_SEED_FILE.read_text())["seed"]
    global OUT
    if args.social:
        OUT = pathlib.Path(args.social)
    OUT.mkdir(parents=True, exist_ok=True)

    wide_view = (-0.16, -0.01, 1.16, 1.01)
    tall_view = (0.0, -0.03, 1.0, 1.03)
    strip = (-0.4, 0.17, 1.4, 0.83)
    strip_m = (-0.03, 0.15, 1.03, 0.85)
    jobs = {
        "hero-wide": lambda n: hero(seed, n, wide_view, 2400, 1200, 1180),
        "hero-tall": lambda n: hero(seed, n, tall_view, 1080, 1320, 390),
        "closing": lambda n: closing(seed, n, wide_view, 2400, 1200, 1100),
        "closing-tall": lambda n: closing(seed, n, tall_view, 1080, 1320, 390),
        "plate-1": lambda n: plate_strata(seed, n, 2160, 640, 1080),
        "plate-1-tall": lambda n: plate_strata(seed, n, 1080, 560, 400),
    }
    for i, stage in enumerate(("seams", "frontier", "network", "incognita"), start=2):
        jobs[f"plate-{i}"] = lambda n, s=stage: plate_stage(seed, n, s, strip, 2160, 600, 1080)
        jobs[f"plate-{i}-tall"] = lambda n, s=stage: plate_stage(seed, n, s, strip_m, 1080, 560, 420)

    if args.social:
        # 静态图里章首图单独成卡：用更高的画幅，旗子和控制点不会被裁掉
        card_view = (-0.107, -0.04, 1.107, 1.04)
        jobs = {"plate-1-social": lambda n: plate_strata(seed, n, 1080, 720, 480)}
        for i, stage in enumerate(("seams", "frontier", "network", "incognita"), start=2):
            jobs[f"plate-{i}-social"] = lambda n, s=stage: plate_stage(seed, n, s, card_view, 1080, 720, 460)

    for name, job in jobs.items():
        if args.only and not name.startswith(args.only):
            continue
        job(name)


if __name__ == "__main__":
    main()
