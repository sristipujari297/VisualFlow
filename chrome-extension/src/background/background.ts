import {
  BridgePingResponse,
  ConnectionCheckResult,
  DEFAULT_CONTROL_STATE,
  ExtensionControlState,
  ExtensionRuntimeMessage,
} from '../communication/messageTypes';

const STORAGE_KEY = 'visualflow_extension_state';

const VISUALFLOW_TAB_PATTERNS = [
  'http://localhost:5173/*',
  'http://127.0.0.1:5173/*',
  'http://localhost:3000/*',
  'http://127.0.0.1:3000/*',
];

async function readStoredState(): Promise<ExtensionControlState> {
  const stored = await chrome.storage.local.get(STORAGE_KEY);
  const existing = stored[STORAGE_KEY] as Partial<ExtensionControlState> | undefined;
  if (!existing) {
    return DEFAULT_CONTROL_STATE;
  }
  return {
    ...DEFAULT_CONTROL_STATE,
    ...existing,
    inputs: {
      ...DEFAULT_CONTROL_STATE.inputs,
      ...(existing.inputs ?? {}),
    },
  };
}

async function writeStoredState(next: ExtensionControlState): Promise<ExtensionControlState> {
  await chrome.storage.local.set({ [STORAGE_KEY]: next });
  return next;
}

function pingTabBridge(tabId: number): Promise<BridgePingResponse | null> {
  return new Promise((resolve) => {
    chrome.tabs.sendMessage(
      tabId,
      { type: 'VF_PING_BRIDGE' } satisfies ExtensionRuntimeMessage,
      (response?: BridgePingResponse) => {
        if (chrome.runtime.lastError || !response?.ok) {
          resolve(null);
          return;
        }
        resolve(response);
      }
    );
  });
}

async function verifyWebsiteConnection(): Promise<ConnectionCheckResult> {
  try {
    const candidateTabs = await chrome.tabs.query({ url: VISUALFLOW_TAB_PATTERNS });

    // 1. Prefer a live open VisualFlow tab responding via websiteBridge
    for (const tab of candidateTabs) {
      if (typeof tab.id === 'number') {
        const ping = await pingTabBridge(tab.id);
        if (ping?.ok) {
          return {
            connected: true,
            tabId: tab.id,
            url: tab.url,
          };
        }
      }
    }

    // 2. If a matching VisualFlow tab is open (e.g. before content script reload), verify origin is reachable via fetch
    const state = await readStoredState();
    const originUrl = new URL(state.dashboardUrl).origin;
    const controller = new AbortController();
    const timeoutId = setTimeout(() => controller.abort(), 1800);

    try {
      const res = await fetch(originUrl, {
        method: 'GET',
        cache: 'no-store',
        signal: controller.signal,
      });
      clearTimeout(timeoutId);

      if (res.ok && candidateTabs.length > 0) {
        return {
          connected: true,
          tabId: candidateTabs[0].id,
          url: candidateTabs[0].url ?? originUrl,
        };
      }

      if (res.ok && candidateTabs.length === 0) {
        return {
          connected: false,
          error:
            'Unable to communicate with the website. Please open the VisualFlow Dashboard or refresh the page.',
        };
      }
    } catch {
      clearTimeout(timeoutId);
    }

    return {
      connected: false,
      error:
        'Unable to communicate with the website. Please refresh the page or check your connection.',
    };
  } catch {
    return {
      connected: false,
      error:
        'Unable to communicate with the website. Please refresh the page or check your connection.',
    };
  }
}

async function broadcastStateToWebsiteTabs(state: ExtensionControlState): Promise<void> {
  try {
    const tabs = await chrome.tabs.query({ url: VISUALFLOW_TAB_PATTERNS });
    for (const tab of tabs) {
      if (typeof tab.id === 'number') {
        chrome.tabs.sendMessage(
          tab.id,
          { type: 'VF_STATE_SYNC', payload: state } satisfies ExtensionRuntimeMessage,
          () => {
            // Ignore tabs where content script is not yet attached
            void chrome.runtime.lastError;
          }
        );
      }
    }
  } catch {
    // Ignore tab query failures
  }
}

chrome.runtime.onInstalled.addListener(async () => {
  const current = await readStoredState();
  await writeStoredState(current);
});

chrome.runtime.onMessage.addListener(
  (
    message: ExtensionRuntimeMessage,
    _sender: chrome.runtime.MessageSender,
    sendResponse: (response: unknown) => void
  ) => {
    if (message?.type === 'VF_CHECK_CONNECTION') {
      void verifyWebsiteConnection().then(sendResponse);
      return true;
    }

    if (message?.type === 'VF_GET_STATE') {
      void readStoredState().then(sendResponse);
      return true;
    }

    if (message?.type === 'VF_UPDATE_STATE') {
      void (async () => {
        const current = await readStoredState();
        const updated: ExtensionControlState = {
          ...current,
          ...message.payload,
          inputs: {
            ...current.inputs,
            ...(message.payload.inputs ?? {}),
          },
        };
        await writeStoredState(updated);
        await broadcastStateToWebsiteTabs(updated);
        sendResponse(updated);
      })();
      return true;
    }

    return false;
  }
);
