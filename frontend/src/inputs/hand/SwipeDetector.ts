import {
  GESTURE_METADATA,
  GestureMatch,
  HandLandmarkPoint,
  HandSide,
  LANDMARKS_PER_HAND,
} from './HandTypes';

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
const MAX_VERTICAL_RATIO = 0.68;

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
        const dy = Math.abs(last.screenY - first.screenY);
        const absDx = Math.abs(dx);

        if (absDx >= MIN_DISPLACEMENT_X && dy <= absDx * MAX_VERTICAL_RATIO) {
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
