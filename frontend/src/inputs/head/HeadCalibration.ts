import type {
  GestureRecognitionConfig,
  HeadAngles,
  IntentionalHeadMovement,
  PerGestureThresholds,
} from './HeadTypes';

export type HeadGestureId =
  | 'turn-left'
  | 'turn-right'
  | 'look-up'
  | 'look-down'
  | 'tilt-left'
  | 'tilt-right';

export type GestureAxis = 'yaw' | 'pitch' | 'roll';
export type GestureDirection = 1 | -1;

export interface GestureCalibrationSpec {
  id: HeadGestureId;
  label: string;
  assignedAction: string;
  axis: GestureAxis;
  direction: GestureDirection;
  instructions: string;
}

export const GESTURE_CALIBRATION_SPECS: GestureCalibrationSpec[] = [
  {
    id: 'turn-left',
    label: 'Turn left',
    assignedAction: 'Previous page or slide',
    axis: 'yaw',
    direction: -1,
    instructions: 'Turn your head comfortably to the left and hold briefly.',
  },
  {
    id: 'turn-right',
    label: 'Turn right',
    assignedAction: 'Next page or slide',
    axis: 'yaw',
    direction: 1,
    instructions: 'Turn your head comfortably to the right and hold briefly.',
  },
  {
    id: 'look-up',
    label: 'Look up',
    assignedAction: 'Scroll up on web',
    axis: 'pitch',
    direction: 1,
    instructions: 'Tilt your chin slightly upward and hold briefly.',
  },
  {
    id: 'look-down',
    label: 'Look down',
    assignedAction: 'Scroll down on web',
    axis: 'pitch',
    direction: -1,
    instructions: 'Tilt your chin slightly downward and hold briefly.',
  },
  {
    id: 'tilt-left',
    label: 'Tilt left',
    assignedAction: 'Go backward on web',
    axis: 'roll',
    direction: -1,
    instructions: 'Tilt your head toward your left shoulder and hold briefly.',
  },
  {
    id: 'tilt-right',
    label: 'Tilt right',
    assignedAction: 'Go forward on web',
    axis: 'roll',
    direction: 1,
    instructions: 'Tilt your head toward your right shoulder and hold briefly.',
  },
];

export const DEFAULT_GESTURE_REPETITIONS = 3;
export const CALIBRATION_MIN_MOVEMENT_DEG = 6;
export const CALIBRATION_NEUTRAL_DEAD_ZONE_DEG = 5;
export const DEFAULT_ACTIVATION_PERCENTAGE = 0.75;

export interface NeutralCalibrationResult {
  neutralAngles: HeadAngles;
  sampleCount: number;
  stdDev: HeadAngles;
  timestampMs: number;
}

export interface GestureCalibrationRecord {
  gestureId: HeadGestureId;
  label: string;
  assignedAction: string;
  axis: GestureAxis;
  direction: GestureDirection;
  repetitions: number[];
  representativeAngle: number | null;
  comfortableAngle: number | null;
  activationThreshold: number | null;
  status: 'completed' | 'skipped';
  enabled: boolean;
  timestampMs: number;
}

export interface HeadCalibrationSession {
  neutral: NeutralCalibrationResult | null;
  neutralTolerance: number;
  holdDurationMs: number;
  cooldownMs: number;
  gestures: Partial<Record<HeadGestureId, GestureCalibrationRecord>>;
}

export interface NeutralValidationOptions {
  maxStdDevDeg?: number;
  minSamples?: number;
}

export type NeutralValidationOutcome =
  | { ok: true; result: NeutralCalibrationResult }
  | { ok: false; reason: string };

export function createEmptyCalibrationSession(): HeadCalibrationSession {
  return {
    neutral: null,
    neutralTolerance: CALIBRATION_NEUTRAL_DEAD_ZONE_DEG,
    holdDurationMs: 450,
    cooldownMs: 800,
    gestures: {},
  };
}

function mean(values: number[]): number {
  return values.reduce((sum, v) => sum + v, 0) / values.length;
}

function stdDev(values: number[], avg: number): number {
  const variance =
    values.reduce((sum, v) => sum + (v - avg) ** 2, 0) / values.length;
  return Math.sqrt(variance);
}

export function validateNeutralSamples(
  samples: HeadAngles[],
  options: NeutralValidationOptions = {}
): NeutralValidationOutcome {
  const maxStdDevDeg = options.maxStdDevDeg ?? 3;
  const minSamples = options.minSamples ?? 15;

  const validSamples = samples.filter(
    (s) =>
      Number.isFinite(s.yaw) &&
      Number.isFinite(s.pitch) &&
      Number.isFinite(s.roll)
  );

  if (validSamples.length < minSamples) {
    return {
      ok: false,
      reason:
        'Not enough valid face readings were captured. Please keep your face clearly visible and try again.',
    };
  }

  const yaws = validSamples.map((s) => s.yaw);
  const pitches = validSamples.map((s) => s.pitch);
  const rolls = validSamples.map((s) => s.roll);

  const avgYaw = mean(yaws);
  const avgPitch = mean(pitches);
  const avgRoll = mean(rolls);

  const sdYaw = stdDev(yaws, avgYaw);
  const sdPitch = stdDev(pitches, avgPitch);
  const sdRoll = stdDev(rolls, avgRoll);

  if (
    sdYaw > maxStdDevDeg ||
    sdPitch > maxStdDevDeg ||
    sdRoll > maxStdDevDeg
  ) {
    return {
      ok: false,
      reason:
        'Too much head movement was detected during capture. Please sit comfortably and hold steady for 2 seconds.',
    };
  }

  return {
    ok: true,
    result: {
      neutralAngles: { yaw: avgYaw, pitch: avgPitch, roll: avgRoll },
      sampleCount: validSamples.length,
      stdDev: { yaw: sdYaw, pitch: sdPitch, roll: sdRoll },
      timestampMs: Date.now(),
    },
  };
}

