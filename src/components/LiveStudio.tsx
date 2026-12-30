import { useRef, useEffect, useState, ChangeEvent } from 'react';
import {
  Camera,
  CameraOff,
  Crosshair,
  FlipHorizontal2,
  Square,
  Play,
  Upload,
  RotateCcw,
} from 'lucide-react';
import { FrameMetrics, PracticeSession, TimelinePoint } from '../types';
import {
  BodyLanguageAnalyzer,
  buildCoachingCues,
  formatDuration,
} from '../utils/analyzer';
import { TrendChart } from './TrendChart';

interface LiveStudioProps {
  sourceActive: boolean;
  setSourceActive: (active: boolean) => void;
  isRecording: boolean;
  onStopRecording: (session: PracticeSession) => void;
  onStartRecordingSignal: number;
  onStopRecordingSignal: number;
}

const LIGHTING_LABEL: Record<FrameMetrics['lightingStatus'], string> = {
  'too-dark': 'Low light',
  optimal: 'Balanced',
  overexposed: 'Overexposed',
};

const POSTURE_LABEL: Record<FrameMetrics['postureStatus'], string> = {
  centered: 'Centered',
  'off-center': 'Off-center',
  'too-low': 'Too low',
  'too-high': 'Too high',
  'no-motion': 'Waiting for motion',
};

const STILLNESS_LABEL: Record<FrameMetrics['stillnessStatus'], string> = {
  composed: 'Composed',
  active: 'Expressive',
  restless: 'Restless',
};

