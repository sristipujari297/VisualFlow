import React, { useEffect, useRef, useState } from 'react';
import {
  ArrowRight,
  Camera,
  Check,
  Circle,
  RotateCcw,
  SkipForward,
} from 'lucide-react';
import {
  buildPersonalisedGestureConfig,
  calculatePersonalisedThreshold,
  CALIBRATION_NEUTRAL_DEAD_ZONE_DEG,
  computeRepresentativeAngle,
  createEmptyCalibrationSession,
  DEFAULT_GESTURE_REPETITIONS,
  evaluateGestureSample,
  GESTURE_CALIBRATION_SPECS,
  validateNeutralSamples,
} from '../../inputs/head/HeadCalibration';
import type {
  GestureCalibrationRecord,
  GestureCalibrationSpec,
  HeadCalibrationSession,
} from '../../inputs/head/HeadCalibration';
import { HeadTracker } from '../../inputs/head/HeadTracker';
import type {
  ConfirmedHeadGesture,
  HeadAngles,
  HeadMovement,
} from '../../inputs/head/HeadTypes';
import { isHeadCalibrationComplete } from '../../services/calibrationService';

export type CalibrationStepStatus = 'pending' | 'active' | 'completed' | 'skipped';

type CalibrationUIState =
  | 'ready'
  | 'initializing'
  | 'waiting_face'
  | 'waiting_neutral'
  | 'countdown'
  | 'capturing'
  | 'return_neutral'
  | 'success'
  | 'failed';

const COUNTDOWN_SECONDS = 3;
const NEUTRAL_CAPTURE_MS = 2000;
const GESTURE_HOLD_CAPTURE_MS = 350;
const GESTURE_TIMEOUT_MS = 15000;
const TOTAL_STEPS = 1 + GESTURE_CALIBRATION_SPECS.length;

export type SaveStatus = 'idle' | 'saving' | 'saved' | 'error';

