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

const POINT_DWELL_MS = 900;
const POINT_DWELL_MAX_DRIFT = 0.055;
const CURSOR_SEND_INTERVAL_MS = 95;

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
  private lastCursorSentAt = 0;

  private openPalmHolding = false;
  private openPalmClearFrames = 0;
  private cursorWasVisible = false;

  private dwellStartAt: number | null = null;
  private dwellAnchorX = 0;
  private dwellAnchorY = 0;
  private dwellClickedForHold = false;

  private smoothedNormX = 0.5;
  private smoothedNormY = 0.5;
  private cursorInitialized = false;

  private inFlight = false;

  public reset(): void {
    this.openPalmHolding = false;
    this.openPalmClearFrames = 0;
    this.dwellStartAt = null;
    this.dwellClickedForHold = false;
    this.cursorInitialized = false;
    if (this.cursorWasVisible) {
      this.cursorWasVisible = false;
      void moveWebpageCursor(0.5, 0.5, false).catch(() => {});
    }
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

    // Open Palm hold-to-pause: engages immediately when Open Palm is shown
    // and automatically clears once Open Palm is released for 3 frames.
    if (anyOpenPalm) {
      this.openPalmClearFrames = 0;
      if (!this.openPalmHolding) {
        this.openPalmHolding = true;
        this.resetCursorAndDwell(callbacks);
        callbacks.onOpenPalmPauseChange(true);
      }
    } else if (this.openPalmHolding) {
      this.openPalmClearFrames += 1;
      if (this.openPalmClearFrames >= 3) {
        this.openPalmHolding = false;
        this.openPalmClearFrames = 0;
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
      this.resetCursorAndDwell(callbacks);
      return activeGesture;
    }

    // Only dispatch webpage actions whenWebsite Access permission is granted and the target tab is a controllable HTTP/HTTPS webpage
    if (
      targetTab?.hasWebsitePermission === false ||
      !isControllableWebpageTab(targetTab)
    ) {
      this.resetCursorAndDwell(callbacks);
      return activeGesture;
    }

    const pointingHand =
      rightHand?.gesture?.id === 'pointing'
        ? rightHand
        : leftHand?.gesture?.id === 'pointing'
          ? leftHand
          : null;

    // Pointing gesture -> Move remote cursor on target webpage & dwell-to-click/select
    if (pointingHand && pointingHand.landmarks[8]) {
      const tip = pointingHand.landmarks[8];
      const rawNormX = Math.min(Math.max(1 - tip.x, 0.01), 0.99);
      const rawNormY = Math.min(Math.max(tip.y, 0.01), 0.99);

      if (!this.cursorInitialized) {
        this.smoothedNormX = rawNormX;
        this.smoothedNormY = rawNormY;
        this.cursorInitialized = true;
      } else {
        this.smoothedNormX += (rawNormX - this.smoothedNormX) * 0.35;
        this.smoothedNormY += (rawNormY - this.smoothedNormY) * 0.35;
      }

      if (now - this.lastCursorSentAt >= CURSOR_SEND_INTERVAL_MS) {
        this.lastCursorSentAt = now;
        this.cursorWasVisible = true;
        void moveWebpageCursor(
          this.smoothedNormX,
          this.smoothedNormY,
          true
        ).catch(() => {});
      }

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

    this.resetCursorAndDwell(callbacks);

    if (!activeGesture || this.inFlight) {
      return activeGesture;
    }

    // Swipe Up / Down -> Scroll Up / Down
    if (
      (activeGesture.id === 'swipe-up' || activeGesture.id === 'swipe-down') &&
      now - this.lastScrollAt >= ACTION_COOLDOWN_MS.scroll
    ) {
      this.lastScrollAt = now;
      const command = activeGesture.id === 'swipe-up' ? 'SCROLL_UP' : 'SCROLL_DOWN';
      const label = activeGesture.id === 'swipe-up' ? 'Scroll Up' : 'Scroll Down';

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
      now - this.lastNavigationAt >= ACTION_COOLDOWN_MS.navigation
    ) {
      this.lastNavigationAt = now;
      const command = activeGesture.id === 'swipe-left' ? 'GO_BACK' : 'GO_FORWARD';
      const label = activeGesture.id === 'swipe-left' ? 'Browser Back' : 'Browser Forward';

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
    this.dwellStartAt = null;
    this.dwellClickedForHold = false;
    this.cursorInitialized = false;
    callbacks.onPointingProgress?.(0);

    if (this.cursorWasVisible) {
      this.cursorWasVisible = false;
      void moveWebpageCursor(this.smoothedNormX, this.smoothedNormY, false).catch(
        () => {}
      );
    }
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
      callbacks.onActionError(errorSummary, msg);
    } finally {
      this.inFlight = false;
    }
  }
}
