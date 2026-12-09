#!/usr/bin/env python3
"""Regression tests for scripts/import_wechat_html.py (HTML/YAML escaping and path containment)."""

from __future__ import annotations

import os
import pathlib
import shutil
import subprocess
import sys
import tempfile
import unittest

from PIL import Image

SCRIPTS_DIR = pathlib.Path(__file__).resolve().parent
REPO_ROOT = SCRIPTS_DIR.parent
if str(SCRIPTS_DIR) not in sys.path:
    sys.path.insert(0, str(SCRIPTS_DIR))

import import_wechat_html as importer  # noqa: E402
from import_wechat_html import WeChatContentParser  # noqa: E402


def _make_sample_png(path: pathlib.Path, size: tuple[int, int] = (320, 240)) -> None:
    img = Image.new("RGB", size, (42, 120, 180))
    img.save(path, "PNG")


class TestImportWeChatHtml(unittest.TestCase):
    def test_validate_source_url_allows_valid_http_and_https(self) -> None:
        valid_urls = [
            "https://mp.weixin.qq.com/s/8Enl44Pioodtlhy3VGCfgA",
            "https://mp.weixin.qq.com/s?__biz=MzA=&mid=123&idx=1&sn=abc",
            "http://example.com/article?foo=1&bar=2",
        ]
        for url in valid_urls:
            self.assertEqual(importer.validate_source_url(url), url)

    def test_validate_source_url_rejects_invalid_or_injected_urls(self) -> None:
        invalid_urls = [
            "",
            "javascript:alert(1)",
            "data:text/html,<script>alert(1)</script>",
            "http:///no-host",
            "https://mp.weixin.qq.com/s/test'\n---\n<div data-injected-marker=\"inert-frontmatter\">fm</div>",
            "https://mp.weixin.qq.com/s/test with space",
            "https://mp.weixin.qq.com/s/test\tfoo",
            "https://mp.weixin.qq.com/s/test\x00null",
            "https://mp.weixin.qq.com/s/test\r\ninjected",
        ]
        for url in invalid_urls:
            self.assertEqual(importer.validate_source_url(url), "", f"Should reject: {url!r}")

    def test_sanitize_alt_text_escapes_delimiters_and_strips_newlines(self) -> None:
        raw = 'fig](/x)\n<div data-injected-marker="inert-alt">alt-marker</div>'
        sanitized = importer.sanitize_alt_text(raw, "配图 1")
        self.assertNotIn("\n", sanitized)
        self.assertNotIn("<div", sanitized)
        self.assertNotRegex(sanitized, r"(?<!\\)[\[\]]")
        self.assertIn(r"\](/x)", sanitized)
        self.assertIn("&lt;div", sanitized)
        self.assertIn("&gt;", sanitized)

        # Backslash immediately before ] must not unescape ]
        tricky = r"foo\]"
        sanitized_tricky = importer.sanitize_alt_text(tricky, "配图 1")
        self.assertEqual(sanitized_tricky, r"foo\\\]")

        # Fallback for empty or generic "image"
        self.assertEqual(importer.sanitize_alt_text("   \n ", "配图 2"), "配图 2")
        self.assertEqual(importer.sanitize_alt_text("Image", "配图 3"), "配图 3")

    def test_parser_escapes_text_nodes_and_preserves_formatting(self) -> None:
        html_doc = """
        <div id="js_content">
          <p>&lt;div data-injected-marker="inert-text-node"&gt;text-marker&lt;/div&gt;</p>
          <p>中文标点：「你好」，<strong>加粗内容</strong>，价格 $100，公式 $E = mc^2$，以及 A &amp; B。</p>
        </div>
        """
        with tempfile.TemporaryDirectory() as tmp:
            tmp_path = pathlib.Path(tmp)
            wx = importer.WeChatContentParser(tmp_path, tmp_path / "out", "/images/essays/test")
            wx.feed(html_doc)
            md = wx.get_markdown(strip_footer=False)

        self.assertNotIn('<div data-injected-marker="inert-text-node">', md)
        self.assertIn('&lt;div data-injected-marker="inert-text-node"&gt;text-marker&lt;/div&gt;', md)
        self.assertIn("中文标点：「你好」", md)
        self.assertIn("**加粗内容**", md)
        self.assertIn(r"\$100", md)
        self.assertIn("$E = mc^2$", md)
        self.assertIn("A &amp; B", md)

    def test_parser_pre_block_keeps_code_and_escapes_triple_backticks(self) -> None:
        html_doc = """
        <div id="js_content">
          <pre>if (a &lt; b &amp;&amp; c &gt; d) {
```
&lt;div data-injected-marker="inert-pre"&gt;pre-marker&lt;/div&gt;
<span>``</span><span>`</span>
}</pre>
        </div>
        """
        with tempfile.TemporaryDirectory() as tmp:
            tmp_path = pathlib.Path(tmp)
            wx = importer.WeChatContentParser(tmp_path, tmp_path / "out", "/images/essays/test")
            wx.feed(html_doc)
            md = wx.get_markdown(strip_footer=False)

        # Literal code operators inside <pre> remain intact
        self.assertIn("if (a < b && c > d) {", md)
        # Only the opening and closing fences should be bare triple backticks
        bare_fence_lines = [line for line in md.splitlines() if line.strip() == "```"]
        self.assertEqual(len(bare_fence_lines), 2, f"Unexpected fence lines in:\n{md}")
        self.assertIn(r"\`\`\`", md)

    def test_cli_end_to_end_blocks_html_and_yaml_injection(self) -> None:
        slug = "_test-wechat-importer-xss-regression"
        out_md = REPO_ROOT / "src" / "content" / "essays" / f"{slug}.md"
        out_img_dir = REPO_ROOT / "public" / "images" / "essays" / slug

        crafted_html = """<!doctype html>
<html>
<head>
  <meta property="og:url" content="https://mp.weixin.qq.com/s/test'&#10;---&#10;&lt;div data-injected-marker=&quot;inert-frontmatter&quot;&gt;fm-marker&lt;/div&gt;">
</head>
<body>
  <h1 id="activity-name">测试文章 '引号' 与 "双引号"</h1>
  <em id="publish_time">2026-04-01</em>
  <div id="js_content">
    <p>&lt;div data-injected-marker="inert-text-node"&gt;text-marker&lt;/div&gt;</p>
    <img src="sample.png" alt="fig](/x)&lt;div data-injected-marker=&quot;inert-alt&quot;&gt;alt-marker&lt;/div&gt;">
    <pre>code line
```
&lt;div data-injected-marker="inert-pre"&gt;pre-marker&lt;/div&gt;</pre>
  </div>
</body>
</html>
"""
        try:
            with tempfile.TemporaryDirectory() as tmp:
                tmp_path = pathlib.Path(tmp)
                _make_sample_png(tmp_path / "sample.png")
                html_file = tmp_path / "crafted_wechat.html"
                html_file.write_text(crafted_html, encoding="utf-8")

                proc = subprocess.run(
                    [
                        sys.executable,
                        str(SCRIPTS_DIR / "import_wechat_html.py"),
                        str(html_file),
                        "--slug",
                        slug,
                        "--subtitle",
                        "副标题'含单引号",
                        "--tags",
                        "合成生物学,BioAI",
                    ],
                    cwd=str(REPO_ROOT),
                    capture_output=True,
                    text=True,
                    check=False,
                )
                self.assertEqual(proc.returncode, 0, msg=f"stderr: {proc.stderr}\nstdout: {proc.stdout}")

            content = out_md.read_text(encoding="utf-8")
            self.assertTrue(content.startswith("---\n"))
            # Split frontmatter and body
            parts = content.split("\n---\n", 1)
            self.assertEqual(len(parts), 2, "Frontmatter should have a single closing delimiter")
            frontmatter, body = parts

            # Crafted og:url with newline must be rejected and omitted from frontmatter
            self.assertNotIn("sourceUrl:", frontmatter)
            self.assertNotIn("inert-frontmatter", content)

            # Raw HTML markers must not appear in body outside fenced code
            self.assertNotIn('<div data-injected-marker="inert-text-node">', body)
            self.assertNotIn('<div data-injected-marker="inert-alt">', body)
            self.assertIn('&lt;div data-injected-marker="inert-text-node"&gt;', body)
            self.assertIn(r'![fig\](/x)&lt;div data-injected-marker="inert-alt"&gt;alt-marker&lt;/div&gt;](/images/essays/', body)

            # Title single/double quotes preserved via JSON-quoted YAML scalar
            self.assertIn('title: "测试文章 \'引号\' 与 \\"双引号\\""', frontmatter)
            self.assertIn('subtitle: "副标题\'含单引号"', frontmatter)
        finally:
            if out_md.exists():
                out_md.unlink()
            if out_img_dir.exists():
                shutil.rmtree(out_img_dir)

    def test_cli_preserves_valid_source_url_with_query_params(self) -> None:
        slug = "_test-wechat-importer-valid-url"
        out_md = REPO_ROOT / "src" / "content" / "essays" / f"{slug}.md"
        out_img_dir = REPO_ROOT / "public" / "images" / "essays" / slug

        valid_html = """<!doctype html>
<html>
<head>
  <meta property="og:url" content="https://mp.weixin.qq.com/s?__biz=MzA=&amp;mid=123&amp;idx=1&amp;sn=abc">
</head>
<body>
  <h1 id="activity-name">正常文章</h1>
  <em id="publish_time">2026-04-02</em>
  <div id="js_content">
    <p>正文内容。</p>
  </div>
</body>
</html>
"""
        try:
            with tempfile.TemporaryDirectory() as tmp:
                html_file = pathlib.Path(tmp) / "valid_wechat.html"
                html_file.write_text(valid_html, encoding="utf-8")

                proc = subprocess.run(
                    [
                        sys.executable,
                        str(SCRIPTS_DIR / "import_wechat_html.py"),
                        str(html_file),
                        "--slug",
                        slug,
                    ],
                    cwd=str(REPO_ROOT),
                    capture_output=True,
                    text=True,
                    check=False,
                )
                self.assertEqual(proc.returncode, 0, msg=f"stderr: {proc.stderr}\nstdout: {proc.stdout}")

            content = out_md.read_text(encoding="utf-8")
            self.assertIn(
                'sourceUrl: "https://mp.weixin.qq.com/s?__biz=MzA=&mid=123&idx=1&sn=abc"',
                content,
            )
        finally:
            if out_md.exists():
                out_md.unlink()
            if out_img_dir.exists():
                shutil.rmtree(out_img_dir)


