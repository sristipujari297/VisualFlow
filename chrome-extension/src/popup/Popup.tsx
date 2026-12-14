import React, { useCallback, useEffect, useState } from 'react';
import { createRoot } from 'react-dom/client';
import {
  AlertTriangle,
  ChevronRight,
  Hand,
  Layers,
  LayoutGrid,
  Mic,
  Play,
  Settings,
  X,
} from 'lucide-react';
import {
  DEFAULT_CONTROL_STATE,
  ExtensionControlState,
  InputMethodsState,
} from '../communication/messageTypes';
import {
  checkVisualFlowConnection,
  getExtensionState,
  openVisualFlowDashboard,
  openVisualFlowSettings,
  updateExtensionState,
} from '../communication/runtimeMessaging';

const ChromeLogo: React.FC = () => (
  <svg
    viewBox="0 0 48 48"
    className="vf-chrome-icon"
    xmlns="http://www.w3.org/2000/svg"
    aria-hidden="true"
  >
    <circle cx="24" cy="24" r="20" fill="#FBBC04" />
    <path
      d="M24 4C15.95 4 9.01 8.75 5.83 15.61L15.65 32.62L24 24H43.99C43.99 12.95 35.05 4 24 4Z"
      fill="#EA4335"
    />
    <path
      d="M5.83 15.61C4.66 18.16 4 21 4 24C4 35.05 12.95 44 24 44L33.76 27.1L24 24L15.65 32.62L5.83 15.61Z"
      fill="#34A853"
    />
    <path
      d="M24 15C28.97 15 33 19.03 33 24C33 25.63 32.56 27.16 31.8 28.48L22.84 43.97C23.22 43.99 23.61 44 24 44C35.05 44 44 35.05 44 24C44 20.75 43.22 17.68 41.85 15H24Z"
      fill="#FBBC04"
    />
    <circle cx="24" cy="24" r="9.2" fill="#FFFFFF" />
    <circle cx="24" cy="24" r="7.1" fill="#4285F4" />
  </svg>
);

const HeadSilhouetteIcon: React.FC = () => (
  <svg
    viewBox="0 0 24 24"
    width="21"
    height="21"
    fill="none"
    stroke="currentColor"
    strokeWidth="1.75"
    strokeLinecap="round"
    strokeLinejoin="round"
    aria-hidden="true"
  >
    <path d="M7 10.5a5 5 0 0 1 10 0v2.2a5 5 0 0 1-10 0v-2.2Z" />
    <path d="M7 10.8H6.1a1.3 1.3 0 0 0 0 2.6H7" />
    <path d="M17 10.8h.9a1.3 1.3 0 0 1 0 2.6H17" />
  </svg>
);

interface InputMethodRowConfig {
  key: keyof InputMethodsState;
  label: string;
  renderIcon: () => React.ReactNode;
}

const INPUT_METHODS: InputMethodRowConfig[] = [
  {
    key: 'handTracking',
    label: 'Hand Tracking',
    renderIcon: () => <Hand size={20} strokeWidth={1.75} />,
  },
  {
    key: 'headTracking',
    label: 'Head Tracking',
    renderIcon: () => <HeadSilhouetteIcon />,
  },
  {
    key: 'voiceInput',
    label: 'Voice Input',
    renderIcon: () => <Mic size={20} strokeWidth={1.75} />,
  },
];

