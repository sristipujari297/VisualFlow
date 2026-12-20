import React, {
  forwardRef,
  useCallback,
  useEffect,
  useImperativeHandle,
  useLayoutEffect,
  useRef,
  useState,
} from 'react';
import { Document, Page, pdfjs } from 'react-pdf';
import {
  ArrowLeft,
  ChevronLeft,
  ChevronRight,
  Maximize2,
  Minimize2,
  X,
  ZoomIn,
  ZoomOut,
} from 'lucide-react';
import 'react-pdf/dist/Page/AnnotationLayer.css';
import 'react-pdf/dist/Page/TextLayer.css';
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
  readonly state: { pageNumber: number; numPages: number; zoom: number; fitWidth: boolean; file: File };
  readonly container: HTMLDivElement | null;
  readonly stage: HTMLDivElement | null;
  nextPage: () => void;
  previousPage: () => void;
  goToPage: (page: number) => void;
  scrollUp: () => void;
  scrollDown: () => void;
  zoomIn: () => void;
  zoomOut: () => void;
  toggleFullscreen: () => Promise<void>;
}

interface PdfViewerProps {
  file: File;
  onClose: () => void;
  documentType?: 'pdf' | 'ppt';
  displayName?: string;
}

export const PdfViewer = forwardRef<PdfViewerHandle, PdfViewerProps>(
  ({ file, onClose, documentType = 'pdf', displayName }, ref) => {
    const isPpt = documentType === 'ppt';
    const unitLabel = isPpt ? 'Slide' : 'Page';
    const unitLabelLower = isPpt ? 'slide' : 'page';
    const shownFilename = displayName || file.name;
    const containerRef = useRef<HTMLDivElement>(null);
    const stageRef = useRef<HTMLDivElement>(null);

    const [numPages, setNumPages] = useState<number>(0);
    const [pageNumber, setPageNumber] = useState<number>(1);
    const [pageInput, setPageInput] = useState<string>('1');
    const [zoom, setZoom] = useState<number>(1);
    const [fitWidth, setFitWidth] = useState<boolean>(false);
    const [stageWidth, setStageWidth] = useState<number>(720);
    const [isFullscreen, setIsFullscreen] = useState<boolean>(false);
    const [loadError, setLoadError] = useState<string | null>(null);

    // The stage persists while React PDF renders the next page asynchronously.
    useLayoutEffect(() => {
      stageRef.current?.scrollTo({ top: 0, behavior: 'instant' });
    }, [pageNumber]);

    useEffect(() => {
      setPageInput(String(pageNumber));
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

    const toggleFullscreen = useCallback(async () => {
      const el = containerRef.current;
      if (!el) return;
      if (!document.fullscreenElement) await el.requestFullscreen();
      else if (document.fullscreenElement === el) await document.exitFullscreen();
    }, []);

    useImperativeHandle(
      ref,
      () => ({
        state: { pageNumber, numPages: loadError ? 0 : numPages, zoom, fitWidth, file },
        get container() { return containerRef.current; },
        get stage() { return stageRef.current; },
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
        pageNumber, numPages, zoom, fitWidth, file, loadError,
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

    const handleDocumentLoadSuccess = ({ numPages: total }: { numPages: number }) => {
      setNumPages(total);
      setPageNumber(1);
      setLoadError(null);
    };

    const handleDocumentLoadError = (err: Error) => {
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
              onClick={() => void toggleFullscreen().catch(() => {})}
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
            {numPages > 0 && (
              <>
                <aside
                  className="pdf-viewer__thumbnails"
                  aria-label={`${unitLabel} thumbnails`}
                >
                  {Array.from({ length: numPages }, (_, idx) => {
                    const num = idx + 1;
                    const isActive = num === pageNumber;
                    return (
                      <button
                        key={num}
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
            </div>
          </footer>
        )}
      </div>
    );
  }
);

PdfViewer.displayName = 'PdfViewer';

export default PdfViewer;
