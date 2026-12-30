/// <reference lib="webworker" />
import {
  FilesetResolver,
  FaceLandmarker,
  PoseLandmarker,
  type Category,
  type NormalizedLandmark,
} from '@mediapipe/tasks-vision';
import type { NormalizedPoint2D, VisionFrameSample, WorkerOutMessage } from '../types/telemetry';

const WASM_CDN = 'https://cdn.jsdelivr.net/npm/@mediapipe/tasks-vision@0.10.22-rc.20250304/wasm';
const FACE_MODEL_URL =
  'https://storage.googleapis.com/mediapipe-models/face_landmarker/face_landmarker/float16/1/face_landmarker.task';
const POSE_MODEL_URL =
  'https://storage.googleapis.com/mediapipe-models/pose_landmarker/pose_landmarker_lite/float16/1/pose_landmarker_lite.task';

const LUMA_WIDTH = 80;
const LUMA_HEIGHT = 60;
const LOW_LIGHT_THRESHOLD = 72;

let faceLandmarker: FaceLandmarker | null = null;
let poseLandmarker: PoseLandmarker | null = null;
let mode: 'initializing' | 'mediapipe' | 'canvas-fallback' = 'initializing';
let lumaCanvas: OffscreenCanvas | null = null;
let lumaCtx: OffscreenCanvasRenderingContext2D | null = null;
let lastVideoTimestamp = 0;

function post(msg: WorkerOutMessage): void {
  self.postMessage(msg);
}

function getBlendshapeScore(categories: Category[] | undefined, name: string): number {
  if (!categories) return 0;
  const hit = categories.find((c) => c.categoryName === name);
  return hit ? hit.score : 0;
}

function clamp(v: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, v));
}

function extractHeadPoseDegrees(matrixData: Float32Array | number[] | undefined): {
  yawDeg: number | null;
  pitchDeg: number | null;
} {
  if (!matrixData || matrixData.length < 16) {
    return { yawDeg: null, pitchDeg: null };
  }
  // Column-major 4x4 transformation matrix from MediaPipe
  const r02 = matrixData[8];
  const r12 = matrixData[9];
  const r22 = matrixData[10];

  const pitchRad = Math.asin(-clamp(r12, -1, 1));
  const yawRad = Math.atan2(r02, r22);

  return {
    yawDeg: Number(((yawRad * 180) / Math.PI).toFixed(2)),
    pitchDeg: Number(((pitchRad * 180) / Math.PI).toFixed(2)),
  };
}

function toPoint(lm: NormalizedLandmark | undefined): NormalizedPoint2D | null {
  if (!lm) return null;
  return {
    x: Number(lm.x.toFixed(4)),
    y: Number(lm.y.toFixed(4)),
    visibility: typeof lm.visibility === 'number' ? Number(lm.visibility.toFixed(3)) : undefined,
  };
}

function computeCenterLuminance(bitmap: ImageBitmap): { luminance: number; lowLightFlag: boolean } {
  if (!lumaCanvas) {
    if (typeof OffscreenCanvas === 'undefined') {
      return { luminance: 128, lowLightFlag: false };
    }
    lumaCanvas = new OffscreenCanvas(LUMA_WIDTH, LUMA_HEIGHT);
    lumaCtx = lumaCanvas.getContext('2d', { willReadFrequently: true });
  }
  if (!lumaCtx) {
    return { luminance: 128, lowLightFlag: false };
  }

  lumaCtx.drawImage(bitmap, 0, 0, LUMA_WIDTH, LUMA_HEIGHT);
  const { data } = lumaCtx.getImageData(0, 0, LUMA_WIDTH, LUMA_HEIGHT);

  let sum = 0;
  let count = 0;
  const xStart = Math.floor(LUMA_WIDTH * 0.25);
  const xEnd = Math.floor(LUMA_WIDTH * 0.75);
  const yStart = Math.floor(LUMA_HEIGHT * 0.15);
  const yEnd = Math.floor(LUMA_HEIGHT * 0.85);

  for (let y = yStart; y < yEnd; y++) {
    for (let x = xStart; x < xEnd; x++) {
      const idx = (y * LUMA_WIDTH + x) * 4;
      sum += 0.299 * data[idx] + 0.587 * data[idx + 1] + 0.114 * data[idx + 2];
      count++;
    }
  }

  const luminance = count > 0 ? Math.round(sum / count) : 128;
  return {
    luminance,
    lowLightFlag: luminance < LOW_LIGHT_THRESHOLD,
  };
}

async function initModels(): Promise<void> {
  post({ type: 'status', message: 'Loading local vision models...' });
  try {
    const vision = await FilesetResolver.forVisionTasks(WASM_CDN);

    const [face, pose] = await Promise.all([
      FaceLandmarker.createFromOptions(vision, {
        baseOptions: {
          modelAssetPath: FACE_MODEL_URL,
          delegate: 'GPU',
        },
        runningMode: 'VIDEO',
        numFaces: 1,
        outputFaceBlendshapes: true,
        outputFacialTransformationMatrixes: true,
      }).catch(() =>
        FaceLandmarker.createFromOptions(vision, {
          baseOptions: {
            modelAssetPath: FACE_MODEL_URL,
            delegate: 'CPU',
          },
          runningMode: 'VIDEO',
          numFaces: 1,
          outputFaceBlendshapes: true,
          outputFacialTransformationMatrixes: true,
        })
      ),
      PoseLandmarker.createFromOptions(vision, {
        baseOptions: {
          modelAssetPath: POSE_MODEL_URL,
          delegate: 'GPU',
        },
        runningMode: 'VIDEO',
        numPoses: 1,
      }).catch(() =>
        PoseLandmarker.createFromOptions(vision, {
          baseOptions: {
            modelAssetPath: POSE_MODEL_URL,
            delegate: 'CPU',
          },
          runningMode: 'VIDEO',
          numPoses: 1,
        })
      ),
    ]);

    faceLandmarker = face;
    poseLandmarker = pose;
    mode = 'mediapipe';
    post({ type: 'ready', mode: 'mediapipe', message: 'MediaPipe Face & Pose tracking ready' });
  } catch (err) {
    mode = 'canvas-fallback';
    const message =
      err instanceof Error
        ? err.message
        : 'MediaPipe models could not load in this environment.';
    post({
      type: 'ready',
      mode: 'canvas-fallback',
      message: `Lighting and framing fallback active (${message})`,
    });
  }
}

