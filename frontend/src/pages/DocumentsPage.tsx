import React, { useEffect, useRef, useState } from 'react';
import {
  Eye,
  FileText,
  Presentation,
  RefreshCw,
  Trash2,
  UploadCloud,
} from 'lucide-react';
import PdfViewer from '../components/documents/PdfViewer';
import type { PdfViewerHandle } from '../components/documents/PdfViewer';
import AccountDropdown from '../components/common/AccountDropdown';
import { interactionEngine } from '../interaction/InteractionEngine';
import { convertPptxToPdf } from '../services/documentConversionService';
import './DocumentsPage.css';

const ACCEPTED_EXTENSIONS = ['.pdf', '.pptx'] as const;

function formatFileSize(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
}

function getFileTypeLabel(fileName: string): string {
  const lower = fileName.toLowerCase();
  if (lower.endsWith('.pdf')) return 'PDF Document';
  if (lower.endsWith('.pptx')) return 'PowerPoint Presentation';
  return 'Document';
}

function isSupportedDocument(file: File): boolean {
  const lower = file.name.toLowerCase();
  return ACCEPTED_EXTENSIONS.some((ext) => lower.endsWith(ext));
}

interface DocumentsPageProps {
  onViewerOpenChange?: (isOpen: boolean) => void;
}

