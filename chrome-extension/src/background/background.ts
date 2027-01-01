import { connectVoice, stopPanelVoice } from './overlayVoice';
import {
  ActiveTabInfo,
  BridgePingResponse,
  ConnectionCheckResult,
  DEFAULT_CONTROL_STATE,
  ExtensionControlState,
  ExtensionRuntimeMessage,
  FloatingWindowStatusResult,
} from '../communication/messageTypes';
import {
  handleRuntimeMessage,
  isControllableWebUrl,
  isVisualFlowDashboardUrl,
} from './messageHandler';

const STORAGE_KEY = 'visualflow_extension_state';
const FLOATING_WINDOW_STORAGE_KEY = 'visualflow_floating_tab_id';
const FLOATING_ORIGIN_STORAGE_KEY = 'visualflow_floating_origin';
const FLOATING_CONTROLLER_ENABLED_KEY = 'visualflow_floating_controller_enabled';
let controlStateWriteQueue: Promise<void> = Promise.resolve();
let floatingPanelQueue: Promise<unknown> = Promise.resolve();

function serializeFloatingPanelOperation<T>(operation: () => Promise<T>): Promise<T> {
  const queued = floatingPanelQueue.then(operation, operation);
  floatingPanelQueue = queued.then(() => undefined, () => undefined);
  return queued;
}

const VISUALFLOW_TAB_PATTERNS = [
  'https://visualflow.cv/*',
  'https://visualflow-two.vercel.app/*',
  'http://localhost:5173/*',
  'http://127.0.0.1:5173/*',
  'http://localhost:3000/*',
  'http://127.0.0.1:3000/*',
];

async function resolveFloatingOrigin(
  windowId?: number,
  fallbackOrigin?: string
): Promise<string> {
  try {
    const tabs = await chrome.tabs.query({
      url: VISUALFLOW_TAB_PATTERNS,
      ...(typeof windowId === 'number' ? { windowId } : {}),
    });
    const preferred =
      tabs.find((t) => {
        try {
          return t.url && /^\/web\/?$/.test(new URL(t.url).pathname);
        } catch {
          return false;
        }
      }) ?? tabs[0];
    if (preferred?.url) {
      const resolved = new URL(preferred.url).origin;
      await chrome.storage.local.set({ [FLOATING_ORIGIN_STORAGE_KEY]: resolved });
      return resolved;
    }
  } catch {
    // Fall back to stored or default origin
  }
  // Older builds saved the development server even on production installs.
  // An active development tab still takes priority above.
  if (fallbackOrigin === 'http://localhost:5173') {
    return new URL(DEFAULT_CONTROL_STATE.dashboardUrl).origin;
  }
  return fallbackOrigin ?? 'https://visualflow.cv';
}

async function readStoredState(): Promise<ExtensionControlState> {
  const stored = await chrome.storage.local.get(STORAGE_KEY);
  const existing = stored[STORAGE_KEY] as Partial<ExtensionControlState> | undefined;
  if (!existing) {
    return DEFAULT_CONTROL_STATE;
  }
  return {
    ...DEFAULT_CONTROL_STATE,
    ...existing,
    dashboardUrl: existing.dashboardUrl === 'http://localhost:5173/web'
      ? DEFAULT_CONTROL_STATE.dashboardUrl
      : existing.dashboardUrl ?? DEFAULT_CONTROL_STATE.dashboardUrl,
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
    const targets = new Set<number>();
    for (const tab of tabs) {
      if (typeof tab.id === 'number') {
        targets.add(tab.id);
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
    const stored = await chrome.storage.local.get(FLOATING_WINDOW_STORAGE_KEY);
    const floatingTabId = stored[FLOATING_WINDOW_STORAGE_KEY];
    if (typeof floatingTabId === 'number') targets.add(floatingTabId);
    const activeTabs = await chrome.tabs.query({
      active: true,
      windowType: 'normal',
      lastFocusedWindow: true,
    });
    if (typeof activeTabs[0]?.id === 'number') targets.add(activeTabs[0].id);
    for (const tabId of targets) {
      chrome.tabs.sendMessage(
        tabId,
        { type: 'VF_STATE_SYNC', payload: state } satisfies ExtensionRuntimeMessage,
        () => { void chrome.runtime.lastError; }
      );
    }
  } catch {
    // Ignore tab query failures
  }
  chrome.runtime.sendMessage(
    { type: 'VF_STATE_SYNC', payload: state } satisfies ExtensionRuntimeMessage,
    () => { void chrome.runtime.lastError; }
  );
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
    chrome.runtime.sendMessage(message, () => { void chrome.runtime.lastError; });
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
        await syncTabState(tab.id);
      })
    );
  } catch {
    // Ignore restricted tab or permission errors
  }
}

