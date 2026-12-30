import { useRef, type ChangeEvent } from 'react';
import { Camera, Upload, Play, CheckCircle2, AlertTriangle, RotateCcw } from 'lucide-react';
import type { BaselineCalibration, TrackingPreferences } from '../types/telemetry';
import type { LiveHealthState } from '../hooks/useInterviewTracker';
import { INTERVIEW_QUESTION_SETS } from '../data/interviewPrompts';

interface SetupCheckProps {
  attachVideoElement: (el: HTMLVideoElement | null) => void;
  sourceActive: boolean;
  sourceType: 'none' | 'webcam' | 'video';
  cameraError: string | null;
  workerMode: 'loading' | 'mediapipe' | 'canvas-fallback';
  workerStatus: string;
  health: LiveHealthState;
  isCalibrating: boolean;
  calibrationProgress: number;
  baseline: BaselineCalibration | null;
  role: string;
  question: string;
  preferences: TrackingPreferences;
  onChangeRole: (role: string) => void;
  onChangeQuestion: (question: string) => void;
  onChangePreferences: (prefs: TrackingPreferences) => void;
  onStartCamera: () => Promise<boolean>;
  onLoadVideoFile: (file: File) => Promise<boolean>;
  onCalibrate: () => Promise<BaselineCalibration>;
  onEnterInterview: () => void;
}

