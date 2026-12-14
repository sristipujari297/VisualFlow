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

export type ExtensionRuntimeMessage =
  | { type: 'VF_CHECK_CONNECTION' }
  | { type: 'VF_GET_STATE' }
  | { type: 'VF_UPDATE_STATE'; payload: Partial<ExtensionControlState> }
  | { type: 'VF_PING_BRIDGE' }
  | { type: 'VF_STATE_SYNC'; payload: ExtensionControlState };

export interface BridgePingResponse {
  ok: boolean;
  app: 'VisualFlow';
  url: string;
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
