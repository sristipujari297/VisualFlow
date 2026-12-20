import { GESTURE_METADATA } from './HandTypes';
import type { GestureId } from './HandTypes';

export interface HandCalibrationSpec {
  id: GestureId;
  label: string;
  assignedAction: string;
  instructions: string;
  kind: 'dynamic' | 'static';
}

export const HAND_CALIBRATION_SPECS: HandCalibrationSpec[] = [
  {
    id: 'swipe-right',
    label: GESTURE_METADATA['swipe-right'].name,
    assignedAction: GESTURE_METADATA['swipe-right'].mappedAction,
    instructions: 'Swipe your hand smoothly to the right, then pause briefly.',
    kind: 'dynamic',
  },
  {
    id: 'swipe-left',
    label: GESTURE_METADATA['swipe-left'].name,
    assignedAction: GESTURE_METADATA['swipe-left'].mappedAction,
    instructions: 'Swipe your hand smoothly to the left, then pause briefly.',
    kind: 'dynamic',
  },
  {
    id: 'swipe-up',
    label: GESTURE_METADATA['swipe-up'].name,
    assignedAction: GESTURE_METADATA['swipe-up'].mappedAction,
    instructions: 'Swipe your hand smoothly upward, then pause briefly.',
    kind: 'dynamic',
  },
  {
    id: 'swipe-down',
    label: GESTURE_METADATA['swipe-down'].name,
    assignedAction: GESTURE_METADATA['swipe-down'].mappedAction,
    instructions: 'Swipe your hand smoothly downward, then pause briefly.',
    kind: 'dynamic',
  },
  {
    id: 'pointing',
    label: GESTURE_METADATA.pointing.name,
    assignedAction: GESTURE_METADATA.pointing.mappedAction,
    instructions: 'Extend your index finger toward the camera, then relax.',
    kind: 'static',
  },
  {
    id: 'open-palm',
    label: GESTURE_METADATA['open-palm'].name,
    assignedAction: GESTURE_METADATA['open-palm'].mappedAction,
    instructions: 'Hold an open palm facing the camera, then relax.',
    kind: 'static',
  },
];

export const DEFAULT_HAND_REPETITIONS = 3;
export const DEFAULT_SWIPE_ACTIVATION_RATIO = 0.75;
export const MIN_SWIPE_NOISE_FLOOR = 0.06;

export interface SwipeSample {
  displacement: number;
  durationMs: number;
  velocity: number;
}

export interface PersonalisedSwipeThresholds {
  swipeRight?: number;
  swipeLeft?: number;
  swipeUp?: number;
  swipeDown?: number;
}

export interface HandDetectionVerification {
  verified: boolean;
  stableDurationMs: number;
  timestampMs: number;
}

export interface HandGestureCalibrationRecord {
  gestureId: GestureId;
  label: string;
  assignedAction: string;
  repetitionsCompleted: number;
  targetRepetitions: number;
  confidenceSamples: number[];
  samples?: SwipeSample[];
  comfortableDisplacement?: number | null;
  activationThreshold?: number | null;
  status: 'completed' | 'skipped';
  enabled: boolean;
  timestampMs: number;
}

export interface HandCalibrationSession {
  detection: HandDetectionVerification | null;
  personalisedThresholds: PersonalisedSwipeThresholds;
  gestures: Partial<Record<GestureId, HandGestureCalibrationRecord>>;
}

export function createEmptyHandCalibrationSession(): HandCalibrationSession {
  return {
    detection: null,
    personalisedThresholds: {},
    gestures: {},
  };
}

export function isHandCalibrationComplete(
  session: HandCalibrationSession
): boolean {
  if (!session.detection?.verified) return false;

  const allHandled = HAND_CALIBRATION_SPECS.every((spec) =>
    Boolean(session.gestures[spec.id])
  );
  if (!allHandled) return false;

  return HAND_CALIBRATION_SPECS.some((spec) => {
    const rec = session.gestures[spec.id];
    return rec?.status === 'completed' && rec.enabled;
  });
}

export function computeMedian(values: number[]): number {
  if (values.length === 0) return 0;
  const sorted = [...values].sort((a, b) => a - b);
  const mid = Math.floor(sorted.length / 2);
  if (sorted.length % 2 === 0) {
    return (sorted[mid - 1] + sorted[mid]) / 2;
  }
  return sorted[mid];
}

export function calculateSwipeThreshold(
  displacements: number[],
  ratio = DEFAULT_SWIPE_ACTIVATION_RATIO
):
  | { ok: true; comfortableDisplacement: number; activationThreshold: number }
  | { ok: false; reason: string } {
  const valid = displacements.filter((d) => Number.isFinite(d) && d > 0);
  if (valid.length === 0) {
    return { ok: false, reason: 'No valid swipe measurements recorded.' };
  }

  const comfortableDisplacement = computeMedian(valid);
  const activationThreshold = comfortableDisplacement * ratio;

  if (
    !Number.isFinite(activationThreshold) ||
    activationThreshold <= MIN_SWIPE_NOISE_FLOOR
  ) {
    return {
      ok: false,
      reason:
        'Swipe movement was too small to distinguish from resting hand noise.',
    };
  }

  return {
    ok: true,
    comfortableDisplacement,
    activationThreshold,
  };
}
