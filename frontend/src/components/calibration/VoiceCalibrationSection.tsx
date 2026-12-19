import React from 'react';
import { Mic } from 'lucide-react';

export const VoiceCalibrationSection: React.FC = () => {
  return (
    <section className="cal-card cal-placeholder-card" aria-label="Voice command calibration">
      <div className="cal-placeholder-card__icon" aria-hidden="true">
        <Mic size={24} strokeWidth={1.8} />
      </div>
      <h2 className="cal-gesture-title">Voice Command Calibration</h2>
      <p className="cal-gesture-instructions">
        Voice command calibration is not connected yet. It will be integrated
        with the voice recognition module in a later phase.
      </p>
      <span className="cal-step-pill">Not calibrated</span>
    </section>
  );
};
