import { useState } from 'react';
import { CheckCircle2, AlertTriangle, RotateCcw, Code2 } from 'lucide-react';
import type {
  CoachingReportResponse,
  SessionTelemetryRequest,
  TimelineEvent,
} from '../types/telemetry';
import { formatDuration } from '../utils/analyzer';

interface CoachingReportProps {
  telemetry: SessionTelemetryRequest;
  report: CoachingReportResponse;
  onPracticeAgain: () => void;
  onViewHistory: () => void;
}

const EVENT_LABEL: Record<TimelineEvent['event'], string> = {
  prolonged_downward_gaze: 'Prolonged downward gaze',
  shoulder_slouch: 'Shoulder posture drift',
  hand_to_face: 'Hand near face',
};

export function CoachingReport({
  telemetry,
  report,
  onPracticeAgain,
  onViewHistory,
}: CoachingReportProps) {
  const [showPayload, setShowPayload] = useState(false);

  const gazeEnabled = telemetry.tracking_preferences?.gaze_enabled ?? true;
  const expressionEnabled = telemetry.tracking_preferences?.expression_enabled ?? true;
  const duration = telemetry.interview_context.duration_seconds;
  const payloadBytes = new Blob([JSON.stringify(telemetry)]).size;

  const pct = (ratio: number) => `${Math.round(ratio * 100)}%`;

  return (
    <div className="space-y-8">
      {/* Header & reliability summary */}
      <section className="rounded-xl border border-slate-200 bg-white p-6">
        <div className="flex flex-wrap items-start justify-between gap-4">
          <div className="space-y-2 max-w-3xl">
            <div className="flex flex-wrap items-center gap-2 text-xs text-slate-500">
              <span>{telemetry.interview_context.role}</span>
              <span aria-hidden="true">·</span>
              <span className="font-mono tabular-nums">{formatDuration(duration)}</span>
              <span aria-hidden="true">·</span>
              <span
                className={`inline-flex items-center gap-1 font-medium ${
                  report.is_reliable ? 'text-teal-700' : 'text-amber-700'
                }`}
              >
                {report.is_reliable ? (
                  <>
                    <CheckCircle2 className="h-3.5 w-3.5" />
                    Reliable tracking ({pct(telemetry.reliability.face_tracked_ratio)} face visible)
                  </>
                ) : (
                  <>
                    <AlertTriangle className="h-3.5 w-3.5" />
                    Low reliability gate triggered
                  </>
                )}
              </span>
            </div>
            <h1 className="text-2xl font-semibold tracking-tight text-slate-900 text-balance">
              Session coaching report
            </h1>
            <p className="text-sm text-slate-600 leading-relaxed">
              {report.summary}
            </p>
            <p className="text-xs text-slate-500 pt-1">
              Question: &ldquo;{telemetry.interview_context.question}&rdquo;
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={onViewHistory}
              className="rounded-lg border border-slate-200 bg-white px-4 py-2 text-sm font-medium text-slate-700 hover:bg-slate-50 transition-colors cursor-pointer whitespace-nowrap"
            >
              View History
            </button>
            <button
              type="button"
              onClick={onPracticeAgain}
              className="inline-flex items-center gap-1.5 rounded-lg bg-teal-700 px-4 py-2 text-sm font-medium text-white hover:bg-teal-800 transition-colors cursor-pointer whitespace-nowrap"
            >
              <RotateCcw className="h-3.5 w-3.5" />
              Practice Another Question
            </button>
          </div>
        </div>
      </section>

      {/* Grounded measurements grid */}
      <section className="grid grid-cols-2 gap-4 lg:grid-cols-4">
        <div className="rounded-xl border border-slate-200 bg-white p-4">
          <div className="text-xs font-medium text-slate-500">Camera gaze ratio</div>
          <div className="mt-2 flex items-baseline justify-between gap-2">
            <span className="font-mono text-2xl font-semibold text-slate-900 tabular-nums">
              {gazeEnabled ? pct(telemetry.metrics.camera_gaze_ratio) : 'Off'}
            </span>
            <span className="text-xs text-slate-500">
              {gazeEnabled ? `${telemetry.metrics.looking_down_streaks} down streaks` : 'Opted out'}
            </span>
          </div>
        </div>

        <div className="rounded-xl border border-slate-200 bg-white p-4">
          <div className="text-xs font-medium text-slate-500">Posture slouch time</div>
          <div className="mt-2 flex items-baseline justify-between gap-2">
            <span className="font-mono text-2xl font-semibold text-slate-900 tabular-nums">
              {telemetry.metrics.posture_slouch_seconds}s
            </span>
            <span className="text-xs text-slate-500">of {duration}s</span>
          </div>
        </div>

        <div className="rounded-xl border border-slate-200 bg-white p-4">
          <div className="text-xs font-medium text-slate-500">Hand-to-face events</div>
          <div className="mt-2 flex items-baseline justify-between gap-2">
            <span className="font-mono text-2xl font-semibold text-slate-900 tabular-nums">
              {telemetry.metrics.hand_to_face_count}
            </span>
            <span className="text-xs text-slate-500">Debounced count</span>
          </div>
        </div>

        <div className="rounded-xl border border-slate-200 bg-white p-4">
          <div className="text-xs font-medium text-slate-500">Expression cues (rough)</div>
          <div className="mt-2 flex items-baseline justify-between gap-2">
            <span className="font-mono text-2xl font-semibold text-slate-900 tabular-nums">
              {expressionEnabled ? pct(telemetry.metrics.smile_ratio) : 'Off'}
            </span>
            <span className="text-xs text-slate-500">
              {expressionEnabled
                ? `Brow ${pct(telemetry.metrics.brow_tension_ratio)}`
                : 'Opted out'}
            </span>
          </div>
        </div>
      </section>

      {/* Strengths and improvements */}
      <section className="grid grid-cols-1 gap-6 lg:grid-cols-12 items-start">
        <div className="lg:col-span-5 rounded-xl border border-slate-200 bg-white p-6">
          <h2 className="text-sm font-semibold text-slate-900 border-b border-slate-100 pb-3">
            Observed strengths
          </h2>
          {report.strengths.length > 0 ? (
            <ul className="mt-4 space-y-3">
              {report.strengths.map((item) => (
                <li key={item} className="text-sm text-slate-700 leading-relaxed flex items-start gap-2.5">
                  <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0 text-teal-700" />
                  <span>{item}</span>
                </li>
              ))}
            </ul>
          ) : (
            <p className="mt-4 text-sm text-slate-500 leading-relaxed">
              No delivery strengths were scored because tracking reliability did not meet the 75% face visibility and lighting threshold.
            </p>
          )}
        </div>

        <div className="lg:col-span-7 rounded-xl border border-slate-200 bg-white p-6">
          <h2 className="text-sm font-semibold text-slate-900 border-b border-slate-100 pb-3">
            Habits to refine &amp; next-attempt drills
          </h2>
          <div className="mt-4 divide-y divide-slate-100">
            {report.improvements.map((item) => (
              <div key={item.habit} className="py-4 first:pt-0 last:pb-0 space-y-2">
                <h3 className="text-sm font-semibold text-slate-900">{item.habit}</h3>
                <p className="text-xs text-slate-500 leading-relaxed">
                  <span className="font-medium text-slate-700">Evidence:</span> {item.evidence}
                </p>
                <p className="text-sm text-slate-700 leading-relaxed">
                  <span className="font-medium text-teal-800">Next drill:</span> {item.drill}
                </p>
              </div>
            ))}
          </div>
        </div>
      </section>

      {/* Timeline markers */}
      <section className="rounded-xl border border-slate-200 bg-white p-6">
        <div className="flex flex-wrap items-baseline justify-between gap-2 border-b border-slate-100 pb-3">
          <div>
            <h2 className="text-sm font-semibold text-slate-900">Session timeline events</h2>
            <p className="mt-0.5 text-xs text-slate-500">
              Discrete physical cues detected after 1-second smoothing and hysteresis debouncing.
            </p>
          </div>
          <span className="font-mono text-xs text-slate-500 tabular-nums">
            {telemetry.timeline_events.length} events
          </span>
        </div>

        {telemetry.timeline_events.length > 0 ? (
          <div className="mt-4 space-y-4">
            {/* Clean visual timeline bar */}
            <div className="relative h-8 rounded-lg bg-slate-100 border border-slate-200 overflow-hidden">
              {telemetry.timeline_events.map((evt, idx) => {
                const leftPct = Math.max(1, Math.min(98, (evt.second / Math.max(1, duration)) * 100));
                const colorClass =
                  evt.event === 'shoulder_slouch'
                    ? 'bg-amber-600'
                    : evt.event === 'hand_to_face'
                      ? 'bg-slate-700'
                      : 'bg-teal-700';
                return (
                  <div
                    key={`${evt.event}-${evt.second}-${idx}`}
                    title={`${formatDuration(evt.second)} · ${EVENT_LABEL[evt.event]}`}
                    className={`absolute top-1 bottom-1 w-1.5 rounded-sm ${colorClass}`}
                    style={{ left: `${leftPct}%` }}
                  />
                );
              })}
            </div>

            <div className="divide-y divide-slate-100">
              {telemetry.timeline_events.map((evt, idx) => (
                <div
                  key={`${evt.event}-${evt.second}-row-${idx}`}
                  className="flex items-center justify-between gap-4 py-2 text-sm"
                >
                  <div className="flex items-center gap-3">
                    <span className="font-mono text-xs text-slate-500 tabular-nums w-12">
                      {formatDuration(evt.second)}
                    </span>
                    <span className="text-slate-900">{EVENT_LABEL[evt.event]}</span>
                  </div>
                  <span className="font-mono text-xs text-slate-500 tabular-nums">
                    {evt.duration_sec ? `${evt.duration_sec}s` : 'Single count'}
                  </span>
                </div>
              ))}
            </div>
          </div>
        ) : (
          <p className="mt-4 text-sm text-slate-500">
            No sustained downward-gaze streaks, shoulder slouch intervals, or hand-to-face events crossed threshold during this session.
          </p>
        )}
      </section>

      {/* Transparent privacy payload inspector */}
      <section className="rounded-xl border border-slate-200 bg-white p-5">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h2 className="text-sm font-semibold text-slate-900">Privacy verification</h2>
            <p className="mt-0.5 text-xs text-slate-500">
              Only this {payloadBytes.toLocaleString()} byte JSON summary was transmitted to <code className="font-mono text-slate-700">POST /api/v1/report</code>. Zero video frames or facial meshes left your browser.
            </p>
          </div>
          <button
            type="button"
            onClick={() => setShowPayload((v) => !v)}
            className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50 transition-colors cursor-pointer whitespace-nowrap"
          >
            <Code2 className="h-3.5 w-3.5" />
            {showPayload ? 'Hide JSON payload' : 'Inspect JSON payload'}
          </button>
        </div>

        {showPayload && (
          <pre className="mt-4 max-h-80 overflow-auto rounded-lg bg-slate-950 p-4 font-mono text-xs text-slate-100 leading-relaxed">
            {JSON.stringify(telemetry, null, 2)}
          </pre>
        )}
      </section>
    </div>
  );
}
