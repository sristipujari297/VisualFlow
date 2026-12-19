export type CameraStatus = 'idle' | 'loading' | 'active' | 'denied' | 'error';

export interface CameraStreamOptions {
  width?: number;
  height?: number;
  facingMode?: 'user' | 'environment';
}

export class CameraAccessError extends Error {
  public readonly status: 'denied' | 'error';

  constructor(message: string, status: 'denied' | 'error') {
    super(message);
    this.name = 'CameraAccessError';
    this.status = status;
  }
}

const METADATA_TIMEOUT_MS = 6000;
const FIRST_FRAME_TIMEOUT_MS = 5000;

// Serialize hardware getUserMedia requests so React StrictMode double-mounts
// never lock or race the physical webcam simultaneously.
let pendingHardwareLock: Promise<unknown> = Promise.resolve();

function classifyMediaError(err: unknown): CameraAccessError {
  if (err instanceof CameraAccessError) {
    return err;
  }

  const domError = err as DOMException | Error | undefined;
  const errName = domError && 'name' in domError ? domError.name : '';

  if (
    errName === 'NotAllowedError' ||
    errName === 'PermissionDeniedError' ||
    errName === 'SecurityError'
  ) {
    return new CameraAccessError(
      'Camera permission was denied. Please allow webcam access.',
      'denied'
    );
  }

  if (errName === 'NotFoundError' || errName === 'DevicesNotFoundError') {
    return new CameraAccessError('No webcam device was found.', 'error');
  }

  if (errName === 'NotReadableError' || errName === 'TrackStartError') {
    return new CameraAccessError(
      'Webcam is currently in use by another application.',
      'error'
    );
  }

  return new CameraAccessError(
    domError?.message || 'Unable to start webcam stream.',
    'error'
  );
}

export async function requestCameraStream(
  options: CameraStreamOptions = {}
): Promise<MediaStream> {
  if (typeof navigator === 'undefined' || !navigator.mediaDevices?.getUserMedia) {
    throw new CameraAccessError(
      'Webcam access is not supported in this browser.',
      'error'
    );
  }

  const { width = 640, height = 480, facingMode = 'user' } = options;

  const acquire = async (): Promise<MediaStream> => {
    try {
      let stream: MediaStream;
      try {
        stream = await navigator.mediaDevices.getUserMedia({
          video: {
            facingMode: { ideal: facingMode },
            width: { ideal: width },
            height: { ideal: height },
          },
          audio: false,
        });
      } catch (constraintErr) {
        const name =
          constraintErr && typeof constraintErr === 'object' && 'name' in constraintErr
            ? String((constraintErr as DOMException).name)
            : '';
        if (name === 'OverconstrainedError' || name === 'ConstraintNotSatisfiedError') {
          stream = await navigator.mediaDevices.getUserMedia({
            video: true,
            audio: false,
          });
        } else {
          throw constraintErr;
        }
      }

      const videoTracks = stream.getVideoTracks();
      const liveTrack = videoTracks.find((t) => t.readyState === 'live');
      if (!liveTrack) {
        stream.getTracks().forEach((t) => t.stop());
        throw new CameraAccessError(
          'Webcam stream opened without an active video track.',
          'error'
        );
      }
      liveTrack.enabled = true;

      return stream;
    } catch (err) {
      throw classifyMediaError(err);
    }
  };

  const next = pendingHardwareLock.then(acquire, acquire);
  pendingHardwareLock = next.then(
    () => undefined,
    () => undefined
  );
  return next;
}

function waitForVideoMetadata(
  videoElement: HTMLVideoElement,
  signal?: AbortSignal
): Promise<void> {
  return new Promise<void>((resolve, reject) => {
    if (signal?.aborted) {
      reject(new DOMException('Aborted', 'AbortError'));
      return;
    }

    if (
      videoElement.readyState >= HTMLMediaElement.HAVE_METADATA &&
      videoElement.videoWidth > 0 &&
      videoElement.videoHeight > 0
    ) {
      resolve();
      return;
    }

    const timer = window.setTimeout(() => {
      cleanup();
      reject(
        new CameraAccessError(
          'Timed out waiting for webcam video metadata.',
          'error'
        )
      );
    }, METADATA_TIMEOUT_MS);

    const handleLoaded = () => {
      cleanup();
      resolve();
    };

    const handleError = () => {
      cleanup();
      reject(
        new CameraAccessError('Video element failed to load webcam stream.', 'error')
      );
    };

    const handleAbort = () => {
      cleanup();
      reject(new DOMException('Aborted', 'AbortError'));
    };

    const cleanup = () => {
      window.clearTimeout(timer);
      videoElement.removeEventListener('loadedmetadata', handleLoaded);
      videoElement.removeEventListener('loadeddata', handleLoaded);
      videoElement.removeEventListener('canplay', handleLoaded);
      videoElement.removeEventListener('error', handleError);
      signal?.removeEventListener('abort', handleAbort);
    };

    videoElement.addEventListener('loadedmetadata', handleLoaded);
    videoElement.addEventListener('loadeddata', handleLoaded);
    videoElement.addEventListener('canplay', handleLoaded);
    videoElement.addEventListener('error', handleError);
    signal?.addEventListener('abort', handleAbort, { once: true });
  });
}

