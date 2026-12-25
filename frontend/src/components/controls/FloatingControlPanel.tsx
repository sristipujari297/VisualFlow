import { usePanelVoice } from '../../hooks/useOverlayVoice';
import { OverlayVoice } from './OverlayVoice';
import React, { useCallback, useEffect, useRef, useState } from 'react';
import {
  AlertCircle,
  Mic,
  Hand,
  Loader2,
  Pause,
  Play,
  RefreshCw,
  X,
} from 'lucide-react';
import { useHandTracking } from '../../hooks/useHandTracking';
import { HeadTracker } from '../../inputs/head/HeadTracker';
import type { RawHandLandmarkListener } from '../../inputs/hand/HandTracker';
import { HAND_LANDMARK_CONNECTIONS } from '../../inputs/hand/HandTypes';
import {
  isControllableWebpageTab,
  WebBrowserGestureController,
} from '../../modules/web/actions/WebActions';
import {
  ActiveTabInfo,
  closeFloatingWindow,
  executeBrowserCommand,
  getActiveTab,
  getExtensionControlState,
  type HeadCalibrationBridgePayload,
  isExtensionBridgeAvailable,
  requestHeadCalibration,
  requestWebsitePermission,
  scrollWebpage,
  setExtensionPauseState,
  syncExtensionControlState,
} from '../../services/extensionBridge';

