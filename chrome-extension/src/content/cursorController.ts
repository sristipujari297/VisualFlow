/**
 * VisualFlow - Remote Webpage Cursor & Point-to-Click Controller
 */

import { ClickableElementInfo } from './clickController';

const CURSOR_ID = 'visualflow-remote-cursor';
const HIGHLIGHT_ATTR = 'data-visualflow-hover';
const STYLE_ID = 'visualflow-remote-cursor-style';

const VISUALFLOW_EXCLUSIONS = [
  '#visualflow-floating-panel',
  '#visualflow-remote-cursor',
  '[data-visualflow-root]',
  '[data-visualflow-panel]',
].join(',');

const CLICKABLE_SELECTOR = [
  'button',
  'a[href]',
  'input[type="button"]',
  'input[type="submit"]',
  '[role="button"]',
  '[onclick]',
  '[tabindex]:not([tabindex="-1"])',
].join(',');

let lastHoveredElement: HTMLElement | null = null;
let hideTimer: number | null = null;

function ensureStyles(): void {
  if (document.getElementById(STYLE_ID)) return;
  const style = document.createElement('style');
  style.id = STYLE_ID;
  style.textContent = `
    #${CURSOR_ID} {
      position: fixed;
      left: 0;
      top: 0;
      width: 26px;
      height: 26px;
      border-radius: 9999px;
      border: 2.5px solid #7A1E3A;
      background: rgba(244, 214, 221, 0.52);
      box-shadow: 0 4px 14px rgba(122, 30, 58, 0.35);
      pointer-events: none;
      z-index: 2147483647;
      display: flex;
      align-items: center;
      justify-content: center;
      transition: transform 65ms ease-out, opacity 120ms ease;
      opacity: 0;
    }
    #${CURSOR_ID}::after {
      content: '';
      width: 8px;
      height: 8px;
      border-radius: 9999px;
      background: #7A1E3A;
    }
    [${HIGHLIGHT_ATTR}="true"] {
      outline: 2.5px solid #A94463 !important;
      outline-offset: 2px !important;
    }
  `;
  (document.head || document.documentElement).appendChild(style);
}

function getOrCreateCursor(): HTMLDivElement {
  ensureStyles();
  let el = document.getElementById(CURSOR_ID) as HTMLDivElement | null;
  if (!el) {
    el = document.createElement('div');
    el.id = CURSOR_ID;
    el.setAttribute('data-visualflow-panel', 'true');
    (document.body || document.documentElement).appendChild(el);
  }
  return el;
}

function clearHighlight(): void {
  if (lastHoveredElement) {
    lastHoveredElement.removeAttribute(HIGHLIGHT_ATTR);
    lastHoveredElement = null;
  }
}

function resolveClickableTargetAt(clientX: number, clientY: number): HTMLElement | null {
  const hit = document.elementFromPoint(clientX, clientY);
  if (!hit) return null;
  if (hit.matches(VISUALFLOW_EXCLUSIONS) || hit.closest(VISUALFLOW_EXCLUSIONS)) {
    return null;
  }

  const clickable = hit.closest<HTMLElement>(CLICKABLE_SELECTOR);
  if (clickable && !clickable.matches(VISUALFLOW_EXCLUSIONS)) {
    return clickable;
  }

  return hit instanceof HTMLElement ? hit : null;
}

function summarizeElement(element: HTMLElement): ClickableElementInfo {
  return {
    tag: element.tagName.toLowerCase(),
    text: (element.innerText || (element as HTMLInputElement).value || '').trim().slice(0, 120),
    ariaLabel: element.getAttribute('aria-label'),
    title: element.getAttribute('title'),
    href: element instanceof HTMLAnchorElement ? element.href : null,
    type: element.getAttribute('type'),
  };
}

export function updateRemoteCursor(
  normX: number,
  normY: number,
  visible: boolean
): { success: boolean; x: number; y: number; target?: ClickableElementInfo } {
  const cursor = getOrCreateCursor();

  if (!visible) {
    cursor.style.opacity = '0';
    clearHighlight();
    return { success: true, x: 0, y: 0 };
  }

  const clampedX = Math.min(Math.max(normX, 0.01), 0.99);
  const clampedY = Math.min(Math.max(normY, 0.01), 0.99);
  const x = Math.round(clampedX * window.innerWidth);
  const y = Math.round(clampedY * window.innerHeight);

  cursor.style.transform = `translate3d(${x - 13}px, ${y - 13}px, 0)`;
  cursor.style.opacity = '1';

  if (hideTimer !== null) {
    window.clearTimeout(hideTimer);
  }
  hideTimer = window.setTimeout(() => {
    cursor.style.opacity = '0';
    clearHighlight();
  }, 1500);

  const target = resolveClickableTargetAt(x, y);
  if (target !== lastHoveredElement) {
    clearHighlight();
    if (target && target.matches(CLICKABLE_SELECTOR)) {
      target.setAttribute(HIGHLIGHT_ATTR, 'true');
      lastHoveredElement = target;
    }
  }

  return {
    success: true,
    x,
    y,
    target: target ? summarizeElement(target) : undefined,
  };
}

export function clickAtRemotePoint(
  normX: number,
  normY: number
): { success: boolean; message: string; element?: ClickableElementInfo } {
  const clampedX = Math.min(Math.max(normX, 0.01), 0.99);
  const clampedY = Math.min(Math.max(normY, 0.01), 0.99);
  const x = Math.round(clampedX * window.innerWidth);
  const y = Math.round(clampedY * window.innerHeight);

  updateRemoteCursor(clampedX, clampedY, true);

  const target = resolveClickableTargetAt(x, y);
  if (!target) {
    return {
      success: false,
      message: 'No clickable element found at pointed position.',
    };
  }

  if (
    ((target instanceof HTMLButtonElement || target instanceof HTMLInputElement) &&
      target.disabled) ||
    target.getAttribute('aria-disabled') === 'true'
  ) {
    return {
      success: false,
      message: 'Pointed element is disabled.',
    };
  }

  const info = summarizeElement(target);
  target.click();

  return {
    success: true,
    message: 'Clicked pointed element.',
    element: info,
  };
}
