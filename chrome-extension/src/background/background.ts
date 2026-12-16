import {
  ActiveTabInfo,
  BridgePingResponse,
  ConnectionCheckResult,
  DEFAULT_CONTROL_STATE,
  ExtensionControlState,
  ExtensionRuntimeMessage,
  FloatingWindowStatusResult,
  HudState,
} from '../communication/messageTypes';
import {
  handleRuntimeMessage,
  isControllableWebUrl,
  isVisualFlowDashboardUrl,
} from './messageHandler';

const STORAGE_KEY = 'visualflow_extension_state';
const FLOATING_WINDOW_STORAGE_KEY = 'visualflow_floating_window_id';
const FLOATING_WINDOW_WIDTH = 348;
const FLOATING_WINDOW_HEIGHT = 486;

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

async function broadcastActiveTabInfo(): Promise<void> {
  try {
    const tabs = await chrome.tabs.query({
      url: VISUALFLOW_TAB_PATTERNS,
    });

    const activeTabs = await chrome.tabs.query({
      active: true,
      windowType: 'normal',
      lastFocusedWindow: true,
    });

    const tab = activeTabs[0];

    if (!tab || typeof tab.id !== 'number') {
      return;
    }

    const isDashboardTab = tabs.some((dashboardTab) => dashboardTab.id === tab.id);
    if (isDashboardTab) {
      return;
    }

    const hasWebsitePermission = await chrome.permissions.contains({
      origins: WEBSITE_ORIGINS,
    });

    const activeTabInfo: ActiveTabInfo = {
      tabId: tab.id,
      url: tab.url,
      title: tab.title,
      index: tab.index,
      windowId: tab.windowId,
      isControllable: isControllableWebUrl(tab.url),
      hasWebsitePermission,
    };

    const message: ExtensionRuntimeMessage = {
      type: 'VF_ACTIVE_TAB_CHANGED',
      payload: activeTabInfo,
    };

    for (const dashboardTab of tabs) {
      if (typeof dashboardTab.id === 'number') {
        chrome.tabs.sendMessage(dashboardTab.id, message, () => {
          void chrome.runtime.lastError;
        });
      }
    }
  } catch (error) {
    console.error('Failed to broadcast active tab information:', error);
  }
}

const WEBSITE_SCRIPT_ID = 'visualflow-page-controller';
const WEBSITE_ORIGINS = ['http://*/*', 'https://*/*'];

function pingTabContentScript(tabId: number): Promise<boolean> {
  return new Promise((resolve) => {
    chrome.tabs.sendMessage(
      tabId,
      { type: 'VF_PING_CONTENT' } satisfies ExtensionRuntimeMessage,
      (response?: { ok?: boolean }) => {
        if (chrome.runtime.lastError || !response?.ok) {
          resolve(false);
          return;
        }
        resolve(true);
      }
    );
  });
}

async function ensureWebsiteScriptRegistered(): Promise<boolean> {
  const granted = await chrome.permissions.contains({
    origins: WEBSITE_ORIGINS,
  });

  if (!granted) {
    await chrome.scripting
      .unregisterContentScripts({ ids: [WEBSITE_SCRIPT_ID] })
      .catch(() => {});
    return false;
  }

  const registration: chrome.scripting.RegisteredContentScript = {
    id: WEBSITE_SCRIPT_ID,
    matches: WEBSITE_ORIGINS,
    js: ['content/content.js'],
    runAt: 'document_end',
    persistAcrossSessions: true,
  };

  const existing = await chrome.scripting.getRegisteredContentScripts({
    ids: [WEBSITE_SCRIPT_ID],
  });

  if (existing.length === 0) {
    await chrome.scripting.registerContentScripts([registration]);
  } else {
    await chrome.scripting.updateContentScripts([registration]);
  }

  return true;
}

async function syncWebsiteContentScripts(): Promise<void> {
  try {
    // Always re-attach websiteBridge on open VisualFlow tabs after reload
    const dashboardTabs = await chrome.tabs.query({ url: VISUALFLOW_TAB_PATTERNS });
    await Promise.all(
      dashboardTabs.map(async (tab) => {
        if (typeof tab.id !== 'number') return;
        const bridgeReady = await pingTabBridge(tab.id);
        if (!bridgeReady) {
          await chrome.scripting
            .executeScript({
              target: { tabId: tab.id },
              files: ['communication/websiteBridge.js'],
            })
            .catch(() => {});
        }
      })
    );

    const hasWebsiteAccess = await ensureWebsiteScriptRegistered();
    if (!hasWebsiteAccess) {
      return;
    }

    const tabs = await chrome.tabs.query({ url: WEBSITE_ORIGINS });

    await Promise.all(
      tabs.map(async (tab) => {
        if (typeof tab.id !== 'number') return;

        const contentReady = await pingTabContentScript(tab.id);
        if (!contentReady) {
          await chrome.scripting
            .executeScript({
              target: { tabId: tab.id },
              files: ['content/content.js'],
            })
            .catch(() => {});
        }
      })
    );
  } catch {
    // Ignore restricted tab or permission errors
  }
}

