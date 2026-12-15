import { useCallback, useEffect, useRef, useState } from 'react';
import {
  CameraAccessError,
  CameraStatus,
  CameraStreamOptions,
  startCameraStream,
  stopCameraStream,
} from '../services/cameraService';

export interface UseCameraResult {
  videoRef: React.RefObject<HTMLVideoElement>;
  status: CameraStatus;
  isCameraOn: boolean;
  isVideoReady: boolean;
  error: string | null;
  retryCamera: () => void;
}

export function useCamera(
  options?: CameraStreamOptions & { enabled?: boolean }
): UseCameraResult {
  const enabled = options?.enabled ?? true;
  const videoRef = useRef<HTMLVideoElement>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const [status, setStatus] = useState<CameraStatus>('loading');
  const [isVideoReady, setIsVideoReady] = useState<boolean>(false);
  const [error, setError] = useState<string | null>(null);
  const [attempt, setAttempt] = useState<number>(0);

  const width = options?.width ?? 640;
  const height = options?.height ?? 480;
  const facingMode = options?.facingMode ?? 'user';

  const retryCamera = useCallback(() => {
    setAttempt((prev) => prev + 1);
  }, []);

  useEffect(() => {
    if (!enabled) {
      setStatus('idle');
      setIsVideoReady(false);
      return;
    }

    const videoEl = videoRef.current;
    if (!videoEl) {
      setStatus('error');
      setIsVideoReady(false);
      setError('Video element is not mounted.');
      return;
    }

    const abortController = new AbortController();
    const { signal } = abortController;

    setStatus('loading');
    setIsVideoReady(false);
    setError(null);

    let activeTrack: MediaStreamTrack | null = null;

    const handleTrackEnded = () => {
      if (signal.aborted) return;
      setIsVideoReady(false);
      setStatus('error');
      setError('Webcam stream disconnected.');
    };

    void (async () => {
      try {
        const stream = await startCameraStream(
          videoEl,
          { width, height, facingMode },
          signal
        );

        if (signal.aborted) {
          stopCameraStream(stream, videoEl);
          return;
        }

        // Verify the stream is genuinely attached and rendering non-zero dimensions
        if (
          videoEl.srcObject !== stream ||
          videoEl.paused ||
          videoEl.videoWidth === 0 ||
          videoEl.videoHeight === 0
        ) {
          stopCameraStream(stream, videoEl);
          throw new CameraAccessError(
            'Webcam stream failed to render video frames.',
            'error'
          );
        }

        streamRef.current = stream;
        activeTrack = stream.getVideoTracks()[0] ?? null;
        activeTrack?.addEventListener('ended', handleTrackEnded);

        setIsVideoReady(true);
        setStatus('active');
      } catch (err) {
        if (signal.aborted) {
          return;
        }
        if (err instanceof DOMException && err.name === 'AbortError') {
          return;
        }

        setIsVideoReady(false);
        if (err instanceof CameraAccessError) {
          setStatus(err.status);
          setError(err.message);
        } else {
          setStatus('error');
          setError(
            err instanceof Error ? err.message : 'Failed to access webcam.'
          );
        }
      }
    })();

    return () => {
      abortController.abort();
      activeTrack?.removeEventListener('ended', handleTrackEnded);
      const streamToStop = streamRef.current;
      streamRef.current = null;
      if (streamToStop) {
        stopCameraStream(streamToStop, videoEl);
      }
    };
  }, [enabled, width, height, facingMode, attempt]);

  const isCameraOn = status === 'active' && isVideoReady;

  return {
    videoRef,
    status,
    isCameraOn,
    isVideoReady,
    error,
    retryCamera,
  };
}

export default useCamera;
