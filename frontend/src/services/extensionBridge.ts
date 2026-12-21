
import type { WebRequest, WebResult } from '../../../shared/types/webControl'

export type BrowserCommand =
  | 'GO_BACK'
  | 'GO_FORWARD'
  | 'RELOAD'
  | 'NEW_TAB'
  | 'CLOSE_TAB'
  | 'NEXT_TAB'
  | 'PREVIOUS_TAB'
  | 'SWITCH_TAB'
  | 'MEDIA_PLAY'
  | 'MEDIA_PAUSE';

export interface BrowserCommandPayload {
  type: BrowserCommand;
  tabId?: number;
  url?: string;
  index?: number;
}

export interface BrowserCommandResult {
  success: boolean;
  command: BrowserCommand;
  tabId?: number;
  error?: string;
}

export interface ActiveTabInfo {
  tabId: number;
  url?: string;
  title?: string;
  index?: number;
  windowId?: number;
  isControllable?: boolean;
  hasWebsitePermission?: boolean;
}

export type PageScrollCommand =
  | 'SCROLL_UP'
  | 'SCROLL_DOWN'
  | 'SCROLL_TO_TOP'
  | 'SCROLL_TO_BOTTOM';

export interface PageScrollPayload {
  command: PageScrollCommand;
  amount?: number;
  smooth?: boolean;
}

export interface PageScrollResult {
  success: boolean;
  command: PageScrollCommand;
  error?: string;
}

export interface ClickableElementInfo {
  tag: string;
  text: string;
  ariaLabel: string | null;
  title: string | null;
  href: string | null;
  type: string | null;
}

export interface GetClickableElementsResult {
  success: boolean;
  elements: ClickableElementInfo[];
  error?: string;
}

export interface ClickElementResult {
  success: boolean;
  message: string;
  element?: ClickableElementInfo;
  error?: string;
}

export interface RemoteCursorResult {
  success: boolean;
  x?: number;
  y?: number;
  target?: ClickableElementInfo;
  error?: string;
}

export interface ExtensionControlStateSnapshot {
  inputs?: { handTracking?: boolean; voiceInput?: boolean; headTracking?: boolean };
  controlsEnabled: boolean;
  isPaused: boolean;
  pauseEpoch: number;
}

export interface FloatingWindowStatus {
  success: boolean;
  open: boolean;
  windowId?: number;
  tabId?: number;
  error?: string;
}

type BridgeRequestType =
  | 'VF_WEB_COMMAND'
  | 'VF_BROWSER_COMMAND'
  | 'VF_PHOTOS_SEARCH'
  | 'VF_GET_ACTIVE_TAB'
  | 'VF_GET_CLICKABLE_ELEMENTS'
  | 'VF_PAGE_SCROLL'
  | 'VF_CLICK_ELEMENT'
  | 'VF_CURSOR_MOVE'
  | 'VF_CLICK_AT_POINT'
  | 'VF_GET_STATE'
  | 'VF_UPDATE_STATE'
  | 'VF_REQUEST_WEBSITE_PERMISSION'
  | 'VF_OPEN_FLOATING_WINDOW'
  | 'VF_CLOSE_FLOATING_WINDOW'
  | 'VF_GET_FLOATING_WINDOW_STATUS'
  | 'VF_MOVE_FLOATING_WINDOW'
  | 'VF_SET_HEAD_CALIBRATION'
  | 'VF_GET_HEAD_CALIBRATION'

interface BridgeResponse {
  source: 'VISUALFLOW_EXTENSION';
  requestId: string;
  success: boolean;
  result?:
    | WebResult
    | BrowserCommandResult
    | {
        success: boolean;
        tab: ActiveTabInfo;
      }
    | PageScrollResult
    | GetClickableElementsResult
    | ClickElementResult
    | RemoteCursorResult
    | ExtensionControlStateSnapshot
    | { success: boolean; granted: boolean; error?: string }
    | FloatingWindowStatus;
  error?: string;
}

const RESPONSE_TIMEOUT = 5000;
let cursorSequence = Date.now();
let lastCursorBridgeDiagnosticAt = 0;
let sharedPauseState: ExtensionControlStateSnapshot = {
  controlsEnabled: true,
  isPaused: false,
  pauseEpoch: 0,
};
let controlStateSyncQueue: Promise<unknown> = Promise.resolve();

