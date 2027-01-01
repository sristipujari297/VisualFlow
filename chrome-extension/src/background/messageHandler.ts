
import { handleWebCommand } from './webCommands';
import { searchPhotos } from './photosSearch';
import {
  ActiveTabInfo,
  DEFAULT_CONTROL_STATE,
  ExtensionRuntimeMessage,
  PageScrollResult,
} from '../communication/messageTypes';

import { executeBrowserCommand } from './tabManager';

const DASHBOARD_URL_PREFIXES = [
  'https://visualflow-two.vercel.app',
  'https://visualflow.cv',
  'https://visual-flow-kappa.vercel.app',
  'http://localhost:5173',
  'http://127.0.0.1:5173',
  'http://localhost:3000',
  'http://127.0.0.1:3000',
];

const RESTRICTED_WEB_HOSTS = [
  'chromewebstore.google.com',
  'chrome.google.com',
];
const CONTROL_STATE_STORAGE_KEY = 'visualflow_extension_state';

async function getActionStateCheck(message: ExtensionRuntimeMessage): Promise<{
  allowed: boolean;
  state: typeof DEFAULT_CONTROL_STATE;
}> {
  const stored = await chrome.storage.local.get(CONTROL_STATE_STORAGE_KEY);
  const state = {
    ...DEFAULT_CONTROL_STATE,
    ...(stored[CONTROL_STATE_STORAGE_KEY] as Partial<typeof DEFAULT_CONTROL_STATE> | undefined),
  };
  const actionTypes = [
    'VF_WEB_COMMAND',
    'VF_BROWSER_COMMAND',
    'VF_PAGE_SCROLL',
    'VF_CLICK_ELEMENT',
    'VF_CURSOR_MOVE',
    'VF_CLICK_AT_POINT',
  ];
  if (!actionTypes.includes(message.type)) return { allowed: true, state };
  const pauseEpoch = 'pauseEpoch' in message ? message.pauseEpoch : undefined;
  return {
    allowed: state.controlsEnabled && !state.isPaused &&
      typeof pauseEpoch === 'number' && pauseEpoch === state.pauseEpoch,
    state,
  };
}

const cursorLogTimes: Record<string, number> = {};
function shouldLogActionStage(type: string, stage: string): boolean {
  if (type !== 'VF_CURSOR_MOVE') return true;
  const now = Date.now();
  const key = `${type}:${stage}`;
  if (now - (cursorLogTimes[key] ?? 0) < 1000) return false;
  cursorLogTimes[key] = now;
  return true;
}

export function isVisualFlowDashboardUrl(url: string | undefined): boolean {
  if (!url) return false;
  return DASHBOARD_URL_PREFIXES.some((prefix) => url.startsWith(prefix));
}

export function isControllableWebUrl(url: string | undefined): boolean {
  if (!url) return false;
  try {
    const parsed = new URL(url);
    if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') {
      return false;
    }
    if (
      parsed.hostname === 'chromewebstore.google.com' ||
      (parsed.hostname === 'chrome.google.com' &&
        parsed.pathname.startsWith('/webstore'))
    ) {
      return false;
    }
    return !RESTRICTED_WEB_HOSTS.includes(parsed.hostname) ||
      (parsed.hostname === 'chrome.google.com' &&
        !parsed.pathname.startsWith('/webstore'));
  } catch {
    return false;
  }
}

export function describeUnsupportedUrl(url: string | undefined): string {
  if (!url) {
    return 'Active tab URL cannot be accessed. Open a standard HTTP/HTTPS webpage (or grant Website Access in the VisualFlow popup).';
  }
  if (
    url.includes('chromewebstore.google.com') ||
    url.includes('chrome.google.com/webstore')
  ) {
    return 'Chrome Web Store pages cannot be controlled by browser extensions due to Chrome security restrictions.';
  }
  if (
    url.startsWith('chrome://') ||
    url.startsWith('edge://') ||
    url.startsWith('about:') ||
    url.startsWith('chrome-extension://') ||
    url.startsWith('view-source:')
  ) {
    return `Browser internal pages (${url.split('/')[0]}//) cannot be controlled. Switch to a standard HTTP/HTTPS webpage tab.`;
  }
  return 'This page cannot be controlled. Switch to a standard HTTP/HTTPS webpage tab.';
}

function sortTargetTabs(tabs: Array<chrome.tabs.Tab & { id: number }>): void {
  tabs.sort((a, b) => {
    const aActiveScore = a.active ? 1 : 0;
    const bActiveScore = b.active ? 1 : 0;
    const aAccessed = (a as chrome.tabs.Tab & { lastAccessed?: number }).lastAccessed ?? 0;
    const bAccessed = (b as chrome.tabs.Tab & { lastAccessed?: number }).lastAccessed ?? 0;
    if (bAccessed !== aAccessed) {
      return bAccessed - aAccessed;
    }
    if (bActiveScore !== aActiveScore) {
      return bActiveScore - aActiveScore;
    }
    return (b.index ?? 0) - (a.index ?? 0);
  });
}

