import React, { useEffect, useRef, useState } from 'react';
import {
  ArrowRight,
  Camera,
  Check,
  Circle,
  RotateCcw,
  SkipForward,
  Square,
} from 'lucide-react';
import { useHandTracking } from '../../hooks/useHandTracking';
import {
  calculateSwipeThreshold,
  createEmptyHandCalibrationSession,
  DEFAULT_HAND_REPETITIONS,
  HAND_CALIBRATION_SPECS,
  isHandCalibrationComplete,
} from '../../inputs/hand/HandCalibration';
import type {
  HandCalibrationSession,
  HandCalibrationSpec,
  HandGestureCalibrationRecord,
} from '../../inputs/hand/HandCalibration';
import type { SaveStatus } from './HeadCalibrationSection';

type CalibrationStepStatus = 'pending' | 'active' | 'completed' | 'skipped';

type HandCalibrationUIState =
  | 'ready'
  | 'initializing'
  | 'detecting'
  | 'countdown'
  | 'capturing'
  | 'waiting_release'
  | 'success'
  | 'failed';

const COUNTDOWN_SECONDS = 3;
const DETECTION_STABLE_MS = 2000;
const DETECTION_LOSS_GRACE_MS = 350;
const TOTAL_STEPS = 1 + HAND_CALIBRATION_SPECS.length;

interface HandCalibrationSectionProps {
  initialSession?: HandCalibrationSession | null;
  initialCompleted?: boolean;
  onSessionChange?: (session: HandCalibrationSession) => void;
  onSaveSession?: (session: HandCalibrationSession, isCompleted: boolean) => void;
  saveStatus?: SaveStatus;
  saveError?: string | null;
  onRetrySave?: () => void;
  onProgressChange?: (percent: number) => void;
}

function getInitialHandStepIndex(
  initialSession?: HandCalibrationSession | null
): number {
  if (!initialSession?.detection?.verified) return 0;
  const firstUnfinished = HAND_CALIBRATION_SPECS.findIndex(
    (spec) => !initialSession.gestures[spec.id]
  );
  return firstUnfinished === -1 ? 1 : firstUnfinished + 1;
}

function renderStepIcon(status: CalibrationStepStatus) {
  if (status === 'completed') {
    return <Check size={13} strokeWidth={2.5} aria-hidden="true" />;
  }
  if (status === 'skipped') {
    return <SkipForward size={12} strokeWidth={2.2} aria-hidden="true" />;
  }
  return <Circle size={10} strokeWidth={2.5} aria-hidden="true" />;
}

