import { test } from 'node:test';
import assert from 'node:assert/strict';
import { serializeJsonLd } from './json-ld.ts';

test('serializeJsonLd escapes HTML-sensitive characters and line separators while preserving JSON semantics', () => {
  const payload = {
    '@context': 'https://schema.org',
    '@type': 'Article',
    headline: 'Test </script><script>alert(1)</script> & <!-- comment -->',
    description: 'inert</script><meta name=x-jsonld-canary content=breakout>',
    notes: 'line1\u2028line2\u2029line3',
  };

  const serialized = serializeJsonLd(payload);

  assert.equal(serialized.includes('<'), false);
  assert.equal(serialized.includes('>'), false);
  assert.equal(serialized.includes('&'), false);
  assert.equal(serialized.includes('</script>'), false);
  assert.equal(serialized.includes('<!--'), false);
  assert.equal(serialized.includes('-->'), false);
  assert.equal(serialized.includes('\u2028'), false);
  assert.equal(serialized.includes('\u2029'), false);

  assert.equal(serialized.includes('\\u003c/script\\u003e'), true);
  assert.equal(serialized.includes('\\u003c!--'), true);
  assert.equal(serialized.includes('--\\u003e'), true);
  assert.equal(serialized.includes('\\u0026'), true);
  assert.equal(serialized.includes('\\u2028'), true);
  assert.equal(serialized.includes('\\u2029'), true);

  assert.deepEqual(JSON.parse(serialized), payload);
});

test('serializeJsonLd preserves non-ASCII CJK characters untouched', () => {
  const payload = {
    '@context': 'https://schema.org',
    '@type': 'Person',
    name: '孟凡康',
    alternateName: 'Fankang Meng',
    publisher: '再创丨Regenesis',
    description: '合成生物学、人工智能与深空生命工程 — A & B < C > D',
  };

  const serialized = serializeJsonLd(payload);

  assert.equal(serialized.includes('孟凡康'), true);
  assert.equal(serialized.includes('再创丨Regenesis'), true);
  assert.equal(serialized.includes('合成生物学、人工智能与深空生命工程'), true);
  assert.equal(serialized.includes('<'), false);
  assert.equal(serialized.includes('>'), false);
  assert.equal(serialized.includes('&'), false);

  assert.deepEqual(JSON.parse(serialized), payload);
});

test('serializeJsonLd handles undefined safely', () => {
  assert.equal(serializeJsonLd(undefined), '');
});
