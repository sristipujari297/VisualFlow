import {
  BrowserCommandPayload,
  BrowserCommandResult,
} from '../communication/messageTypes';

const DASHBOARD_URL_PREFIXES = [
  'https://visualflow-two.vercel.app',
  'https://visualflow.cv',
  'https://visual-flow-kappa.vercel.app',
  'http://localhost:5173',
  'http://127.0.0.1:5173',
  'http://localhost:3000',
  'http://127.0.0.1:3000',
];

function isVisualFlowDashboardUrl(url: string | undefined): boolean {
  if (!url) return false;
  return DASHBOARD_URL_PREFIXES.some((prefix) => url.startsWith(prefix));
}

function isControllableWebUrl(url: string | undefined): boolean {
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
    return true;
  } catch {
    return false;
  }
}

async function resolveCommandTab(
  senderTabId?: number,
  explicitTabId?: number
): Promise<chrome.tabs.Tab> {
  if (typeof explicitTabId === 'number') {
    const explicit = await chrome.tabs.get(explicitTabId);
    if (explicit && typeof explicit.id === 'number') {
      return explicit;
    }
  }

  const tabs = await chrome.tabs.query({
    active: true,
    windowType: 'normal',
    lastFocusedWindow: true,
  });

  let focusedTab = tabs[0];

  if (!focusedTab) {
    const normalActive = await chrome.tabs.query({
      active: true,
      windowType: 'normal',
    });
    focusedTab = normalActive[0];
  }

  if (
    focusedTab &&
    typeof focusedTab.id === 'number' &&
    focusedTab.id !== senderTabId &&
    !isVisualFlowDashboardUrl(focusedTab.url)
  ) {
    return focusedTab;
  }

  // When triggered from the VisualFlow Dashboard or Floating Control window,
  // target the most recently accessed non-dashboard tab in normal browser windows.
  const allWindowTabs = await chrome.tabs.query({ windowType: 'normal' });

  const externalTabs = allWindowTabs
    .filter(
      (candidate) =>
        typeof candidate.id === 'number' &&
        candidate.id !== senderTabId &&
        !isVisualFlowDashboardUrl(candidate.url)
    )
    .sort((a, b) => {
      const aActive = a.active ? 1 : 0;
      const bActive = b.active ? 1 : 0;
      const aAccessed =
        (a as chrome.tabs.Tab & { lastAccessed?: number }).lastAccessed ?? 0;
      const bAccessed =
        (b as chrome.tabs.Tab & { lastAccessed?: number }).lastAccessed ?? 0;
      if (bAccessed !== aAccessed) {
        return bAccessed - aAccessed;
      }
      return bActive - aActive;
    });

  const preferredControllable = externalTabs.find((candidate) =>
    isControllableWebUrl(candidate.url)
  );

  if (preferredControllable) {
    return preferredControllable;
  }

  if (externalTabs[0]) {
    return externalTabs[0];
  }

  throw new Error(
    'No target webpage tab open. Open an HTTP/HTTPS webpage in another Chrome tab.'
  );
}

async function getWindowTabs(windowId?: number): Promise<chrome.tabs.Tab[]> {
  const tabs = await chrome.tabs.query(
    typeof windowId === 'number'
      ? { windowId }
      : { windowType: 'normal', lastFocusedWindow: true }
  );

  return tabs
    .filter((tab) => typeof tab.id === 'number')
    .sort((a, b) => (a.index ?? 0) - (b.index ?? 0));
}

function isValidWebUrl(url: string): boolean {
  try {
    const parsed = new URL(url);
    return parsed.protocol === 'http:' || parsed.protocol === 'https:';
  } catch {
    return false;
  }
}

export async function executeBrowserCommand(
  command: BrowserCommandPayload,
  senderTabId?: number
): Promise<BrowserCommandResult> {
  try {
    const activeTab = await resolveCommandTab(senderTabId, command.tabId);
    const activeTabId = activeTab.id!;

    switch (command.type) {
      case 'GO_BACK':
        await chrome.tabs.goBack(activeTabId);
        return { success: true, command: command.type, tabId: activeTabId };

      case 'GO_FORWARD':
        await chrome.tabs.goForward(activeTabId);
        return { success: true, command: command.type, tabId: activeTabId };

      case 'RELOAD':
        await chrome.tabs.reload(activeTabId);
        return { success: true, command: command.type, tabId: activeTabId };

      case 'NEW_TAB': {
        const url = command.url?.trim();

        if (url && !isValidWebUrl(url)) {
          throw new Error('Only valid HTTP or HTTPS URLs are supported.');
        }

        const tab = await chrome.tabs.create({
          url: url || 'chrome://newtab/',
          active: true,
        });

        return { success: true, command: command.type, tabId: tab.id };
      }

      case 'CLOSE_TAB':
        await chrome.tabs.remove(activeTabId);
        return { success: true, command: command.type, tabId: activeTabId };

      case 'NEXT_TAB':
      case 'PREVIOUS_TAB': {
        const tabs = await getWindowTabs(activeTab.windowId);

        if (tabs.length < 2) {
          throw new Error('There are no other tabs to switch to.');
        }

        const currentIndex = tabs.findIndex((tab) => tab.id === activeTabId);
        const direction = command.type === 'NEXT_TAB' ? 1 : -1;
        const nextIndex = (currentIndex + direction + tabs.length) % tabs.length;
        const nextTab = tabs[nextIndex];

        await chrome.tabs.update(nextTab.id!, { active: true });

        return { success: true, command: command.type, tabId: nextTab.id };
      }

      case 'SWITCH_TAB': {
        if (typeof command.tabId !== 'number') {
          throw new Error('A valid tab ID is required.');
        }

        const targetTab = await chrome.tabs.get(command.tabId);

        await chrome.tabs.update(targetTab.id!, { active: true });

        if (typeof targetTab.windowId === 'number') {
          await chrome.windows.update(targetTab.windowId, { focused: true });
        }

        return { success: true, command: command.type, tabId: targetTab.id };
      }

      case 'MEDIA_PLAY':
      case 'MEDIA_PAUSE': {
        const shouldPlay = command.type === 'MEDIA_PLAY';
        await chrome.scripting.executeScript({
          target: { tabId: activeTabId },
          func: (play: boolean) => {
            const video = document.querySelector<HTMLVideoElement>('video');
            if (!video) return;
            if (play) {
              void video.play();
            } else {
              video.pause();
            }
          },
          args: [shouldPlay],
        });
        return {
          success: true,
          command: command.type,
          tabId: activeTabId,
        };
      }

      default:
        throw new Error('Unsupported browser command.');
    }
  } catch (error) {
    return {
      success: false,
      command: command.type,
      error: error instanceof Error ? error.message : 'Browser command failed.',
    };
  }
}