export function SetupCheck({
  attachVideoElement,
  sourceActive,
  sourceType,
  cameraError,
  workerMode,
  workerStatus,
  health,
  isCalibrating,
  calibrationProgress,
  baseline,
  role,
  question,
  preferences,
  onChangeRole,
  onChangeQuestion,
  onChangePreferences,
  onStartCamera,
  onLoadVideoFile,
  onCalibrate,
  onEnterInterview,
}: SetupCheckProps) {
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const currentRoleSet =
    INTERVIEW_QUESTION_SETS.find((s) => s.role === role) ?? INTERVIEW_QUESTION_SETS[0];

  const handleFileChange = async (event: ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0];
    if (!file) return;
    await onLoadVideoFile(file);
    event.target.value = '';
  };

  const lightingOk = sourceActive && !health.lowLightFlag && health.luminance >= 72;
  const framingOk = sourceActive && (health.faceDetected || health.poseDetected);

  return (
    <div className="space-y-8">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <h1 className="text-2xl font-semibold tracking-tight text-slate-900 text-balance">
            Mock interview setup &amp; calibration
          </h1>
          <p className="mt-1 text-sm text-slate-500 max-w-2xl">
            Verify lighting, calibrate your neutral posture for 3 seconds, and choose which visual signals to include before starting your answer.
          </p>
        </div>
        <div className="text-xs text-slate-500">
          Video stays on your device · Only a compact numeric summary is sent at the end
        </div>
      </div>

      <section className="grid grid-cols-1 gap-6 lg:grid-cols-12 items-stretch">
        {/* Left: Live webcam preview + framing guide */}
        <div className="lg:col-span-7 flex flex-col">
          <div className="relative overflow-hidden rounded-xl border border-slate-200 bg-slate-900 aspect-video w-full">
            <video
              ref={attachVideoElement}
              playsInline
              muted
              autoPlay
              className={`h-full w-full object-cover ${sourceType === 'webcam' ? 'scale-x-[-1]' : ''} ${
                sourceActive ? 'opacity-100' : 'opacity-0'
              }`}
            />

            {sourceActive && (
              <svg
                className="pointer-events-none absolute inset-0 h-full w-full"
                viewBox="0 0 100 100"
                preserveAspectRatio="none"
                aria-hidden="true"
              >
                <rect
                  x="28"
                  y="14"
                  width="44"
                  height="72"
                  rx="2"
                  fill="none"
                  stroke={framingOk ? 'rgba(45,212,191,0.75)' : 'rgba(251,191,36,0.75)'}
                  strokeWidth="0.45"
                  strokeDasharray="2 1.5"
                />
                <line
                  x1="34"
                  y1="38"
                  x2="66"
                  y2="38"
                  stroke="rgba(255,255,255,0.4)"
                  strokeWidth="0.3"
                />
              </svg>
            )}

            {isCalibrating && (
              <div className="absolute inset-0 flex flex-col items-center justify-center bg-slate-950/65 px-6 text-center text-white">
                <div className="text-sm font-medium">
                  Sit comfortably and look toward the camera lens
                </div>
                <div className="mt-3 h-1.5 w-56 overflow-hidden rounded-full bg-white/20">
                  <div
                    className="h-full bg-teal-400 transition-[width] duration-100"
                    style={{ width: `${calibrationProgress}%` }}
                  />
                </div>
                <div className="mt-2 font-mono text-xs text-slate-200 tabular-nums">
                  Calibrating baseline · {calibrationProgress}%
                </div>
              </div>
            )}

            {sourceActive && !isCalibrating && (
              <div className="pointer-events-none absolute inset-x-0 bottom-0 bg-gradient-to-t from-slate-950/80 via-slate-950/30 to-transparent px-4 pb-3 pt-8 flex items-center justify-between text-xs text-slate-200">
                <span>
                  {sourceType === 'webcam' ? 'Live webcam' : 'Uploaded video clip'} · {workerStatus}
                </span>
                <span className="font-mono tabular-nums">
                  Luma {health.luminance}
                </span>
              </div>
            )}

            {!sourceActive && (
              <div className="absolute inset-0 flex flex-col items-center justify-center px-6 text-center bg-slate-900">
                <div className="mb-4 flex h-12 w-12 items-center justify-center rounded-xl border border-slate-700 bg-slate-800 text-slate-200">
                  <Camera className="h-6 w-6" />
                </div>
                <h2 className="text-lg font-semibold text-white">
                  Enable your webcam to begin setup
                </h2>
                <p className="mt-2 max-w-md text-sm text-slate-300 leading-relaxed">
                  Computer vision runs locally inside a browser Web Worker. No raw video frames or images leave your device.
                </p>
                {cameraError && (
                  <p className="mt-3 max-w-md rounded-lg border border-amber-500/40 bg-amber-950/60 px-3 py-2 text-xs text-amber-200">
                    {cameraError}
                  </p>
                )}
                <div className="mt-6 flex flex-wrap items-center justify-center gap-3">
                  <button
                    type="button"
                    onClick={() => void onStartCamera()}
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
            onChange={(e) => void handleFileChange(e)}
          />

          {/* Compact signal readiness strip */}
          <div className="mt-4 grid grid-cols-1 gap-3 sm:grid-cols-3">
            <div className="rounded-lg border border-slate-200 bg-white px-4 py-3">
              <div className="flex items-center justify-between gap-2 text-xs font-medium text-slate-500">
                <span>Front lighting</span>
                {sourceActive ? (
                  lightingOk ? (
                    <span className="inline-flex items-center gap-1 text-teal-700">
                      <CheckCircle2 className="h-3.5 w-3.5" /> Ready
                    </span>
                  ) : (
                    <span className="inline-flex items-center gap-1 text-amber-700">
                      <AlertTriangle className="h-3.5 w-3.5" /> Low light
                    </span>
                  )
                ) : (
                  <span>Waiting</span>
                )}
              </div>
              <div className="mt-1 font-mono text-sm text-slate-900 tabular-nums">
                {sourceActive ? `${health.luminance} / 255 luma` : '—'}
              </div>
            </div>

            <div className="rounded-lg border border-slate-200 bg-white px-4 py-3">
              <div className="flex items-center justify-between gap-2 text-xs font-medium text-slate-500">
                <span>Face &amp; posture</span>
                {sourceActive ? (
                  workerMode === 'loading' ? (
                    <span className="text-slate-500">Loading</span>
                  ) : framingOk ? (
                    <span className="inline-flex items-center gap-1 text-teal-700">
                      <CheckCircle2 className="h-3.5 w-3.5" /> Tracked
                    </span>
                  ) : (
                    <span className="inline-flex items-center gap-1 text-amber-700">
                      <AlertTriangle className="h-3.5 w-3.5" /> Not centered
                    </span>
                  )
                ) : (
                  <span>Waiting</span>
                )}
              </div>
              <div className="mt-1 text-sm text-slate-900">
                {!sourceActive
                  ? '—'
                  : workerMode === 'mediapipe'
                    ? health.poseDetected
                      ? 'Face & shoulders'
                      : health.faceDetected
                        ? 'Face detected'
                        : 'Move into frame'
                    : 'Lighting check mode'}
              </div>
            </div>

            <div className="rounded-lg border border-slate-200 bg-white px-4 py-3">
              <div className="flex items-center justify-between gap-2 text-xs font-medium text-slate-500">
                <span>Posture baseline</span>
                {baseline ? (
                  <span className="inline-flex items-center gap-1 text-teal-700">
                    <CheckCircle2 className="h-3.5 w-3.5" /> Calibrated
                  </span>
                ) : (
                  <span>Optional</span>
                )}
              </div>
              <div className="mt-1 font-mono text-sm text-slate-900 tabular-nums">
                {baseline ? `${baseline.sampleCount} samples` : 'Not set'}
              </div>
            </div>
          </div>

          {sourceActive && (
            <div className="mt-3 flex flex-wrap items-center gap-2">
              <button
                type="button"
                disabled={isCalibrating}
                onClick={() => void onCalibrate()}
                className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3.5 py-2 text-xs font-medium text-slate-800 hover:bg-slate-50 disabled:opacity-50 transition-colors cursor-pointer whitespace-nowrap"
              >
                <RotateCcw className="h-3.5 w-3.5" />
                {baseline ? 'Recalibrate 3s Baseline' : 'Run 3s Baseline Calibration'}
              </button>
              <button
                type="button"
                onClick={() => fileInputRef.current?.click()}
                className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3.5 py-2 text-xs font-medium text-slate-600 hover:text-slate-900 transition-colors cursor-pointer whitespace-nowrap"
              >
                <Upload className="h-3.5 w-3.5" />
                Switch Video Clip
              </button>
            </div>
          )}
        </div>

        {/* Right: Role, question & accessibility preferences */}
        <aside className="lg:col-span-5 flex flex-col justify-between rounded-xl border border-slate-200 bg-white p-6 space-y-6">
          <div className="space-y-5">
            <div>
              <h2 className="text-sm font-semibold text-slate-900">Interview context</h2>
              <p className="mt-0.5 text-xs text-slate-500">
                Used only to tailor your post-session coaching drills.
              </p>
            </div>

            <div className="space-y-1.5">
              <label htmlFor="interview-role" className="block text-xs font-medium text-slate-700">
                Target role
              </label>
              <select
                id="interview-role"
                value={role}
                onChange={(e) => {
                  const nextRole = e.target.value;
                  onChangeRole(nextRole);
                  const found = INTERVIEW_QUESTION_SETS.find((s) => s.role === nextRole);
                  if (found) onChangeQuestion(found.questions[0]);
                }}
                className="w-full rounded-lg border border-slate-200 bg-white px-3 py-2 text-sm text-slate-900 focus:border-teal-600 focus:outline-none focus:ring-2 focus:ring-teal-600/20"
              >
                {INTERVIEW_QUESTION_SETS.map((set) => (
                  <option key={set.role} value={set.role}>
                    {set.role}
                  </option>
                ))}
              </select>
            </div>

            <div className="space-y-1.5">
              <label htmlFor="interview-question" className="block text-xs font-medium text-slate-700">
                Practice question
              </label>
              <textarea
                id="interview-question"
                rows={3}
                value={question}
                onChange={(e) => onChangeQuestion(e.target.value)}
                className="w-full rounded-lg border border-slate-200 bg-white px-3 py-2 text-sm text-slate-900 placeholder:text-slate-400 focus:border-teal-600 focus:outline-none focus:ring-2 focus:ring-teal-600/20 resize-none"
              />
              <div className="flex flex-wrap gap-x-3 gap-y-1 pt-1">
                {currentRoleSet.questions.map((q, idx) => (
                  <button
                    key={q}
                    type="button"
                    onClick={() => onChangeQuestion(q)}
                    className={`text-xs transition-colors cursor-pointer whitespace-nowrap ${
                      question === q
                        ? 'font-medium text-teal-700 underline underline-offset-4'
                        : 'text-slate-500 hover:text-slate-900'
                    }`}
                  >
                    Prompt {idx + 1}
                  </button>
                ))}
              </div>
            </div>

            <div className="border-t border-slate-100 pt-4 space-y-3">
              <div>
                <h3 className="text-xs font-semibold text-slate-900">
                  Optional metric toggles
                </h3>
                <p className="mt-1 text-xs text-slate-500 leading-relaxed">
                  Eye contact and facial expressiveness are optional visual baselines, not universal communication rules. Disable any metric you prefer not to track.
                </p>
              </div>

              <label className="flex items-start gap-3 cursor-pointer">
                <input
                  type="checkbox"
                  checked={preferences.gaze_enabled}
                  onChange={(e) =>
                    onChangePreferences({
                      ...preferences,
                      gaze_enabled: e.target.checked,
                    })
                  }
                  className="mt-0.5 h-4 w-4 rounded border-slate-300 text-teal-700 focus:ring-teal-600"
                />
                <span>
                  <span className="block text-sm font-medium text-slate-900">
                    Include camera gaze ratio
                  </span>
                  <span className="block text-xs text-slate-500">
                    Tracks approximate screen/lens orientation and prolonged downward gaze.
                  </span>
                </span>
              </label>

              <label className="flex items-start gap-3 cursor-pointer">
                <input
                  type="checkbox"
                  checked={preferences.expression_enabled}
                  onChange={(e) =>
                    onChangePreferences({
                      ...preferences,
                      expression_enabled: e.target.checked,
                    })
                  }
                  className="mt-0.5 h-4 w-4 rounded border-slate-300 text-teal-700 focus:ring-teal-600"
                />
                <span>
                  <span className="block text-sm font-medium text-slate-900">
                    Include rough expression cues
                  </span>
                  <span className="block text-xs text-slate-500">
                    Summarizes smile and brow movement counts (never interpreted as emotions).
                  </span>
                </span>
              </label>
            </div>
          </div>

          <div className="pt-2 border-t border-slate-100 space-y-2">
            <button
              type="button"
              disabled={!sourceActive || isCalibrating || question.trim().length < 5}
              onClick={onEnterInterview}
              className="w-full rounded-lg bg-teal-700 px-4 py-2.5 text-sm font-medium text-white hover:bg-teal-800 disabled:opacity-45 transition-colors cursor-pointer"
            >
              Start Mock Interview
            </button>
            <p className="text-center text-xs text-slate-500">
              Minimum 15 seconds required to generate a coaching report.
            </p>
          </div>
        </aside>
      </section>
    </div>
  );
}