// Sync whenever the service worker wakes up (including unpacked extension reloads)
void syncWebsiteContentScripts();

chrome.runtime.onInstalled.addListener(async () => {
  const current = await readStoredState();
  await writeStoredState(current);
  await syncWebsiteContentScripts();
});

chrome.runtime.onStartup.addListener(() => {
  void syncWebsiteContentScripts();
});

if (chrome.permissions?.onAdded) {
  chrome.permissions.onAdded.addListener(() => {
    void syncWebsiteContentScripts();
    void broadcastActiveTabInfo();
  });
}

if (chrome.permissions?.onRemoved) {
  chrome.permissions.onRemoved.addListener(() => {
    void syncWebsiteContentScripts();
    void broadcastActiveTabInfo();
  });
}

async function getFloatingWindowStatus(): Promise<FloatingWindowStatusResult> {
  const stored = await chrome.storage.local.get(FLOATING_WINDOW_STORAGE_KEY);
  const storedWindowId = stored[FLOATING_WINDOW_STORAGE_KEY] as number | undefined;

  if (typeof storedWindowId === 'number') {
    try {
      const win = await chrome.windows.get(storedWindowId, { populate: true });
      if (win && typeof win.id === 'number') {
        const firstTab = win.tabs?.[0];
        return {
          success: true,
          open: true,
          windowId: win.id,
          tabId: firstTab?.id,
        };
      }
    } catch {
      await chrome.storage.local.remove(FLOATING_WINDOW_STORAGE_KEY);
    }
  }

  // Fallback scan in case service worker restarted and window is still open
  try {
    const popupWindows = await chrome.windows.getAll({
      populate: true,
      windowTypes: ['popup'],
    });
    for (const win of popupWindows) {
      const floatingTab = win.tabs?.find((t) =>
        t.url?.includes('/floating-control')
      );
      if (win.id !== undefined && floatingTab) {
        await chrome.storage.local.set({
          [FLOATING_WINDOW_STORAGE_KEY]: win.id,
        });
        return {
          success: true,
          open: true,
          windowId: win.id,
          tabId: floatingTab.id,
        };
      }
    }
  } catch {
    // Ignore window scan errors
  }

  return { success: true, open: false };
}

const hudSnapshot: {
  gesture: string;
  lastAction: string;
  paused: boolean | null;
  handText: string;
  targetTab: string;
  frameDataUrl: string;
} = {
  gesture: 'Waiting for hand',
  lastAction: 'Ready',
  paused: null,
  handText: 'No Hand',
  targetTab: 'Active Tab',
  frameDataUrl: '',
};

async function buildHudState(): Promise<HudState> {
  const state = await readStoredState();
  const floating = await getFloatingWindowStatus();
  return {
    visible: floating.open,
    gesture: hudSnapshot.gesture,
    lastAction: hudSnapshot.lastAction,
    controlsEnabled: state.controlsEnabled,
    isPaused: hudSnapshot.paused ?? state.isPaused,
    handText: hudSnapshot.handText,
    targetTab: hudSnapshot.targetTab,
    frameDataUrl: hudSnapshot.frameDataUrl,
  };
}

async function broadcastHudState(): Promise<void> {
  try {
    const hud = await buildHudState();
    const tabs = await chrome.tabs.query({ url: WEBSITE_ORIGINS });
    for (const tab of tabs) {
      if (typeof tab.id === 'number' && !isVisualFlowDashboardUrl(tab.url)) {
        chrome.tabs.sendMessage(
          tab.id,
          { type: 'VF_HUD_STATE', payload: hud } satisfies ExtensionRuntimeMessage,
          () => {
            void chrome.runtime.lastError;
          }
        );
      }
    }
  } catch {
    // Ignore HUD broadcast errors
  }
}

