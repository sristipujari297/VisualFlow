import React from 'react';
import { Hand } from 'lucide-react';

export const HandCalibrationSection: React.FC = () => {
  return (
    <section className="cal-card cal-placeholder-card" aria-label="Hand gesture calibration">
      <div className="cal-placeholder-card__icon" aria-hidden="true">
        <Hand size={24} strokeWidth={1.8} />
      </div>
      <h2 className="cal-gesture-title">Hand Gesture Calibration</h2>
      <p className="cal-gesture-instructions">
        Hand gesture calibration is not connected yet. It will be integrated
        with the hand tracking module in a later phase.
      </p>
      <span className="cal-step-pill">Not calibrated</span>
    </section>
  );
};
