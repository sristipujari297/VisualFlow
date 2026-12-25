
import { installVoiceBridge } from './overlayVoice';
import { controllerOrigin, validWebRequest } from '../../../shared/types/webControl';
import {
  ActiveTabInfo,
  BridgePingResponse,
  ExtensionControlState,
  ExtensionRuntimeMessage,
  WebsiteBridgeRequest,
  WebsiteBridgeResponse,
} from './messageTypes';

/**
 * Content script injected on the VisualFlow web application origin.
 * Handles communication between the VisualFlow webpage and extension.
 */
(() => {
  const isRuntimeContextValid = (): boolean => {
    try {
      return typeof chrome !== 'undefined' && Boolean(chrome.runtime?.id);
    } catch {
      return false;
    }
  };

  if (!isRuntimeContextValid()) {
    return;
  }

  const activeRuntimeId = chrome.runtime.id;
  const bridgeWindow = window as typeof window & {
    __visualFlowBridgeRuntimeId?: string;
  };

  // Prevent duplicate listeners within the same active runtime while allowing
  // a newly injected bridge after extension reload to supersede an orphaned one.
  if (bridgeWindow.__visualFlowBridgeRuntimeId === activeRuntimeId) {
    return;
  }
  bridgeWindow.__visualFlowBridgeRuntimeId = activeRuntimeId;
  installVoiceBridge();

  const isVisualFlowDocument = (): boolean => {
    const titleMatches = document.title.toLowerCase().includes('visualflow');
    const rootElement = document.getElementById('root');
    return Boolean(rootElement) || titleMatches;
  };

  let bridgeInvalidated = false;
  let lastCursorRequestLogAt = 0;
  let lastCursorResponseLogAt = 0;

  const handleWindowMessage = (event: MessageEvent) => {
    if (bridgeInvalidated) {
      window.removeEventListener('message', handleWindowMessage);
      return;
    }

    // Validate message origin and source.
    if (
      event.source !== window ||
      event.origin !== window.location.origin ||
      !isVisualFlowDocument()
    ) {
      return;
    }

    const request = event.data as WebsiteBridgeRequest;
    if (!request || typeof request !== 'object') return;
    const actionPauseEpoch = 'pauseEpoch' in request ? request.pauseEpoch : undefined;

    // Validate the incoming request.
    if (
      !request ||
      request.source !== 'VISUALFLOW_WEB' ||
      typeof request.requestId !== 'string' ||
      request.requestId.length === 0 ||
      request.requestId.length > 128
    ) {
      return;
    }

    // If the extension was reloaded/disabled, detach this stale listener cleanly
    // instead of throwing "Uncaught Error: Extension context invalidated".
    if (!isRuntimeContextValid()) {
      bridgeInvalidated = true;
      window.removeEventListener('message', handleWindowMessage);

      // Only clear the attribute if a newer bridge instance hasn't already attached.
      if (
        document.documentElement.getAttribute('data-visualflow-runtime-id') ===
        activeRuntimeId
      ) {
        document.documentElement.setAttribute(
          'data-visualflow-extension',
          'invalidated'
        );
        window.postMessage(
          {
            source: 'VISUALFLOW_EXTENSION',
            requestId: request.requestId,
            success: false,
            error:
              'Extension was reloaded. Please refresh the VisualFlow dashboard page to reconnect.',
          } satisfies WebsiteBridgeResponse,
          window.location.origin
        );
      }
      return;
    }

      const allowedRequestTypes = [
        'VF_BROWSER_COMMAND',
        'VF_WEB_COMMAND',
        'VF_PHOTOS_SEARCH',
        'VF_GET_ACTIVE_TAB',
        'VF_GET_CLICKABLE_ELEMENTS',
        'VF_PAGE_SCROLL',
        'VF_CLICK_ELEMENT',
        'VF_CURSOR_MOVE',
        'VF_CLICK_AT_POINT',
        'VF_GET_STATE',
        'VF_UPDATE_STATE',
        'VF_REQUEST_WEBSITE_PERMISSION',
        'VF_OPEN_FLOATING_WINDOW',
        'VF_CLOSE_FLOATING_WINDOW',
        'VF_GET_FLOATING_WINDOW_STATUS',
        'VF_MOVE_FLOATING_WINDOW',
        'VF_SET_HEAD_CALIBRATION',
        'VF_GET_HEAD_CALIBRATION',
      ] as const;

      if (
        !allowedRequestTypes.includes(
          request.type as (typeof allowedRequestTypes)[number]
        )
      ) {
        return;
      }

      if (request.type !== 'VF_CURSOR_MOVE' || Date.now() - lastCursorRequestLogAt >= 1000) {
        if (request.type === 'VF_CURSOR_MOVE') lastCursorRequestLogAt = Date.now();
        console.debug('[VisualFlow bridge] request received', {
          type: request.type,
          requestId: request.requestId,
          ...(request.type === 'VF_CURSOR_MOVE'
            ? {
                normX: request.normX,
                normY: request.normY,
                visible: request.visible,
                sequence: request.sequence,
                pauseEpoch: request.pauseEpoch,
                page: window.location.href,
                origin: event.origin,
              }
            : {}),
        });
      }

      // Validate browser command payload.
      const allowedCommands = [
        'GO_BACK',
        'GO_FORWARD',
        'RELOAD',
        'NEW_TAB',
        'CLOSE_TAB',
        'NEXT_TAB',
        'PREVIOUS_TAB',
        'SWITCH_TAB',
        'MEDIA_PLAY',
        'MEDIA_PAUSE',
      ];

      if (
        request.type === 'VF_BROWSER_COMMAND' &&
        (!request.payload ||
          !allowedCommands.includes(request.payload.type) ||
          (request.payload.tabId !== undefined &&
            (!Number.isInteger(request.payload.tabId) ||
              request.payload.tabId < 0)) ||
          (request.payload.index !== undefined &&
            (!Number.isInteger(request.payload.index) ||
              request.payload.index < 0)))
      ) {
        return;
      }

      const allowedScrollCommands = [
        'SCROLL_UP',
        'SCROLL_DOWN',
        'SCROLL_TO_TOP',
        'SCROLL_TO_BOTTOM',
      ];

      if (request.type === 'VF_PAGE_SCROLL') {
        const scrollPayload = request.payload ?? {
          command: request.command,
          amount: request.amount,
          smooth: request.smooth,
        };

        if (
          !scrollPayload.command ||
          !allowedScrollCommands.includes(scrollPayload.command)
        ) {
          return;
        }
      }

      if (
        request.type === 'VF_CLICK_ELEMENT' &&
        (typeof request.index !== 'number' ||
          !Number.isInteger(request.index) ||
          request.index < 0)
      ) {
        return;
      }

      if (
        request.type === 'VF_CURSOR_MOVE' &&
        (typeof request.normX !== 'number' ||
          typeof request.normY !== 'number' ||
          typeof request.visible !== 'boolean')
      ) {
        return;
      }

      const rawType = (request as { type: string }).type;
      if (rawType === 'VF_SET_HEAD_CALIBRATION') {
        console.log('[Head Calibration] Extension received request (SET)');
        void chrome.storage.local
          .set({
            visualflow_head_calibration:
              (request as { payload?: unknown }).payload ?? null,
          })
          .then(() => {
            console.log('[Head Calibration] Storage write successful');
            window.postMessage(
              {
                source: 'VISUALFLOW_EXTENSION',
                requestId: request.requestId,
                success: true,
              },
              window.location.origin
            );
          })
          .catch((err) => {
            console.error('[Head Calibration] Storage write failed', err);
            window.postMessage(
              {
                source: 'VISUALFLOW_EXTENSION',
                requestId: request.requestId,
                success: false,
                error: 'Failed to save head calibration to extension storage.',
              },
              window.location.origin
            );
          });
        return;
      }

      if (rawType === 'VF_GET_HEAD_CALIBRATION') {
        console.log('[Head Calibration] Extension received request (GET)');
        void chrome.storage.local
          .get('visualflow_head_calibration')
          .then((res) => {
            window.postMessage(
              {
                source: 'VISUALFLOW_EXTENSION',
                requestId: request.requestId,
                success: true,
                result: res.visualflow_head_calibration ?? null,
              },
              window.location.origin
            );
          })
          .catch((err) => {
            console.error('[Head Calibration] Storage read failed', err);
            window.postMessage(
              {
                source: 'VISUALFLOW_EXTENSION',
                requestId: request.requestId,
                success: false,
                error: 'Failed to read head calibration from extension storage.',
              },
              window.location.origin
            );
          });
        return;
      }

      if (
        request.type === 'VF_CLICK_AT_POINT' &&
        (typeof request.normX !== 'number' ||
          typeof request.normY !== 'number')
      ) {
        return;
      }

      if (
        request.type === 'VF_UPDATE_STATE' &&
        (!request.payload || typeof request.payload !== 'object')
      ) {
        return;
      }

      if (
        request.type === 'VF_MOVE_FLOATING_WINDOW' &&
        (typeof request.left !== 'number' ||
          typeof request.top !== 'number' ||
          !Number.isFinite(request.left) ||
          !Number.isFinite(request.top))
      ) {
        return;
      }

      // Forward the request to the background service worker.
      let runtimeMessage: ExtensionRuntimeMessage;

      switch (request.type) {
        case 'VF_BROWSER_COMMAND':
          runtimeMessage = {
            type: 'VF_BROWSER_COMMAND',
            payload: request.payload,
          };
          break;
        case 'VF_WEB_COMMAND':
          if (window !== window.top || !controllerOrigin(event.origin) ||
              !/^\/web\/?$/.test(location.pathname) || !validWebRequest(request.payload)) return;
          runtimeMessage = { type: request.type, requestId: request.requestId, payload: request.payload };
          break;
        case 'VF_PHOTOS_SEARCH':
          if (window !== window.top || typeof request.query !== 'string' || request.query.length > 500) return;
          runtimeMessage = { type: request.type, requestId: request.requestId, query: request.query };
          break;
        case 'VF_GET_ACTIVE_TAB':
          runtimeMessage = { type: 'VF_GET_ACTIVE_TAB' };
          break;
        case 'VF_GET_CLICKABLE_ELEMENTS':
          runtimeMessage = { type: 'VF_GET_CLICKABLE_ELEMENTS' };
          break;
        case 'VF_PAGE_SCROLL':
          runtimeMessage = {
            type: 'VF_PAGE_SCROLL',
            payload: request.payload ?? {
              command: request.command!,
              amount: request.amount,
              smooth: request.smooth,
            },
          };
          break;
        case 'VF_CLICK_ELEMENT':
          runtimeMessage = {
            type: 'VF_CLICK_ELEMENT',
            index: request.index,
          };
          break;
        case 'VF_CURSOR_MOVE':
          runtimeMessage = {
            type: 'VF_CURSOR_MOVE',
            normX: request.normX,
            normY: request.normY,
            visible: request.visible,
            sequence: request.sequence,
            pauseEpoch: actionPauseEpoch,
          };
          break;
        case 'VF_CLICK_AT_POINT':
          runtimeMessage = {
            type: 'VF_CLICK_AT_POINT',
            normX: request.normX,
            normY: request.normY,
          };
          break;
        case 'VF_GET_STATE':
          runtimeMessage = { type: 'VF_GET_STATE' };
          break;
        case 'VF_UPDATE_STATE':
          runtimeMessage = {
            type: 'VF_UPDATE_STATE',
            payload: request.payload,
          };
          break;
        case 'VF_REQUEST_WEBSITE_PERMISSION':
          runtimeMessage = { type: 'VF_REQUEST_WEBSITE_PERMISSION' };
          break;
        case 'VF_OPEN_FLOATING_WINDOW':
          runtimeMessage = {
            type: 'VF_OPEN_FLOATING_WINDOW',
            dashboardOrigin: request.dashboardOrigin,
          };
          break;
        case 'VF_CLOSE_FLOATING_WINDOW':
          runtimeMessage = { type: 'VF_CLOSE_FLOATING_WINDOW' };
          break;
        case 'VF_GET_FLOATING_WINDOW_STATUS':
          runtimeMessage = { type: 'VF_GET_FLOATING_WINDOW_STATUS' };
          break;
        case 'VF_MOVE_FLOATING_WINDOW':
          runtimeMessage = {
            type: 'VF_MOVE_FLOATING_WINDOW',
            left: request.left,
            top: request.top,
          };
          break;
      }

      if (
        actionPauseEpoch !== undefined &&
        request.type !== 'VF_GET_ACTIVE_TAB' &&
        request.type !== 'VF_GET_CLICKABLE_ELEMENTS' &&
        request.type !== 'VF_GET_STATE' &&
        request.type !== 'VF_UPDATE_STATE' &&
        request.type !== 'VF_REQUEST_WEBSITE_PERMISSION' &&
        request.type !== 'VF_OPEN_FLOATING_WINDOW' &&
        request.type !== 'VF_CLOSE_FLOATING_WINDOW' &&
        request.type !== 'VF_GET_FLOATING_WINDOW_STATUS' &&
        request.type !== 'VF_MOVE_FLOATING_WINDOW'
      ) {
        runtimeMessage = { ...runtimeMessage, pauseEpoch: actionPauseEpoch } as ExtensionRuntimeMessage;
      }

      if (
        window.location.pathname === '/floating-control' &&
        [
          'VF_BROWSER_COMMAND',
          'VF_GET_ACTIVE_TAB',
          'VF_PAGE_SCROLL',
          'VF_GET_CLICKABLE_ELEMENTS',
          'VF_CLICK_ELEMENT',
          'VF_CURSOR_MOVE',
          'VF_CLICK_AT_POINT',
        ].includes(request.type)
      ) {
        runtimeMessage = {
          ...runtimeMessage,
          panelTargetActiveTab: true,
        } as ExtensionRuntimeMessage;
      }

      try {
        if (request.type === 'VF_CURSOR_MOVE') {
          chrome.runtime.sendMessage(runtimeMessage, (response: unknown) => {
            const runtimeErrorMessage = chrome.runtime.lastError?.message;
            if (Date.now() - lastCursorResponseLogAt >= 1000) {
              lastCursorResponseLogAt = Date.now();
              if (runtimeErrorMessage) {
                console.warn('[VisualFlow bridge] cursor forwarding failed', runtimeErrorMessage);
              } else {
                console.debug('[VisualFlow bridge] cursor forwarded', response);
              }
            }
          });
          return;
        }

        chrome.runtime.sendMessage(
          runtimeMessage,
          (response: unknown) => {
            let runtimeErrorMessage: string | undefined;
            try {
              runtimeErrorMessage = chrome.runtime.lastError?.message;
            } catch {
              runtimeErrorMessage = 'Extension context invalidated.';
            }

            let bridgeResponse: WebsiteBridgeResponse;

            if (runtimeErrorMessage) {
              if (
                runtimeErrorMessage
                  .toLowerCase()
                  .includes('extension context invalidated')
              ) {
                bridgeInvalidated = true;
                window.removeEventListener('message', handleWindowMessage);
                if (
                  document.documentElement.getAttribute(
                    'data-visualflow-runtime-id'
                  ) === activeRuntimeId
                ) {
                  document.documentElement.setAttribute(
                    'data-visualflow-extension',
                    'invalidated'
                  );
                } else {
                  // A newer bridge is active and handling this request.
                  return;
                }
              }

              bridgeResponse = {
                source: 'VISUALFLOW_EXTENSION',
                requestId: request.requestId,
                success: false,
                error: runtimeErrorMessage,
              };
            } else {
              const result = response as
                | WebsiteBridgeResponse['result']
                | undefined;

              const responseObject =
                response && typeof response === 'object'
                  ? (response as Record<string, unknown>)
                  : undefined;

              const errorMessage =
                typeof responseObject?.error === 'string'
                  ? responseObject.error
                  : responseObject?.success === false &&
                      typeof responseObject?.message === 'string'
                    ? responseObject.message
                    : undefined;

              const isStateObject =
                responseObject !== undefined &&
                typeof responseObject.controlsEnabled === 'boolean' &&
                typeof responseObject.isPaused === 'boolean';

              bridgeResponse = {
                source: 'VISUALFLOW_EXTENSION',
                requestId: request.requestId,
                success: responseObject?.success === true || isStateObject,
                result,
                error: errorMessage,
              };
            }

            // Return the result to the VisualFlow webpage.
            console.debug('[VisualFlow bridge] runtime response', {
              type: request.type,
              success: bridgeResponse.success,
              error: bridgeResponse.error,
            });
            window.postMessage(
              bridgeResponse,
              window.location.origin
            );
          }
        );
      } catch (err) {
        bridgeInvalidated = true;
        window.removeEventListener('message', handleWindowMessage);

        // Only notify failure if no newly injected bridge has taken over.
        if (
          document.documentElement.getAttribute('data-visualflow-runtime-id') ===
          activeRuntimeId
        ) {
          document.documentElement.setAttribute(
            'data-visualflow-extension',
            'invalidated'
          );
          window.postMessage(
            {
              source: 'VISUALFLOW_EXTENSION',
              requestId: request.requestId,
              success: false,
              error:
                err instanceof Error &&
                !err.message.toLowerCase().includes('context invalidated')
                  ? err.message
                  : 'Extension was reloaded. Please refresh the VisualFlow dashboard page to reconnect.',
            } satisfies WebsiteBridgeResponse,
            window.location.origin
          );
        }
      }
  };

  // Listen for messages from the extension background service worker.
  if (typeof chrome !== 'undefined' && chrome.runtime?.onMessage) {
    chrome.runtime.onMessage.addListener(
      (
        message: ExtensionRuntimeMessage,
        _sender: chrome.runtime.MessageSender,
        sendResponse: (response: BridgePingResponse | { received: boolean }) => void
      ) => {
        if (!isRuntimeContextValid()) {
          return false;
        }

        // Respond to connection checks.
        if (message?.type === 'VF_PING_BRIDGE') {
          sendResponse({
            ok: isVisualFlowDocument(),
            app: 'VisualFlow',
            url: window.location.href,
          });
          return true;
        }

        // Receive extension state updates.
        if (message?.type === 'VF_STATE_SYNC') {
          const state: ExtensionControlState = message.payload;

          window.dispatchEvent(
            new CustomEvent('visualflow:extension-state', {
              detail: state,
            })
          );

          sendResponse({ received: true });
          return true;
        }

        // Receive active browser tab updates.
        if (message?.type === 'VF_ACTIVE_TAB_CHANGED') {
          const activeTab: ActiveTabInfo = message.payload;

          window.dispatchEvent(
            new CustomEvent('visualflow:active-tab-changed', {
              detail: activeTab,
            })
          );

          sendResponse({ received: true });
          return true;
        }

        if (message?.type === 'VF_FLOATING_WINDOW_CHANGED') {
          window.dispatchEvent(
            new CustomEvent('visualflow:floating-window-changed', {
              detail: message.payload,
            })
          );

          sendResponse({ received: true });
          return true;
        }

        return false;
      }
    );

    window.addEventListener('message', handleWindowMessage);
  }

  // Announce active extension runtime on the webpage (triggers dashboard reconnect observer).
  document.documentElement.setAttribute(
    'data-visualflow-runtime-id',
    activeRuntimeId
  );
  document.documentElement.setAttribute(
    'data-visualflow-extension',
    'installed'
  );
})();
