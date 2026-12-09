/**
 * DAAP 图件共用无障碍工具：
 * - announce: 向 Figure.astro 共用的 [data-daap-status] 礼貌实时区播报状态变化，支持防抖与 AbortSignal 清理；
 * - setSvgLabel: 同步更新 SVG 图形的无障碍名称（优先更新 aria-labelledby 指向的 <title>，否则更新 aria-label）。
 */

export interface AnnounceOptions {
  /** 防抖毫秒数；未传或 <= 0 时立即写入。 */
  debounce?: number;
  /** 随图件卸载或换页中止待触发的定时器。 */
  signal?: AbortSignal;
}

const pendingTimers = new WeakMap<HTMLElement, ReturnType<typeof setTimeout>>();
const reannounceTimers = new WeakMap<HTMLElement, ReturnType<typeof setTimeout>>();
const boundSignals = new WeakMap<AbortSignal, Set<HTMLElement>>();

function clearNodeTimers(node: HTMLElement): void {
  const pending = pendingTimers.get(node);
  if (pending !== undefined) {
    clearTimeout(pending);
    pendingTimers.delete(node);
  }
  const reannounce = reannounceTimers.get(node);
  if (reannounce !== undefined) {
    clearTimeout(reannounce);
    reannounceTimers.delete(node);
  }
}

function bindAbort(node: HTMLElement, signal: AbortSignal): void {
  let nodes = boundSignals.get(signal);
  if (!nodes) {
    nodes = new Set();
    boundSignals.set(signal, nodes);
    signal.addEventListener(
      'abort',
      () => {
        nodes!.forEach(clearNodeTimers);
        nodes!.clear();
      },
      { once: true },
    );
  }
  nodes.add(node);
}

function findStatusNode(root: Element): HTMLElement | null {
  return (
    root.querySelector<HTMLElement>('[data-daap-status]') ??
    root.closest?.('figure')?.querySelector<HTMLElement>('[data-daap-status]') ??
    null
  );
}

/** 向当前图件的共用状态区播报一条文本。 */
export function announce(root: Element, message: string, options: AnnounceOptions = {}): void {
  const { debounce = 0, signal } = options;
  if (signal?.aborted) return;

  const node = findStatusNode(root);
  if (!node) return;

  clearNodeTimers(node);
  if (signal) bindAbort(node, signal);

  const commit = () => {
    pendingTimers.delete(node);
    if (signal?.aborted) return;
    if (node.textContent === message) {
      node.textContent = '';
      const id = setTimeout(() => {
        reannounceTimers.delete(node);
        if (!signal?.aborted) node.textContent = message;
      }, 20);
      reannounceTimers.set(node, id);
    } else {
      node.textContent = message;
    }
  };

  if (debounce > 0) {
    const id = setTimeout(commit, debounce);
    pendingTimers.set(node, id);
  } else {
    commit();
  }
}

/** 更新 SVG 的动态无障碍替代文本。 */
export function setSvgLabel(svg: Element | null, text: string): void {
  if (!svg) return;
  const labelledBy = svg.getAttribute('aria-labelledby');
  if (labelledBy) {
    const ids = labelledBy.trim().split(/\s+/).filter(Boolean);
    if (ids.length === 1) {
      const target = svg.ownerDocument?.getElementById(ids[0]) ?? svg.querySelector(`#${ids[0]}`);
      if (target) {
        target.textContent = text;
        return;
      }
    }
  }
  svg.setAttribute('aria-label', text);
}