export type GestureSampleEvaluation =
  | { kind: 'neutral' }
  | { kind: 'valid'; angle: number }
  | { kind: 'wrong'; message: string };

export function evaluateGestureSample(
  relativeAngles: HeadAngles,
  spec: GestureCalibrationSpec,
  minMovementDeg = CALIBRATION_MIN_MOVEMENT_DEG
): GestureSampleEvaluation {
  const targetVal = relativeAngles[spec.axis];
  const signedProgress = targetVal * spec.direction;

  const otherAxes = (['yaw', 'pitch', 'roll'] as GestureAxis[]).filter(
    (a) => a !== spec.axis
  );
  const maxOtherAbs = Math.max(
    ...otherAxes.map((a) => Math.abs(relativeAngles[a]))
  );

  if (signedProgress <= -minMovementDeg) {
    return {
      kind: 'wrong',
      message: `Opposite direction detected. Please ${spec.label.toLowerCase()} instead.`,
    };
  }

  if (
    signedProgress >= minMovementDeg &&
    maxOtherAbs > Math.abs(targetVal) * 1.15 &&
    maxOtherAbs >= minMovementDeg
  ) {
    return {
      kind: 'wrong',
      message: `Movement looks ambiguous. Try a cleaner ${spec.label.toLowerCase()} movement.`,
    };
  }

  if (signedProgress >= minMovementDeg) {
    return { kind: 'valid', angle: targetVal };
  }

  return { kind: 'neutral' };
}

export function computeRepresentativeAngle(samples: number[]): number {
  if (samples.length === 0) return 0;
  const sorted = [...samples].sort((a, b) => a - b);
  const mid = Math.floor(sorted.length / 2);
  if (sorted.length % 2 === 0) {
    return (sorted[mid - 1] + sorted[mid]) / 2;
  }
  return sorted[mid];
}

export type ThresholdCalculationOutcome =
  | {
      ok: true;
      comfortableAngle: number;
      activationThreshold: number;
      suggestedNeutralTolerance: number;
    }
  | { ok: false; reason: string };

export function calculatePersonalisedThreshold(
  repetitions: number[],
  neutralStdDevAxis = 0,
  activationPercentage = DEFAULT_ACTIVATION_PERCENTAGE
): ThresholdCalculationOutcome {
  const absReps = repetitions
    .map((r) => Math.abs(r))
    .filter((r) => Number.isFinite(r));

  if (absReps.length === 0) {
    return {
      ok: false,
      reason: 'No valid movement repetitions were recorded.',
    };
  }

  const comfortableAngle = computeRepresentativeAngle(absReps);
  const activationThreshold = comfortableAngle * activationPercentage;
  const minNoiseFloor = Math.max(3, neutralStdDevAxis * 2.5);

  if (!Number.isFinite(activationThreshold) || activationThreshold <= 0) {
    return {
      ok: false,
      reason: 'Calculated threshold is invalid. Please recalibrate this gesture.',
    };
  }

  if (activationThreshold <= minNoiseFloor) {
    return {
      ok: false,
      reason:
        'Movement range is too close to neutral tracking noise. Please perform a slightly clearer movement or skip this gesture.',
    };
  }

  const suggestedNeutralTolerance = Math.min(
    8,
    Math.max(3, activationThreshold * 0.5)
  );

  return {
    ok: true,
    comfortableAngle,
    activationThreshold,
    suggestedNeutralTolerance,
  };
}

export function buildPersonalisedGestureConfig(
  session: HeadCalibrationSession
): Partial<GestureRecognitionConfig> {
  const perGestureThresholds: PerGestureThresholds = {};
  const enabledGestures: Partial<Record<IntentionalHeadMovement, boolean>> = {};

  const idToMovement: Record<HeadGestureId, IntentionalHeadMovement> = {
    'turn-left': 'Turn Left',
    'turn-right': 'Turn Right',
    'look-up': 'Look Up',
    'look-down': 'Look Down',
    'tilt-left': 'Tilt Left',
    'tilt-right': 'Tilt Right',
  };

  const idToThresholdKey: Record<HeadGestureId, keyof PerGestureThresholds> = {
    'turn-left': 'turnLeft',
    'turn-right': 'turnRight',
    'look-up': 'lookUp',
    'look-down': 'lookDown',
    'tilt-left': 'tiltLeft',
    'tilt-right': 'tiltRight',
  };

  for (const spec of GESTURE_CALIBRATION_SPECS) {
    const rec = session.gestures[spec.id];
    const movement = idToMovement[spec.id];
    if (rec && rec.status === 'completed' && rec.enabled && rec.activationThreshold) {
      enabledGestures[movement] = true;
      perGestureThresholds[idToThresholdKey[spec.id]] = rec.activationThreshold;
    } else {
      enabledGestures[movement] = false;
    }
  }

  return {
    neutralDeadZone: session.neutralTolerance,
    holdDurationMs: session.holdDurationMs,
    cooldownMs: session.cooldownMs,
    perGestureThresholds,
    enabledGestures,
  };
}
