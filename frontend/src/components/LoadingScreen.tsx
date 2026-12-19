import React from 'react';
import './LoadingScreen.css';

interface LoadingScreenProps {
  message?: string;
}

export const LoadingScreen: React.FC<LoadingScreenProps> = ({
  message = 'Loading VisualFlow...',
}) => {
  return (
    <div
      className="vf-loading-screen"
      role="status"
      aria-live="polite"
      aria-busy="true"
    >
      <div className="vf-loading-screen__content">
        <div className="vf-loading-screen__logo" aria-label="VisualFlow">
          <span className="vf-loading-screen__logo-visual">Visual</span>
          <span className="vf-loading-screen__logo-flow">Flow</span>
        </div>

        <div className="vf-loading-screen__spinner" aria-hidden="true" />

        <p className="vf-loading-screen__message">{message}</p>
        <p className="vf-loading-screen__subtext">Just a moment...</p>
      </div>
    </div>
  );
};

export default LoadingScreen;
