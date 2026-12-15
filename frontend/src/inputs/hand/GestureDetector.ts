import {
  DetectedHand,
  DualHandGestureState,
  GESTURE_METADATA,
  GestureId,
  GestureMatch,
  HandGestureEvent,
  HandLandmarkPoint,
  HandSide,
} from './HandTypes';
import { detectPalmPosture } from './PalmDetector';
import { detectPinch } from './PinchDetector';
import { detectPointing } from './PointingDetector';
import { SwipeDetector } from './SwipeDetector';

interface HandSmoothingSlot {
  recentIds: Array<GestureId | null>;
  confirmedGesture: GestureMatch | null;
  lastEmittedId: GestureId | null;
  lastEmittedAt: number;
  lastSeenAt: number;
  seekHoldUntil: number;
}

const SEEK_SWIPE_LOCKOUT_MS = 450;
const HISTORY_LENGTH = 4;
const MIN_VOTES_FOR_STATIC = 2;
const HAND_ABSENCE_GRACE_MS = 180;
const DUPLICATE_EVENT_COOLDOWN_MS = 850;

const CONFLICTING_PAIRS: ReadonlyArray<readonly [GestureId, GestureId, string]> = [
  ['swipe-left', 'swipe-right', 'Conflicting swipe directions (Previous vs Next)'],
  ['play', 'pause', 'Conflicting media commands (Play vs Pause)'],
  ['play', 'open-palm', 'Conflicting commands (Play vs Open Palm Pause)'],
];

function createEmptySlot(): HandSmoothingSlot {
  return {
    recentIds: [],
    confirmedGesture: null,
    lastEmittedId: null,
    lastEmittedAt: 0,
    lastSeenAt: 0,
    seekHoldUntil: 0,
  };
}

/**
 * Runs all gesture detectors independently for Left and Right hands,
 * applies per-hand temporal smoothing, handles single-hand disappearance
 * without interrupting the remaining hand, and prevents conflicting/duplicate triggers.
 */
export class GestureDetector {
  private swipeDetector = new SwipeDetector();
  private slots: Record<HandSide, HandSmoothingSlot> = {
    Left: createEmptySlot(),
    Right: createEmptySlot(),
  };
  private eventSeq = 0;

  private classifySingleHandRaw(
    hand: HandSide,
    landmarks: HandLandmarkPoint[],
    timestamp: number
  ): GestureMatch | null {
    // Forward/Backward (V-sign) is a posture whose intended motion is horizontal;
    // while it is held (plus a short lockout) the swipe detector must not run.
    const posture = detectPalmPosture(landmarks);
    const slot = this.slots[hand];
    if (posture?.id === 'seek') {
      slot.seekHoldUntil = timestamp + SEEK_SWIPE_LOCKOUT_MS;
      this.swipeDetector.clearHand(hand);
      return posture;
    }

    // 1. Dynamic swipe motion per hand (suppressed during seek lockout)
    if (timestamp < slot.seekHoldUntil) {
      this.swipeDetector.clearHand(hand);
    } else {
      const swipe = this.swipeDetector.detect(hand, landmarks, timestamp);
      if (swipe) {
        return swipe;
      }
    }

    // 2. Pinch (Thumb + Index precision gesture)
    const pinch = detectPinch(landmarks);
    if (pinch) {
      return pinch;
    }

    // 3. Single-finger Pointing
    const pointing = detectPointing(landmarks);
    if (pointing) {
      return pointing;
    }

    // 4. Palm / Fist / Thumbs-up static postures
    return posture;
  }