async function syncTabState(tabId: number): Promise<void> {
  const state = await readStoredState();
  await new Promise<void>((resolve) => {
    chrome.tabs.sendMessage(
      tabId,
      { type: 'VF_STATE_SYNC', payload: state } satisfies ExtensionRuntimeMessage,
      () => {
        void chrome.runtime.lastError;
        resolve();
      }
    );
  });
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
  void restorePersistedFloatingController();
});

async function restorePersistedFloatingController(): Promise<void> {
  const stored = await chrome.storage.local.get([
    FLOATING_CONTROLLER_ENABLED_KEY,
    FLOATING_WINDOW_STORAGE_KEY,
    FLOATING_ORIGIN_STORAGE_KEY,
  ]);
  const wasPreviouslyOpen =
    stored[FLOATING_CONTROLLER_ENABLED_KEY] === true ||
    (stored[FLOATING_CONTROLLER_ENABLED_KEY] === undefined &&
      typeof stored[FLOATING_WINDOW_STORAGE_KEY] === 'number');
  if (!wasPreviouslyOpen) return;
  if (stored[FLOATING_CONTROLLER_ENABLED_KEY] === undefined) {
    await chrome.storage.local.set({ [FLOATING_CONTROLLER_ENABLED_KEY]: true });
  }
  const origin = await resolveFloatingOrigin(
    undefined,
    stored[FLOATING_ORIGIN_STORAGE_KEY] as string | undefined
  );
  const activeTabs = await chrome.tabs.query({
    active: true,
    windowType: 'normal',
    lastFocusedWindow: true,
  });
  const active = activeTabs[0];
  if (typeof active?.id === 'number' && isControllableWebUrl(active.url) && !isVisualFlowDashboardUrl(active.url)) {
    await openFloatingControlWindow(origin, active.id);
    return;
  }

  const ownerId = stored[FLOATING_WINDOW_STORAGE_KEY];
  if (typeof ownerId === 'number') {
    const owner = await chrome.tabs.get(ownerId).catch(() => undefined);
    if (typeof owner?.id === 'number' && isControllableWebUrl(owner.url)) {
      await showFloatingPanelInTab(owner.id, origin);
    }
  }
}

// Service workers can be suspended at any time; persisted intent restores the
// idempotent page overlay when this worker is started again.
void restorePersistedFloatingController().catch(() => {});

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
      const tab = await chrome.tabs.get(storedWindowId);
      if (tab && typeof tab.id === 'number') {
        return {
          success: true,
          open: true,
          windowId: tab.windowId,
          tabId: tab.id,
        };
      }
    } catch {
      await chrome.storage.local.remove(FLOATING_WINDOW_STORAGE_KEY);
    }
  }

  return { success: true, open: false };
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
  chrome.runtime.sendMessage(
    { type: 'VF_FLOATING_WINDOW_CHANGED', payload: status } satisfies ExtensionRuntimeMessage,
    () => { void chrome.runtime.lastError; }
  );
}

function openFloatingControlWindow(
  dashboardOrigin?: string,
  requestedTabId?: number
): Promise<FloatingWindowStatusResult> {
  return serializeFloatingPanelOperation(() =>
    openFloatingControlWindowNow(dashboardOrigin, requestedTabId)
  );
}

async function openFloatingControlWindowNow(
  dashboardOrigin?: string,
  requestedTabId?: number
): Promise<FloatingWindowStatusResult> {
  let targetTab: chrome.tabs.Tab | undefined;
  if (typeof requestedTabId === 'number') {
    try {
      targetTab = await chrome.tabs.get(requestedTabId);
    } catch {
      targetTab = undefined;
    }
  }
  if (!targetTab) {
    const active = await chrome.tabs.query({ active: true, windowType: 'normal', lastFocusedWindow: true });
    targetTab = active.find((tab) => !isVisualFlowDashboardUrl(tab.url));
    if (!targetTab) {
      const all = await chrome.tabs.query({ windowType: 'normal' });
      targetTab = all.find((tab) => isControllableWebUrl(tab.url));
    }
  }
  if (!targetTab || typeof targetTab.id !== 'number' || !isControllableWebUrl(targetTab.url)) {
    return { success: false, open: false, error: 'Open a regular webpage tab to use the VisualFlow camera controller.' };
  }
  const hasPermission = await chrome.permissions.contains({ origins: WEBSITE_ORIGINS });
  if (!hasPermission) {
    return { success: false, open: false, error: 'Grant Website Access to display the controller on this webpage.' };
  }
  const state = await readStoredState();
  let origin = 'https://visualflow.cv';
  try {
    origin = dashboardOrigin
      ? new URL(dashboardOrigin).origin
      : new URL(state.dashboardUrl).origin;
  } catch {
    origin = 'https://visualflow.cv';
  }
  const previous = await getFloatingWindowStatus();
  if (previous.open && typeof previous.tabId === 'number' && previous.tabId !== targetTab.id) {
    await hideFloatingPanelInTab(previous.tabId);
    await new Promise((resolve) => setTimeout(resolve, 120));
  }
  await chrome.storage.local.set({
    [FLOATING_ORIGIN_STORAGE_KEY]: origin,
    [FLOATING_WINDOW_STORAGE_KEY]: targetTab.id,
    [FLOATING_CONTROLLER_ENABLED_KEY]: true,
  });
  const status: FloatingWindowStatusResult = {
    success: true,
    open: true,
    windowId: targetTab.windowId,
    tabId: targetTab.id,
  };
  await broadcastFloatingWindowStatus(status);
  try {
    await showFloatingPanelInTab(targetTab.id, origin);
  } catch (error) {
    await chrome.storage.local.remove(FLOATING_WINDOW_STORAGE_KEY);
    await broadcastFloatingWindowStatus({ success: true, open: false });
    return { success: false, open: false, error: error instanceof Error ? error.message : 'Unable to show camera controller.' };
  }
  return status;
}

