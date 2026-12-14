import {
  BridgePingResponse,
  ExtensionControlState,
  ExtensionRuntimeMessage,
} from './messageTypes';

/**
 * Content script injected on the VisualFlow web application origin.
 * Responds to live bridge pings from the extension popup / background worker
 * and dispatches state sync custom events to the VisualFlow web page.
 */
(() => {
  const isVisualFlowDocument = (): boolean => {
    const titleMatches = document.title.toLowerCase().includes('visualflow');
    const rootElement = document.getElementById('root');
    return Boolean(rootElement) || titleMatches;
  };

  if (typeof chrome !== 'undefined' && chrome.runtime?.onMessage) {
    chrome.runtime.onMessage.addListener(
      (
        message: ExtensionRuntimeMessage,
        _sender: chrome.runtime.MessageSender,
        sendResponse: (response: BridgePingResponse | { received: boolean }) => void
      ) => {
        if (message?.type === 'VF_PING_BRIDGE') {
          sendResponse({
            ok: isVisualFlowDocument(),
            app: 'VisualFlow',
            url: window.location.href,
          });
          return true;
        }

        if (message?.type === 'VF_STATE_SYNC') {
          const state: ExtensionControlState = message.payload;
          window.dispatchEvent(
            new CustomEvent('visualflow:extension-state', { detail: state })
          );
          sendResponse({ received: true });
          return true;
        }

        return false;
      }
    );
  }

  // Announce extension presence on the page DOM for VisualFlow Web Navigator integration
  document.documentElement.setAttribute('data-visualflow-extension', 'installed');
})();
