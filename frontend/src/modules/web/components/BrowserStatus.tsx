import React from 'react';
import { AppWindow, Crosshair, ExternalLink, Zap } from 'lucide-react';

export interface BrowserStatusProps {
  isConnected: boolean;
  liveControlEnabled: boolean;
  isPaused: boolean;
  activeTab: string;
  currentGesture: string;
  lastAction: string;
  onToggleLiveControl: () => void;
}

const ChromeLogoIcon: React.FC = () => (
  <svg
    viewBox="0 0 48 48"
    className="h-9 w-9 shrink-0"
    xmlns="http://www.w3.org/2000/svg"
    aria-hidden="true"
  >
    <defs>
      <linearGradient id="chrome-red" x1="0%" y1="0%" x2="100%" y2="100%">
        <stop offset="0%" stopColor="#EA4335" />
        <stop offset="100%" stopColor="#D93025" />
      </linearGradient>
      <linearGradient id="chrome-yellow" x1="0%" y1="0%" x2="100%" y2="100%">
        <stop offset="0%" stopColor="#FBBC04" />
        <stop offset="100%" stopColor="#F29900" />
      </linearGradient>
      <linearGradient id="chrome-green" x1="0%" y1="0%" x2="100%" y2="100%">
        <stop offset="0%" stopColor="#34A853" />
        <stop offset="100%" stopColor="#1E8E3E" />
      </linearGradient>
    </defs>
    <circle cx="24" cy="24" r="20" fill="url(#chrome-yellow)" />
    <path
      d="M24 4C15.95 4 9.01 8.75 5.83 15.61L15.65 32.62L24 24H43.99C43.99 12.95 35.05 4 24 4Z"
      fill="url(#chrome-red)"
    />
    <path
      d="M5.83 15.61C4.66 18.16 4 21 4 24C4 35.05 12.95 44 24 44L33.76 27.1L24 24L15.65 32.62L5.83 15.61Z"
      fill="url(#chrome-green)"
    />
    <path
      d="M24 15C28.97 15 33 19.03 33 24C33 25.63 32.56 27.16 31.8 28.48L22.84 43.97C23.22 43.99 23.61 44 24 44C35.05 44 44 35.05 44 24C44 20.75 43.22 17.68 41.85 15H24Z"
      fill="url(#chrome-yellow)"
    />
    <circle cx="24" cy="24" r="9.2" fill="#FFFFFF" />
    <circle cx="24" cy="24" r="7.2" fill="#4285F4" />
  </svg>
);