export const HandCalibrationSection: React.FC<HandCalibrationSectionProps> = ({
  initialSession,
  initialCompleted = false,
  onSessionChange,
  onSaveSession,
  saveStatus = 'idle',
  saveError = null,
  onRetrySave,
  onProgressChange,
}) => {
  const [cameraEnabled, setCameraEnabled] = useState(false);
  const {
    videoRef,
    isCameraOn,
    cameraError,
    isModelLoading,
    modelError,
    handDetected,
    isTrackingStable,
    hasConflict,
    conflictReason,
    recentEvents,
    hands,
  } = useHandTracking(cameraEnabled, { enableLocalCursorClick: false });

  const [uiState, setUiState] = useState<HandCalibrationUIState>('ready');
  const [activeStepIndex, setActiveStepIndex] = useState(() =>
    getInitialHandStepIndex(initialSession)
  );
  const [countdownSec, setCountdownSec] = useState(COUNTDOWN_SECONDS);
  const [detectionProgress, setDetectionProgress] = useState(0);
  const [completedReps, setCompletedReps] = useState<number[]>([]);
  const [feedback, setFeedback] = useState<string>(
    'Click Start calibration to enable your camera and verify hand detection.'
  );
  const [showSummary, setShowSummary] = useState(
    () => Boolean(initialCompleted && initialSession?.detection?.verified)
  );
  const [isTestingMode, setIsTestingMode] = useState(false);
  const [lastTestedGesture, setLastTestedGesture] = useState<{
    name: string;
    action: string;
  } | null>(null);

  const [session, setSession] = useState<HandCalibrationSession>(
    () => initialSession ?? createEmptyHandCalibrationSession()
  );

  const stableSinceRef = useRef<number | null>(null);
  const lostSinceRef = useRef<number | null>(null);
  const lastEventIdRef = useRef<string | null>(null);
  const completedRepsRef = useRef<number[]>([]);

  const trackingRef = useRef({
    isCameraOn,
    isModelLoading,
    handDetected,
    isTrackingStable,
    hasConflict,
    conflictReason,
  });
  trackingRef.current = {
    isCameraOn,
    isModelLoading,
    handDetected,
    isTrackingStable,
    hasConflict,
    conflictReason,
  };

  const sessionRef = useRef(session);
  sessionRef.current = session;

  const updateSession = (next: HandCalibrationSession) => {
    sessionRef.current = next;
    setSession(next);
    onSessionChange?.(next);
    onSaveSession?.(next, isHandCalibrationComplete(next));
  };

  useEffect(() => {
    const handled =
      (session.detection?.verified ? 1 : 0) + Object.keys(session.gestures).length;
    onProgressChange?.(Math.round((handled / TOTAL_STEPS) * 100));
  }, [session, onProgressChange]);

  // Surface camera or model errors
  useEffect(() => {
    if (!cameraEnabled) return;
    const err = cameraError || modelError;
    if (err) {
      setUiState('failed');
      setFeedback(err);
    }
  }, [cameraEnabled, cameraError, modelError]);

  // Countdown timer
  useEffect(() => {
    if (uiState !== 'countdown') return;
    if (countdownSec <= 0) {
      setUiState('capturing');
      const spec = HAND_CALIBRATION_SPECS[activeStepIndex - 1];
      if (spec) {
        setFeedback(
          `Perform "${spec.label}" (Repetition ${
            completedRepsRef.current.length + 1
          } of ${DEFAULT_HAND_REPETITIONS}).`
        );
      }
      return;
    }

    const timer = window.setTimeout(() => {
      setCountdownSec((prev) => prev - 1);
    }, 1000);
    return () => window.clearTimeout(timer);
  }, [uiState, countdownSec, activeStepIndex]);

  // Step 0: Hand detection verification with monotonic interval timer
  useEffect(() => {
    if (activeStepIndex !== 0 || uiState !== 'detecting') return;

    const timer = window.setInterval(() => {
      const {
        isCameraOn: camOn,
        isModelLoading: modelLoading,
        handDetected: detected,
        hasConflict: conflict,
        conflictReason: reason,
      } = trackingRef.current;

      if (!camOn || modelLoading) {
        setFeedback('Starting camera and loading MediaPipe Hand Landmarker...');
        return;
      }

      const now = performance.now();

      if (conflict && reason) {
        if (stableSinceRef.current !== null && import.meta.env.DEV) {
          console.debug('[HandCalibration] Timer reset: conflict', reason);
        }
        stableSinceRef.current = null;
        lostSinceRef.current = null;
        setDetectionProgress(0);
        setFeedback(reason);
        return;
      }

      if (!detected) {
        if (stableSinceRef.current !== null) {
          if (lostSinceRef.current === null) {
            lostSinceRef.current = now;
          } else if (now - lostSinceRef.current >= DETECTION_LOSS_GRACE_MS) {
            if (import.meta.env.DEV) {
              console.debug('[HandCalibration] Timer reset: hand lost');
            }
            stableSinceRef.current = null;
            lostSinceRef.current = null;
            setDetectionProgress(0);
            setFeedback('Position one hand comfortably inside the camera frame.');
          }
        } else {
          setFeedback('Position one hand comfortably inside the camera frame.');
        }
        return;
      }

      lostSinceRef.current = null;

      if (stableSinceRef.current === null) {
        stableSinceRef.current = now;
        if (import.meta.env.DEV) {
          console.debug('[HandCalibration] Detection timer started', {
            handDetected: detected,
          });
        }
      }

      const elapsed = now - stableSinceRef.current;
      const pct = Math.min(100, (elapsed / DETECTION_STABLE_MS) * 100);
      setDetectionProgress(pct);
      setFeedback('Hold your hand steady inside the frame...');

      if (import.meta.env.DEV && Math.round(pct) % 25 === 0) {
        console.debug('[HandCalibration] Detection progress:', {
          elapsedMs: Math.round(elapsed),
          progress: Math.round(pct),
        });
      }

      if (elapsed >= DETECTION_STABLE_MS) {
        window.clearInterval(timer);
        if (import.meta.env.DEV) {
          console.debug('[HandCalibration] Hand detection completed');
        }
        const nextSession: HandCalibrationSession = {
          ...sessionRef.current,
          detection: {
            verified: true,
            stableDurationMs: DETECTION_STABLE_MS,
            timestampMs: Date.now(),
          },
        };
        updateSession(nextSession);
        setUiState('success');
        setFeedback('Hand detection verified! You can now calibrate gestures.');
      }
    }, 50);

    return () => window.clearInterval(timer);
  }, [activeStepIndex, uiState]);

  // Steps 1..6: Guided gesture recognition
  const currentSpec: HandCalibrationSpec | null =
    activeStepIndex > 0 ? HAND_CALIBRATION_SPECS[activeStepIndex - 1] : null;

  useEffect(() => {
    if (isTestingMode) {
      const latest = recentEvents[0];
      if (latest && latest.eventId !== lastEventIdRef.current) {
        lastEventIdRef.current = latest.eventId;
        setLastTestedGesture({
          name: latest.gesture.name,
          action: latest.gesture.mappedAction,
        });
      }
      return;
    }

    if (!currentSpec) return;

    const activeMatch = hands.find((h) => h.gesture?.id === currentSpec.id);
    const latestEvent = recentEvents[0];

    if (uiState === 'waiting_release') {
      if (!activeMatch) {
        setUiState('capturing');
        setFeedback(
          `Perform "${currentSpec.label}" (Repetition ${
            completedRepsRef.current.length + 1
          } of ${DEFAULT_HAND_REPETITIONS}).`
        );
      }
      return;
    }

    if (uiState !== 'capturing') return;

    let matchedConfidence: number | null = null;

    if (
      latestEvent &&
      latestEvent.gesture.id === currentSpec.id &&
      latestEvent.eventId !== lastEventIdRef.current
    ) {
      lastEventIdRef.current = latestEvent.eventId;
      matchedConfidence = latestEvent.gesture.confidence;
    } else if (currentSpec.kind === 'static' && activeMatch?.gesture) {
      matchedConfidence = activeMatch.gesture.confidence;
    }

    if (matchedConfidence === null) return;

    const nextReps = [...completedRepsRef.current, matchedConfidence];
    completedRepsRef.current = nextReps;
    setCompletedReps(nextReps);

    if (nextReps.length >= DEFAULT_HAND_REPETITIONS) {
      const latestSession = sessionRef.current;
      let comfortableDisplacement: number | null = null;
      let activationThreshold: number | null = null;
      const nextThresholds = { ...latestSession.personalisedThresholds };

      if (currentSpec.kind === 'dynamic') {
        const baseDisp =
          currentSpec.id === 'swipe-left' || currentSpec.id === 'swipe-right'
            ? 0.16
            : 0.15;
        const estimatedDisplacements = nextReps.map(
          (conf) => baseDisp * Math.max(1, conf / 85)
        );
        const outcome = calculateSwipeThreshold(estimatedDisplacements);
        if (outcome.ok) {
          comfortableDisplacement = outcome.comfortableDisplacement;
          activationThreshold = outcome.activationThreshold;
          if (currentSpec.id === 'swipe-right') {
            nextThresholds.swipeRight = outcome.activationThreshold;
          } else if (currentSpec.id === 'swipe-left') {
            nextThresholds.swipeLeft = outcome.activationThreshold;
          } else if (currentSpec.id === 'swipe-up') {
            nextThresholds.swipeUp = outcome.activationThreshold;
          } else if (currentSpec.id === 'swipe-down') {
            nextThresholds.swipeDown = outcome.activationThreshold;
          }
        }
      }

      const record: HandGestureCalibrationRecord = {
        gestureId: currentSpec.id,
        label: currentSpec.label,
        assignedAction: currentSpec.assignedAction,
        repetitionsCompleted: nextReps.length,
        targetRepetitions: DEFAULT_HAND_REPETITIONS,
        confidenceSamples: nextReps,
        comfortableDisplacement,
        activationThreshold,
        status: 'completed',
        enabled: true,
        timestampMs: Date.now(),
      };
      const nextSession: HandCalibrationSession = {
        ...latestSession,
        personalisedThresholds: nextThresholds,
        gestures: { ...latestSession.gestures, [currentSpec.id]: record },
      };
      updateSession(nextSession);
      setUiState('success');
      setFeedback(
        activationThreshold !== null
          ? `"${currentSpec.label}" calibrated! Threshold: ${activationThreshold.toFixed(
              2
            )}`
          : `"${currentSpec.label}" verified!`
      );
    } else {
      setUiState('waiting_release');
      setFeedback(
        `Repetition ${nextReps.length} captured! Relax your hand before repetition ${
          nextReps.length + 1
        }.`
      );
    }
  }, [
    isTestingMode,
    currentSpec,
    uiState,
    hands,
    recentEvents,
    session,
  ]);

  const startDetectionStep = () => {
    stableSinceRef.current = null;
    setDetectionProgress(0);
    setCameraEnabled(true);
    setUiState('detecting');
    setFeedback('Starting camera and loading MediaPipe Hand Landmarker...');
  };

  const startGestureStep = (spec: HandCalibrationSpec) => {
    if (!session.detection?.verified) return;
    completedRepsRef.current = [];
    setCompletedReps([]);
    lastEventIdRef.current = recentEvents[0]?.eventId ?? null;
    setCameraEnabled(true);
    setCountdownSec(COUNTDOWN_SECONDS);
    setUiState('countdown');
    setFeedback(`Get ready to perform "${spec.label}"...`);
  };

  const handleSkipGesture = () => {
    if (!currentSpec) return;
    const record: HandGestureCalibrationRecord = {
      gestureId: currentSpec.id,
      label: currentSpec.label,
      assignedAction: currentSpec.assignedAction,
      repetitionsCompleted: 0,
      targetRepetitions: DEFAULT_HAND_REPETITIONS,
      confidenceSamples: [],
      status: 'skipped',
      enabled: false,
      timestampMs: Date.now(),
    };
    const latestSession = sessionRef.current;
    const nextSession: HandCalibrationSession = {
      ...latestSession,
      gestures: { ...latestSession.gestures, [currentSpec.id]: record },
    };
    updateSession(nextSession);

    if (activeStepIndex < TOTAL_STEPS - 1) {
      goToStep(activeStepIndex + 1);
    } else {
      setShowSummary(true);
    }
  };

  const goToStep = (index: number) => {
    if (index > 0 && !session.detection?.verified) return;
    setShowSummary(false);
    setIsTestingMode(false);
    setActiveStepIndex(index);
    completedRepsRef.current = [];
    setCompletedReps([]);

    if (index === 0) {
      setUiState(session.detection?.verified ? 'success' : 'ready');
      setFeedback(
        session.detection?.verified
          ? 'Hand detection verified.'
          : 'Click Start calibration to verify hand detection.'
      );
    } else {
      const spec = HAND_CALIBRATION_SPECS[index - 1];
      const existing = session.gestures[spec.id];
      setUiState(existing?.status === 'completed' ? 'success' : 'ready');
      setFeedback(
        existing?.status === 'completed'
          ? `"${spec.label}" calibrated.`
          : `Click Start calibration to calibrate "${spec.label}".`
      );
    }
  };

  const allHandled =
    Boolean(session.detection?.verified) &&
    HAND_CALIBRATION_SPECS.every((s) => Boolean(session.gestures[s.id]));
  const hasEnabledGesture = isHandCalibrationComplete(session);

  const getStepStatus = (index: number): CalibrationStepStatus => {
    if (index === 0) {
      if (session.detection?.verified) return 'completed';
      return activeStepIndex === 0 ? 'active' : 'pending';
    }
    const spec = HAND_CALIBRATION_SPECS[index - 1];
    const rec = session.gestures[spec.id];
    if (rec?.status === 'completed') return 'completed';
    if (rec?.status === 'skipped') return 'skipped';
    if (index === activeStepIndex && !showSummary) return 'active';
    return 'pending';
  };

  if (isTestingMode && allHandled) {
    return (
      <section className="cal-card" aria-label="Test hand gestures">
        <div className="cal-step-header">
          <span className="cal-step-pill">Hand Gesture Testing</span>
          <h2 className="cal-gesture-title">Test your hand gestures</h2>
          <p className="cal-gesture-instructions">
            Perform any calibrated hand gesture to preview its recognised
            action. No application commands are executed here.
          </p>
        </div>

        <div className="cal-reps-row" style={{ marginTop: 12 }}>
          <span className="cal-reps-label">
            Last recognised:{' '}
            <strong>
              {lastTestedGesture
                ? `${lastTestedGesture.name} (${lastTestedGesture.action})`
                : 'None yet'}
            </strong>
          </span>
          <span className="cal-step-pill">
            {handDetected ? 'Hand detected' : 'No hand detected'}
          </span>
        </div>

        <div className="cal-action-row" style={{ marginTop: 16 }}>
          <button
            type="button"
            onClick={() => {
              setIsTestingMode(false);
              setShowSummary(true);
            }}
            className="cal-btn"
          >
            Back to summary
          </button>
        </div>
      </section>
    );
  }

  if (showSummary && allHandled) {
    return (
      <section className="cal-card" aria-label="Hand calibration summary">
        <div className="cal-step-header">
          <span className="cal-step-pill">Hand Calibration Summary</span>
          <h2 className="cal-gesture-title">Review your hand gestures</h2>
          <p className="cal-gesture-instructions">
            {hasEnabledGesture
              ? 'You can recalibrate any individual gesture or test your hand controls.'
              : 'At least one gesture must be calibrated to enable hand controls.'}
          </p>
        </div>

        <ul className="cal-summary-list">
          {HAND_CALIBRATION_SPECS.map((spec, idx) => {
            const rec = session.gestures[spec.id];
            const isSkipped = rec?.status === 'skipped';
            return (
              <li key={spec.id} className="cal-summary-item">
                <div>
                  <strong>{spec.label}</strong>
                  <span className="cal-summary-action">
                    {spec.assignedAction} · {isSkipped ? 'Disabled' : 'Enabled'}
                  </span>
                </div>
                <div className="cal-summary-right">
                  <span
                    className={`cal-step-pill ${
                      isSkipped ? 'cal-step-pill--muted' : ''
                    }`}
                  >
                    {isSkipped
                      ? 'Skipped'
                      : spec.kind === 'dynamic' &&
                        rec?.activationThreshold != null
                      ? `Range: ${rec.comfortableDisplacement?.toFixed(2)} · Threshold: ${rec.activationThreshold.toFixed(2)}`
                      : 'Verified'}
                  </span>
                  <button
                    type="button"
                    onClick={() => goToStep(idx + 1)}
                    className="cal-btn"
                  >
                    Recalibrate
                  </button>
                </div>
              </li>
            );
          })}
        </ul>

        <div className="cal-action-row" style={{ marginTop: 16 }}>
          <button
            type="button"
            disabled={!hasEnabledGesture}
            onClick={() => {
              setCameraEnabled(true);
              setLastTestedGesture(null);
              setIsTestingMode(true);
            }}
            className="cal-btn cal-btn--primary"
          >
            Test hand gestures
          </button>
        </div>
      </section>
    );
  }

  const currentRecord = currentSpec ? session.gestures[currentSpec.id] : undefined;

  return (
    <section
      className="cal-card cal-card--two-col"
      aria-label="Hand gesture calibration"
    >
      <div className="cal-camera-col">
        <div className="cal-camera-preview">
          <video ref={videoRef} className="cal-camera-video" playsInline muted />
          {!cameraEnabled && (
            <div className="cal-camera-overlay">
              <Camera size={28} strokeWidth={1.6} aria-hidden="true" />
              <p className="cal-camera-placeholder__text">
                Camera preview will appear here during hand calibration.
              </p>
            </div>
          )}
          {uiState === 'countdown' && (
            <div className="cal-camera-badge-overlay" aria-live="polite">
              Starting in {countdownSec}...
            </div>
          )}
        </div>

        <div className={`cal-camera-guidance ${currentSpec ? 'cal-camera-guidance--illustrated' : ''}`}>
        {currentSpec?.id === 'swipe-right' && (
          <div className="cal-swipe-demo" role="img" aria-label="Swipe right hand gesture animation">
            <span className="cal-swipe-trail" aria-hidden="true" />
            <img className="cal-swipe-hand" src="/images/swipe-right.gif" alt="" />
          </div>
        )}
        {currentSpec?.id === 'swipe-left' && (
          <div className="cal-swipe-demo cal-swipe-demo--left" role="img" aria-label="Swipe left hand gesture animation">
            <span className="cal-swipe-trail cal-swipe-trail--left" aria-hidden="true" />
            <img className="cal-swipe-hand cal-swipe-hand--left" src="/images/swipe-left.gif" alt="" />
          </div>
        )}
        {currentSpec?.id === 'swipe-up' && (
          <div className="cal-swipe-demo cal-swipe-demo--up" role="img" aria-label="Swipe up hand gesture animation">
            <img className="cal-swipe-hand cal-swipe-hand--up" src="/images/swipe-up.gif" alt="" />
            <svg className="cal-swipe-direction-arrow" viewBox="0 0 32 48" aria-hidden="true" focusable="false">
              <path d="M16 43V6M5 17 16 6l11 11" />
            </svg>
          </div>
        )}
        {currentSpec?.id === 'swipe-down' && (
          <div className="cal-swipe-demo cal-swipe-demo--down" role="img" aria-label="Swipe down hand gesture animation">
            <img className="cal-swipe-hand cal-swipe-hand--down" src="/images/swipe-down.gif" alt="" />
            <svg className="cal-swipe-direction-arrow cal-swipe-direction-arrow--down" viewBox="0 0 32 48" aria-hidden="true" focusable="false">
              <path d="M16 43V6M5 17 16 6l11 11" />
            </svg>
          </div>
        )}
        {currentSpec?.id === 'pointing' && (
          <div className="cal-swipe-demo" role="img" aria-label="Pointing finger hand illustration">
            <img src="/images/pointing-finger.png" alt="" />
          </div>
        )}
        {currentSpec?.id === 'open-palm' && (
          <div className="cal-swipe-demo" role="img" aria-label="Open palm hand illustration">
            <img src="/images/open-palm.png" alt="" />
          </div>
        )}

        <div className={`cal-camera-status-row ${currentSpec && !cameraEnabled ? 'cal-camera-status-row--illustrated-idle' : ''}`}>
          <div className="cal-camera-status">
            <span
              className={`cal-status-dot ${
                isCameraOn ? 'cal-status-dot--active' : ''
              }`}
              aria-hidden="true"
            />
            <span>
              Camera:{' '}
              {isModelLoading
                ? 'Initialising'
                : isCameraOn
                ? 'Active'
                : 'Not started'}
            </span>
          </div>
          {isCameraOn && (
            <span className="cal-camera-status">
              {handDetected ? 'Hand detected' : 'No hand detected'}
            </span>
          )}
          {cameraEnabled && (
            <button
              type="button"
              onClick={() => {
                setCameraEnabled(false);
                setUiState('ready');
              }}
              className="cal-btn"
            >
              <Square size={12} aria-hidden="true" />
              <span>Stop camera</span>
            </button>
          )}
        </div>
        </div>
      </div>

      <div className="cal-details-col">
        <div className="cal-step-header">
          <span className="cal-step-pill">
            Step {activeStepIndex + 1} of {TOTAL_STEPS}
          </span>
          <h2 className="cal-gesture-title">
            {currentSpec?.id === 'swipe-right'
              ? 'Swipe Right (Right Hand)'
              : currentSpec?.id === 'swipe-left'
                ? 'Swipe Left (Left Hand)'
              : currentSpec ? currentSpec.label : 'Hand detection'}
          </h2>
          <p className="cal-gesture-instructions">
            {currentSpec
              ? currentSpec.instructions
              : 'Position one hand comfortably inside the camera frame.'}
          </p>
          <p className="cal-gesture-action">
            Intended action:{' '}
            <strong>
              {currentSpec
                ? currentSpec.assignedAction
                : 'Verify reliable hand tracking'}
            </strong>
          </p>
        </div>

        {currentSpec && (
          <div className="cal-reps-row" aria-label="Repetition progress">
            <span className="cal-reps-label">
              Repetitions ({completedReps.length}/{DEFAULT_HAND_REPETITIONS})
            </span>
            <div className="cal-reps-dots">
              {Array.from({ length: DEFAULT_HAND_REPETITIONS }, (_, i) => (
                <span
                  key={i}
                  className={`cal-rep-dot ${
                    i < completedReps.length ? 'cal-rep-dot--done' : ''
                  }`}
                >
                  {i + 1}
                </span>
              ))}
            </div>
          </div>
        )}

        {activeStepIndex === 0 && uiState === 'detecting' && (
          <div className="cal-capture-progress">
            <div className="cal-overall-bar">
              <div
                className="cal-overall-fill"
                style={{ width: `${Math.round(detectionProgress)}%` }}
              />
            </div>
            <span>{Math.round(detectionProgress)}%</span>
          </div>
        )}

        <div className="cal-action-row">
          {uiState === 'failed' ? (
            <button
              type="button"
              onClick={() =>
                currentSpec ? startGestureStep(currentSpec) : startDetectionStep()
              }
              className="cal-btn cal-btn--primary"
            >
              <RotateCcw size={15} aria-hidden="true" />
              <span>Retry</span>
            </button>
          ) : activeStepIndex === 0 ? (
            session.detection?.verified ? (
              <>
                <button
                  type="button"
                  onClick={startDetectionStep}
                  className="cal-btn"
                >
                  <RotateCcw size={15} aria-hidden="true" />
                  <span>Recalibrate</span>
                </button>
                <button
                  type="button"
                  onClick={() => goToStep(1)}
                  className="cal-btn cal-btn--primary"
                >
                  <span>Next gesture</span>
                  <ArrowRight size={15} aria-hidden="true" />
                </button>
              </>
            ) : (
              <button
                type="button"
                onClick={startDetectionStep}
                disabled={uiState === 'detecting'}
                className="cal-btn cal-btn--primary"
              >
                {uiState === 'detecting' ? 'Detecting...' : 'Start calibration'}
              </button>
            )
          ) : (
            <>
              {(uiState === 'ready' || uiState === 'success') && (
                <button
                  type="button"
                  onClick={() => currentSpec && startGestureStep(currentSpec)}
                  className={`cal-btn ${
                    currentRecord?.status === 'completed'
                      ? ''
                      : 'cal-btn--primary'
                  }`}
                >
                  <RotateCcw size={15} aria-hidden="true" />
                  <span>
                    {currentRecord?.status === 'completed'
                      ? 'Recalibrate gesture'
                      : 'Start calibration'}
                  </span>
                </button>
              )}

              <button
                type="button"
                onClick={handleSkipGesture}
                className="cal-btn"
              >
                <SkipForward size={15} aria-hidden="true" />
                <span>Skip gesture</span>
              </button>

              {currentRecord && (
                <button
                  type="button"
                  onClick={() =>
                    activeStepIndex < TOTAL_STEPS - 1
                      ? goToStep(activeStepIndex + 1)
                      : setShowSummary(true)
                  }
                  className="cal-btn cal-btn--primary"
                >
                  <span>
                    {activeStepIndex < TOTAL_STEPS - 1
                      ? 'Next gesture'
                      : 'View summary'}
                  </span>
                  <ArrowRight size={15} aria-hidden="true" />
                </button>
              )}
            </>
          )}
        </div>

        <div
          className={`cal-feedback-box ${
            uiState === 'success'
              ? 'cal-feedback-box--success'
              : uiState === 'failed'
              ? 'cal-feedback-box--error'
              : ''
          }`}
          aria-live="polite"
        >
          {feedback}
        </div>

        {saveStatus !== 'idle' && (
          <div className="cal-camera-status-row" aria-live="polite">
            <span className="cal-camera-status">
              {saveStatus === 'saving'
                ? 'Saving progress...'
                : saveStatus === 'saved'
                ? 'All changes saved'
                : saveError || 'Unable to save progress'}
            </span>
            {saveStatus === 'error' && onRetrySave && (
              <button type="button" onClick={onRetrySave} className="cal-btn">
                Retry save
              </button>
            )}
          </div>
        )}

        <ol className="cal-steps-list" aria-label="Hand calibration steps">
          {Array.from({ length: TOTAL_STEPS }, (_, index) => {
            const label =
              index === 0
                ? 'Hand detection'
                : HAND_CALIBRATION_SPECS[index - 1].label;
            const status = getStepStatus(index);
            const canClick = index === 0 || Boolean(session.detection?.verified);
            return (
              <li
                key={label}
                className={`cal-step-item cal-step-item--${status}`}
              >
                <button
                  type="button"
                  disabled={!canClick}
                  onClick={() => goToStep(index)}
                  className="cal-step-item__btn"
                >
                  <span className="cal-step-item__icon">
                    {renderStepIcon(status)}
                  </span>
                  <span className="cal-step-item__label">
                    {index + 1}. {label}
                  </span>
                  <span className="cal-step-item__status">{status}</span>
                </button>
              </li>
            );
          })}
        </ol>
      </div>
    </section>
  );
};
