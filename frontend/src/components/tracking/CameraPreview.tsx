import React, { useState } from 'react';
import { Camera, Check, Hand, Info, Maximize2, Minimize2 } from 'lucide-react';

interface LandmarkPoint {
  x: number;
  y: number;
}

/**
 * 21 standard hand landmark coordinates positioned over the illustrated palm placeholder
 * (0: wrist, 1-4: thumb, 5-8: index, 9-12: middle, 13-16: ring, 17-20: pinky)
 */
const HAND_LANDMARKS: LandmarkPoint[] = [
  { x: 184, y: 186 }, // 0: Wrist
  // Thumb (1-4)
  { x: 158, y: 171 },
  { x: 138, y: 151 },
  { x: 123, y: 132 },
  { x: 111, y: 115 },
  // Index (5-8)
  { x: 162, y: 118 },
  { x: 155, y: 89 },
  { x: 151, y: 65 },
  { x: 147, y: 44 },
  // Middle (9-12)
  { x: 182, y: 113 },
  { x: 183, y: 81 },
  { x: 184, y: 55 },
  { x: 185, y: 33 },
  // Ring (13-16)
  { x: 201, y: 119 },
  { x: 209, y: 90 },
  { x: 215, y: 66 },
  { x: 221, y: 46 },
  // Pinky (17-20)
  { x: 217, y: 132 },
  { x: 229, y: 110 },
  { x: 238, y: 92 },
  { x: 247, y: 75 },
];

const LANDMARK_CONNECTIONS: Array<[number, number]> = [
  [0, 1], [1, 2], [2, 3], [3, 4],
  [0, 5], [5, 6], [6, 7], [7, 8],
  [0, 9], [9, 10], [10, 11], [11, 12],
  [0, 13], [13, 14], [14, 15], [15, 16],
  [0, 17], [17, 18], [18, 19], [19, 20],
  [5, 9], [9, 13], [13, 17],
];