export const BrowserStatus: React.FC<BrowserStatusProps> = ({
  isConnected,
  liveControlEnabled,
  isPaused,
  activeTab,
  currentGesture,
  lastAction,
  onToggleLiveControl,
}) => {
  return (
    <section
      aria-label="Browser Control and Information"
      className="rounded-[26px] border border-white/80 bg-card/95 p-4 shadow-soft sm:p-5"
    >
      {/* 2. Browser Control Card (Top) */}
      <div className="relative overflow-hidden rounded-[22px] border border-line/70 bg-gradient-to-br from-[#FBF7FA] via-[#F7EFF4] to-[#F3E9F0] px-5 pb-7 pt-5 sm:px-6">
        {/* Subtle decorative pastel wave at bottom */}
        <svg
          className="pointer-events-none absolute bottom-0 left-0 h-11 w-full"
          viewBox="0 0 680 64"
          fill="none"
          preserveAspectRatio="none"
          aria-hidden="true"
        >
          <path
            d="M0 44C120 56 225 46 330 22C420 2 505 18 680 50V64H0V44Z"
            fill="#EADAE4"
            fillOpacity="0.65"
          />
          <path
            d="M0 54C165 62 280 28 392 30C495 32 585 56 680 46V64H0V54Z"
            fill="#E3D1DF"
            fillOpacity="0.45"
          />
        </svg>

        <div className="relative z-10 flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
          {/* Left: Chrome icon + Heading + Subtitle */}
          <div className="flex items-center gap-4">
            <div className="flex h-14 w-14 shrink-0 items-center justify-center rounded-2xl border border-white/90 bg-white/95 shadow-tile">
              <ChromeLogoIcon />
            </div>
            <div>
              <h2 className="font-serif text-[22px] font-semibold leading-snug text-ink sm:text-[24px]">
                Browser Control
              </h2>
              <p className="mt-0.5 text-[13.5px] text-muted">
                {isConnected ? 'Connected to Chrome Extension' : 'Ready for Chrome Extension'}
              </p>
            </div>
          </div>

          {/* Right: Connected green pill + divider + Live Control toggle */}
          <div className="flex flex-wrap items-center gap-3 sm:gap-4">
            <span className="inline-flex items-center gap-2 rounded-full bg-[#DCEEE0] px-3.5 py-1.5 text-[13px] font-medium text-[#216E39]">
              <span className="h-2 w-2 rounded-full bg-[#228B44]" aria-hidden="true" />
              {!isConnected
                ? 'Standby'
                : !liveControlEnabled
                  ? 'Control Off'
                  : isPaused
                    ? 'Paused'
                    : 'Connected'}
            </span>

            <span className="hidden h-6 w-px bg-line sm:inline-block" aria-hidden="true" />

            <div className="flex items-center gap-2.5">
              <span
                id="live-control-label"
                className="text-[13.5px] font-medium text-ink/90"
              >
                Live Control
              </span>
              <button
                type="button"
                role="switch"
                aria-checked={liveControlEnabled && !isPaused}
                aria-labelledby="live-control-label"
                onClick={onToggleLiveControl}
                className={`relative inline-flex h-7 w-12 shrink-0 cursor-pointer items-center rounded-full border transition-colors duration-200 focus:outline-none focus-visible:ring-2 focus-visible:ring-burgundy/40 ${
                  liveControlEnabled && !isPaused
                    ? 'border-burgundy bg-burgundy'
                    : 'border-line bg-[#D6D2DE]'
                }`}
              >
                <span
                  className={`inline-block h-5 w-5 transform rounded-full bg-white shadow transition-transform duration-200 ${
                    liveControlEnabled && !isPaused ? 'translate-x-6' : 'translate-x-1'
                  }`}
                />
              </button>
            </div>
          </div>
        </div>
      </div>

      {/* 3. Browser Information Card (Below Browser Control) */}
      <div className="mt-4 rounded-[20px] border border-line/60 bg-[#FAF9FC] px-4 py-1.5 shadow-tile sm:px-5">
        {/* Row 1: Active Tab */}
        <div className="flex items-center justify-between gap-3 py-3.5">
          <div className="flex items-center gap-3.5">
            <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-[#F4ECEF] text-ink/85">
              <AppWindow className="h-[18px] w-[18px]" strokeWidth={1.75} />
            </span>
            <span className="text-[15px] font-medium text-ink">Active Tab</span>
          </div>

          <div className="flex items-center gap-2.5">
            <span className="inline-flex items-center rounded-full bg-lavender/75 px-4 py-1 text-[13.5px] font-medium text-ink">
              {activeTab}
            </span>
            <span
              className="inline-flex h-7 w-7 items-center justify-center rounded-lg text-ink/70"
              title="Simulated active Chrome tab indicator"
            >
              <ExternalLink className="h-4 w-4" strokeWidth={1.8} />
            </span>
          </div>
        </div>

        <div className="h-px w-full bg-line/70" />

        {/* Row 2: Current Gesture */}
        <div className="flex items-center justify-between gap-3 py-3.5">
          <div className="flex items-center gap-3.5">
            <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-[#F2E6EA] text-ink/85">
              <Crosshair className="h-[18px] w-[18px]" strokeWidth={1.75} />
            </span>
            <span className="text-[15px] font-medium text-ink">Current Gesture</span>
          </div>

          <span className="inline-flex items-center rounded-full bg-[#E8DDE8] px-4 py-1 text-[13.5px] font-medium text-ink">
            {currentGesture}
          </span>
        </div>

        <div className="h-px w-full bg-line/70" />

        {/* Row 3: Last Action */}
        <div className="flex items-center justify-between gap-3 py-3.5">
          <div className="flex items-center gap-3.5">
            <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-[#F3E7E8] text-ink/85">
              <Zap className="h-[18px] w-[18px]" strokeWidth={1.75} />
            </span>
            <span className="text-[15px] font-medium text-ink">Last Action</span>
          </div>

          <span className="inline-flex items-center rounded-full bg-sky-mist px-4 py-1 text-[13.5px] font-medium text-ink">
            {lastAction}
          </span>
        </div>
      </div>
    </section>
  );
};

export default BrowserStatus;
