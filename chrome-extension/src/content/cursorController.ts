/**
 * VisualFlow - Remote Webpage Cursor & Point-to-Click Controller
 */

import { ClickableElementInfo } from './clickController';

const CURSOR_ID = 'visualflow-remote-cursor';
const CURSOR_LAYER_ID = 'visualflow-cursor-layer';
const HIGHLIGHT_ATTR = 'data-visualflow-hover';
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
let cursorFrame: number | null = null;
let latestCursorUpdate: { x: number; y: number; visible: boolean } | null = null;
let lastCursorSequence = 0;
let cursorElement: HTMLDivElement | null = null;
let cursorLayer: HTMLDivElement | null = null;
let cursorShadow: ShadowRoot | null = null;
let cursorLayerObserver: MutationObserver | null = null;
let fullscreenListenerInstalled = false;
let cursorCreationCount = 0;
let lastRenderDiagnosticAt = 0;
let lastCursorPipelineDiagnosticAt = 0;
let remoteCursorControlsEnabled = true;
let remoteCursorPaused = false;
let remoteCursorPauseEpoch = 0;

export function setRemoteCursorControllerState(
  controlsEnabled: boolean,
  isPaused: boolean,
  pauseEpoch: number
): void {
  if (pauseEpoch < remoteCursorPauseEpoch) return;
  remoteCursorControlsEnabled = controlsEnabled;
  remoteCursorPaused = isPaused;
  remoteCursorPauseEpoch = pauseEpoch;
  if (!controlsEnabled || isPaused) {
    latestCursorUpdate = null;
    if (cursorFrame !== null) {
      window.cancelAnimationFrame(cursorFrame);
      cursorFrame = null;
    }
    if (hideTimer !== null) {
      window.clearTimeout(hideTimer);
      hideTimer = null;
    }
    if (cursorElement?.isConnected) {
      cursorElement.style.setProperty('opacity', '0', 'important');
      logCursorRender(cursorElement, 'controller paused');
    }
  }
}

function applyCursorBaseStyles(cursor: HTMLDivElement): void {
  const style = cursor.style;
  style.setProperty('all', 'initial', 'important');
  style.setProperty('position', 'fixed', 'important');
  style.setProperty('left', '0', 'important');
  style.setProperty('top', '0', 'important');
  style.setProperty('display', 'block', 'important');
  style.setProperty('visibility', 'visible', 'important');
  style.setProperty('box-sizing', 'border-box', 'important');
  style.setProperty('width', '26px', 'important');
  style.setProperty('height', '26px', 'important');
  style.setProperty('border-radius', '50%', 'important');
  style.setProperty('border', '2.5px solid #7A1E3A', 'important');
  style.setProperty(
    'background',
    'radial-gradient(circle, #7A1E3A 0 4px, rgba(244, 214, 221, 0.52) 4.5px)',
    'important'
  );
  style.setProperty('box-shadow', '0 4px 14px rgba(122, 30, 58, 0.35)', 'important');
  style.setProperty('pointer-events', 'none', 'important');
  style.setProperty('z-index', '2147483647', 'important');
  style.setProperty('will-change', 'transform', 'important');
  style.setProperty('transition', 'opacity 120ms ease', 'important');
  style.setProperty('opacity', '0', 'important');
  cursor.setAttribute('aria-hidden', 'true');
  cursor.setAttribute('data-visualflow-panel', 'true');
}

