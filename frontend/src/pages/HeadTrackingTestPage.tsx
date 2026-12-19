import { useEffect, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import { ArrowLeft, Camera, Crosshair, RotateCcw, Square } from 'lucide-react';
import { DEFAULT_GESTURE_CONFIG } from '../inputs/head/HeadMovementDetector';
import { HeadTracker } from '../inputs/head/HeadTracker';
import type {
  ConfirmedHeadGesture,
  GestureRecognitionConfig,
  HeadTrackingFrame,
} from '../inputs/head/HeadTypes';
import './HeadTrackingTestPage.css';

interface GestureHistoryEntry extends ConfirmedHeadGesture {
  id: number;
  wallTime: string;
}

const INITIAL_FRAME: HeadTrackingFrame = {
  faceDetected: false,
  rawAngles: { yaw: 0, pitch: 0, roll: 0 },
  relativeAngles: { yaw: 0, pitch: 0, roll: 0 },
  smoothedAngles: { yaw: 0, pitch: 0, roll: 0 },
  movement: 'Neutral',
  gestureState: 'Waiting for neutral',
  holdProgress: 0,
  cooldownRemainingMs: 0,
  readyForNextGesture: false,
  confirmedGesture: null,
  landmarks: null,
  timestampMs: 0,
};

export default function HeadTrackingTestPage() {
  const videoRef = useRef<HTMLVideoElement>(null);
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const trackerRef = useRef<HeadTracker | null>(null);

  const [isTracking, setIsTracking] = useState(false);
  const [isLoading, setIsLoading] = useState(false);
  const [showLandmarks, setShowLandmarks] = useState(true);
  const [neutralCaptured, setNeutralCaptured] = useState(false);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [frame, setFrame] = useState<HeadTrackingFrame>(INITIAL_FRAME);
  const [config, setConfig] = useState<GestureRecognitionConfig>(
    DEFAULT_GESTURE_CONFIG
  );
  const [history, setHistory] = useState<GestureHistoryEntry[]>([]);
  const [totalConfirmed, setTotalConfirmed] = useState(0);
  const nextHistoryId = useRef(1);

  useEffect(() => {
    const tracker = new HeadTracker();
    trackerRef.current = tracker;
    return () => {
      tracker.dispose();
      trackerRef.current = null;
    };
  }, []);

  // Draw optional facial landmark overlay
  useEffect(() => {
    const canvas = canvasRef.current;
    const video = videoRef.current;
    if (!canvas || !video) return;

    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    const width = video.videoWidth || 640;
    const height = video.videoHeight || 480;
    if (canvas.width !== width || canvas.height !== height) {
      canvas.width = width;
      canvas.height = height;
    }

    ctx.clearRect(0, 0, width, height);

    if (!showLandmarks || !frame.faceDetected || !frame.landmarks) {
      return;
    }

    ctx.fillStyle = 'rgba(122, 28, 56, 0.78)';
    for (let i = 0; i < frame.landmarks.length; i += 3) {
      const pt = frame.landmarks[i];
      ctx.beginPath();
      ctx.arc(pt.x * width, pt.y * height, 1.8, 0, Math.PI * 2);
      ctx.fill();
    }
  }, [frame, showLandmarks]);

  const handleStart = async () => {
    if (!videoRef.current || !trackerRef.current || isTracking || isLoading) {
      return;
    }

    setErrorMessage(null);
    setIsLoading(true);

    await trackerRef.current.start(
      videoRef.current,
      (nextFrame) => {
        setIsLoading(false);
        setIsTracking(true);
        setFrame(nextFrame);
        if (nextFrame.confirmedGesture) {
          const entry: GestureHistoryEntry = {
            ...nextFrame.confirmedGesture,
            id: nextHistoryId.current++,
            wallTime: new Date().toLocaleTimeString(),
          };
          setTotalConfirmed((c) => c + 1);
          setHistory((prev) => [entry, ...prev].slice(0, 12));
        }
      },
      (err) => {
        setIsLoading(false);
        setIsTracking(false);
        setErrorMessage(err);
      }
    );
  };

  const handleStop = () => {
    trackerRef.current?.stop();
    setIsTracking(false);
    setIsLoading(false);
    setFrame(INITIAL_FRAME);
  };

  const handleCaptureNeutral = () => {
    if (trackerRef.current?.captureNeutral()) {
      setNeutralCaptured(true);
    }
  };

  const handleResetNeutral = () => {
    trackerRef.current?.resetNeutral();
    setNeutralCaptured(false);
  };

  const handleConfigChange = (
    key: keyof GestureRecognitionConfig,
    value: number
  ) => {
    setConfig((prev) => {
      const next = { ...prev, [key]: value };
      trackerRef.current?.updateConfig({ [key]: value });
      return next;
    });
  };

  return (
    <div className="head-test-page">
      <div className="head-test__container">
        <header className="head-test__header">
          <div>
            <h1 className="head-test__title">Head Tracking Test</h1>
            <p className="head-test__subtitle">
              Phase 1 development preview using MediaPipe Face Landmarker.
            </p>
          </div>
          <Link to="/dashboard" className="head-test__back">
            <ArrowLeft size={15} aria-hidden="true" />
            <span>Back to dashboard</span>
          </Link>
        </header>

        {errorMessage && (
          <p className="head-test__error" role="alert">
            {errorMessage}
          </p>
        )}

        <div className="head-test__grid">
          <section className="head-test__card" aria-label="Webcam preview">
            <div className="head-test__video-wrap">
              <video
                ref={videoRef}
                className="head-test__video"
                playsInline
                muted
              />
              <canvas ref={canvasRef} className="head-test__canvas" />
              {!isTracking && !isLoading && (
                <p className="head-test__placeholder">
                  Click &ldquo;Start Tracking&rdquo; to enable your camera and
                  preview head pose estimation.
                </p>
              )}
              {isLoading && (
                <p className="head-test__placeholder">
                  Starting camera and loading MediaPipe Face Landmarker...
                </p>
              )}
            </div>

            <div className="head-test__controls">
              <button
                type="button"
                onClick={handleStart}
                disabled={isTracking || isLoading}
                className="head-test__btn head-test__btn--primary"
              >
                <Camera size={15} aria-hidden="true" />
                <span>{isLoading ? 'Starting...' : 'Start Tracking'}</span>
              </button>

              <button
                type="button"
                onClick={handleStop}
                disabled={!isTracking && !isLoading}
                className="head-test__btn"
              >
                <Square size={14} aria-hidden="true" />
                <span>Stop Tracking</span>
              </button>

              <label className="head-test__toggle">
                <input
                  type="checkbox"
                  checked={showLandmarks}
                  onChange={(e) => setShowLandmarks(e.target.checked)}
                />
                <span>Landmark overlay</span>
              </label>
            </div>
          </section>

          <section className="head-test__card" aria-label="Pose metrics">
            <div className="head-test__status-row">
              <span
                className={`head-test__badge ${
                  isTracking ? 'head-test__badge--ok' : ''
                }`}
              >
                Camera &amp; Model:{' '}
                {isLoading ? 'Loading' : isTracking ? 'Active' : 'Idle'}
              </span>
              <span
                className={`head-test__badge ${
                  frame.faceDetected
                    ? 'head-test__badge--ok'
                    : isTracking
                    ? 'head-test__badge--warn'
                    : ''
                }`}
              >
                {frame.faceDetected ? 'Face detected' : 'No face detected'}
              </span>
            </div>

            <div className="head-test__movement">
              <p className="head-test__movement-label">Detected Movement</p>
              <p className="head-test__movement-value">{frame.movement}</p>
            </div>

            <div className="head-test__angles-grid">
              <div className="head-test__angle-box">
                <p className="head-test__angle-name">Yaw</p>
                <p className="head-test__angle-val">
                  {frame.relativeAngles.yaw.toFixed(1)}°
                </p>
                <p className="head-test__angle-raw">
                  Raw: {frame.rawAngles.yaw.toFixed(1)}°
                </p>
              </div>
              <div className="head-test__angle-box">
                <p className="head-test__angle-name">Pitch</p>
                <p className="head-test__angle-val">
                  {frame.relativeAngles.pitch.toFixed(1)}°
                </p>
                <p className="head-test__angle-raw">
                  Raw: {frame.rawAngles.pitch.toFixed(1)}°
                </p>
              </div>
              <div className="head-test__angle-box">
                <p className="head-test__angle-name">Roll</p>
                <p className="head-test__angle-val">
                  {frame.relativeAngles.roll.toFixed(1)}°
                </p>
                <p className="head-test__angle-raw">
                  Raw: {frame.rawAngles.roll.toFixed(1)}°
                </p>
              </div>
            </div>

            <div className="head-test__controls">
              <button
                type="button"
                onClick={handleCaptureNeutral}
                disabled={!isTracking || !frame.faceDetected}
                className="head-test__btn head-test__btn--primary"
              >
                <Crosshair size={15} aria-hidden="true" />
                <span>
                  {neutralCaptured
                    ? 'Recapture Neutral'
                    : 'Capture Neutral Position'}
                </span>
              </button>

              <button
                type="button"
                onClick={handleResetNeutral}
                disabled={!neutralCaptured}
                className="head-test__btn"
              >
                <RotateCcw size={14} aria-hidden="true" />
                <span>Reset Neutral Position</span>
              </button>
            </div>
          </section>
        </div>

        <div className="head-test__grid">
          <section
            className="head-test__card"
            aria-label="Gesture recognition testing"
          >
            <h2 className="head-test__section-title">
              Intentional Gesture Recognition
            </h2>

            <div className="head-test__status-row">
              <span className="head-test__badge">
                State: {frame.gestureState}
              </span>
              <span
                className={`head-test__badge ${
                  frame.readyForNextGesture ? 'head-test__badge--ok' : ''
                }`}
              >
                {frame.readyForNextGesture
                  ? 'Ready for next gesture'
                  : 'Not ready'}
              </span>
              <span className="head-test__badge">
                Confirmed: {totalConfirmed}
              </span>
            </div>

            <div className="head-test__progress-wrap">
              <div className="head-test__progress-header">
                <span>Hold Progress</span>
                <span>{Math.round(frame.holdProgress * 100)}%</span>
              </div>
              <div className="head-test__progress-bar">
                <div
                  className="head-test__progress-fill"
                  style={{ width: `${Math.round(frame.holdProgress * 100)}%` }}
                />
              </div>
            </div>

            <div className="head-test__meta-row">
              <div>
                <span className="head-test__meta-label">Last Confirmed: </span>
                <strong>{history[0]?.movement ?? 'None'}</strong>
              </div>
              <div>
                <span className="head-test__meta-label">Cooldown: </span>
                <strong>
                  {frame.cooldownRemainingMs > 0
                    ? `${Math.ceil(frame.cooldownRemainingMs)} ms`
                    : 'Ready'}
                </strong>
              </div>
            </div>

            <div className="head-test__sliders">
              <label className="head-test__slider">
                <span>Yaw threshold: {config.yawThreshold}°</span>
                <input
                  type="range"
                  min={8}
                  max={30}
                  value={config.yawThreshold}
                  onChange={(e) =>
                    handleConfigChange('yawThreshold', Number(e.target.value))
                  }
                />
              </label>
              <label className="head-test__slider">
                <span>Pitch threshold: {config.pitchThreshold}°</span>
                <input
                  type="range"
                  min={6}
                  max={25}
                  value={config.pitchThreshold}
                  onChange={(e) =>
                    handleConfigChange('pitchThreshold', Number(e.target.value))
                  }
                />
              </label>
              <label className="head-test__slider">
                <span>Roll threshold: {config.rollThreshold}°</span>
                <input
                  type="range"
                  min={6}
                  max={25}
                  value={config.rollThreshold}
                  onChange={(e) =>
                    handleConfigChange('rollThreshold', Number(e.target.value))
                  }
                />
              </label>
              <label className="head-test__slider">
                <span>Neutral dead zone: {config.neutralDeadZone}°</span>
                <input
                  type="range"
                  min={2}
                  max={10}
                  value={config.neutralDeadZone}
                  onChange={(e) =>
                    handleConfigChange(
                      'neutralDeadZone',
                      Number(e.target.value)
                    )
                  }
                />
              </label>
              <label className="head-test__slider">
                <span>Hold duration: {config.holdDurationMs} ms</span>
                <input
                  type="range"
                  min={150}
                  max={800}
                  step={50}
                  value={config.holdDurationMs}
                  onChange={(e) =>
                    handleConfigChange('holdDurationMs', Number(e.target.value))
                  }
                />
              </label>
              <label className="head-test__slider">
                <span>Cooldown: {config.cooldownMs} ms</span>
                <input
                  type="range"
                  min={200}
                  max={1500}
                  step={100}
                  value={config.cooldownMs}
                  onChange={(e) =>
                    handleConfigChange('cooldownMs', Number(e.target.value))
                  }
                />
              </label>
            </div>
          </section>

          <section
            className="head-test__card"
            aria-label="Recent gesture event history"
          >
            <div className="head-test__history-header">
              <h2 className="head-test__section-title">
                Recent Gesture History
              </h2>
              <button
                type="button"
                onClick={() => setHistory([])}
                disabled={history.length === 0}
                className="head-test__btn"
              >
                Clear History
              </button>
            </div>

            {history.length === 0 ? (
              <p className="head-test__subtitle">
                Capture your neutral position and hold a head movement to
                confirm a gesture.
              </p>
            ) : (
              <ul className="head-test__history-list">
                {history.map((item) => (
                  <li key={item.id} className="head-test__history-item">
                    <div>
                      <strong>{item.movement}</strong>
                      <span className="head-test__history-action">
                        {item.intendedAction}
                      </span>
                    </div>
                    <span className="head-test__history-time">
                      {item.wallTime}
                    </span>
                  </li>
                ))}
              </ul>
            )}
          </section>
        </div>
      </div>
    </div>
  );
}
