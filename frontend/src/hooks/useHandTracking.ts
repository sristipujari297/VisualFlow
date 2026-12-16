import { useEffect, useRef, useState } from 'react';
import { CameraStatus } from '../services/cameraService';
import { useCamera } from './useCamera';
import { HandTracker, RawHandLandmarkListener } from '../inputs/hand/HandTracker';
import {
  DetectedHand,
  EMPTY_HAND_DETECTION_FRAME,
  GestureId,
  HandDetectionFrame,
  HandGestureEvent,
} from '../inputs/hand/HandTypes';
import { VirtualCursor, VirtualCursorState } from '../inputs/hand/VirtualCursor';

export interface UseHandTrackingResult {
  videoRef: React.RefObject<HTMLVideoElement>;
  cameraStatus: CameraStatus;
  isCameraOn: boolean;
  cameraError: string | null;
  retryCamera: () => void;
  isModelLoading: boolean;
  modelError: string | null;
  hands: DetectedHand[];
  leftHand: DetectedHand | null;
  rightHand: DetectedHand | null;
  handCount: number;
  handDetected: boolean;
  landmarkCount: number;
  isTrackingStable: boolean;
  hasConflict: boolean;
  conflictReason: string | null;
  recentEvents: HandGestureEvent[];
  recognisedGestures: Set<GestureId>;
  cursor: VirtualCursorState;
}

export interface UseHandTrackingOptions {
  enableLocalCursorClick?: boolean;
  onLandmarks?: RawHandLandmarkListener;
}

export function useHandTracking(
  enabled = true,
  options?: UseHandTrackingOptions
): UseHandTrackingResult {
  const enableLocalCursorClick = options?.enableLocalCursorClick ?? true;
  const onLandmarksRef = useRef(options?.onLandmarks);
  onLandmarksRef.current = options?.onLandmarks;
  const {
    videoRef,
    status: cameraStatus,
    isCameraOn,
    isVideoReady,
    error: cameraError,
    retryCamera,
  } = useCamera({ enabled });

  const trackerRef = useRef<HandTracker | null>(null);
  const cursorRef = useRef<VirtualCursor>(new VirtualCursor());
  const [cursor, setCursor] = useState<VirtualCursorState>({
    x: 0,
    y: 0,
    visible: false,
    activeHand: null,
  });
  const [isModelLoading, setIsModelLoading] = useState<boolean>(false);
  const [modelError, setModelError] = useState<string | null>(null);
  const [frame, setFrame] = useState<HandDetectionFrame>(
    EMPTY_HAND_DETECTION_FRAME
  );
  const [recognisedGestures, setRecognisedGestures] = useState<Set<GestureId>>(
    () => new Set()
  );
  const [recentEvents, setRecentEvents] = useState<HandGestureEvent[]>([]);

  useEffect(() => {
    const videoEl = videoRef.current;

    if (!isCameraOn || !isVideoReady || !videoEl) {
      setFrame(EMPTY_HAND_DETECTION_FRAME);
      return;
    }

    let cancelled = false;
    const tracker = new HandTracker();
    trackerRef.current = tracker;

    setIsModelLoading(true);
    setModelError(null);

    void (async () => {
      try {
        await tracker.initialize({ numHands: 2 });
        if (cancelled) return;

        setIsModelLoading(false);
        tracker.start(videoEl, (nextFrame) => {
          if (cancelled) return;
          setFrame(nextFrame);
          if (enableLocalCursorClick) {
            const nextCursor = cursorRef.current.update(
              nextFrame.leftHand,
              nextFrame.rightHand,
              nextFrame.timestamp
            );
            setCursor((prev) =>
              prev.visible === nextCursor.visible &&
              prev.x === nextCursor.x &&
              prev.y === nextCursor.y &&
              prev.activeHand === nextCursor.activeHand
                ? prev
                : nextCursor
            );
          }

          if (nextFrame.events.length > 0) {
            const validEvents = nextFrame.events.filter(
              (ev) => !ev.suppressedByConflict
            );

            if (validEvents.length > 0) {
              setRecentEvents((prev) =>
                [...validEvents, ...prev].slice(0, 6)
              );
              setRecognisedGestures((prev) => {
                let changed = false;
                const next = new Set(prev);
                for (const ev of validEvents) {
                  if (!next.has(ev.gesture.id)) {
                    next.add(ev.gesture.id);
                    changed = true;
                  }
                }
                return changed ? next : prev;
              });
            }
          }
        }, (left, right) => onLandmarksRef.current?.(left, right));
      } catch (err) {
        if (cancelled) return;
        setModelError(
          err instanceof Error
            ? err.message
            : 'Unable to load hand detection model.'
        );
        setIsModelLoading(false);
      }
    })();

    return () => {
      cancelled = true;
      tracker.stop();
      trackerRef.current = null;
      cursorRef.current.reset();
      setCursor({ x: 0, y: 0, visible: false, activeHand: null });
      setFrame(EMPTY_HAND_DETECTION_FRAME);
    };
  }, [enableLocalCursorClick, isCameraOn, isVideoReady, videoRef]);

  return {
    videoRef,
    cameraStatus,
    isCameraOn,
    cameraError,
    retryCamera,
    isModelLoading,
    modelError,
    hands: frame.hands,
    leftHand: frame.leftHand,
    rightHand: frame.rightHand,
    handCount: frame.handCount,
    handDetected: frame.handDetected,
    landmarkCount: frame.landmarkCount,
    isTrackingStable: frame.isTrackingStable,
    hasConflict: frame.hasConflict,
    conflictReason: frame.conflictReason,
    recentEvents,
    recognisedGestures,
    cursor,
  };
}

export default useHandTracking;
