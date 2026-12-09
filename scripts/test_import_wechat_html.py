#!/usr/bin/env python3
"""Regression tests for directory containment in scripts/import_wechat_html.py."""

from __future__ import annotations

import os
import pathlib
import sys
import tempfile
import unittest
from PIL import Image

SCRIPTS_DIR = pathlib.Path(__file__).resolve().parent
if str(SCRIPTS_DIR) not in sys.path:
    sys.path.insert(0, str(SCRIPTS_DIR))

from import_wechat_html import WeChatContentParser  # noqa: E402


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