function ensureCursorLayer(): ShadowRoot {
  if (!cursorLayer || !cursorLayer.isConnected) {
    cursorLayer = document.getElementById(CURSOR_LAYER_ID) as HTMLDivElement | null;
    if (!cursorLayer) {
      cursorLayer = document.createElement('div');
      cursorLayer.id = CURSOR_LAYER_ID;
      cursorLayer.setAttribute('popover', 'manual');
      cursorLayer.setAttribute('aria-hidden', 'true');
      cursorLayer.setAttribute('data-visualflow-panel', 'true');
      cursorLayer.style.cssText = [
        'all: initial !important',
        'display: block !important',
        'box-sizing: border-box !important',
        'position: fixed !important',
        'inset: 0 !important',
        'width: 100vw !important',
        'height: 100vh !important',
        'margin: 0 !important',
        'padding: 0 !important',
        'border: 0 !important',
        'overflow: visible !important',
        'background: transparent !important',
        'pointer-events: none !important',
        'z-index: 2147483647 !important',
      ].join(';');
      cursorShadow = cursorLayer.attachShadow({ mode: 'open' });
      (document.documentElement || document).appendChild(cursorLayer);
    } else {
      cursorShadow = cursorLayer.shadowRoot;
    }
  }

  if (!cursorLayer.isConnected) {
    (document.documentElement || document).appendChild(cursorLayer);
  }
  // The top layer escapes site-created stacking contexts; re-show after
  // fullscreen changes so it remains above the fullscreen element as well.
  if (typeof cursorLayer.showPopover === 'function') {
    try {
      if (!cursorLayer.matches(':popover-open')) cursorLayer.showPopover();
    } catch {
      // Retain the fixed, maximum-z-index fallback on older/unsupported pages.
    }
  }
  if (!cursorLayerObserver) {
    cursorLayerObserver = new MutationObserver(() => {
      if (cursorLayer && !cursorLayer.isConnected) {
        (document.documentElement || document).appendChild(cursorLayer);
      }
    });
    cursorLayerObserver.observe(document.documentElement, { childList: true });
  }
  if (!fullscreenListenerInstalled) {
    document.addEventListener('fullscreenchange', () => {
      if (cursorLayer && typeof cursorLayer.hidePopover === 'function') {
        try {
          cursorLayer.hidePopover();
        } catch {
          // A currently closed popover needs no action.
        }
      }
      ensureCursorLayer();
    });
    fullscreenListenerInstalled = true;
  }
  if (!cursorShadow) {
    cursorShadow = cursorLayer.shadowRoot;
  }
  if (!cursorShadow) cursorShadow = cursorLayer.attachShadow({ mode: 'open' });
  return cursorShadow;
}

function getOrCreateCursor(): HTMLDivElement {
  const shadow = ensureCursorLayer();
  if (!cursorElement) cursorElement = shadow.getElementById(CURSOR_ID) as HTMLDivElement | null;
  if (!cursorElement) {
    cursorElement = document.createElement('div');
    cursorElement.id = CURSOR_ID;
    cursorCreationCount += 1;
    applyCursorBaseStyles(cursorElement);
    console.debug('[VisualFlow cursor] DOM element created', { cursorCreationCount });
  } else if (
    cursorElement.style.getPropertyValue('position') !== 'fixed' ||
    cursorElement.style.getPropertyPriority('z-index') !== 'important'
  ) {
    applyCursorBaseStyles(cursorElement);
  }

  if (cursorElement.getRootNode() !== shadow) shadow.appendChild(cursorElement);
  return cursorElement;
}

function logCursorRender(cursor: HTMLDivElement, reason: string): void {
  const now = Date.now();
  if (now - lastRenderDiagnosticAt < 1000) return;
  lastRenderDiagnosticAt = now;
  const computed = window.getComputedStyle(cursor);
  const rect = cursor.getBoundingClientRect();
  console.debug('[VisualFlow cursor] render state', {
    reason,
    connected: cursor.isConnected,
    created: cursorCreationCount,
    parent: cursor.parentElement?.tagName,
    fullscreenElement: document.fullscreenElement?.tagName ?? null,
    rect: { x: rect.x, y: rect.y, width: rect.width, height: rect.height },
    css: {
      display: computed.display,
      visibility: computed.visibility,
      opacity: computed.opacity,
      position: computed.position,
      zIndex: computed.zIndex,
      transform: computed.transform,
    },
  });
}

function clearHighlight(): void {
  if (lastHoveredElement) {
    lastHoveredElement.removeAttribute(HIGHLIGHT_ATTR);
    lastHoveredElement = null;
  }
}