async function resolveTargetWebTab(
  senderTabId: number | undefined
): Promise<chrome.tabs.Tab & { id: number }> {
  const hasAccess = await chrome.permissions.contains({
    origins: ['http://*/*', 'https://*/*'],
  });

  const activeFocusedTabs = await chrome.tabs.query({
    active: true,
    windowType: 'normal',
    lastFocusedWindow: true,
  });

  let focusedTab = activeFocusedTabs[0];

  if (!focusedTab) {
    const normalActiveTabs = await chrome.tabs.query({
      active: true,
      windowType: 'normal',
    });
    focusedTab = normalActiveTabs[0];
  }

  if (
    focusedTab &&
    typeof focusedTab.id === 'number' &&
    focusedTab.id !== senderTabId &&
    !isVisualFlowDashboardUrl(focusedTab.url)
  ) {
    if (!isControllableWebUrl(focusedTab.url)) {
      throw new Error(describeUnsupportedUrl(focusedTab.url));
    }
    if (!hasAccess) {
      throw new Error(
        'Website access permission is required. Click "Grant Website Access" on the dashboard or "Enable Website Access" in the VisualFlow extension popup.'
      );
    }
    return focusedTab as chrome.tabs.Tab & { id: number };
  }

  // When the command is triggered while the VisualFlow Dashboard or Floating Control window is focused,
  // target the most recently active non-dashboard tab in normal browser windows.
  const allWindowTabs = await chrome.tabs.query({ windowType: 'normal' });
  const nonDashboardTabs = allWindowTabs.filter(
    (tab): tab is chrome.tabs.Tab & { id: number } =>
      typeof tab.id === 'number' &&
      tab.id !== senderTabId &&
      !isVisualFlowDashboardUrl(tab.url)
  );

  sortTargetTabs(nonDashboardTabs);

  const controllableTabs = nonDashboardTabs.filter((tab) =>
    isControllableWebUrl(tab.url)
  );
  const targetTab = controllableTabs[0];

  if (!targetTab) {
    if (nonDashboardTabs[0]) {
      throw new Error(describeUnsupportedUrl(nonDashboardTabs[0].url));
    }
    if (!hasAccess) {
      throw new Error(
        'Website access permission is required. Click "Grant Website Access" on the dashboard or "Enable Website Access" in the VisualFlow extension popup.'
      );
    }
    throw new Error(
      'No target webpage tab open. Open an HTTP/HTTPS webpage in another Chrome tab.'
    );
  }

  if (!hasAccess) {
    throw new Error(
      'Website access permission is required. Click "Grant Website Access" on the dashboard or "Enable Website Access" in the VisualFlow extension popup.'
    );
  }

  return targetTab;
}

function sendTabMessageOnce<T>(tabId: number, message: ExtensionRuntimeMessage): Promise<T> {
  return new Promise<T>((resolve, reject) => {
    chrome.tabs.sendMessage(tabId, message, (result?: T) => {
      if (chrome.runtime.lastError) {
        reject(new Error(chrome.runtime.lastError.message || 'Could not establish connection.'));
        return;
      }

      if (result === undefined) {
        reject(new Error('The webpage did not respond.'));
        return;
      }

      resolve(result);
    });
  });
}

async function sendMessageToActiveTabWithAutoInject<T>(
  message: ExtensionRuntimeMessage,
  senderTabId: number | undefined
): Promise<T> {
  const tab = await resolveTargetWebTab(senderTabId);
  if (shouldLogActionStage(message.type, 'forward')) {
    console.debug('[VisualFlow background] forwarding action', {
      type: message.type,
      tabId: tab.id,
      url: tab.url,
    });
  }

  try {
    const result = await sendTabMessageOnce<T>(tab.id, message);
    if (shouldLogActionStage(message.type, 'response')) {
      console.debug('[VisualFlow background] content response', { type: message.type, tabId: tab.id, result });
    }
    return result;
  } catch (error) {
    if (shouldLogActionStage(message.type, 'delivery-error')) {
      console.warn('[VisualFlow background] content delivery failed; injecting script', {
        type: message.type,
        tabId: tab.id,
        error: error instanceof Error ? error.message : error,
      });
    }
    const hasAccess = await chrome.permissions.contains({
      origins: ['http://*/*', 'https://*/*'],
    });
    if (!hasAccess) {
      throw new Error(
        'Website access permission is required. Click "Grant Website Access" on the dashboard or "Enable Website Access" in the VisualFlow extension popup.'
      );
    }

    try {
      await chrome.scripting.executeScript({
        target: { tabId: tab.id },
        files: ['content/content.js'],
      });
    } catch {
      throw new Error(describeUnsupportedUrl(tab.url));
    }

    return await sendTabMessageOnce<T>(tab.id, message);
  }
}

/**
 * Handles messages received by the background service worker.
 */
