
export interface InputMethodsState {
  handTracking: boolean;
  headTracking: boolean;
  voiceInput: boolean;
}

export interface ExtensionControlState {
  controlsEnabled: boolean;
  isPaused: boolean;
  inputs: InputMethodsState;
  dashboardUrl: string;
}

export interface ConnectionCheckResult {
  connected: boolean;
  tabId?: number;
  url?: string;
  error?: string;
}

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

export interface HudState {
  visible: boolean;
  gesture: string;
  lastAction: string;
  controlsEnabled: boolean;
  isPaused: boolean;
  handText?: string;
  targetTab?: string;
  frameDataUrl?: string;
}

export type ExtensionRuntimeMessage =
  | {
      type: 'VF_HUD_UPDATE';
      gesture?: string;
      lastAction?: string;
      paused?: boolean;
      handText?: string;
      targetTab?: string;
      frameDataUrl?: string;
    }
  | { type: 'VF_HUD_GET' }
  | { type: 'VF_HUD_STATE'; payload: HudState }
  | { type: 'VF_CHECK_CONNECTION' }
  | { type: 'VF_GET_STATE' }
  | { type: 'VF_UPDATE_STATE'; payload: Partial<ExtensionControlState> }
  | { type: 'VF_PING_BRIDGE' }
  | { type: 'VF_STATE_SYNC'; payload: ExtensionControlState }
  | { type: 'VF_BROWSER_COMMAND'; payload: BrowserCommandPayload }
  | { type: 'VF_GET_ACTIVE_TAB' }
  | ({ type: 'VF_PAGE_SCROLL'; payload?: PageScrollPayload } & Partial<PageScrollPayload>)
  | { type: 'VF_GET_CLICKABLE_ELEMENTS' }
  | { type: 'VF_CLICK_ELEMENT'; index: number }
  | { type: 'VF_CURSOR_MOVE'; normX: number; normY: number; visible: boolean }
  | { type: 'VF_CLICK_AT_POINT'; normX: number; normY: number }
  | { type: 'VF_REQUEST_WEBSITE_PERMISSION' }
  | { type: 'VF_OPEN_FLOATING_WINDOW'; dashboardOrigin?: string }
  | { type: 'VF_CLOSE_FLOATING_WINDOW' }
  | { type: 'VF_GET_FLOATING_WINDOW_STATUS' }
  | {
      type: 'VF_MOVE_FLOATING_WINDOW';
      left: number;
      top: number;
      windowId?: number;
    }
  | { type: 'VF_PING_CONTENT' }
  | { type: 'VF_ACTIVE_TAB_CHANGED'; payload: ActiveTabInfo }
  | { type: 'VF_FLOATING_WINDOW_CHANGED'; payload: FloatingWindowStatusResult };

export interface BridgePingResponse {
  ok: boolean;
  app: 'VisualFlow';
  url: string;
}


export interface ClickableElementSummary {
  tag: string;
  text: string;
  ariaLabel: string | null;
  title: string | null;
  href: string | null;
  type: string | null;
}

export interface GetClickableElementsResult {
  success: boolean;
  elements?: ClickableElementSummary[];
  error?: string;
}

export interface ClickElementResult {
  success: boolean;
  message?: string;
  element?: ClickableElementSummary;
  error?: string;
}

export type WebsiteBridgeRequest =
  | {
      source: 'VISUALFLOW_WEB';
      type: 'VF_BROWSER_COMMAND';
      requestId: string;
      payload: BrowserCommandPayload;
    }
  | {
      source: 'VISUALFLOW_WEB';
      type: 'VF_GET_ACTIVE_TAB';
      requestId: string;
    }
  | {
      source: 'VISUALFLOW_WEB';
      type: 'VF_GET_CLICKABLE_ELEMENTS';
      requestId: string;
    }
  | {
      source: 'VISUALFLOW_WEB';
      type: 'VF_PAGE_SCROLL';
      requestId: string;
      payload?: PageScrollPayload;
      command?: PageScrollCommand;
      amount?: number;
      smooth?: boolean;
    }
  | {
      source: 'VISUALFLOW_WEB';
      type: 'VF_UPDATE_STATE';
      requestId: string;
      payload: Partial<ExtensionControlState>;
    }
  | {
      source: 'VISUALFLOW_WEB';
      type: 'VF_HUD_UPDATE';
      requestId: string;
      gesture?: string;
      lastAction?: string;
      paused?: boolean;
      handText?: string;
      targetTab?: string;
      frameDataUrl?: string;
    }
  | {
      source: 'VISUALFLOW_WEB';
      type: 'VF_GET_STATE';
      requestId: string;
    }
  | {
      source: 'VISUALFLOW_WEB';
      type: 'VF_REQUEST_WEBSITE_PERMISSION';
      requestId: string;
    }
  | {
      source: 'VISUALFLOW_WEB';
      type: 'VF_OPEN_FLOATING_WINDOW';
      requestId: string;
      dashboardOrigin?: string;
    }
  | {
      source: 'VISUALFLOW_WEB';
      type: 'VF_CLOSE_FLOATING_WINDOW';
      requestId: string;
    }
  | {
      source: 'VISUALFLOW_WEB';
      type: 'VF_GET_FLOATING_WINDOW_STATUS';
      requestId: string;
    }
  | {
      source: 'VISUALFLOW_WEB';
      type: 'VF_MOVE_FLOATING_WINDOW';
      requestId: string;
      left: number;
      top: number;
    }
  | {
      source: 'VISUALFLOW_WEB';
      type: 'VF_CLICK_ELEMENT';
      requestId: string;
      index: number;
    }
  | {
      source: 'VISUALFLOW_WEB';
      type: 'VF_CURSOR_MOVE';
      requestId: string;
      normX: number;
      normY: number;
      visible: boolean;
    }
  | {
      source: 'VISUALFLOW_WEB';
      type: 'VF_CLICK_AT_POINT';
      requestId: string;
      normX: number;
      normY: number;
    };

export interface CursorMoveResult {
  success: boolean;
  x?: number;
  y?: number;
  target?: ClickableElementSummary;
  error?: string;
}

export interface FloatingWindowStatusResult {
  success: boolean;
  open: boolean;
  windowId?: number;
  tabId?: number;
  error?: string;
}

export interface WebsiteBridgeResponse {
  source: 'VISUALFLOW_EXTENSION';
  requestId: string;
  success: boolean;
  result?:
    | BrowserCommandResult
    | {
        success: boolean;
        tab: ActiveTabInfo;
      }
    | PageScrollResult
    | GetClickableElementsResult
    | ClickElementResult
    | CursorMoveResult
    | ExtensionControlState
    | { success: boolean; granted: boolean; error?: string }
    | FloatingWindowStatusResult;
  error?: string;
}


// Phase 4.3: Webpage scrolling commands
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


export const DEFAULT_DASHBOARD_URL = 'http://localhost:5173/web';
export const DEFAULT_SETTINGS_URL = 'http://localhost:5173/settings';

export const DEFAULT_CONTROL_STATE: ExtensionControlState = {
  controlsEnabled: true,
  isPaused: false,
  inputs: {
    handTracking: true,
    headTracking: true,
    voiceInput: true,
  },
  dashboardUrl: DEFAULT_DASHBOARD_URL,
};