function deepestElementFromPoint(clientX: number, clientY: number): Element | null {
  let hit: Element | null = document.elementFromPoint(clientX, clientY);
  while (hit?.shadowRoot) {
    const shadowHit = hit.shadowRoot.elementFromPoint(clientX, clientY);
    if (!shadowHit || shadowHit === hit) break;
    hit = shadowHit;
  }
  return hit;
}

function getComposedParent(element: Element): Element | null {
  if (element.parentElement) return element.parentElement;
  const root = element.getRootNode();
  return root instanceof ShadowRoot ? root.host : null;
}

function resolveClickableTargetAt(clientX: number, clientY: number): Element | null {
  const hit = deepestElementFromPoint(clientX, clientY);
  if (!hit) return null;

  let current: Element | null = hit;
  while (current) {
    if (current.matches(VISUALFLOW_EXCLUSIONS)) return null;
    if (current.matches(CLICKABLE_SELECTOR)) return current;
    current = getComposedParent(current);
  }

  // Dispatch to the actual hit element, including SVG targets, when it has no
  // clickable ancestor. elementFromPoint already guarantees it is under the tip.
  return hit;
}

function summarizeElement(element: Element): ClickableElementInfo {
  const htmlElement = element as HTMLElement;
  return {
    tag: element.tagName.toLowerCase(),
    text: (htmlElement.innerText || (element as HTMLInputElement).value || '').trim().slice(0, 120),
    ariaLabel: element.getAttribute('aria-label'),
    title: element.getAttribute('title'),
    href: element instanceof HTMLAnchorElement ? element.href : null,
    type: element.getAttribute('type'),
  };
}

export function updateRemoteCursor(
  normX: number,
  normY: number,
  visible: boolean,
  sequence?: number,
  pauseEpoch?: number
): { success: boolean; x: number; y: number; target?: ClickableElementInfo } {
  const logPipeline = (stage: string, details: Record<string, unknown>) => {
    const now = Date.now();
    if (now - lastCursorPipelineDiagnosticAt < 1000) return;
    lastCursorPipelineDiagnosticAt = now;
    console.debug(`[VisualFlow cursor content] ${stage}`, details);
  };
  // Hide messages are always safe; stale or reordered movement messages are not.
  if (!visible) {
    logPipeline('hide update received', {
      sequence,
      pauseEpoch,
      page: window.location.href,
      frame: window === window.top ? 'top' : 'child',
    });
    latestCursorUpdate = null;
    if (cursorFrame !== null) {
      window.cancelAnimationFrame(cursorFrame);
      cursorFrame = null;
    }
    if (hideTimer !== null) {
      window.clearTimeout(hideTimer);
      hideTimer = null;
    }
    if (cursorElement?.isConnected) {
      cursorElement.style.setProperty('opacity', '0', 'important');
    }
    return { success: true, x: 0, y: 0 };
  }
  if (
    (typeof pauseEpoch === 'number' && pauseEpoch < remoteCursorPauseEpoch) ||
    (pauseEpoch !== undefined && pauseEpoch > remoteCursorPauseEpoch) ||
    !remoteCursorControlsEnabled ||
    remoteCursorPaused
  ) {
    logPipeline('position update rejected by cursor state', {
      pauseEpoch,
      remoteCursorPauseEpoch,
      remoteCursorControlsEnabled,
      remoteCursorPaused,
      page: window.location.href,
    });
    return { success: false, x: 0, y: 0 };
  }
  if (typeof sequence === 'number') {
    if (sequence <= lastCursorSequence) {
      logPipeline('stale position update rejected', { sequence, lastCursorSequence });
      return { success: true, x: 0, y: 0 };
    }
    lastCursorSequence = sequence;
  }

  const clampedX = Math.min(Math.max(normX, 0), 1);
  const clampedY = Math.min(Math.max(normY, 0), 1);
  const { x, y } = mapNormalizedCursorToViewport(
    clampedX,
    clampedY,
    window.innerWidth,
    window.innerHeight
  );
  latestCursorUpdate = { x, y, visible };
  if (cursorFrame === null) {
    cursorFrame = window.requestAnimationFrame(renderLatestCursorUpdate);
    logPipeline('position accepted; render frame queued', {
      normX: clampedX,
      normY: clampedY,
      x,
      y,
      viewport: { width: window.innerWidth, height: window.innerHeight },
      sequence,
      page: window.location.href,
      frame: window === window.top ? 'top' : 'child',
    });
  }

  return {
    success: true,
    x,
    y,
  };
}

