export interface HeadAngles {
  yaw: number;
  pitch: number;
  roll: number;
}

export type HeadMovement =
  | 'Neutral'
  | 'Turn Left'
  | 'Turn Right'
  | 'Look Up'
  | 'Look Down'
  | 'Tilt Left'
  | 'Tilt Right';

export type IntentionalHeadMovement = Exclude<HeadMovement, 'Neutral'>;

export interface HeadThresholds {
  yawThreshold: number;
  pitchThreshold: number;
  rollThreshold: number;
}

export interface PerGestureThresholds {
  turnLeft?: number;
  turnRight?: number;
  lookUp?: number;
  lookDown?: number;
  tiltLeft?: number;
  tiltRight?: number;
}

export interface GestureRecognitionConfig extends HeadThresholds {
  neutralDeadZone: number;
  holdDurationMs: number;
  cooldownMs: number;
  perGestureThresholds?: PerGestureThresholds;
  enabledGestures?: Partial<Record<IntentionalHeadMovement, boolean>>;
}

export type GestureState =
  | 'Waiting for neutral'
  | 'Ready'
  | 'Gesture candidate'
  | 'Gesture confirmed'
  | 'Waiting for return to neutral'
  | 'Cooldown';

export interface ConfirmedHeadGesture {
  movement: IntentionalHeadMovement;
  timestampMs: number;
  intendedAction: string;
}

export interface NormalizedLandmarkPoint {
  x: number;
  y: number;
  z: number;
}

export interface HeadTrackingFrame {
  faceDetected: boolean;
  rawAngles: HeadAngles;
  relativeAngles: HeadAngles;
  smoothedAngles: HeadAngles;
  movement: HeadMovement;
  gestureState: GestureState;
  holdProgress: number;
  cooldownRemainingMs: number;
  readyForNextGesture: boolean;
  confirmedGesture: ConfirmedHeadGesture | null;
  landmarks: NormalizedLandmarkPoint[] | null;
  timestampMs: number;
}
