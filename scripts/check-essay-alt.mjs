#!/usr/bin/env node
import { readdirSync, readFileSync, statSync } from 'node:fs';
import { extname, join, relative, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { isPlaceholderAlt } from '../src/lib/figure-alt.mjs';

const DEFAULT_ESSAYS_DIR = fileURLToPath(new URL('../src/content/essays', import.meta.url));
const MARKDOWN_IMAGE_RE = /!\[([^\]]*)\]\(([^)]+)\)/g;
const HTML_IMG_TAG_RE = /<img\b([^>]*)>/gi;
const HTML_ALT_ATTR_RE = /\balt\s*=\s*(?:"([^"]*)"|'([^']*)'|([^\s"'=<>`]+))/i;

function collectEssayFiles(targetPath) {
  const stats = statSync(targetPath);
  if (stats.isFile()) {
    return /\.(md|mdx)$/i.test(extname(targetPath)) ? [targetPath] : [];
  }
  const files = [];
  for (const entry of readdirSync(targetPath).sort()) {
    const full = join(targetPath, entry);
    const entryStats = statSync(full);
    if (entryStats.isDirectory()) {
      files.push(...collectEssayFiles(full));
    } else if (/\.(md|mdx)$/i.test(extname(entry))) {
      files.push(full);
    }
  }
  return files;
}

/**
 * Scan a markdown/MDX file for images with empty or placeholder alt text.
 *
 * @param {string} filePath
 * @returns {Array<{ file: string, line: number, alt: string, reason: string }>}
 */
export function checkEssayFile(filePath) {
  const content = readFileSync(filePath, 'utf8');
  const lines = content.split(/\r?\n/);
  const violations = [];
  let inFence = false;
  let fenceChar = '';
  let fenceLength = 0;

  for (let i = 0; i < lines.length; i += 1) {
    const line = lines[i];
    const fenceMatch = line.match(/^\s*(`{3,}|~{3,})/);
    if (fenceMatch) {
      const marker = fenceMatch[1];
      if (!inFence) {
        inFence = true;
        fenceChar = marker[0];
        fenceLength = marker.length;
      } else if (marker[0] === fenceChar && marker.length >= fenceLength) {
        inFence = false;
        fenceChar = '';
        fenceLength = 0;
      }
      continue;
    }
    if (inFence) continue;

    MARKDOWN_IMAGE_RE.lastIndex = 0;
    let match;
    while ((match = MARKDOWN_IMAGE_RE.exec(line)) !== null) {
      const alt = match[1];
      if (isPlaceholderAlt(alt)) {
        violations.push({
          file: filePath,
          line: i + 1,
          alt,
          reason: alt.trim() ? 'placeholder or filename alt text' : 'empty alt text',
        });
      }
    }

    HTML_IMG_TAG_RE.lastIndex = 0;
    while ((match = HTML_IMG_TAG_RE.exec(line)) !== null) {
      const attrs = match[1];
      const altMatch = attrs.match(HTML_ALT_ATTR_RE);
      const alt = altMatch ? (altMatch[1] ?? altMatch[2] ?? altMatch[3] ?? '') : '';
      if (isPlaceholderAlt(alt)) {
        violations.push({
          file: filePath,
          line: i + 1,
          alt,
          reason: altMatch ? (alt.trim() ? 'placeholder or filename alt text' : 'empty alt text') : 'missing alt attribute',
        });
      }
    }
  }

  return violations;
}

export function checkEssaysDir(targetPath = DEFAULT_ESSAYS_DIR) {
  const files = collectEssayFiles(targetPath);
  const violations = [];
  for (const file of files) {
    violations.push(...checkEssayFile(file));
  }
  return { filesChecked: files.length, violations };
}

function main() {
  const targetArg = process.argv[2];
  const targetPath = targetArg ? resolve(process.cwd(), targetArg) : DEFAULT_ESSAYS_DIR;
  const { filesChecked, violations } = checkEssaysDir(targetPath);

  if (violations.length > 0) {
    console.error(
      `[check:alt] Found ${violations.length} image(s) with missing or placeholder alt text:`
    );
    for (const v of violations) {
      const rel = relative(process.cwd(), v.file) || v.file;
      console.error(`  ${rel}:${v.line} — ${v.reason}: ${JSON.stringify(v.alt)}`);
    }
    process.exit(1);
  }

  console.log(`[check:alt] OK (${filesChecked} essay files checked, 0 placeholder alt issues).`);
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  main();
}