export function setExtensionPauseState(
  state: Partial<ExtensionControlStateSnapshot>
): void {
  if (
    typeof state.pauseEpoch === 'number' &&
    state.pauseEpoch < sharedPauseState.pauseEpoch
  ) return;
  sharedPauseState = { ...sharedPauseState, ...state };
}

if (typeof window !== 'undefined') {
  window.addEventListener('visualflow:extension-state', (event) => {
    const state = (event as CustomEvent<Partial<ExtensionControlStateSnapshot>>).detail;
    if (state) setExtensionPauseState(state);
  });
}

let invalidatedRuntimeId: string | null = null;

function isBridgeInvalidated(): boolean {
  const status = document.documentElement.getAttribute('data-visualflow-extension');
  if (status === 'invalidated') {
    return true;
  }

  const currentRuntimeId = document.documentElement.getAttribute(
    'data-visualflow-runtime-id'
  );

  // Clear invalidation lock automatically once a fresh runtime bridge attaches or page refreshes
  if (invalidatedRuntimeId && currentRuntimeId && currentRuntimeId !== invalidatedRuntimeId) {
    invalidatedRuntimeId = null;
  }

  return invalidatedRuntimeId !== null && currentRuntimeId === invalidatedRuntimeId;
}

/**
 * Sends a request to the Chrome extension through websiteBridge.ts.
 */
function sendBridgeRequest(
  type: BridgeRequestType,
  extraFields?: Record<string, unknown>
): Promise<BridgeResponse> {
  return new Promise((resolve, reject) => {
    const extensionAttr = document.documentElement.getAttribute(
      'data-visualflow-extension'
    );

    if (extensionAttr === 'invalidated' || isBridgeInvalidated()) {
      reject(
        new Error(
          'Extension was reloaded. Please refresh the VisualFlow dashboard page to reconnect.'
        )
      );
      return;
    }

    const extensionInstalled = extensionAttr === 'installed';

    if (!extensionInstalled) {
      reject(
        new Error(
          'VisualFlow Chrome Extension is not installed or enabled. Load the extension and refresh this page.'
        )
      );
      return;
    }

    const requestId =
      typeof crypto.randomUUID === 'function'
        ? crypto.randomUUID()
        : `${Date.now()}-${Math.random().toString(36).slice(2)}`;

    const handleResponse = (event: MessageEvent) => {
      if (
        event.source !== window ||
        event.origin !== window.location.origin
      ) {
        return;
      }

      const response = event.data as Partial<BridgeResponse>;

      if (
        response?.source !== 'VISUALFLOW_EXTENSION' ||
        response.requestId !== requestId
      ) {
        return;
      }

      window.removeEventListener('message', handleResponse);
      window.clearTimeout(timeoutId);

      if (
        response.success === false &&
        typeof response.error === 'string' &&
        (response.error.toLowerCase().includes('context invalidated') ||
          response.error.toLowerCase().includes('extension was reloaded'))
      ) {
        invalidatedRuntimeId = document.documentElement.getAttribute(
          'data-visualflow-runtime-id'
        );
      } else if (response.success === true) {
        invalidatedRuntimeId = null;
      }

      resolve(response as BridgeResponse);
    };

    const timeoutId = window.setTimeout(() => {
      window.removeEventListener('message', handleResponse);
      reject(
        new Error(
          'Extension disconnected or did not respond. Reload the VisualFlow extension and refresh this page.'
        )
      );
    }, type === 'VF_PHOTOS_SEARCH' ? 22000 : RESPONSE_TIMEOUT);

    // Listen before sending to avoid missing a fast response.
    window.addEventListener('message', handleResponse);

    window.postMessage(
      {
        source: 'VISUALFLOW_WEB',
        type,
        requestId,
        ...(isActionRequestType(type) ? { pauseEpoch: sharedPauseState.pauseEpoch } : {}),
        ...(extraFields ?? {}),
      },
      window.location.origin
    );
  });
}

export async function sendWebCommand(payload: WebRequest): Promise<WebResult> {
  const response = await sendBridgeRequest('VF_WEB_COMMAND', { payload })
  const result = response.result
  if (!result || !('feedback' in result) || typeof result.feedback !== 'string' ||
      response.success !== result.success) {
    throw new Error(response.error || 'Web command unconfirmed. Reload the extension and refresh VisualFlow.')
  }
  return result
}

