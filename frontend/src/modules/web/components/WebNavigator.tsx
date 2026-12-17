
import React, { useCallback, useEffect, useRef, useState } from 'react';
import { ExternalLink, Info } from 'lucide-react';
import { BrowserStatus } from './BrowserStatus';
import {
  GestureShortcutsPanel,
  QuickActionItem,
  QuickActionsCard,
  WebpageInteractionCard,
} from './WebControls';
import { CameraPreview } from '../../../components/tracking/CameraPreview';
import { useHandTracking } from '../../../hooks/useHandTracking';
import {
  isControllableWebpageTab,
  WebBrowserGestureController,
} from '../actions/WebActions';

import {
  clickWebpageElement,
  closeFloatingWindow,
  executeBrowserCommand,
  getActiveTab,
  getClickableElements,
  getExtensionControlState,
  getFloatingWindowStatus,
  isExtensionBridgeAvailable,
  openFloatingWindow,
  requestWebsitePermission,
  scrollWebpage,
  syncExtensionControlState,
  ActiveTabInfo,
  BrowserCommand,
  ClickableElementInfo,
  FloatingWindowStatus,
} from '../../../services/extensionBridge';

export const WebNavigator: React.FC = () => {
  const [liveControlEnabled, setLiveControlEnabled] = useState(true);
  const [manualPaused, setManualPaused] = useState(false);
  const [gesturePaused, setGesturePaused] = useState(false);
  const [isConnected, setIsConnected] = useState(false);
  const [activeTab, setActiveTab] = useState('No active tab');
  const [activeTabInfo, setActiveTabInfo] = useState<ActiveTabInfo | null>(null);
  const [currentGesture, setCurrentGesture] = useState('Waiting for gesture');
  const [pointingProgress, setPointingProgress] = useState(0);
  const [lastAction, setLastAction] = useState('Waiting for action');
  const [selectedActionId, setSelectedActionId] = useState<string | null>(null);
  const [statusMessage, setStatusMessage] = useState<string | null>(null);
  const [isExecuting, setIsExecuting] = useState(false);
  const [isFloatingWindowOpen, setIsFloatingWindowOpen] = useState(false);
  const localControlRevisionRef = useRef(0);
  const authoritativePauseEpochRef = useRef(0);

  const isPaused = manualPaused || gesturePaused;

  // Release dashboard webcam/MediaPipe while the persistent floating control window owns tracking
  const tracking = useHandTracking(!isFloatingWindowOpen, {
    enableLocalCursorClick: false,
  });
  const gestureControllerRef = useRef<WebBrowserGestureController>(
    new WebBrowserGestureController()
  );

  const [extensionInstalled, setExtensionInstalled] = useState(() =>
    isExtensionBridgeAvailable()
  );
  const [clickableElements, setClickableElements] = useState<
    ClickableElementInfo[]
  >([]);
  const [interactionFeedback, setInteractionFeedback] = useState<{
    type: 'success' | 'error' | 'info';
    text: string;
  } | null>(null);

  const updateActiveTab = useCallback(async () => {
    const bridgePresent = isExtensionBridgeAvailable();
    setExtensionInstalled(bridgePresent);

    if (!bridgePresent) {
      setIsConnected(false);
      setActiveTabInfo(null);
      setActiveTab('Extension not detected');
      return;
    }

    try {
      const tab: ActiveTabInfo = await getActiveTab();

      setIsConnected(true);
      setActiveTabInfo(tab);
      setActiveTab(tab.title || tab.url || 'Untitled tab');
    } catch {
      setIsConnected(false);
      setActiveTabInfo(null);
      setActiveTab('Unable to retrieve tab');
    }
  }, []);

  useEffect(() => {
    void updateActiveTab();

    if (isExtensionBridgeAvailable()) {
      const controlRevision = localControlRevisionRef.current;
      void getExtensionControlState()
        .then((extState) => {
          if (controlRevision !== localControlRevisionRef.current) return;
          setLiveControlEnabled(extState.controlsEnabled);
          setManualPaused(extState.isPaused);
          authoritativePauseEpochRef.current = Math.max(
            authoritativePauseEpochRef.current,
            extState.pauseEpoch
          );
        })
        .catch(() => {});

      void getFloatingWindowStatus()
        .then((floating) => {
          setIsFloatingWindowOpen(floating.open);
        })
        .catch(() => {});
    }

    // Watch for extension bridge attribute injection if it attaches slightly after mount
    const observer = new MutationObserver(() => {
      if (isExtensionBridgeAvailable()) {
        setExtensionInstalled(true);
        void updateActiveTab();
      }
    });
    observer.observe(document.documentElement, {
      attributes: true,
      attributeFilter: [
        'data-visualflow-extension',
        'data-visualflow-runtime-id',
      ],
    });

    const handleActiveTabChange = (event: Event) => {
      const customEvent = event as CustomEvent<ActiveTabInfo>;
      const tab = customEvent.detail;

      if (tab) {
        setIsConnected(true);
        setActiveTabInfo(tab);
        setActiveTab(tab.title || tab.url || 'Untitled tab');
      }
    };

    const handleExtensionState = (event: Event) => {
      const customEvent = event as CustomEvent<{
        controlsEnabled: boolean;
        isPaused: boolean;
        pauseEpoch: number;
      }>;

      if (
        customEvent.detail &&
        customEvent.detail.pauseEpoch >= authoritativePauseEpochRef.current
      ) {
        authoritativePauseEpochRef.current = customEvent.detail.pauseEpoch;
        setLiveControlEnabled(customEvent.detail.controlsEnabled);
        setManualPaused(customEvent.detail.isPaused);
        if (!customEvent.detail.isPaused) {
          setGesturePaused(false);
        }
      }
    };

    const handleFloatingWindowChanged = (event: Event) => {
      const customEvent = event as CustomEvent<FloatingWindowStatus>;
      if (customEvent.detail) {
        setIsFloatingWindowOpen(Boolean(customEvent.detail.open));
      }
    };

    window.addEventListener(
      'visualflow:active-tab-changed',
      handleActiveTabChange
    );

    window.addEventListener(
      'visualflow:extension-state',
      handleExtensionState
    );

    window.addEventListener(
      'visualflow:floating-window-changed',
      handleFloatingWindowChanged
    );

    return () => {
      observer.disconnect();
      window.removeEventListener(
        'visualflow:active-tab-changed',
        handleActiveTabChange
      );

      window.removeEventListener(
        'visualflow:extension-state',
        handleExtensionState
      );

      window.removeEventListener(
        'visualflow:floating-window-changed',
        handleFloatingWindowChanged
      );
    };
  }, [updateActiveTab]);

  useEffect(() => {
    const controller = gestureControllerRef.current;

    if (isFloatingWindowOpen) {
      setCurrentGesture('Active in Floating Window');
      return;
    }

    const detected = controller.processFrame({
      leftHand: tracking.leftHand,
      rightHand: tracking.rightHand,
      liveControlEnabled,
      isPaused: manualPaused,
      isConnected,
      targetTab: activeTabInfo,
      callbacks: {
        onOpenPalmPauseChange: (holdingPalm) => {
          setGesturePaused(holdingPalm);
          void syncExtensionControlState({
            isPaused: manualPaused || holdingPalm,
          }).catch(() => {});
          if (holdingPalm && liveControlEnabled) {
            setLastAction('Control Paused (Open Palm)');
            setInteractionFeedback({
              type: 'info',
              text: 'Browser control paused while Open Palm is held. Release Open Palm to resume.',
            });
            setStatusMessage('Browser control paused while Open Palm is held.');
          } else if (!holdingPalm && liveControlEnabled && !manualPaused) {
            setLastAction('Control Resumed');
            setInteractionFeedback({
              type: 'info',
              text: 'Open Palm released — browser gesture control resumed.',
            });
            setStatusMessage('Browser gesture control resumed.');
          }
        },
        onActionExecuted: (summary, feedbackText) => {
          setLastAction(summary);
          setInteractionFeedback({ type: 'success', text: feedbackText });
          setStatusMessage(feedbackText);
        },
        onActionError: (summary, errorMessage) => {
          setLastAction(summary);
          if (
            errorMessage.toLowerCase().includes('reloaded') ||
            errorMessage.toLowerCase().includes('invalidated') ||
            errorMessage.toLowerCase().includes('disconnected')
          ) {
            setIsConnected(false);
          }
          setInteractionFeedback({ type: 'error', text: errorMessage });
          setStatusMessage(errorMessage);
        },
        onPointingProgress: (pct) => {
          setPointingProgress(pct);
        },
      },
    });

    if (!tracking.handDetected) {
      setCurrentGesture('Waiting for gesture');
    } else if (detected) {
      if (detected.id === 'pointing' && pointingProgress > 0 && pointingProgress < 100) {
        setCurrentGesture(`Pointing (${pointingProgress}%)`);
      } else {
        setCurrentGesture(detected.name);
      }
    } else {
      setCurrentGesture('Hand detected');
    }
  }, [
    tracking.leftHand,
    tracking.rightHand,
    tracking.handDetected,
    liveControlEnabled,
    manualPaused,
    isConnected,
    activeTabInfo,
    pointingProgress,
    isFloatingWindowOpen,
  ]);

  useEffect(() => {
    const controller = gestureControllerRef.current;
    return () => {
      controller.reset();
    };
  }, []);

  useEffect(() => {
    if (!statusMessage) return;

    const timer = window.setTimeout(() => {
      setStatusMessage(null);
    }, 3400);

    return () => window.clearTimeout(timer);
  }, [statusMessage]);

  const handleToggleLiveControl = () => {
    localControlRevisionRef.current += 1;
    const currentlyActive = liveControlEnabled && !isPaused;
    const next = !currentlyActive;

    setLiveControlEnabled(next);
    if (next) {
      // Enabling Live Control always clears pause state and resumes active gesture control immediately
      setManualPaused(false);
      setGesturePaused(false);
      void updateActiveTab();
    } else {
      gestureControllerRef.current.reset();
    }

    if (isExtensionBridgeAvailable()) {
      void syncExtensionControlState({
        controlsEnabled: next,
        ...(next ? { isPaused: false } : {}),
      }).then((state) => {
        authoritativePauseEpochRef.current = Math.max(
          authoritativePauseEpochRef.current,
          state.pauseEpoch
        );
        setLiveControlEnabled(state.controlsEnabled);
        setManualPaused(state.isPaused);
        if (!state.isPaused) setGesturePaused(false);
      }).catch(() => {});
    }

    setLastAction(next ? 'Live Control Active' : 'Live Control Off');
    setInteractionFeedback({
      type: 'info',
      text: next
        ? 'Live Control enabled — detected hand gestures will execute on the active webpage tab.'
        : 'Live Control disabled — gestures are still detected, browser actions are off.',
    });
    setStatusMessage(
      next ? 'Live Control enabled.' : 'Live Control disabled.'
    );
  };

  const handleTogglePause = () => {
    localControlRevisionRef.current += 1;
    const nextPaused = !isPaused;

    setManualPaused(nextPaused);
    if (!nextPaused) {
      setGesturePaused(false);
    } else {
      gestureControllerRef.current.reset();
    }

    if (isExtensionBridgeAvailable()) {
      void syncExtensionControlState({ isPaused: nextPaused }).then((state) => {
        authoritativePauseEpochRef.current = Math.max(
          authoritativePauseEpochRef.current,
          state.pauseEpoch
        );
        setLiveControlEnabled(state.controlsEnabled);
        setManualPaused(state.isPaused);
        if (!state.isPaused) setGesturePaused(false);
      }).catch(() => {});
    }

    setLastAction(nextPaused ? 'Control Paused' : 'Control Resumed');
    setStatusMessage(
      nextPaused
        ? 'Browser control paused.'
        : 'Browser control resumed.'
    );
  };

  const handleQuickAction = async (action: QuickActionItem) => {
    if (isExecuting) return;

    const commandMap: Record<QuickActionItem['id'], BrowserCommand> = {
      back: 'GO_BACK',
      forward: 'GO_FORWARD',
      'new-tab': 'NEW_TAB',
      'close-tab': 'CLOSE_TAB',
      'switch-tab': 'NEXT_TAB',
    };

    setSelectedActionId(action.id);
    setIsExecuting(true);
    setStatusMessage(`Executing ${action.label}...`);

    try {
      const result = await executeBrowserCommand({
        type: commandMap[action.id],
      });

      setLastAction(`${action.label} Successful`);
      setStatusMessage(`${action.label} executed successfully.`);

      if (action.id === 'new-tab' || action.id === 'switch-tab') {
        window.setTimeout(() => {
          void updateActiveTab();
        }, 500);
      }

      if (action.id === 'close-tab') {
        window.setTimeout(() => {
          void updateActiveTab();
        }, 500);
      }

      if (result.tabId !== undefined) {
        console.log('Browser command affected tab:', result.tabId);
      }
    } catch (error) {
      const message =
        error instanceof Error
          ? error.message
          : 'Browser action failed.';

      setLastAction(`${action.label} Failed`);
      setStatusMessage(message);
    } finally {
      setIsExecuting(false);
    }
  };

  const handleGetClickableElements = async () => {
    if (isExecuting) return;

    const bridgePresent = isExtensionBridgeAvailable();
    setExtensionInstalled(bridgePresent);

    setIsExecuting(true);
    setInteractionFeedback({
      type: 'info',
      text: 'Scanning active webpage for clickable elements...',
    });

    try {
      const elements = await getClickableElements();
      setIsConnected(true);
      setClickableElements(elements);
      setLastAction(`Found ${elements.length} Elements`);
      setInteractionFeedback({
        type: 'success',
        text: `Detected ${elements.length} clickable element${elements.length === 1 ? '' : 's'} on the target webpage.`,
      });
      void updateActiveTab();
    } catch (error) {
      const message =
        error instanceof Error
          ? error.message
          : 'Failed to retrieve clickable elements.';
      if (
        message.toLowerCase().includes('not installed') ||
        message.toLowerCase().includes('disconnected') ||
        message.toLowerCase().includes('reloaded') ||
        message.toLowerCase().includes('invalidated')
      ) {
        setIsConnected(false);
      }
      setLastAction('Element Scan Failed');
      setInteractionFeedback({ type: 'error', text: message });
      setStatusMessage(message);
    } finally {
      setIsExecuting(false);
    }
  };

  const handlePageScroll = async (direction: 'SCROLL_UP' | 'SCROLL_DOWN') => {
    if (isExecuting) return;

    const label = direction === 'SCROLL_UP' ? 'Scroll Up' : 'Scroll Down';
    const bridgePresent = isExtensionBridgeAvailable();
    setExtensionInstalled(bridgePresent);

    setIsExecuting(true);
    setInteractionFeedback({
      type: 'info',
      text: `Sending ${label} to active webpage...`,
    });

    try {
      await scrollWebpage({
        command: direction,
        amount: 500,
        smooth: true,
      });
      setIsConnected(true);
      setLastAction(label);
      setInteractionFeedback({
        type: 'success',
        text: `${label} executed on the target webpage.`,
      });
    } catch (error) {
      const message =
        error instanceof Error ? error.message : `${label} failed.`;
      if (
        message.toLowerCase().includes('not installed') ||
        message.toLowerCase().includes('disconnected') ||
        message.toLowerCase().includes('reloaded') ||
        message.toLowerCase().includes('invalidated')
      ) {
        setIsConnected(false);
      }
      setLastAction(`${label} Failed`);
      setInteractionFeedback({ type: 'error', text: message });
      setStatusMessage(message);
    } finally {
      setIsExecuting(false);
    }
  };

  const handleClickElementByIndex = async (index: number) => {
    if (isExecuting) return;

    const bridgePresent = isExtensionBridgeAvailable();
    setExtensionInstalled(bridgePresent);

    setIsExecuting(true);
    setInteractionFeedback({
      type: 'info',
      text: `Clicking element #${index} on active webpage...`,
    });

    try {
      const result = await clickWebpageElement(index);
      setIsConnected(true);
      const elementSummary =
        result.element?.text ||
        result.element?.ariaLabel ||
        result.element?.title ||
        result.element?.tag ||
        `#${index}`;
      setLastAction(`Clicked #${index}`);
      setInteractionFeedback({
        type: 'success',
        text: `${result.message} (${elementSummary})`,
      });
    } catch (error) {
      const message =
        error instanceof Error
          ? error.message
          : `Failed to click element #${index}.`;
      if (
        message.toLowerCase().includes('not installed') ||
        message.toLowerCase().includes('disconnected') ||
        message.toLowerCase().includes('reloaded') ||
        message.toLowerCase().includes('invalidated')
      ) {
        setIsConnected(false);
      }
      setLastAction(`Click #${index} Failed`);
      setInteractionFeedback({ type: 'error', text: message });
      setStatusMessage(message);
    } finally {
      setIsExecuting(false);
    }
  };

  const controlsDisabled =
    !isConnected ||
    !liveControlEnabled ||
    isPaused ||
    isExecuting;

  const interactionControlsDisabled =
    !extensionInstalled ||
    !liveControlEnabled ||
    isPaused ||
    isExecuting;

  const handleToggleFloatingWindow = async () => {
    try {
      if (isFloatingWindowOpen) {
        await closeFloatingWindow();
        setIsFloatingWindowOpen(false);
        setStatusMessage('Floating Control Window closed — tracking resumed in dashboard.');
      } else {
        gestureControllerRef.current.reset();
        setIsFloatingWindowOpen(true);
        // Release the dashboard camera/tracker before the floating window mounts its owner.
        await new Promise<void>((resolve) => window.setTimeout(resolve, 0));
        try {
          await openFloatingWindow();
        } catch (error) {
          setIsFloatingWindowOpen(false);
          throw error;
        }
        setStatusMessage(
          'Floating Control Window launched — switch to any webpage tab and control freely.'
        );
      }
    } catch (error) {
      const msg =
        error instanceof Error
          ? error.message
          : 'Unable to toggle Floating Control Window.';
      setStatusMessage(msg);
      setInteractionFeedback({ type: 'error', text: msg });
    }
  };

  const handleRequestWebsitePermission = async () => {
    try {
      await requestWebsitePermission();
      setStatusMessage('Website access granted! Open HTTP/HTTPS webpages are now ready.');
      setInteractionFeedback({
        type: 'success',
        text: 'Website access permission granted. Hand gestures now control the active webpage tab.',
      });
      await updateActiveTab();
    } catch (error) {
      const msg =
        error instanceof Error
          ? error.message
          : 'Click the VisualFlow extension icon in Chrome and click "Enable Website Access".';
      setStatusMessage(msg);
      setInteractionFeedback({ type: 'error', text: msg });
    }
  };

  const missingWebsitePermission =
    isConnected && activeTabInfo?.hasWebsitePermission === false;
  const targetWebpageReady = isControllableWebpageTab(activeTabInfo);
  const hasNonControllableTarget =
    isConnected &&
    !missingWebsitePermission &&
    activeTabInfo !== null &&
    activeTabInfo.tabId !== -1 &&
    !targetWebpageReady;
  const noTargetTabOpen =
    isConnected &&
    !missingWebsitePermission &&
    (activeTabInfo === null || activeTabInfo.tabId === -1);

  return (
    <div className="space-y-4">
      {missingWebsitePermission && (
        <div
          role="alert"
          className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-[#EBC5CE] bg-[#FDF1F4] px-4 py-3 text-[13px] text-[#8E1F3F] shadow-tile"
        >
          <div className="flex items-center gap-2.5">
            <Info className="h-4 w-4 shrink-0" />
            <span>
              <strong>Website Access permission required:</strong> grant access to control HTTP/HTTPS webpages, or open the VisualFlow extension popup and click <strong>Enable Website Access</strong>.
            </span>
          </div>
          <button
            type="button"
            onClick={() => void handleRequestWebsitePermission()}
            className="shrink-0 rounded-full bg-burgundy px-3.5 py-1.5 text-[12.5px] font-medium text-white shadow-tile transition hover:bg-rose"
          >
            Grant Website Access
          </button>
        </div>
      )}

      {liveControlEnabled && !isPaused && hasNonControllableTarget && (
        <div
          role="status"
          className="flex items-center gap-2.5 rounded-2xl border border-rose/25 bg-[#FAF2F5] px-4 py-2.5 text-[13px] text-burgundy shadow-tile"
        >
          <Info className="h-4 w-4 shrink-0 text-burgundy" />
          <span>
            Active tab (<strong>{activeTab}</strong>) is a restricted browser page (such as <code>chrome://</code> or Chrome Web Store) and cannot be controlled. Switch to a standard HTTP/HTTPS webpage.
          </span>
        </div>
      )}

      {liveControlEnabled && !isPaused && noTargetTabOpen && (
        <div
          role="status"
          className="flex items-center gap-2.5 rounded-2xl border border-rose/25 bg-[#FAF2F5] px-4 py-2.5 text-[13px] text-burgundy shadow-tile"
        >
          <Info className="h-4 w-4 shrink-0 text-burgundy" />
          <span>
            Open any HTTP/HTTPS webpage in another Chrome tab to control it with hand gestures.
          </span>
        </div>
      )}

      {statusMessage && (
        <div
          role="status"
          aria-live="polite"
          className="flex items-center justify-between gap-3 rounded-2xl border border-rose/25 bg-blush/55 px-4 py-2.5 text-[13.5px] text-burgundy shadow-tile"
        >
          <div className="flex items-center gap-2.5">
            <Info className="h-4 w-4 shrink-0 text-burgundy" />
            <span>{statusMessage}</span>
          </div>

          <button
            type="button"
            onClick={() => setStatusMessage(null)}
            className="text-xs font-medium text-burgundy/80 underline-offset-2 hover:text-burgundy hover:underline"
          >
            Dismiss
          </button>
        </div>
      )}

      <div className="grid grid-cols-1 items-stretch gap-5 xl:grid-cols-12">
        <div className="flex flex-col gap-5 xl:col-span-7">
          <BrowserStatus
            isConnected={isConnected}
            liveControlEnabled={liveControlEnabled}
            isPaused={isPaused}
            activeTab={activeTab}
            currentGesture={currentGesture}
            lastAction={lastAction}
            onToggleLiveControl={handleToggleLiveControl}
          />

          <QuickActionsCard
            selectedActionId={selectedActionId}
            disabled={controlsDisabled}
            onTriggerAction={handleQuickAction}
          />

          <WebpageInteractionCard
            disabled={interactionControlsDisabled}
            extensionInstalled={extensionInstalled}
            isConnected={isConnected}
            clickableElements={clickableElements}
            feedback={interactionFeedback}
            onGetClickableElements={() => void handleGetClickableElements()}
            onScrollUp={() => void handlePageScroll('SCROLL_UP')}
            onScrollDown={() => void handlePageScroll('SCROLL_DOWN')}
            onClickElementByIndex={(index) =>
              void handleClickElementByIndex(index)
            }
          />
        </div>

        <div className="flex flex-col gap-5 xl:col-span-5">
          <div className="flex items-center justify-between gap-3 rounded-[22px] border border-white/85 bg-card/95 px-4 py-3.5 shadow-soft">
            <div className="min-w-0">
              <p className="font-serif text-[17px] font-semibold text-ink">
                Persistent Floating Control
              </p>
              <p className="mt-0.5 text-[12.5px] text-muted">
                {isFloatingWindowOpen
                  ? 'Active in floating window across all tabs.'
                  : 'Pop out camera tracking to browse any tab full-screen.'}
              </p>
            </div>
            <button
              type="button"
              disabled={!extensionInstalled}
              onClick={() => void handleToggleFloatingWindow()}
              className={`inline-flex shrink-0 items-center gap-1.5 rounded-full px-3.5 py-2 text-[12.5px] font-medium text-white shadow-tile transition ${
                !extensionInstalled
                  ? 'cursor-not-allowed bg-[#C6BAC3]'
                  : isFloatingWindowOpen
                    ? 'bg-rose hover:bg-burgundy'
                    : 'bg-burgundy hover:bg-rose'
              }`}
            >
              <ExternalLink className="h-3.5 w-3.5" />
              <span>{isFloatingWindowOpen ? 'Dock Back' : 'Pop Out'}</span>
            </button>
          </div>

          {!isFloatingWindowOpen && <CameraPreview tracking={tracking} />}

          <GestureShortcutsPanel
            isPaused={isPaused}
            onTogglePause={handleTogglePause}
          />
        </div>
      </div>
    </div>
  );
};

export default WebNavigator;
