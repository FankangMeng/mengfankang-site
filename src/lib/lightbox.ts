/**
 * Shared controller for the native <dialog id="site-lightbox"> modal.
 * Handles modal opening via showModal(), aria-modal, initial focus transfer,
 * Tab/Shift+Tab focus containment, backdrop click dismissal, focus restoration
 * on close, and cleanup on Astro ClientRouter transitions.
 */

import { isPlaceholderAlt } from './figure-alt.mjs';

export interface FigureLightboxOptions {
  src: string;
  alt?: string;
  caption?: string;
  trigger?: HTMLElement | null;
}

export interface QrLightboxOptions {
  trigger?: HTMLElement | null;
}

const FOCUSABLE_SELECTOR = [
  'a[href]',
  'area[href]',
  'button:not([disabled])',
  'input:not([disabled]):not([type="hidden"])',
  'select:not([disabled])',
  'textarea:not([disabled])',
  '[tabindex]:not([tabindex="-1"])',
].join(', ');

let lastTrigger: HTMLElement | null = null;
let swapListenerBound = false;

function getDialogElements() {
  const dialog = document.getElementById('site-lightbox') as HTMLDialogElement | null;
  if (!dialog) return null;

  const kicker = dialog.querySelector<HTMLElement>('[data-lightbox-kicker]');
  const title = dialog.querySelector<HTMLElement>('[data-lightbox-title]');
  const body = dialog.querySelector<HTMLElement>('[data-lightbox-body]');
  const closeBtn = dialog.querySelector<HTMLButtonElement>('[data-lightbox-close]');

  if (!kicker || !title || !body || !closeBtn) return null;

  return { dialog, kicker, title, body, closeBtn };
}

function bindDialog(dialog: HTMLDialogElement, closeBtn: HTMLButtonElement, body: HTMLElement) {
  if (dialog.dataset.lightboxBound === '1') return;
  dialog.dataset.lightboxBound = '1';

  closeBtn.addEventListener('click', () => {
    closeLightbox();
  });

  // Backdrop click: clicks outside .site-lightbox-frame target the <dialog> itself
  dialog.addEventListener('click', (event) => {
    if (event.target === dialog) {
      closeLightbox();
    }
  });

  // Keep Tab / Shift+Tab focus cleanly contained inside the open dialog
  dialog.addEventListener('keydown', (event) => {
    if (event.key !== 'Tab' || !dialog.open) return;

    const focusables = Array.from(
      dialog.querySelectorAll<HTMLElement>(FOCUSABLE_SELECTOR)
    ).filter((el) => el.offsetParent !== null || el === closeBtn);

    if (focusables.length === 0) {
      event.preventDefault();
      closeBtn.focus();
      return;
    }

    const first = focusables[0];
    const last = focusables[focusables.length - 1];
    const active = document.activeElement as HTMLElement | null;

    if (event.shiftKey) {
      if (!active || active === first || !dialog.contains(active)) {
        event.preventDefault();
        last.focus();
      }
    } else if (!active || active === last || !dialog.contains(active)) {
      event.preventDefault();
      first.focus();
    }
  });

  dialog.addEventListener('close', () => {
    body.replaceChildren();
    delete dialog.dataset.mode;

    const triggerToRestore = lastTrigger;
    lastTrigger = null;
    if (triggerToRestore && triggerToRestore.isConnected) {
      triggerToRestore.focus();
    }
  });
}

function ensureSwapCleanup() {
  if (swapListenerBound) return;
  swapListenerBound = true;

  document.addEventListener('astro:before-swap', () => {
    const dialog = document.getElementById('site-lightbox') as HTMLDialogElement | null;
    lastTrigger = null;
    if (dialog && dialog.open) {
      dialog.close();
    }
  });
}

export function initLightbox(): void {
  ensureSwapCleanup();
  const els = getDialogElements();
  if (!els) return;
  bindDialog(els.dialog, els.closeBtn, els.body);
}

function showDialog(
  dialog: HTMLDialogElement,
  closeBtn: HTMLButtonElement,
  trigger?: HTMLElement | null
) {
  lastTrigger =
    trigger ?? (document.activeElement instanceof HTMLElement ? document.activeElement : null);

  dialog.setAttribute('aria-modal', 'true');

  if (typeof dialog.showModal === 'function') {
    if (!dialog.open) {
      dialog.showModal();
    }
  } else {
    dialog.setAttribute('open', '');
  }

  closeBtn.focus();
}

export function openFigureLightbox(options: FigureLightboxOptions): void {
  const els = getDialogElements();
  if (!els) return;

  const { dialog, kicker, title, body, closeBtn } = els;
  bindDialog(dialog, closeBtn, body);
  ensureSwapCleanup();

  const altText = (options.alt ?? '').trim();
  const captionText = (options.caption ?? '').trim();
  const validAlt = !isPlaceholderAlt(altText) ? altText : '';
  const validCaption = !isPlaceholderAlt(captionText) ? captionText : '';
  const headingText = validAlt || validCaption || '放大查看插图';

  dialog.dataset.mode = 'figure';
  kicker.textContent = 'FIGURE ZOOM';
  kicker.classList.remove('site-lightbox-kicker--signal');
  title.textContent = headingText;

  const figure = document.createElement('figure');
  figure.className = 'site-lightbox-figure';

  const img = document.createElement('img');
  img.src = options.src;
  img.alt = validAlt || validCaption;
  img.className = 'site-lightbox-img';
  figure.appendChild(img);

  if (captionText && captionText !== headingText) {
    const figcaption = document.createElement('figcaption');
    figcaption.className = 'site-lightbox-caption';
    figcaption.textContent = captionText;
    figure.appendChild(figcaption);
  }

  body.replaceChildren(figure);
  showDialog(dialog, closeBtn, options.trigger);
}

export function openQrLightbox(options: QrLightboxOptions = {}): void {
  const els = getDialogElements();
  if (!els) return;

  const { dialog, kicker, title, body, closeBtn } = els;
  bindDialog(dialog, closeBtn, body);
  ensureSwapCleanup();

  dialog.dataset.mode = 'qr';
  kicker.textContent = '● WECHAT // QR';
  kicker.classList.add('site-lightbox-kicker--signal');
  title.textContent = '微信二维码';

  const wrap = document.createElement('div');
  wrap.className = 'site-lightbox-qr';

  const imgWrap = document.createElement('div');
  imgWrap.className = 'qr-lightbox-img-wrap';

  const img = document.createElement('img');
  img.src = '/images/wechat-qr.webp';
  img.alt = '孟凡康微信二维码';
  img.width = 240;
  img.height = 240;
  imgWrap.appendChild(img);

  const idLabel = document.createElement('div');
  idLabel.className = 'mono-label qr-lightbox-id';
  idLabel.textContent = 'mengfankang2014';

  const foot = document.createElement('div');
  foot.className = 'qr-lightbox-foot';
  foot.textContent = '微信扫一扫，添加孟凡康';

  wrap.append(imgWrap, idLabel, foot);
  body.replaceChildren(wrap);
  showDialog(dialog, closeBtn, options.trigger);
}

export function closeLightbox(): void {
  const dialog = document.getElementById('site-lightbox') as HTMLDialogElement | null;
  if (!dialog || !dialog.open) return;

  if (typeof dialog.close === 'function') {
    dialog.close();
  } else {
    dialog.removeAttribute('open');
    dialog.dispatchEvent(new Event('close'));
  }
}
