import {
  FilesetResolver,
  HandLandmarker as MediaPipeHandLandmarker,
  HandLandmarkerResult,
} from '@mediapipe/tasks-vision';

const WASM_BASE_URLS = [
  'https://cdn.jsdelivr.net/npm/@mediapipe/tasks-vision@1.4.0/wasm',
  '/node_modules/@mediapipe/tasks-vision/wasm',
];

const HAND_LANDMARKER_MODEL_URL =
  'https://storage.googleapis.com/mediapipe-models/hand_landmarker/hand_landmarker/float16/1/hand_landmarker.task';

export interface HandLandmarkerConfig {
  numHands?: number;
  minHandDetectionConfidence?: number;
  minHandPresenceConfidence?: number;
  minTrackingConfidence?: number;
}

class HandLandmarkerManager {
  private landmarker: MediaPipeHandLandmarker | null = null;
  private initPromise: Promise<MediaPipeHandLandmarker> | null = null;

  public async initialize(
    config: HandLandmarkerConfig = {}
  ): Promise<MediaPipeHandLandmarker> {
    if (this.landmarker) {
      return this.landmarker;
    }

    if (this.initPromise) {
      return this.initPromise;
    }

    const {
      numHands = 2,
      minHandDetectionConfidence = 0.5,
      minHandPresenceConfidence = 0.5,
      minTrackingConfidence = 0.5,
    } = config;

    this.initPromise = (async () => {
      let lastError: unknown = null;

      for (const wasmBaseUrl of WASM_BASE_URLS) {
        try {
          const vision = await FilesetResolver.forVisionTasks(wasmBaseUrl);

          const createWithDelegate = (delegate: 'GPU' | 'CPU') =>
            MediaPipeHandLandmarker.createFromOptions(vision, {
              baseOptions: {
                modelAssetPath: HAND_LANDMARKER_MODEL_URL,
                delegate,
              },
              runningMode: 'VIDEO',
              numHands,
              minHandDetectionConfidence,
              minHandPresenceConfidence,
              minTrackingConfidence,
            });

          let instance: MediaPipeHandLandmarker;
          try {
            instance = await createWithDelegate('GPU');
          } catch {
            instance = await createWithDelegate('CPU');
          }

          this.landmarker = instance;
          return instance;
        } catch (err) {
          lastError = err;
        }
      }

      this.initPromise = null;
      const message =
        lastError instanceof Error
          ? lastError.message
          : 'Failed to initialize MediaPipe HandLandmarker.';
      throw new Error(message);
    })();

    return this.initPromise;
  }

  public detectForVideo(
    image: HTMLVideoElement | HTMLCanvasElement,
    timestampMs: number
  ): HandLandmarkerResult | null {
    if (!this.landmarker) {
      return null;
    }
    return this.landmarker.detectForVideo(image, timestampMs);
  }

  public isReady(): boolean {
    return this.landmarker !== null;
  }

  public close(): void {
    if (this.landmarker) {
      this.landmarker.close();
      this.landmarker = null;
    }
    this.initPromise = null;
  }
}

export const handLandmarker = new HandLandmarkerManager();
export { HandLandmarkerManager };
export default handLandmarker;
