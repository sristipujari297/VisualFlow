import type { FaceLandmarker } from '@mediapipe/tasks-vision';
import {
  createHeadFaceLandmarker,
  extractHeadAnglesFromMatrix,
} from './FaceLandmarker';
import { HeadMovementDetector } from './HeadMovementDetector';
import type {
  GestureRecognitionConfig,
  HeadAngles,
  HeadTrackingFrame,
} from './HeadTypes';

const ZERO_ANGLES: HeadAngles = { yaw: 0, pitch: 0, roll: 0 };

export class HeadTracker {
  private landmarker: FaceLandmarker | null = null;
  private stream: MediaStream | null = null;
  private rafId: number | null = null;
  private videoEl: HTMLVideoElement | null = null;
  private detector = new HeadMovementDetector();

  private isRunning = false;
  private isProcessingFrame = false;
  private lastVideoTime = -1;

  private neutralOffset: HeadAngles = { ...ZERO_ANGLES };
  private latestRawAngles: HeadAngles | null = null;

  async start(
    videoElement: HTMLVideoElement,
    onFrame: (frame: HeadTrackingFrame) => void,
    onError: (message: string) => void
  ): Promise<void> {
    if (this.isRunning) return;

    if (!navigator.mediaDevices?.getUserMedia) {
      onError('Camera access is not supported in this browser.');
      return;
    }

    try {
      this.stream = await navigator.mediaDevices.getUserMedia({
        video: {
          facingMode: 'user',
          width: { ideal: 640 },
          height: { ideal: 480 },
        },
        audio: false,
      });
    } catch (err) {
      const name = err instanceof DOMException ? err.name : '';
      if (name === 'NotAllowedError' || name === 'PermissionDeniedError') {
        onError('Camera permission was denied. Please allow camera access.');
      } else if (name === 'NotFoundError' || name === 'DevicesNotFoundError') {
        onError('No camera was found on this device.');
      } else {
        onError('Unable to access the camera.');
      }
      return;
    }

    this.videoEl = videoElement;
    videoElement.srcObject = this.stream;

    try {
      await videoElement.play();
    } catch {
      this.stop();
      onError('Unable to start the webcam preview.');
      return;
    }

    try {
      if (!this.landmarker) {
        this.landmarker = await createHeadFaceLandmarker();
      }
    } catch {
      this.stop();
      onError('Failed to load the MediaPipe Face Landmarker model.');
      return;
    }

    this.isRunning = true;
    this.lastVideoTime = -1;
    this.detector.reset();

    const loop = () => {
      if (!this.isRunning || !this.videoEl || !this.landmarker) return;

      if (
        !this.isProcessingFrame &&
        this.videoEl.readyState >= 2 &&
        this.videoEl.currentTime !== this.lastVideoTime
      ) {
        this.isProcessingFrame = true;
        this.lastVideoTime = this.videoEl.currentTime;

        const nowMs = performance.now();
        const result = this.landmarker.detectForVideo(this.videoEl, nowMs);
        const matrix = result.facialTransformationMatrixes?.[0]?.data;
        const landmarks = result.faceLandmarks?.[0] ?? null;

        if (matrix && landmarks) {
          const rawAngles = extractHeadAnglesFromMatrix(matrix);
          this.latestRawAngles = rawAngles;

          const relativeAngles: HeadAngles = {
            yaw: rawAngles.yaw - this.neutralOffset.yaw,
            pitch: rawAngles.pitch - this.neutralOffset.pitch,
            roll: rawAngles.roll - this.neutralOffset.roll,
          };

          const resultFields = this.detector.processFrame(
            true,
            relativeAngles,
            nowMs
          );

          onFrame({
            faceDetected: true,
            rawAngles,
            relativeAngles,
            ...resultFields,
            landmarks,
            timestampMs: nowMs,
          });
        } else {
          this.latestRawAngles = null;
          const resultFields = this.detector.processFrame(
            false,
            ZERO_ANGLES,
            nowMs
          );

          onFrame({
            faceDetected: false,
            rawAngles: { ...ZERO_ANGLES },
            relativeAngles: { ...ZERO_ANGLES },
            ...resultFields,
            landmarks: null,
            timestampMs: nowMs,
          });
        }

        this.isProcessingFrame = false;
      }

      if (this.isRunning) {
        this.rafId = requestAnimationFrame(loop);
      }
    };

    this.rafId = requestAnimationFrame(loop);
  }