self.onmessage = async (event: MessageEvent) => {
  const data = event.data as { type: 'init' } | { type: 'frame'; bitmap: ImageBitmap; timestampMs: number } | { type: 'dispose' };

  if (data.type === 'init') {
    await initModels();
    return;
  }

  if (data.type === 'dispose') {
    faceLandmarker?.close();
    poseLandmarker?.close();
    faceLandmarker = null;
    poseLandmarker = null;
    return;
  }

  if (data.type === 'frame') {
    const { bitmap } = data;
    // Ensure strictly monotonically increasing timestamps for MediaPipe VIDEO mode
    const ts = Math.max(data.timestampMs, lastVideoTimestamp + 1);
    lastVideoTimestamp = ts;

    try {
      const { luminance, lowLightFlag } = computeCenterLuminance(bitmap);

      let faceDetected = false;
      let headYawDeg: number | null = null;
      let headPitchDeg: number | null = null;
      let eyeLookDown: number | null = null;
      let smileScore: number | null = null;
      let browDownScore: number | null = null;

      let poseDetected = false;
      let nose: NormalizedPoint2D | null = null;
      let leftShoulder: NormalizedPoint2D | null = null;
      let rightShoulder: NormalizedPoint2D | null = null;
      let leftWrist: NormalizedPoint2D | null = null;
      let rightWrist: NormalizedPoint2D | null = null;
      let leftIndex: NormalizedPoint2D | null = null;
      let rightIndex: NormalizedPoint2D | null = null;

      let frameCenterX = 0.5;
      let frameCenterY = 0.42;

      if (mode === 'mediapipe' && faceLandmarker && poseLandmarker) {
        const faceRes = faceLandmarker.detectForVideo(bitmap, ts);
        if (faceRes.faceLandmarks.length > 0) {
          faceDetected = true;
          const lm = faceRes.faceLandmarks[0];
          const noseTip = lm[1] ?? lm[0];
          if (noseTip) {
            frameCenterX = Number(noseTip.x.toFixed(3));
            frameCenterY = Number(noseTip.y.toFixed(3));
          }

          const blend = faceRes.faceBlendshapes?.[0]?.categories;
          if (blend) {
            const lookDownL = getBlendshapeScore(blend, 'eyeLookDownLeft');
            const lookDownR = getBlendshapeScore(blend, 'eyeLookDownRight');
            const smileL = getBlendshapeScore(blend, 'mouthSmileLeft');
            const smileR = getBlendshapeScore(blend, 'mouthSmileRight');
            const browL = getBlendshapeScore(blend, 'browDownLeft');
            const browR = getBlendshapeScore(blend, 'browDownRight');

            eyeLookDown = Number(((lookDownL + lookDownR) / 2).toFixed(3));
            smileScore = Number(((smileL + smileR) / 2).toFixed(3));
            browDownScore = Number(((browL + browR) / 2).toFixed(3));
          }

          const matrix = faceRes.facialTransformationMatrixes?.[0]?.data;
          const pose = extractHeadPoseDegrees(matrix);
          headYawDeg = pose.yawDeg;
          headPitchDeg = pose.pitchDeg;
        }

        const poseRes = poseLandmarker.detectForVideo(bitmap, ts);
        if (poseRes.landmarks.length > 0) {
          poseDetected = true;
          const plm = poseRes.landmarks[0];
          nose = toPoint(plm[0]);
          leftShoulder = toPoint(plm[11]);
          rightShoulder = toPoint(plm[12]);
          leftWrist = toPoint(plm[15]);
          rightWrist = toPoint(plm[16]);
          leftIndex = toPoint(plm[19]);
          rightIndex = toPoint(plm[20]);

          if (leftShoulder && rightShoulder && !faceDetected) {
            frameCenterX = Number(((leftShoulder.x + rightShoulder.x) / 2).toFixed(3));
            frameCenterY = Number(Math.max(0.15, (leftShoulder.y + rightShoulder.y) / 2 - 0.16).toFixed(3));
          }
        }
      }

      const sample: VisionFrameSample = {
        timestampMs: ts,
        luminance,
        lowLightFlag,
        faceDetected,
        headYawDeg,
        headPitchDeg,
        eyeLookDown,
        smileScore,
        browDownScore,
        poseDetected,
        nose,
        leftShoulder,
        rightShoulder,
        leftWrist,
        rightWrist,
        leftIndex,
        rightIndex,
        frameCenterX,
        frameCenterY,
      };

      post({ type: 'sample', sample });
    } catch (err) {
      post({
        type: 'error',
        message: err instanceof Error ? err.message : 'Frame detection failed.',
      });
    } finally {
      bitmap.close();
    }
  }
};