export async function submitPhotosSearch(query: string): Promise<void> {
  const response = await sendBridgeRequest('VF_PHOTOS_SEARCH', { query });
  if (!response.success || !response.result || !('submitted' in response.result) ||
      response.result.submitted !== true) {
    throw new Error(response.error || 'Could not confirm Google Photos submission.');
  }
}

function isActionRequestType(type: BridgeRequestType): boolean {
  return (
    type === 'VF_WEB_COMMAND' ||
    type === 'VF_BROWSER_COMMAND' ||
    type === 'VF_PAGE_SCROLL' ||
    type === 'VF_CLICK_ELEMENT' ||
    type === 'VF_CURSOR_MOVE' ||
    type === 'VF_CLICK_AT_POINT'
  );
}

/**
 * Executes a browser command through the Chrome extension.
 */
export async function executeBrowserCommand(
  payload: BrowserCommandPayload
): Promise<BrowserCommandResult> {
  const response = await sendBridgeRequest(
    'VF_BROWSER_COMMAND',
    { payload }
  );

  if (!response.success) {
    throw new Error(
      response.error || 'Browser command failed.'
    );
  }

  const result = response.result as BrowserCommandResult | undefined;

  if (!result || typeof result.command !== 'string') {
    throw new Error('Invalid browser command response.');
  }
  if (result.success !== true) {
    throw new Error(result.error || `${payload.type} did not execute.`);
  }

  return result;
}

/**
 * Retrieves information about the active Chrome tab.
 */
export async function getActiveTab(): Promise<ActiveTabInfo> {
  const response = await sendBridgeRequest('VF_GET_ACTIVE_TAB');

  if (!response.success) {
    throw new Error(
      response.error || 'Unable to retrieve active tab.'
    );
  }

  const result = response.result;

  if (
    !result ||
    !('tab' in result) ||
    typeof result.tab?.tabId !== 'number'
  ) {
    throw new Error('Invalid active tab response.');
  }

  return result.tab;
}

/**
 * Fetches all visible clickable elements on the target webpage tab.
 */
export async function getClickableElements(): Promise<ClickableElementInfo[]> {
  const response = await sendBridgeRequest('VF_GET_CLICKABLE_ELEMENTS');

  if (!response.success) {
    throw new Error(
      response.error || 'Unable to inspect clickable elements on the webpage.'
    );
  }

  const result = response.result as GetClickableElementsResult | undefined;

  if (!result || !Array.isArray(result.elements)) {
    throw new Error('Invalid clickable elements response.');
  }

  return result.elements;
}

/**
 * Scrolls the target webpage tab up, down, to top, or to bottom.
 */
export async function scrollWebpage(
  payload: PageScrollPayload
): Promise<PageScrollResult> {
  const response = await sendBridgeRequest('VF_PAGE_SCROLL', {
    payload,
  });

  if (!response.success) {
    throw new Error(response.error || 'Webpage scroll command failed.');
  }

  const result = response.result as PageScrollResult | undefined;

  if (!result || result.success !== true) {
    throw new Error(result?.error || 'Webpage scroll command failed.');
  }

  return result;
}

/**
 * Clicks a detected clickable element on the target webpage tab by index.
 */
export async function clickWebpageElement(
  index: number
): Promise<ClickElementResult> {
  const response = await sendBridgeRequest('VF_CLICK_ELEMENT', {
    index,
  });

  if (!response.success) {
    throw new Error(response.error || 'Clicking webpage element failed.');
  }

  const result = response.result as ClickElementResult | undefined;

  if (!result || result.success !== true) {
    throw new Error(
      result?.message || result?.error || 'Clicking webpage element failed.'
    );
  }

  return result;
}

/**
 * Moves or hides the remote virtual cursor on the target webpage tab.
 */