  private updateHandSlot(
    side: HandSide,
    handInput: Omit<DetectedHand, 'gesture'> | null,
    timestamp: number
  ): DetectedHand | null {
    const slot = this.slots[side];

    if (!handInput) {
      if (slot.lastSeenAt > 0 && timestamp - slot.lastSeenAt > HAND_ABSENCE_GRACE_MS) {
        this.slots[side] = createEmptySlot();
        this.swipeDetector.clearHand(side);
      }
      return null;
    }

    slot.lastSeenAt = timestamp;
    const rawMatch = this.classifySingleHandRaw(
      side,
      handInput.landmarks,
      timestamp
    );

    // Swipes are already velocity-windowed; confirm immediately
    if (rawMatch && (rawMatch.id === 'swipe-left' || rawMatch.id === 'swipe-right')) {
      slot.recentIds = [rawMatch.id];
      slot.confirmedGesture = rawMatch;
      return {
        ...handInput,
        gesture: rawMatch,
      };
    }

    slot.recentIds.push(rawMatch ? rawMatch.id : null);
    if (slot.recentIds.length > HISTORY_LENGTH) {
      slot.recentIds.shift();
    }

    const counts = new Map<GestureId, number>();
    for (const gid of slot.recentIds) {
      if (gid) {
        counts.set(gid, (counts.get(gid) ?? 0) + 1);
      }
    }

    let bestId: GestureId | null = null;
    let bestCount = 0;
    for (const [gid, count] of counts.entries()) {
      if (count >= bestCount) {
        bestId = gid;
        bestCount = count;
      }
    }

    if (bestId && bestCount >= MIN_VOTES_FOR_STATIC) {
      const confidence =
        rawMatch && rawMatch.id === bestId
          ? rawMatch.confidence
          : slot.confirmedGesture?.id === bestId
            ? slot.confirmedGesture.confidence
            : 90;

      slot.confirmedGesture = {
        id: bestId,
        ...GESTURE_METADATA[bestId],
        confidence,
      };
    } else if (slot.recentIds.every((id) => id === null)) {
      slot.confirmedGesture = null;
      slot.lastEmittedId = null;
    }

    return {
      ...handInput,
      gesture: slot.confirmedGesture,
    };
  }

  public processHands(
    leftInput: Omit<DetectedHand, 'gesture'> | null,
    rightInput: Omit<DetectedHand, 'gesture'> | null,
    timestamp: number
  ): DualHandGestureState {
    const leftHand = this.updateHandSlot('Left', leftInput, timestamp);
    const rightHand = this.updateHandSlot('Right', rightInput, timestamp);

    let hasConflict = false;
    let conflictReason: string | null = null;
    let suppressedSide: HandSide | null = null;

    const leftG = leftHand?.gesture;
    const rightG = rightHand?.gesture;

    if (leftG && rightG) {
      for (const [gA, gB, reason] of CONFLICTING_PAIRS) {
        if (
          (leftG.id === gA && rightG.id === gB) ||
          (leftG.id === gB && rightG.id === gA)
        ) {
          hasConflict = true;
          conflictReason = reason;
          // Deterministically suppress the lower-confidence side to prevent conflicting action triggers
          suppressedSide =
            leftG.confidence >= rightG.confidence ? 'Right' : 'Left';
          break;
        }
      }
    }

    const activeEvents: HandGestureEvent[] = [];
    const candidates: Array<[HandSide, DetectedHand | null]> = [
      ['Left', leftHand],
      ['Right', rightHand],
    ];

    // Prevent duplicate triggers when both hands perform the exact same discrete action simultaneously
    const sameDiscreteSimultaneous =
      Boolean(leftG && rightG && leftG.id === rightG.id && leftG.id !== 'pointing');
    const primarySideForDuplicate: HandSide =
      (leftG?.confidence ?? 0) >= (rightG?.confidence ?? 0) ? 'Left' : 'Right';

    for (const [side, detected] of candidates) {
      const gesture = detected?.gesture;
      const slot = this.slots[side];

      if (!gesture) {
        continue;
      }

      const isNewGesture = slot.lastEmittedId !== gesture.id;
      const cooldownElapsed =
        timestamp - slot.lastEmittedAt >= DUPLICATE_EVENT_COOLDOWN_MS;

      if (isNewGesture || ((gesture.id === 'swipe-left' || gesture.id === 'swipe-right') && cooldownElapsed)) {
        const isDuplicateAcrossHands =
          sameDiscreteSimultaneous && side !== primarySideForDuplicate;
        const suppressed = suppressedSide === side || isDuplicateAcrossHands;

        slot.lastEmittedId = gesture.id;
        slot.lastEmittedAt = timestamp;
        this.eventSeq += 1;

        activeEvents.push({
          eventId: `vf-gesture-${this.eventSeq}`,
          hand: side,
          gesture,
          timestamp,
          suppressedByConflict: suppressed,
        });
      }
    }

    return {
      leftHand,
      rightHand,
      hasConflict,
      conflictReason,
      activeEvents,
    };
  }

  public reset(): void {
    this.slots.Left = createEmptySlot();
    this.slots.Right = createEmptySlot();
    this.swipeDetector.resetAll();
  }
}

export default GestureDetector;
