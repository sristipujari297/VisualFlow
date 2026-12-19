import type {
  ConfirmedHeadGesture,
  GestureRecognitionConfig,
  GestureState,
  HeadAngles,
  HeadMovement,
  HeadThresholds,
  IntentionalHeadMovement,
} from './HeadTypes';

export const DEFAULT_HEAD_THRESHOLDS: HeadThresholds = {
  yawThreshold: 22,
  pitchThreshold: 18,
  rollThreshold: 18,
};

export const DEFAULT_GESTURE_CONFIG: GestureRecognitionConfig = {
  ...DEFAULT_HEAD_THRESHOLDS,
  neutralDeadZone: 8,
  holdDurationMs: 450,
  cooldownMs: 800,
};

export const INTENDED_ACTION_MAP: Record<IntentionalHeadMovement, string> = {
  'Turn Right': 'Next page or slide',
  'Turn Left': 'Previous page or slide',
  'Look Up': 'Scroll up on web',
  'Look Down': 'Scroll down on web',
  'Tilt Right': 'Go forward on web',
  'Tilt Left': 'Go backward on web',
};

const SMOOTHING_ALPHA = 0.35;
const HYSTERESIS_FACTOR = 0.75;
const AMBIGUITY_RATIO = 0.85;

export class HeadMovementDetector {
  private smoothed: HeadAngles | null = null;
  private config: GestureRecognitionConfig;

  private state: GestureState = 'Waiting for neutral';
  private isNeutralCalibrated = false;
  private candidateMovement: IntentionalHeadMovement | null = null;
  private candidateStartMs: number | null = null;
  private cooldownEndMs = 0;

  constructor(config: Partial<GestureRecognitionConfig> = {}) {
    this.config = { ...DEFAULT_GESTURE_CONFIG, ...config };
  }

  getConfig(): GestureRecognitionConfig {
    return { ...this.config };
  }

  updateConfig(partial: Partial<GestureRecognitionConfig>): void {
    this.config = { ...this.config, ...partial };
    this.resetGestureState();
  }

  setNeutralCalibrated(calibrated: boolean): void {
    this.isNeutralCalibrated = calibrated;
    this.resetGestureState();
  }

  reset(): void {
    this.smoothed = null;
    this.resetGestureState();
  }

  resetGestureState(): void {
    this.state = 'Waiting for neutral';
    this.candidateMovement = null;
    this.candidateStartMs = null;
    this.cooldownEndMs = 0;
  }

  smooth(angles: HeadAngles): HeadAngles {
    if (!this.smoothed) {
      this.smoothed = { ...angles };
      return { ...angles };
    }

    this.smoothed = {
      yaw:
        this.smoothed.yaw +
        SMOOTHING_ALPHA * (angles.yaw - this.smoothed.yaw),
      pitch:
        this.smoothed.pitch +
        SMOOTHING_ALPHA * (angles.pitch - this.smoothed.pitch),
      roll:
        this.smoothed.roll +
        SMOOTHING_ALPHA * (angles.roll - this.smoothed.roll),
    };

    return { ...this.smoothed };
  }

  private isInsideDeadZone(angles: HeadAngles): boolean {
    const dz = this.config.neutralDeadZone;
    return (
      Math.abs(angles.yaw) <= dz &&
      Math.abs(angles.pitch) <= dz &&
      Math.abs(angles.roll) <= dz
    );
  }

  detect(angles: HeadAngles): HeadMovement {
    const { yaw, pitch, roll } = angles;
    const {
      yawThreshold,
      pitchThreshold,
      rollThreshold,
      perGestureThresholds,
      enabledGestures,
    } = this.config;

    const factor =
      this.candidateMovement !== null ? HYSTERESIS_FACTOR : 1;

    const activeYawThreshold =
      yaw >= 0
        ? perGestureThresholds?.turnRight ?? yawThreshold
        : perGestureThresholds?.turnLeft ?? yawThreshold;
    const activePitchThreshold =
      pitch >= 0
        ? perGestureThresholds?.lookUp ?? pitchThreshold
        : perGestureThresholds?.lookDown ?? pitchThreshold;
    const activeRollThreshold =
      roll >= 0
        ? perGestureThresholds?.tiltRight ?? rollThreshold
        : perGestureThresholds?.tiltLeft ?? rollThreshold;

    const yawRatio = Math.abs(yaw) / (activeYawThreshold * factor);
    const pitchRatio = Math.abs(pitch) / (activePitchThreshold * factor);
    const rollRatio = Math.abs(roll) / (activeRollThreshold * factor);

    const ratios = [
      { axis: 'yaw' as const, ratio: yawRatio, val: yaw },
      { axis: 'pitch' as const, ratio: pitchRatio, val: pitch },
      { axis: 'roll' as const, ratio: rollRatio, val: roll },
    ].sort((a, b) => b.ratio - a.ratio);

    const top = ratios[0];
    const second = ratios[1];

    if (top.ratio < 1) {
      return 'Neutral';
    }

    // Reject ambiguous multi-axis movements
    if (second.ratio >= top.ratio * AMBIGUITY_RATIO && second.ratio >= 0.9) {
      return 'Neutral';
    }

    let candidate: IntentionalHeadMovement;
    if (top.axis === 'yaw') {
      candidate = top.val > 0 ? 'Turn Right' : 'Turn Left';
    } else if (top.axis === 'pitch') {
      candidate = top.val > 0 ? 'Look Up' : 'Look Down';
    } else {
      candidate = top.val > 0 ? 'Tilt Right' : 'Tilt Left';
    }

    if (enabledGestures && enabledGestures[candidate] === false) {
      return 'Neutral';
    }

    return candidate;
  }

