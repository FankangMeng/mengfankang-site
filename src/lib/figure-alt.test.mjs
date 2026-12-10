import { test } from 'node:test';
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { isPlaceholderAlt } from './figure-alt.mjs';
import { checkEssayFile } from '../../scripts/check-essay-alt.mjs';

const CHECK_SCRIPT = fileURLToPath(new URL('../../scripts/check-essay-alt.mjs', import.meta.url));

test('isPlaceholderAlt flags empty, whitespace, and non-string values', () => {
  assert.equal(isPlaceholderAlt(''), true);
  assert.equal(isPlaceholderAlt('   \t\n  '), true);
  assert.equal(isPlaceholderAlt(null), true);
  assert.equal(isPlaceholderAlt(undefined), true);
  assert.equal(isPlaceholderAlt(42), true);
});

test('isPlaceholderAlt flags numbered Chinese and English placeholders', () => {
  const placeholders = [
    '配图 1',
    '配图16',
    '配图',
    '  配图 3  ',
    '图 1',
    '图2',
    'fig 1',
    'fig_01',
    'Fig-2',
    'Figure 3',
    'FIGURE_12',
    'image',
    'Image 1',
    'image-02',
    'img_04',
    'IMG 5',
  ];
  for (const sample of placeholders) {
    assert.equal(isPlaceholderAlt(sample), true, `Expected placeholder: ${sample}`);
  }
});

test('isPlaceholderAlt flags raw image filenames and paths', () => {
  const filenames = [
    'fig_01.webp',
    'IMG_1234.JPG',
    'screenshot-2025.png',
    'diagram.svg',
    '/images/essays/demo/fig_01.webp',
    'assets/chart.avif',
  ];
  for (const sample of filenames) {
    assert.equal(isPlaceholderAlt(sample), true, `Expected filename placeholder: ${sample}`);
  }
});

test('isPlaceholderAlt accepts descriptive Chinese and English alt text', () => {
  const valid = [
    'Hachimoji DNA 与 RNA 碱基配对',
    'DBTL 周期时间尺度与成本对比示意图',
    'Evo 2 基因组基础模型',
    '图 1 展示了自养型大肠杆菌的代谢改造路径',
    'Figure 1: Architecture of the autonomous bio-foundry',
    'Life designed by Nature vs Life designed by Synthetic biologist',
    '2024 年诺贝尔化学奖画像—David Baker',
  ];
  for (const sample of valid) {
    assert.equal(isPlaceholderAlt(sample), false, `Expected valid alt: ${sample}`);
  }
});

test('check-essay-alt flags placeholder and empty alt text with file and line numbers', () => {
  const tmp = mkdtempSync(join(tmpdir(), 'check-essay-alt-'));
  try {
    const mdPath = join(tmp, 'sample.md');
    writeFileSync(
      mdPath,
      [
        '---',
        'title: Test Essay',
        '---',
        '',
        '![有效的中文配图描述](/images/essays/demo/fig_01.webp)',
        '',
        '![配图 1](/images/essays/demo/fig_02.webp)',
        '',
        '![](/images/essays/demo/fig_03.webp)',
        '',
        '```markdown',
        '![配图 99](/images/essays/demo/ignored.webp)',
        '```',
        '',
      ].join('\n')
    );

    const violations = checkEssayFile(mdPath);
    assert.equal(violations.length, 2);
    assert.equal(violations[0].line, 7);
    assert.equal(violations[0].alt, '配图 1');
    assert.equal(violations[1].line, 9);
    assert.equal(violations[1].alt, '');

    let failed = false;
    try {
      execFileSync(process.execPath, [CHECK_SCRIPT, tmp], { encoding: 'utf8', stdio: 'pipe' });
    } catch (err) {
      failed = true;
      assert.equal(err.status, 1);
      const stderr = String(err.stderr || '');
      assert.match(stderr, /sample\.md:7/);
      assert.match(stderr, /配图 1/);
      assert.match(stderr, /sample\.md:9/);
    }
    assert.equal(failed, true, 'CLI should exit non-zero on placeholder alt text');
  } finally {
    rmSync(tmp, { recursive: true, force: true });
  }
});
