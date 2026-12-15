import {
  GESTURE_METADATA,
  GestureMatch,
  HandLandmarkPoint,
  LANDMARKS_PER_HAND,
} from './HandTypes';
import { getPalmScale, isFingerExtended } from './PalmDetector';

/**
 * Detects thumb-to-index Pinch gesture for a single hand.
 */
export function detectPinch(
  landmarks: HandLandmarkPoint[]
): GestureMatch | null {
  if (landmarks.length < LANDMARKS_PER_HAND) {
    return null;
  }

  const palmScale = getPalmScale(landmarks);
  const thumbTip = landmarks[4];
  const indexTip = landmarks[8];

  const pinchDist = Math.hypot(thumbTip.x - indexTip.x, thumbTip.y - indexTip.y);
  const pinchRatio = pinchDist / palmScale;

  // Ensure thumb tip is away from wrist and at least one of middle/ring/pinky is relaxed/extended
  // so a tight closed fist is not misclassified as a pinch.
  const middleExt = isFingerExtended(landmarks, 9, 10, 12);
  const ringExt = isFingerExtended(landmarks, 13, 14, 16);
  const pinkyExt = isFingerExtended(landmarks, 17, 18, 20);
  const indexAwayFromMcp =
    Math.hypot(indexTip.x - landmarks[5].x, indexTip.y - landmarks[5].y) /
      palmScale >
    0.34;

  if (
    pinchRatio < 0.31 &&
    (middleExt || ringExt || pinkyExt || indexAwayFromMcp)
  ) {
    const tightness = Math.max(0, 0.31 - pinchRatio) / 0.31;
    const confidence = Math.min(99, Math.round(84 + tightness * 15));
    return {
      id: 'pinch',
      ...GESTURE_METADATA.pinch,
      confidence,
    };
  }

  return null;
}

export default detectPinch;
