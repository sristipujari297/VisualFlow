import { useCallback, useEffect, useRef, useState } from 'react';
import { useAuth } from '../contexts/AuthContext';
import {
  buildPersonalisedGestureConfig,
  type HeadCalibrationSession,
} from '../inputs/head/HeadCalibration';
import { HeadTracker } from '../inputs/head/HeadTracker';
import type { HeadTrackingFrame } from '../inputs/head/HeadTypes';
import { interactionEngine } from '../interaction/InteractionEngine';
import {
  getCalibrationRecord,
  validateHeadCalibrationRecord,
} from '../services/calibrationService';
import { getUserProfile } from '../services/profileService';

export type DocumentHeadTrackingStatus =
  | 'off'
  | 'starting'
  | 'active'
  | 'no_face'
  | 'calibration_required'
  | 'error';

interface UseDocumentHeadTrackingOptions {
  documentType: 'pdf' | 'ppt';
  isDocumentReady: boolean;
}

export function useDocumentHeadTracking({
  documentType,
  isDocumentReady,
}: UseDocumentHeadTrackingOptions) {
  const { user } = useAuth();
  const videoRef = useRef<HTMLVideoElement>(null);
  const trackerRef = useRef<HeadTracker | null>(null);
  const enabledRef = useRef(false);

  const [enabled, setEnabled] = useState(false);
  const [status, setStatus] = useState<DocumentHeadTrackingStatus>('off');
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [lastFeedback, setLastFeedback] = useState<string | null>(null);
  const [lastRecognisedGesture, setLastRecognisedGesture] = useState<string | null>(null);
  const [liveFrame, setLiveFrame] = useState<HeadTrackingFrame | null>(null);
  const [thresholds, setThresholds] = useState<{
    turnLeft?: number;
    turnRight?: number;
  }>({});

  const stopHeadTracking = useCallback(() => {
    enabledRef.current = false;
    setEnabled(false);
    trackerRef.current?.stop();
    setStatus('off');
    setErrorMessage(null);
    setLiveFrame(null);
  }, []);

  const recenterNeutral = useCallback(() => {
    if (!trackerRef.current) return false;
    const ok = trackerRef.current.captureNeutral();
    if (ok) {
      setLastFeedback('Neutral recentered for this session');
    }
    return ok;
  }, []);

  // Stop tracking if user signs out or component unmounts
  useEffect(() => {
    if (!user && enabledRef.current) {
      stopHeadTracking();
    }
  }, [user, stopHeadTracking]);

  useEffect(() => {
    return () => {
      enabledRef.current = false;
      trackerRef.current?.dispose();
      trackerRef.current = null;
    };
  }, []);

  const toggleHeadTracking = useCallback(() => {
    if (enabledRef.current) {
      stopHeadTracking();
    } else {
      if (!user || !isDocumentReady) return;
      enabledRef.current = true;
      setEnabled(true);
      setStatus('starting');
      setErrorMessage(null);
      setLastFeedback(null);
    }
  }, [user, isDocumentReady, stopHeadTracking]);

  // Start HeadTracker after <video ref={videoRef}> mounts when enabled becomes true
  useEffect(() => {
    if (!enabled || !user || !isDocumentReady) return;

    let cancelled = false;

    const run = async () => {
      const videoEl = videoRef.current;
      if (!videoEl) {
        if (import.meta.env.DEV) {
          console.warn('[DocumentHeadTracking] videoRef.current is null on mount');
        }
        return;
      }

      try {
        const [profile, headRecord] = await Promise.all([
          getUserProfile(user.id),
          getCalibrationRecord<HeadCalibrationSession>(user.id, 'head'),
        ]);

        if (cancelled || !enabledRef.current) return;

        if (!profile.head_tracking_enabled || !headRecord || headRecord.status !== 'completed') {
          enabledRef.current = false;
          setEnabled(false);
          setStatus('calibration_required');
          setErrorMessage('Complete head calibration before enabling head tracking.');
          return;
        }

        const validated = validateHeadCalibrationRecord(headRecord);
        if (!validated.ok || !validated.session.neutral) {
          enabledRef.current = false;
          setEnabled(false);
          setStatus('calibration_required');
          setErrorMessage('Saved head calibration is incomplete. Please recalibrate.');
          return;
        }

        if (!trackerRef.current) {
          trackerRef.current = new HeadTracker();
        }

        const tracker = trackerRef.current;
        tracker.setNeutralAngles(validated.session.neutral.neutralAngles);
        const personalised = buildPersonalisedGestureConfig(validated.session);
        const runtimeConfig = {
          ...personalised,
          neutralDeadZone: Math.max(5, personalised.neutralDeadZone ?? 5),
        };
        tracker.updateConfig(runtimeConfig);
        setThresholds({
          turnLeft: personalised.perGestureThresholds?.turnLeft,
          turnRight: personalised.perGestureThresholds?.turnRight,
        });

        await tracker.start(
          videoEl,
          (frame) => {
            if (cancelled || !enabledRef.current) {
              tracker.stop();
              return;
            }

            setLiveFrame(frame);
            setStatus(frame.faceDetected ? 'active' : 'no_face');

            if (frame.confirmedGesture) {
              const { movement } = frame.confirmedGesture;
              setLastRecognisedGesture(movement);
              console.debug('[DocumentHeadTracking] Confirmed gesture:', movement);

              if (movement !== 'Turn Right' && movement !== 'Turn Left') {
                console.debug('[DocumentHeadTracking] Ignored non-turn gesture:', movement);
                return;
              }

              const action =
                documentType === 'ppt'
                  ? movement === 'Turn Right'
                    ? 'next_slide'
                    : 'previous_slide'
                  : movement === 'Turn Right'
                  ? 'next_page'
                  : 'previous_page';

              const command =
                documentType === 'ppt'
                  ? {
                      module: 'ppt' as const,
                      action: action as 'next_slide' | 'previous_slide',
                      source: 'head' as const,
                    }
                  : {
                      module: 'pdf' as const,
                      action: action as 'next_page' | 'previous_page',
                      source: 'head' as const,
                    };

              void interactionEngine.dispatch(command).then((result) => {
                console.debug('[DocumentHeadTracking] Dispatch result:', {
                  command,
                  result,
                });
                if (result === 'handled') {
                  const label =
                    documentType === 'ppt'
                      ? movement === 'Turn Right'
                        ? 'Next slide'
                        : 'Previous slide'
                      : movement === 'Turn Right'
                      ? 'Next page'
                      : 'Previous page';
                  setLastFeedback(`${movement} — ${label}`);
                }
              });
            }
          },
          (err) => {
            if (cancelled) return;
            enabledRef.current = false;
            setEnabled(false);
            setStatus('error');
            setErrorMessage(err);
          }
        );

        if (cancelled || !enabledRef.current) {
          tracker.stop();
        }
      } catch (err) {
        if (cancelled || !enabledRef.current) return;
        enabledRef.current = false;
        setEnabled(false);
        setStatus('error');
        setErrorMessage(
          err instanceof Error && err.message
            ? err.message
            : 'Unable to start head tracking.'
        );
      }
    };

    void run();

    return () => {
      cancelled = true;
      trackerRef.current?.stop();
    };
  }, [enabled, user, isDocumentReady, documentType]);

  return {
    videoRef,
    enabled,
    status,
    errorMessage,
    lastFeedback,
    lastRecognisedGesture,
    liveFrame,
    thresholds,
    toggleHeadTracking,
    stopHeadTracking,
    recenterNeutral,
  };
}
