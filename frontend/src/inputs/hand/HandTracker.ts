import { HandLandmarkerResult } from '@mediapipe/tasks-vision';
import { GestureDetector } from './GestureDetector';
import { handLandmarker, HandLandmarkerConfig } from './HandLandmarker';
import {
  DetectedHand,
  EMPTY_HAND_DETECTION_FRAME,
  HandDetectionFrame,
  HandednessLabel,
  HandSide,
  LANDMARKS_PER_HAND,
} from './HandTypes';

export type HandDetectionListener = (frame: HandDetectionFrame) => void;
export type RawHandLandmarkListener = (
  left: Omit<DetectedHand, 'gesture'> | null,
  right: Omit<DetectedHand, 'gesture'> | null
) => void;

const STABLE_FRAME_THRESHOLD = 3;
const STABLE_CONFIDENCE_THRESHOLD = 0.58;
const MIN_INFERENCE_INTERVAL_MS = 55; // ~18 FPS cap
const PROCESS_WIDTH = 320;
const PROCESS_HEIGHT = 240;

interface RawParsedHand {
  landmarks: DetectedHand['landmarks'];
  worldLandmarks: DetectedHand['worldLandmarks'];
  rawHandedness: HandednessLabel;
  score: number;
  mirroredWristX: number;
  wristY: number;
}

export class HandTracker {
  private videoElement: HTMLVideoElement | null = null;
  private listener: HandDetectionListener | null = null;
  private landmarkListener: RawHandLandmarkListener | null = null;
  private rafId: number | null = null;
  private timerId: number | null = null;
  private isRunning = false;
  private isDetecting = false;
  private lastVideoTime = -1;
  private lastTimestampMs = 0;
  private lastInferenceAt = 0;
  private processCanvas: HTMLCanvasElement | null = null;
  private processCtx: CanvasRenderingContext2D | null = null;
  private consecutiveStableFrames: Record<HandSide, number> = {
    Left: 0,
    Right: 0,
  };
  private lastWristPos: Record<HandSide, { x: number; y: number } | null> = {
    Left: null,
    Right: null,
  };
  private gestureDetector = new GestureDetector();

  public async initialize(config?: HandLandmarkerConfig): Promise<void> {
    await handLandmarker.initialize({ numHands: 2, ...config });
  }

  public start(
    videoElement: HTMLVideoElement,
    onFrame: HandDetectionListener,
    onLandmarks?: RawHandLandmarkListener
  ): void {
    this.stop();
    this.videoElement = videoElement;
    this.listener = onFrame;
    this.landmarkListener = onLandmarks ?? null;
    this.isRunning = true;
    this.lastVideoTime = -1;
    this.consecutiveStableFrames = { Left: 0, Right: 0 };
    this.lastWristPos = { Left: null, Right: null };
    this.gestureDetector.reset();

    this.scheduleNextFrame();
  }

  private clearScheduled(): void {
    if (this.rafId !== null) {
      window.cancelAnimationFrame(this.rafId);
      this.rafId = null;
    }
    if (this.timerId !== null) {
      window.clearTimeout(this.timerId);
      this.timerId = null;
    }
  }

  public stop(): void {
    this.isRunning = false;
    this.isDetecting = false;
    this.clearScheduled();
    this.videoElement = null;
    this.listener = null;
    this.landmarkListener = null;
    this.consecutiveStableFrames = { Left: 0, Right: 0 };
    this.lastWristPos = { Left: null, Right: null };
    this.gestureDetector.reset();
  }

  private scheduleNextFrame = (): void => {
    if (!this.isRunning) {
      return;
    }
    this.clearScheduled();
    if (document.hidden) {
      this.timerId = window.setTimeout(this.processFrame, MIN_INFERENCE_INTERVAL_MS);
    } else {
      // Fallback timer ensures detection continues if Chrome throttles rAF in an occluded popup window
      this.timerId = window.setTimeout(() => {
        this.clearScheduled();
        this.processFrame();
      }, 75);
      this.rafId = window.requestAnimationFrame(() => {
        this.clearScheduled();
        this.processFrame();
      });
    }
  };

  private getProcessInput(video: HTMLVideoElement): HTMLVideoElement | HTMLCanvasElement {
    if (typeof document === 'undefined') {
      return video;
    }
    if (!this.processCanvas) {
      this.processCanvas = document.createElement('canvas');
      this.processCanvas.width = PROCESS_WIDTH;
      this.processCanvas.height = PROCESS_HEIGHT;
      this.processCtx = this.processCanvas.getContext('2d', {
        willReadFrequently: false,
      });
    }
    if (!this.processCtx) {
      return video;
    }
    this.processCtx.drawImage(video, 0, 0, PROCESS_WIDTH, PROCESS_HEIGHT);
    return this.processCanvas;
  }