async function broadcastFloatingWindowStatus(
  status: FloatingWindowStatusResult
): Promise<void> {
  try {
    const tabs = await chrome.tabs.query({ url: VISUALFLOW_TAB_PATTERNS });
    for (const tab of tabs) {
      if (typeof tab.id === 'number') {
        chrome.tabs.sendMessage(
          tab.id,
          {
            type: 'VF_FLOATING_WINDOW_CHANGED',
            payload: status,
          } as unknown as ExtensionRuntimeMessage,
          () => {
            void chrome.runtime.lastError;
          }
        );
      }
    }
  } catch {
    // Ignore broadcast errors
  }
  await broadcastHudState();
}

async function openFloatingControlWindow(
  dashboardOrigin?: string
): Promise<FloatingWindowStatusResult> {
  const existing = await getFloatingWindowStatus();
  if (existing.open && typeof existing.windowId === 'number') {
    await chrome.windows.update(existing.windowId, {
      focused: true,
      drawAttention: false,
    });
    return existing;
  }

  const state = await readStoredState();
  let origin = 'http://localhost:5173';
  try {
    origin = dashboardOrigin
      ? new URL(dashboardOrigin).origin
      : new URL(state.dashboardUrl).origin;
  } catch {
    origin = 'http://localhost:5173';
  }

  const floatingUrl = `${origin}/floating-control`;

  let left: number | undefined;
  let top: number | undefined;
  try {
    const currentWin = await chrome.windows.getLastFocused({
      windowTypes: ['normal'],
    });
    if (
      typeof currentWin.left === 'number' &&
      typeof currentWin.width === 'number' &&
      typeof currentWin.top === 'number'
    ) {
      left = Math.max(
        16,
        currentWin.left + currentWin.width - FLOATING_WINDOW_WIDTH - 24
      );
      top = Math.max(24, currentWin.top + 72);
    }
  } catch {
    // Use browser default placement
  }

  const createOptions: chrome.windows.CreateData = {
    url: floatingUrl,
    type: 'popup',
    width: FLOATING_WINDOW_WIDTH,
    height: FLOATING_WINDOW_HEIGHT,
    focused: true,
    ...(typeof left === 'number' ? { left } : {}),
    ...(typeof top === 'number' ? { top } : {}),
  };

  const createdWindow = await chrome.windows.create(createOptions);

  if (!createdWindow || typeof createdWindow.id !== 'number') {
    return {
      success: false,
      open: false,
      error: 'Unable to create floating control window.',
    };
  }

  await chrome.storage.local.set({
    [FLOATING_WINDOW_STORAGE_KEY]: createdWindow.id,
  });

  const status: FloatingWindowStatusResult = {
    success: true,
    open: true,
    windowId: createdWindow.id,
    tabId: createdWindow.tabs?.[0]?.id,
  };

  await broadcastFloatingWindowStatus(status);
  return status;
}

async function closeFloatingControlWindow(): Promise<FloatingWindowStatusResult> {
  const existing = await getFloatingWindowStatus();
  await chrome.storage.local.remove(FLOATING_WINDOW_STORAGE_KEY);

  if (existing.open && typeof existing.windowId === 'number') {
    try {
      await chrome.windows.remove(existing.windowId);
    } catch {
      // Already closed
    }
  }

  const closedStatus: FloatingWindowStatusResult = {
    success: true,
    open: false,
  };
  await broadcastFloatingWindowStatus(closedStatus);
  return closedStatus;
}

chrome.windows.onRemoved.addListener((closedWindowId) => {
  void (async () => {
    const stored = await chrome.storage.local.get(FLOATING_WINDOW_STORAGE_KEY);
    if (stored[FLOATING_WINDOW_STORAGE_KEY] === closedWindowId) {
      await chrome.storage.local.remove(FLOATING_WINDOW_STORAGE_KEY);
      await broadcastFloatingWindowStatus({ success: true, open: false });
    }
  })();
});

// Refocus floating window lightly when user requests or keep active tab broadcasts flowing
// Detect when the user switches browser tabs.
chrome.tabs.onActivated.addListener(() => {
  void broadcastActiveTabInfo();
});

// Detect navigation and URL changes, and verify content script on newly loaded HTTP/HTTPS pages.
chrome.tabs.onUpdated.addListener((tabId, changeInfo, tab) => {
  if (changeInfo.status === 'complete' && isControllableWebUrl(tab.url) && !isVisualFlowDashboardUrl(tab.url)) {
    void (async () => {
      const granted = await chrome.permissions.contains({
        origins: WEBSITE_ORIGINS,
      });
      if (!granted) return;

      const alive = await pingTabContentScript(tabId);
      if (!alive) {
        await chrome.scripting
          .executeScript({
            target: { tabId },
            files: ['content/content.js'],
          })
          .catch(() => {});
      }
    })();
  }

  if (tab.active && (changeInfo.status === 'complete' || changeInfo.url)) {
    void broadcastActiveTabInfo();
  }
});