export const CameraPreview: React.FC = () => {
  const [isExpanded, setIsExpanded] = useState(false);

  return (
    <section
      aria-label="Camera Preview"
      className="flex h-full flex-col justify-between rounded-[24px] border border-white/85 bg-card/95 p-5 shadow-soft"
    >
      {/* Card Header */}
      <div className="mb-3.5 flex items-center justify-between gap-3">
        <div className="flex items-center gap-2.5">
          <Camera className="h-[21px] w-[21px] text-burgundy" strokeWidth={1.85} />
          <h2 className="font-serif text-[20px] font-semibold text-ink sm:text-[21px]">
            Camera Preview
          </h2>
        </div>

        <span className="inline-flex items-center gap-2 rounded-full bg-[#DCEFE2] px-3.5 py-1 text-[12.5px] font-medium text-[#1F7A39]">
          <span className="h-2 w-2 rounded-full bg-[#229A47]" aria-hidden="true" />
          Camera On
        </span>
      </div>

      {/* Preview & Detection Summary */}
      <div className="grid grid-cols-1 items-center gap-4 sm:grid-cols-12">
        {/* Simulated Webcam Feed Box */}
        <div
          className={`relative overflow-hidden rounded-[16px] border border-line/70 bg-[#8E8070] shadow-tile transition-all sm:col-span-7 ${
            isExpanded ? 'h-[236px]' : 'h-[178px]'
          }`}
        >
          {/* Realistic warm room backdrop + hand silhouette + 21-landmark skeleton */}
          <svg
            viewBox="0 0 340 205"
            className="h-full w-full object-cover"
            preserveAspectRatio="xMidYMid slice"
            role="img"
            aria-label="Simulated webcam preview showing open hand with 21 landmarks"
          >
            <defs>
              <linearGradient id="room-bg" x1="0%" y1="0%" x2="100%" y2="100%">
                <stop offset="0%" stopColor="#6E6459" />
                <stop offset="48%" stopColor="#B4A593" />
                <stop offset="100%" stopColor="#776B5E" />
              </linearGradient>
              <radialGradient id="window-light" cx="38%" cy="40%" r="55%">
                <stop offset="0%" stopColor="#DFD5C7" stopOpacity="0.65" />
                <stop offset="100%" stopColor="#6E6357" stopOpacity="0" />
              </radialGradient>
              <linearGradient id="hand-skin" x1="25%" y1="0%" x2="75%" y2="100%">
                <stop offset="0%" stopColor="#F2C8B4" />
                <stop offset="55%" stopColor="#DDA892" />
                <stop offset="100%" stopColor="#C58E79" />
              </linearGradient>
              <filter id="node-glow" x="-60%" y="-60%" width="220%" height="220%">
                <feGaussianBlur stdDeviation="2.6" result="blur" />
                <feMerge>
                  <feMergeNode in="blur" />
                  <feMergeNode in="SourceGraphic" />
                </feMerge>
              </filter>
            </defs>

            {/* Ambient blurred room panels */}
            <rect width="340" height="205" fill="url(#room-bg)" />
            <rect width="340" height="205" fill="url(#window-light)" />
            <rect x="0" y="0" width="84" height="205" fill="#CFC6BA" fillOpacity="0.32" />
            <rect x="268" y="24" width="72" height="181" rx="8" fill="#5D5349" fillOpacity="0.35" />

            {/* Subtle dark sleeve cue on bottom-left */}
            <path
              d="M0 156C24 159 44 171 62 205H0V156Z"
              fill="#1E1E24"
              fillOpacity="0.82"
            />

            {/* Open hand silhouette */}
            <path
              d="M167 205L162 184C146 175 132 157 106 121C102 115 105 108 112 109C119 110 131 124 149 146C152 150 156 147 155 141L141 45C140 38 149 36 152 43L169 115C170 119 175 119 175 114L179 32C179 25 190 25 190 33L192 114C192 118 197 119 198 114L216 44C218 37 227 40 226 47L211 122C210 126 214 129 217 125L242 72C245 66 254 70 251 77L225 146C219 163 210 176 199 185L201 205H167Z"
              fill="url(#hand-skin)"
              stroke="#B77E6B"
              strokeWidth="1"
            />

            {/* Pink wrist base marker */}
            <ellipse
              cx="184"
              cy="189"
              rx="14"
              ry="5.5"
              fill="#F4529E"
              fillOpacity="0.85"
              filter="url(#node-glow)"
            />

            {/* White skeleton lines connecting the 21 landmarks */}
            {LANDMARK_CONNECTIONS.map(([fromIdx, toIdx]) => {
              const from = HAND_LANDMARKS[fromIdx];
              const to = HAND_LANDMARKS[toIdx];
              return (
                <line
                  key={`${fromIdx}-${toIdx}`}
                  x1={from.x}
                  y1={from.y}
                  x2={to.x}
                  y2={to.y}
                  stroke="#FFF7FB"
                  strokeOpacity="0.9"
                  strokeWidth="1.45"
                  strokeLinecap="round"
                />
              );
            })}

            {/* 21 Glowing Landmark Nodes */}
            {HAND_LANDMARKS.map((pt, index) => (
              <g key={index} filter="url(#node-glow)">
                <circle
                  cx={pt.x}
                  cy={pt.y}
                  r="4.3"
                  fill="#FF5CA8"
                  fillOpacity="0.48"
                />
                <circle
                  cx={pt.x}
                  cy={pt.y}
                  r="2.4"
                  fill="#FFD4E8"
                  stroke="#FF4D9E"
                  strokeWidth="1"
                />
              </g>
            ))}
          </svg>

          {/* Top-left Live Pill */}
          <div className=" absolute left-3 top-3 inline-flex items-center gap-1.5 rounded-full bg-[#3A3532]/65 px-3 py-1 text-[12px] font-medium text-white backdrop-blur-sm">
            <span className="h-2 w-2 rounded-full bg-[#F472B6]" aria-hidden="true" />
            <span>Live</span>
          </div>

          {/* Top-right Fullscreen Preview Toggle Button */}
          <button
            type="button"
            onClick={() => setIsExpanded((prev) => !prev)}
            aria-label={isExpanded ? 'Exit expanded preview' : 'Expand camera preview'}
            title={isExpanded ? 'Collapse preview' : 'Expand preview'}
            className="absolute right-3 top-3 flex h-8 w-8 items-center justify-center rounded-lg bg-[#3A3532]/60 text-white/95 backdrop-blur-sm transition hover:bg-[#3A3532]/80 focus:outline-none focus-visible:ring-2 focus-visible:ring-white/70"
          >
            {isExpanded ? (
              <Minimize2 className="h-4 w-4" strokeWidth={1.9} />
            ) : (
              <Maximize2 className="h-4 w-4" strokeWidth={1.9} />
            )}
          </button>
        </div>

        {/* Right Side: Hand Detected Summary */}
        <div className="flex flex-col items-center justify-center border-t border-line/70 pt-4 text-center sm:col-span-5 sm:border-l sm:border-t-0 sm:pl-4 sm:pt-0">
          <div className="mb-2 flex h-10 w-10 items-center justify-center text-burgundy">
            <Hand className="h-8 w-8" strokeWidth={1.75} />
          </div>

          <h3 className="font-serif text-[20px] font-semibold leading-snug text-ink">
            Hand detected
          </h3>
          <p className="mt-1 text-[13.5px] font-medium text-ink/80">
            21 landmarks detected
          </p>

          <span className="mt-3 inline-flex items-center gap-1.5 rounded-full bg-[#DCEFE2] px-3.5 py-1 text-[12.5px] font-medium text-[#1F7A39]">
            <Check className="h-3.5 w-3.5" strokeWidth={2.3} />
            Tracking stable
          </span>
        </div>
      </div>

      {/* Caption Footnote */}
      <div className="mt-3 flex items-center gap-1.5 text-[12px] text-muted">
        <Info className="h-3.5 w-3.5 shrink-0 text-muted/85" strokeWidth={1.8} />
        <span>Actual implementation: webcam feed with landmark overlay.</span>
      </div>
    </section>
  );
};

export default CameraPreview;