export default function DocumentsPage({
  onViewerOpenChange,
}: DocumentsPageProps) {
  const fileInputRef = useRef<HTMLInputElement>(null);
  const viewerRef = useRef<PdfViewerHandle>(null);
  const abortControllerRef = useRef<AbortController | null>(null);
  const [selectedFile, setSelectedFile] = useState<File | null>(null);
  const [convertedPdfFile, setConvertedPdfFile] = useState<File | null>(null);
  const [isViewerOpen, setIsViewerOpen] = useState(false);
  const [isViewerReady, setIsViewerReady] = useState(false);
  const [isConverting, setIsConverting] = useState(false);
  const [conversionError, setConversionError] = useState<string | null>(null);
  const [isDragging, setIsDragging] = useState(false);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);

  useEffect(() => {
    onViewerOpenChange?.(isViewerOpen);
  }, [isViewerOpen, onViewerOpenChange]);

  useEffect(() => {
    return () => {
      onViewerOpenChange?.(false);
      abortControllerRef.current?.abort();
    };
  }, [onViewerOpenChange]);

  const handleFile = (file: File | undefined) => {
    if (!file) return;

    if (!isSupportedDocument(file)) {
      setErrorMessage(
        `Unsupported file format "${file.name}". Please select a PDF (.pdf) or PowerPoint (.pptx) file.`
      );
      return;
    }

    setErrorMessage(null);
    setConversionError(null);
    setConvertedPdfFile(null);
    setSelectedFile(file);
  };

  const handleInputChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    handleFile(file);
    // Allow re-selecting the same file after removal
    e.target.value = '';
  };

  const handleDragOver = (e: React.DragEvent<HTMLDivElement>) => {
    e.preventDefault();
    if (!isDragging) {
      setIsDragging(true);
    }
  };

  const handleDragLeave = (e: React.DragEvent<HTMLDivElement>) => {
    e.preventDefault();
    setIsDragging(false);
  };

  const handleDrop = (e: React.DragEvent<HTMLDivElement>) => {
    e.preventDefault();
    setIsDragging(false);
    const file = e.dataTransfer.files?.[0];
    handleFile(file);
  };

  const handleBrowseClick = () => {
    fileInputRef.current?.click();
  };

  const handleRemoveFile = () => {
    abortControllerRef.current?.abort();
    abortControllerRef.current = null;
    setIsConverting(false);
    setConversionError(null);
    setIsViewerOpen(false);
    setConvertedPdfFile(null);
    setSelectedFile(null);
    setErrorMessage(null);
  };

  const isPdf = selectedFile?.name.toLowerCase().endsWith('.pdf') ?? false;
  const isPptx = selectedFile?.name.toLowerCase().endsWith('.pptx') ?? false;

  useEffect(() => {
    if (!isViewerOpen || !isViewerReady || (!isPdf && !isPptx)) {
      return;
    }

    const activeModule = isPptx ? 'ppt' : 'pdf';
    interactionEngine.setActiveModule(activeModule);

    const unregister = interactionEngine.registerHandler(
      activeModule,
      (command) => {
        const viewer = viewerRef.current;
        if (!viewer) return;

        if (command.module === 'pdf') {
          if (command.action === 'next_page') viewer.nextPage();
          else if (command.action === 'previous_page') viewer.previousPage();
        } else if (command.module === 'ppt') {
          if (command.action === 'next_slide') viewer.nextPage();
          else if (command.action === 'previous_slide') viewer.previousPage();
        }
      }
    );

    return () => {
      unregister();
      interactionEngine.setActiveModule(null);
    };
  }, [isViewerOpen, isViewerReady, isPdf, isPptx]);

  const handleOpenDocument = async () => {
    if (!selectedFile || isConverting) return;

    if (isPdf) {
      setIsViewerOpen(true);
      return;
    }

    if (isPptx) {
      if (convertedPdfFile) {
        setIsViewerOpen(true);
        return;
      }

      abortControllerRef.current?.abort();
      const controller = new AbortController();
      abortControllerRef.current = controller;

      setConversionError(null);
      setIsConverting(true);

      try {
        const pdfFile = await convertPptxToPdf(selectedFile, controller.signal);
        if (controller.signal.aborted) return;
        setConvertedPdfFile(pdfFile);
        setIsViewerOpen(true);
      } catch (err) {
        if (err instanceof DOMException && err.name === 'AbortError') {
          return;
        }
        const message =
          err instanceof Error && err.message
            ? err.message
            : 'Unable to convert this presentation. Please try again.';
        setConversionError(message);
      } finally {
        if (abortControllerRef.current === controller) {
          abortControllerRef.current = null;
        }
        setIsConverting(false);
      }
    }
  };

  const handleCancelConversion = () => {
    abortControllerRef.current?.abort();
    abortControllerRef.current = null;
    setIsConverting(false);
    setConversionError(null);
  };

  if (isViewerOpen && selectedFile) {
    if (isPdf) {
      return (
        <PdfViewer
          ref={viewerRef}
          file={selectedFile}
          documentType="pdf"
          onDocumentReadyChange={setIsViewerReady}
          onClose={() => {
            setIsViewerReady(false);
            setIsViewerOpen(false);
          }}
        />
      );
    }

    if (isPptx && convertedPdfFile) {
      return (
        <PdfViewer
          ref={viewerRef}
          file={convertedPdfFile}
          documentType="ppt"
          displayName={selectedFile.name}
          onDocumentReadyChange={setIsViewerReady}
          onClose={() => {
            setIsViewerReady(false);
            setIsViewerOpen(false);
          }}
        />
      );
    }
  }

  if (isConverting && selectedFile) {
    return (
      <main className="documents-page" aria-live="polite" aria-busy="true">
        <div className="documents-conversion-card">
          <div className="documents-conversion-spinner" aria-hidden="true" />
          <h1 className="documents-conversion-title">
            Converting your presentation...
          </h1>
          <p className="documents-conversion-subtitle">
            Preparing your slides for viewing.
          </p>
          <p className="documents-conversion-filename">{selectedFile.name}</p>
          <button
            type="button"
            onClick={handleCancelConversion}
            className="documents-file-btn"
          >
            Cancel
          </button>
        </div>
      </main>
    );
  }

  return (
    <main className="documents-page" aria-labelledby="documents-heading">
      <header className="documents-header" style={{ display: 'flex', alignItems: 'flex-start', justifyContent: 'space-between', gap: '1rem', flexWrap: 'wrap' }}>
        <div>
          <h1 id="documents-heading" className="documents-header__title">
            Documents
          </h1>
          <p className="documents-header__subtitle">
            Read and present. Without lifting a finger.
          </p>
        </div>
        <AccountDropdown />
      </header>

      <div
        className={`documents-dropzone ${
          isDragging ? 'documents-dropzone--active' : ''
        }`}
        onDragOver={handleDragOver}
        onDragLeave={handleDragLeave}
        onDrop={handleDrop}
      >
        <input
          ref={fileInputRef}
          type="file"
          accept=".pdf,.pptx"
          onChange={handleInputChange}
          className="documents-dropzone__input"
          aria-label="Upload PDF or PowerPoint document"
        />

        <div className="documents-dropzone__icon" aria-hidden="true">
          <UploadCloud size={26} strokeWidth={1.75} />
        </div>

        <p className="documents-dropzone__title">Drag and drop your document</p>
        <p className="documents-dropzone__formats">
          Supported formats: PDF (.pdf) and PowerPoint (.pptx)
        </p>

        <button
          type="button"
          onClick={handleBrowseClick}
          className="documents-browse-btn"
        >
          Browse files
        </button>
      </div>

      {errorMessage && (
        <p className="documents-error" role="alert">
          {errorMessage}
        </p>
      )}

      {selectedFile && (
        <section
          className="documents-file-card"
          aria-label="Selected document"
        >
          <div className="documents-file-card__info">
            <div className="documents-file-card__icon" aria-hidden="true">
              {selectedFile.name.toLowerCase().endsWith('.pptx') ? (
                <Presentation size={20} strokeWidth={1.8} />
              ) : (
                <FileText size={20} strokeWidth={1.8} />
              )}
            </div>
            <div className="documents-file-card__meta">
              <p className="documents-file-card__name">{selectedFile.name}</p>
              <p className="documents-file-card__details">
                {getFileTypeLabel(selectedFile.name)} ·{' '}
                {formatFileSize(selectedFile.size)}
              </p>
            </div>
          </div>

          <div className="documents-file-card__actions">
            {(isPdf || isPptx) && (
              <button
                type="button"
                onClick={handleOpenDocument}
                disabled={isConverting}
                className="documents-file-btn documents-file-btn--primary"
              >
                <Eye size={14} strokeWidth={1.8} aria-hidden="true" />
                <span>Open document</span>
              </button>
            )}
            <button
              type="button"
              onClick={handleBrowseClick}
              className="documents-file-btn"
            >
              <RefreshCw size={14} strokeWidth={1.8} aria-hidden="true" />
              <span>Replace</span>
            </button>
            <button
              type="button"
              onClick={handleRemoveFile}
              className="documents-file-btn documents-file-btn--remove"
            >
              <Trash2 size={14} strokeWidth={1.8} aria-hidden="true" />
              <span>Remove</span>
            </button>
          </div>
        </section>
      )}

      {conversionError && (
        <div className="documents-conversion-error" role="alert">
          <p className="documents-conversion-error__msg">{conversionError}</p>
          <div className="documents-conversion-error__actions">
            <button
              type="button"
              onClick={handleOpenDocument}
              className="documents-file-btn documents-file-btn--primary"
            >
              Retry
            </button>
            <button
              type="button"
              onClick={() => setConversionError(null)}
              className="documents-file-btn"
            >
              Back
            </button>
          </div>
        </div>
      )}

      <section
        className="documents-info-grid"
        aria-label="Document capabilities"
      >
        <article className="documents-info-card documents-info-card--pdf">
          <div className="documents-info-card__icon" aria-hidden="true">
            <FileText size={20} strokeWidth={1.8} />
          </div>
          <div>
            <h2 className="documents-info-card__title">PDF Reader</h2>
            <p className="documents-info-card__desc">
              Scroll through pages, jump between sections, and zoom comfortably
              using natural head movements, hand gestures, or voice commands.
            </p>
          </div>
        </article>

        <article className="documents-info-card documents-info-card--ppt">
          <div className="documents-info-card__icon" aria-hidden="true">
            <Presentation size={20} strokeWidth={1.8} />
          </div>
          <div>
            <h2 className="documents-info-card__title">Presentations</h2>
            <p className="documents-info-card__desc">
              Advance slides, revisit previous points, and deliver PowerPoint
              presentations hands-free with effortless multimodal control.
            </p>
          </div>
        </article>
      </section>
    </main>
  );
}
