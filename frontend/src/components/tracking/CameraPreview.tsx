import React, { useEffect, useRef, useState } from 'react';
import {
  AlertCircle,
  Camera,
  Check,
  Hand,
  Info,
  Loader2,
  Maximize2,
  Minimize2,
  RefreshCw,
} from 'lucide-react';
import {
  useHandTracking,
  UseHandTrackingResult,
} from '../../hooks/useHandTracking';
import { HAND_LANDMARK_CONNECTIONS } from '../../inputs/hand/HandTypes';

export interface CameraPreviewProps {
  tracking?: UseHandTrackingResult;
}

export const CameraPreview: React.FC<CameraPreviewProps> = ({
  tracking: externalTracking,
}) => {
  const [isExpanded, setIsExpanded] = useState(false);
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const containerRef = useRef<HTMLDivElement>(null);

  const internalTracking = useHandTracking(!externalTracking);
  const {
    videoRef,
    cameraStatus,
    isCameraOn,
    cameraError,
    retryCamera,
    isModelLoading,
    modelError,
    hands,
    leftHand,
    rightHand,
    handCount,
    handDetected,
    landmarkCount,
    isTrackingStable,
  } = externalTracking ?? internalTracking;

  // Draw live 21-landmark skeleton overlay for Left and Right hands independently
  useEffect(() => {
    const canvas = canvasRef.current;
    const container = containerRef.current;
    const video = videoRef.current;

    if (!canvas || !container) {
      return;
    }

    const ctx = canvas.getContext('2d');
    if (!ctx) {
      return;
    }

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

    if (!isCameraOn || !video || hands.length === 0 || cw === 0 || ch === 0) {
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

    const projectPoint = (normX: number, normY: number) => ({
      x: (1 - normX) * renderedW - offsetX,
      y: normY * renderedH - offsetY,
    });

    for (const hand of hands) {
      const pts = hand.landmarks;
      if (pts.length === 0) continue;

      const isLeft = hand.handedness === 'Left';
      const glowColor = isLeft ? '#C026D3' : '#FF4D9E';
      const coreFill = isLeft ? '#F5D0FE' : '#FFD4E8';

      // 1. Wrist glow base marker (landmark 0)
      const wrist = projectPoint(pts[0].x, pts[0].y);
      ctx.save();
      ctx.beginPath();
      ctx.ellipse(wrist.x, wrist.y + 2, 11, 4.5, 0, 0, Math.PI * 2);
      ctx.fillStyle = isLeft
        ? 'rgba(192, 38, 211, 0.72)'
        : 'rgba(244, 82, 158, 0.72)';
      ctx.shadowColor = glowColor;
      ctx.shadowBlur = 8;
      ctx.fill();
      ctx.restore();

      // 2. White skeleton connection lines
      ctx.save();
      ctx.strokeStyle = 'rgba(255, 247, 251, 0.92)';
      ctx.lineWidth = 1.75;
      ctx.lineCap = 'round';
      for (const [fromIdx, toIdx] of HAND_LANDMARK_CONNECTIONS) {
        const fromPt = pts[fromIdx];
        const toPt = pts[toIdx];
        if (!fromPt || !toPt) continue;
        const p1 = projectPoint(fromPt.x, fromPt.y);
        const p2 = projectPoint(toPt.x, toPt.y);
        ctx.beginPath();
        ctx.moveTo(p1.x, p1.y);
        ctx.lineTo(p2.x, p2.y);
        ctx.stroke();
      }
      ctx.restore();

      // 3. 21 Glowing Landmark Nodes
      for (const lm of pts) {
        const p = projectPoint(lm.x, lm.y);

        ctx.save();
        ctx.beginPath();
        ctx.arc(p.x, p.y, 4.6, 0, Math.PI * 2);
        ctx.fillStyle = isLeft
          ? 'rgba(192, 38, 211, 0.44)'
          : 'rgba(255, 92, 168, 0.46)';
        ctx.shadowColor = glowColor;
        ctx.shadowBlur = 6;
        ctx.fill();
        ctx.restore();

        ctx.beginPath();
        ctx.arc(p.x, p.y, 2.5, 0, Math.PI * 2);
        ctx.fillStyle = coreFill;
        ctx.strokeStyle = glowColor;
        ctx.lineWidth = 1;
        ctx.fill();
        ctx.stroke();
      }

      // 4. Handedness & gesture tag near wrist
      const labelText = hand.gesture
        ? `${hand.handedness}: ${hand.gesture.name}`
        : `${hand.handedness} Hand`;
      ctx.save();
      ctx.font = '600 10.5px Inter, system-ui, sans-serif';
      const metrics = ctx.measureText(labelText);
      const padX = 7;
      const pillW = metrics.width + padX * 2;
      const pillH = 19;
      const pillX = Math.min(Math.max(6, wrist.x - pillW / 2), cw - pillW - 6);
      const pillY = Math.min(Math.max(6, wrist.y + 10), ch - pillH - 6);

      ctx.fillStyle = isLeft
        ? 'rgba(122, 30, 58, 0.86)'
        : 'rgba(58, 45, 54, 0.84)';
      ctx.beginPath();
      ctx.roundRect(pillX, pillY, pillW, pillH, 9);
      ctx.fill();

      ctx.fillStyle = '#FFFFFF';
      ctx.textBaseline = 'middle';
      ctx.fillText(labelText, pillX + padX, pillY + pillH / 2 + 0.5);
      ctx.restore();
    }

    ctx.restore();
  }, [hands, isCameraOn, isExpanded, videoRef]);

  const renderCameraBadge = () => {
    if (cameraStatus === 'loading') {
      return (
        <span className="inline-flex items-center gap-2 rounded-full bg-[#F3ECEF] px-3.5 py-1 text-[12.5px] font-medium text-muted">
          <Loader2 className="h-3.5 w-3.5 animate-spin text-burgundy" />
          Starting Camera…
        </span>
      );
    }

    if (isCameraOn) {
      return (
        <span className="inline-flex items-center gap-2 rounded-full bg-[#DCEFE2] px-3.5 py-1 text-[12.5px] font-medium text-[#1F7A39]">
          <span className="h-2 w-2 rounded-full bg-[#229A47]" aria-hidden="true" />
          Camera On
        </span>
      );
    }

    return (
      <span className="inline-flex items-center gap-2 rounded-full bg-[#FADDE5] px-3.5 py-1 text-[12.5px] font-medium text-burgundy">
        <span className="h-2 w-2 rounded-full bg-rose" aria-hidden="true" />
        {cameraStatus === 'denied' ? 'Permission Denied' : 'Camera Error'}
      </span>
    );
  };

  const singleSideLabel = leftHand ? 'Left' : rightHand ? 'Right' : '';

  const detectionHeading = !isCameraOn
    ? cameraStatus === 'loading'
      ? 'Starting camera…'
      : 'Camera unavailable'
    : handCount === 2
      ? '2 hands detected'
      : handCount === 1
        ? `${singleSideLabel} hand detected`
        : 'No hand detected';

  const landmarkSubtitle = !isCameraOn
    ? cameraError ?? 'Allow webcam access to begin'
    : modelError
      ? 'Hand model failed to load'
      : isModelLoading
        ? 'Loading MediaPipe vision model…'
        : handCount === 2
          ? `${landmarkCount} landmarks detected (2 × 21)`
          : `${landmarkCount} landmarks detected`;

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

        {renderCameraBadge()}
      </div>

      {/* Preview & Detection Summary */}
      <div className="grid grid-cols-1 items-center gap-4 sm:grid-cols-12">
        {/* Live Webcam Feed + Landmark Overlay Container */}
        <div
          ref={containerRef}
          className={`relative overflow-hidden rounded-[16px] border border-line/70 bg-[#2B2629] shadow-tile transition-all sm:col-span-7 ${
            isExpanded ? 'h-[236px]' : 'h-[178px]'
          }`}
        >
          <video
            ref={videoRef}
            autoPlay
            playsInline
            muted
            aria-label="Live webcam feed"
            style={{ transform: 'scaleX(-1)' }}
            className="relative z-0 block h-full w-full object-cover"
          />

          <canvas
            ref={canvasRef}
            aria-hidden="true"
            className="pointer-events-none absolute inset-0 z-10 h-full w-full"
          />

          {!isCameraOn && (
            <div className="absolute inset-0 z-20 flex flex-col items-center justify-center gap-2.5 bg-[#3A3237] px-4 text-center text-white">
              {cameraStatus === 'loading' ? (
                <>
                  <Loader2 className="h-6 w-6 animate-spin text-[#F472B6]" />
                  <p className="text-[12.5px] font-medium text-white/90">
                    Starting webcam stream…
                  </p>
                </>
              ) : (
                <>
                  <AlertCircle className="h-6 w-6 text-[#F9A8D4]" />
                  <p className="max-w-[230px] text-[12px] leading-snug text-white/90">
                    {cameraError ?? 'Unable to access webcam.'}
                  </p>
                  <button
                    type="button"
                    onClick={retryCamera}
                    className="inline-flex items-center gap-1.5 rounded-full bg-burgundy px-3.5 py-1 text-[12px] font-medium text-white shadow transition hover:brightness-110"
                  >
                    <RefreshCw className="h-3.5 w-3.5" />
                    Retry Camera
                  </button>
                </>
              )}
            </div>
          )}

          {/* Top-left Live / Status Pill */}
          <div className="absolute left-3 top-3 z-30 inline-flex items-center gap-1.5 rounded-full bg-[#3A3532]/65 px-3 py-1 text-[12px] font-medium text-white backdrop-blur-sm">
            <span
              className={`h-2 w-2 rounded-full ${
                isCameraOn && !modelError
                  ? 'animate-pulse bg-[#F472B6]'
                  : 'bg-white/50'
              }`}
              aria-hidden="true"
            />
            <span>
              {!isCameraOn
                ? 'Offline'
                : isModelLoading
                  ? 'Loading Model…'
                  : handCount > 0
                    ? `Live · ${handCount} ${handCount === 1 ? 'Hand' : 'Hands'}`
                    : 'Live'}
            </span>
          </div>

          {/* Top-right Fullscreen Preview Toggle Button */}
          <button
            type="button"
            onClick={() => setIsExpanded((prev) => !prev)}
            aria-label={
              isExpanded ? 'Exit expanded preview' : 'Expand camera preview'
            }
            title={isExpanded ? 'Collapse preview' : 'Expand preview'}
            className="absolute right-3 top-3 z-30 flex h-8 w-8 items-center justify-center rounded-lg bg-[#3A3532]/60 text-white/95 backdrop-blur-sm transition hover:bg-[#3A3532]/80 focus:outline-none focus-visible:ring-2 focus-visible:ring-white/70"
          >
            {isExpanded ? (
              <Minimize2 className="h-4 w-4" strokeWidth={1.9} />
            ) : (
              <Maximize2 className="h-4 w-4" strokeWidth={1.9} />
            )}
          </button>
        </div>

        {/* Right Side: Live Hand Detection Summary */}
        <div className="flex flex-col items-center justify-center border-t border-line/70 pt-4 text-center sm:col-span-5 sm:border-l sm:border-t-0 sm:pl-4 sm:pt-0">
          <div
            className={`mb-2 flex h-10 w-10 items-center justify-center transition-colors ${
              handDetected ? 'text-burgundy' : 'text-muted/60'
            }`}
          >
            <Hand className="h-8 w-8" strokeWidth={1.75} />
          </div>

          <h3 className="font-serif text-[20px] font-semibold leading-snug text-ink">
            {detectionHeading}
          </h3>
          <p className="mt-1 text-[13.5px] font-medium text-ink/80">
            {landmarkSubtitle}
          </p>

          {/* Left & Right independent presence chips */}
          {isCameraOn && !isModelLoading && !modelError && (
            <div className="mt-2.5 flex items-center justify-center gap-1.5">
              <span
                className={`inline-flex items-center gap-1 rounded-full px-2.5 py-0.5 text-[11.5px] font-medium ${
                  leftHand
                    ? 'bg-blush/80 text-burgundy'
                    : 'bg-[#F0ECF5] text-muted/75'
                }`}
              >
                <span
                  className={`h-1.5 w-1.5 rounded-full ${
                    leftHand ? 'bg-burgundy' : 'bg-muted/45'
                  }`}
                />
                L: {leftHand ? '21 pts' : 'Off'}
              </span>
              <span
                className={`inline-flex items-center gap-1 rounded-full px-2.5 py-0.5 text-[11.5px] font-medium ${
                  rightHand
                    ? 'bg-blush/80 text-burgundy'
                    : 'bg-[#F0ECF5] text-muted/75'
                }`}
              >
                <span
                  className={`h-1.5 w-1.5 rounded-full ${
                    rightHand ? 'bg-burgundy' : 'bg-muted/45'
                  }`}
                />
                R: {rightHand ? '21 pts' : 'Off'}
              </span>
            </div>
          )}

          {modelError ? (
            <span className="mt-2.5 inline-flex items-center gap-1.5 rounded-full bg-[#FADDE5] px-3.5 py-1 text-[12.5px] font-medium text-burgundy">
              <AlertCircle className="h-3.5 w-3.5" strokeWidth={2.1} />
              Model error
            </span>
          ) : handDetected && isTrackingStable ? (
            <span className="mt-2.5 inline-flex items-center gap-1.5 rounded-full bg-[#DCEFE2] px-3.5 py-1 text-[12.5px] font-medium text-[#1F7A39]">
              <Check className="h-3.5 w-3.5" strokeWidth={2.3} />
              Tracking stable
            </span>
          ) : handDetected ? (
            <span className="mt-2.5 inline-flex items-center gap-1.5 rounded-full bg-blush/75 px-3.5 py-1 text-[12.5px] font-medium text-burgundy">
              <Loader2 className="h-3.5 w-3.5 animate-spin" strokeWidth={2.1} />
              Stabilising…
            </span>
          ) : (
            <span className="mt-2.5 inline-flex items-center gap-1.5 rounded-full bg-[#F0ECF5] px-3.5 py-1 text-[12.5px] font-medium text-muted">
              Awaiting hand
            </span>
          )}
        </div>
      </div>

      {/* Caption Footnote */}
      <div className="mt-3 flex items-center gap-1.5 text-[12px] text-muted">
        <Info className="h-3.5 w-3.5 shrink-0 text-muted/85" strokeWidth={1.8} />
        <span>
          Simultaneous Left &amp; Right hand MediaPipe tracking (up to 42 landmarks).
        </span>
      </div>
    </section>
  );
};

export default CameraPreview;