function renderLatestCursorUpdate(): void {
  cursorFrame = null;
  const update = latestCursorUpdate;
  latestCursorUpdate = null;
  if (!update) {
    const now = Date.now();
    if (now - lastCursorPipelineDiagnosticAt >= 1000) {
      lastCursorPipelineDiagnosticAt = now;
      console.warn('[VisualFlow cursor content] render frame ran without an update');
    }
    return;
  }

  const cursor = getOrCreateCursor();
  const layerState = {
    layerConnected: cursorLayer?.isConnected ?? false,
    shadowRoot: Boolean(cursorShadow),
    popoverOpen: isCursorLayerPopoverOpen(),
  };
  if (!update.visible) {
    cursor.style.setProperty('opacity', '0', 'important');
    clearHighlight();
    logCursorRender(cursor, 'hidden');
    return;
  }

  const halfSize = 13;
  cursor.style.setProperty(
    'transform',
    `translate3d(${update.x - halfSize}px, ${update.y - halfSize}px, 0)`,
    'important'
  );
  cursor.style.setProperty('opacity', '1', 'important');
  logCursorRender(cursor, 'visible');
  const now = Date.now();
  if (now - lastCursorPipelineDiagnosticAt >= 1000) {
    lastCursorPipelineDiagnosticAt = now;
    console.debug('[VisualFlow cursor content] cursor rendered', {
      layerState,
      cursorConnected: cursor.isConnected,
      rect: cursor.getBoundingClientRect().toJSON(),
      opacity: window.getComputedStyle(cursor).opacity,
    });
  }

  if (hideTimer !== null) window.clearTimeout(hideTimer);
  hideTimer = window.setTimeout(() => {
    cursor.style.setProperty('opacity', '0', 'important');
    clearHighlight();
  }, 1500);
}

function isCursorLayerPopoverOpen(): boolean {
  if (!cursorLayer || typeof cursorLayer.showPopover !== 'function') return false;
  try {
    return cursorLayer.matches(':popover-open');
  } catch {
    return false;
  }
}

export function mapNormalizedCursorToViewport(
  normX: number,
  normY: number,
  viewportWidth: number,
  viewportHeight: number
): { x: number; y: number } {
  const clamp = (value: number) =>
    Math.min(Math.max(Number.isFinite(value) ? value : 0, 0), 1);
  return {
    x: Math.round(clamp(normX) * Math.max(0, viewportWidth)),
    y: Math.round(clamp(normY) * Math.max(0, viewportHeight)),
  };
}

export function clickAtRemotePoint(
  normX: number,
  normY: number
): { success: boolean; message: string; element?: ClickableElementInfo } {
  if (!remoteCursorControlsEnabled || remoteCursorPaused) {
    return { success: false, message: 'VisualFlow is paused.' };
  }
  const clampedX = Math.min(Math.max(normX, 0), 1);
  const clampedY = Math.min(Math.max(normY, 0), 1);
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

  if (!target.isConnected) {
    return { success: false, message: 'Pointed element was removed before click dispatch.' };
  }

  const info = summarizeElement(target);
  if (target instanceof HTMLElement) {
    target.click();
  } else {
    target.dispatchEvent(new MouseEvent('click', {
      bubbles: true,
      cancelable: true,
      composed: true,
      view: window,
      clientX: x,
      clientY: y,
    }));
  }

  return {
    success: true,
    message: 'Clicked pointed element.',
    element: info,
  };
}
