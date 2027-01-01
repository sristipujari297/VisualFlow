import type { ExtensionRuntimeMessage } from '../communication/messageTypes';

const photos = 'https://photos.google.com';
const seen = new Set<string>();
type Request = Extract<ExtensionRuntimeMessage, { type: 'VF_PHOTOS_SEARCH' }>;

// Chrome serializes this function into the new tab's isolated world. Keep it self-contained.
export async function submitInPhotos(query: string, deadline: number) {
  if (location.origin !== 'https://photos.google.com') return 'unavailable';
  const field = await new Promise<HTMLInputElement | undefined>(resolve => {
    const observer = new MutationObserver(check);
    const timer = setTimeout(() => finish(), Math.max(0, deadline - Date.now()));
    function finish(input?: HTMLInputElement) {
      observer.disconnect();
      clearTimeout(timer);
      resolve(input);
    }
    function check() {
      const input = Array.from(document.querySelectorAll<HTMLInputElement>(
        'input[type="search"], input[role="searchbox"], [role="search"] input, ' +
        'input[aria-label*="search" i], input[placeholder*="search" i]'
      )).find(el => !el.disabled && !el.readOnly && ['text','search'].includes(el.type) &&
        el.getClientRects().length && getComputedStyle(el).visibility === 'visible');
      if (input) finish(input);
    }
    observer.observe(document.documentElement, { subtree: true, childList: true, attributes: true,
      attributeFilter: ['disabled', 'readonly', 'aria-label', 'role', 'class', 'style'] });
    check();
  });
  if (!field || Date.now() >= deadline) return 'unavailable';
  field.focus();
  const setter = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')?.set;
  setter?.call(field, query);
  field.dispatchEvent(new InputEvent('input', { bubbles: true, data: query, inputType: 'insertText' }));
  if (!field.isConnected || field.value !== query) return 'failed';
  const button = field.closest('form, [role="search"]')?.querySelector<HTMLButtonElement>(
    'button[type="submit"], button[aria-label="Search" i]');
  if (button && !button.disabled && button.getClientRects().length) button.click();
  else if (field.form) field.form.requestSubmit();
  else {
    for (const type of ['keydown', 'keyup']) {
      field.dispatchEvent(new KeyboardEvent(type, {
        key: 'Enter', code: 'Enter', keyCode: 13, which: 13, bubbles: true, cancelable: true
      }));
    }
  }
  return 'attempted';
}

export function matchesSearch(url: URL, query: string) {
  if (url.origin !== photos) return false;
  const match = /^\/(?:u\/\d+\/)?search\/([^/]+)\/?$/.exec(url.pathname);
  if (!match) return false;
  try {
    return decodeURIComponent(match[1]) === query ||
      decodeURIComponent(match[1].replace(/\+/g, ' ')) === query;
  } catch { return false; }
}

type Outcome = { success: true; submitted: true } | { success: false; error: string };
const fail = (error: string): Outcome => ({ success: false, error });

export async function searchPhotos(message: Request, sender: chrome.runtime.MessageSender): Promise<Outcome> {
  const { requestId, query } = message;
  if (sender.id !== chrome.runtime.id || sender.frameId !== 0 || !sender.tab ||
      (!/^http:\/\/(localhost|127\.0\.0\.1):(5173|5174|3000)$/.test(sender.origin || '') &&
        sender.origin !== 'https://visualflow.cv' &&
        sender.origin !== 'https://visualflow-two.vercel.app') ||
      !sender.url?.startsWith(sender.origin + '/') ||
      typeof requestId !== 'string' || !requestId.trim() || requestId.length > 128 ||
      typeof query !== 'string' || query.length > 500 || !/[\p{L}\p{N}\p{So}]/u.test(query) ||
      /[\u0000-\u001f\u007f]/.test(query)) return fail('Invalid Photos request.');
  if (seen.has(requestId)) return fail('Duplicate Photos request.');
  seen.add(requestId);
  setTimeout(() => seen.delete(requestId), 30000);
  const deadline = Date.now() + 18000;
  const tab = await chrome.tabs.create({ url: photos + '/', active: true }).catch(() => undefined);
  if (tab?.id == null) return fail('Could not open Google Photos. Check browser restrictions.');
  const id = tab.id;
  return new Promise(resolve => {
    let started = false;
    let done = false;
    const timeout = setTimeout(() => finish(fail(started
      ? 'Google Photos search submission could not be confirmed.'
      : 'Google Photos timed out. Check your sign-in.')), Math.max(0, deadline - Date.now()));
    function finish(result: Outcome) {
      done = true;
      clearTimeout(timeout);
      chrome.tabs.onUpdated.removeListener(update);
      chrome.tabs.onRemoved.removeListener(closed);
      resolve(result);
    }
    function closed(tabId: number) {
      if (tabId === id) finish(fail('Google Photos tab closed.'));
    }
    function update(tabId: number, _: unknown, current: chrome.tabs.Tab) {
      if (done || tabId !== id || !current.url || current.url === 'about:blank') return;
      const url = new URL(current.url);
      if (url.hostname === 'accounts.google.com' || url.pathname.startsWith('/about')) {
        return finish(fail('Sign in to Google Photos and try again.'));
      }
      if (url.origin !== photos) return finish(fail('Google Photos redirected. Check your sign-in.'));
      if (started && matchesSearch(url, query)) return finish({ success: true, submitted: true });
      if (started || current.status !== 'complete') return;
      if (!/^\/(?:u\/\d+\/)?(?:photos\/?)?$/.test(url.pathname)) {
        return finish(fail('Google Photos home unavailable. Check your sign-in.'));
      }
      started = true;
      void chrome.scripting.executeScript({
        target: { tabId: id }, func: submitInPhotos, args: [query, deadline - 4000]
      }).then(([injection]) => {
        if (done || injection?.result === 'attempted') return;
        finish(fail(injection?.result === 'unavailable'
          ? 'Search field unavailable. Check Google Photos sign-in.'
          : 'Could not submit the Google Photos query.'));
      }).catch(() => {
        // Navigation can destroy the injected context. Only a matching URL confirms submission.
      });
    }
    chrome.tabs.onUpdated.addListener(update);
    chrome.tabs.onRemoved.addListener(closed);
    void chrome.tabs.get(id).then(current => update(id, {}, current)).catch(() => closed(id));
  });
}