export const FloatingControlPanel: React.FC = () => {
  const [liveControlEnabled, setLiveControlEnabled] = useState(true);
  const [manualPaused, setManualPaused] = useState(false);
  const [gesturePaused, setGesturePaused] = useState(false);
  const [isConnected, setIsConnected] = useState(false);
  const [activeTabInfo, setActiveTabInfo] = useState<ActiveTabInfo | null>(null);
  const [activeTabTitle, setActiveTabTitle] = useState('Detecting active tab…');
  const [currentGesture, setCurrentGesture] = useState('Waiting for hand');
  const [pointingProgress, setPointingProgress] = useState(0);
  const [lastAction, setLastAction] = useState('Ready');
  const [statusError, setStatusError] = useState<string | null>(null);
  const overlayMode = new URLSearchParams(window.location.search).get('overlay') === '1';
  const voice = usePanelVoice(overlayMode);
  const [cameraEnabled, setCameraEnabled] = useState(!overlayMode);
  const [overlayMinimized, setOverlayMinimized] = useState(false);

  const isPaused = manualPaused || gesturePaused;
  const pauseStateRef = useRef({ controlsEnabled: liveControlEnabled, isPaused, pauseEpoch: 0 });
  const localControlRevisionRef = useRef(0);

  const updateSharedControlState = useCallback((patch: {
    controlsEnabled?: boolean;
    isPaused?: boolean;
  }) => {
    const previous = pauseStateRef.current;
    const next = {
      controlsEnabled: patch.controlsEnabled ?? previous.controlsEnabled,
      isPaused: patch.isPaused ?? previous.isPaused,
      pauseEpoch: previous.pauseEpoch,
    };
    if (
      next.controlsEnabled === previous.controlsEnabled &&
      next.isPaused === previous.isPaused
    ) return;
    localControlRevisionRef.current += 1;
    pauseStateRef.current = next;
    setExtensionPauseState({
      controlsEnabled: next.controlsEnabled,
      isPaused: next.isPaused,
    });
    void syncExtensionControlState(patch).then((authoritative) => {
      if (authoritative.pauseEpoch < pauseStateRef.current.pauseEpoch) return;
      pauseStateRef.current = authoritative;
      setExtensionPauseState(authoritative);
      setLiveControlEnabled(authoritative.controlsEnabled);
      if (!authoritative.isPaused) {
        setGesturePaused(false);
      }
    }).catch(() => {});
  }, []);

  const [trackingMode, setTrackingMode] = useState<'hand' | 'head'>('hand');
  const trackingModeRef = useRef(trackingMode);
  trackingModeRef.current = trackingMode;

  const headTrackerRef = useRef<HeadTracker | null>(null);
  const [headFaceStatus, setHeadFaceStatus] = useState<
    'idle' | 'loading' | 'waiting' | 'detected' | 'error'
  >('idle');
  const [headFaceError, setHeadFaceError] = useState<string | null>(null);
  const [headAngles, setHeadAngles] = useState({ yaw: 0, pitch: 0, roll: 0 });
  const [headCalibStatus, setHeadCalibStatus] = useState<
    'idle' | 'loading' | 'loaded' | 'unavailable' | 'failed'
  >('idle');
  const [headCalib, setHeadCalib] = useState<HeadCalibrationBridgePayload | null>(
    null
  );
  const [headGestureState, setHeadGestureState] = useState<string>('Waiting for neutral');
  const [headHoldProgress, setHeadHoldProgress] = useState<number>(0);
  const [headCooldownMs, setHeadCooldownMs] = useState<number>(0);
  const [headLastRecognised, setHeadLastRecognised] = useState<string | null>(null);

  const gestureControllerRef = useRef<WebBrowserGestureController>(
    new WebBrowserGestureController()
  );
  const cursorContextRef = useRef({
    liveControlEnabled,
    isPaused,
    isConnected,
    targetTab: activeTabInfo,
  });

  const headControlContextRef = useRef({
    trackingMode,
    liveControlEnabled,
    isPaused: gesturePaused || pauseStateRef.current.isPaused,
    isConnected,
    targetTab: activeTabInfo,
    hasValidCalibration: headCalibStatus === 'loaded',
  });
  headControlContextRef.current = {
    trackingMode,
    liveControlEnabled,
    isPaused: gesturePaused || pauseStateRef.current.isPaused,
    isConnected,
    targetTab: activeTabInfo,
    hasValidCalibration: headCalibStatus === 'loaded',
  };

  const handleHeadConfirmedGesture = useCallback((movement: string) => {
    if (
      movement !== 'Look Up' &&
      movement !== 'Look Down' &&
      movement !== 'Tilt Left' &&
      movement !== 'Tilt Right'
    ) {
      return;
    }

    const {
      trackingMode: mode,
      liveControlEnabled: live,
      isPaused: paused,
      isConnected: connected,
      targetTab,
      hasValidCalibration,
    } = headControlContextRef.current;

    console.log('[HeadControl] Recognised gesture:', {
      movement,
      trackingMode: mode,
      liveControlEnabled: live,
      isPaused: paused,
      isConnected: connected,
      hasTargetTab: Boolean(targetTab?.tabId),
      hasValidCalibration,
    });

    if (mode !== 'head') {
      console.log('[HeadControl] Blocked: not in head mode');
      return;
    }

    if (!hasValidCalibration) {
      console.log('[HeadControl] Blocked: calibration not loaded');
      return;
    }

    if (!live || paused) {
      console.log('[HeadControl] Blocked: live control off or paused');
      setHeadLastRecognised(`${movement} — Live Control off`);
      return;
    }

    if (!connected || !targetTab?.tabId) {
      console.log('[HeadControl] Blocked: not connected or no target tab');
      setHeadLastRecognised(`${movement} — No target tab`);
      return;
    }

    if (movement === 'Look Up') {
      console.log('[HeadControl] Dispatching SCROLL_UP');
      scrollWebpage({ command: 'SCROLL_UP', amount: 360, smooth: true })
        .then((res) => {
          console.log('[HeadControl] SCROLL_UP result:', res);
          setHeadLastRecognised('Look Up → Scrolled Up');
        })
        .catch((err) => {
          console.error('[HeadControl] SCROLL_UP error:', err);
          setHeadLastRecognised('Look Up — Command failed');
        });
    } else if (movement === 'Look Down') {
      console.log('[HeadControl] Dispatching SCROLL_DOWN');
      scrollWebpage({ command: 'SCROLL_DOWN', amount: 360, smooth: true })
        .then((res) => {
          console.log('[HeadControl] SCROLL_DOWN result:', res);
          setHeadLastRecognised('Look Down → Scrolled Down');
        })
        .catch((err) => {
          console.error('[HeadControl] SCROLL_DOWN error:', err);
          setHeadLastRecognised('Look Down — Command failed');
        });
    } else if (movement === 'Tilt Left') {
      console.log('[HeadControl] Dispatching GO_BACK');
      executeBrowserCommand({ type: 'GO_BACK', tabId: targetTab.tabId })
        .then((res) => {
          console.log('[HeadControl] GO_BACK result:', res);
          setHeadLastRecognised('Tilt Left → Navigated Back');
        })
        .catch((err) => {
          console.error('[HeadControl] GO_BACK error:', err);
          setHeadLastRecognised('Tilt Left — Command failed');
        });
    } else if (movement === 'Tilt Right') {
      console.log('[HeadControl] Dispatching GO_FORWARD');
      executeBrowserCommand({ type: 'GO_FORWARD', tabId: targetTab.tabId })
        .then((res) => {
          console.log('[HeadControl] GO_FORWARD result:', res);
          setHeadLastRecognised('Tilt Right → Navigated Forward');
        })
        .catch((err) => {
          console.error('[HeadControl] GO_FORWARD error:', err);
          setHeadLastRecognised('Tilt Right — Command failed');
        });
    }
  }, []);
  cursorContextRef.current = {
    liveControlEnabled,
    isPaused:
      trackingMode === 'head' ||
      gesturePaused ||
      pauseStateRef.current.isPaused,
    isConnected,
    targetTab: activeTabInfo,
  };
  const handleRawLandmarks = useCallback<RawHandLandmarkListener>(
    (leftHand, rightHand) => {
      if (trackingModeRef.current === 'head') return;
      gestureControllerRef.current.updateCursorFromLandmarks(
        leftHand,
        rightHand,
        cursorContextRef.current
      );
    },
    []
  );
  gestureControllerRef.current.setRawLandmarkCursorMode(true);

  // Reuse existing MediaPipe dual-hand tracking hook directly inside this persistent window
  const tracking = useHandTracking(cameraEnabled, {
    enableLocalCursorClick: false,
    onLandmarks: handleRawLandmarks,
  });

  const canvasRef = useRef<HTMLCanvasElement>(null);
  const previewBoxRef = useRef<HTMLDivElement>(null);
  const overlayDragRef = useRef<{ x: number; y: number } | null>(null);

  useEffect(() => {
    if (trackingMode !== 'head') return;
    let cancelled = false;
    setHeadCalibStatus('loading');

    void requestHeadCalibration()
      .then((payload) => {
        if (cancelled) return;
        if (!payload) {
          setHeadCalibStatus('failed');
          setHeadCalib(null);
          return;
        }
        if (!payload.enabled || !payload.neutralAngles || !payload.config) {
          setHeadCalibStatus('unavailable');
          setHeadCalib(null);
          return;
        }
        setHeadCalib(payload);
        setHeadCalibStatus('loaded');
      })
      .catch(() => {
        if (cancelled) return;
        setHeadCalibStatus('failed');
        setHeadCalib(null);
      });

    return () => {
      cancelled = true;
    };
  }, [trackingMode]);

  useEffect(() => {
    return () => {
      headTrackerRef.current?.dispose();
      headTrackerRef.current = null;
    };
  }, []);

  useEffect(() => {
    if (!cameraEnabled || trackingMode !== 'head' || !tracking.isCameraOn) {
      headTrackerRef.current?.stop();
      setHeadFaceStatus('idle');
      setHeadFaceError(null);
      setHeadAngles({ yaw: 0, pitch: 0, roll: 0 });
      const canvas = canvasRef.current;
      if (canvas) {
        const ctx = canvas.getContext('2d');
        ctx?.clearRect(0, 0, canvas.width, canvas.height);
      }
      return;
    }

    const videoEl = tracking.videoRef.current;
    if (!videoEl) return;

    let cancelled = false;
    setHeadFaceStatus('loading');
    setHeadFaceError(null);

    if (!headTrackerRef.current) {
      headTrackerRef.current = new HeadTracker();
    }
    const tracker = headTrackerRef.current;

    if (headCalibStatus === 'loaded' && headCalib?.neutralAngles && headCalib?.config) {
      tracker.setNeutralAngles(headCalib.neutralAngles);
      tracker.updateConfig({
        ...headCalib.config,
        enabledGestures: {
          ...headCalib.config.enabledGestures,
          'Turn Left': false,
          'Turn Right': false,
        },
      });
    }

    void tracker.startOnExistingVideo(
      videoEl,
      (frame) => {
        if (cancelled || trackingModeRef.current !== 'head') {
          tracker.stop();
          return;
        }
        setHeadFaceStatus(frame.faceDetected ? 'detected' : 'waiting');
        setHeadAngles(
          frame.faceDetected
            ? frame.rawAngles
            : { yaw: 0, pitch: 0, roll: 0 }
        );
        setHeadGestureState(frame.gestureState);
        setHeadHoldProgress(frame.holdProgress);
        setHeadCooldownMs(frame.cooldownRemainingMs);
        if (frame.confirmedGesture) {
          handleHeadConfirmedGesture(frame.confirmedGesture.movement);
        }

        const canvas = canvasRef.current;
        if (canvas) {
          const w = videoEl.videoWidth || 320;
          const h = videoEl.videoHeight || 240;
          if (canvas.width !== w || canvas.height !== h) {
            canvas.width = w;
            canvas.height = h;
          }
          const ctx = canvas.getContext('2d');
          if (ctx) {
            ctx.clearRect(0, 0, w, h);
            if (frame.faceDetected && frame.landmarks) {
              ctx.fillStyle = 'rgba(122, 28, 56, 0.85)';
              for (let i = 0; i < frame.landmarks.length; i += 4) {
                const pt = frame.landmarks[i];
                ctx.beginPath();
                ctx.arc((1 - pt.x) * w, pt.y * h, 1.6, 0, Math.PI * 2);
                ctx.fill();
              }
            }
          }
        }
      },
      (err) => {
        if (cancelled) return;
        setHeadFaceStatus('error');
        setHeadFaceError(err);
      }
    );

    return () => {
      cancelled = true;
      tracker.stop();
    };
  }, [
    cameraEnabled,
    trackingMode,
    tracking.isCameraOn,
    tracking.videoRef,
    headCalibStatus,
    headCalib,
  ]);

  useEffect(() => {
    if (!overlayMode) return;
    const receiveHostState = (event: MessageEvent) => {
      if (event.source !== window.parent || event.data?.source !== 'VISUALFLOW_HOST') return;
      if (event.data.type === 'MINIMIZED') setOverlayMinimized(Boolean(event.data.minimized));
    };
    window.addEventListener('message', receiveHostState);
    return () => window.removeEventListener('message', receiveHostState);
  }, [overlayMode]);

  const refreshActiveTab = useCallback(async () => {
    if (!isExtensionBridgeAvailable()) {
      setIsConnected(false);
      setActiveTabInfo(null);
      setActiveTabTitle('Extension not connected');
      return;
    }

    try {
      const tab = await getActiveTab();
      setIsConnected(true);
      setActiveTabInfo(tab);
      setActiveTabTitle(tab.title || tab.url || 'Untitled tab');
      setStatusError(null);
    } catch {
      setIsConnected(false);
      setActiveTabInfo(null);
      setActiveTabTitle('No target tab');
    }
  }, []);

  useEffect(() => {
    if (trackingMode !== 'head') return;
    let cancelled = false;
    setHeadCalibStatus('loading');

    void requestHeadCalibration()
      .then((payload) => {
        if (cancelled) return;
        if (!payload) {
          setHeadCalibStatus('failed');
          setHeadCalib(null);
          return;
        }
        if (!payload.enabled || !payload.neutralAngles || !payload.config) {
          setHeadCalibStatus('unavailable');
          setHeadCalib(null);
          return;
        }
        setHeadCalib(payload);
        setHeadCalibStatus('loaded');
      })
      .catch(() => {
        if (cancelled) return;
        setHeadCalibStatus('failed');
        setHeadCalib(null);
      });

    return () => {
      cancelled = true;
    };
  }, [trackingMode]);

  useEffect(() => {
    return () => {
      headTrackerRef.current?.dispose();
      headTrackerRef.current = null;
    };
  }, []);

  useEffect(() => {
    if (!cameraEnabled || trackingMode !== 'head' || !tracking.isCameraOn) {
      headTrackerRef.current?.stop();
      setHeadFaceStatus('idle');
      setHeadFaceError(null);
      setHeadAngles({ yaw: 0, pitch: 0, roll: 0 });
      const canvas = canvasRef.current;
      if (canvas) {
        const ctx = canvas.getContext('2d');
        ctx?.clearRect(0, 0, canvas.width, canvas.height);
      }
      return;
    }

    const videoEl = tracking.videoRef.current;
    if (!videoEl) return;

    let cancelled = false;
    setHeadFaceStatus('loading');
    setHeadFaceError(null);

    if (!headTrackerRef.current) {
      headTrackerRef.current = new HeadTracker();
    }
    const tracker = headTrackerRef.current;

    if (headCalibStatus === 'loaded' && headCalib?.neutralAngles && headCalib?.config) {
      tracker.setNeutralAngles(headCalib.neutralAngles);
      tracker.updateConfig({
        ...headCalib.config,
        enabledGestures: {
          ...headCalib.config.enabledGestures,
          'Turn Left': false,
          'Turn Right': false,
        },
      });
    }

    void tracker.startOnExistingVideo(
      videoEl,
      (frame) => {
        if (cancelled || trackingModeRef.current !== 'head') {
          tracker.stop();
          return;
        }
        setHeadFaceStatus(frame.faceDetected ? 'detected' : 'waiting');
        setHeadAngles(
          frame.faceDetected
            ? frame.rawAngles
            : { yaw: 0, pitch: 0, roll: 0 }
        );
        setHeadGestureState(frame.gestureState);
        setHeadHoldProgress(frame.holdProgress);
        setHeadCooldownMs(frame.cooldownRemainingMs);
        if (frame.confirmedGesture) {
          handleHeadConfirmedGesture(frame.confirmedGesture.movement);
        }

        const canvas = canvasRef.current;
        if (canvas) {
          const w = videoEl.videoWidth || 320;
          const h = videoEl.videoHeight || 240;
          if (canvas.width !== w || canvas.height !== h) {
            canvas.width = w;
            canvas.height = h;
          }
          const ctx = canvas.getContext('2d');
          if (ctx) {
            ctx.clearRect(0, 0, w, h);
            if (frame.faceDetected && frame.landmarks) {
              ctx.fillStyle = 'rgba(122, 28, 56, 0.85)';
              for (let i = 0; i < frame.landmarks.length; i += 4) {
                const pt = frame.landmarks[i];
                ctx.beginPath();
                ctx.arc((1 - pt.x) * w, pt.y * h, 1.6, 0, Math.PI * 2);
                ctx.fill();
              }
            }
          }
        }
      },
      (err) => {
        if (cancelled) return;
        setHeadFaceStatus('error');
        setHeadFaceError(err);
      }
    );

    return () => {
      cancelled = true;
      tracker.stop();
    };
  }, [
    cameraEnabled,
    trackingMode,
    tracking.isCameraOn,
    tracking.videoRef,
    headCalibStatus,
    headCalib,
  ]);

  useEffect(() => {
    document.title = 'VisualFlow Floating Control';
    void refreshActiveTab();

    const refreshControls = () => {
      if (!isExtensionBridgeAvailable()) return;
      const controlRevision = localControlRevisionRef.current;
      void getExtensionControlState()
        .then((extState) => {
          if (controlRevision !== localControlRevisionRef.current) return;
          setCameraEnabled(extState.inputs?.handTracking !== false);
          setLiveControlEnabled(extState.controlsEnabled);
          setManualPaused(extState.isPaused);
          if (extState.pauseEpoch >= pauseStateRef.current.pauseEpoch) {
            pauseStateRef.current = extState;
            setExtensionPauseState(extState);
          }
        })
        .catch(() => {});
    }

    refreshControls();
    const observer = new MutationObserver(() => {
      if (isExtensionBridgeAvailable()) {
        refreshControls();
        void refreshActiveTab();
      }
    });
    observer.observe(document.documentElement, {
      attributes: true,
      attributeFilter: [
        'data-visualflow-extension',
        'data-visualflow-runtime-id',
      ],
    });

    const handleActiveTabChange = (event: Event) => {
      const customEvent = event as CustomEvent<ActiveTabInfo>;
      if (customEvent.detail) {
        setIsConnected(true);
        setActiveTabInfo(customEvent.detail);
        setActiveTabTitle(
          customEvent.detail.title || customEvent.detail.url || 'Untitled tab'
        );
      }
    };

    const handleExtensionState = (event: Event) => {
      const customEvent = event as CustomEvent<{
        inputs?: { handTracking?: boolean };
        controlsEnabled: boolean;
        isPaused: boolean;
        pauseEpoch: number;
      }>;
      if (customEvent.detail) {
        if (customEvent.detail.inputs) setCameraEnabled(customEvent.detail.inputs.handTracking !== false);
        setLiveControlEnabled(customEvent.detail.controlsEnabled);
        const previousPauseState = pauseStateRef.current;
        const epochAdvanced = customEvent.detail.pauseEpoch > previousPauseState.pauseEpoch;
        const pauseChanged = customEvent.detail.isPaused !== previousPauseState.isPaused;
        const stateChanged = pauseChanged ||
          customEvent.detail.controlsEnabled !== previousPauseState.controlsEnabled;
        if (
          customEvent.detail.pauseEpoch >= previousPauseState.pauseEpoch &&
          (epochAdvanced || stateChanged)
        ) {
          pauseStateRef.current = customEvent.detail;
          setExtensionPauseState(customEvent.detail);
          if (pauseChanged || epochAdvanced) {
            setManualPaused(customEvent.detail.isPaused);
          }
          if (!customEvent.detail.isPaused) {
            setGesturePaused(false);
          }
        }
      }
    };

    const handleBeforeUnload = () => {
      gestureControllerRef.current.reset();
    };

    window.addEventListener('visualflow:active-tab-changed', handleActiveTabChange);
    window.addEventListener('visualflow:extension-state', handleExtensionState);
    window.addEventListener('beforeunload', handleBeforeUnload);

    return () => {
      observer.disconnect();
      window.removeEventListener(
        'visualflow:active-tab-changed',
        handleActiveTabChange
      );
      window.removeEventListener('visualflow:extension-state', handleExtensionState);
      window.removeEventListener('beforeunload', handleBeforeUnload);
      gestureControllerRef.current.reset();
    };
  }, [refreshActiveTab]);

  // Draw compact 21-landmark skeleton over the mini camera feed
  useEffect(() => {
    if (trackingMode !== 'head') return;
    let cancelled = false;
    setHeadCalibStatus('loading');

    void requestHeadCalibration()
      .then((payload) => {
        if (cancelled) return;
        if (!payload) {
          setHeadCalibStatus('failed');
          setHeadCalib(null);
          return;
        }
        if (!payload.enabled || !payload.neutralAngles || !payload.config) {
          setHeadCalibStatus('unavailable');
          setHeadCalib(null);
          return;
        }
        setHeadCalib(payload);
        setHeadCalibStatus('loaded');
      })
      .catch(() => {
        if (cancelled) return;
        setHeadCalibStatus('failed');
        setHeadCalib(null);
      });

    return () => {
      cancelled = true;
    };
  }, [trackingMode]);

  useEffect(() => {
    return () => {
      headTrackerRef.current?.dispose();
      headTrackerRef.current = null;
    };
  }, []);

  useEffect(() => {
    if (!cameraEnabled || trackingMode !== 'head' || !tracking.isCameraOn) {
      headTrackerRef.current?.stop();
      setHeadFaceStatus('idle');
      setHeadFaceError(null);
      setHeadAngles({ yaw: 0, pitch: 0, roll: 0 });
      const canvas = canvasRef.current;
      if (canvas) {
        const ctx = canvas.getContext('2d');
        ctx?.clearRect(0, 0, canvas.width, canvas.height);
      }
      return;
    }

    const videoEl = tracking.videoRef.current;
    if (!videoEl) return;

    let cancelled = false;
    setHeadFaceStatus('loading');
    setHeadFaceError(null);

    if (!headTrackerRef.current) {
      headTrackerRef.current = new HeadTracker();
    }
    const tracker = headTrackerRef.current;

    if (headCalibStatus === 'loaded' && headCalib?.neutralAngles && headCalib?.config) {
      tracker.setNeutralAngles(headCalib.neutralAngles);
      tracker.updateConfig({
        ...headCalib.config,
        enabledGestures: {
          ...headCalib.config.enabledGestures,
          'Turn Left': false,
          'Turn Right': false,
        },
      });
    }

    void tracker.startOnExistingVideo(
      videoEl,
      (frame) => {
        if (cancelled || trackingModeRef.current !== 'head') {
          tracker.stop();
          return;
        }
        setHeadFaceStatus(frame.faceDetected ? 'detected' : 'waiting');
        setHeadAngles(
          frame.faceDetected
            ? frame.rawAngles
            : { yaw: 0, pitch: 0, roll: 0 }
        );
        setHeadGestureState(frame.gestureState);
        setHeadHoldProgress(frame.holdProgress);
        setHeadCooldownMs(frame.cooldownRemainingMs);
        if (frame.confirmedGesture) {
          handleHeadConfirmedGesture(frame.confirmedGesture.movement);
        }

        const canvas = canvasRef.current;
        if (canvas) {
          const w = videoEl.videoWidth || 320;
          const h = videoEl.videoHeight || 240;
          if (canvas.width !== w || canvas.height !== h) {
            canvas.width = w;
            canvas.height = h;
          }
          const ctx = canvas.getContext('2d');
          if (ctx) {
            ctx.clearRect(0, 0, w, h);
            if (frame.faceDetected && frame.landmarks) {
              ctx.fillStyle = 'rgba(122, 28, 56, 0.85)';
              for (let i = 0; i < frame.landmarks.length; i += 4) {
                const pt = frame.landmarks[i];
                ctx.beginPath();
                ctx.arc((1 - pt.x) * w, pt.y * h, 1.6, 0, Math.PI * 2);
                ctx.fill();
              }
            }
          }
        }
      },
      (err) => {
        if (cancelled) return;
        setHeadFaceStatus('error');
        setHeadFaceError(err);
      }
    );

    return () => {
      cancelled = true;
      tracker.stop();
    };
  }, [
    cameraEnabled,
    trackingMode,
    tracking.isCameraOn,
    tracking.videoRef,
    headCalibStatus,
    headCalib,
  ]);

  useEffect(() => {
    const canvas = canvasRef.current;
    const container = previewBoxRef.current;
    const video = tracking.videoRef.current;

    if (!canvas || !container) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    const dpr = window.devicePixelRatio || 1;
    const cw = container.clientWidth;
    const ch = container.clientHeight;

    if (
      cw > 0 &&
      ch > 0 &&
      (canvas.width !== Math.round(cw * dpr) ||
        canvas.height !== Math.round(ch * dpr))
    ) {
      canvas.width = Math.round(cw * dpr);
      canvas.height = Math.round(ch * dpr);
    }

    ctx.save();
    ctx.scale(dpr, dpr);
    ctx.clearRect(0, 0, cw, ch);

    if (
      !tracking.isCameraOn ||
      !video ||
      tracking.hands.length === 0 ||
      cw === 0 ||
      ch === 0
    ) {
      ctx.restore();
      return;
    }

    const vw = video.videoWidth || cw;
    const vh = video.videoHeight || ch;
    const scale = Math.max(cw / vw, ch / vh);
    const renderedW = vw * scale;
    const renderedH = vh * scale;
    const offsetX = (renderedW - cw) / 2;
    const offsetY = (renderedH - ch) / 2;

    const project = (nx: number, ny: number) => ({
      x: (1 - nx) * renderedW - offsetX,
      y: ny * renderedH - offsetY,
    });

    for (const hand of tracking.hands) {
      const pts = hand.landmarks;
      if (pts.length === 0) continue;

      const isLeft = hand.handedness === 'Left';
      const accent = isLeft ? '#C026D3' : '#FF4D9E';

      ctx.strokeStyle = 'rgba(255, 247, 251, 0.9)';
      ctx.lineWidth = 1.5;
      for (const [a, b] of HAND_LANDMARK_CONNECTIONS) {
        if (!pts[a] || !pts[b]) continue;
        const p1 = project(pts[a].x, pts[a].y);
        const p2 = project(pts[b].x, pts[b].y);
        ctx.beginPath();
        ctx.moveTo(p1.x, p1.y);
        ctx.lineTo(p2.x, p2.y);
        ctx.stroke();
      }

      for (const lm of pts) {
        const p = project(lm.x, lm.y);
        ctx.beginPath();
        ctx.arc(p.x, p.y, 2.3, 0, Math.PI * 2);
        ctx.fillStyle = '#FFD4E8';
        ctx.strokeStyle = accent;
        ctx.lineWidth = 0.9;
        ctx.fill();
        ctx.stroke();
      }
    }

    ctx.restore();
  }, [tracking.hands, tracking.isCameraOn, tracking.videoRef]);

  // Connect live MediaPipe frames to the existing WebBrowserGestureController + extensionBridge
  useEffect(() => {
    if (trackingMode !== 'head') return;
    let cancelled = false;
    setHeadCalibStatus('loading');

    void requestHeadCalibration()
      .then((payload) => {
        if (cancelled) return;
        if (!payload) {
          setHeadCalibStatus('failed');
          setHeadCalib(null);
          return;
        }
        if (!payload.enabled || !payload.neutralAngles || !payload.config) {
          setHeadCalibStatus('unavailable');
          setHeadCalib(null);
          return;
        }
        setHeadCalib(payload);
        setHeadCalibStatus('loaded');
      })
      .catch(() => {
        if (cancelled) return;
        setHeadCalibStatus('failed');
        setHeadCalib(null);
      });

    return () => {
      cancelled = true;
    };
  }, [trackingMode]);

  useEffect(() => {
    return () => {
      headTrackerRef.current?.dispose();
      headTrackerRef.current = null;
    };
  }, []);

  useEffect(() => {
    if (!cameraEnabled || trackingMode !== 'head' || !tracking.isCameraOn) {
      headTrackerRef.current?.stop();
      setHeadFaceStatus('idle');
      setHeadFaceError(null);
      setHeadAngles({ yaw: 0, pitch: 0, roll: 0 });
      const canvas = canvasRef.current;
      if (canvas) {
        const ctx = canvas.getContext('2d');
        ctx?.clearRect(0, 0, canvas.width, canvas.height);
      }
      return;
    }

    const videoEl = tracking.videoRef.current;
    if (!videoEl) return;

    let cancelled = false;
    setHeadFaceStatus('loading');
    setHeadFaceError(null);

    if (!headTrackerRef.current) {
      headTrackerRef.current = new HeadTracker();
    }
    const tracker = headTrackerRef.current;

    if (headCalibStatus === 'loaded' && headCalib?.neutralAngles && headCalib?.config) {
      tracker.setNeutralAngles(headCalib.neutralAngles);
      tracker.updateConfig({
        ...headCalib.config,
        enabledGestures: {
          ...headCalib.config.enabledGestures,
          'Turn Left': false,
          'Turn Right': false,
        },
      });
    }

    void tracker.startOnExistingVideo(
      videoEl,
      (frame) => {
        if (cancelled || trackingModeRef.current !== 'head') {
          tracker.stop();
          return;
        }
        setHeadFaceStatus(frame.faceDetected ? 'detected' : 'waiting');
        setHeadAngles(
          frame.faceDetected
            ? frame.rawAngles
            : { yaw: 0, pitch: 0, roll: 0 }
        );
        setHeadGestureState(frame.gestureState);
        setHeadHoldProgress(frame.holdProgress);
        setHeadCooldownMs(frame.cooldownRemainingMs);
        if (frame.confirmedGesture) {
          handleHeadConfirmedGesture(frame.confirmedGesture.movement);
        }

        const canvas = canvasRef.current;
        if (canvas) {
          const w = videoEl.videoWidth || 320;
          const h = videoEl.videoHeight || 240;
          if (canvas.width !== w || canvas.height !== h) {
            canvas.width = w;
            canvas.height = h;
          }
          const ctx = canvas.getContext('2d');
          if (ctx) {
            ctx.clearRect(0, 0, w, h);
            if (frame.faceDetected && frame.landmarks) {
              ctx.fillStyle = 'rgba(122, 28, 56, 0.85)';
              for (let i = 0; i < frame.landmarks.length; i += 4) {
                const pt = frame.landmarks[i];
                ctx.beginPath();
                ctx.arc((1 - pt.x) * w, pt.y * h, 1.6, 0, Math.PI * 2);
                ctx.fill();
              }
            }
          }
        }
      },
      (err) => {
        if (cancelled) return;
        setHeadFaceStatus('error');
        setHeadFaceError(err);
      }
    );

    return () => {
      cancelled = true;
      tracker.stop();
    };
  }, [
    cameraEnabled,
    trackingMode,
    tracking.isCameraOn,
    tracking.videoRef,
    headCalibStatus,
    headCalib,
  ]);

  useEffect(() => {
    const controller = gestureControllerRef.current;

    const detected = controller.processFrame({
      leftHand: tracking.leftHand,
      rightHand: tracking.rightHand,
      liveControlEnabled,
      isPaused,
      isConnected,
      targetTab: activeTabInfo,
      callbacks: {
        onOpenPalmPauseChange: (holdingPalm) => {
          setGesturePaused(holdingPalm);
          // A held palm pauses gestures locally. Manual pause remains global.
          if (holdingPalm && liveControlEnabled) {
            setLastAction('Paused (Open Palm)');
          } else if (!holdingPalm && liveControlEnabled && !manualPaused) {
            setLastAction('Resumed');
          }
        },
        onActionExecuted: (summary) => {
          setLastAction(summary);
          setStatusError(null);
        },
        onActionError: (summary, errorMessage) => {
          setLastAction(summary);
          setStatusError(errorMessage);
        },
        onPointingProgress: (pct) => {
          setPointingProgress(pct);
        },
      },
    });

    if (!tracking.handDetected) {
      setCurrentGesture('Waiting for hand');
    } else if (detected) {
      if (detected.id === 'pointing' && pointingProgress > 0 && pointingProgress < 100) {
        setCurrentGesture(`Pointing (${pointingProgress}%)`);
      } else {
        setCurrentGesture(detected.name);
      }
    } else {
      setCurrentGesture('Hand detected');
    }
  }, [
    tracking.leftHand,
    tracking.rightHand,
    tracking.handDetected,
    liveControlEnabled,
    isPaused,
    manualPaused,
    isConnected,
    activeTabInfo,
    pointingProgress,
  ]);

  const handleToggleLiveControl = () => {
    const currentlyActive = liveControlEnabled && !isPaused;
    const next = !currentlyActive;

    setLiveControlEnabled(next);
    updateSharedControlState({
      controlsEnabled: next,
      ...(next ? { isPaused: false } : {}),
    });
    if (next) {
      setManualPaused(false);
      setGesturePaused(false);
      void refreshActiveTab();
    } else {
      gestureControllerRef.current.reset();
    }

    setLastAction(next ? 'Live Control On' : 'Live Control Off');
  };

  const handleTogglePause = () => {
    const nextPaused = !isPaused;
    setManualPaused(nextPaused);
    if (!nextPaused) {
      setGesturePaused(false);
    } else {
      gestureControllerRef.current.reset();
    }
    updateSharedControlState({ isPaused: nextPaused });

    setLastAction(nextPaused ? 'Control Paused' : 'Control Resumed');
  };

  const handleCloseWindow = () => {
    gestureControllerRef.current.reset();
    if (overlayMode) {
      if (voice.state.enabled) voice.request('stop');
      window.parent.postMessage({
        source: 'VISUALFLOW_FLOATING_PANEL',
        type: 'CLOSE',
      }, '*');
      return;
    }

    if (isExtensionBridgeAvailable()) {
      void closeFloatingWindow().finally(() => {
        window.close();
      });
    } else {
      window.close();
    }
  };

  const handleGrantPermission = async () => {
    try {
      await requestWebsitePermission();
      setStatusError(null);
      await refreshActiveTab();
    } catch (err) {
      setStatusError(
        err instanceof Error
          ? err.message
          : 'Enable Website Access in the VisualFlow extension popup.'
      );
    }
  };

  const missingPermission =
    isConnected && activeTabInfo?.hasWebsitePermission === false;
  const targetControllable = isControllableWebpageTab(activeTabInfo);

  if (overlayMode) {
    const startOverlayDrag = (event: React.PointerEvent<HTMLElement>) => {
      if ((event.target as HTMLElement).closest('button')) return;
      overlayDragRef.current = { x: event.screenX, y: event.screenY };
      event.currentTarget.setPointerCapture(event.pointerId);
    };
    const moveOverlayDrag = (event: React.PointerEvent<HTMLElement>) => {
      const last = overlayDragRef.current;
      if (!last) return;
      window.parent.postMessage({
        source: 'VISUALFLOW_FLOATING_PANEL',
        type: 'DRAG',
        dx: event.screenX - last.x,
        dy: event.screenY - last.y,
      }, '*');
      overlayDragRef.current = { x: event.screenX, y: event.screenY };
    };
    const endOverlayDrag = () => { overlayDragRef.current = null; };
    const toggleMinimized = () => window.parent.postMessage({
      source: 'VISUALFLOW_FLOATING_PANEL', type: 'MINIMIZE',
    }, '*');

    return (
      <div className="w-full max-h-screen overflow-y-auto overflow-x-hidden rounded-[14px] border border-white/90 bg-gradient-to-b from-[#FAF0F4] via-[#F5EFF7] to-[#EFEAF5] p-2 font-sans text-ink shadow-2xl">
        <header
          onPointerDown={startOverlayDrag}
          onPointerMove={moveOverlayDrag}
          onPointerUp={endOverlayDrag}
          onPointerCancel={endOverlayDrag}
          className="sticky top-0 z-30 mb-1.5 flex h-7 touch-none items-center justify-between rounded-lg bg-white/90 px-2.5"
          title="Drag to reposition"
        >
          <span className="font-serif text-[13px] font-semibold">Visual<span className="italic text-burgundy">Flow</span></span>
          <div className="flex items-center gap-1">
            {voice.state.enabled && <Mic size={14} aria-label={voice.state.status}
              className={voice.state.status === 'Listening' ? 'text-burgundy motion-safe:animate-pulse' : 'text-muted'} />}
            <span className="rounded-full bg-white px-2 py-0.5 text-[10px] text-muted">
              {!tracking.isCameraOn
                ? 'Camera off'
                : trackingMode === 'head'
                ? headFaceStatus === 'detected'
                  ? 'Face detected'
                  : 'No face'
                : tracking.handCount
                ? `${tracking.handCount} hand${tracking.handCount > 1 ? 's' : ''}`
                : 'Camera live'}
            </span>
            <button type="button" onClick={toggleMinimized} className="grid h-6 w-6 place-items-center rounded-md text-muted hover:bg-blush/60" aria-label={overlayMinimized ? 'Expand controller' : 'Minimize controller'}>
              {overlayMinimized ? '□' : '−'}
            </button>
            <button type="button" onClick={handleCloseWindow} className="grid h-6 w-6 place-items-center rounded-md text-muted hover:bg-blush/60 hover:text-burgundy" aria-label="Close controller"><X className="h-3.5 w-3.5" /></button>
          </div>
        </header>
        <div hidden={overlayMinimized}>
          <div ref={previewBoxRef} className="relative h-[142px] w-full overflow-hidden rounded-lg border border-line/70 bg-[#2B2629]">
            <video ref={tracking.videoRef} autoPlay playsInline muted aria-label="Live webcam preview" style={{ transform: 'scaleX(-1)' }} className="block h-full w-full object-cover" />
            <canvas ref={canvasRef} aria-hidden="true" className="pointer-events-none absolute inset-0 z-10 h-full w-full" />
            {!tracking.isCameraOn && <div className="absolute inset-0 z-20 flex flex-col items-center justify-center gap-1 bg-[#3A3237] px-3 text-center text-white">
              {!cameraEnabled ? 'Camera off' : tracking.cameraStatus === 'loading' ? <Loader2 className="h-5 w-5 animate-spin text-pink-400" /> : <><span className="text-[10px]">{tracking.cameraError ?? 'Camera permission required'}</span><button onClick={tracking.retryCamera} className="rounded-full bg-burgundy px-2 py-0.5 text-[10px]">Retry</button></>}
            </div>}
            <span className="absolute bottom-1.5 left-1.5 rounded-full bg-black/60 px-2 py-0.5 text-[10px] text-white">
              {trackingMode === 'head'
                ? headFaceStatus === 'loading'
                  ? 'Loading model...'
                  : headFaceStatus === 'detected'
                  ? 'Face detected'
                  : headFaceStatus === 'error'
                  ? 'Face error'
                  : 'Waiting for face'
                : currentGesture}
            </span>
          </div>
          {trackingMode === 'head' && (
            <div className="mt-1 space-y-0.5 rounded-lg bg-white/75 px-2 py-1 text-[10px] text-ink">
              <div className="text-center font-semibold">
                Raw: Y {headAngles.yaw.toFixed(0)}° | P{' '}
                {headAngles.pitch.toFixed(0)}° | R {headAngles.roll.toFixed(0)}°
              </div>
              {headCalibStatus === 'loaded' && headCalib?.neutralAngles && (
                <>
                  <div className="text-center font-semibold text-burgundy">
                    Rel: Y{' '}
                    {(headAngles.yaw - headCalib.neutralAngles.yaw).toFixed(0)}°
                    | P{' '}
                    {(headAngles.pitch - headCalib.neutralAngles.pitch).toFixed(
                      0
                    )}
                    ° | R{' '}
                    {(headAngles.roll - headCalib.neutralAngles.roll).toFixed(0)}
                    °
                  </div>
                  <div className="truncate text-center text-[9.5px] text-muted">
                    Neutral: Y {headCalib.neutralAngles.yaw.toFixed(0)}° P{' '}
                    {headCalib.neutralAngles.pitch.toFixed(0)}° R{' '}
                    {headCalib.neutralAngles.roll.toFixed(0)}° · Up{' '}
                    {headCalib.config?.perGestureThresholds?.lookUp?.toFixed(0) ??
                      '--'}
                    ° Dn{' '}
                    {headCalib.config?.perGestureThresholds?.lookDown?.toFixed(
                      0
                    ) ?? '--'}
                    ° TL{' '}
                    {headCalib.config?.perGestureThresholds?.tiltLeft?.toFixed(
                      0
                    ) ?? '--'}
                    ° TR{' '}
                    {headCalib.config?.perGestureThresholds?.tiltRight?.toFixed(
                      0
                    ) ?? '--'}
                    °
                  </div>
                </>
              )}
              <div className="text-center text-[9.5px] text-muted">
                Calibration:{' '}
                {headCalibStatus === 'loading'
                  ? 'Loading...'
                  : headCalibStatus === 'loaded'
                  ? 'Loaded'
                  : headCalibStatus === 'unavailable'
                  ? 'Unavailable'
                  : headCalibStatus === 'failed'
                  ? 'Connection failed'
                  : 'Idle'}
              </div>
              {headCalibStatus === 'loaded' && (
                <div className="mt-1 flex items-center justify-between gap-2 border-t border-black/10 pt-1 text-[9.5px]">
                  <span className="truncate font-medium text-burgundy">
                    {headCooldownMs > 0
                      ? `Cooldown (${Math.ceil(headCooldownMs)}ms)`
                      : headHoldProgress > 0
                      ? `Hold (${Math.round(headHoldProgress * 100)}%)`
                      : headGestureState}
                    {headLastRecognised ? ` · ${headLastRecognised}` : ''}
                  </span>
                  <button
                    type="button"
                    onClick={() => {
                      if (headTrackerRef.current?.captureNeutral()) {
                        setHeadLastRecognised('Neutral recentered');
                      }
                    }}
                    disabled={headFaceStatus !== 'detected'}
                    className="rounded bg-white px-1.5 py-0.5 text-[9.5px] font-semibold text-burgundy disabled:opacity-40"
                  >
                    Recenter
                  </button>
                </div>
              )}
            </div>
          )}
          <div className="mt-1.5 flex items-center justify-between gap-2 text-[10px]">
            <span className="max-w-[140px] truncate text-muted">{activeTabTitle}</span>
            <div className="flex items-center gap-1">
              <button
                type="button"
                onClick={() => setTrackingMode('hand')}
                className={`rounded px-1.5 py-0.5 text-[10px] font-semibold ${
                  trackingMode === 'hand'
                    ? 'bg-burgundy text-white'
                    : 'bg-white/70 text-ink'
                }`}
              >
                Hand
              </button>
              <button
                type="button"
                onClick={() => setTrackingMode('head')}
                className={`rounded px-1.5 py-0.5 text-[10px] font-semibold ${
                  trackingMode === 'head'
                    ? 'bg-burgundy text-white'
                    : 'bg-white/70 text-ink'
                }`}
              >
                Head
              </button>
            </div>
            <span className="max-w-[95px] truncate font-medium text-burgundy">
              {trackingMode === 'head'
                ? headFaceStatus === 'loading'
                  ? 'Loading model...'
                  : headFaceStatus === 'detected'
                  ? 'Face detected'
                  : headFaceStatus === 'waiting'
                  ? 'Waiting for face'
                  : headFaceStatus === 'error'
                  ? headFaceError || 'Face detection error'
                  : 'Head preview'
                : lastAction}
            </span>
          </div>
          <div className="mt-1.5 flex gap-1.5">
            <button type="button" className="rounded-lg bg-white px-2 text-[10px] font-semibold text-burgundy"
              onClick={() => {
                const handTracking = !cameraEnabled;
                setCameraEnabled(handTracking);
                void syncExtensionControlState({ inputs: { handTracking } }).catch(() => setLastAction('Camera setting local'));
              }}>{cameraEnabled ? 'Stop camera' : 'Start camera'}</button>
            <button onClick={handleToggleLiveControl} className={`flex-1 rounded-lg px-2 py-1 text-[10px] font-semibold text-white ${liveControlEnabled && !isPaused ? 'bg-[#7A1E3A]' : 'bg-[#817983]'}`}>{gesturePaused && !manualPaused && liveControlEnabled ? 'Gestures paused' : liveControlEnabled && !manualPaused ? 'Live On' : 'Live Off'}</button>
            <button onClick={handleTogglePause} aria-label={isPaused ? 'Resume controls' : 'Pause controls'} disabled={!liveControlEnabled} className="flex-1 rounded-lg bg-[#982949] px-2 py-1 text-[10px] font-semibold text-white disabled:opacity-50">{isPaused ? 'Resume' : 'Pause'}</button>
          </div>
          <OverlayVoice {...voice} />
        </div>
      </div>
    );
  }

  return (
    <div className="flex min-h-screen w-full select-none flex-col justify-between bg-gradient-to-b from-[#FAF0F4] via-[#F5EFF7] to-[#EFEAF5] p-3 text-ink">
      <div className="space-y-2.5">
        {/* Controller Title Bar */}
        <header
          className="flex items-center justify-between rounded-2xl border border-white/90 bg-card/95 px-3 py-2 shadow-tile"
          title="Resize the VisualFlow panel using Chrome's side panel divider"
        >
          <div className="flex items-center gap-2">
            <span className="font-serif text-[15.5px] font-semibold text-ink">
              Visual<span className="italic text-burgundy">Flow</span>
            </span>
          </div>

          <div className="flex items-center gap-2">
            <span
              className={`inline-flex items-center gap-1.5 rounded-full px-2.5 py-0.5 text-[11px] font-medium ${
                !isConnected
                  ? 'bg-[#FADDE5] text-burgundy'
                  : !liveControlEnabled || isPaused
                    ? 'bg-[#EFEBF4] text-muted'
                    : 'bg-[#DCEFE2] text-[#1F7A39]'
              }`}
            >
              <span
                className={`h-1.5 w-1.5 rounded-full ${
                  !isConnected
                    ? 'bg-rose'
                    : !liveControlEnabled || isPaused
                      ? 'bg-muted'
                      : 'bg-[#229A47]'
                }`}
              />
              {!isConnected
                ? 'Standby'
                : !liveControlEnabled
                  ? 'Off'
                  : isPaused
                    ? 'Paused'
                    : 'Active'}
            </span>

            <button
              type="button"
              onClick={handleCloseWindow}
              aria-label="Close floating control window"
              className="flex h-6 w-6 items-center justify-center rounded-lg text-muted transition hover:bg-blush/65 hover:text-burgundy"
            >
              <X className="h-3.5 w-3.5" strokeWidth={2.2} />
            </button>
          </div>
        </header>

        {/* Compact Camera Preview + Hand Landmark Overlay */}
        <div
          ref={previewBoxRef}
          className="relative h-[148px] w-full overflow-hidden rounded-2xl border border-line/70 bg-[#2B2629] shadow-tile"
        >
          <video
            ref={tracking.videoRef}
            autoPlay
            playsInline
            muted
            aria-label="Floating webcam preview"
            style={{ transform: 'scaleX(-1)' }}
            className="block h-full w-full object-cover"
          />
          <canvas
            ref={canvasRef}
            aria-hidden="true"
            className="pointer-events-none absolute inset-0 z-10 h-full w-full"
          />

          {!tracking.isCameraOn && (
            <div className="absolute inset-0 z-20 flex flex-col items-center justify-center gap-2 bg-[#3A3237] px-3 text-center text-white">
              {tracking.cameraStatus === 'loading' ? (
                <>
                  <Loader2 className="h-5 w-5 animate-spin text-[#F472B6]" />
                  <span className="text-[11.5px] text-white/90">
                    Starting camera…
                  </span>
                </>
              ) : (
                <>
                  <AlertCircle className="h-5 w-5 text-[#F9A8D4]" />
                  <span className="text-[11px] leading-snug text-white/90">
                    {tracking.cameraError ?? 'Camera permission required.'}
                  </span>
                  <button
                    type="button"
                    onClick={tracking.retryCamera}
                    className="inline-flex items-center gap-1 rounded-full bg-burgundy px-3 py-1 text-[11px] font-medium text-white"
                  >
                    <RefreshCw className="h-3 w-3" />
                    Retry
                  </button>
                </>
              )}
            </div>
          )}

          {/* Top-left hand detection indicator */}
          <div className="absolute left-2.5 top-2.5 z-30 inline-flex items-center gap-1.5 rounded-full bg-[#2E272B]/75 px-2.5 py-0.5 text-[11px] font-medium text-white backdrop-blur-sm">
            <Hand className="h-3 w-3 text-[#F9A8D4]" />
            <span>
              {!tracking.isCameraOn
                ? 'Camera Off'
                : tracking.isModelLoading
                  ? 'Loading Model…'
                  : tracking.handCount > 0
                    ? `${tracking.handCount} ${tracking.handCount === 1 ? 'Hand' : 'Hands'} · ${tracking.landmarkCount} pts`
                    : 'No Hand'}
            </span>
          </div>
        </div>

        {/* Permission / Restricted Tab Notice */}
        {missingPermission && (
          <div className="flex items-center justify-between gap-2 rounded-xl border border-[#EBC5CE] bg-[#FDF1F4] px-3 py-2 text-[11.5px] text-[#8E1F3F]">
            <span>Website Access needed</span>
            <button
              type="button"
              onClick={() => void handleGrantPermission()}
              className="shrink-0 rounded-full bg-burgundy px-2.5 py-1 text-[11px] font-medium text-white"
            >
              Grant
            </button>
          </div>
        )}

        {statusError && !missingPermission && (
          <div className="rounded-xl border border-[#EBC5CE] bg-[#FDF1F4] px-3 py-1.5 text-[11px] text-[#8E1F3F]">
            {statusError}
          </div>
        )}

        {/* Live Telemetry Card */}
        <div className="rounded-2xl border border-white/85 bg-card/95 px-3.5 py-2.5 shadow-tile space-y-2">
          <div className="flex items-center justify-between gap-2 text-[12px]">
            <span className="text-muted">Target Tab</span>
            <span
              className={`max-w-[185px] truncate rounded-full px-2.5 py-0.5 font-medium ${
                targetControllable
                  ? 'bg-lavender/75 text-ink'
                  : 'bg-[#F3ECEF] text-muted'
              }`}
              title={activeTabTitle}
            >
              {activeTabTitle}
            </span>
          </div>

          <div className="h-px bg-line/65" />

          <div className="flex items-center justify-between gap-2 text-[12px]">
            <span className="text-muted">Gesture</span>
            <span className="rounded-full bg-[#EFE3EC] px-2.5 py-0.5 font-semibold text-burgundy">
              {currentGesture}
            </span>
          </div>

          <div className="h-px bg-line/65" />

          <div className="flex items-center justify-between gap-2 text-[12px]">
            <span className="text-muted">Last Action</span>
            <span className="max-w-[185px] truncate rounded-full bg-sky-mist px-2.5 py-0.5 font-medium text-ink">
              {lastAction}
            </span>
          </div>
        </div>
      </div>

      {/* Bottom Controls: Live Control Switch + Pause/Resume */}
      <div className="mt-2.5 space-y-2">
        <div className="flex items-center justify-between rounded-2xl border border-white/85 bg-card/95 px-3.5 py-2.5 shadow-tile">
          <span
            id="floating-live-control-label"
            className="text-[13px] font-semibold text-ink"
          >
            Live Control
          </span>
          <button
            type="button"
            role="switch"
            aria-checked={liveControlEnabled && !isPaused}
            aria-labelledby="floating-live-control-label"
            onClick={handleToggleLiveControl}
            className={`relative inline-flex h-6 w-11 shrink-0 cursor-pointer items-center rounded-full border transition-colors ${
              liveControlEnabled && !isPaused
                ? 'border-burgundy bg-burgundy'
                : 'border-line bg-[#D6D2DE]'
            }`}
          >
            <span
              className={`inline-block h-4 w-4 transform rounded-full bg-white shadow transition-transform ${
                liveControlEnabled && !isPaused
                  ? 'translate-x-5'
                  : 'translate-x-1'
              }`}
            />
          </button>
        </div>

        <button
          type="button"
          disabled={!liveControlEnabled}
          onClick={handleTogglePause}
          className={`flex w-full items-center justify-center gap-2 rounded-2xl px-4 py-2.5 text-[13.5px] font-medium text-white shadow-pill transition ${
            !liveControlEnabled
              ? 'cursor-not-allowed bg-[#C6BAC3] opacity-75'
              : isPaused
                ? 'bg-rose hover:bg-burgundy'
                : 'bg-gradient-to-r from-[#982949] to-burgundy hover:brightness-105'
          }`}
        >
          {isPaused ? (
            <>
              <Play className="h-4 w-4 fill-current" strokeWidth={2} />
              <span>Resume Control</span>
            </>
          ) : (
            <>
              <Pause className="h-4 w-4" strokeWidth={2.2} />
              <span>Pause Control</span>
            </>
          )}
        </button>
      </div>
    </div>
  );
};

export default FloatingControlPanel;