  private processFrame = (): void => {
    this.clearScheduled();
    if (!this.isRunning || !this.videoElement) {
      return;
    }

    const video = this.videoElement;
    const nowMs = performance.now();

    if (
      !this.isDetecting &&
      nowMs - this.lastInferenceAt >= MIN_INFERENCE_INTERVAL_MS &&
      handLandmarker.isReady() &&
      video.readyState >= HTMLMediaElement.HAVE_CURRENT_DATA &&
      video.videoWidth > 0 &&
      video.videoHeight > 0 &&
      !video.paused &&
      !video.ended
    ) {
      if (video.currentTime !== this.lastVideoTime) {
        this.lastVideoTime = video.currentTime;
        this.lastInferenceAt = nowMs;
        this.isDetecting = true;

        const timestampMs =
          nowMs > this.lastTimestampMs ? nowMs : this.lastTimestampMs + 1;
        this.lastTimestampMs = timestampMs;

        try {
          const input = this.getProcessInput(video);
          const rawResult = handLandmarker.detectForVideo(input, timestampMs);
          if (rawResult && this.listener) {
            const parsed = this.mapResultToFrame(rawResult, timestampMs);
            this.listener(parsed);
          }
        } catch {
          this.landmarkListener?.(null, null);
          if (this.listener) {
            this.listener({
              ...EMPTY_HAND_DETECTION_FRAME,
              timestamp: timestampMs,
            });
          }
        } finally {
          this.isDetecting = false;
        }
      }
    }

    this.scheduleNextFrame();
  };

  private assignLeftAndRightHands(
    candidates: RawParsedHand[]
  ): {
    left: Omit<DetectedHand, 'gesture'> | null;
    right: Omit<DetectedHand, 'gesture'> | null;
  } {
    if (candidates.length === 0) {
      this.lastWristPos.Left = null;
      this.lastWristPos.Right = null;
      return { left: null, right: null };
    }

    const toDetectedInput = (
      item: RawParsedHand,
      side: HandSide
    ): Omit<DetectedHand, 'gesture'> => ({
      landmarks: item.landmarks,
      worldLandmarks: item.worldLandmarks,
      handedness: side,
      rawHandedness: item.rawHandedness,
      score: item.score,
    });

    if (candidates.length === 1) {
      const single = candidates[0];
      let side: HandSide;

      if (single.rawHandedness === 'Left' || single.rawHandedness === 'Right') {
        side = single.rawHandedness;
        // Preserve continuity if hand barely moved and handedness confidence momentarily dipped
        if (single.score < 0.68) {
          const distLeft = this.lastWristPos.Left
            ? Math.hypot(
                single.mirroredWristX - this.lastWristPos.Left.x,
                single.wristY - this.lastWristPos.Left.y
              )
            : Infinity;
          const distRight = this.lastWristPos.Right
            ? Math.hypot(
                single.mirroredWristX - this.lastWristPos.Right.x,
                single.wristY - this.lastWristPos.Right.y
              )
            : Infinity;

          if (distLeft < 0.1 && distLeft < distRight) {
            side = 'Left';
          } else if (distRight < 0.1 && distRight < distLeft) {
            side = 'Right';
          }
        }
      } else {
        side = single.mirroredWristX < 0.5 ? 'Left' : 'Right';
      }

      const otherSide: HandSide = side === 'Left' ? 'Right' : 'Left';
      this.lastWristPos[side] = {
        x: single.mirroredWristX,
        y: single.wristY,
      };
      this.lastWristPos[otherSide] = null;

      return side === 'Left'
        ? { left: toDetectedInput(single, 'Left'), right: null }
        : { left: null, right: toDetectedInput(single, 'Right') };
    }

    // Two hands present simultaneously
    const [first, second] = candidates;
    let leftCandidate: RawParsedHand;
    let rightCandidate: RawParsedHand;

    if (first.rawHandedness === 'Left' && second.rawHandedness === 'Right') {
      leftCandidate = first;
      rightCandidate = second;
    } else if (
      first.rawHandedness === 'Right' &&
      second.rawHandedness === 'Left'
    ) {
      leftCandidate = second;
      rightCandidate = first;
    } else if (
      first.rawHandedness !== 'Unknown' &&
      first.rawHandedness === second.rawHandedness &&
      Math.abs(first.score - second.score) > 0.15
    ) {
      // Both received same label: higher-confidence keeps its label, other takes opposite side
      const higherIsFirst = first.score >= second.score;
      const primary = higherIsFirst ? first : second;
      const secondary = higherIsFirst ? second : first;
      if (primary.rawHandedness === 'Left') {
        leftCandidate = primary;
        rightCandidate = secondary;
      } else {
        rightCandidate = primary;
        leftCandidate = secondary;
      }
    } else {
      // Spatial fallback on mirrored screen X (Left hand on left side, Right hand on right side)
      if (first.mirroredWristX <= second.mirroredWristX) {
        leftCandidate = first;
        rightCandidate = second;
      } else {
        leftCandidate = second;
        rightCandidate = first;
      }
    }

    this.lastWristPos.Left = {
      x: leftCandidate.mirroredWristX,
      y: leftCandidate.wristY,
    };
    this.lastWristPos.Right = {
      x: rightCandidate.mirroredWristX,
      y: rightCandidate.wristY,
    };

    return {
      left: toDetectedInput(leftCandidate, 'Left'),
      right: toDetectedInput(rightCandidate, 'Right'),
    };
  }