// Detect when the user switches browser windows.
chrome.windows.onFocusChanged.addListener((windowId) => {
  if (windowId !== chrome.windows.WINDOW_ID_NONE) {
    void broadcastActiveTabInfo();
  }
});

chrome.runtime.onMessage.addListener(
  (
    message: ExtensionRuntimeMessage,
    sender: chrome.runtime.MessageSender,
    sendResponse: (response: unknown) => void
  ) => {
    if (
      message?.type === 'VF_BROWSER_COMMAND' ||
      message?.type === 'VF_GET_ACTIVE_TAB' ||
      message?.type === 'VF_PAGE_SCROLL' ||
      message?.type === 'VF_GET_CLICKABLE_ELEMENTS' ||
      message?.type === 'VF_CLICK_ELEMENT' ||
      message?.type === 'VF_CURSOR_MOVE' ||
      message?.type === 'VF_CLICK_AT_POINT'
    ) {
      void handleRuntimeMessage(message, sender).then(sendResponse);
      return true;
    }

    if (message?.type === 'VF_HUD_UPDATE') {
      if (typeof message.gesture === 'string') hudSnapshot.gesture = message.gesture;
      if (typeof message.lastAction === 'string') hudSnapshot.lastAction = message.lastAction;
      if (typeof message.paused === 'boolean') hudSnapshot.paused = message.paused;
      if (typeof message.handText === 'string') hudSnapshot.handText = message.handText;
      if (typeof message.targetTab === 'string') hudSnapshot.targetTab = message.targetTab;
      if (typeof message.frameDataUrl === 'string') hudSnapshot.frameDataUrl = message.frameDataUrl;
      void broadcastHudState().then(() => sendResponse({ success: true }));
      return true;
    }

    if (message?.type === 'VF_HUD_GET') {
      void buildHudState().then(sendResponse);
      return true;
    }

    if (message?.type === 'VF_OPEN_FLOATING_WINDOW') {
      void openFloatingControlWindow(message.dashboardOrigin).then(sendResponse);
      return true;
    }

    if (message?.type === 'VF_CLOSE_FLOATING_WINDOW') {
      void closeFloatingControlWindow().then(sendResponse);
      return true;
    }

    if (message?.type === 'VF_GET_FLOATING_WINDOW_STATUS') {
      void getFloatingWindowStatus().then(sendResponse);
      return true;
    }

    if (message?.type === 'VF_MOVE_FLOATING_WINDOW') {
      void (async () => {
        try {
          const targetWindowId =
            message.windowId ??
            sender.tab?.windowId ??
            (await getFloatingWindowStatus()).windowId;

          if (typeof targetWindowId !== 'number') {
            sendResponse({ success: false, open: false });
            return;
          }

          await chrome.windows.update(targetWindowId, {
            left: Math.round(message.left),
            top: Math.round(message.top),
          });
          sendResponse({
            success: true,
            open: true,
            windowId: targetWindowId,
          });
        } catch {
          sendResponse({ success: false, open: false });
        }
      })();
      return true;
    }

    if (message?.type === 'VF_REQUEST_WEBSITE_PERMISSION') {
      void (async () => {
        try {
          const alreadyGranted = await chrome.permissions.contains({
            origins: WEBSITE_ORIGINS,
          });
          if (alreadyGranted) {
            await syncWebsiteContentScripts();
            await broadcastActiveTabInfo();
            sendResponse({ success: true, granted: true });
            return;
          }

          const granted = await chrome.permissions.request({
            origins: WEBSITE_ORIGINS,
          });
          if (granted) {
            await syncWebsiteContentScripts();
            await broadcastActiveTabInfo();
          }
          sendResponse({
            success: granted,
            granted,
            error: granted
              ? undefined
              : 'Website access permission was declined.',
          });
        } catch {
          sendResponse({
            success: false,
            granted: false,
            error:
              'Click the VisualFlow extension icon in the Chrome toolbar and select "Enable Website Access" to grant permission.',
          });
        }
      })();
      return true;
    }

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
        hudSnapshot.paused = null;
        await broadcastHudState();
        sendResponse(updated);
      })();
      return true;
    }

    return false;
  }
);