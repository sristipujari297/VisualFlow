import {
  ConnectionCheckResult,
  DEFAULT_CONTROL_STATE,
  DEFAULT_DASHBOARD_URL,
  DEFAULT_SETTINGS_URL,
  ExtensionControlState,
  ExtensionRuntimeMessage,
  FloatingWindowStatusResult,
} from './messageTypes';

const LOCAL_FALLBACK_KEY = 'visualflow_extension_state';

function hasChromeRuntime(): boolean {
  return typeof chrome !== 'undefined' && Boolean(chrome.runtime?.id);
}

function sendRuntimeMessage<T>(message: ExtensionRuntimeMessage): Promise<T | null> {
  return new Promise((resolve) => {
    if (!hasChromeRuntime()) {
      resolve(null);
      return;
    }
    chrome.runtime.sendMessage(message, (response: T) => {
      if (chrome.runtime.lastError) {
        resolve(null);
        return;
      }
      resolve(response ?? null);
    });
  });
}

export async function getExtensionState(): Promise<ExtensionControlState> {
  const remoteState = await sendRuntimeMessage<ExtensionControlState>({
    type: 'VF_GET_STATE',
  });
  if (remoteState) {
    return remoteState;
  }

  try {
    const raw = window.localStorage.getItem(LOCAL_FALLBACK_KEY);
    if (raw) {
      const parsed = JSON.parse(raw) as Partial<ExtensionControlState>;
      return {
        ...DEFAULT_CONTROL_STATE,
        ...parsed,
        inputs: {
          ...DEFAULT_CONTROL_STATE.inputs,
          ...(parsed.inputs ?? {}),
        },
      };
    }
  } catch {
    // Ignore localStorage parse errors
  }

  return DEFAULT_CONTROL_STATE;
}

export async function updateExtensionState(
  patch: Partial<ExtensionControlState>
): Promise<ExtensionControlState> {
  const updated = await sendRuntimeMessage<ExtensionControlState>({
    type: 'VF_UPDATE_STATE',
    payload: patch,
  });
  if (updated) {
    return updated;
  }

  const current = await getExtensionState();
  const next: ExtensionControlState = {
    ...current,
    ...patch,
    inputs: {
      ...current.inputs,
      ...(patch.inputs ?? {}),
    },
  };
  try {
    window.localStorage.setItem(LOCAL_FALLBACK_KEY, JSON.stringify(next));
  } catch {
    // Ignore storage errors
  }
  return next;
}

export async function checkVisualFlowConnection(): Promise<ConnectionCheckResult> {
  if (hasChromeRuntime()) {
    const result = await sendRuntimeMessage<ConnectionCheckResult>({
      type: 'VF_CHECK_CONNECTION',
    });
    if (result) {
      return result;
    }
    return {
      connected: false,
      error:
        'Unable to communicate with the website. Please refresh the page or check your connection.',
    };
  }

  // Fallback when previewing popup.html directly outside Chrome extension runtime:
  // perform a real network check against the VisualFlow local server
  const controller = new AbortController();
  const timeoutId = window.setTimeout(() => controller.abort(), 1800);
  try {
    const response = await fetch('https://visual-flow-kappa.vercel.app', {
      method: 'GET',
      cache: 'no-store',
      signal: controller.signal,
    });
    window.clearTimeout(timeoutId);
    if (response.ok) {
      return { connected: true, url: DEFAULT_DASHBOARD_URL };
    }
  } catch {
    window.clearTimeout(timeoutId);
  }

  return {
    connected: false,
    error:
      'Unable to communicate with the website. Please refresh the page or check your connection.',
  };
}

export async function openVisualFlowUrl(targetUrl: string): Promise<void> {
  if (typeof chrome !== 'undefined' && chrome.tabs?.query && chrome.tabs?.create) {
    try {
      const origin = new URL(targetUrl).origin;
      const existingTabs = await chrome.tabs.query({ url: `${origin}/*` });
      const firstTab = existingTabs[0];

      if (firstTab && typeof firstTab.id === 'number') {
        await chrome.tabs.update(firstTab.id, { url: targetUrl, active: true });
        if (typeof firstTab.windowId === 'number' && chrome.windows?.update) {
          await chrome.windows.update(firstTab.windowId, { focused: true });
        }
        window.close();
        return;
      }

      await chrome.tabs.create({ url: targetUrl });
      window.close();
      return;
    } catch {
      // Fall through to window.open
    }
  }

  window.open(targetUrl, '_blank', 'noopener,noreferrer');
}

export async function getFloatingWindowStatus(): Promise<FloatingWindowStatusResult> {
  const result = await sendRuntimeMessage<FloatingWindowStatusResult>({
    type: 'VF_GET_FLOATING_WINDOW_STATUS',
  });
  return result ?? { success: false, open: false };
}

export async function toggleFloatingControlWindow(
  currentlyOpen: boolean,
  dashboardUrl = DEFAULT_DASHBOARD_URL
): Promise<FloatingWindowStatusResult> {
  if (currentlyOpen) {
    const res = await sendRuntimeMessage<FloatingWindowStatusResult>({
      type: 'VF_CLOSE_FLOATING_WINDOW',
    });
    return res ?? { success: true, open: false };
  }

  const res = await sendRuntimeMessage<FloatingWindowStatusResult>({
    type: 'VF_OPEN_FLOATING_WINDOW',
    dashboardOrigin: dashboardUrl,
  });
  return res ?? { success: false, open: false };
}

export function openVisualFlowDashboard(dashboardUrl = DEFAULT_DASHBOARD_URL): Promise<void> {
  return openVisualFlowUrl(dashboardUrl);
}

export function openVisualFlowSettings(): Promise<void> {
  if (typeof chrome !== 'undefined' && chrome.runtime?.openOptionsPage) {
    return new Promise((resolve) => {
      chrome.runtime.openOptionsPage(() => {
        if (chrome.runtime.lastError) {
          void openVisualFlowUrl(DEFAULT_SETTINGS_URL).then(resolve);
          return;
        }
        resolve();
      });
    });
  }
  return openVisualFlowUrl(DEFAULT_SETTINGS_URL);
}