async function showFloatingPanelInTab(tabId: number, dashboardOrigin: string): Promise<void> {
  try {
    await chrome.tabs.sendMessage(tabId, { type: 'VF_FLOATING_PANEL_SHOW', dashboardOrigin });
  } catch {
    await chrome.scripting.executeScript({ target: { tabId }, files: ['content/content.js'] });
    await chrome.tabs.sendMessage(tabId, { type: 'VF_FLOATING_PANEL_SHOW', dashboardOrigin });
  }
  const state = await readStoredState();
  chrome.tabs.sendMessage(
    tabId,
    { type: 'VF_STATE_SYNC', payload: state } satisfies ExtensionRuntimeMessage,
    () => { void chrome.runtime.lastError; }
  );
}

function hideFloatingPanelInTab(tabId: number): Promise<void> {
  return new Promise((resolve) => {
    chrome.tabs.sendMessage(tabId, { type: 'VF_FLOATING_PANEL_HIDE' }, () => {
      void chrome.runtime.lastError;
      resolve();
    });
  });
}

chrome.action.onClicked.addListener((tab) => {
  void chrome.permissions.request({ origins: WEBSITE_ORIGINS }).then((granted) => {
    if (granted && typeof tab.id === 'number') {
      return openFloatingControlWindow(undefined, tab.id);
    }
    return undefined;
  }).catch(() => {});
});

async function closeFloatingControlWindow(): Promise<FloatingWindowStatusResult> {
  return serializeFloatingPanelOperation(closeFloatingControlWindowNow);
}

async function closeFloatingControlWindowNow(): Promise<FloatingWindowStatusResult> {
  stopPanelVoice();
  const existing = await getFloatingWindowStatus();
  await chrome.storage.local.set({ [FLOATING_CONTROLLER_ENABLED_KEY]: false });
  await chrome.storage.local.remove(FLOATING_WINDOW_STORAGE_KEY);

  if (existing.open && typeof existing.tabId === 'number') {
    await hideFloatingPanelInTab(existing.tabId);
  }

  const closedStatus: FloatingWindowStatusResult = {
    success: true,
    open: false,
  };
  await broadcastFloatingWindowStatus(closedStatus);
  return closedStatus;
}

chrome.tabs.onRemoved.addListener((closedTabId) => {
  void (async () => {
    const stored = await chrome.storage.local.get(FLOATING_WINDOW_STORAGE_KEY);
    if (stored[FLOATING_WINDOW_STORAGE_KEY] === closedTabId) {
      await chrome.storage.local.remove(FLOATING_WINDOW_STORAGE_KEY);
      const persistent = await chrome.storage.local.get([
        FLOATING_CONTROLLER_ENABLED_KEY,
        FLOATING_ORIGIN_STORAGE_KEY,
      ]);
      if (persistent[FLOATING_CONTROLLER_ENABLED_KEY] === true) {
        const active = (await chrome.tabs.query({
          active: true,
          windowType: 'normal',
          lastFocusedWindow: true,
        }))[0];
        if (typeof active?.id === 'number' && isControllableWebUrl(active.url) && !isVisualFlowDashboardUrl(active.url)) {
          const origin = await resolveFloatingOrigin(
            undefined,
            persistent[FLOATING_ORIGIN_STORAGE_KEY] as string | undefined
          );
          await openFloatingControlWindow(origin, active.id);
          return;
        }
      }
      await broadcastFloatingWindowStatus({ success: true, open: false });
    }
  })();
});

