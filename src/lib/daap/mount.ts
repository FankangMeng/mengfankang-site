/**
 * 图件脚本的挂载与清理。
 * - 页面首次加载与 ClientRouter 换页后都会挂载，且同一个节点只挂一次；
 * - 换页前取消该页所有监听、观察器与动画帧，避免重复绑定。
 */
export function mountAll(selector: string, init: (el: HTMLElement, signal: AbortSignal) => void | (() => void)): void {
  const bound = new WeakSet<Element>();
  let controllers: AbortController[] = [];

  const run = () => {
    document.querySelectorAll<HTMLElement>(selector).forEach((el) => {
      if (bound.has(el)) return;
      bound.add(el);
      el.classList.add('is-live');
      const ac = new AbortController();
      controllers.push(ac);
      const cleanup = init(el, ac.signal);
      if (typeof cleanup === 'function') ac.signal.addEventListener('abort', cleanup);
    });
  };

  run();
  document.addEventListener('astro:page-load', run);
  document.addEventListener('astro:before-swap', () => {
    controllers.forEach((c) => c.abort());
    controllers = [];
  });
}

export const reducedMotion = () => window.matchMedia('(prefers-reduced-motion: reduce)').matches;

/** 元素进入视口附近时触发一次。 */
export function onceVisible(el: Element, cb: () => void, signal: AbortSignal, margin = '200px'): void {
  if (!('IntersectionObserver' in window)) return cb();
  const io = new IntersectionObserver(
    (entries) => {
      if (entries.some((e) => e.isIntersecting)) {
        io.disconnect();
        cb();
      }
    },
    { rootMargin: margin },
  );
  io.observe(el);
  signal.addEventListener('abort', () => io.disconnect());
}
