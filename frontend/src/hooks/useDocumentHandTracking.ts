import { useCallback, useEffect, useRef, useState } from 'react';
import { useAuth } from '../contexts/AuthContext';
import { useHandTracking } from './useHandTracking';
import type { HandCalibrationSession } from '../inputs/hand/HandCalibration';
import { interactionEngine } from '../interaction/InteractionEngine';
import {
  getCalibrationRecord,
  validateHandCalibrationRecord,
} from '../services/calibrationService';
import { getUserProfile } from '../services/profileService';

export type DocumentHandTrackingStatus =
  | 'off'
  | 'starting'
  | 'active'
  | 'no_hand'
  | 'calibration_required'
  | 'error';

interface UseDocumentHandTrackingOptions {
  documentType: 'pdf' | 'ppt';
  isDocumentReady: boolean;
}

export function useDocumentHandTracking({
  documentType,
  isDocumentReady,
}: UseDocumentHandTrackingOptions) {
  const { user } = useAuth();
  const [enabled, setEnabled] = useState(false);
  const [cameraEnabled, setCameraEnabled] = useState(false);
  const [status, setStatus] = useState<DocumentHandTrackingStatus>('off');
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [lastFeedback, setLastFeedback] = useState<string | null>(null);
  const [lastRecognisedGesture, setLastRecognisedGesture] = useState<string | null>(null);
  const [thresholds, setThresholds] = useState<{
    swipeLeft?: number;
    swipeRight?: number;
  }>({});

  const enabledRef = useRef(false);
  const lastEventIdRef = useRef<string | null>(null);
  const allowedSwipesRef = useRef<{ left: boolean; right: boolean }>({
    left: false,
    right: false,
  });

  const {
    videoRef,
    isCameraOn,
    cameraError,
    isModelLoading,
    modelError,
    handDetected,
    recentEvents,
  } = useHandTracking(cameraEnabled, { enableLocalCursorClick: false });

  const stopHandTracking = useCallback(() => {
    enabledRef.current = false;
    setEnabled(false);
    setCameraEnabled(false);
    setStatus('off');
    setErrorMessage(null);
  }, []);

  useEffect(() => {
    if (!user && enabledRef.current) {
      stopHandTracking();
    }
  }, [user, stopHandTracking]);

  useEffect(() => {
    return () => {
      enabledRef.current = false;
    };
  }, []);

  // Validate calibration when enabled becomes true
  useEffect(() => {
    if (!enabled || !user || !isDocumentReady) return;
    let cancelled = false;

    const init = async () => {
      try {
        const [profile, handRecord] = await Promise.all([
          getUserProfile(user.id),
          getCalibrationRecord<HandCalibrationSession>(user.id, 'hand'),
        ]);

        if (cancelled || !enabledRef.current) return;

        if (
          !profile.hand_tracking_enabled ||
          !handRecord ||
          handRecord.status !== 'completed'
        ) {
          enabledRef.current = false;
          setEnabled(false);
          setCameraEnabled(false);
          setStatus('calibration_required');
          setErrorMessage('Complete hand calibration before enabling hand tracking.');
          return;
        }

        const validated = validateHandCalibrationRecord(handRecord);
        if (!validated.ok || !validated.session.detection?.verified) {
          enabledRef.current = false;
          setEnabled(false);
          setCameraEnabled(false);
          setStatus('calibration_required');
          setErrorMessage('Saved hand calibration is incomplete. Please recalibrate.');
          return;
        }

        const leftRec = validated.session.gestures['swipe-left'];
        const rightRec = validated.session.gestures['swipe-right'];
        allowedSwipesRef.current = {
          left: Boolean(leftRec?.status === 'completed' && leftRec.enabled),
          right: Boolean(rightRec?.status === 'completed' && rightRec.enabled),
        };
        setThresholds({
          swipeLeft: validated.session.personalisedThresholds?.swipeLeft,
          swipeRight: validated.session.personalisedThresholds?.swipeRight,
        });

        setCameraEnabled(true);
      } catch (err) {
        if (cancelled || !enabledRef.current) return;
        enabledRef.current = false;
        setEnabled(false);
        setCameraEnabled(false);
        setStatus('error');
        setErrorMessage(
          err instanceof Error && err.message
            ? err.message
            : 'Unable to start hand tracking.'
        );
      }
    };

    void init();
    return () => {
      cancelled = true;
    };
  }, [enabled, user, isDocumentReady]);

  // Update status from useHandTracking
  useEffect(() => {
    if (!enabled || !cameraEnabled) return;
    const err = cameraError || modelError;
    if (err) {
      setStatus('error');
      setErrorMessage(err);
      return;
    }
    if (!isCameraOn || isModelLoading) {
      setStatus('starting');
      return;
    }
    setStatus(handDetected ? 'active' : 'no_hand');
  }, [
    enabled,
    cameraEnabled,
    isCameraOn,
    isModelLoading,
    handDetected,
    cameraError,
    modelError,
  ]);

  // Dispatch Swipe Left / Swipe Right through InteractionEngine
  useEffect(() => {
    if (!enabled || !cameraEnabled) return;
    const latest = recentEvents[0];
    if (!latest || latest.eventId === lastEventIdRef.current) return;
    lastEventIdRef.current = latest.eventId;

    const gestureId = latest.gesture.id;
    setLastRecognisedGesture(latest.gesture.name);

    if (gestureId !== 'swipe-right' && gestureId !== 'swipe-left') {
      return;
    }
    if (gestureId === 'swipe-right' && !allowedSwipesRef.current.right) return;
    if (gestureId === 'swipe-left' && !allowedSwipesRef.current.left) return;

    const command =
      documentType === 'ppt'
        ? {
            module: 'ppt' as const,
            action: (gestureId === 'swipe-right'
              ? 'next_slide'
              : 'previous_slide') as 'next_slide' | 'previous_slide',
            source: 'hand' as const,
          }
        : {
            module: 'pdf' as const,
            action: (gestureId === 'swipe-right'
              ? 'next_page'
              : 'previous_page') as 'next_page' | 'previous_page',
            source: 'hand' as const,
          };

    void interactionEngine.dispatch(command).then((result) => {
      if (result === 'handled') {
        const label =
          documentType === 'ppt'
            ? gestureId === 'swipe-right'
              ? 'Next slide'
              : 'Previous slide'
            : gestureId === 'swipe-right'
            ? 'Next page'
            : 'Previous page';
        setLastFeedback(`${latest.gesture.name} — ${label}`);
      }
    });
  }, [enabled, cameraEnabled, recentEvents, documentType]);

  const toggleHandTracking = useCallback(() => {
    if (enabledRef.current) {
      stopHandTracking();
    } else {
      if (!user || !isDocumentReady) return;
      enabledRef.current = true;
      setEnabled(true);
      setStatus('starting');
      setErrorMessage(null);
      setLastFeedback(null);
      setLastRecognisedGesture(null);
    }
  }, [user, isDocumentReady, stopHandTracking]);

  return {
    videoRef,
    enabled,
    status,
    errorMessage,
    lastFeedback,
    lastRecognisedGesture,
    handDetected,
    thresholds,
    toggleHandTracking,
    stopHandTracking,
  };
}
