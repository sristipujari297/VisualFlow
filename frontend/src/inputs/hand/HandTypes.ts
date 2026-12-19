export interface HandLandmarkPoint {
  x: number;
  y: number;
  z: number;
  visibility?: number;
}

export type HandSide = 'Left' | 'Right';
export type HandednessLabel = HandSide | 'Unknown';

export type GestureId =
  | 'swipe-right'
  | 'swipe-left'
  | 'swipe-up'
  | 'swipe-down'
  | 'pointing'
  | 'open-palm'
  | 'seek'
  | 'play'
  | 'pause';

export interface GestureMatch {
  id: GestureId;
  name: string;
  mappedAction: string;
  confidence: number; // 0 to 100
}

export interface DetectedHand {
  landmarks: HandLandmarkPoint[];
  worldLandmarks: HandLandmarkPoint[];
  handedness: HandSide;
  rawHandedness: HandednessLabel;
  score: number;
  gesture: GestureMatch | null;
}

export interface HandGestureEvent {
  eventId: string;
  hand: HandSide;
  gesture: GestureMatch;
  timestamp: number;
  suppressedByConflict: boolean;
}

export interface DualHandGestureState {
  leftHand: DetectedHand | null;
  rightHand: DetectedHand | null;
  hasConflict: boolean;
  conflictReason: string | null;
  activeEvents: HandGestureEvent[];
}

export interface HandDetectionFrame {
  hands: DetectedHand[];
  leftHand: DetectedHand | null;
  rightHand: DetectedHand | null;
  handCount: number;
  handDetected: boolean;
  landmarkCount: number;
  isTrackingStable: boolean;
  hasConflict: boolean;
  conflictReason: string | null;
  events: HandGestureEvent[];
  timestamp: number;
}

export const GESTURE_METADATA: Record<
  GestureId,
  { name: string; mappedAction: string }
> = {
  'swipe-right': { name: 'Swipe Right', mappedAction: 'Next' },
  'swipe-left': { name: 'Swipe Left', mappedAction: 'Previous' },
  'swipe-up': { name: 'Swipe Up', mappedAction: 'Scroll Up' },
  'swipe-down': { name: 'Swipe Down', mappedAction: 'Scroll Down' },
  pointing: { name: 'Pointing Finger', mappedAction: 'Move Cursor' },
  'open-palm': { name: 'Open Palm', mappedAction: 'Click' },
  seek: {
    name: 'Forward / Backward a Few Seconds',
    mappedAction: 'Seek (± a few seconds)',
  },
  play: { name: 'Play', mappedAction: 'Play' },
  pause: { name: 'Pause', mappedAction: 'Pause' },
};

export const LANDMARKS_PER_HAND = 21;

export const HAND_LANDMARK_CONNECTIONS: ReadonlyArray<readonly [number, number]> = [
  [0, 1],
  [1, 2],
  [2, 3],
  [3, 4],
  [0, 5],
  [5, 6],
  [6, 7],
  [7, 8],
  [0, 9],
  [9, 10],
  [10, 11],
  [11, 12],
  [0, 13],
  [13, 14],
  [14, 15],
  [15, 16],
  [0, 17],
  [17, 18],
  [18, 19],
  [19, 20],
  [5, 9],
  [9, 13],
  [13, 17],
];

export const EMPTY_HAND_DETECTION_FRAME: HandDetectionFrame = {
  hands: [],
  leftHand: null,
  rightHand: null,
  handCount: 0,
  handDetected: false,
  landmarkCount: 0,
  isTrackingStable: false,
  hasConflict: false,
  conflictReason: null,
  events: [],
  timestamp: 0,
};