interface HeadCalibrationSectionProps {
  onProgressChange?: (percent: number) => void;
  initialSession?: HeadCalibrationSession | null;
  initialCompleted?: boolean;
  onSaveSession?: (session: HeadCalibrationSession, isCompleted: boolean) => void;
  saveStatus?: SaveStatus;
  saveError?: string | null;
  onRetrySave?: () => void;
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

function isInsideNeutralDeadZone(angles: HeadAngles): boolean {
  return (
    Math.abs(angles.yaw) <= CALIBRATION_NEUTRAL_DEAD_ZONE_DEG &&
    Math.abs(angles.pitch) <= CALIBRATION_NEUTRAL_DEAD_ZONE_DEG &&
    Math.abs(angles.roll) <= CALIBRATION_NEUTRAL_DEAD_ZONE_DEG
  );
}

function getInitialStepIndex(
  initialSession?: HeadCalibrationSession | null
): number {
  if (!initialSession?.neutral) return 0;
  const firstUnfinished = GESTURE_CALIBRATION_SPECS.findIndex(
    (spec) => !initialSession.gestures[spec.id]
  );
  return firstUnfinished === -1 ? 1 : firstUnfinished + 1;
}

export const HeadCalibrationSection: React.FC<HeadCalibrationSectionProps> = ({
  onProgressChange,
  initialSession,
  initialCompleted = false,
  onSaveSession,
  saveStatus = 'idle',
  saveError = null,
  onRetrySave,
}) => {
  const videoRef = useRef<HTMLVideoElement>(null);
  const trackerRef = useRef<HeadTracker | null>(null);

  const uiStateRef = useRef<CalibrationUIState>('ready');
  const activeStepRef = useRef<number>(0);
  const countdownStartRef = useRef<number>(0);
  const captureStartRef = useRef<number>(0);
  const stepStartRef = useRef<number>(0);
  const neutralSamplesRef = useRef<HeadAngles[]>([]);
  const gestureSamplesRef = useRef<number[]>([]);
  const completedRepsRef = useRef<number[]>([]);

  const [uiState, setUiState] = useState<CalibrationUIState>('ready');
  const [cameraStarted, setCameraStarted] = useState(false);
  const [faceDetected, setFaceDetected] = useState(false);
  const [countdownSec, setCountdownSec] = useState(COUNTDOWN_SECONDS);
  const [captureProgress, setCaptureProgress] = useState(0);
  const [liveAngle, setLiveAngle] = useState<number>(0);
  const [completedReps, setCompletedReps] = useState<number[]>([]);
  const [feedback, setFeedback] = useState<string>(
    'Click Start calibration to enable your camera and capture your neutral resting position.'
  );
  const [activeStepIndex, setActiveStepIndex] = useState(() =>
    getInitialStepIndex(initialSession)
  );
  const [showSummary, setShowSummary] = useState(
    () => Boolean(initialCompleted && initialSession?.neutral)
  );
  const [isTestingMode, setIsTestingMode] = useState(false);
  const [testMovement, setTestMovement] = useState<HeadMovement>('Neutral');
  const [testReady, setTestReady] = useState(false);
  const [lastConfirmedTest, setLastConfirmedTest] =
    useState<ConfirmedHeadGesture | null>(null);
  const [session, setSession] = useState<HeadCalibrationSession>(
    () => initialSession ?? createEmptyCalibrationSession()
  );
  const sessionRef = useRef<HeadCalibrationSession>(session);

  const commitSession = (nextSession: HeadCalibrationSession) => {
    sessionRef.current = nextSession;
    setSession(nextSession);
    if (import.meta.env.DEV) {
      console.debug('[HeadCalibration] Local session updated:', {
        completedGestures: Object.entries(nextSession.gestures)
          .filter(([, r]) => r?.status === 'completed')
          .map(([id]) => id),
      });
    }
    onSaveSession?.(nextSession, isHeadCalibrationComplete(nextSession));
  };

  const isTestingModeRef = useRef(false);
  useEffect(() => {
    isTestingModeRef.current = isTestingMode;
  }, [isTestingMode]);

  const setSyncedState = (next: CalibrationUIState) => {
    uiStateRef.current = next;
    setUiState(next);
  };

  useEffect(() => {
    activeStepRef.current = activeStepIndex;
  }, [activeStepIndex]);

  useEffect(() => {
    const completedCount =
      (session.neutral ? 1 : 0) + Object.keys(session.gestures).length;
    onProgressChange?.(Math.round((completedCount / TOTAL_STEPS) * 100));
  }, [session, onProgressChange]);

  useEffect(() => {
    const tracker = new HeadTracker();
    trackerRef.current = tracker;
    return () => {
      tracker.dispose();
      trackerRef.current = null;
    };
  }, []);

  const currentGestureSpec: GestureCalibrationSpec | null =
    activeStepIndex > 0 ? GESTURE_CALIBRATION_SPECS[activeStepIndex - 1] : null;

  const ensureTrackerStarted = async () => {
    if (!videoRef.current || !trackerRef.current || cameraStarted) return true;

    setSyncedState('initializing');
    setFeedback('Starting camera and loading MediaPipe Face Landmarker...');

    let started = false;
    await trackerRef.current.start(
      videoRef.current,
      (frame) => {
        setCameraStarted(true);
        setFaceDetected(frame.faceDetected);

        if (isTestingModeRef.current) {
          setTestMovement(frame.movement);
          setTestReady(frame.readyForNextGesture);
          if (frame.confirmedGesture) {
            setLastConfirmedTest(frame.confirmedGesture);
          }
          return;
        }

        const state = uiStateRef.current;
        const stepIdx = activeStepRef.current;

        // Step 0: Neutral Position
        if (stepIdx === 0) {
          if (state === 'initializing' || state === 'waiting_face') {
            if (!frame.faceDetected) {
              setSyncedState('waiting_face');
              setFeedback('Position your face in view of the camera...');
              return;
            }
            countdownStartRef.current = frame.timestampMs;
            setCountdownSec(COUNTDOWN_SECONDS);
            setSyncedState('countdown');
            setFeedback(
              'Sit comfortably and look straight ahead in your natural resting position.'
            );
            return;
          }

          if (state === 'countdown') {
            if (!frame.faceDetected) {
              setSyncedState('failed');
              setFeedback(
                'Face tracking was lost during the countdown. Please keep your face visible and retry.'
              );
              return;
            }
            const elapsed = frame.timestampMs - countdownStartRef.current;
            const remaining = Math.ceil(
              (COUNTDOWN_SECONDS * 1000 - elapsed) / 1000
            );
            if (remaining > 0) {
              setCountdownSec(remaining);
              return;
            }
            captureStartRef.current = frame.timestampMs;
            neutralSamplesRef.current = [];
            setCaptureProgress(0);
            setSyncedState('capturing');
            setFeedback('Hold steady — capturing your neutral position...');
            return;
          }

          if (state === 'capturing') {
            if (!frame.faceDetected) {
              setSyncedState('failed');
              setFeedback(
                'Face tracking was lost during capture. Please keep your face visible and retry.'
              );
              return;
            }

            neutralSamplesRef.current.push({ ...frame.rawAngles });
            const elapsed = frame.timestampMs - captureStartRef.current;
            setCaptureProgress(Math.min(100, (elapsed / NEUTRAL_CAPTURE_MS) * 100));

            if (elapsed >= NEUTRAL_CAPTURE_MS) {
              const outcome = validateNeutralSamples(neutralSamplesRef.current);
              if (!outcome.ok) {
                setSyncedState('failed');
                setFeedback(outcome.reason);
                return;
              }

              trackerRef.current?.setNeutralAngles(outcome.result.neutralAngles);
              const nextSession: HeadCalibrationSession = {
                ...createEmptyCalibrationSession(),
                neutral: outcome.result,
              };
              commitSession(nextSession);
              setSyncedState('success');
              setFeedback(
                `Neutral position calibrated (${outcome.result.sampleCount} samples).`
              );
            }
          }
          return;
        }

        // Steps 1..6: Individual Gesture Calibration
        const spec = GESTURE_CALIBRATION_SPECS[stepIdx - 1];
        if (!spec) return;

        setLiveAngle(frame.relativeAngles[spec.axis]);

        if (
          state === 'waiting_neutral' ||
          state === 'countdown' ||
          state === 'capturing' ||
          state === 'return_neutral'
        ) {
          if (!frame.faceDetected) {
            setSyncedState('failed');
            setFeedback(
              'Face tracking was lost. Please keep your face visible and retry.'
            );
            return;
          }
        }

        if (state === 'waiting_neutral') {
          if (isInsideNeutralDeadZone(frame.relativeAngles)) {
            countdownStartRef.current = frame.timestampMs;
            setCountdownSec(COUNTDOWN_SECONDS);
            setSyncedState('countdown');
            setFeedback(`Get ready to ${spec.label.toLowerCase()}...`);
          }
          return;
        }

        if (state === 'countdown') {
          const elapsed = frame.timestampMs - countdownStartRef.current;
          const remaining = Math.ceil(
            (COUNTDOWN_SECONDS * 1000 - elapsed) / 1000
          );
          if (remaining > 0) {
            setCountdownSec(remaining);
            return;
          }
          stepStartRef.current = frame.timestampMs;
          captureStartRef.current = 0;
          gestureSamplesRef.current = [];
          setSyncedState('capturing');
          setFeedback(
            `Perform "${spec.label}" comfortably (Repetition ${
              completedRepsRef.current.length + 1
            } of ${DEFAULT_GESTURE_REPETITIONS}).`
          );
          return;
        }

        if (state === 'capturing') {
          if (frame.timestampMs - stepStartRef.current > GESTURE_TIMEOUT_MS) {
            setSyncedState('failed');
            setFeedback(
              `Timed out waiting for "${spec.label}". Click Retry when ready.`
            );
            return;
          }

          const evalResult = evaluateGestureSample(frame.relativeAngles, spec);
          if (evalResult.kind === 'wrong') {
            captureStartRef.current = 0;
            gestureSamplesRef.current = [];
            setFeedback(evalResult.message);
            return;
          }

          if (evalResult.kind === 'neutral') {
            captureStartRef.current = 0;
            gestureSamplesRef.current = [];
            return;
          }

          // Valid movement in requested direction
          if (captureStartRef.current === 0) {
            captureStartRef.current = frame.timestampMs;
            gestureSamplesRef.current = [evalResult.angle];
          } else {
            gestureSamplesRef.current.push(evalResult.angle);
          }

          if (
            frame.timestampMs - captureStartRef.current >=
            GESTURE_HOLD_CAPTURE_MS
          ) {
            const repAngle = computeRepresentativeAngle(
              gestureSamplesRef.current
            );
            const nextReps = [...completedRepsRef.current, repAngle];
            completedRepsRef.current = nextReps;
            setCompletedReps(nextReps);
            captureStartRef.current = 0;
            gestureSamplesRef.current = [];

            if (nextReps.length >= DEFAULT_GESTURE_REPETITIONS) {
              const latestSession = sessionRef.current;
              const neutralSd = latestSession.neutral?.stdDev[spec.axis] ?? 0;
              const thresholdOutcome = calculatePersonalisedThreshold(
                nextReps,
                neutralSd
              );

              if (!thresholdOutcome.ok) {
                setSyncedState('failed');
                setFeedback(thresholdOutcome.reason);
                return;
              }

              const avgAngle =
                nextReps.reduce((sum, v) => sum + v, 0) / nextReps.length;
              const record: GestureCalibrationRecord = {
                gestureId: spec.id,
                label: spec.label,
                assignedAction: spec.assignedAction,
                axis: spec.axis,
                direction: spec.direction,
                repetitions: nextReps,
                representativeAngle: avgAngle,
                comfortableAngle: thresholdOutcome.comfortableAngle,
                activationThreshold: thresholdOutcome.activationThreshold,
                status: 'completed',
                enabled: true,
                timestampMs: Date.now(),
              };
              const nextSession: HeadCalibrationSession = {
                ...latestSession,
                neutralTolerance: Math.min(
                  latestSession.neutralTolerance,
                  thresholdOutcome.suggestedNeutralTolerance
                ),
                gestures: { ...latestSession.gestures, [spec.id]: record },
              };
              if (import.meta.env.DEV) {
                console.debug('[HeadCalibration] Gesture completed:', spec.id);
              }
              commitSession(nextSession);
              setSyncedState('success');
              setFeedback(
                `"${spec.label}" calibrated! Comfortable: ${thresholdOutcome.comfortableAngle.toFixed(
                  1
                )}°, Threshold: ${thresholdOutcome.activationThreshold.toFixed(
                  1
                )}°.`
              );
            } else {
              setSyncedState('return_neutral');
              setFeedback(
                `Repetition ${nextReps.length} captured! Return to neutral for repetition ${
                  nextReps.length + 1
                }.`
              );
            }
          }
          return;
        }

        if (state === 'return_neutral') {
          if (isInsideNeutralDeadZone(frame.relativeAngles)) {
            stepStartRef.current = frame.timestampMs;
            captureStartRef.current = 0;
            gestureSamplesRef.current = [];
            setSyncedState('capturing');
            setFeedback(
              `Perform "${spec.label}" comfortably (Repetition ${
                completedRepsRef.current.length + 1
              } of ${DEFAULT_GESTURE_REPETITIONS}).`
            );
          }
        }
      },
      (err) => {
        setSyncedState('failed');
        setFeedback(err);
      }
    );

    started = true;
    return started;
  };

  const startNeutralCalibration = async () => {
    setSession((prev) => ({ ...prev, neutral: null, gestures: {} }));
    setShowSummary(false);
    setActiveStepIndex(0);
    activeStepRef.current = 0;
    setCaptureProgress(0);
    setCountdownSec(COUNTDOWN_SECONDS);
    neutralSamplesRef.current = [];

    if (!cameraStarted) {
      await ensureTrackerStarted();
    } else {
      countdownStartRef.current = performance.now();
      setSyncedState('countdown');
      setFeedback(
        'Sit comfortably and look straight ahead in your natural resting position.'
      );
    }
  };

  const startGestureCalibration = async (spec: GestureCalibrationSpec) => {
    if (!session.neutral) return;
    completedRepsRef.current = [];
    setCompletedReps([]);
    gestureSamplesRef.current = [];
    captureStartRef.current = 0;
    setSyncedState('waiting_neutral');
    setFeedback(`Return to a stable neutral position to begin "${spec.label}".`);

    if (!cameraStarted) {
      await ensureTrackerStarted();
    }
  };

  const handleSkipGesture = () => {
    if (!currentGestureSpec) return;
    const record: GestureCalibrationRecord = {
      gestureId: currentGestureSpec.id,
      label: currentGestureSpec.label,
      assignedAction: currentGestureSpec.assignedAction,
      axis: currentGestureSpec.axis,
      direction: currentGestureSpec.direction,
      repetitions: [],
      representativeAngle: null,
      comfortableAngle: null,
      activationThreshold: null,
      status: 'skipped',
      enabled: false,
      timestampMs: Date.now(),
    };

    const latestSession = sessionRef.current;
    const nextGestures = {
      ...latestSession.gestures,
      [currentGestureSpec.id]: record,
    };
    const nextSession: HeadCalibrationSession = {
      ...latestSession,
      gestures: nextGestures,
    };
    commitSession(nextSession);

    if (activeStepIndex < TOTAL_STEPS - 1) {
      goToStep(activeStepIndex + 1);
    } else {
      setShowSummary(true);
    }
  };

  const goToStep = (index: number) => {
    if (index > 0 && !session.neutral) return;
    setShowSummary(false);
    setActiveStepIndex(index);
    activeStepRef.current = index;
    completedRepsRef.current = [];
    setCompletedReps([]);
    gestureSamplesRef.current = [];
    captureStartRef.current = 0;

    if (index === 0) {
      setSyncedState(session.neutral ? 'success' : 'ready');
      setFeedback(
        session.neutral
          ? 'Neutral position calibrated.'
          : 'Click Start calibration to capture your neutral resting position.'
      );
    } else {
      const spec = GESTURE_CALIBRATION_SPECS[index - 1];
      const existing = session.gestures[spec.id];
      if (existing?.status === 'completed') {
        setSyncedState('success');
        setFeedback(
          `"${spec.label}" calibrated (${existing.representativeAngle?.toFixed(
            1
          )}°).`
        );
      } else {
        setSyncedState('ready');
        setFeedback(`Click Start calibration to calibrate "${spec.label}".`);
      }
    }
  };

  const allGesturesHandled =
    Boolean(session.neutral) &&
    GESTURE_CALIBRATION_SPECS.every((s) => Boolean(session.gestures[s.id]));

  const getStepStatus = (index: number): CalibrationStepStatus => {
    if (index === 0) {
      if (session.neutral) return 'completed';
      return activeStepIndex === 0 ? 'active' : 'pending';
    }
    const spec = GESTURE_CALIBRATION_SPECS[index - 1];
    const rec = session.gestures[spec.id];
    if (rec?.status === 'completed') return 'completed';
    if (rec?.status === 'skipped') return 'skipped';
    if (index === activeStepIndex && !showSummary) return 'active';
    return 'pending';
  };

  if (isTestingMode && allGesturesHandled) {
    return (
      <section className="cal-card" aria-label="Test personalised gestures">
        <div className="cal-step-header">
          <span className="cal-step-pill">Personalised Gesture Testing</span>
          <h2 className="cal-gesture-title">Test your calibrated controls</h2>
          <p className="cal-gesture-instructions">
            Perform any enabled head gesture to preview how it activates. No
            application commands are executed here.
          </p>
        </div>

        <div className="cal-reps-row" style={{ marginTop: 12 }}>
          <span className="cal-reps-label">
            Detected: <strong>{testMovement}</strong>
          </span>
          <span className="cal-reps-label">
            Last confirmed:{' '}
            <strong>
              {lastConfirmedTest
                ? `${lastConfirmedTest.movement} (${lastConfirmedTest.intendedAction})`
                : 'None yet'}
            </strong>
          </span>
          <span className="cal-step-pill">
            {testReady ? 'Ready for next gesture' : 'Hold or return to neutral'}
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

  if (showSummary && allGesturesHandled) {
    return (
      <section className="cal-card" aria-label="Head calibration summary">
        <div className="cal-step-header">
          <span className="cal-step-pill">Head Calibration Summary</span>
          <h2 className="cal-gesture-title">Review your head gestures</h2>
          <p className="cal-gesture-instructions">
            You can recalibrate any individual gesture or test your personalised
            configuration.
          </p>
        </div>

        <ul className="cal-summary-list">
          {GESTURE_CALIBRATION_SPECS.map((spec, idx) => {
            const rec = session.gestures[spec.id];
            const isSkipped = rec?.status === 'skipped';
            return (
              <li key={spec.id} className="cal-summary-item">
                <div>
                  <strong>{spec.label}</strong>
                  <span className="cal-summary-action">
                    {spec.assignedAction} ·{' '}
                    {isSkipped ? 'Disabled' : 'Enabled'}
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
                      : `Range: ${rec?.comfortableAngle?.toFixed(1) ?? '0.0'}° · Threshold: ${rec?.activationThreshold?.toFixed(1) ?? '0.0'}°`}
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
            onClick={() => {
              const personalised = buildPersonalisedGestureConfig(session);
              trackerRef.current?.updateConfig(personalised);
              setLastConfirmedTest(null);
              setTestMovement('Neutral');
              setIsTestingMode(true);
            }}
            className="cal-btn cal-btn--primary"
          >
            Test personalised gestures
          </button>
        </div>
      </section>
    );
  }

  const currentGestureRecord: GestureCalibrationRecord | undefined =
    currentGestureSpec ? session.gestures[currentGestureSpec.id] : undefined;

  return (
    <section
      className="cal-card cal-card--two-col"
      aria-label="Head tracking calibration"
    >
      <div className="cal-camera-col">
        <div className="cal-camera-preview">
          <video ref={videoRef} className="cal-camera-video" playsInline muted />
          {!cameraStarted && uiState === 'ready' && (
            <div className="cal-camera-overlay">
              <Camera size={28} strokeWidth={1.6} aria-hidden="true" />
              <p className="cal-camera-placeholder__text">
                Camera preview will appear here during calibration.
              </p>
            </div>
          )}
          {uiState === 'countdown' && (
            <div className="cal-camera-badge-overlay" aria-live="polite">
              Starting in {countdownSec}...
            </div>
          )}
        </div>

        <div className="cal-camera-status-row">
          <div className="cal-camera-status">
            <span
              className={`cal-status-dot ${
                cameraStarted ? 'cal-status-dot--active' : ''
              }`}
              aria-hidden="true"
            />
            <span>
              Camera:{' '}
              {uiState === 'initializing'
                ? 'Initialising'
                : cameraStarted
                ? 'Active'
                : 'Not started'}
            </span>
          </div>
          {cameraStarted && (
            <span className="cal-camera-status">
              {faceDetected ? 'Face detected' : 'No face detected'}
            </span>
          )}
        </div>
      </div>

      <div className="cal-details-col">
        <div className="cal-step-header">
          <span className="cal-step-pill">
            Step {activeStepIndex + 1} of {TOTAL_STEPS}
          </span>
          <h2 className="cal-gesture-title">
            {currentGestureSpec ? currentGestureSpec.label : 'Neutral position'}
          </h2>
          <p className="cal-gesture-instructions">
            {currentGestureSpec
              ? currentGestureSpec.instructions
              : 'Sit comfortably and look straight ahead in your natural resting position.'}
          </p>
          <p className="cal-gesture-action">
            Intended action:{' '}
            <strong>
              {currentGestureSpec
                ? currentGestureSpec.assignedAction
                : 'Baseline reference for all head movements'}
            </strong>
          </p>
        </div>

        {currentGestureSpec && (
          <div className="cal-reps-row" aria-label="Repetition progress">
            <span className="cal-reps-label">
              Repetitions ({completedReps.length}/{DEFAULT_GESTURE_REPETITIONS})
            </span>
            <div className="cal-reps-dots">
              {Array.from({ length: DEFAULT_GESTURE_REPETITIONS }, (_, i) => (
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
            <span className="cal-live-angle">
              {currentGestureSpec.axis.toUpperCase()}: {liveAngle.toFixed(1)}°
            </span>
          </div>
        )}

        {activeStepIndex === 0 && uiState === 'capturing' && (
          <div className="cal-capture-progress">
            <div className="cal-overall-bar">
              <div
                className="cal-overall-fill"
                style={{ width: `${Math.round(captureProgress)}%` }}
              />
            </div>
            <span>{Math.round(captureProgress)}%</span>
          </div>
        )}

        <div className="cal-action-row">
          {uiState === 'failed' ? (
            <button
              type="button"
              onClick={() =>
                currentGestureSpec
                  ? startGestureCalibration(currentGestureSpec)
                  : startNeutralCalibration()
              }
              className="cal-btn cal-btn--primary"
            >
              <RotateCcw size={15} aria-hidden="true" />
              <span>Retry</span>
            </button>
          ) : activeStepIndex === 0 ? (
            session.neutral ? (
              <>
                <button
                  type="button"
                  onClick={startNeutralCalibration}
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
                onClick={startNeutralCalibration}
                disabled={uiState !== 'ready'}
                className="cal-btn cal-btn--primary"
              >
                {uiState === 'initializing'
                  ? 'Initialising...'
                  : uiState === 'waiting_face'
                  ? 'Waiting for face...'
                  : uiState === 'countdown'
                  ? `Hold steady (${countdownSec})...`
                  : uiState === 'capturing'
                  ? 'Capturing...'
                  : 'Start calibration'}
              </button>
            )
          ) : (
            <>
              {uiState === 'ready' || uiState === 'success' ? (
                <button
                  type="button"
                  onClick={() =>
                    currentGestureSpec &&
                    startGestureCalibration(currentGestureSpec)
                  }
                  className={`cal-btn ${
                    currentGestureRecord?.status === 'completed'
                      ? ''
                      : 'cal-btn--primary'
                  }`}
                >
                  <RotateCcw size={15} aria-hidden="true" />
                  <span>
                    {currentGestureRecord?.status === 'completed'
                      ? 'Recalibrate gesture'
                      : 'Start calibration'}
                  </span>
                </button>
              ) : null}

              <button
                type="button"
                onClick={handleSkipGesture}
                className="cal-btn"
              >
                <SkipForward size={15} aria-hidden="true" />
                <span>Skip gesture</span>
              </button>

              {currentGestureRecord && (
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

        <ol className="cal-steps-list" aria-label="Head calibration steps">
          {Array.from({ length: TOTAL_STEPS }, (_, index) => {
            const label =
              index === 0
                ? 'Neutral position'
                : GESTURE_CALIBRATION_SPECS[index - 1].label;
            const status = getStepStatus(index);
            const canClick = index === 0 || Boolean(session.neutral);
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
