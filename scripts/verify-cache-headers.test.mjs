import { after, before, describe, test } from 'node:test';
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { existsSync, readdirSync, readFileSync } from 'node:fs';
import http from 'node:http';
import net from 'node:net';
import { join, resolve } from 'node:path';

const ROOT_DIR = resolve(import.meta.dirname, '..');
const PUBLIC_HEADERS_PATH = join(ROOT_DIR, 'public', '_headers');
const DIST_DIR = join(ROOT_DIR, 'dist');
const DIST_HEADERS_PATH = join(DIST_DIR, '_headers');

const IMMUTABLE_CACHE_CONTROL = 'public, max-age=31536000, immutable';
const IMAGE_BRAND_CACHE_CONTROL = 'public, max-age=3600, stale-while-revalidate=86400';
const AUDIO_CACHE_CONTROL = 'public, max-age=86400, stale-while-revalidate=604800';
const DEFAULT_HTML_CACHE_CONTROL = 'public, max-age=0, must-revalidate';
const EXPECTED_HSTS = 'max-age=31536000; includeSubDomains';

const EXPECTED_RULES = new Map([
  ['/_astro/*', IMMUTABLE_CACHE_CONTROL],
  ['/images/*', IMAGE_BRAND_CACHE_CONTROL],
  ['/brand/*', IMAGE_BRAND_CACHE_CONTROL],
  ['/og/*', IMAGE_BRAND_CACHE_CONTROL],
  ['/favicon.svg', IMAGE_BRAND_CACHE_CONTROL],
  ['/audio/*', AUDIO_CACHE_CONTROL],
]);

function parseHeadersFile(content) {
  const rules = new Map();
  let currentPath = null;
  for (const rawLine of content.split(/\r?\n/)) {
    const trimmed = rawLine.trim();
    if (!trimmed || trimmed.startsWith('#')) {
      continue;
    }
    if (!/^\s/.test(rawLine)) {
      currentPath = trimmed;
      if (!rules.has(currentPath)) {
        rules.set(currentPath, []);
      }
    } else if (currentPath) {
      const colonIdx = trimmed.indexOf(':');
      assert.notEqual(colonIdx, -1, `Malformed header line under ${currentPath}: ${trimmed}`);
      const name = trimmed.slice(0, colonIdx).trim();
      const value = trimmed.slice(colonIdx + 1).trim();
      rules.get(currentPath).push({ name, value });
    }
  }
  return rules;
}

function getFreePort() {
  return new Promise((resolvePort, reject) => {
    const server = net.createServer();
    server.unref();
    server.on('error', reject);
    server.listen(0, '127.0.0.1', () => {
      const address = server.address();
      const port = typeof address === 'object' && address ? address.port : 0;
      server.close(() => resolvePort(port));
    });
  });
}

function requestRaw(port, path, method = 'GET') {
  return new Promise((resolveRes, reject) => {
    const req = http.request(
      {
        hostname: '127.0.0.1',
        port,
        path,
        method,
      },
      (res) => {
        res.resume();
        res.on('end', () => {
          const cacheControlValues = [];
          for (let i = 0; i < res.rawHeaders.length; i += 2) {
            if (res.rawHeaders[i].toLowerCase() === 'cache-control') {
              cacheControlValues.push(res.rawHeaders[i + 1]);
            }
          }
          resolveRes({
            statusCode: res.statusCode,
            headers: res.headers,
            cacheControlValues,
          });
        });
      },
    );
    req.on('error', reject);
    req.end();
  });
}

async function waitForServer(port, child, timeoutMs = 30000) {
  const start = Date.now();
  while (Date.now() - start < timeoutMs) {
    if (child.exitCode !== null) {
      throw new Error(`wrangler dev exited early with code ${child.exitCode}`);
    }
    try {
      const res = await requestRaw(port, '/robots.txt', 'HEAD');
      if (res.statusCode === 200) {
        return;
      }
    } catch {
      // Server not ready yet.
    }
    await new Promise((r) => setTimeout(r, 250));
  }
  throw new Error(`Timed out waiting for wrangler dev on port ${port}`);
}

function listFilesRecursive(dir, baseDir = dir) {
  const results = [];
  for (const entry of readdirSync(dir, { withFileTypes: true })) {
    const fullPath = join(dir, entry.name);
    if (entry.isDirectory()) {
      results.push(...listFilesRecursive(fullPath, baseDir));
    } else if (entry.isFile()) {
      results.push('/' + fullPath.slice(baseDir.length + 1).replaceAll('\\', '/'));
    }
  }
  return results.sort();
}

