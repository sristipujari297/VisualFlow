import { DetectedHand, HandSide } from './HandTypes';

export interface VirtualCursorState {
  x: number;
  y: number;
  visible: boolean;
  activeHand: HandSide | null;
}

const SMOOTHING_ALPHA = 0.35;
const EDGE_MARGIN_PX = 8;
const CURSOR_CLICK_GRACE_MS = 450;
const CLICK_COOLDOWN_MS = 450;

export class VirtualCursor {
  private currentX = 0;
  private currentY = 0;
  private initialized = false;
  private lastPointingAt = 0;
  private lastPointingHand: HandSide | null = null;
  private clickLatched = false;
  private lastClickAt = 0;

  private triggerClickAtCursor(x: number, y: number): void {
    if (typeof document === 'undefined') return;
    const hit = document.elementFromPoint(x, y);
    if (!hit) return;

    const target =
      hit.closest<HTMLElement>(
        'button, a, [role="button"], [role="row"], input, select, textarea, [tabindex]'
      ) ?? (hit instanceof HTMLElement ? hit : null);

    if (target && !target.hasAttribute('disabled')) {
      target.click();
    }
  }

  public update(
    leftHand: DetectedHand | null,
    rightHand: DetectedHand | null,
    timestamp = performance.now()
  ): VirtualCursorState {
    const pointingHand =
      rightHand?.gesture?.id === 'pointing'
        ? rightHand
        : leftHand?.gesture?.id === 'pointing'
          ? leftHand
          : null;

    const clickHand =
      rightHand?.gesture?.id === 'open-palm'
        ? rightHand
        : leftHand?.gesture?.id === 'open-palm'
          ? leftHand
          : null;

    if (pointingHand) {
      this.lastPointingAt = timestamp;
      this.lastPointingHand = pointingHand.handedness;
    }

    const cursorModeActive =
      Boolean(pointingHand) ||
      (this.initialized && timestamp - this.lastPointingAt <= CURSOR_CLICK_GRACE_MS);

    // Open Palm-to-click when virtual cursor mode is active; Pinch remains for zoom, Thumbs Up for Play, Fist for Pause
    if (!clickHand) {
      this.clickLatched = false;
    } else if (
      cursorModeActive &&
      !this.clickLatched &&
      timestamp - this.lastClickAt >= CLICK_COOLDOWN_MS
    ) {
      this.clickLatched = true;
      this.lastClickAt = timestamp;
      this.triggerClickAtCursor(
        Math.round(this.currentX),
        Math.round(this.currentY)
      );
    }

    const indexTip = pointingHand?.landmarks[8];
    if (pointingHand && indexTip && typeof window !== 'undefined') {
      const vw = window.innerWidth;
      const vh = window.innerHeight;

      const rawX = (1 - indexTip.x) * vw;
      const rawY = indexTip.y * vh;

      const targetX = Math.min(Math.max(rawX, EDGE_MARGIN_PX), vw - EDGE_MARGIN_PX);
      const targetY = Math.min(Math.max(rawY, EDGE_MARGIN_PX), vh - EDGE_MARGIN_PX);

      if (!this.initialized) {
        this.currentX = targetX;
        this.currentY = targetY;
        this.initialized = true;
      } else {
        this.currentX += (targetX - this.currentX) * SMOOTHING_ALPHA;
        this.currentY += (targetY - this.currentY) * SMOOTHING_ALPHA;
      }

      return {
        x: Math.round(this.currentX),
        y: Math.round(this.currentY),
        visible: true,
        activeHand: pointingHand.handedness,
      };
    }

    // Keep cursor visible during brief Pointing -> Open Palm transition for click
    if (cursorModeActive && clickHand) {
      return {
        x: Math.round(this.currentX),
        y: Math.round(this.currentY),
        visible: true,
        activeHand: this.lastPointingHand,
      };
    }

    this.initialized = false;
    this.lastPointingHand = null;
    return {
      x: this.currentX,
      y: this.currentY,
      visible: false,
      activeHand: null,
    };
  }

  public reset(): void {
    this.initialized = false;
    this.lastPointingAt = 0;
    this.lastPointingHand = null;
    this.clickLatched = false;
  }
}

export default VirtualCursor;
