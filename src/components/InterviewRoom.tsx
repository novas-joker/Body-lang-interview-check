import { useState } from 'react';
import { Square, Crosshair, Loader2 } from 'lucide-react';
import { formatDuration } from '../utils/analyzer';
import type { LiveHealthState } from '../hooks/useInterviewTracker';

interface InterviewRoomProps {
  attachVideoElement: (el: HTMLVideoElement | null) => void;
  sourceType: 'none' | 'webcam' | 'video';
  role: string;
  question: string;
  elapsedSec: number;
  health: LiveHealthState;
  workerStatus: string;
  submitting: boolean;
  submitError: string | null;
  onEndInterview: () => void;
  onCancel: () => void;
}

const MIN_REPORT_SECONDS = 15;

export function InterviewRoom({
  attachVideoElement,
  sourceType,
  role,
  question,
  elapsedSec,
  health,
  workerStatus,
  submitting,
  submitError,
  onEndInterview,
  onCancel,
}: InterviewRoomProps) {
  const [showGuide, setShowGuide] = useState(false);
  const meetsMinimum = elapsedSec >= MIN_REPORT_SECONDS;

  return (
    <div className="space-y-6">
      {/* Focused question header */}
      <section className="rounded-xl border border-slate-200 bg-white p-6">
        <div className="flex flex-wrap items-center justify-between gap-3 text-xs text-slate-500">
          <span>{role} · Mock interview in progress</span>
          <span className="font-mono text-sm font-medium text-slate-900 tabular-nums">
            {formatDuration(elapsedSec)}
          </span>
        </div>
        <h1 className="mt-3 text-xl sm:text-2xl font-semibold tracking-tight text-slate-900 text-balance leading-snug">
          {question}
        </h1>
      </section>

      {/* Main video canvas without distracting numerical scorecards */}
      <section className="grid grid-cols-1 gap-6 lg:grid-cols-12 items-start">
        <div className="lg:col-span-9">
          <div className="relative overflow-hidden rounded-xl border border-slate-200 bg-slate-900 aspect-video w-full">
            <video
              ref={attachVideoElement}
              playsInline
              muted
              autoPlay
              className={`h-full w-full object-cover ${sourceType === 'webcam' ? 'scale-x-[-1]' : ''}`}
            />

            {showGuide && (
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
                  stroke="rgba(255,255,255,0.45)"
                  strokeWidth="0.4"
                  strokeDasharray="2 1.5"
                />
                <line
                  x1="34"
                  y1="38"
                  x2="66"
                  y2="38"
                  stroke="rgba(255,255,255,0.35)"
                  strokeWidth="0.25"
                />
              </svg>
            )}

            <div className="pointer-events-none absolute top-4 left-4 flex items-center gap-2 rounded-md bg-slate-950/75 px-3 py-1.5 text-xs font-medium text-white">
              <span className="h-2 w-2 rounded-full bg-red-500" aria-hidden="true" />
              <span className="font-mono tabular-nums">REC {formatDuration(elapsedSec)}</span>
            </div>

            <div className="pointer-events-none absolute inset-x-0 bottom-0 bg-gradient-to-t from-slate-950/80 via-slate-950/25 to-transparent px-4 pb-3 pt-8 flex items-center justify-between text-xs text-slate-200">
              <span>
                {health.lowLightFlag
                  ? 'Low light detected — face a brighter light source'
                  : health.faceDetected
                    ? 'Face landmarks tracked locally'
                    : workerStatus}
              </span>
              <span>Scores withheld until report</span>
            </div>
          </div>
        </div>

        <aside className="lg:col-span-3 rounded-xl border border-slate-200 bg-white p-5 space-y-5">
          <div>
            <h2 className="text-sm font-semibold text-slate-900">Session controls</h2>
            <p className="mt-1 text-xs text-slate-500 leading-relaxed">
              Live numerical scores are hidden while you speak so you can focus on your answer.
            </p>
          </div>

          <div className="space-y-2 border-t border-slate-100 pt-4 text-xs text-slate-600">
            <div className="flex items-center justify-between">
              <span>Minimum duration</span>
              <span className="font-mono tabular-nums text-slate-900">
                {meetsMinimum ? 'Ready' : `${MIN_REPORT_SECONDS - elapsedSec}s left`}
              </span>
            </div>
            <div className="flex items-center justify-between">
              <span>Lighting check</span>
              <span className={health.lowLightFlag ? 'text-amber-700 font-medium' : 'text-teal-700 font-medium'}>
                {health.lowLightFlag ? 'Low light' : 'Balanced'}
              </span>
            </div>
            <div className="flex items-center justify-between">
              <span>Framing guide</span>
              <button
                type="button"
                onClick={() => setShowGuide((v) => !v)}
                className="inline-flex items-center gap-1 text-slate-700 hover:text-slate-900 font-medium cursor-pointer"
              >
                <Crosshair className="h-3.5 w-3.5" />
                {showGuide ? 'Hide' : 'Show'}
              </button>
            </div>
          </div>

          {submitError && (
            <div className="rounded-lg border border-amber-200 bg-amber-50 px-3 py-2 text-xs text-amber-800 leading-relaxed">
              {submitError}
            </div>
          )}

          <div className="space-y-2 pt-2 border-t border-slate-100">
            <button
              type="button"
              disabled={submitting || !meetsMinimum}
              onClick={onEndInterview}
              className="w-full inline-flex items-center justify-center gap-2 rounded-lg bg-teal-700 px-4 py-2.5 text-sm font-medium text-white hover:bg-teal-800 disabled:opacity-45 transition-colors cursor-pointer"
            >
              {submitting ? (
                <>
                  <Loader2 className="h-4 w-4 animate-spin" />
                  Generating Report…
                </>
              ) : (
                <>
                  <Square className="h-3.5 w-3.5" />
                  End &amp; Generate Report
                </>
              )}
            </button>
            <button
              type="button"
              disabled={submitting}
              onClick={onCancel}
              className="w-full rounded-lg border border-slate-200 bg-white px-4 py-2 text-xs font-medium text-slate-600 hover:bg-slate-50 hover:text-slate-900 disabled:opacity-45 transition-colors cursor-pointer"
            >
              Back to Setup
            </button>
          </div>
        </aside>
      </section>
    </div>
  );
}