export const Popup: React.FC = () => {
  const [controlState, setControlState] = useState<ExtensionControlState>(DEFAULT_CONTROL_STATE);
  const [isCheckingConnection, setIsCheckingConnection] = useState<boolean>(true);
  const [isConnected, setIsConnected] = useState<boolean>(false);
  const [hasConnectionError, setHasConnectionError] = useState<boolean>(false);
  const [errorDismissed, setErrorDismissed] = useState<boolean>(false);

  const refreshConnection = useCallback(async () => {
    setIsCheckingConnection(true);
    const result = await checkVisualFlowConnection();
    setIsConnected(result.connected);
    setHasConnectionError(!result.connected);
    if (result.connected) {
      setErrorDismissed(false);
    }
    setIsCheckingConnection(false);
  }, []);

  useEffect(() => {
    let mounted = true;

    void (async () => {
      const [storedState, connection] = await Promise.all([
        getExtensionState(),
        checkVisualFlowConnection(),
      ]);
      if (!mounted) return;

      setControlState(storedState);
      setIsConnected(connection.connected);
      setHasConnectionError(!connection.connected);
      setIsCheckingConnection(false);
    })();

    return () => {
      mounted = false;
    };
  }, []);

  const handleToggleControlsEnabled = async () => {
    const nextEnabled = !controlState.controlsEnabled;
    const updated = await updateExtensionState({
      controlsEnabled: nextEnabled,
      isPaused: nextEnabled ? false : controlState.isPaused,
    });
    setControlState(updated);
  };

  const handleToggleInputMethod = async (key: keyof InputMethodsState) => {
    if (!controlState.controlsEnabled) return;
    const nextInputs: InputMethodsState = {
      ...controlState.inputs,
      [key]: !controlState.inputs[key],
    };
    const updated = await updateExtensionState({ inputs: nextInputs });
    setControlState(updated);
  };

  const handleTogglePause = async () => {
    if (!controlState.controlsEnabled) return;
    const updated = await updateExtensionState({
      isPaused: !controlState.isPaused,
    });
    setControlState(updated);
  };

  const handleOpenDashboard = () => {
    void openVisualFlowDashboard(controlState.dashboardUrl);
  };

  const handleOpenSettings = () => {
    void openVisualFlowSettings();
  };

  const statusDotClass = isCheckingConnection
    ? 'vf-status-dot vf-status-dot--checking'
    : isConnected
      ? 'vf-status-dot vf-status-dot--connected'
      : 'vf-status-dot vf-status-dot--disconnected';

  const statusTitle = isCheckingConnection
    ? 'Checking Connection…'
    : isConnected
      ? 'Connected'
      : 'Not Connected';

  const statusSubtitle = isCheckingConnection
    ? 'Verifying VisualFlow website bridge'
    : isConnected
      ? 'Extension is active and ready'
      : 'Open VisualFlow website to connect';

  return (
    <div className="vf-popup">
      {/* Subtle curved pastel wave behind header */}
      <svg
        className="vf-header-wave"
        viewBox="0 0 384 112"
        fill="none"
        preserveAspectRatio="none"
        aria-hidden="true"
      >
        <path
          d="M0 0H384V66C326 48 262 56 206 78C142 103 68 104 0 80V0Z"
          fill="#FCEBF0"
          fillOpacity="0.82"
        />
        <path
          d="M178 96C244 70 318 68 384 88V112H150C158 106 168 100 178 96Z"
          fill="#F6CEDB"
          fillOpacity="0.45"
        />
      </svg>

      <div className="vf-content">
        {/* 1. Header */}
        <header className="vf-header">
          <div className="vf-brand-group">
            <div className="vf-brand-row">
              <svg
                viewBox="0 0 26 26"
                className="vf-brand-logo"
                fill="none"
                xmlns="http://www.w3.org/2000/svg"
                aria-hidden="true"
              >
                <path
                  d="M5 4.25L21.5 13L5 21.75V4.25Z"
                  stroke="#8A1E41"
                  strokeWidth="2.15"
                  strokeLinejoin="round"
                />
              </svg>
              <h1 className="vf-brand-title">
                <span className="vf-brand-visual">Visual</span>
                <span className="vf-brand-flow">Flow</span>
              </h1>
            </div>
            <p className="vf-tagline">Control. Navigate. Effortlessly.</p>
          </div>

          <div className="vf-header-actions">
            <span className="vf-header-divider" aria-hidden="true" />
            <button
              type="button"
              className="vf-icon-btn"
              onClick={handleOpenSettings}
              aria-label="Open Extension Settings"
              title="Extension Settings"
            >
              <Settings size={21} strokeWidth={1.85} />
            </button>
          </div>
        </header>

        {/* 2. Connection Status */}
        <section
          className="vf-card vf-status-card"
          aria-label="Connection Status"
          onClick={() => {
            if (!isConnected && !isCheckingConnection) {
              setErrorDismissed(false);
              void refreshConnection();
            }
          }}
          style={{
            cursor: !isConnected && !isCheckingConnection ? 'pointer' : 'default',
          }}
          title={!isConnected ? 'Click to retry VisualFlow connection' : undefined}
        >
          <div className="vf-status-left">
            <span className={statusDotClass} aria-hidden="true" />
            <div>
              <h2 className="vf-card-heading">{statusTitle}</h2>
              <p className="vf-card-subtitle">{statusSubtitle}</p>
            </div>
          </div>
          <ChromeLogo />
        </section>

        {/* 3. Enable Controls */}
        <section className="vf-card vf-controls-card" aria-label="Enable Controls">
          <div>
            <h2 className="vf-card-heading" id="enable-controls-heading">
              Enable Controls
            </h2>
            <p className="vf-card-subtitle">Allow VisualFlow to control your browser</p>
          </div>
          <button
            type="button"
            role="switch"
            aria-checked={controlState.controlsEnabled}
            aria-labelledby="enable-controls-heading"
            onClick={() => void handleToggleControlsEnabled()}
            className={`vf-switch vf-switch--lg ${
              controlState.controlsEnabled ? 'vf-switch--on' : ''
            }`}
          >
            <span className="vf-switch-thumb" />
          </button>
        </section>

        {/* 4. Input Methods */}
        <section className="vf-card vf-inputs-card" aria-label="Input Methods">
          <div className="vf-inputs-header">
            <span className="vf-inputs-header-icon">
              <Layers size={23} strokeWidth={1.85} />
            </span>
            <span className="vf-inputs-header-divider" aria-hidden="true" />
            <div>
              <h2 className="vf-card-heading">Input Methods</h2>
              <p className="vf-card-subtitle">Choose the active control inputs</p>
            </div>
          </div>

          <div className="vf-input-list">
            {INPUT_METHODS.map((method) => {
              const individualEnabled = controlState.inputs[method.key];
              const visuallyOn = controlState.controlsEnabled && individualEnabled;
              const isTrackingLive =
                visuallyOn && !controlState.isPaused && isConnected;

              return (
                <div
                  key={method.key}
                  className={`vf-input-row ${
                    !controlState.controlsEnabled ? 'vf-input-row--inactive' : ''
                  }`}
                >
                  <div className="vf-input-left">
                    <span className="vf-input-icon">{method.renderIcon()}</span>
                    <span
                      id={`input-label-${method.key}`}
                      className="vf-input-label"
                    >
                      {method.label}
                    </span>
                  </div>

                  <div className="vf-input-right">
                    {isTrackingLive ? (
                      <span className="vf-active-badge vf-active-badge--active">
                        <span
                          className="vf-active-dot vf-active-dot--active"
                          aria-hidden="true"
                        />
                        Active
                      </span>
                    ) : visuallyOn && controlState.isPaused ? (
                      <span className="vf-active-badge vf-active-badge--standby">
                        <span
                          className="vf-active-dot vf-active-dot--standby"
                          aria-hidden="true"
                        />
                        Paused
                      </span>
                    ) : visuallyOn && !isCheckingConnection ? (
                      <span className="vf-active-badge vf-active-badge--standby">
                        <span
                          className="vf-active-dot vf-active-dot--standby"
                          aria-hidden="true"
                        />
                        Standby
                      </span>
                    ) : null}

                    <button
                      type="button"
                      role="switch"
                      disabled={!controlState.controlsEnabled}
                      aria-checked={visuallyOn}
                      aria-labelledby={`input-label-${method.key}`}
                      onClick={() => void handleToggleInputMethod(method.key)}
                      className={`vf-switch ${visuallyOn ? 'vf-switch--on' : ''}`}
                    >
                      <span className="vf-switch-thumb" />
                    </button>
                  </div>
                </div>
              );
            })}
          </div>
        </section>

        {/* 5. Pause / Resume Tracking */}
        <button
          type="button"
          disabled={!controlState.controlsEnabled}
          aria-pressed={controlState.isPaused}
          onClick={() => void handleTogglePause()}
          className={`vf-pause-btn ${
            controlState.isPaused ? 'vf-pause-btn--paused' : ''
          }`}
        >
          {controlState.isPaused ? (
            <>
              <Play size={17} fill="currentColor" strokeWidth={2} />
              <span>Resume Tracking</span>
            </>
          ) : (
            <>
              <span className="vf-pause-bars" aria-hidden="true">
                <span className="vf-pause-bar" />
                <span className="vf-pause-bar" />
              </span>
              <span>Pause Tracking</span>
            </>
          )}
        </button>

        {/* 6. Go to VisualFlow Dashboard */}
        <button
          type="button"
          onClick={handleOpenDashboard}
          className="vf-dashboard-btn"
        >
          <LayoutGrid size={18} strokeWidth={1.9} />
          <span>Go to VisualFlow Dashboard</span>
          <ChevronRight size={17} strokeWidth={2.1} />
        </button>

        {/* 7. Connection Error Alert (shown only when an actual connection error occurs) */}
        {!isCheckingConnection && hasConnectionError && !errorDismissed && (
          <div className="vf-error-card" role="alert">
            <div className="vf-error-icon-wrap">
              <AlertTriangle size={26} strokeWidth={1.9} />
            </div>
            <div className="vf-error-body">
              <h3 className="vf-error-title">Connection Error</h3>
              <p className="vf-error-text">
                Unable to communicate with the website.
                <br />
                Please refresh the page or check your connection.
              </p>
            </div>
            <button
              type="button"
              className="vf-error-dismiss"
              onClick={() => setErrorDismissed(true)}
              aria-label="Dismiss connection error"
            >
              <X size={16} strokeWidth={2.2} />
            </button>
          </div>
        )}
      </div>
    </div>
  );
};

export default Popup;

const rootElement =
  typeof document !== 'undefined' ? document.getElementById('root') : null;
if (rootElement) {
  createRoot(rootElement).render(
    <React.StrictMode>
      <Popup />
    </React.StrictMode>
  );
}
