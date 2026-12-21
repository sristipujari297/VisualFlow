import React, {
  forwardRef,
  useCallback,
  useEffect,
  useImperativeHandle,
  useRef,
  useState,
} from 'react';
import { Document, Page, pdfjs } from 'react-pdf';
import { Link } from 'react-router-dom';
import {
  ArrowLeft,
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  ChevronUp,
  Crosshair,
  Hand,
  Maximize2,
  Minimize2,
  User,
  X,
  ZoomIn,
  ZoomOut,
} from 'lucide-react';
import 'react-pdf/dist/Page/AnnotationLayer.css';
import 'react-pdf/dist/Page/TextLayer.css';
import { useDocumentHandTracking } from '../../hooks/useDocumentHandTracking';
import { useDocumentHeadTracking } from '../../hooks/useDocumentHeadTracking';
import { interactionEngine } from '../../interaction/InteractionEngine';
import './PdfViewer.css';

pdfjs.GlobalWorkerOptions.workerSrc = new URL(
  'pdfjs-dist/build/pdf.worker.min.mjs',
  import.meta.url
).toString();

const MIN_ZOOM = 0.5;
const MAX_ZOOM = 2.5;
const ZOOM_STEP = 0.25;
const SCROLL_STEP = 240;

export interface PdfViewerHandle {
  nextPage: () => void;
  previousPage: () => void;
  goToPage: (page: number) => void;
  scrollUp: () => void;
  scrollDown: () => void;
  zoomIn: () => void;
  zoomOut: () => void;
  toggleFullscreen: () => void;
}

interface PdfViewerProps {
  file: File;
  onClose: () => void;
  documentType?: 'pdf' | 'ppt';
  displayName?: string;
  onDocumentReadyChange?: (ready: boolean) => void;
}

