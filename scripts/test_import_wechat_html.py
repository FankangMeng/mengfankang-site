#!/usr/bin/env python3
"""Regression tests for scripts/import_wechat_html.py HTML & YAML escaping."""

from __future__ import annotations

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


if __name__ == "__main__":
    unittest.main()