def _create_png(path: pathlib.Path, size: tuple[int, int] = (200, 200)) -> pathlib.Path:
    path.parent.mkdir(parents=True, exist_ok=True)
    Image.new("RGB", size, color=(30, 120, 200)).save(path, "PNG")
    return path


class WeChatContentParserPathContainmentTest(unittest.TestCase):
    def setUp(self) -> None:
        self._tmp = tempfile.TemporaryDirectory()
        self.root = pathlib.Path(self._tmp.name)
        self.html_dir = self.root / "input"
        self.files_dir = self.html_dir / "article_files"
        self.outside_dir = self.root / "outside"
        self.prefix_sibling_dir = self.root / "input_evil"
        self.out_dir = self.root / "out"

        self.html_dir.mkdir(parents=True)
        self.files_dir.mkdir(parents=True)
        self.outside_dir.mkdir(parents=True)
        self.prefix_sibling_dir.mkdir(parents=True)

        self.valid_img = _create_png(self.files_dir / "valid.png")
        self.outside_img = _create_png(self.outside_dir / "canary.png")
        self.prefix_sibling_img = _create_png(self.prefix_sibling_dir / "canary.png")

    def tearDown(self) -> None:
        self._tmp.cleanup()

    def _run_parser(
        self,
        img_srcs: list[str],
        *,
        html_dir: pathlib.Path | None = None,
    ) -> WeChatContentParser:
        imgs_html = "".join(f'<img src="{src}" />' for src in img_srcs)
        html = f'<div id="js_content"><p>Body</p>{imgs_html}</div>'
        parser = WeChatContentParser(
            html_dir if html_dir is not None else self.html_dir,
            self.out_dir,
            "/images/essays/test-slug",
        )
        parser.feed(html)
        return parser

    def test_valid_sibling_files_image_is_imported(self) -> None:
        parser = self._run_parser(["./article_files/valid.png", "article_files/valid.png?v=1"])
        self.assertEqual(
            parser.saved_images,
            ["/images/essays/test-slug/fig_01.webp", "/images/essays/test-slug/fig_02.webp"],
        )
        self.assertEqual(len(list(self.out_dir.glob("*.webp"))), 2)

    def test_relative_traversal_is_rejected(self) -> None:
        parser = self._run_parser([
            "../outside/canary.png",
            "./../outside/canary.png",
            "article_files/../../outside/canary.png",
            "../input_evil/canary.png",
        ])
        self.assertEqual(parser.saved_images, [])
        self.assertFalse(self.out_dir.exists())

    def test_absolute_paths_are_rejected(self) -> None:
        abs_outside = str(self.outside_img.resolve())
        abs_inside = str(self.valid_img.resolve())
        parser = self._run_parser([
            abs_outside,
            f".//{abs_outside.lstrip('/')}",
            abs_inside,
        ])
        self.assertEqual(parser.saved_images, [])
        self.assertFalse(self.out_dir.exists())

    def test_url_encoded_traversal_is_rejected(self) -> None:
        parser = self._run_parser([
            "%2e%2e%2foutside%2fcanary.png",
            "%2E%2E%2Foutside%2Fcanary.png",
            "article_files%2f%2e%2e%2f%2e%2e%2foutside%2fcanary.png",
            "%2e%2e%5coutside%5ccanary.png",
        ])
        self.assertEqual(parser.saved_images, [])
        self.assertFalse(self.out_dir.exists())

    def test_windows_backslashes_and_drive_prefixes_are_rejected(self) -> None:
        # Also create a literal backslash filename on POSIX to prove it is still rejected.
        _create_png(self.html_dir / r"article_files\valid.png")
        parser = self._run_parser([
            r"..\outside\canary.png",
            r"article_files\valid.png",
            r"C:\outside\canary.png",
            "C:/outside/canary.png",
            "C:article_files/valid.png",
            r"\\server\share\canary.png",
        ])
        self.assertEqual(parser.saved_images, [])
        self.assertFalse(self.out_dir.exists())

    def test_escaping_symlink_is_rejected_while_internal_symlink_is_allowed(self) -> None:
        escaping_link = self.files_dir / "escape.png"
        escaping_link.symlink_to(self.outside_img)

        internal_link = self.files_dir / "internal.png"
        internal_link.symlink_to(self.valid_img)

        parser = self._run_parser([
            "article_files/escape.png",
            "article_files/internal.png",
        ])
        self.assertEqual(parser.saved_images, ["/images/essays/test-slug/fig_01.webp"])
        self.assertEqual(len(list(self.out_dir.glob("*.webp"))), 1)

    def test_relative_html_dir_is_resolved_in_init(self) -> None:
        rel_html_dir = pathlib.Path(os.path.relpath(self.html_dir, pathlib.Path.cwd()))
        parser = self._run_parser(
            ["../outside/canary.png", "article_files/valid.png"],
            html_dir=rel_html_dir,
        )
        self.assertEqual(parser.html_dir, self.html_dir.resolve())
        self.assertEqual(parser.saved_images, ["/images/essays/test-slug/fig_01.webp"])


if __name__ == "__main__":
    unittest.main()