describe('Cloudflare _headers file', () => {
  test('public/_headers and dist/_headers exist and are identical', () => {
    assert.ok(existsSync(PUBLIC_HEADERS_PATH), 'public/_headers must exist');
    assert.ok(existsSync(DIST_HEADERS_PATH), 'dist/_headers must exist (run `npm run build` first)');

    const publicContent = readFileSync(PUBLIC_HEADERS_PATH, 'utf8');
    const distContent = readFileSync(DIST_HEADERS_PATH, 'utf8');
    assert.equal(distContent, publicContent, 'dist/_headers must match public/_headers');
  });

  test('defines disjoint Cache-Control rules and keeps /* free of Cache-Control', () => {
    const content = readFileSync(DIST_HEADERS_PATH, 'utf8');
    const rules = parseHeadersFile(content);

    const wildcardHeaders = rules.get('/*') ?? [];
    assert.equal(
      wildcardHeaders.some((h) => h.name.toLowerCase() === 'cache-control'),
      false,
      '/* rule must not define Cache-Control',
    );

    const cacheControlPaths = [];
    for (const [pattern, headers] of rules.entries()) {
      const ccHeaders = headers.filter((h) => h.name.toLowerCase() === 'cache-control');
      if (ccHeaders.length === 0) continue;

      assert.equal(ccHeaders.length, 1, `${pattern} must define at most one Cache-Control header`);
      cacheControlPaths.push(pattern);

      assert.ok(EXPECTED_RULES.has(pattern), `Unexpected Cache-Control rule pattern: ${pattern}`);
      assert.equal(ccHeaders[0].value, EXPECTED_RULES.get(pattern));

      if (pattern !== '/_astro/*') {
        assert.equal(
          ccHeaders[0].value.includes('immutable'),
          false,
          `Unhashed path ${pattern} must not use immutable`,
        );
      }
    }

    assert.deepEqual(
      new Set(cacheControlPaths),
      new Set(EXPECTED_RULES.keys()),
      'All expected Cache-Control path patterns must be present',
    );
  });
});

describe('Local Wrangler static asset Cache-Control responses', () => {
  let wranglerProc;
  let port;
  let stderrLog = '';

  before(async () => {
    assert.ok(existsSync(DIST_DIR), 'dist/ must exist (run `npm run build` first)');
    port = await getFreePort();
    const wranglerBin = join(ROOT_DIR, 'node_modules', '.bin', 'wrangler');

    wranglerProc = spawn(
      wranglerBin,
      ['dev', '--ip', '127.0.0.1', '--port', String(port)],
      {
        cwd: ROOT_DIR,
        env: {
          ...process.env,
          CI: 'true',
          WRANGLER_SEND_METRICS: 'false',
        },
        stdio: ['ignore', 'pipe', 'pipe'],
      },
    );

    wranglerProc.stderr.on('data', (chunk) => {
      stderrLog += chunk.toString();
    });

    try {
      await waitForServer(port, wranglerProc);
    } catch (err) {
      throw new Error(`${err.message}\nwrangler stderr:\n${stderrLog}`);
    }
  });

  after(async () => {
    if (!wranglerProc || wranglerProc.exitCode !== null) return;
    wranglerProc.kill('SIGTERM');
    await new Promise((resolveExit) => {
      const timer = setTimeout(() => {
        if (wranglerProc.exitCode === null) {
          wranglerProc.kill('SIGKILL');
        }
        resolveExit();
      }, 5000);
      wranglerProc.once('exit', () => {
        clearTimeout(timer);
        resolveExit();
      });
    });
  });

  async function assertCacheControl(path, expected, method = 'GET') {
    const res = await requestRaw(port, path, method);
    assert.equal(res.statusCode, 200, `${method} ${path} should return HTTP 200`);
    assert.equal(
      res.cacheControlValues.length,
      1,
      `${method} ${path} should return exactly one Cache-Control header, got: ${JSON.stringify(res.cacheControlValues)}`,
    );
    assert.equal(
      res.cacheControlValues[0],
      expected,
      `${method} ${path} Cache-Control mismatch`,
    );
    assert.equal(
      res.headers['x-content-type-options'],
      'nosniff',
      `${method} ${path} should preserve /* security headers`,
    );
    assert.equal(
      res.headers['strict-transport-security'],
      EXPECTED_HSTS,
      `${method} ${path} should include /* Strict-Transport-Security header`,
    );
  }

  test('all built /_astro/* bundles return immutable 1-year Cache-Control', async () => {
    const astroDir = join(DIST_DIR, '_astro');
    const astroFiles = listFilesRecursive(astroDir, DIST_DIR);
    assert.ok(astroFiles.length > 0, 'dist/_astro must contain built bundles');

    for (const assetPath of astroFiles) {
      await assertCacheControl(assetPath, IMMUTABLE_CACHE_CONTROL, 'HEAD');
    }
  });

  test('unhashed /images/*, /brand/*, /og/*, and /favicon.svg return 1-hour SWR Cache-Control', async () => {
    const samplePaths = [
      '/images/fankang-avatar.webp',
      '/brand/regenesis-L1-primary-solid-ink.svg',
      '/og/home.png',
      '/favicon.svg',
    ];
    for (const assetPath of samplePaths) {
      await assertCacheControl(assetPath, IMAGE_BRAND_CACHE_CONTROL, 'HEAD');
    }
  });

  test('podcast /audio/* files return 1-day SWR Cache-Control', async () => {
    const audioFiles = listFilesRecursive(join(DIST_DIR, 'audio'), DIST_DIR);
    assert.ok(audioFiles.length > 0, 'dist/audio must contain podcast recordings');

    for (const audioPath of audioFiles) {
      await assertCacheControl(audioPath, AUDIO_CACHE_CONTROL, 'HEAD');
    }
  });

  test('HTML routes, feeds, sitemap, and robots.txt retain default must-revalidate Cache-Control', async () => {
    const defaultRoutes = [
      '/',
      '/essays/',
      '/rss.xml',
      '/sitemap-index.xml',
      '/robots.txt',
    ];
    for (const routePath of defaultRoutes) {
      await assertCacheControl(routePath, DEFAULT_HTML_CACHE_CONTROL, 'GET');
    }
  });
});
