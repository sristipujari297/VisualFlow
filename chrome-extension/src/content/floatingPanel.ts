import type { HudState } from '../communication/messageTypes';

/**
 * VisualFlow In-Page Floating Control Overlay:
 * Full VisualFlow Floating Control UI rendered inside Chrome webpages,
 * driven by the single persistent camera/MediaPipe owner.
 */

const HOST_ID = 'visualflow-floating-panel';
const POS_KEY = 'visualflow_hud_position';

let host: HTMLElement | null = null;
let refs: {
  dot: HTMLElement;
  status: HTMLElement;
  statusPill: HTMLElement;
  preview: HTMLImageElement;
  handBadge: HTMLElement;
  targetTab: HTMLElement;
  gesture: HTMLElement;
  lastAction: HTMLElement;
  liveBtn: HTMLButtonElement;
  pauseBtn: HTMLButtonElement;
  closeBtn: HTMLButtonElement;
} | null = null;
let current: HudState | null = null;

function send(message: unknown, cb?: (res: unknown) => void): void {
  try {
    chrome.runtime.sendMessage(message, (res) => {
      void chrome.runtime.lastError;
      cb?.(res);
    });
  } catch {
    // Extension context invalidated
  }
}

function isDashboardPage(): boolean {
  const { hostname, port } = window.location;
  return (
    (hostname === 'localhost' || hostname === '127.0.0.1') &&
    (port === '5173' || port === '3000')
  );
}

function build(): void {
  host = document.createElement('div');
  host.id = HOST_ID;
  host.setAttribute('data-visualflow-panel', 'true');
  host.style.cssText =
    'all:initial;position:fixed;right:16px;top:72px;z-index:2147483646;';
  const root = host.attachShadow({ mode: 'closed' });
  root.innerHTML = `
    <style>
      *{box-sizing:border-box}
      .wrap{width:300px;font:12px/1.35 Inter,system-ui,sans-serif;color:#1F1F27;background:linear-gradient(180deg,#FAF0F4 0%,#F5EFF7 50%,#EFEAF5 100%);border:1px solid rgba(255,255,255,.9);border-radius:18px;box-shadow:0 12px 32px rgba(88,28,48,.24);padding:10px;display:flex;flex-direction:column;gap:8px;user-select:none}
      .bar{display:flex;align-items:center;justify-content:space-between;padding:6px 10px;background:rgba(248,247,251,.95);border:1px solid rgba(255,255,255,.9);border-radius:12px;cursor:grab}
      .bar:active{cursor:grabbing}
      .brand{font-family:Georgia,serif;font-size:15px;font-weight:700;color:#1F1F27}
      .brand i{color:#7A1E3A;font-style:italic}
      .right{display:flex;align-items:center;gap:6px}
      .pill{display:inline-flex;align-items:center;gap:5px;padding:2px 8px;border-radius:999px;font-size:11px;font-weight:600;background:#EFEBF4;color:#6A6877}
      .pill.on{background:#DCEFE2;color:#1F7A39}
      .dot{width:6px;height:6px;border-radius:50%;background:#6A6877}
      .pill.on .dot{background:#229A47}
      .x{border:0;background:transparent;color:#6A6877;cursor:pointer;font-size:14px;line-height:1;padding:2px 5px;border-radius:6px}
      .x:hover{background:rgba(244,214,221,.65);color:#7A1E3A}
      .cam{position:relative;height:132px;border-radius:12px;overflow:hidden;background:#2B2629;border:1px solid #EAD6DE}
      .cam img{width:100%;height:100%;object-fit:cover;display:block}
      .hand{position:absolute;left:8px;top:8px;padding:2px 8px;border-radius:999px;background:rgba(46,39,43,.78);color:#fff;font-size:11px;font-weight:500}
      .card{background:rgba(248,247,251,.95);border:1px solid rgba(255,255,255,.85);border-radius:12px;padding:8px 10px;display:flex;flex-direction:column;gap:6px}
      .row{display:flex;align-items:center;justify-content:space-between;gap:8px}
      .lbl{color:#6A6877;font-size:11.5px}
      .val{max-width:170px;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;padding:2px 8px;border-radius:999px;font-size:11.5px;font-weight:600;background:#E7DCEB;color:#1F1F27}
      .val.g{background:#EFE3EC;color:#7A1E3A}
      .val.a{background:#D8E3EE;color:#1F1F27}
      .sep{height:1px;background:#E2E2E8}
      .sw{position:relative;width:40px;height:22px;border-radius:999px;border:1px solid #E2E2E8;background:#D6D2DE;cursor:pointer;padding:0;transition:background .15s}
      .sw.on{background:#7A1E3A;border-color:#7A1E3A}
      .sw span{position:absolute;top:2px;left:2px;width:16px;height:16px;border-radius:50%;background:#fff;transition:transform .15s}
      .sw.on span{transform:translateX(18px)}
      .pause{width:100%;border:0;border-radius:12px;padding:8px 12px;font:600 12.5px Inter,system-ui,sans-serif;color:#fff;background:linear-gradient(90deg,#982949,#7A1E3A);cursor:pointer}
      .pause:disabled{opacity:.55;cursor:not-allowed}
    </style>
    <div class="wrap">
      <div class="bar" id="bar">
        <span class="brand">⋮⋮ Visual<i>Flow</i></span>
        <div class="right">
          <span class="pill" id="statusPill"><span class="dot" id="dot"></span><span id="status">Paused</span></span>
          <button class="x" id="closeBtn" title="Close">✕</button>
        </div>
      </div>
      <div class="cam">
        <img id="preview" alt="Webcam preview" />
        <span class="hand" id="handBadge">No Hand</span>
      </div>
      <div class="card">
        <div class="row"><span class="lbl">Target Tab</span><span class="val" id="targetTab">—</span></div>
        <div class="sep"></div>
        <div class="row"><span class="lbl">Gesture</span><span class="val g" id="gesture">Waiting for hand</span></div>
        <div class="sep"></div>
        <div class="row"><span class="lbl">Last Action</span><span class="val a" id="lastAction">Ready</span></div>
      </div>
      <div class="card">
        <div class="row"><span class="lbl" style="font-weight:600;color:#1F1F27">Live Control</span><button class="sw" id="liveBtn" aria-label="Live Control"><span></span></button></div>
      </div>
      <button class="pause" id="pauseBtn">Pause Control</button>
    </div>`;

  const q = <T extends HTMLElement>(id: string) => root.getElementById(id) as T;
  refs = {
    dot: q('dot'),
    status: q('status'),
    statusPill: q('statusPill'),
    preview: q<HTMLImageElement>('preview'),
    handBadge: q('handBadge'),
    targetTab: q('targetTab'),
    gesture: q('gesture'),
    lastAction: q('lastAction'),
    liveBtn: q<HTMLButtonElement>('liveBtn'),
    pauseBtn: q<HTMLButtonElement>('pauseBtn'),
    closeBtn: q<HTMLButtonElement>('closeBtn'),
  };

  refs.liveBtn.addEventListener('click', () => {
    if (!current) return;
    const active = current.controlsEnabled && !current.isPaused;
    const next = !active;
    send({
      type: 'VF_UPDATE_STATE',
      payload: { controlsEnabled: next, ...(next ? { isPaused: false } : {}) },
    });
  });

  refs.pauseBtn.addEventListener('click', () => {
    if (!current) return;
    send({ type: 'VF_UPDATE_STATE', payload: { isPaused: !current.isPaused } });
  });

  refs.closeBtn.addEventListener('click', () => {
    send({ type: 'VF_CLOSE_FLOATING_WINDOW' });
  });

  // Dragging
  const bar = q('bar');
  let drag: { dx: number; dy: number } | null = null;
  bar.addEventListener('pointerdown', (e) => {
    if ((e.target as HTMLElement).closest('button')) return;
    const rect = host!.getBoundingClientRect();
    drag = { dx: e.clientX - rect.left, dy: e.clientY - rect.top };
    bar.setPointerCapture(e.pointerId);
  });
  bar.addEventListener('pointermove', (e) => {
    if (!drag || !host) return;
    const left = Math.min(Math.max(0, e.clientX - drag.dx), window.innerWidth - 308);
    const top = Math.min(Math.max(0, e.clientY - drag.dy), window.innerHeight - 60);
    host.style.left = `${left}px`;
    host.style.top = `${top}px`;
    host.style.right = 'auto';
    host.style.bottom = 'auto';
  });
  bar.addEventListener('pointerup', () => {
    if (!drag || !host) return;
    drag = null;
    try {
      void chrome.storage.local.set({
        [POS_KEY]: { left: host.style.left, top: host.style.top },
      });
    } catch {
      // ignore
    }
  });

  (document.body || document.documentElement).appendChild(host);

  try {
    void chrome.storage.local.get(POS_KEY).then((res) => {
      const pos = res[POS_KEY] as { left?: string; top?: string } | undefined;
      if (pos?.left && pos?.top && host) {
        host.style.left = pos.left;
        host.style.top = pos.top;
        host.style.right = 'auto';
        host.style.bottom = 'auto';
      }
    });
  } catch {
    // ignore
  }
}

