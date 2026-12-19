import {
  GESTURE_METADATA,
  GestureMatch,
  HandLandmarkPoint,
  HandSide,
  LANDMARKS_PER_HAND,
} from './HandTypes';
import { getPalmScale, isFingerCurled, isFingerExtended } from './PalmDetector';

interface TrajectorySample {
  screenX: number;
  screenY: number;
  timestamp: number;
}

interface PerHandSwipeState {
  samples: TrajectorySample[];
  cooldownUntil: number;
  activeSwipe: { match: GestureMatch; expiresAt: number } | null;
}

const WINDOW_MS = 320;
const COOLDOWN_MS = 680;
const DISPLAY_HOLD_MS = 720;
const MIN_DISPLACEMENT_X = 0.16;
const MIN_DISPLACEMENT_Y = 0.15;
const MAX_VERTICAL_RATIO = 0.68;
const MAX_HORIZONTAL_RATIO = 0.68;

function isSwipePosture(landmarks: HandLandmarkPoint[]): boolean {
  const palmScale = getPalmScale(landmarks);
  const indexExt = isFingerExtended(landmarks, 5, 6, 8);
  const middleExt = isFingerExtended(landmarks, 9, 10, 12);
  const ringCurled = isFingerCurled(landmarks, 13, 14, 16);
  const pinkyCurled = isFingerCurled(landmarks, 17, 18, 20);

  const thumbOutDist =
    Math.hypot(landmarks[4].x - landmarks[5].x, landmarks[4].y - landmarks[5].y) /
    palmScale;
  const thumbToMiddleMcp =
    Math.hypot(landmarks[4].x - landmarks[9].x, landmarks[4].y - landmarks[9].y) /
    palmScale;
  const thumbExtended =
    thumbOutDist > 0.42 &&
    thumbToMiddleMcp > 0.45 &&
    Math.hypot(landmarks[4].x - landmarks[2].x, landmarks[4].y - landmarks[2].y) >
      Math.hypot(landmarks[3].x - landmarks[2].x, landmarks[3].y - landmarks[2].y);

  return thumbExtended && indexExt && middleExt && ringCurled && pinkyCurled;
}

/**
 * Stateful swipe detector maintaining independent trajectory buffers for Left and Right hands.
 */
export class SwipeDetector {
  private states: Record<HandSide, PerHandSwipeState> = {
    Left: { samples: [], cooldownUntil: 0, activeSwipe: null },
    Right: { samples: [], cooldownUntil: 0, activeSwipe: null },
  };

  public detect(
    hand: HandSide,
    landmarks: HandLandmarkPoint[],
    timestamp: number
  ): GestureMatch | null {
    if (landmarks.length < LANDMARKS_PER_HAND) {
      return null;
    }

    const state = this.states[hand];

    if (!isSwipePosture(landmarks)) {
      state.samples = [];
      if (state.activeSwipe && timestamp < state.activeSwipe.expiresAt) {
        return state.activeSwipe.match;
      }
      state.activeSwipe = null;
      return null;
    }

    // Use mirrored screen X (1 - rawX) so physical rightward motion = Swipe Right
    const anchorRawX = (landmarks[0].x + landmarks[9].x) * 0.5;
    const anchorRawY = (landmarks[0].y + landmarks[9].y) * 0.5;
    const screenX = 1 - anchorRawX;
    const screenY = anchorRawY;

    state.samples.push({ screenX, screenY, timestamp });
    const cutoff = timestamp - WINDOW_MS;
    while (state.samples.length > 0 && state.samples[0].timestamp < cutoff) {
      state.samples.shift();
    }

    if (timestamp >= state.cooldownUntil && state.samples.length >= 4) {
      const first = state.samples[0];
      const last = state.samples[state.samples.length - 1];
      const dt = last.timestamp - first.timestamp;

      if (dt >= 70) {
        const dx = last.screenX - first.screenX;
        const dy = last.screenY - first.screenY;
        const absDx = Math.abs(dx);
        const absDy = Math.abs(dy);

        if (absDx >= MIN_DISPLACEMENT_X && absDy <= absDx * MAX_VERTICAL_RATIO) {
          const id = dx > 0 ? 'swipe-right' : 'swipe-left';
          const speedScore = Math.min(1, absDx / 0.34);
          const confidence = Math.min(99, Math.round(86 + speedScore * 12));

          const match: GestureMatch = {
            id,
            ...GESTURE_METADATA[id],
            confidence,
          };

          state.cooldownUntil = timestamp + COOLDOWN_MS;
          state.activeSwipe = {
            match,
            expiresAt: timestamp + DISPLAY_HOLD_MS,
          };
          state.samples = [];
          return match;
        }

        // Vertical motion (screenY decreases when moving upward, increases when moving downward)
        if (absDy >= MIN_DISPLACEMENT_Y && absDx <= absDy * MAX_HORIZONTAL_RATIO) {
          const id = dy < 0 ? 'swipe-up' : 'swipe-down';
          const speedScore = Math.min(1, absDy / 0.32);
          const confidence = Math.min(99, Math.round(86 + speedScore * 12));

          const match: GestureMatch = {
            id,
            ...GESTURE_METADATA[id],
            confidence,
          };

          state.cooldownUntil = timestamp + COOLDOWN_MS;
          state.activeSwipe = {
            match,
            expiresAt: timestamp + DISPLAY_HOLD_MS,
          };
          state.samples = [];
          return match;
        }
      }
    }

    if (state.activeSwipe && timestamp < state.activeSwipe.expiresAt) {
      return state.activeSwipe.match;
    }

    state.activeSwipe = null;
    return null;
  }

  public clearHand(hand: HandSide): void {
    this.states[hand] = {
      samples: [],
      cooldownUntil: 0,
      activeSwipe: null,
    };
  }

  public resetAll(): void {
    this.clearHand('Left');
    this.clearHand('Right');
  }
}

export default SwipeDetector;
