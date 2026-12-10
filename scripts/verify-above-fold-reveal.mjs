import { readdirSync, readFileSync, statSync } from 'node:fs';
import { join, relative, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const VOID_ELEMENTS = new Set([
  'area',
  'base',
  'br',
  'col',
  'embed',
  'hr',
  'img',
  'input',
  'link',
  'meta',
  'param',
  'source',
  'track',
  'wbr',
]);

const RAW_TEXT_ELEMENTS = new Set(['script', 'style']);
const REVEAL_CLASS_RE = /^reveal(?:-d\d+)?$/;

function extractClassList(attrText) {
  const match = attrText.match(/(?:^|\s)class\s*=\s*(?:"([^"]*)"|'([^']*)'|([^\s"'=<>`]+))/i);
  if (!match) return [];
  const raw = match[1] ?? match[2] ?? match[3] ?? '';
  return raw.trim().split(/\s+/).filter(Boolean);
}

/**
 * Scan an HTML string and return any `<h1>` elements that have a `.reveal` or
 * `.reveal-d*` class on themselves or on any ancestor element.
 */
export function findRevealH1Violations(html) {
  const violations = [];
  const stack = [];
  let i = 0;
  const len = html.length;

  while (i < len) {
    const lt = html.indexOf('<', i);
    if (lt === -1) break;

    if (html.startsWith('<!--', lt)) {
      const end = html.indexOf('-->', lt + 4);
      i = end === -1 ? len : end + 3;
      continue;
    }

    if (html.startsWith('<!', lt) || html.startsWith('<?', lt)) {
      const end = html.indexOf('>', lt + 2);
      i = end === -1 ? len : end + 1;
      continue;
    }

    // Find tag end while respecting quoted attribute values
    let j = lt + 1;
    let quote = null;
    while (j < len) {
      const ch = html[j];
      if (quote) {
        if (ch === quote) quote = null;
      } else if (ch === '"' || ch === "'") {
        quote = ch;
      } else if (ch === '>') {
        break;
      }
      j++;
    }
    if (j >= len) break;

    const rawTag = html.slice(lt + 1, j).trim();
    i = j + 1;

    if (!rawTag) continue;

    if (rawTag.startsWith('/')) {
      const closeName = rawTag.slice(1).trim().toLowerCase().split(/\s+/)[0];
      for (let k = stack.length - 1; k >= 0; k--) {
        if (stack[k].tag === closeName) {
          stack.length = k;
          break;
        }
      }
      continue;
    }

    const selfClosing = rawTag.endsWith('/');
    const tagBody = selfClosing ? rawTag.slice(0, -1).trim() : rawTag;
    const spaceIdx = tagBody.search(/\s/);
    const tagName = (spaceIdx === -1 ? tagBody : tagBody.slice(0, spaceIdx)).toLowerCase();
    const attrText = spaceIdx === -1 ? '' : tagBody.slice(spaceIdx);

    if (RAW_TEXT_ELEMENTS.has(tagName) && !selfClosing) {
      const closeRe = new RegExp(`</${tagName}\\s*>`, 'i');
      const rest = html.slice(i);
      const m = closeRe.exec(rest);
      i = m ? i + m.index + m[0].length : len;
      continue;
    }

    const classes = extractClassList(attrText);
    const revealClasses = classes.filter((c) => REVEAL_CLASS_RE.test(c));

    if (tagName === 'h1') {
      const offenders = [];
      for (const anc of stack) {
        if (anc.revealClasses.length > 0) {
          offenders.push(`${anc.tag}.${anc.classes.join('.')}`);
        }
      }
      if (revealClasses.length > 0) {
        offenders.push(`h1.${classes.join('.')}`);
      }
      if (offenders.length > 0) {
        violations.push({ offenders });
      }
    }

    if (!selfClosing && !VOID_ELEMENTS.has(tagName)) {
      stack.push({ tag: tagName, classes, revealClasses });
    }
  }

  return violations;
}

function collectHtmlFiles(dir) {
  const results = [];
  for (const entry of readdirSync(dir)) {
    const full = join(dir, entry);
    const st = statSync(full);
    if (st.isDirectory()) {
      results.push(...collectHtmlFiles(full));
    } else if (entry.endsWith('.html')) {
      results.push(full);
    }
  }
  return results.sort();
}

export function verifyDistDir(distDir) {
  const absDist = resolve(distDir);
  const htmlFiles = collectHtmlFiles(absDist);
  if (htmlFiles.length === 0) {
    throw new Error(`No generated HTML files found in ${absDist}`);
  }

  const failures = [];
  for (const file of htmlFiles) {
    const html = readFileSync(file, 'utf8');
    const violations = findRevealH1Violations(html);
    if (violations.length > 0) {
      failures.push({
        file: relative(absDist, file),
        violations,
      });
    }
  }

  return {
    checkedPages: htmlFiles.length,
    failures,
  };
}

const isMain = process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url);
if (isMain) {
  const targetDir = process.argv[2] ?? resolve(process.cwd(), 'dist');
  const { checkedPages, failures } = verifyDistDir(targetDir);
  if (failures.length > 0) {
    console.error(
      `[verify-above-fold-reveal] Found ${failures.length} page(s) with .reveal on <h1> or an ancestor of <h1>:`
    );
    for (const f of failures) {
      const desc = f.violations.map((v) => v.offenders.join(' > ')).join('; ');
      console.error(`  - ${f.file}: ${desc}`);
    }
    process.exit(1);
  }
  console.log(
    `[verify-above-fold-reveal] OK: 0 of ${checkedPages} generated HTML pages wrap <h1> in .reveal.`
  );
}