export async function handleRuntimeMessage(
  message: ExtensionRuntimeMessage,
  sender: chrome.runtime.MessageSender
): Promise<unknown> {
  try {
    // Ignore messages not originating from this extension.
    if (sender.id !== chrome.runtime.id) {
      return {
        success: false,
        error: 'Unauthorized message sender.',
      };
    }

    const actionState = await getActionStateCheck(message);
    if (!actionState.allowed) {
      if (message.type === 'VF_CURSOR_MOVE' && message.visible === false) {
        // Hide notifications are safe to pass even if a pause update overtook them.
      } else {
        if (shouldLogActionStage(message.type, 'state-rejected')) {
          console.warn('[VisualFlow background] cursor/action rejected by pause epoch', {
            type: message.type,
            visible: message.type === 'VF_CURSOR_MOVE' ? message.visible : undefined,
            pauseEpoch: 'pauseEpoch' in message ? message.pauseEpoch : undefined,
            storedPauseEpoch: actionState.state.pauseEpoch,
            storedPaused: actionState.state.isPaused,
            storedControlsEnabled: actionState.state.controlsEnabled,
            senderUrl: sender.url,
            senderTabId: sender.tab?.id,
          });
        }
        return { success: false, error: 'VisualFlow is paused or this action is stale.' };
      }
    }

    // The compact controller runs in a same-page iframe, so its host tab is the action target.
    const senderTabId = (message as { panelTargetActiveTab?: boolean }).panelTargetActiveTab || sender.url?.includes('/floating-control')
      ? undefined
      : sender.tab?.id;
    if (message.type === 'VF_CURSOR_MOVE' && shouldLogActionStage(message.type, 'sender-routing')) {
      console.debug('[VisualFlow background] cursor sender routing', {
        senderUrl: sender.url,
        senderTabId: sender.tab?.id,
        resolvedSenderTabId: senderTabId,
        panelTargetActiveTab: Boolean((message as { panelTargetActiveTab?: boolean }).panelTargetActiveTab),
        sequence: message.sequence,
      });
    }
    if (message.type === 'VF_BROWSER_COMMAND') {
      console.debug('[VisualFlow background] browser command', {
        command: message.payload.type,
        senderTabId,
        panelTargetActiveTab: Boolean((message as { panelTargetActiveTab?: boolean }).panelTargetActiveTab),
      });
    }

    switch (message.type) {
      case 'VF_BROWSER_COMMAND': {
        return await executeBrowserCommand(message.payload, senderTabId);
      }

      case 'VF_WEB_COMMAND':
        return await handleWebCommand(message, sender, isControllableWebUrl, sendTabMessageOnce);
      case 'VF_PHOTOS_SEARCH':
        if (actionState.state.isPaused || !actionState.state.controlsEnabled) {
          return { success: false, error: 'VisualFlow is paused. Resume controls to search.' };
        }
        return await searchPhotos(message, sender);
      case 'VF_GET_ACTIVE_TAB': {
        const hasWebsitePermission = await chrome.permissions.contains({
          origins: ['http://*/*', 'https://*/*'],
        });

        const tabs = await chrome.tabs.query({
          active: true,
          windowType: 'normal',
          lastFocusedWindow: true,
        });

        let tab = tabs[0];

        if (!tab) {
          const normalActive = await chrome.tabs.query({
            active: true,
            windowType: 'normal',
          });
          tab = normalActive[0];
        }

        if (
          tab &&
          (tab.id === senderTabId || isVisualFlowDashboardUrl(tab.url))
        ) {
          const allWindowTabs = await chrome.tabs.query({ windowType: 'normal' });
          const externalTabs = allWindowTabs.filter(
            (candidate): candidate is chrome.tabs.Tab & { id: number } =>
              typeof candidate.id === 'number' &&
              candidate.id !== senderTabId &&
              !isVisualFlowDashboardUrl(candidate.url)
          );
          sortTargetTabs(externalTabs);

          const preferredControllable = externalTabs.find((candidate) =>
            isControllableWebUrl(candidate.url)
          );
          tab = preferredControllable ?? externalTabs[0];
        }

        if (!tab || typeof tab.id !== 'number') {
          return {
            success: true,
            tab: {
              tabId: -1,
              title: 'No target webpage open',
              isControllable: false,
              hasWebsitePermission,
            } satisfies ActiveTabInfo,
          };
        }

        const activeTab: ActiveTabInfo = {
          tabId: tab.id,
          url: tab.url,
          title: tab.title,
          index: tab.index,
          windowId: tab.windowId,
          isControllable: isControllableWebUrl(tab.url),
          hasWebsitePermission,
        };

        return {
          success: true,
          tab: activeTab,
        };
      }

      case 'VF_PAGE_SCROLL': {
        return await sendMessageToActiveTabWithAutoInject<PageScrollResult>(
          message,
          senderTabId
        );
      }

      case 'VF_GET_CLICKABLE_ELEMENTS':
      case 'VF_CLICK_ELEMENT':
      case 'VF_CURSOR_MOVE':
      case 'VF_CLICK_AT_POINT': {
        return await sendMessageToActiveTabWithAutoInject(
          message,
          senderTabId
        );
      }

      default:
        return undefined;
    }
  } catch (error) {
    return {
      success: false,
      error:
        error instanceof Error
          ? error.message
          : 'An unexpected background error occurred.',
    };
  }
}
