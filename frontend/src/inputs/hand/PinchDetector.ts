import {
  GESTURE_METADATA,
  GestureMatch,
  HandLandmarkPoint,
  HandSide,
  LANDMARKS_PER_HAND,
} from './HandTypes';
import { getPalmScale, isFingerExtended } from './PalmDetector';

const PINCH_CLOSE_RATIO = 0.31;
const PINCH_ZOOM_MAX_RATIO = 0.95;
const ZOOM_DELTA_THRESHOLD = 0.025;

/**
 * Detects thumb-to-index Pinch gesture for a single hand (stateless).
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

  const middleExt = isFingerExtended(landmarks, 9, 10, 12);
  const ringExt = isFingerExtended(landmarks, 13, 14, 16);
  const pinkyExt = isFingerExtended(landmarks, 17, 18, 20);
  const indexAwayFromMcp =
    Math.hypot(indexTip.x - landmarks[5].x, indexTip.y - landmarks[5].y) /
      palmScale >
    0.34;

  if (
    pinchRatio < PINCH_CLOSE_RATIO &&
    (middleExt || ringExt || pinkyExt || indexAwayFromMcp)
  ) {
    const tightness = Math.max(0, PINCH_CLOSE_RATIO - pinchRatio) / PINCH_CLOSE_RATIO;
    const confidence = Math.min(99, Math.round(84 + tightness * 15));
    return {
      id: 'pinch',
      ...GESTURE_METADATA.pinch,
      confidence,
    };
  }

  return null;
}

/**
 * Stateful per-hand Pinch detector that tracks normalized thumb-index distance
 * changes to distinguish Zoom In (distance increasing) and Zoom Out (distance decreasing).
 */
export class PinchDetector {
  private prevRatio: Record<HandSide, number | null> = {
    Left: null,
    Right: null,
  };

  public detect(
    hand: HandSide,
    landmarks: HandLandmarkPoint[]
  ): GestureMatch | null {
    if (landmarks.length < LANDMARKS_PER_HAND) {
      this.prevRatio[hand] = null;
      return null;
    }

    const palmScale = getPalmScale(landmarks);
    const pinchRatio =
      Math.hypot(
        landmarks[4].x - landmarks[8].x,
        landmarks[4].y - landmarks[8].y
      ) / palmScale;

    const prev = this.prevRatio[hand];
    this.prevRatio[hand] = pinchRatio;

    const closedPinch = detectPinch(landmarks);
    if (closedPinch) {
      if (prev !== null) {
        const delta = pinchRatio - prev;
        if (delta > ZOOM_DELTA_THRESHOLD) {
          return { ...closedPinch, mappedAction: 'Zoom In' };
        }
        if (delta < -ZOOM_DELTA_THRESHOLD) {
          return { ...closedPinch, mappedAction: 'Zoom Out' };
        }
      }
      return closedPinch;
    }

    // Open thumb-index pinch zoom (thumb & index separated, not an open palm)
    const middleExt = isFingerExtended(landmarks, 9, 10, 12);
    const ringExt = isFingerExtended(landmarks, 13, 14, 16);
    const pinkyExt = isFingerExtended(landmarks, 17, 18, 20);
    const isOpenPalm = middleExt && ringExt && pinkyExt;

    if (!isOpenPalm && prev !== null && pinchRatio < PINCH_ZOOM_MAX_RATIO) {
      const delta = pinchRatio - prev;
      if (delta > ZOOM_DELTA_THRESHOLD) {
        return {
          id: 'pinch',
          name: GESTURE_METADATA.pinch.name,
          mappedAction: 'Zoom In',
          confidence: 91,
        };
      }
      if (delta < -ZOOM_DELTA_THRESHOLD) {
        return {
          id: 'pinch',
          name: GESTURE_METADATA.pinch.name,
          mappedAction: 'Zoom Out',
          confidence: 91,
        };
      }
    }

    return null;
  }

  public clearHand(hand: HandSide): void {
    this.prevRatio[hand] = null;
  }

  public resetAll(): void {
    this.prevRatio.Left = null;
    this.prevRatio.Right = null;
  }
}

export default PinchDetector;