export function LiveStudio({
  sourceActive,
  setSourceActive,
  isRecording,
  onStopRecording,
  onStartRecordingSignal,
  onStopRecordingSignal,
}: LiveStudioProps) {
  const videoRef = useRef<HTMLVideoElement | null>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const objectUrlRef = useRef<string | null>(null);
  const analyzerRef = useRef<BodyLanguageAnalyzer>(new BodyLanguageAnalyzer());
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  const [sourceType, setSourceType] = useState<'none' | 'webcam' | 'video'>('none');
  const [mirror, setMirror] = useState(true);
  const [showGuide, setShowGuide] = useState(true);
  const [cameraError, setCameraError] = useState<string | null>(null);
  const [calibrated, setCalibrated] = useState(false);
  const [metrics, setMetrics] = useState<FrameMetrics | null>(null);
  const [sessionLabel, setSessionLabel] = useState('Mock Behavioral Interview');
  const [elapsedSec, setElapsedSec] = useState(0);
  const [timeline, setTimeline] = useState<TimelinePoint[]>([]);

  // Mutable recording accumulator so animation/interval reads stay fresh
  const recordingStartRef = useRef<number>(0);
  const recordedPointsRef = useRef<TimelinePoint[]>([]);
  const alertSetRef = useRef<Set<string>>(new Set());
  const peakMotionRef = useRef<number>(0);
  const isRecordingRef = useRef<boolean>(false);
  const sourceTypeRef = useRef<'none' | 'webcam' | 'video'>('none');
  const sessionLabelRef = useRef<string>(sessionLabel);

  useEffect(() => {
    isRecordingRef.current = isRecording;
  }, [isRecording]);

  useEffect(() => {
    sourceTypeRef.current = sourceType;
  }, [sourceType]);

  useEffect(() => {
    sessionLabelRef.current = sessionLabel;
  }, [sessionLabel]);

  const stopAllMedia = () => {
    if (streamRef.current) {
      streamRef.current.getTracks().forEach((track) => track.stop());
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
    analyzerRef.current.reset();
    setSourceType('none');
    setSourceActive(false);
    setCalibrated(false);
    setMetrics(null);
  };

  const startCamera = async () => {
    setCameraError(null);
    stopAllMedia();

    if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia) {
      setCameraError(
        'Camera access is unavailable in this browser context. You can upload a local video clip instead.'
      );
      return;
    }

    try {
      const stream = await navigator.mediaDevices.getUserMedia({
        video: {
          width: { ideal: 1280 },
          height: { ideal: 720 },
          facingMode: 'user',
        },
        audio: false,
      });
      streamRef.current = stream;
      if (videoRef.current) {
        videoRef.current.srcObject = stream;
        await videoRef.current.play();
      }
      setMirror(true);
      setSourceType('webcam');
      setSourceActive(true);
    } catch (err) {
      const message =
        err instanceof Error && err.name === 'NotAllowedError'
          ? 'Camera permission was denied. Allow camera access in your browser bar or upload a recorded clip below.'
          : 'Unable to open a camera stream right now. Try uploading a recorded .mp4 or .webm clip instead.';
      setCameraError(message);
    }
  };

  const handleVideoFileChange = async (event: ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0];
    if (!file) return;
    setCameraError(null);
    stopAllMedia();

    const url = URL.createObjectURL(file);
    objectUrlRef.current = url;
    if (videoRef.current) {
      videoRef.current.src = url;
      videoRef.current.loop = true;
      try {
        await videoRef.current.play();
        setMirror(false);
        setSourceType('video');
        setSourceActive(true);
      } catch {
        setCameraError('Could not play the selected video file. Choose a standard MP4 or WebM video.');
      }
    }
    event.target.value = '';
  };

  // Start camera when TopBar sends signal while media isn't active
  const prevStartSignal = useRef(onStartRecordingSignal);
  useEffect(() => {
    if (onStartRecordingSignal !== prevStartSignal.current) {
      prevStartSignal.current = onStartRecordingSignal;
      if (!sourceActive) {
        void startCamera();
      } else {
        recordingStartRef.current = Date.now();
        recordedPointsRef.current = [];
        alertSetRef.current = new Set();
        peakMotionRef.current = 0;
        setElapsedSec(0);
        setTimeline([]);
      }
    }
  }, [onStartRecordingSignal, sourceActive]);

  // Finalize session when TopBar sends stop signal
  const prevStopSignal = useRef(onStopRecordingSignal);
  useEffect(() => {
    if (onStopRecordingSignal !== prevStopSignal.current) {
      prevStopSignal.current = onStopRecordingSignal;
      const pts = recordedPointsRef.current;
      const durationSec = Math.max(
        1,
        Math.round((Date.now() - recordingStartRef.current) / 1000)
      );
      const count = pts.length || 1;
      const avgStillness = pts.length
        ? Math.round(pts.reduce((s, p) => s + p.stillnessScore, 0) / count)
        : 0;
      const avgFraming = pts.length
        ? Math.round(pts.reduce((s, p) => s + p.framingScore, 0) / count)
        : 0;
      const avgLuminance = pts.length
        ? Math.round(pts.reduce((s, p) => s + p.luminance, 0) / count)
        : 0;
      const avgMotionPercent = pts.length
        ? Number((pts.reduce((s, p) => s + p.motionPercent, 0) / count).toFixed(1))
        : 0;

      const session: PracticeSession = {
        id: `session_${Date.now()}`,
        label: sessionLabelRef.current.trim() || 'Interview Practice',
        source: sourceTypeRef.current === 'video' ? 'video' : 'webcam',
        startedAt: new Date(recordingStartRef.current || Date.now()).toISOString(),
        durationSec,
        avgStillness,
        avgFraming,
        avgLuminance,
        avgMotionPercent,
        peakMotionPercent: Number(peakMotionRef.current.toFixed(1)),
        alertsTriggered: Array.from(alertSetRef.current),
        timeline: pts.slice(-120),
      };
      onStopRecording(session);
    }
  }, [onStopRecordingSignal, onStopRecording]);

  // Analysis loop running ~6fps so CPU stays very light
  useEffect(() => {
    if (!sourceActive) return;

    let sampleCounter = 0;
    const interval = window.setInterval(() => {
      const video = videoRef.current;
      if (!video || video.paused || video.readyState < 2) return;

      const result = analyzerRef.current.analyzeFrame(video, mirror);
      if (!result) return;
      setMetrics(result);

      if (isRecordingRef.current) {
        const elapsed = Math.floor((Date.now() - recordingStartRef.current) / 1000);
        setElapsedSec(elapsed);

        if (result.motionPercent > peakMotionRef.current) {
          peakMotionRef.current = result.motionPercent;
        }
        if (result.lightingStatus === 'too-dark') alertSetRef.current.add('Low lighting');
        if (result.lightingStatus === 'overexposed') alertSetRef.current.add('Overexposed frame');
        if (result.postureStatus === 'off-center') alertSetRef.current.add('Off-center posture');
        if (result.postureStatus === 'too-low') alertSetRef.current.add('Low head position');
        if (result.stillnessStatus === 'restless') alertSetRef.current.add('High movement');

        sampleCounter++;
        // Record 1 point roughly every second
        if (sampleCounter % 6 === 0) {
          const point: TimelinePoint = {
            elapsedSec: elapsed,
            stillnessScore: result.stillnessScore,
            framingScore: result.framingScore,
            motionPercent: result.motionPercent,
            luminance: result.luminance,
          };
          recordedPointsRef.current = [...recordedPointsRef.current, point];
          setTimeline(recordedPointsRef.current.slice(-60));
        }
      }
    }, 160);

    return () => window.clearInterval(interval);
  }, [sourceActive, mirror]);

  useEffect(() => {
    return () => {
      stopAllMedia();
    };
  }, []);

  const handleCalibrate = () => {
    if (!videoRef.current) return;
    const ok = analyzerRef.current.calibrateBaseline(videoRef.current);
    setCalibrated(ok);
  };

  const cues = buildCoachingCues(metrics);

  return (
    <div className="space-y-8">
      {/* Main split viewport */}
      <section className="grid grid-cols-1 gap-6 lg:grid-cols-12 items-stretch">
        {/* Left: Video feed + canvas overlay */}
        <div className="lg:col-span-8 flex flex-col">
          <div className="relative overflow-hidden rounded-xl border border-slate-200 bg-slate-900 aspect-video w-full">
            <video
              ref={videoRef}
              playsInline
              muted
              className={`h-full w-full object-cover ${mirror ? 'scale-x-[-1]' : ''} ${
                sourceActive ? 'opacity-100' : 'opacity-0'
              }`}
            />

            {/* Framing overlay when active */}
            {sourceActive && showGuide && (
              <svg
                className="pointer-events-none absolute inset-0 h-full w-full"
                viewBox="0 0 100 100"
                preserveAspectRatio="none"
                aria-hidden="true"
              >
                {/* Rule of thirds hairlines */}
                <line x1="33.3" y1="0" x2="33.3" y2="100" stroke="rgba(255,255,255,0.18)" strokeWidth="0.25" />
                <line x1="66.6" y1="0" x2="66.6" y2="100" stroke="rgba(255,255,255,0.18)" strokeWidth="0.25" />
                <line x1="0" y1="33.3" x2="100" y2="33.3" stroke="rgba(255,255,255,0.18)" strokeWidth="0.25" />
                <line x1="0" y1="66.6" x2="100" y2="66.6" stroke="rgba(255,255,255,0.18)" strokeWidth="0.25" />

                {/* Head & shoulders target frame */}
                <rect
                  x="28"
                  y="14"
                  width="44"
                  height="72"
                  rx="2"
                  fill="none"
                  stroke={
                    metrics?.postureStatus === 'centered'
                      ? 'rgba(45,212,191,0.75)'
                      : 'rgba(251,191,36,0.75)'
                  }
                  strokeWidth="0.45"
                  strokeDasharray="2 1.5"
                />

                {/* Eye-line horizontal guide */}
                <line
                  x1="34"
                  y1="38"
                  x2="66"
                  y2="38"
                  stroke="rgba(255,255,255,0.45)"
                  strokeWidth="0.3"
                />

                {/* Live detected centroid marker */}
                {metrics && (
                  <g>
                    <circle
                      cx={metrics.centerX * 100}
                      cy={metrics.centerY * 100}
                      r="1.9"
                      fill="none"
                      stroke={metrics.postureStatus === 'centered' ? '#2dd4bf' : '#fbbf24'}
                      strokeWidth="0.55"
                    />
                    <circle
                      cx={metrics.centerX * 100}
                      cy={metrics.centerY * 100}
                      r="0.55"
                      fill={metrics.postureStatus === 'centered' ? '#2dd4bf' : '#fbbf24'}
                    />
                  </g>
                )}
              </svg>
            )}

            {/* Recording scrim indicator */}
            {sourceActive && isRecording && (
              <div className="pointer-events-none absolute top-4 left-4 flex items-center gap-2 rounded-md bg-slate-950/75 px-3 py-1.5 text-xs font-medium text-white">
                <span className="h-2 w-2 rounded-full bg-red-500" aria-hidden="true" />
                <span className="font-mono tabular-nums">REC {formatDuration(elapsedSec)}</span>
              </div>
            )}

            {/* Bottom source caption */}
            {sourceActive && (
              <div className="pointer-events-none absolute inset-x-0 bottom-0 bg-gradient-to-t from-slate-950/75 via-slate-950/25 to-transparent px-4 pb-3 pt-8 flex items-center justify-between text-xs text-slate-200">
                <span>
                  {sourceType === 'webcam' ? 'Live webcam feed' : 'Uploaded video preview'}
                  {calibrated ? ' · Baseline calibrated' : ''}
                </span>
                <span className="font-mono tabular-nums">Local browser analysis</span>
              </div>
            )}

            {/* Empty / Camera-off state */}
            {!sourceActive && (
              <div className="absolute inset-0 flex flex-col items-center justify-center px-6 text-center bg-slate-900">
                <div className="mb-4 flex h-12 w-12 items-center justify-center rounded-xl border border-slate-700 bg-slate-800 text-slate-200">
                  <Camera className="h-6 w-6" />
                </div>
                <h2 className="text-lg font-semibold text-white">
                  Connect a camera or practice video
                </h2>
                <p className="mt-2 max-w-md text-sm text-slate-300 leading-relaxed">
                  All framing, stillness, and lighting checks run locally on your device. No video leaves your browser.
                </p>
                {cameraError && (
                  <p className="mt-3 max-w-md rounded-lg border border-amber-500/40 bg-amber-950/50 px-3 py-2 text-xs text-amber-200">
                    {cameraError}
                  </p>
                )}
                <div className="mt-6 flex flex-wrap items-center justify-center gap-3">
                  <button
                    type="button"
                    onClick={() => void startCamera()}
                    className="inline-flex items-center gap-2 rounded-lg bg-teal-600 px-4 py-2 text-sm font-medium text-white hover:bg-teal-500 transition-colors cursor-pointer"
                  >
                    <Play className="h-4 w-4" />
                    Enable Camera
                  </button>
                  <button
                    type="button"
                    onClick={() => fileInputRef.current?.click()}
                    className="inline-flex items-center gap-2 rounded-lg border border-slate-600 bg-slate-800 px-4 py-2 text-sm font-medium text-slate-100 hover:bg-slate-700 transition-colors cursor-pointer"
                  >
                    <Upload className="h-4 w-4" />
                    Upload Video Clip
                  </button>
                </div>
              </div>
            )}
          </div>

          <input
            ref={fileInputRef}
            type="file"
            accept="video/mp4,video/webm,video/quicktime"
            className="hidden"
            onChange={(e) => void handleVideoFileChange(e)}
          />

          {/* Compact video toolbar */}
          <div className="mt-3 flex flex-wrap items-center justify-between gap-3">
            <div className="flex items-center gap-2">
              <label htmlFor="session-label" className="text-xs font-medium text-slate-500 whitespace-nowrap">
                Session label
              </label>
              <input
                id="session-label"
                type="text"
                value={sessionLabel}
                onChange={(e) => setSessionLabel(e.target.value)}
                disabled={isRecording}
                placeholder="e.g. System Design Screen"
                className="w-56 rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-sm text-slate-900 placeholder:text-slate-400 focus:border-teal-600 focus:outline-none focus:ring-2 focus:ring-teal-600/20 disabled:bg-slate-100 disabled:text-slate-500"
              />
            </div>

            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                onClick={() => setShowGuide((v) => !v)}
                className={`inline-flex items-center gap-1.5 rounded-lg border px-3 py-1.5 text-xs font-medium whitespace-nowrap transition-colors cursor-pointer ${
                  showGuide
                    ? 'border-teal-700 bg-teal-50 text-teal-800'
                    : 'border-slate-200 bg-white text-slate-600 hover:text-slate-900'
                }`}
              >
                <Crosshair className="h-3.5 w-3.5" />
                Guide
              </button>
              <button
                type="button"
                onClick={() => setMirror((v) => !v)}
                disabled={!sourceActive}
                className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-xs font-medium text-slate-600 hover:text-slate-900 disabled:opacity-45 whitespace-nowrap transition-colors cursor-pointer"
              >
                <FlipHorizontal2 className="h-3.5 w-3.5" />
                Mirror
              </button>
              <button
                type="button"
                onClick={handleCalibrate}
                disabled={!sourceActive}
                className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-xs font-medium text-slate-600 hover:text-slate-900 disabled:opacity-45 whitespace-nowrap transition-colors cursor-pointer"
              >
                <RotateCcw className="h-3.5 w-3.5" />
                Calibrate Center
              </button>
              {sourceActive ? (
                <button
                  type="button"
                  onClick={stopAllMedia}
                  disabled={isRecording}
                  className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50 disabled:opacity-45 whitespace-nowrap transition-colors cursor-pointer"
                >
                  {isRecording ? <Square className="h-3.5 w-3.5" /> : <CameraOff className="h-3.5 w-3.5" />}
                  Stop Feed
                </button>
              ) : (
                <button
                  type="button"
                  onClick={() => fileInputRef.current?.click()}
                  className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50 whitespace-nowrap transition-colors cursor-pointer"
                >
                  <Upload className="h-3.5 w-3.5" />
                  Load Video
                </button>
              )}
            </div>
          </div>
        </div>

        {/* Right: Coaching cues & live readouts */}
        <aside className="lg:col-span-4 flex flex-col justify-between rounded-xl border border-slate-200 bg-white p-5">
          <div>
            <div className="flex items-baseline justify-between border-b border-slate-100 pb-3">
              <h2 className="text-sm font-semibold text-slate-900">Real-time guidance</h2>
              <span className="font-mono text-xs text-slate-500 tabular-nums">
                {sourceActive ? formatDuration(elapsedSec) : 'Idle'}
              </span>
            </div>

            {metrics ? (
              <div className="mt-4 divide-y divide-slate-100">
                {cues.map((cue) => (
                  <div key={cue.title} className="py-3 first:pt-0 last:pb-0">
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-sm font-medium text-slate-900">{cue.title}</span>
                      <span
                        className={`text-xs font-medium whitespace-nowrap ${
                          cue.tone === 'good' ? 'text-teal-700' : 'text-amber-700'
                        }`}
                      >
                        {cue.tone === 'good' ? 'On track' : 'Adjust'}
                      </span>
                    </div>
                    <p className="mt-1 text-xs leading-relaxed text-slate-500">{cue.advice}</p>
                  </div>
                ))}
              </div>
            ) : (
              <div className="py-8 text-sm text-slate-500 leading-relaxed">
                Enable your webcam or load a short video recording to inspect framing alignment, upper-body movement, and lighting balance in real time.
              </div>
            )}
          </div>

          <div className="mt-6 border-t border-slate-100 pt-4 text-xs text-slate-500 leading-relaxed">
            Metrics are calculated from pixel luminance, frame contrast, and upper-body motion delta directly inside an offscreen canvas.
          </div>
        </aside>
      </section>

      {/* Metrics row */}
      <section className="grid grid-cols-2 gap-4 md:grid-cols-4">
        <div className="rounded-xl border border-slate-200 bg-white p-4">
          <div className="text-xs font-medium text-slate-500">Stillness index</div>
          <div className="mt-2 flex items-baseline justify-between gap-2">
            <span className="font-mono text-2xl font-semibold text-slate-900 tabular-nums">
              {metrics ? `${metrics.stillnessScore}` : '—'}
            </span>
            <span className="text-xs text-slate-500">
              {metrics ? STILLNESS_LABEL[metrics.stillnessStatus] : 'Inactive'}
            </span>
          </div>
        </div>

        <div className="rounded-xl border border-slate-200 bg-white p-4">
          <div className="text-xs font-medium text-slate-500">Framing alignment</div>
          <div className="mt-2 flex items-baseline justify-between gap-2">
            <span className="font-mono text-2xl font-semibold text-slate-900 tabular-nums">
              {metrics ? `${metrics.framingScore}` : '—'}
            </span>
            <span className="text-xs text-slate-500">
              {metrics ? POSTURE_LABEL[metrics.postureStatus] : 'Inactive'}
            </span>
          </div>
        </div>

        <div className="rounded-xl border border-slate-200 bg-white p-4">
          <div className="text-xs font-medium text-slate-500">Motion delta</div>
          <div className="mt-2 flex items-baseline justify-between gap-2">
            <span className="font-mono text-2xl font-semibold text-slate-900 tabular-nums">
              {metrics ? `${metrics.motionPercent.toFixed(1)}%` : '—'}
            </span>
            <span className="text-xs text-slate-500">Frame change</span>
          </div>
        </div>

        <div className="rounded-xl border border-slate-200 bg-white p-4">
          <div className="text-xs font-medium text-slate-500">Subject lighting</div>
          <div className="mt-2 flex items-baseline justify-between gap-2">
            <span className="font-mono text-2xl font-semibold text-slate-900 tabular-nums">
              {metrics ? `${metrics.luminance}` : '—'}
            </span>
            <span className="text-xs text-slate-500">
              {metrics ? LIGHTING_LABEL[metrics.lightingStatus] : '0–255 luma'}
            </span>
          </div>
        </div>
      </section>

      {/* Session timeline */}
      <section className="rounded-xl border border-slate-200 bg-white p-5">
        <div className="mb-4 flex flex-wrap items-baseline justify-between gap-2">
          <div>
            <h2 className="text-sm font-semibold text-slate-900">Session trend</h2>
            <p className="mt-0.5 text-xs text-slate-500">
              Live stillness and framing readings sampled every second while recording.
            </p>
          </div>
          {isRecording && (
            <span className="font-mono text-xs text-slate-500 tabular-nums">
              {timeline.length} samples logged
            </span>
          )}
        </div>
        <TrendChart points={timeline} />
      </section>
    </div>
  );
}
