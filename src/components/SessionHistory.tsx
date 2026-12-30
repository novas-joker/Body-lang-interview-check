import { useState } from 'react';
import { Trash2, Search } from 'lucide-react';
import { PracticeSession } from '../types';
import { formatDuration } from '../utils/analyzer';
import { TrendChart } from './TrendChart';

interface SessionHistoryProps {
  sessions: PracticeSession[];
  onDeleteSession: (id: string) => void;
  onGoToStudio: () => void;
  onOpenReport?: (session: PracticeSession) => void;
}

export function SessionHistory({
  sessions,
  onDeleteSession,
  onGoToStudio,
  onOpenReport,
}: SessionHistoryProps) {
  const [query, setQuery] = useState('');
  const [selectedId, setSelectedId] = useState<string | null>(sessions[0]?.id ?? null);

  const filtered = sessions.filter((s) =>
    s.label.toLowerCase().includes(query.trim().toLowerCase())
  );

  const selected =
    filtered.find((s) => s.id === selectedId) ?? filtered[0] ?? null;

  if (sessions.length === 0) {
    return (
      <section className="rounded-xl border border-slate-200 bg-white px-6 py-16 text-center">
        <h2 className="text-lg font-semibold text-slate-900">No saved practice sessions yet</h2>
        <p className="mx-auto mt-2 max-w-md text-sm text-slate-500 leading-relaxed">
          Record a mock answer in Live Studio to save stillness, framing alignment, and lighting averages locally in your browser.
        </p>
        <button
          type="button"
          onClick={onGoToStudio}
          className="mt-6 rounded-lg bg-teal-700 px-4 py-2 text-sm font-medium text-white hover:bg-teal-800 transition-colors cursor-pointer"
        >
          Open Live Studio
        </button>
      </section>
    );
  }

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="text-xl font-semibold tracking-tight text-slate-900">Practice history</h1>
          <p className="mt-1 text-sm text-slate-500">
            {sessions.length} saved {sessions.length === 1 ? 'session' : 'sessions'} · Stored locally in this browser
          </p>
        </div>

        <div className="relative w-full sm:w-64">
          <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
          <input
            type="text"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Filter by session label"
            className="w-full rounded-lg border border-slate-200 bg-white py-2 pl-9 pr-3 text-sm text-slate-900 placeholder:text-slate-400 focus:border-teal-600 focus:outline-none focus:ring-2 focus:ring-teal-600/20"
          />
        </div>
      </div>

      <section className="overflow-hidden rounded-xl border border-slate-200 bg-white">
        <div className="overflow-x-auto">
          <table className="w-full text-left text-sm">
            <thead className="border-b border-slate-200 bg-slate-50 text-xs font-medium text-slate-500">
              <tr>
                <th className="px-4 py-3">Session</th>
                <th className="px-4 py-3">Source</th>
                <th className="px-4 py-3 text-right">Duration</th>
                <th className="px-4 py-3 text-right">Stillness</th>
                <th className="px-4 py-3 text-right">Framing</th>
                <th className="px-4 py-3 text-right">Lighting</th>
                <th className="px-4 py-3 text-right">Action</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {filtered.map((session) => {
                const isSelected = selected?.id === session.id;
                return (
                  <tr
                    key={session.id}
                    onClick={() => setSelectedId(session.id)}
                    className={`cursor-pointer transition-colors ${
                      isSelected ? 'bg-teal-50/50' : 'hover:bg-slate-50'
                    }`}
                  >
                    <td className="px-4 py-3">
                      <div className="font-medium text-slate-900">{session.label}</div>
                      <div className="text-xs text-slate-500">
                        {new Date(session.startedAt).toLocaleString()}
                      </div>
                    </td>
                    <td className="px-4 py-3 text-slate-600 capitalize">{session.source}</td>
                    <td className="px-4 py-3 text-right font-mono text-slate-700 tabular-nums">
                      {formatDuration(session.durationSec)}
                    </td>
                    <td className="px-4 py-3 text-right font-mono text-slate-900 tabular-nums">
                      {session.avgStillness}
                    </td>
                    <td className="px-4 py-3 text-right font-mono text-slate-900 tabular-nums">
                      {session.avgFraming}
                    </td>
                    <td className="px-4 py-3 text-right font-mono text-slate-700 tabular-nums">
                      {session.avgLuminance}
                    </td>
                    <td className="px-4 py-3 text-right">
                      <button
                        type="button"
                        onClick={(e) => {
                          e.stopPropagation();
                          onDeleteSession(session.id);
                        }}
                        aria-label={`Delete ${session.label}`}
                        className="inline-flex h-8 w-8 items-center justify-center rounded-md text-slate-400 hover:bg-red-50 hover:text-red-600 transition-colors cursor-pointer"
                      >
                        <Trash2 className="h-4 w-4" />
                      </button>
                    </td>
                  </tr>
                );
              })}
              {filtered.length === 0 && (
                <tr>
                  <td colSpan={7} className="px-4 py-8 text-center text-sm text-slate-500">
                    No sessions match &ldquo;{query}&rdquo;.
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>
      </section>

      {selected && (
        <section className="rounded-xl border border-slate-200 bg-white p-5">
          <div className="mb-4 flex flex-wrap items-baseline justify-between gap-2">
            <div>
              <h2 className="text-sm font-semibold text-slate-900">
                {selected.label}
                {selected.report ? ' · Coached interview report' : ''}
              </h2>
              <p className="mt-0.5 text-xs text-slate-500">
                {selected.question
                  ? selected.question
                  : `Average motion ${selected.avgMotionPercent.toFixed(1)}% · Peak motion ${selected.peakMotionPercent.toFixed(1)}%`}
              </p>
            </div>
            <div className="flex items-center gap-3">
              {selected.alertsTriggered.length > 0 && (
                <div className="text-xs text-amber-700">
                  Alerts: {selected.alertsTriggered.join(' · ')}
                </div>
              )}
              {selected.report && selected.telemetry && onOpenReport && (
                <button
                  type="button"
                  onClick={() => onOpenReport(selected)}
                  className="rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-xs font-medium text-teal-800 hover:bg-teal-50 transition-colors cursor-pointer whitespace-nowrap"
                >
                  Open Full Report
                </button>
              )}
            </div>
          </div>
          {selected.report ? (
            <p className="text-sm text-slate-600 leading-relaxed">
              {selected.report.summary}
            </p>
          ) : (
            <TrendChart points={selected.timeline} height={180} />
          )}
        </section>
      )}
    </div>
  );
}
