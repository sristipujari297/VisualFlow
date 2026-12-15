import {
  GESTURE_METADATA,
  GestureMatch,
  HandLandmarkPoint,
  LANDMARKS_PER_HAND,
} from './HandTypes';
import { getPalmScale, isFingerCurled, isFingerExtended } from './PalmDetector';

/**
 * Detects single-finger Pointing gesture for a single hand.
 */
export function detectPointing(
  landmarks: HandLandmarkPoint[]
): GestureMatch | null {
  if (landmarks.length < LANDMARKS_PER_HAND) {
    return null;
  }

  const indexExt = isFingerExtended(landmarks, 5, 6, 8);
  const middleCurled = isFingerCurled(landmarks, 9, 10, 12);
  const ringCurled = isFingerCurled(landmarks, 13, 14, 16);
  const pinkyCurled = isFingerCurled(landmarks, 17, 18, 20);

  if (!indexExt || !middleCurled || !ringCurled || !pinkyCurled) {
    return null;
  }

  const palmScale = getPalmScale(landmarks);
  const thumbToIndexMcp =
    Math.hypot(
      landmarks[4].x - landmarks[5].x,
      landmarks[4].y - landmarks[5].y
    ) / palmScale;
  const thumbToMiddleMcp =
    Math.hypot(
      landmarks[4].x - landmarks[9].x,
      landmarks[4].y - landmarks[9].y
    ) / palmScale;

  // Thumb must be folded toward the palm; an open thumb-index pinch has thumb extended outward.
  const thumbFolded = thumbToMiddleMcp < 0.62 || thumbToIndexMcp < 0.56;
  if (!thumbFolded) {
    return null;
  }

  const thumbIndexDist =
    Math.hypot(
      landmarks[4].x - landmarks[8].x,
      landmarks[4].y - landmarks[8].y
    ) / palmScale;

  if (thumbIndexDist < 0.32) {
    return null;
  }

  const indexReach =
    Math.hypot(
      landmarks[8].x - landmarks[5].x,
      landmarks[8].y - landmarks[5].y
    ) / palmScale;
  const confidence = Math.min(99, Math.round(86 + Math.min(indexReach, 1.1) * 11));

  return {
    id: 'pointing',
    ...GESTURE_METADATA.pointing,
    confidence,
  };
}

export default detectPointing;
