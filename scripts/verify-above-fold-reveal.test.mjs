import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, mkdirSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { findRevealH1Violations, verifyDistDir } from './verify-above-fold-reveal.mjs';

test('findRevealH1Violations flags .reveal and .reveal-d* on ancestors of <h1>', () => {
  const html = `
    <!doctype html>
    <html>
      <body>
        <section class="hero">
          <div class="hero-main reveal">
            <h1 class="hero-headline">Hello</h1>
          </div>
        </section>
      </body>
    </html>
  `;
  const violations = findRevealH1Violations(html);
  assert.equal(violations.length, 1);
  assert.deepEqual(violations[0].offenders, ['div.hero-main.reveal']);
});

test('findRevealH1Violations flags .reveal directly on <h1> and delay classes on ancestors', () => {
  const html = `
    <div class="wrap reveal-d2">
      <h1 class="title reveal">Title</h1>
    </div>
  `;
  const violations = findRevealH1Violations(html);
  assert.equal(violations.length, 1);
  assert.deepEqual(violations[0].offenders, ['div.wrap.reveal-d2', 'h1.title.reveal']);
});

test('findRevealH1Violations allows sibling below-the-fold .reveal sections', () => {
  const html = `
    <!doctype html>
    <html>
      <body>
        <section class="hero-section">
          <div class="hero-main">
            <img src="/logo.png" alt="Logo">
            <h1 class="hero-headline">Headline</h1>
          </div>
        </section>
        <section class="selected-section reveal reveal-d3">
          <h2>Selected</h2>
        </section>
        <section class="podcast-section reveal reveal-d4">
          <h2>Podcast</h2>
        </section>
      </body>
    </html>
  `;
  assert.deepEqual(findRevealH1Violations(html), []);
});

test('findRevealH1Violations ignores comments, scripts, and void elements', () => {
  const html = `
    <!-- <div class="reveal"><h1>commented</h1></div> -->
    <script>const x = '<div class="reveal"><h1>in script</h1></div>';</script>
    <div class="reveal"><br><hr><input type="text"></div>
    <main><h1>Clean Heading</h1></main>
  `;
  assert.deepEqual(findRevealH1Violations(html), []);
});

test('verifyDistDir reports failures and succeeds on clean generated HTML directories', () => {
  const tmp = mkdtempSync(join(tmpdir(), 'verify-reveal-'));
  try {
    mkdirSync(join(tmp, 'about'), { recursive: true });
    writeFileSync(join(tmp, 'index.html'), '<main><h1>Home</h1></main><section class="reveal"><h2>Below</h2></section>');
    writeFileSync(join(tmp, 'about', 'index.html'), '<div class="about-intro"><h1>About</h1></div>');

    const clean = verifyDistDir(tmp);
    assert.equal(clean.checkedPages, 2);
    assert.deepEqual(clean.failures, []);

    writeFileSync(join(tmp, 'about', 'index.html'), '<div class="about-intro reveal"><h1>About</h1></div>');
    const dirty = verifyDistDir(tmp);
    assert.equal(dirty.checkedPages, 2);
    assert.equal(dirty.failures.length, 1);
    assert.equal(dirty.failures[0].file, 'about/index.html');
  } finally {
    rmSync(tmp, { recursive: true, force: true });
  }
});