  processFrame(
    faceDetected: boolean,
    relativeAngles: HeadAngles,
    timestampMs: number
  ): {
    smoothedAngles: HeadAngles;
    movement: HeadMovement;
    gestureState: GestureState;
    holdProgress: number;
    cooldownRemainingMs: number;
    readyForNextGesture: boolean;
    confirmedGesture: ConfirmedHeadGesture | null;
  } {
    if (!faceDetected) {
      this.resetGestureState();
      return {
        smoothedAngles: { yaw: 0, pitch: 0, roll: 0 },
        movement: 'Neutral',
        gestureState: 'Waiting for neutral',
        holdProgress: 0,
        cooldownRemainingMs: 0,
        readyForNextGesture: false,
        confirmedGesture: null,
      };
    }

    const smoothedAngles = this.smooth(relativeAngles);
    const movement = this.detect(smoothedAngles);
    const inDeadZone = this.isInsideDeadZone(smoothedAngles);

    if (!this.isNeutralCalibrated) {
      this.state = 'Waiting for neutral';
      return {
        smoothedAngles,
        movement,
        gestureState: this.state,
        holdProgress: 0,
        cooldownRemainingMs: 0,
        readyForNextGesture: false,
        confirmedGesture: null,
      };
    }

    if (this.state === 'Waiting for neutral') {
      if (inDeadZone) {
        this.state = 'Ready';
      }
      return {
        smoothedAngles,
        movement,
        gestureState: this.state,
        holdProgress: 0,
        cooldownRemainingMs: 0,
        readyForNextGesture: this.state === 'Ready',
        confirmedGesture: null,
      };
    }

    if (this.state === 'Waiting for return to neutral') {
      if (inDeadZone) {
        this.cooldownEndMs = timestampMs + this.config.cooldownMs;
        this.state = this.config.cooldownMs > 0 ? 'Cooldown' : 'Ready';
      }
      return {
        smoothedAngles,
        movement,
        gestureState: this.state,
        holdProgress: 0,
        cooldownRemainingMs: Math.max(0, this.cooldownEndMs - timestampMs),
        readyForNextGesture: this.state === 'Ready',
        confirmedGesture: null,
      };
    }

    if (this.state === 'Cooldown') {
      const remaining = Math.max(0, this.cooldownEndMs - timestampMs);
      if (remaining <= 0) {
        this.state = inDeadZone ? 'Ready' : 'Waiting for neutral';
      }
      return {
        smoothedAngles,
        movement,
        gestureState: this.state,
        holdProgress: 0,
        cooldownRemainingMs: remaining,
        readyForNextGesture: this.state === 'Ready',
        confirmedGesture: null,
      };
    }

    // Ready or Gesture candidate
    if (movement === 'Neutral') {
      this.candidateMovement = null;
      this.candidateStartMs = null;
      this.state = 'Ready';
      return {
        smoothedAngles,
        movement,
        gestureState: this.state,
        holdProgress: 0,
        cooldownRemainingMs: 0,
        readyForNextGesture: true,
        confirmedGesture: null,
      };
    }

    if (this.candidateMovement !== movement || this.candidateStartMs === null) {
      this.candidateMovement = movement;
      this.candidateStartMs = timestampMs;
      this.state = 'Gesture candidate';
      return {
        smoothedAngles,
        movement,
        gestureState: this.state,
        holdProgress: 0,
        cooldownRemainingMs: 0,
        readyForNextGesture: false,
        confirmedGesture: null,
      };
    }

    const elapsed = timestampMs - this.candidateStartMs;
    const progress = Math.min(1, elapsed / Math.max(1, this.config.holdDurationMs));

    if (elapsed >= this.config.holdDurationMs) {
      const confirmed: ConfirmedHeadGesture = {
        movement,
        timestampMs,
        intendedAction: INTENDED_ACTION_MAP[movement],
      };
      this.candidateMovement = null;
      this.candidateStartMs = null;
      this.state = 'Waiting for return to neutral';

      return {
        smoothedAngles,
        movement,
        gestureState: 'Gesture confirmed',
        holdProgress: 1,
        cooldownRemainingMs: 0,
        readyForNextGesture: false,
        confirmedGesture: confirmed,
      };
    }

    this.state = 'Gesture candidate';
    return {
      smoothedAngles,
      movement,
      gestureState: this.state,
      holdProgress: progress,
      cooldownRemainingMs: 0,
      readyForNextGesture: false,
      confirmedGesture: null,
    };
  }
}