export const PdfViewer = forwardRef<PdfViewerHandle, PdfViewerProps>(
  (
    { file, onClose, documentType = 'pdf', displayName, onDocumentReadyChange },
    ref
  ) => {
    const isPpt = documentType === 'ppt';
    const unitLabel = isPpt ? 'Slide' : 'Page';
    const unitLabelLower = isPpt ? 'slide' : 'page';
    const shownFilename = displayName || file.name;
    const containerRef = useRef<HTMLDivElement>(null);
    const stageRef = useRef<HTMLDivElement>(null);
    const thumbnailsContainerRef = useRef<HTMLElement>(null);
    const thumbnailRefs = useRef<Map<number, HTMLButtonElement>>(new Map());

    const [numPages, setNumPages] = useState<number>(0);
    const [pageNumber, setPageNumber] = useState<number>(1);
    const [pageInput, setPageInput] = useState<string>('1');
    const [zoom, setZoom] = useState<number>(1);
    const [fitWidth, setFitWidth] = useState<boolean>(false);
    const [stageWidth, setStageWidth] = useState<number>(720);
    const [isFullscreen, setIsFullscreen] = useState<boolean>(false);
    const [loadError, setLoadError] = useState<string | null>(null);
    const [isPreviewMinimized, setIsPreviewMinimized] = useState<boolean>(false);
    const previewCanvasRef = useRef<HTMLCanvasElement>(null);

    const {
      videoRef: headVideoRef,
      enabled: headTrackingEnabled,
      status: headStatus,
      errorMessage: headError,
      lastFeedback: headFeedback,
      lastRecognisedGesture: headLastGesture,
      liveFrame: headLiveFrame,
      thresholds: headThresholds,
      toggleHeadTracking,
      stopHeadTracking,
      recenterNeutral,
    } = useDocumentHeadTracking({
      documentType,
      isDocumentReady: numPages > 0 && !loadError,
    });

    const {
      videoRef: handVideoRef,
      enabled: handTrackingEnabled,
      status: handStatus,
      errorMessage: handError,
      lastFeedback: handFeedback,
      lastRecognisedGesture: handLastGesture,
      handDetected,
      thresholds: handThresholds,
      toggleHandTracking,
      stopHandTracking,
    } = useDocumentHandTracking({
      documentType,
      isDocumentReady: numPages > 0 && !loadError,
    });

    const handleToggleHead = () => {
      if (handTrackingEnabled) {
        stopHandTracking();
      }
      toggleHeadTracking();
    };

    const handleToggleHand = () => {
      if (headTrackingEnabled) {
        stopHeadTracking();
      }
      toggleHandTracking();
    };

    // Draw facial landmarks on the compact floating preview canvas
    useEffect(() => {
      const canvas = previewCanvasRef.current;
      const video = headVideoRef.current;
      if (!canvas || !video) return;

      const ctx = canvas.getContext('2d');
      if (!ctx) return;

      const width = video.videoWidth || 320;
      const height = video.videoHeight || 240;
      if (canvas.width !== width || canvas.height !== height) {
        canvas.width = width;
        canvas.height = height;
      }

      ctx.clearRect(0, 0, width, height);
      if (!headLiveFrame?.faceDetected || !headLiveFrame.landmarks) return;

      ctx.fillStyle = 'rgba(122, 28, 56, 0.8)';
      for (let i = 0; i < headLiveFrame.landmarks.length; i += 4) {
        const pt = headLiveFrame.landmarks[i];
        ctx.beginPath();
        ctx.arc(pt.x * width, pt.y * height, 1.5, 0, Math.PI * 2);
        ctx.fill();
      }
    }, [headLiveFrame, headVideoRef]);

    useEffect(() => {
      setPageInput(String(pageNumber));
    }, [pageNumber]);

    // Auto-scroll only the thumbnail sidebar when the active page/slide changes
    useEffect(() => {
      const container = thumbnailsContainerRef.current;
      const thumb = thumbnailRefs.current.get(pageNumber);
      if (!container || !thumb) return;

      const thumbTop = thumb.offsetTop;
      const thumbBottom = thumbTop + thumb.offsetHeight;
      const viewTop = container.scrollTop;
      const viewBottom = viewTop + container.clientHeight;

      if (thumbTop >= viewTop && thumbBottom <= viewBottom) {
        return;
      }

      const prefersReducedMotion = window.matchMedia(
        '(prefers-reduced-motion: reduce)'
      ).matches;

      const targetTop =
        thumbTop < viewTop
          ? thumbTop - 12
          : thumbBottom - container.clientHeight + 12;

      container.scrollTo({
        top: Math.max(0, targetTop),
        behavior: prefersReducedMotion ? 'auto' : 'smooth',
      });
    }, [pageNumber]);

    // Measure stage width for Fit-to-Width mode
    useEffect(() => {
      const el = stageRef.current;
      if (!el) return;

      const updateWidth = () => {
        setStageWidth(Math.max(280, el.clientWidth - 48));
      };

      updateWidth();
      const observer = new ResizeObserver(updateWidth);
      observer.observe(el);
      return () => observer.disconnect();
    }, []);

    // Sync fullscreen state with browser Fullscreen API
    useEffect(() => {
      const handleFullscreenChange = () => {
        setIsFullscreen(Boolean(document.fullscreenElement));
      };
      document.addEventListener('fullscreenchange', handleFullscreenChange);
      return () => {
        document.removeEventListener('fullscreenchange', handleFullscreenChange);
      };
    }, []);

    const nextPage = useCallback(() => {
      setPageNumber((prev) => (numPages > 0 ? Math.min(prev + 1, numPages) : prev));
    }, [numPages]);

    const previousPage = useCallback(() => {
      setPageNumber((prev) => Math.max(prev - 1, 1));
    }, []);

    const goToPage = useCallback(
      (target: number) => {
        if (numPages <= 0) return;
        const clamped = Math.max(1, Math.min(Math.floor(target), numPages));
        setPageNumber(clamped);
      },
      [numPages]
    );

    const scrollUp = useCallback(() => {
      stageRef.current?.scrollBy({ top: -SCROLL_STEP, behavior: 'smooth' });
    }, []);

    const scrollDown = useCallback(() => {
      stageRef.current?.scrollBy({ top: SCROLL_STEP, behavior: 'smooth' });
    }, []);

    const zoomIn = useCallback(() => {
      setFitWidth(false);
      setZoom((prev) => Math.min(MAX_ZOOM, Number((prev + ZOOM_STEP).toFixed(2))));
    }, []);

    const zoomOut = useCallback(() => {
      setFitWidth(false);
      setZoom((prev) => Math.max(MIN_ZOOM, Number((prev - ZOOM_STEP).toFixed(2))));
    }, []);

    const toggleFullscreen = useCallback(() => {
      const el = containerRef.current;
      if (!el) return;
      if (!document.fullscreenElement) {
        el.requestFullscreen?.().catch(() => {});
      } else {
        document.exitFullscreen?.().catch(() => {});
      }
    }, []);

    useImperativeHandle(
      ref,
      () => ({
        nextPage,
        previousPage,
        goToPage,
        scrollUp,
        scrollDown,
        zoomIn,
        zoomOut,
        toggleFullscreen,
      }),
      [
        nextPage,
        previousPage,
        goToPage,
        scrollUp,
        scrollDown,
        zoomIn,
        zoomOut,
        toggleFullscreen,
      ]
    );

    // Keyboard navigation (Left/Right arrows) without interfering with inputs
    useEffect(() => {
      const handleKeyDown = (e: KeyboardEvent) => {
        const target = e.target as HTMLElement | null;
        if (
          target &&
          (target.tagName === 'INPUT' ||
            target.tagName === 'TEXTAREA' ||
            target.isContentEditable)
        ) {
          return;
        }

        if (e.key === 'ArrowRight') {
          e.preventDefault();
          nextPage();
        } else if (e.key === 'ArrowLeft') {
          e.preventDefault();
          previousPage();
        }
      };

      window.addEventListener('keydown', handleKeyDown);
      return () => window.removeEventListener('keydown', handleKeyDown);
    }, [nextPage, previousPage]);

    const handlePageSubmit = (e: React.FormEvent) => {
      e.preventDefault();
      const parsed = Number.parseInt(pageInput, 10);
      if (!Number.isNaN(parsed)) {
        goToPage(parsed);
      } else {
        setPageInput(String(pageNumber));
      }
    };

    useEffect(() => {
      return () => {
        onDocumentReadyChange?.(false);
      };
    }, [onDocumentReadyChange]);

    const handleDocumentLoadSuccess = ({ numPages: total }: { numPages: number }) => {
      setNumPages(total);
      setPageNumber(1);
      setLoadError(null);
      onDocumentReadyChange?.(true);
    };

    const handleDocumentLoadError = (err: Error) => {
      onDocumentReadyChange?.(false);
      const msg = err?.message?.toLowerCase() ?? '';
      if (msg.includes('password')) {
        setLoadError(
          'This PDF is password-protected and cannot be opened here.'
        );
      } else {
        setLoadError(
          'Unable to render this PDF. The file may be corrupted or invalid.'
        );
      }
    };

    return (
      <div className="pdf-viewer" ref={containerRef}>
        <header className="pdf-viewer__topbar">
          <div className="pdf-viewer__topbar-left">
            <button
              type="button"
              onClick={onClose}
              className="pdf-viewer__btn"
            >
              <ArrowLeft size={15} aria-hidden="true" />
              <span>Back</span>
            </button>
            <p className="pdf-viewer__filename" title={shownFilename}>
              {shownFilename}
            </p>
            {isPpt && (
              <span className="pdf-viewer__type-badge">PPTX</span>
            )}
          </div>

          <div className="pdf-viewer__topbar-right">
            <button
              type="button"
              onClick={handleToggleHead}
              disabled={numPages <= 0 || Boolean(loadError)}
              className={`pdf-viewer__btn ${
                headTrackingEnabled ? 'pdf-viewer__btn--active' : ''
              }`}
              aria-pressed={headTrackingEnabled}
              title={headError || 'Toggle hands-free head tracking'}
            >
              <span
                className={`pdf-viewer__ht-dot ${
                  headStatus === 'active'
                    ? 'pdf-viewer__ht-dot--active'
                    : headStatus === 'no_face'
                    ? 'pdf-viewer__ht-dot--warn'
                    : ''
                }`}
                aria-hidden="true"
              />
              <User size={14} aria-hidden="true" />
              <span>
                {headStatus === 'starting'
                  ? 'Starting...'
                  : headStatus === 'active'
                  ? 'Head: Active'
                  : headStatus === 'no_face'
                  ? 'Head: No face'
                  : headStatus === 'calibration_required'
                  ? 'Calibration required'
                  : headStatus === 'error'
                  ? 'Head: Error'
                  : 'Head Tracking'}
              </span>
            </button>

            {(headStatus === 'calibration_required' ||
              handStatus === 'calibration_required') && (
              <Link to="/calibration" className="pdf-viewer__btn">
                Calibrate
              </Link>
            )}

            <button
              type="button"
              onClick={handleToggleHand}
              disabled={numPages <= 0 || Boolean(loadError)}
              className={`pdf-viewer__btn ${
                handTrackingEnabled ? 'pdf-viewer__btn--active' : ''
              }`}
              aria-pressed={handTrackingEnabled}
              title={handError || 'Toggle hands-free hand tracking'}
            >
              <span
                className={`pdf-viewer__ht-dot ${
                  handStatus === 'active'
                    ? 'pdf-viewer__ht-dot--active'
                    : handStatus === 'no_hand'
                    ? 'pdf-viewer__ht-dot--warn'
                    : ''
                }`}
                aria-hidden="true"
              />
              <Hand size={14} aria-hidden="true" />
              <span>
                {handStatus === 'starting'
                  ? 'Starting...'
                  : handStatus === 'active'
                  ? 'Hand: Active'
                  : handStatus === 'no_hand'
                  ? 'Hand: No hand'
                  : handStatus === 'calibration_required'
                  ? 'Calibration required'
                  : handStatus === 'error'
                  ? 'Hand: Error'
                  : 'Hand Tracking'}
              </span>
            </button>

            {(headFeedback || handFeedback) && (
              <span className="pdf-viewer__ht-feedback" aria-live="polite">
                {headTrackingEnabled ? headFeedback : handFeedback}
              </span>
            )}

            <button
              type="button"
              onClick={toggleFullscreen}
              className="pdf-viewer__btn"
              aria-label={isFullscreen ? 'Exit full screen' : 'Enter full screen'}
            >
              {isFullscreen ? (
                <Minimize2 size={15} aria-hidden="true" />
              ) : (
                <Maximize2 size={15} aria-hidden="true" />
              )}
              <span>{isFullscreen ? 'Exit full screen' : 'Full screen'}</span>
            </button>
            <button
              type="button"
              onClick={onClose}
              className="pdf-viewer__btn pdf-viewer__btn--icon"
              aria-label="Close document"
              title="Close document"
            >
              <X size={16} aria-hidden="true" />
            </button>
          </div>
        </header>

        <div className="pdf-viewer__body">
          <Document
            file={file}
            onLoadSuccess={handleDocumentLoadSuccess}
            onLoadError={handleDocumentLoadError}
            loading={
              <div className="pdf-viewer__stage">
                <div className="pdf-viewer__state" role="status">
                  <div className="pdf-viewer__spinner" aria-hidden="true" />
                  <p className="pdf-viewer__state-title">Loading document...</p>
                  <p className="pdf-viewer__state-desc">
                    Preparing your PDF pages.
                  </p>
                </div>
              </div>
            }
            error={
              <div className="pdf-viewer__stage">
                <div className="pdf-viewer__state" role="alert">
                  <p className="pdf-viewer__state-title">
                    Could not open PDF
                  </p>
                  <p className="pdf-viewer__state-desc">
                    {loadError ||
                      'The selected file could not be rendered as a PDF.'}
                  </p>
                  <button
                    type="button"
                    onClick={onClose}
                    className="pdf-viewer__btn"
                  >
                    Return to Documents
                  </button>
                </div>
              </div>
            }
          >
            {(headTrackingEnabled || handTrackingEnabled) && (
          <aside
            className={`pdf-viewer__ht-preview ${
              isPreviewMinimized ? 'pdf-viewer__ht-preview--minimized' : ''
            }`}
            aria-label="Live tracking preview"
          >
            <div className="pdf-viewer__ht-preview-header">
              <span className="pdf-viewer__ht-preview-title">
                <span
                  className={`pdf-viewer__ht-dot ${
                    (headTrackingEnabled && headStatus === 'active') ||
                    (handTrackingEnabled && handStatus === 'active')
                      ? 'pdf-viewer__ht-dot--active'
                      : (headTrackingEnabled && headStatus === 'no_face') ||
                        (handTrackingEnabled && handStatus === 'no_hand')
                      ? 'pdf-viewer__ht-dot--warn'
                      : ''
                  }`}
                  aria-hidden="true"
                />
                <span>
                  {headTrackingEnabled
                    ? headStatus === 'starting'
                      ? 'Starting camera...'
                      : headStatus === 'no_face'
                      ? 'Face not detected'
                      : 'Head Tracking'
                    : handStatus === 'starting'
                    ? 'Starting camera...'
                    : handStatus === 'no_hand'
                    ? 'Hand not detected'
                    : 'Hand Tracking'}
                </span>
              </span>
              <div className="pdf-viewer__ht-preview-actions">
                {headTrackingEnabled && (
                  <button
                    type="button"
                    onClick={recenterNeutral}
                    disabled={!headLiveFrame?.faceDetected}
                    className="pdf-viewer__ht-mini-btn"
                    title="Look straight ahead and click to recenter neutral"
                    aria-label="Recenter neutral position"
                  >
                    <Crosshair size={13} aria-hidden="true" />
                  </button>
                )}
                <button
                  type="button"
                  onClick={() => setIsPreviewMinimized((p) => !p)}
                  className="pdf-viewer__ht-mini-btn"
                  aria-label={
                    isPreviewMinimized ? 'Expand preview' : 'Minimise preview'
                  }
                  title={
                    isPreviewMinimized ? 'Expand preview' : 'Minimise preview'
                  }
                >
                  {isPreviewMinimized ? (
                    <ChevronUp size={13} aria-hidden="true" />
                  ) : (
                    <ChevronDown size={13} aria-hidden="true" />
                  )}
                </button>
              </div>
            </div>

            <div
              className="pdf-viewer__ht-video-wrap"
              style={{ display: isPreviewMinimized ? 'none' : 'block' }}
            >
              {headTrackingEnabled ? (
                <>
                  <video
                    ref={headVideoRef}
                    className="pdf-viewer__ht-video"
                    playsInline
                    muted
                  />
                  <canvas
                    ref={previewCanvasRef}
                    className="pdf-viewer__ht-canvas"
                  />
                </>
              ) : (
                <video
                  ref={handVideoRef}
                  className="pdf-viewer__ht-video"
                  playsInline
                  muted
                />
              )}
            </div>

            {!isPreviewMinimized && headTrackingEnabled && headLiveFrame && (
              <div className="pdf-viewer__ht-telemetry">
                <div className="pdf-viewer__ht-angles">
                  <span>Y: {headLiveFrame.relativeAngles.yaw.toFixed(0)}°</span>
                  <span>P: {headLiveFrame.relativeAngles.pitch.toFixed(0)}°</span>
                  <span>R: {headLiveFrame.relativeAngles.roll.toFixed(0)}°</span>
                </div>
                {(headThresholds.turnLeft || headThresholds.turnRight) && (
                  <div className="pdf-viewer__ht-thresholds">
                    <span>
                      L: {headThresholds.turnLeft?.toFixed(0) ?? '--'}° · R:{' '}
                      {headThresholds.turnRight?.toFixed(0) ?? '--'}°
                    </span>
                  </div>
                )}
                <div className="pdf-viewer__ht-bar">
                  <div
                    className="pdf-viewer__ht-bar-fill"
                    style={{
                      width: `${Math.round(headLiveFrame.holdProgress * 100)}%`,
                    }}
                  />
                </div>
                <p className="pdf-viewer__ht-guide">
                  {!headLiveFrame.faceDetected
                    ? 'Position your face in view'
                    : headLiveFrame.gestureState === 'Waiting for return to neutral'
                    ? 'Return to neutral'
                    : headLiveFrame.gestureState === 'Cooldown'
                    ? `Cooldown (${Math.ceil(headLiveFrame.cooldownRemainingMs)}ms)`
                    : headLiveFrame.gestureState === 'Gesture candidate'
                    ? 'Hold your position...'
                    : headLiveFrame.readyForNextGesture
                    ? 'Ready for gesture'
                    : 'Waiting for neutral'}
                </p>
                {headLastGesture && (
                  <p className="pdf-viewer__ht-thresholds" style={{ margin: 0 }}>
                    <span>Last: {headLastGesture}</span>
                  </p>
                )}
              </div>
            )}

            {!isPreviewMinimized && handTrackingEnabled && (
              <div className="pdf-viewer__ht-telemetry">
                {(handThresholds.swipeLeft || handThresholds.swipeRight) && (
                  <div className="pdf-viewer__ht-thresholds">
                    <span>
                      L: {handThresholds.swipeLeft?.toFixed(2) ?? '--'} · R:{' '}
                      {handThresholds.swipeRight?.toFixed(2) ?? '--'}
                    </span>
                  </div>
                )}
                <p className="pdf-viewer__ht-guide">
                  {handStatus === 'starting'
                    ? 'Starting camera & model...'
                    : handDetected
                    ? 'Ready for swipe'
                    : 'Position one hand in view'}
                </p>
                {handLastGesture && (
                  <p className="pdf-viewer__ht-thresholds" style={{ margin: 0 }}>
                    <span>Last: {handLastGesture}</span>
                  </p>
                )}
              </div>
            )}
          </aside>
        )}

        {numPages > 0 && (
              <>
                <aside
                  ref={thumbnailsContainerRef}
                  className="pdf-viewer__thumbnails"
                  aria-label={`${unitLabel} thumbnails`}
                >
                  {Array.from({ length: numPages }, (_, idx) => {
                    const num = idx + 1;
                    const isActive = num === pageNumber;
                    return (
                      <button
                        key={num}
                        ref={(el) => {
                          if (el) {
                            thumbnailRefs.current.set(num, el);
                          } else {
                            thumbnailRefs.current.delete(num);
                          }
                        }}
                        type="button"
                        onClick={() => goToPage(num)}
                        className={`pdf-viewer__thumb ${
                          isActive ? 'pdf-viewer__thumb--active' : ''
                        }`}
                        aria-label={`Go to ${unitLabelLower} ${num}`}
                        aria-current={isActive ? 'page' : undefined}
                      >
                        <div className="pdf-viewer__thumb-canvas">
                          <Page
                            pageNumber={num}
                            width={108}
                            renderTextLayer={false}
                            renderAnnotationLayer={false}
                          />
                        </div>
                        <span className="pdf-viewer__thumb-num">{num}</span>
                      </button>
                    );
                  })}
                </aside>

                <div className="pdf-viewer__stage" ref={stageRef}>
                  <div className="pdf-viewer__page-wrapper">
                    <Page
                      pageNumber={pageNumber}
                      width={fitWidth ? stageWidth : undefined}
                      scale={fitWidth ? 1 : zoom}
                      renderTextLayer
                      renderAnnotationLayer
                    />
                  </div>
                </div>
              </>
            )}
          </Document>
        </div>

        {(headTrackingEnabled || handTrackingEnabled) && (
          <aside
            className={`pdf-viewer__ht-preview ${
              isPreviewMinimized ? 'pdf-viewer__ht-preview--minimized' : ''
            }`}
            aria-label="Live tracking preview"
          >
            <div className="pdf-viewer__ht-preview-header">
              <span className="pdf-viewer__ht-preview-title">
                <span
                  className={`pdf-viewer__ht-dot ${
                    (headTrackingEnabled && headStatus === 'active') ||
                    (handTrackingEnabled && handStatus === 'active')
                      ? 'pdf-viewer__ht-dot--active'
                      : (headTrackingEnabled && headStatus === 'no_face') ||
                        (handTrackingEnabled && handStatus === 'no_hand')
                      ? 'pdf-viewer__ht-dot--warn'
                      : ''
                  }`}
                  aria-hidden="true"
                />
                <span>
                  {headTrackingEnabled
                    ? headStatus === 'starting'
                      ? 'Starting camera...'
                      : headStatus === 'no_face'
                      ? 'Face not detected'
                      : 'Head Tracking'
                    : handStatus === 'starting'
                    ? 'Starting camera...'
                    : handStatus === 'no_hand'
                    ? 'Hand not detected'
                    : 'Hand Tracking'}
                </span>
              </span>
              <div className="pdf-viewer__ht-preview-actions">
                {headTrackingEnabled && (
                  <button
                    type="button"
                    onClick={recenterNeutral}
                    disabled={!headLiveFrame?.faceDetected}
                    className="pdf-viewer__ht-mini-btn"
                    title="Look straight ahead and click to recenter neutral"
                    aria-label="Recenter neutral position"
                  >
                    <Crosshair size={13} aria-hidden="true" />
                  </button>
                )}
                <button
                  type="button"
                  onClick={() => setIsPreviewMinimized((p) => !p)}
                  className="pdf-viewer__ht-mini-btn"
                  aria-label={
                    isPreviewMinimized ? 'Expand preview' : 'Minimise preview'
                  }
                  title={
                    isPreviewMinimized ? 'Expand preview' : 'Minimise preview'
                  }
                >
                  {isPreviewMinimized ? (
                    <ChevronUp size={13} aria-hidden="true" />
                  ) : (
                    <ChevronDown size={13} aria-hidden="true" />
                  )}
                </button>
              </div>
            </div>

            <div
              className="pdf-viewer__ht-video-wrap"
              style={{ display: isPreviewMinimized ? 'none' : 'block' }}
            >
              {headTrackingEnabled ? (
                <>
                  <video
                    ref={headVideoRef}
                    className="pdf-viewer__ht-video"
                    playsInline
                    muted
                  />
                  <canvas
                    ref={previewCanvasRef}
                    className="pdf-viewer__ht-canvas"
                  />
                </>
              ) : (
                <video
                  ref={handVideoRef}
                  className="pdf-viewer__ht-video"
                  playsInline
                  muted
                />
              )}
            </div>

            {!isPreviewMinimized && headTrackingEnabled && headLiveFrame && (
              <div className="pdf-viewer__ht-telemetry">
                <div className="pdf-viewer__ht-angles">
                  <span>Y: {headLiveFrame.relativeAngles.yaw.toFixed(0)}°</span>
                  <span>P: {headLiveFrame.relativeAngles.pitch.toFixed(0)}°</span>
                  <span>R: {headLiveFrame.relativeAngles.roll.toFixed(0)}°</span>
                </div>
                {(headThresholds.turnLeft || headThresholds.turnRight) && (
                  <div className="pdf-viewer__ht-thresholds">
                    <span>
                      L: {headThresholds.turnLeft?.toFixed(0) ?? '--'}° · R:{' '}
                      {headThresholds.turnRight?.toFixed(0) ?? '--'}°
                    </span>
                  </div>
                )}
                <div className="pdf-viewer__ht-bar">
                  <div
                    className="pdf-viewer__ht-bar-fill"
                    style={{
                      width: `${Math.round(headLiveFrame.holdProgress * 100)}%`,
                    }}
                  />
                </div>
                <p className="pdf-viewer__ht-guide">
                  {!headLiveFrame.faceDetected
                    ? 'Position your face in view'
                    : headLiveFrame.gestureState === 'Waiting for return to neutral'
                    ? 'Return to neutral'
                    : headLiveFrame.gestureState === 'Cooldown'
                    ? `Cooldown (${Math.ceil(headLiveFrame.cooldownRemainingMs)}ms)`
                    : headLiveFrame.gestureState === 'Gesture candidate'
                    ? 'Hold your position...'
                    : headLiveFrame.readyForNextGesture
                    ? 'Ready for gesture'
                    : 'Waiting for neutral'}
                </p>
                {headLastGesture && (
                  <p className="pdf-viewer__ht-thresholds" style={{ margin: 0 }}>
                    <span>Last: {headLastGesture}</span>
                  </p>
                )}
              </div>
            )}

            {!isPreviewMinimized && handTrackingEnabled && (
              <div className="pdf-viewer__ht-telemetry">
                {(handThresholds.swipeLeft || handThresholds.swipeRight) && (
                  <div className="pdf-viewer__ht-thresholds">
                    <span>
                      L: {handThresholds.swipeLeft?.toFixed(2) ?? '--'} · R:{' '}
                      {handThresholds.swipeRight?.toFixed(2) ?? '--'}
                    </span>
                  </div>
                )}
                <p className="pdf-viewer__ht-guide">
                  {handStatus === 'starting'
                    ? 'Starting camera & model...'
                    : handDetected
                    ? 'Ready for swipe'
                    : 'Position one hand in view'}
                </p>
                {handLastGesture && (
                  <p className="pdf-viewer__ht-thresholds" style={{ margin: 0 }}>
                    <span>Last: {handLastGesture}</span>
                  </p>
                )}
              </div>
            )}
          </aside>
        )}

        {numPages > 0 && (
          <footer className="pdf-viewer__toolbar">
            <div className="pdf-viewer__nav-group">
              <button
                type="button"
                onClick={previousPage}
                disabled={pageNumber <= 1}
                className="pdf-viewer__btn pdf-viewer__btn--icon"
                aria-label={`Previous ${unitLabelLower}`}
              >
                <ChevronLeft size={16} aria-hidden="true" />
              </button>

              <form onSubmit={handlePageSubmit} className="pdf-viewer__page-form">
                {isPpt && <span>Slide</span>}
                <input
                  type="text"
                  inputMode="numeric"
                  value={pageInput}
                  onChange={(e) => setPageInput(e.target.value)}
                  onBlur={handlePageSubmit}
                  className="pdf-viewer__page-input"
                  aria-label={`Current ${unitLabelLower} number`}
                />
                <span>{isPpt ? `of ${numPages}` : `/ ${numPages}`}</span>
              </form>

              <button
                type="button"
                onClick={nextPage}
                disabled={pageNumber >= numPages}
                className="pdf-viewer__btn pdf-viewer__btn--icon"
                aria-label={`Next ${unitLabelLower}`}
              >
                <ChevronRight size={16} aria-hidden="true" />
              </button>
            </div>

            <div className="pdf-viewer__zoom-group">
              <button
                type="button"
                onClick={zoomOut}
                disabled={!fitWidth && zoom <= MIN_ZOOM}
                className="pdf-viewer__btn pdf-viewer__btn--icon"
                aria-label="Zoom out"
              >
                <ZoomOut size={15} aria-hidden="true" />
              </button>

              <span className="pdf-viewer__zoom-label">
                {fitWidth ? 'Fit' : `${Math.round(zoom * 100)}%`}
              </span>

              <button
                type="button"
                onClick={zoomIn}
                disabled={!fitWidth && zoom >= MAX_ZOOM}
                className="pdf-viewer__btn pdf-viewer__btn--icon"
                aria-label="Zoom in"
              >
                <ZoomIn size={15} aria-hidden="true" />
              </button>

              <button
                type="button"
                onClick={() => setFitWidth((prev) => !prev)}
                className={`pdf-viewer__btn ${
                  fitWidth ? 'pdf-viewer__btn--active' : ''
                }`}
              >
                Fit to width
              </button>

              {import.meta.env.DEV && (
                <>
                  <button
                    type="button"
                    onClick={() =>
                      void interactionEngine.dispatch(
                        isPpt
                          ? { module: 'ppt', action: 'previous_slide', source: 'manual' }
                          : { module: 'pdf', action: 'previous_page', source: 'manual' }
                      )
                    }
                    className="pdf-viewer__btn"
                    title="Dev: dispatch previous via InteractionEngine"
                  >
                    {isPpt ? 'Test Prev Slide' : 'Test Prev Page'}
                  </button>
                  <button
                    type="button"
                    onClick={() =>
                      void interactionEngine.dispatch(
                        isPpt
                          ? { module: 'ppt', action: 'next_slide', source: 'manual' }
                          : { module: 'pdf', action: 'next_page', source: 'manual' }
                      )
                    }
                    className="pdf-viewer__btn"
                    title="Dev: dispatch next via InteractionEngine"
                  >
                    {isPpt ? 'Test Next Slide' : 'Test Next Page'}
                  </button>
                </>
              )}
            </div>
          </footer>
        )}
      </div>
    );
  }
);

PdfViewer.displayName = 'PdfViewer';

export default PdfViewer;