export async function moveWebpageCursor(
  normX: number,
  normY: number,
  visible: boolean
): Promise<RemoteCursorResult> {
  const logCursorBridge = (message: string, details: Record<string, unknown>) => {
    const now = Date.now();
    if (now - lastCursorBridgeDiagnosticAt < 1000) return;
    lastCursorBridgeDiagnosticAt = now;
    console.debug(`[VisualFlow cursor bridge] ${message}`, details);
  };
  // A hide is a safety signal and must still reach the page after pause state flips.
  if (visible && (!sharedPauseState.controlsEnabled || sharedPauseState.isPaused)) {
    logCursorBridge('blocked by shared pause state', {
      controlsEnabled: sharedPauseState.controlsEnabled,
      isPaused: sharedPauseState.isPaused,
      pauseEpoch: sharedPauseState.pauseEpoch,
    });
    return { success: false, error: 'VisualFlow controls are paused.' };
  }
  const extensionAttr = document.documentElement.getAttribute(
    'data-visualflow-extension'
  );
  if (extensionAttr !== 'installed' || isBridgeInvalidated()) {
    logCursorBridge('blocked because extension bridge is unavailable', {
      extensionAttr,
      invalidated: isBridgeInvalidated(),
      page: window.location.href,
    });
    throw new Error('VisualFlow Chrome Extension is not connected.');
  }

  const requestId =
    typeof crypto.randomUUID === 'function'
      ? crypto.randomUUID()
      : `${Date.now()}-${Math.random().toString(36).slice(2)}`;
  window.postMessage(
    {
      source: 'VISUALFLOW_WEB',
      type: 'VF_CURSOR_MOVE',
      requestId,
      normX,
      normY,
      visible,
      sequence: ++cursorSequence,
      pauseEpoch: sharedPauseState.pauseEpoch,
    },
    window.location.origin
  );
  logCursorBridge('cursor message posted to extension bridge', {
    normX,
    normY,
    visible,
    sequence: cursorSequence,
    pauseEpoch: sharedPauseState.pauseEpoch,
    page: window.location.href,
    origin: window.location.origin,
  });

  // Cursor motion is latest-frame-wins; it must not wait for a round-trip acknowledgement.
  return { success: true };
}

/**
 * Clicks the element at normalized viewport coordinates (0..1) on the target webpage tab.
 */
export async function clickWebpageAtPoint(
  normX: number,
  normY: number
): Promise<ClickElementResult> {
  const response = await sendBridgeRequest('VF_CLICK_AT_POINT', {
    normX,
    normY,
  });

  if (!response.success) {
    throw new Error(response.error || 'Clicking pointed webpage element failed.');
  }

  const result = response.result as ClickElementResult | undefined;
  if (!result || result.success !== true) {
    throw new Error(
      result?.message || result?.error || 'No clickable element at pointed position.'
    );
  }

  return result;
}

/**
 * Reads the persisted extension control state (controlsEnabled, isPaused).
 */
export async function getExtensionControlState(): Promise<ExtensionControlStateSnapshot> {
  const response = await sendBridgeRequest('VF_GET_STATE');
  if (!response.success || !response.result || !('controlsEnabled' in response.result)) {
    throw new Error(response.error || 'Unable to read extension control state.');
  }
  const state = response.result as ExtensionControlStateSnapshot;
  setExtensionPauseState(state);
  return state;
}

/**
 * Updates the persisted extension control state so dashboard toggles stay in sync with the popup.
 */
export async function syncExtensionControlState(
  patch: Partial<ExtensionControlStateSnapshot>
): Promise<ExtensionControlStateSnapshot> {
  const operation = async (): Promise<ExtensionControlStateSnapshot> => {
    const currentResponse = await sendBridgeRequest('VF_GET_STATE');
    if (!currentResponse.success || !currentResponse.result || !('controlsEnabled' in currentResponse.result)) {
      throw new Error(currentResponse.error || 'Unable to read extension control state.');
    }

    let current = currentResponse.result as ExtensionControlStateSnapshot;
    for (let attempt = 0; attempt < 3; attempt += 1) {
      const next = {
        pauseEpoch:
          current.pauseEpoch +
          (patch.isPaused !== undefined && patch.isPaused !== current.isPaused ||
          patch.controlsEnabled !== undefined && patch.controlsEnabled !== current.controlsEnabled
            ? 1
            : 0),
      };
      const response = await sendBridgeRequest('VF_UPDATE_STATE', {
        payload: { ...patch, ...next },
      });
      if (!response.success || !response.result || !('controlsEnabled' in response.result)) {
        throw new Error(response.error || 'Unable to update extension control state.');
      }

      current = response.result as ExtensionControlStateSnapshot;
      const patchApplied =
        (patch.controlsEnabled === undefined || current.controlsEnabled === patch.controlsEnabled) &&
        (patch.isPaused === undefined || current.isPaused === patch.isPaused);
      if (patchApplied) {
        setExtensionPauseState(current);
        return current;
      }
    }
    setExtensionPauseState(current);
    throw new Error('Extension control state changed while applying the update.');
  };

  const queued = controlStateSyncQueue.then(operation, operation);
  controlStateSyncQueue = queued.then(() => undefined, () => undefined);
  return queued;
}