  /**
   * Processes frames from an externally managed <video> element without
   * calling getUserMedia or taking ownership of its MediaStream.
   */
  async startOnExistingVideo(
    videoElement: HTMLVideoElement,
    onFrame: (frame: HeadTrackingFrame) => void,
    onError: (message: string) => void
  ): Promise<void> {
    if (this.isRunning) return;

    try {
      if (!this.landmarker) {
        this.landmarker = await createHeadFaceLandmarker();
      }
    } catch {
      onError('Failed to load the MediaPipe Face Landmarker model.');
      return;
    }

    this.videoEl = videoElement;
    this.isRunning = true;
    this.lastVideoTime = -1;
    this.detector.reset();

    const loop = () => {
      if (!this.isRunning || !this.videoEl || !this.landmarker) return;

      if (
        !this.isProcessingFrame &&
        this.videoEl.readyState >= 2 &&
        this.videoEl.currentTime !== this.lastVideoTime
      ) {
        this.isProcessingFrame = true;
        this.lastVideoTime = this.videoEl.currentTime;

        const nowMs = performance.now();
        const result = this.landmarker.detectForVideo(this.videoEl, nowMs);
        const matrix = result.facialTransformationMatrixes?.[0]?.data;
        const landmarks = result.faceLandmarks?.[0] ?? null;

        if (matrix && landmarks) {
          const rawAngles = extractHeadAnglesFromMatrix(matrix);
          this.latestRawAngles = rawAngles;
          const relativeAngles: HeadAngles = {
            yaw: rawAngles.yaw - this.neutralOffset.yaw,
            pitch: rawAngles.pitch - this.neutralOffset.pitch,
            roll: rawAngles.roll - this.neutralOffset.roll,
          };
          const resultFields = this.detector.processFrame(
            true,
            relativeAngles,
            nowMs
          );
          onFrame({
            faceDetected: true,
            rawAngles,
            relativeAngles,
            ...resultFields,
            landmarks,
            timestampMs: nowMs,
          });
        } else {
          this.latestRawAngles = null;
          const resultFields = this.detector.processFrame(
            false,
            ZERO_ANGLES,
            nowMs
          );
          onFrame({
            faceDetected: false,
            rawAngles: { ...ZERO_ANGLES },
            relativeAngles: { ...ZERO_ANGLES },
            ...resultFields,
            landmarks: null,
            timestampMs: nowMs,
          });
        }

        this.isProcessingFrame = false;
      }

      if (this.isRunning) {
        this.rafId = requestAnimationFrame(loop);
      }
    };

    this.rafId = requestAnimationFrame(loop);
  }

  captureNeutral(): boolean {
    if (!this.latestRawAngles) return false;
    this.neutralOffset = { ...this.latestRawAngles };
    this.detector.reset();
    this.detector.setNeutralCalibrated(true);
    return true;
  }

  setNeutralAngles(angles: HeadAngles): void {
    this.neutralOffset = { ...angles };
    this.detector.reset();
    this.detector.setNeutralCalibrated(true);
  }

  resetNeutral(): void {
    this.neutralOffset = { ...ZERO_ANGLES };
    this.detector.reset();
    this.detector.setNeutralCalibrated(false);
  }

  getConfig(): GestureRecognitionConfig {
    return this.detector.getConfig();
  }

  updateConfig(partial: Partial<GestureRecognitionConfig>): void {
    this.detector.updateConfig(partial);
  }

  stop(): void {
    this.isRunning = false;
    this.isProcessingFrame = false;

    if (this.rafId !== null) {
      cancelAnimationFrame(this.rafId);
      this.rafId = null;
    }

    if (this.stream) {
      this.stream.getTracks().forEach((track) => track.stop());
      this.stream = null;
    }

    if (this.videoEl) {
      this.videoEl.srcObject = null;
      this.videoEl = null;
    }

    this.latestRawAngles = null;
  }

  dispose(): void {
    this.stop();
    if (this.landmarker) {
      this.landmarker.close();
      this.landmarker = null;
    }
  }
}
