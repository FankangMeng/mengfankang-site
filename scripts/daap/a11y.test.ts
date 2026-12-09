/**
 * DAAP 无障碍共用工具单元测试。
 * 运行：npm run test:daap
 */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { announce, setSvgLabel } from '../../src/lib/daap/a11y.ts';

function makeFakeFigure() {
  const statusNode = { textContent: '' } as unknown as HTMLElement;
  const figure = {
    querySelector(sel: string) {
      return sel === '[data-daap-status]' ? statusNode : null;
    },
  };
  const root = {
    querySelector() {
      return null;
    },
    closest(sel: string) {
      return sel === 'figure' ? figure : null;
    },
  } as unknown as Element;
  return { root, statusNode };
}

test('announce: 立即播报并在重复文本时先清空再重写', async () => {
  const { root, statusNode } = makeFakeFigure();
  announce(root, '状态一');
  assert.equal(statusNode.textContent, '状态一');

  announce(root, '状态一');
  assert.equal(statusNode.textContent, '');
  await new Promise((r) => setTimeout(r, 35));
  assert.equal(statusNode.textContent, '状态一');
});

test('announce: 防抖合并连续播报，并在 AbortSignal 中止后取消待触发定时器', async () => {
  const { root, statusNode } = makeFakeFigure();
  const ac = new AbortController();

  announce(root, '40%', { debounce: 30, signal: ac.signal });
  announce(root, '60%', { debounce: 30, signal: ac.signal });
  assert.equal(statusNode.textContent, '');

  await new Promise((r) => setTimeout(r, 50));
  assert.equal(statusNode.textContent, '60%');

  announce(root, '80%', { debounce: 40, signal: ac.signal });
  ac.abort();
  await new Promise((r) => setTimeout(r, 60));
  assert.equal(statusNode.textContent, '60%');
});

test('setSvgLabel: 优先更新 aria-labelledby 指向的 <title>，否则更新 aria-label', () => {
  const titleNode = { textContent: '旧标题' };
  const attrs = new Map<string, string>([['aria-labelledby', 'svg-title']]);
  const svgWithTitle = {
    getAttribute: (k: string) => attrs.get(k) ?? null,
    setAttribute: (k: string, v: string) => attrs.set(k, v),
    ownerDocument: {
      getElementById: (id: string) => (id === 'svg-title' ? titleNode : null),
    },
  } as unknown as Element;

  setSvgLabel(svgWithTitle, '新标题');
  assert.equal(titleNode.textContent, '新标题');
  assert.equal(attrs.has('aria-label'), false);

  const attrs2 = new Map<string, string>();
  const svgWithAriaLabel = {
    getAttribute: (k: string) => attrs2.get(k) ?? null,
    setAttribute: (k: string, v: string) => attrs2.set(k, v),
  } as unknown as Element;

  setSvgLabel(svgWithAriaLabel, '动态图注');
  assert.equal(attrs2.get('aria-label'), '动态图注');
});
