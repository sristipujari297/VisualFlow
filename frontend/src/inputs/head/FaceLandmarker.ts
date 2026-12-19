import {
  FaceLandmarker,
  FilesetResolver,
} from '@mediapipe/tasks-vision';
import type { HeadAngles } from './HeadTypes';

const WASM_BASE_URL =
  'https://cdn.jsdelivr.net/npm/@mediapipe/tasks-vision/wasm';
const MODEL_ASSET_URL =
  'https://storage.googleapis.com/mediapipe-models/face_landmarker/face_landmarker/float16/1/face_landmarker.task';

const RAD_TO_DEG = 180 / Math.PI;

export async function createHeadFaceLandmarker(): Promise<FaceLandmarker> {
  const vision = await FilesetResolver.forVisionTasks(WASM_BASE_URL);

  return FaceLandmarker.createFromOptions(vision, {
    baseOptions: {
      modelAssetPath: MODEL_ASSET_URL,
      delegate: 'GPU',
    },
    runningMode: 'VIDEO',
    numFaces: 1,
    outputFacialTransformationMatrixes: true,
    outputFaceBlendshapes: false,
  });
}

/**
 * Extracts yaw, pitch, and roll (in degrees) from MediaPipe's 4x4
 * column-major facial transformation matrix.
 *
 * Sign conventions (independent of CSS preview mirroring):
 * - yaw > 0: user turns head right; yaw < 0: user turns head left
 * - pitch > 0: user looks up; pitch < 0: user looks down
 * - roll > 0: user tilts head right; roll < 0: user tilts head left
 */
export function extractHeadAnglesFromMatrix(
  matrixData: ArrayLike<number>
): HeadAngles {
  const m1 = matrixData[1] ?? 0;
  const m5 = matrixData[5] ?? 1;
  const m8 = matrixData[8] ?? 0;
  const m9 = matrixData[9] ?? 0;
  const m10 = matrixData[10] ?? 1;

  const yaw = -Math.atan2(m8, m10) * RAD_TO_DEG;
  const pitch = -Math.atan2(-m9, Math.hypot(m8, m10)) * RAD_TO_DEG;
  const roll = Math.atan2(m1, m5) * RAD_TO_DEG;

  return { yaw, pitch, roll };
}
