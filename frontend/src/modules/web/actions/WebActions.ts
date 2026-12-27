import {
  ActiveTabInfo,
  clickWebpageAtPoint,
  executeBrowserCommand,
  moveWebpageCursor,
  scrollWebpage,
} from '../../../services/extensionBridge';
import {
  DetectedHand,
  GestureMatch,
} from '../../../inputs/hand/HandTypes';

export interface WebGestureDispatchCallbacks {
  onOpenPalmPauseChange: (holdingPalm: boolean) => void;
  onActionExecuted: (summary: string, feedbackText: string) => void;
  onActionError: (summary: string, errorMessage: string) => void;
  onPointingProgress?: (progressPercent: number) => void;
}

const ACTION_COOLDOWN_MS = {
  scroll: 850,
  navigation: 1200,
  media: 1000,
  click: 1300,
  pause: 1400,
} as const;
const SWIPE_ACTION_COOLDOWN_MS = 750;

const POINT_DWELL_MS = 900;
const POINT_DWELL_MAX_DRIFT = 0.055;
const CURSOR_HAND_LOSS_GRACE_MS = 180;
let lastCursorDiagnosticAt = 0;
let lastCursorBlockLogAt = 0;

export function isControllableWebpageTab(tab: ActiveTabInfo | null): boolean {
  if (!tab) {
    return false;
  }
  if (typeof tab.isControllable === 'boolean') {
    return tab.isControllable;
  }
  if (!tab.url) {
    return false;
  }
  try {
    const parsed = new URL(tab.url);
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

/**
 * Stateful browser gesture action dispatcher for Web Navigator.
 * Connects live MediaPipe hand frames to the Chrome extension bridge
 * with per-action cooldowns, release latching, dwell click, and YouTube scoping.
 */
export class WebBrowserGestureController {
  private lastScrollAt = 0;
  private lastNavigationAt = 0;
  private lastMediaAt = 0;
  private lastClickAt = 0;

  private openPalmHolding = false;
  private resumeGestureToIgnore: string | null = null;
  private resumeGestureClearFrames = 0;
  private cursorWasVisible = false;

  private dwellStartAt: number | null = null;
  private dwellAnchorX = 0;
  private dwellAnchorY = 0;
  private dwellClickedForHold = false;

  private smoothedNormX = 0.5;
  private smoothedNormY = 0.5;
  private cursorInitialized = false;
  private cursorFromRawLandmarks = false;
  private cursorLostAt: number | null = null;
  private preferredCursorHand: 'Left' | 'Right' | null = null;

  private inFlight = false;

  public reset(): void {
    this.openPalmHolding = false;
    this.resumeGestureToIgnore = null;
    this.resumeGestureClearFrames = 0;
    this.dwellStartAt = null;
    this.dwellClickedForHold = false;
    this.hideCursor();
  }

  public setRawLandmarkCursorMode(enabled: boolean): void {
    this.cursorFromRawLandmarks = enabled;
  }

  public updateCursorFromLandmarks(
    leftHand: Omit<DetectedHand, 'gesture'> | null,
    rightHand: Omit<DetectedHand, 'gesture'> | null,
    context: {
      liveControlEnabled: boolean;
      isPaused: boolean;
      isConnected: boolean;
      targetTab: ActiveTabInfo | null;
    }
  ): void {
    const { liveControlEnabled, isPaused, isConnected, targetTab } = context;
    const hasLandmarks = Boolean(leftHand?.landmarks[8] || rightHand?.landmarks[8]);
    if (
      !liveControlEnabled ||
      isPaused ||
      !isConnected ||
      targetTab?.hasWebsitePermission === false ||
      !isControllableWebpageTab(targetTab)
    ) {
      if (hasLandmarks && performance.now() - lastCursorBlockLogAt >= 1000) {
        lastCursorBlockLogAt = performance.now();
        console.warn('[VisualFlow cursor] blocked before bridge dispatch', {
          liveControlEnabled,
          isPaused,
          isConnected,
          hasWebsitePermission: targetTab?.hasWebsitePermission,
          isControllable: isControllableWebpageTab(targetTab),
          targetTabId: targetTab?.tabId,
          targetUrl: targetTab?.url,
        });
      }
      this.hideCursor();
      return;
    }

    const preferred = this.preferredCursorHand === 'Left' ? leftHand : rightHand;
    const other = this.preferredCursorHand === 'Left' ? rightHand : leftHand;
    const hand = preferred?.landmarks[8]
      ? preferred
      : other?.landmarks[8]
        ? other
        : leftHand && rightHand
          ? rightHand.score >= leftHand.score ? rightHand : leftHand
          : rightHand ?? leftHand;

    if (!hand?.landmarks[8]) {
      if (this.cursorWasVisible) {
        this.cursorLostAt ??= performance.now();
        if (performance.now() - this.cursorLostAt >= CURSOR_HAND_LOSS_GRACE_MS) {
          this.hideCursor();
        }
      }
      return;
    }

    this.cursorLostAt = null;
    const tip = hand.landmarks[8];
    const rawNormX = Math.min(Math.max(1 - tip.x, 0), 1);
    const rawNormY = Math.min(Math.max(tip.y, 0), 1);
    if (!this.cursorInitialized) {
      this.smoothedNormX = rawNormX;
      this.smoothedNormY = rawNormY;
      this.cursorInitialized = true;
    } else {
      this.smoothedNormX += (rawNormX - this.smoothedNormX) * 0.8;
      this.smoothedNormY += (rawNormY - this.smoothedNormY) * 0.8;
    }
    this.cursorWasVisible = true;
    const now = performance.now();
    if (now - lastCursorDiagnosticAt >= 1000) {
      lastCursorDiagnosticAt = now;
      console.debug('[VisualFlow cursor] raw landmark 8', {
        x: tip.x,
        y: tip.y,
        mappedX: this.smoothedNormX,
        mappedY: this.smoothedNormY,
        beforeGestureClassification: true,
        target: targetTab?.tabId,
      });
    }
    this.dispatchCursor(this.smoothedNormX, this.smoothedNormY, true);
  }

  private pickPrimaryHand(
    leftHand: DetectedHand | null,
    rightHand: DetectedHand | null
  ): DetectedHand | null {
    if (rightHand?.gesture && leftHand?.gesture) {
      return rightHand.gesture.confidence >= leftHand.gesture.confidence
        ? rightHand
        : leftHand;
    }
    return rightHand?.gesture
      ? rightHand
      : leftHand?.gesture
        ? leftHand
        : rightHand ?? leftHand;
  }

  public processFrame(params: {
    leftHand: DetectedHand | null;
    rightHand: DetectedHand | null;
    liveControlEnabled: boolean;
    isPaused: boolean;
    isConnected: boolean;
    targetTab: ActiveTabInfo | null;
    callbacks: WebGestureDispatchCallbacks;
  }): GestureMatch | null {
    const {
      leftHand,
      rightHand,
      liveControlEnabled,
      isPaused,
      isConnected,
      targetTab,
      callbacks,
    } = params;

    const now = performance.now();
    const primaryHand = this.pickPrimaryHand(leftHand, rightHand);
    const activeGesture = primaryHand?.gesture ?? null;

    const anyOpenPalm =
      leftHand?.gesture?.id === 'open-palm' ||
      rightHand?.gesture?.id === 'open-palm';

    // Open Palm pauses immediately; a classified non-palm gesture resumes.
    if (anyOpenPalm) {
      if (!this.openPalmHolding) {
        this.openPalmHolding = true;
        this.resumeGestureToIgnore = null;
        this.resumeGestureClearFrames = 0;
        if (this.cursorFromRawLandmarks) this.resetDwell(callbacks);
        else this.resetCursorAndDwell(callbacks);
        callbacks.onOpenPalmPauseChange(true);
      }
    } else if (this.openPalmHolding) {
      if (activeGesture) {
        this.openPalmHolding = false;
        this.resumeGestureToIgnore = activeGesture.id;
        this.resumeGestureClearFrames = 0;
        callbacks.onOpenPalmPauseChange(false);
      }
    }

    // When Live Control is OFF or extension disconnected: detect gestures only,
    // never execute browser actions.
    if (!liveControlEnabled || !isConnected) {
      this.resetCursorAndDwell(callbacks);
      return activeGesture;
    }

    if (isPaused || this.openPalmHolding) {
      if (this.cursorFromRawLandmarks && !isPaused) this.resetDwell(callbacks);
      else this.resetCursorAndDwell(callbacks);
      return activeGesture;
    }

    // Only dispatch webpage actions whenWebsite Access permission is granted and the target tab is a controllable HTTP/HTTPS webpage
    if (
      targetTab?.hasWebsitePermission === false ||
      !isControllableWebpageTab(targetTab)
    ) {
      if (primaryHand && now - lastCursorBlockLogAt >= 1000) {
        lastCursorBlockLogAt = now;
        console.warn('[VisualFlow action] blocked', {
          gesture: activeGesture?.id ?? null,
          handDetected: true,
          connected: isConnected,
          permission: targetTab?.hasWebsitePermission,
          target: targetTab?.url,
        });
      }
      this.resetCursorAndDwell(callbacks);
      return activeGesture;
    }

    const pointingHand =
      rightHand?.gesture?.id === 'pointing'
        ? rightHand
        : leftHand?.gesture?.id === 'pointing'
          ? leftHand
          : null;
    if (pointingHand) this.preferredCursorHand = pointingHand.handedness;
    const cursorHand =
      pointingHand?.landmarks[8]
        ? pointingHand
        : primaryHand?.landmarks[8]
          ? primaryHand
          : null;

    // Track the index fingertip whenever a hand is present; pointing-only dwell click remains below.
    if (cursorHand && !this.cursorFromRawLandmarks) {
      const tip = cursorHand.landmarks[8];
      const rawNormX = Math.min(Math.max(1 - tip.x, 0), 1);
      const rawNormY = Math.min(Math.max(tip.y, 0), 1);

      if (!this.cursorInitialized) {
        this.smoothedNormX = rawNormX;
        this.smoothedNormY = rawNormY;
        this.cursorInitialized = true;
      } else {
        this.smoothedNormX += (rawNormX - this.smoothedNormX) * 0.8;
        this.smoothedNormY += (rawNormY - this.smoothedNormY) * 0.8;
      }

      this.cursorWasVisible = true;
      if (now - lastCursorDiagnosticAt >= 1000) {
        lastCursorDiagnosticAt = now;
        console.debug('[VisualFlow action] cursor landmark', {
          x: tip.x,
          y: tip.y,
          mappedX: this.smoothedNormX,
          mappedY: this.smoothedNormY,
          target: targetTab?.tabId,
        });
      }
      this.dispatchCursor(this.smoothedNormX, this.smoothedNormY, true);
    }

    if (this.resumeGestureToIgnore) {
      if (activeGesture?.id === this.resumeGestureToIgnore) {
        this.resumeGestureClearFrames = 0;
        this.resetDwell(callbacks);
        return activeGesture;
      }
      if (activeGesture) {
        this.resumeGestureToIgnore = null;
        this.resumeGestureClearFrames = 0;
      } else {
        this.resumeGestureClearFrames += 1;
        if (this.resumeGestureClearFrames >= 3) {
          this.resumeGestureToIgnore = null;
          this.resumeGestureClearFrames = 0;
        }
        this.resetDwell(callbacks);
        return activeGesture;
      }
    }

    // Preserve the existing pointing gesture requirement for dwell-to-click.
    if (pointingHand && pointingHand.landmarks[8]) {
      if (this.dwellStartAt === null) {
        this.dwellStartAt = now;
        this.dwellAnchorX = this.smoothedNormX;
        this.dwellAnchorY = this.smoothedNormY;
        this.dwellClickedForHold = false;
        callbacks.onPointingProgress?.(0);
      } else {
        const drift = Math.hypot(
          this.smoothedNormX - this.dwellAnchorX,
          this.smoothedNormY - this.dwellAnchorY
        );

        if (drift > POINT_DWELL_MAX_DRIFT) {
          this.dwellStartAt = now;
          this.dwellAnchorX = this.smoothedNormX;
          this.dwellAnchorY = this.smoothedNormY;
          this.dwellClickedForHold = false;
          callbacks.onPointingProgress?.(0);
        } else if (!this.dwellClickedForHold) {
          const elapsed = now - this.dwellStartAt;
          const progress = Math.min(100, Math.round((elapsed / POINT_DWELL_MS) * 100));
          callbacks.onPointingProgress?.(progress);

          if (
            elapsed >= POINT_DWELL_MS &&
            now - this.lastClickAt >= ACTION_COOLDOWN_MS.click &&
            !this.inFlight
          ) {
            this.dwellClickedForHold = true;
            this.lastClickAt = now;
            callbacks.onPointingProgress?.(100);
            void this.runAsync(
              async () => {
                const res = await clickWebpageAtPoint(
                  this.smoothedNormX,
                  this.smoothedNormY
                );
                const label =
                  res.element?.text ||
                  res.element?.ariaLabel ||
                  res.element?.title ||
                  res.element?.tag ||
                  'element';
                callbacks.onActionExecuted(
                  'Point Click',
                  `Clicked webpage element: ${label}`
                );
              },
              'Point Click Failed',
              callbacks
            );
          }
        }
      }

      return activeGesture;
    }

    if (this.cursorFromRawLandmarks) {
      this.resetDwell(callbacks);
    } else if (cursorHand) {
      this.resetDwell(callbacks);
    } else {
      this.resetCursorAndDwell(callbacks);
    }

    if (!activeGesture || this.inFlight) {
      return activeGesture;
    }

    // Swipe Up / Down -> Scroll Up / Down
    if (
      (activeGesture.id === 'swipe-up' || activeGesture.id === 'swipe-down') &&
      now - this.lastScrollAt >= SWIPE_ACTION_COOLDOWN_MS
    ) {
      this.lastScrollAt = now;
      const command = activeGesture.id === 'swipe-up' ? 'SCROLL_UP' : 'SCROLL_DOWN';
      const label = activeGesture.id === 'swipe-up' ? 'Scroll Up' : 'Scroll Down';
      console.info('[VisualFlow action] dispatch', { gesture: activeGesture.id, command, target: targetTab?.tabId });

      void this.runAsync(
        async () => {
          await scrollWebpage({ command, amount: 520, smooth: true });
          callbacks.onActionExecuted(label, `${label} triggered via ${activeGesture.name}.`);
        },
        `${label} Failed`,
        callbacks
      );
      return activeGesture;
    }

    // Swipe Left / Right -> Browser Back / Forward
    if (
      (activeGesture.id === 'swipe-left' || activeGesture.id === 'swipe-right') &&
      now - this.lastNavigationAt >= SWIPE_ACTION_COOLDOWN_MS
    ) {
      this.lastNavigationAt = now;
      const command = activeGesture.id === 'swipe-left' ? 'GO_BACK' : 'GO_FORWARD';
      const label = activeGesture.id === 'swipe-left' ? 'Browser Back' : 'Browser Forward';
      console.info('[VisualFlow action] dispatch', { gesture: activeGesture.id, command, target: targetTab?.tabId });

      void this.runAsync(
        async () => {
          await executeBrowserCommand({ type: command });
          callbacks.onActionExecuted(label, `${label} triggered via ${activeGesture.name}.`);
        },
        `${label} Failed`,
        callbacks
      );
      return activeGesture;
    }

    // Play / Pause video only (Thumbs Up -> Play, Closed Fist -> Pause)
    // Does not pause or disable hand tracking or gesture recognition.
    if (
      (activeGesture.id === 'play' || activeGesture.id === 'pause') &&
      now - this.lastMediaAt >= ACTION_COOLDOWN_MS.media
    ) {
      this.lastMediaAt = now;
      const command = activeGesture.id === 'play' ? 'MEDIA_PLAY' : 'MEDIA_PAUSE';
      const label = activeGesture.id === 'play' ? 'Play Video' : 'Pause Video';

      void this.runAsync(
        async () => {
          await executeBrowserCommand({ type: command });
          callbacks.onActionExecuted(label, `${label} triggered via ${activeGesture.name}.`);
        },
        `${label} Failed`,
        callbacks
      );
      return activeGesture;
    }

    return activeGesture;
  }

  private resetCursorAndDwell(callbacks: WebGestureDispatchCallbacks): void {
    this.resetDwell(callbacks);
    this.hideCursor();
  }

  private hideCursor(): void {
    this.cursorInitialized = false;
    this.cursorLostAt = null;

    if (this.cursorWasVisible) {
      this.cursorWasVisible = false;
      this.dispatchCursor(this.smoothedNormX, this.smoothedNormY, false);
    }
  }

  private resetDwell(callbacks: WebGestureDispatchCallbacks): void {
    this.dwellStartAt = null;
    this.dwellClickedForHold = false;
    callbacks.onPointingProgress?.(0);
  }

  private dispatchCursor(x: number, y: number, visible: boolean): void {
    void moveWebpageCursor(x, y, visible).then((result) => {
      const now = performance.now();
      if (now - lastCursorDiagnosticAt >= 1000) {
        lastCursorDiagnosticAt = now;
        console.debug('[VisualFlow cursor] bridge dispatch requested', {
          x,
          y,
          visible,
          success: result.success,
        });
      }
    }).catch((error: unknown) => {
      const now = performance.now();
      if (now - lastCursorDiagnosticAt >= 1000) {
        lastCursorDiagnosticAt = now;
        console.warn('[VisualFlow action] cursor dispatch failed', error);
      }
    });
  }

  private async runAsync(
    fn: () => Promise<void>,
    errorSummary: string,
    callbacks: WebGestureDispatchCallbacks
  ): Promise<void> {
    this.inFlight = true;
    try {
      await fn();
    } catch (error) {
      const msg =
        error instanceof Error ? error.message : 'Gesture browser action failed.';
      console.error('[VisualFlow action] execution failed', { summary: errorSummary, error: msg });
      callbacks.onActionError(errorSummary, msg);
    } finally {
      this.inFlight = false;
    }
  }
}
