
import {
  getClickableElements,
  clickElement,
} from './clickController';

import { initMiniHud, updateMiniHud } from './floatingPanel';

import {
  clickAtRemotePoint,
  updateRemoteCursor,
} from './cursorController';

import {
  scrollPage,
  scrollToTop,
  scrollToBottom,
} from './scrollController';

import type {
  PageScrollPayload,
  PageScrollResult,
  PageScrollCommand,
} from '../communication/messageTypes';

/**
 * VisualFlow - Page Content Script
 * Phase 4.3: Webpage Interaction and Scrolling
 */

(() => {
  const runtimeId =
    typeof chrome !== 'undefined' && chrome.runtime?.id
      ? chrome.runtime.id
      : 'standalone';

  const visualFlowWindow = window as typeof window & {
    __visualFlowContentScriptLoaded?: boolean;
    __visualFlowContentScriptRuntimeId?: string;
  };

  // Prevent duplicate initialization within the active extension runtime,
  // while allowing clean re-initialization after an extension reload.
  if (visualFlowWindow.__visualFlowContentScriptRuntimeId === runtimeId) {
    return;
  }

  // Only run on normal HTTP/HTTPS webpages.
  if (!['http:', 'https:'].includes(window.location.protocol)) {
    return;
  }

  visualFlowWindow.__visualFlowContentScriptLoaded = true;
  visualFlowWindow.__visualFlowContentScriptRuntimeId = runtimeId;

  const VISUALFLOW_SELECTORS = [
    '#visualflow-floating-panel',
    '[data-visualflow-root]',
    '[data-visualflow-panel]',
  ].join(',');

  function isVisualFlowElement(element: Element): boolean {
    return (
      element.matches(VISUALFLOW_SELECTORS) ||
      element.closest(VISUALFLOW_SELECTORS) !== null
    );
  }

  function getPageElements(selector: string): Element[] {
    return Array.from(document.querySelectorAll(selector)).filter(
      (element) => !isVisualFlowElement(element)
    );
  }

  function getPageInfo() {
    return {
      url: window.location.href,
      title: document.title,
      domain: window.location.hostname,
      protocol: window.location.protocol,
      readyState: document.readyState,
    };
  }

  // Expose webpage helpers.
  Object.assign(visualFlowWindow, {
    __VISUALFLOW_PAGE__: {
      getPageInfo,
      getPageElements,
      isVisualFlowElement,
      getClickableElements,
    },
  });

  // Validate incoming scrolling commands.
  function isValidScrollCommand(
    command: unknown
  ): command is PageScrollCommand {
    return (
      command === 'SCROLL_UP' ||
      command === 'SCROLL_DOWN' ||
      command === 'SCROLL_TO_TOP' ||
      command === 'SCROLL_TO_BOTTOM'
    );
  }

  // Listen for commands from the background service worker.
  chrome.runtime.onMessage.addListener(
    (message, _sender, sendResponse) => {
      if (message?.type === 'VF_HUD_STATE') {
        updateMiniHud(message.payload);
        sendResponse({ ok: true });
        return false;
      }

      if (message?.type === 'VF_PING_CONTENT') {
        sendResponse({ ok: true });
        return false;
      }

      // Return clickable elements when requested.
      if (message?.type === 'VF_GET_CLICKABLE_ELEMENTS') {
        sendResponse({
          success: true,
          elements: getClickableElements(),
        });

        return false;
      }

      // Click a webpage element using its current index.
      if (message?.type === 'VF_CLICK_ELEMENT') {
        const index = message.index;

        if (typeof index !== 'number' || !Number.isInteger(index)) {
          sendResponse({
            success: false,
            message: 'Invalid element index.',
          });

          return false;
        }

        try {
          sendResponse(clickElement(index));
        } catch (error) {
          sendResponse({
            success: false,
            message:
              error instanceof Error
                ? error.message
                : 'Clicking element failed.',
          });
        }

        return false;
      }

      if (message?.type === 'VF_CURSOR_MOVE') {
        const { normX, normY, visible } = message;
        if (
          typeof normX !== 'number' ||
          typeof normY !== 'number' ||
          typeof visible !== 'boolean'
        ) {
          sendResponse({ success: false, error: 'Invalid cursor coordinates.' });
          return false;
        }
        sendResponse(updateRemoteCursor(normX, normY, visible));
        return false;
      }

      if (message?.type === 'VF_CLICK_AT_POINT') {
        const { normX, normY } = message;
        if (typeof normX !== 'number' || typeof normY !== 'number') {
          sendResponse({ success: false, message: 'Invalid click coordinates.' });
          return false;
        }
        try {
          sendResponse(clickAtRemotePoint(normX, normY));
        } catch (error) {
          sendResponse({
            success: false,
            message:
              error instanceof Error
                ? error.message
                : 'Clicking pointed element failed.',
          });
        }
        return false;
      }

      // Ignore unrelated messages.
      if (message?.type !== 'VF_PAGE_SCROLL') {
        return false;
      }

      const payload: Partial<PageScrollPayload> | undefined =
        message.payload && typeof message.payload === 'object'
          ? (message.payload as PageScrollPayload)
          : (message as Partial<PageScrollPayload>);

      if (!payload || !isValidScrollCommand(payload.command)) {
        const result: PageScrollResult = {
          success: false,
          command: 'SCROLL_DOWN',
          error: 'Invalid scrolling command.',
        };

        sendResponse(result);
        return false;
      }

      const command = payload.command;

      try {
        switch (command) {
          case 'SCROLL_UP':
            scrollPage({
              direction: 'up',
              amount: payload.amount,
              smooth: payload.smooth,
            });
            break;

          case 'SCROLL_DOWN':
            scrollPage({
              direction: 'down',
              amount: payload.amount,
              smooth: payload.smooth,
            });
            break;

          case 'SCROLL_TO_TOP':
            scrollToTop(payload.smooth !== false);
            break;

          case 'SCROLL_TO_BOTTOM':
            scrollToBottom(payload.smooth !== false);
            break;
        }

        const result: PageScrollResult = {
          success: true,
          command,
        };

        sendResponse(result);
      } catch (error) {
        const result: PageScrollResult = {
          success: false,
          command,
          error:
            error instanceof Error
              ? error.message
              : 'Scrolling failed.',
        };

        sendResponse(result);
      }

      return false;
    }
  );

  initMiniHud();

  console.info(
    '[VisualFlow] Content script initialized.',
    getPageInfo()
  );
})();