/**
 * Requests optional HTTP/HTTPS website access through Chrome's permission prompt.
 */
export async function requestWebsitePermission(): Promise<boolean> {
  const response = await sendBridgeRequest('VF_REQUEST_WEBSITE_PERMISSION');
  const result = response.result as
    | { success: boolean; granted: boolean; error?: string }
    | undefined;

  if (!response.success || !result?.granted) {
    throw new Error(
      response.error ||
        result?.error ||
        'Click the VisualFlow extension icon in the Chrome toolbar and select "Enable Website Access".'
    );
  }
  return true;
}

/**
 * Opens or focuses the persistent floating Chrome extension control window.
 */
export async function openFloatingWindow(): Promise<FloatingWindowStatus> {
  const response = await sendBridgeRequest('VF_OPEN_FLOATING_WINDOW', {
    dashboardOrigin: window.location.origin,
  });
  const result = response.result as FloatingWindowStatus | undefined;
  if (!response.success || !result?.open) {
    throw new Error(
      response.error || result?.error || 'Unable to open floating control window.'
    );
  }
  return result;
}

/**
 * Closes the persistent floating Chrome extension control window.
 */
export async function closeFloatingWindow(): Promise<FloatingWindowStatus> {
  const response = await sendBridgeRequest('VF_CLOSE_FLOATING_WINDOW');
  return (
    (response.result as FloatingWindowStatus | undefined) ?? {
      success: true,
      open: false,
    }
  );
}

/**
 * Queries whether the persistent floating control window is currently open.
 */
export async function getFloatingWindowStatus(): Promise<FloatingWindowStatus> {
  const response = await sendBridgeRequest('VF_GET_FLOATING_WINDOW_STATUS');
  return (
    (response.result as FloatingWindowStatus | undefined) ?? {
      success: false,
      open: false,
    }
  );
}

/**
 * Moves the persistent floating control window on screen when dragged by its header.
 */
export async function moveFloatingWindow(
  left: number,
  top: number
): Promise<void> {
  await sendBridgeRequest('VF_MOVE_FLOATING_WINDOW', {
    left: Math.round(left),
    top: Math.round(top),
  });
}

/**
 * Checks whether the extension bridge is present.
 */
export function isExtensionBridgeAvailable(): boolean {
  return (
    document.documentElement.getAttribute(
      'data-visualflow-extension'
    ) === 'installed'
  );
}

export interface HeadCalibrationBridgePayload {
  enabled: boolean;
  neutralAngles?: { yaw: number; pitch: number; roll: number };
  config?: {
    neutralDeadZone?: number;
    holdDurationMs?: number;
    cooldownMs?: number;
    perGestureThresholds?: {
      turnLeft?: number;
      turnRight?: number;
      lookUp?: number;
      lookDown?: number;
      tiltLeft?: number;
      tiltRight?: number;
    };
    enabledGestures?: Record<string, boolean>;
  };
}

export async function publishHeadCalibration(
  payload: HeadCalibrationBridgePayload | null
): Promise<void> {
  if (typeof window === 'undefined') return;
  console.log('[Head Calibration] Calibration publishing request sent', {
    enabled: Boolean(payload?.enabled),
  });
  try {
    await sendBridgeRequest('VF_SET_HEAD_CALIBRATION', { payload });
    console.log('[Head Calibration] Storage write acknowledged');
  } catch (err) {
    console.error('[Head Calibration] Failed to publish calibration:', err);
  }
}

export async function requestHeadCalibration(): Promise<HeadCalibrationBridgePayload | null> {
  if (typeof window === 'undefined') return null;
  try {
    const res = await sendBridgeRequest('VF_GET_HEAD_CALIBRATION');
    console.log('[Head Calibration] Calibration retrieval acknowledged');
    return ((res as { result?: HeadCalibrationBridgePayload }).result) ?? null;
  } catch (err) {
    console.error('[Head Calibration] Failed to retrieve calibration:', err);
    return null;
  }
}