function waitForFirstRenderedFrame(
  videoElement: HTMLVideoElement,
  signal?: AbortSignal
): Promise<void> {
  return new Promise<void>((resolve, reject) => {
    if (signal?.aborted) {
      reject(new DOMException('Aborted', 'AbortError'));
      return;
    }

    const hasDimensionsAndData = () =>
      !videoElement.paused &&
      videoElement.readyState >= HTMLMediaElement.HAVE_CURRENT_DATA &&
      videoElement.videoWidth > 0 &&
      videoElement.videoHeight > 0;

    let rafId: number | null = null;
    const startTime = performance.now();

    const cleanup = () => {
      if (rafId !== null) {
        window.cancelAnimationFrame(rafId);
        rafId = null;
      }
      signal?.removeEventListener('abort', handleAbort);
    };

    const handleAbort = () => {
      cleanup();
      reject(new DOMException('Aborted', 'AbortError'));
    };

    signal?.addEventListener('abort', handleAbort, { once: true });

    // Use requestVideoFrameCallback when supported to confirm an actual decoded frame
    const videoWithRVFC = videoElement as HTMLVideoElement & {
      requestVideoFrameCallback?: (cb: () => void) => number;
    };

    if (typeof videoWithRVFC.requestVideoFrameCallback === 'function') {
      const timeoutId = window.setTimeout(() => {
        cleanup();
        if (hasDimensionsAndData()) {
          resolve();
        } else {
          reject(
            new CameraAccessError(
              'Webcam started, but no video frames are rendering.',
              'error'
            )
          );
        }
      }, FIRST_FRAME_TIMEOUT_MS);

      videoWithRVFC.requestVideoFrameCallback(() => {
        window.clearTimeout(timeoutId);
        cleanup();
        if (videoElement.videoWidth > 0 && videoElement.videoHeight > 0) {
          resolve();
        } else {
          reject(
            new CameraAccessError(
              'Webcam frame received with zero dimensions.',
              'error'
            )
          );
        }
      });
      return;
    }

    const pollFrame = () => {
      if (signal?.aborted) {
        return;
      }
      if (hasDimensionsAndData()) {
        cleanup();
        resolve();
        return;
      }
      if (performance.now() - startTime >= FIRST_FRAME_TIMEOUT_MS) {
        cleanup();
        reject(
          new CameraAccessError(
            'Webcam started, but no video frames are rendering.',
            'error'
          )
        );
        return;
      }
      rafId = window.requestAnimationFrame(pollFrame);
    };

    pollFrame();
  });
}

export async function attachStreamToVideo(
  videoElement: HTMLVideoElement,
  stream: MediaStream,
  signal?: AbortSignal
): Promise<void> {
  if (signal?.aborted) {
    throw new DOMException('Aborted', 'AbortError');
  }

  videoElement.muted = true;
  videoElement.defaultMuted = true;
  videoElement.playsInline = true;
  videoElement.autoplay = true;
  videoElement.setAttribute('muted', '');
  videoElement.setAttribute('playsinline', 'true');
  videoElement.setAttribute('autoplay', 'true');

  if (videoElement.srcObject !== stream) {
    videoElement.srcObject = stream;
  }

  await waitForVideoMetadata(videoElement, signal);

  if (signal?.aborted) {
    throw new DOMException('Aborted', 'AbortError');
  }

  try {
    await videoElement.play();
  } catch (playErr) {
    throw classifyMediaError(playErr);
  }

  await waitForFirstRenderedFrame(videoElement, signal);
}

export async function startCameraStream(
  videoElement: HTMLVideoElement,
  options: CameraStreamOptions = {},
  signal?: AbortSignal
): Promise<MediaStream> {
  const stream = await requestCameraStream(options);

  if (signal?.aborted) {
    stopCameraStream(stream);
    throw new DOMException('Aborted', 'AbortError');
  }

  try {
    await attachStreamToVideo(videoElement, stream, signal);
    return stream;
  } catch (err) {
    stopCameraStream(stream, videoElement);
    throw err;
  }
}

export function stopCameraStream(
  stream: MediaStream | null,
  videoElement?: HTMLVideoElement | null
): void {
  if (stream) {
    stream.getTracks().forEach((track) => {
      track.stop();
    });
  }

  // Only detach videoElement.srcObject if it still points to this exact stream
  // (prevents a cancelled StrictMode mount from wiping out the active stream!)
  if (videoElement && (!stream || videoElement.srcObject === stream)) {
    videoElement.pause();
    videoElement.srcObject = null;
  }
}