function render(): void {
  if (!current || !refs) return;
  const active = current.controlsEnabled && !current.isPaused;
  refs.status.textContent = !current.controlsEnabled
    ? 'Off'
    : current.isPaused
      ? 'Paused'
      : 'Active';
  refs.statusPill.className = active ? 'pill on' : 'pill';
  refs.handBadge.textContent = current.handText || 'No Hand';
  refs.targetTab.textContent = current.targetTab || 'Active Tab';
  refs.gesture.textContent = current.gesture;
  refs.lastAction.textContent = current.lastAction;
  refs.liveBtn.className = active ? 'sw on' : 'sw';
  refs.pauseBtn.disabled = !current.controlsEnabled;
  refs.pauseBtn.textContent = current.isPaused ? 'Resume Control' : 'Pause Control';
  if (current.frameDataUrl && refs.preview.src !== current.frameDataUrl) {
    refs.preview.src = current.frameDataUrl;
  }
}

export function updateMiniHud(state: HudState): void {
  if (isDashboardPage()) return;
  current = state;
  if (!state.visible) {
    host?.remove();
    host = null;
    refs = null;
    return;
  }
  if (!host || !host.isConnected) {
    host?.remove();
    build();
  }
  render();
}

export function initMiniHud(): void {
  if (isDashboardPage()) return;
  send({ type: 'VF_HUD_GET' }, (res) => {
    if (res && typeof res === 'object' && 'visible' in res) {
      updateMiniHud(res as HudState);
    }
  });
}
