import {
  GESTURE_METADATA,
  GestureMatch,
  HandLandmarkPoint,
  HandSide,
  LANDMARKS_PER_HAND,
} from './HandTypes';

function dist2D(a: HandLandmarkPoint, b: HandLandmarkPoint): number {
  return Math.hypot(a.x - b.x, a.y - b.y);
}

export function getPalmScale(landmarks: HandLandmarkPoint[]): number {
  return Math.max(dist2D(landmarks[0], landmarks[9]), 0.04);
}

export function isFingerExtended(
  landmarks: HandLandmarkPoint[],
  mcpIdx: number,
  pipIdx: number,
  tipIdx: number
): boolean {
  const wrist = landmarks[0];
  const tipDist = dist2D(landmarks[tipIdx], wrist);
  const pipDist = dist2D(landmarks[pipIdx], wrist);
  const mcpDist = dist2D(landmarks[mcpIdx], wrist);
  return tipDist > pipDist * 1.03 && tipDist > mcpDist * 1.10;
}

export function isFingerCurled(
  landmarks: HandLandmarkPoint[],
  mcpIdx: number,
  pipIdx: number,
  tipIdx: number
): boolean {
  const wrist = landmarks[0];
  const tipDist = dist2D(landmarks[tipIdx], wrist);
  const pipDist = dist2D(landmarks[pipIdx], wrist);
  const palmCenter = landmarks[9];
  const tipToPalm = dist2D(landmarks[tipIdx], palmCenter);
  const mcpToPalm = dist2D(landmarks[mcpIdx], palmCenter) + getPalmScale(landmarks) * 0.55;
  return tipDist < pipDist * 1.06 || tipToPalm < mcpToPalm;
}

/**
 * Detects static palm/hand-shape gestures for a single hand:
 * - Open Palm ('open-palm')
 * - V-sign / Two-finger Seek ('seek')
 * - Thumbs Up ('play')
 * - Closed Fist ('pause')
 */
export function detectPalmPosture(
  landmarks: HandLandmarkPoint[],
  hand?: HandSide
): GestureMatch | null {
  if (landmarks.length < LANDMARKS_PER_HAND) {
    return null;
  }

  const palmScale = getPalmScale(landmarks);
  const indexExt = isFingerExtended(landmarks, 5, 6, 8);
  const middleExt = isFingerExtended(landmarks, 9, 10, 12);
  const ringExt = isFingerExtended(landmarks, 13, 14, 16);
  const pinkyExt = isFingerExtended(landmarks, 17, 18, 20);

  const indexCurled = isFingerCurled(landmarks, 5, 6, 8);
  const middleCurled = isFingerCurled(landmarks, 9, 10, 12);
  const ringCurled = isFingerCurled(landmarks, 13, 14, 16);
  const pinkyCurled = isFingerCurled(landmarks, 17, 18, 20);

  // Thumb extension away from index MCP & palm center
  const thumbOutDist = dist2D(landmarks[4], landmarks[5]) / palmScale;
  const thumbToMiddleMcp = dist2D(landmarks[4], landmarks[9]) / palmScale;
  const thumbExt = thumbOutDist > 0.58 && thumbToMiddleMcp > 0.55;

  // 1. Open Palm: all 5 fingers extended (orientation-safe relative geometry for both Left & Right hands)
  const thumbExtendedForPalm =
    dist2D(landmarks[4], landmarks[17]) > dist2D(landmarks[3], landmarks[17]) &&
    dist2D(landmarks[4], landmarks[2]) > dist2D(landmarks[3], landmarks[2]) &&
    thumbToMiddleMcp > 0.42 &&
    thumbOutDist > 0.36;

  if (indexExt && middleExt && ringExt && pinkyExt && thumbExtendedForPalm) {
    const spread = dist2D(landmarks[8], landmarks[20]) / palmScale;
    const conf = Math.min(99, Math.round(86 + Math.min(spread, 1.3) * 9));
    return {
      id: 'open-palm',
      ...GESTURE_METADATA['open-palm'],
      confidence: conf,
    };
  }

  // 2. V-Sign -> Forward / Backward a Few Seconds: index & middle extended, ring & pinky curled, AND thumb folded
  const leftThumbExtendedForSwipe =
    dist2D(landmarks[4], landmarks[17]) > dist2D(landmarks[3], landmarks[17]) &&
    dist2D(landmarks[4], landmarks[2]) > dist2D(landmarks[3], landmarks[2]) &&
    thumbOutDist > 0.42 &&
    thumbToMiddleMcp > 0.45;
  const thumbFoldedForSeek =
    hand === 'Left'
      ? !leftThumbExtendedForSwipe
      : !thumbExt && (thumbToMiddleMcp < 0.65 || thumbOutDist < 0.56);
  if (indexExt && middleExt && ringCurled && pinkyCurled && thumbFoldedForSeek) {
    const vSpread = dist2D(landmarks[8], landmarks[12]) / palmScale;
    if (vSpread > 0.22) {
      const conf = Math.min(98, Math.round(85 + Math.min(vSpread, 0.9) * 14));
      return {
        id: 'seek',
        ...GESTURE_METADATA.seek,
        confidence: conf,
      };
    }
  }

  // 3. Thumbs Up -> Play: thumb extended upward while all 4 fingers curled
  const thumbPointingUp =
    landmarks[4].y < landmarks[3].y - palmScale * 0.12 &&
    landmarks[4].y < landmarks[5].y - palmScale * 0.15;

  if (
    thumbExt &&
    thumbPointingUp &&
    indexCurled &&
    middleCurled &&
    ringCurled &&
    pinkyCurled
  ) {
    const lift = (landmarks[5].y - landmarks[4].y) / palmScale;
    const conf = Math.min(98, Math.round(85 + Math.min(lift, 1.0) * 12));
    return {
      id: 'play',
      ...GESTURE_METADATA.play,
      confidence: conf,
    };
  }

  // 4. Closed Fist -> Pause: all 4 fingers curled and thumb folded across/near the palm (not Thumbs Up)
  const thumbToRingMcp = dist2D(landmarks[4], landmarks[13]) / palmScale;
  const thumbFoldedNearPalm = thumbToMiddleMcp < 0.95 || thumbToRingMcp < 0.95;

  if (
    indexCurled &&
    middleCurled &&
    ringCurled &&
    pinkyCurled &&
    !thumbPointingUp &&
    thumbFoldedNearPalm
  ) {
    return {
      id: 'pause',
      ...GESTURE_METADATA.pause,
      confidence: 94,
    };
  }

  return null;
}

export default detectPalmPosture;
