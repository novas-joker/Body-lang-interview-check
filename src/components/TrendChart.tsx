import { TimelinePoint } from '../types';
import { formatDuration } from '../utils/analyzer';

interface TrendChartProps {
  points: TimelinePoint[];
  height?: number;
}

export function TrendChart({ points, height = 160 }: TrendChartProps) {
  const width = 640;
  const padLeft = 34;
  const padRight = 14;
  const padTop = 14;
  const padBottom = 26;
  const plotW = width - padLeft - padRight;
  const plotH = height - padTop - padBottom;

  if (points.length < 2) {
    return (
      <div
        className="flex items-center justify-center rounded-lg border border-dashed border-slate-200 bg-slate-50/70 text-sm text-slate-500"
        style={{ height }}
      >
        Start a session or feed video to plot stillness and framing over time.
      </div>
    );
  }

  const minSec = points[0].elapsedSec;
  const maxSec = Math.max(points[points.length - 1].elapsedSec, minSec + 1);
  const xFor = (sec: number) => padLeft + ((sec - minSec) / (maxSec - minSec)) * plotW;
  const yFor = (val: number) => padTop + (1 - Math.max(0, Math.min(100, val)) / 100) * plotH;

  const stillnessPath = points
    .map((p, idx) => `${idx === 0 ? 'M' : 'L'} ${xFor(p.elapsedSec).toFixed(1)} ${yFor(p.stillnessScore).toFixed(1)}`)
    .join(' ');

  const framingPath = points
    .map((p, idx) => `${idx === 0 ? 'M' : 'L'} ${xFor(p.elapsedSec).toFixed(1)} ${yFor(p.framingScore).toFixed(1)}`)
    .join(' ');

  const gridTicks = [0, 50, 100];

  return (
    <div className="w-full">
      <svg
        viewBox={`0 0 ${width} ${height}`}
        className="w-full h-auto overflow-visible"
        role="img"
        aria-label="Session stillness and framing trend chart"
      >
        {gridTicks.map((tick) => {
          const y = yFor(tick);
          return (
            <g key={tick}>
              <line
                x1={padLeft}
                y1={y}
                x2={width - padRight}
                y2={y}
                stroke="#e2e8f0"
                strokeWidth="1"
              />
              <text
                x={padLeft - 8}
                y={y + 4}
                textAnchor="end"
                className="fill-slate-400 font-mono text-[10px]"
              >
                {tick}
              </text>
            </g>
          );
        })}

        <path
          d={framingPath}
          fill="none"
          stroke="#64748b"
          strokeWidth="2"
          strokeDasharray="4 3"
          strokeLinejoin="round"
        />
        <path
          d={stillnessPath}
          fill="none"
          stroke="#0f766e"
          strokeWidth="2.25"
          strokeLinejoin="round"
        />

        <text
          x={padLeft}
          y={height - 6}
          className="fill-slate-400 font-mono text-[10px]"
        >
          {formatDuration(minSec)}
        </text>
        <text
          x={width - padRight}
          y={height - 6}
          textAnchor="end"
          className="fill-slate-400 font-mono text-[10px]"
        >
          {formatDuration(maxSec)}
        </text>
      </svg>
      <div className="mt-2 flex items-center gap-5 text-xs text-slate-500">
        <span className="inline-flex items-center gap-2">
          <span className="inline-block h-0.5 w-4 bg-teal-700" aria-hidden="true" />
          Stillness index
        </span>
        <span className="inline-flex items-center gap-2">
          <span
            className="inline-block h-0.5 w-4 border-t-2 border-dashed border-slate-500"
            aria-hidden="true"
          />
          Framing alignment
        </span>
      </div>
    </div>
  );
}