// Refocus floating window lightly when user requests or keep active tab broadcasts flowing
// Detect when the user switches browser tabs.
chrome.tabs.onActivated.addListener(({ tabId }) => {
  void broadcastActiveTabInfo();
  void reconcileFloatingController(tabId);
});

function reconcileFloatingController(tabId: number): Promise<void> {
  return serializeFloatingPanelOperation(async () => {
    const stored = await chrome.storage.local.get([
      FLOATING_CONTROLLER_ENABLED_KEY,
      FLOATING_WINDOW_STORAGE_KEY,
      FLOATING_ORIGIN_STORAGE_KEY,
    ]);
    if (stored[FLOATING_CONTROLLER_ENABLED_KEY] !== true) return;

    const tab = await chrome.tabs.get(tabId).catch(() => undefined);
    if (!tab) return;
    const ownerId = stored[FLOATING_WINDOW_STORAGE_KEY];
    if (typeof ownerId === 'number' && ownerId !== tabId) {
      await hideFloatingPanelInTab(ownerId);
      await chrome.storage.local.remove(FLOATING_WINDOW_STORAGE_KEY);
    }

    if (!isControllableWebUrl(tab.url) || isVisualFlowDashboardUrl(tab.url)) {
      if (ownerId === tabId) {
        await hideFloatingPanelInTab(tabId);
        await chrome.storage.local.remove(FLOATING_WINDOW_STORAGE_KEY);
      }
      await broadcastFloatingWindowStatus({ success: true, open: false });
      return;
    }

    const origin = await resolveFloatingOrigin(
    undefined,
    stored[FLOATING_ORIGIN_STORAGE_KEY] as string | undefined
  );
    await openFloatingControlWindowNow(origin, tabId);
  });
}

// Detect navigation and URL changes, and verify content script on newly loaded HTTP/HTTPS pages.
chrome.tabs.onUpdated.addListener((tabId, changeInfo, tab) => {
  if (
    tab.active && changeInfo.url &&
    (!isControllableWebUrl(changeInfo.url) || isVisualFlowDashboardUrl(changeInfo.url))
  ) {
    void reconcileFloatingController(tabId);
  }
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
      await syncTabState(tabId);
      const owner = await chrome.storage.local.get(FLOATING_CONTROLLER_ENABLED_KEY);
      if (owner[FLOATING_CONTROLLER_ENABLED_KEY] === true && tab.active) {
        await reconcileFloatingController(tabId);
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
    void chrome.tabs.query({ active: true, windowId }).then((tabs) => {
      if (typeof tabs[0]?.id === 'number') void reconcileFloatingController(tabs[0].id);
    });
  }
});

chrome.runtime.onConnect.addListener(connectVoice);

chrome.runtime.onMessage.addListener(
  (
    message: ExtensionRuntimeMessage,
    sender: chrome.runtime.MessageSender,
    sendResponse: (response: unknown) => void
  ) => {
    if (
      message?.type === 'VF_BROWSER_COMMAND' ||
      message?.type === 'VF_WEB_COMMAND' ||
      message?.type === 'VF_PHOTOS_SEARCH' ||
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
      void getFloatingWindowStatus().then((status) => {
        if (typeof status.tabId === 'number') {
          chrome.tabs.sendMessage(status.tabId, {
            type: 'VF_FLOATING_PANEL_MOVE',
            left: message.left,
            top: message.top,
          });
        }
        sendResponse(status);
      });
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
      const updateState = async () => {
        const current = await readStoredState();
        const changesControlState =
          (message.payload.controlsEnabled !== undefined &&
            message.payload.controlsEnabled !== current.controlsEnabled) ||
          (message.payload.isPaused !== undefined &&
            message.payload.isPaused !== current.isPaused);
        if (
          typeof message.payload.pauseEpoch === 'number' &&
          (message.payload.pauseEpoch < current.pauseEpoch ||
            (message.payload.pauseEpoch === current.pauseEpoch && changesControlState))
        ) {
          sendResponse(current);
          return;
        }
        const updated: ExtensionControlState = {
          ...current,
          ...message.payload,
          pauseEpoch: message.payload.pauseEpoch ?? current.pauseEpoch,
          inputs: {
            ...current.inputs,
            ...(message.payload.inputs ?? {}),
          },
        };

        await writeStoredState(updated);
        await broadcastStateToWebsiteTabs(updated);
        sendResponse(updated);
      };
      const queuedUpdate = controlStateWriteQueue.then(updateState, updateState);
      controlStateWriteQueue = queuedUpdate.then(() => undefined, () => undefined);
      void queuedUpdate.catch(() => sendResponse(undefined));
      return true;
    }

    return false;
  }
);
