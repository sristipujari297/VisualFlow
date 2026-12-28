const HOST_ID = 'visualflow-live-controller';
const DEFAULT_ORIGIN = 'https://visual-flow-kappa.vercel.app';

let host: HTMLDivElement | null = null;
let frame: HTMLIFrameElement | null = null;
let panelOrigin = DEFAULT_ORIGIN;
let minimized = false;
const expanded = 'min(402px, calc(100vh - 24px))';
export function ownsVoicePanel(panel: unknown): boolean {
  return !!frame?.isConnected && typeof panel === 'string' && panel.length === 36 &&
    new URL(frame.src).searchParams.get('panel') === panel;
}

function place(left: number, top: number): void {
  if (!host) return;
  host.style.left = `${Math.max(0, Math.min(left, innerWidth - host.offsetWidth))}px`;
  host.style.top = `${Math.max(0, Math.min(top, innerHeight - host.offsetHeight))}px`;
  host.style.right = 'auto';
}

export function hideFloatingPanel(): void {
  window.removeEventListener('message', handlePanelMessage);
  host?.remove();
  host = null;
  frame = null;
  minimized = false;
}

export function showFloatingPanel(origin = DEFAULT_ORIGIN): void {
  panelOrigin = origin;
  if (host?.isConnected) return;
  hideFloatingPanel();
  host = document.createElement('div');
  host.id = HOST_ID;
  host.style.cssText = 'all:initial;position:fixed;top:16px;right:16px;width:320px;height:' + expanded + ';z-index:2147483647;pointer-events:auto;';
  const shadow = host.attachShadow({ mode: 'closed' });
  shadow.innerHTML = `<style>:host{all:initial}iframe{display:block;width:100%;height:100%;border:0;border-radius:14px;box-shadow:0 12px 36px #1b102866;background:#211d20}</style><iframe allow="camera; autoplay" title="VisualFlow camera and voice controller"></iframe>`;
  frame = shadow.querySelector('iframe');
  const panelId = Array.from(crypto.getRandomValues(new Uint8Array(18)), n => n.toString(16).padStart(2, '0')).join('');
  frame!.src = `${panelOrigin}/floating-control?overlay=1&panel=${panelId}`;
  window.addEventListener('message', handlePanelMessage);
  (document.body || document.documentElement).appendChild(host);
}

function handlePanelMessage(event: MessageEvent): void {
  if (!frame || event.source !== frame.contentWindow || event.origin !== panelOrigin) return;
  const data = event.data as { source?: string; type?: string; dx?: number; dy?: number };
  if (data?.source !== 'VISUALFLOW_FLOATING_PANEL') return;
  if (data.type === 'DRAG' && typeof data.dx === 'number' && typeof data.dy === 'number' && host) {
    const rect = host.getBoundingClientRect();
    place(rect.left + data.dx, rect.top + data.dy);
  } else if (data.type === 'MINIMIZE') {
    minimized = !minimized;
    if (host && frame) {
      host.style.height = minimized ? '42px' : expanded;
      const rect = host.getBoundingClientRect();
      place(rect.left, Math.max(0, Math.min(rect.top, innerHeight - host.offsetHeight)));
      frame.contentWindow?.postMessage({ source: 'VISUALFLOW_HOST', type: 'MINIMIZED', minimized }, panelOrigin);
    }
  } else if (data.type === 'CLOSE') {
    // Remove the iframe immediately; unmounting it stops the camera and tracker.
    hideFloatingPanel();
    chrome.runtime.sendMessage({ type: 'VF_CLOSE_FLOATING_WINDOW' }, () => {
      void chrome.runtime.lastError;
    });
  }
}
