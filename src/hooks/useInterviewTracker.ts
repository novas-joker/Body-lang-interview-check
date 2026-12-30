import { useCallback, useEffect, useRef, useState } from 'react';
import type {
  BaselineCalibration,
  SessionTelemetryRequest,
  TrackingPreferences,
  VisionFrameSample,
  WorkerOutMessage,
} from '../types/telemetry';
import { MetricsAccumulator } from '../engine/metricsAccumulator';

const SAMPLE_INTERVAL_MS = 125; // 8 FPS
const CALIBRATION_DURATION_MS = 3000;

export interface LiveHealthState {
  luminance: number;
  lowLightFlag: boolean;
  faceDetected: boolean;
  poseDetected: boolean;
  frameCenterX: number;
  frameCenterY: number;
  shoulderAligned: boolean;
}

export function useInterviewTracker() {
  const videoRef = useRef<HTMLVideoElement | null>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const objectUrlRef = useRef<string | null>(null);
  const workerRef = useRef<Worker | null>(null);
  const accumulatorRef = useRef<MetricsAccumulator>(new MetricsAccumulator());
  const sampleTimerRef = useRef<number | null>(null);
  const busyRef = useRef<boolean>(false);
  const isRecordingRef = useRef<boolean>(false);
  const recordingStartRef = useRef<number>(0);

  // Calibration buffers
  const isCalibratingRef = useRef<boolean>(false);
  const calibrationSamplesRef = useRef<VisionFrameSample[]>([]);

  const [sourceActive, setSourceActive] = useState(false);
  const [sourceType, setSourceType] = useState<'none' | 'webcam' | 'video'>('none');
  const [cameraError, setCameraError] = useState<string | null>(null);
  const [workerMode, setWorkerMode] = useState<'loading' | 'mediapipe' | 'canvas-fallback'>('loading');
  const [workerStatus, setWorkerStatus] = useState('Preparing local vision worker...');
  const [isCalibrating, setIsCalibrating] = useState(false);
  const [calibrationProgress, setCalibrationProgress] = useState(0);
  const [baseline, setBaseline] = useState<BaselineCalibration | null>(null);
  const [isRecording, setIsRecording] = useState(false);
  const [elapsedSec, setElapsedSec] = useState(0);
  const [health, setHealth] = useState<LiveHealthState>({
    luminance: 0,
    lowLightFlag: false,
    faceDetected: false,
    poseDetected: false,
    frameCenterX: 0.5,
    frameCenterY: 0.42,
    shoulderAligned: false,
  });

  // Ensure worker is created once and disposed on unmount
  useEffect(() => {
    const worker = new Worker(new URL('../workers/vision.worker.ts', import.meta.url), {
      type: 'module',
    });
    workerRef.current = worker;

    worker.onmessage = (event: MessageEvent<WorkerOutMessage>) => {
      const msg = event.data;

      if (msg.type === 'status' && msg.message) {
        setWorkerStatus(msg.message);
        return;
      }

      if (msg.type === 'ready') {
        setWorkerMode(msg.mode ?? 'canvas-fallback');
        setWorkerStatus(
          msg.mode === 'mediapipe'
            ? 'Local Face & Pose tracking ready'
            : 'Camera lighting and framing check active'
        );
        return;
      }

      if (msg.type === 'error') {
        busyRef.current = false;
        return;
      }

      if (msg.type === 'sample' && msg.sample) {
        busyRef.current = false;
        const sample = msg.sample;

        const shoulderAligned =
          Boolean(sample.leftShoulder && sample.rightShoulder) &&
          Math.abs((sample.leftShoulder?.y ?? 0) - (sample.rightShoulder?.y ?? 0)) < 0.08;

        setHealth({
          luminance: sample.luminance,
          lowLightFlag: sample.lowLightFlag,
          faceDetected: sample.faceDetected,
          poseDetected: sample.poseDetected,
          frameCenterX: sample.frameCenterX,
          frameCenterY: sample.frameCenterY,
          shoulderAligned,
        });

        if (isCalibratingRef.current) {
          calibrationSamplesRef.current.push(sample);
        }

        if (isRecordingRef.current) {
          accumulatorRef.current.ingest(sample);
          const elapsed = Math.floor((Date.now() - recordingStartRef.current) / 1000);
          setElapsedSec(elapsed);
        }
      }
    };

    worker.postMessage({ type: 'init' });

    return () => {
      if (sampleTimerRef.current !== null) {
        window.clearInterval(sampleTimerRef.current);
      }
      worker.postMessage({ type: 'dispose' });
      worker.terminate();
      workerRef.current = null;
    };
  }, []);

  const stopMedia = useCallback(() => {
    if (sampleTimerRef.current !== null) {
      window.clearInterval(sampleTimerRef.current);
      sampleTimerRef.current = null;
    }
    if (streamRef.current) {
      streamRef.current.getTracks().forEach((t) => t.stop());
      streamRef.current = null;
    }
    if (objectUrlRef.current) {
      URL.revokeObjectURL(objectUrlRef.current);
      objectUrlRef.current = null;
    }
    if (videoRef.current) {
      videoRef.current.pause();
      videoRef.current.srcObject = null;
      videoRef.current.removeAttribute('src');
      videoRef.current.load();
    }
    busyRef.current = false;
    isRecordingRef.current = false;
    setIsRecording(false);
    setSourceActive(false);
    setSourceType('none');
  }, []);

  useEffect(() => {
    return () => {
      stopMedia();
    };
  }, [stopMedia]);

  // 8 FPS zero-copy ImageBitmap transfer to Web Worker
  useEffect(() => {
    if (!sourceActive) return;

    const timer = window.setInterval(async () => {
      const video = videoRef.current;
      const worker = workerRef.current;
      if (!video || !worker || video.paused || video.readyState < 2 || busyRef.current) {
        return;
      }

      try {
        busyRef.current = true;
        const bitmap = await createImageBitmap(video);
        worker.postMessage(
          { type: 'frame', bitmap, timestampMs: Date.now() },
          [bitmap]
        );
      } catch {
        busyRef.current = false;
      }
    }, SAMPLE_INTERVAL_MS);

    sampleTimerRef.current = timer;
    return () => {
      window.clearInterval(timer);
      sampleTimerRef.current = null;
    };
  }, [sourceActive]);

  const attachVideoElement = useCallback((el: HTMLVideoElement | null) => {
    videoRef.current = el;
    if (el && streamRef.current && el.srcObject !== streamRef.current) {
      el.srcObject = streamRef.current;
      void el.play().catch(() => {});
    } else if (el && objectUrlRef.current && el.src !== objectUrlRef.current) {
      el.src = objectUrlRef.current;
      el.loop = true;
      void el.play().catch(() => {});
    }
  }, []);

  const startCamera = useCallback(async (): Promise<boolean> => {
    setCameraError(null);
    stopMedia();

    if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia) {
      setCameraError(
        'Camera access is unavailable in this browser context. You can upload a local video clip instead.'
      );
      return false;
    }

    try {
      const stream = await navigator.mediaDevices.getUserMedia({
        video: {
          width: { ideal: 640 },
          height: { ideal: 480 },
          frameRate: { ideal: 15, max: 30 },
          facingMode: 'user',
        },
        audio: false,
      });
      streamRef.current = stream;
      if (videoRef.current) {
        videoRef.current.srcObject = stream;
        await videoRef.current.play();
      }
      setSourceType('webcam');
      setSourceActive(true);
      return true;
    } catch (err) {
      const message =
        err instanceof Error && err.name === 'NotAllowedError'
          ? 'Camera permission was denied. Allow camera access in your browser bar or upload a recorded clip below.'
          : 'Unable to open a webcam stream right now. Try uploading a recorded MP4 or WebM clip instead.';
      setCameraError(message);
      return false;
    }
  }, [stopMedia]);

  const loadVideoFile = useCallback(
    async (file: File): Promise<boolean> => {
      setCameraError(null);
      stopMedia();

      const url = URL.createObjectURL(file);
      objectUrlRef.current = url;
      setSourceType('video');
      setSourceActive(true);
      if (videoRef.current) {
        videoRef.current.src = url;
        videoRef.current.loop = true;
        try {
          await videoRef.current.play();
        } catch {
          setCameraError('Could not play the selected video file. Choose a standard MP4 or WebM file.');
          stopMedia();
          return false;
        }
      }
      return true;
    },
    [stopMedia]
  );

  const runCalibration = useCallback((): Promise<BaselineCalibration> => {
    return new Promise((resolve) => {
      calibrationSamplesRef.current = [];
      isCalibratingRef.current = true;
      setIsCalibrating(true);
      setCalibrationProgress(0);

      const started = Date.now();
      const tick = window.setInterval(() => {
        const pct = Math.min(100, Math.round(((Date.now() - started) / CALIBRATION_DURATION_MS) * 100));
        setCalibrationProgress(pct);
        if (Date.now() - started >= CALIBRATION_DURATION_MS) {
          window.clearInterval(tick);
          isCalibratingRef.current = false;
          setIsCalibrating(false);
          setCalibrationProgress(100);
          const result = MetricsAccumulator.computeBaselineFromSamples(calibrationSamplesRef.current);
          accumulatorRef.current.setBaseline(result);
          setBaseline(result);
          resolve(result);
        }
      }, 100);
    });
  }, []);

  const startSession = useCallback(() => {
    const now = Date.now();
    recordingStartRef.current = now;
    accumulatorRef.current.reset(now);
    isRecordingRef.current = true;
    setElapsedSec(0);
    setIsRecording(true);
  }, []);

  const finalizeSession = useCallback(
    (params: {
      role: string;
      question: string;
      preferences: TrackingPreferences;
    }): { payload: SessionTelemetryRequest; rawDurationSec: number } => {
      const rawDurationSec = Math.max(
        1,
        Math.round((Date.now() - recordingStartRef.current) / 1000)
      );
      isRecordingRef.current = false;
      setIsRecording(false);
      const payload = accumulatorRef.current.finalize({
        role: params.role,
        question: params.question,
        durationSeconds: rawDurationSec,
        preferences: params.preferences,
      });
      return { payload, rawDurationSec };
    },
    []
  );

  const getLiveSnapshot = useCallback(() => accumulatorRef.current.getLiveSnapshot(), []);

  return {
    attachVideoElement,
    sourceActive,
    sourceType,
    cameraError,
    workerMode,
    workerStatus,
    isCalibrating,
    calibrationProgress,
    baseline,
    isRecording,
    elapsedSec,
    health,
    startCamera,
    loadVideoFile,
    stopMedia,
    runCalibration,
    startSession,
    finalizeSession,
    getLiveSnapshot,
  };
}