  private mapResultToFrame(
    result: HandLandmarkerResult,
    timestamp: number
  ): HandDetectionFrame {
    const rawLandmarks = (result.landmarks ?? []).slice(0, 2);
    const rawWorldLandmarks = (result.worldLandmarks ?? []).slice(0, 2);
    const rawHandedness = (result.handedness ?? []).slice(0, 2);

    const parsedCandidates: RawParsedHand[] = rawLandmarks.map(
      (handPts, idx) => {
        const normalized21 = handPts
          .slice(0, LANDMARKS_PER_HAND)
          .map((pt) => ({
            x: pt.x,
            y: pt.y,
            z: pt.z,
            visibility: pt.visibility,
          }));

        const world21 = (rawWorldLandmarks[idx] ?? [])
          .slice(0, LANDMARKS_PER_HAND)
          .map((pt) => ({
            x: pt.x,
            y: pt.y,
            z: pt.z,
            visibility: pt.visibility,
          }));

        const category = rawHandedness[idx]?.[0];
        const rawLabel = category?.categoryName ?? category?.displayName ?? '';
        const rawSide: HandednessLabel =
          rawLabel === 'Left' || rawLabel === 'Right' ? rawLabel : 'Unknown';
        const score = typeof category?.score === 'number' ? category.score : 1;

        const wrist = normalized21[0] ?? { x: 0.5, y: 0.5 };

        return {
          landmarks: normalized21,
          worldLandmarks: world21,
          rawHandedness: rawSide,
          score,
          mirroredWristX: 1 - wrist.x,
          wristY: wrist.y,
        };
      }
    );

    const { left: leftInput, right: rightInput } =
      this.assignLeftAndRightHands(parsedCandidates);

    // Publish raw normalized landmarks immediately, before gesture classification.
    this.landmarkListener?.(leftInput, rightInput);

    // Run independent gesture detectors per hand + conflict/duplicate prevention
    const dualState = this.gestureDetector.processHands(
      leftInput,
      rightInput,
      timestamp
    );

    const hands: DetectedHand[] = [];
    if (dualState.leftHand) hands.push(dualState.leftHand);
    if (dualState.rightHand) hands.push(dualState.rightHand);

    // Update per-hand stability counters independently so one hand leaving never destabilizes the other
    for (const side of ['Left', 'Right'] as const) {
      const handObj = side === 'Left' ? dualState.leftHand : dualState.rightHand;
      if (
        handObj &&
        handObj.landmarks.length === LANDMARKS_PER_HAND &&
        handObj.score >= STABLE_CONFIDENCE_THRESHOLD
      ) {
        this.consecutiveStableFrames[side] = Math.min(
          this.consecutiveStableFrames[side] + 1,
          STABLE_FRAME_THRESHOLD + 5
        );
      } else {
        this.consecutiveStableFrames[side] = 0;
      }
    }

    const handCount = hands.length;
    const handDetected = handCount > 0;
    const landmarkCount = hands.reduce(
      (sum, hand) => sum + hand.landmarks.length,
      0
    );

    const isTrackingStable =
      handDetected &&
      hands.every(
        (h) =>
          this.consecutiveStableFrames[h.handedness] >= STABLE_FRAME_THRESHOLD
      );

    return {
      hands,
      leftHand: dualState.leftHand,
      rightHand: dualState.rightHand,
      handCount,
      handDetected,
      landmarkCount,
      isTrackingStable,
      hasConflict: dualState.hasConflict,
      conflictReason: dualState.conflictReason,
      events: dualState.activeEvents,
      timestamp,
    };
  }
}

export default HandTracker;
