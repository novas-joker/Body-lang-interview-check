import { Check, RotateCcw } from 'lucide-react';
import { ChecklistItem } from '../types';

interface PrepChecklistProps {
  items: ChecklistItem[];
  onToggle: (id: string) => void;
  onReset: () => void;
}

const CATEGORIES: ChecklistItem['category'][] = [
  'Camera & Framing',
  'Posture & Presence',
  'Lighting & Background',
];

export function PrepChecklist({ items, onToggle, onReset }: PrepChecklistProps) {
  const completed = items.filter((item) => item.checked).length;

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <h1 className="text-xl font-semibold tracking-tight text-slate-900">
            Pre-interview setup checklist
          </h1>
          <p className="mt-1 text-sm text-slate-500">
            {completed} of {items.length} checks completed · Saved locally in this browser
          </p>
        </div>

        <button
          type="button"
          onClick={onReset}
          className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-xs font-medium text-slate-600 hover:text-slate-900 transition-colors cursor-pointer"
        >
          <RotateCcw className="h-3.5 w-3.5" />
          Reset checks
        </button>
      </div>

      {/* Simple progress bar */}
      <div className="h-2 w-full overflow-hidden rounded-full bg-slate-200">
        <div
          className="h-full bg-teal-700 transition-[width] duration-200"
          style={{ width: `${items.length ? (completed / items.length) * 100 : 0}%` }}
        />
      </div>

      <div className="grid grid-cols-1 gap-6 lg:grid-cols-3">
        {CATEGORIES.map((category) => {
          const groupItems = items.filter((i) => i.category === category);
          const groupDone = groupItems.filter((i) => i.checked).length;

          return (
            <section
              key={category}
              className="rounded-xl border border-slate-200 bg-white p-5 flex flex-col"
            >
              <div className="mb-4 flex items-baseline justify-between border-b border-slate-100 pb-3">
                <h2 className="text-sm font-semibold text-slate-900">{category}</h2>
                <span className="font-mono text-xs text-slate-500 tabular-nums">
                  {groupDone}/{groupItems.length}
                </span>
              </div>

              <div className="space-y-4">
                {groupItems.map((item) => (
                  <button
                    key={item.id}
                    type="button"
                    onClick={() => onToggle(item.id)}
                    className="group flex w-full items-start gap-3 text-left cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-teal-600 rounded"
                  >
                    <span
                      className={`mt-0.5 flex h-5 w-5 shrink-0 items-center justify-center rounded border transition-colors ${
                        item.checked
                          ? 'border-teal-700 bg-teal-700 text-white'
                          : 'border-slate-300 bg-white group-hover:border-teal-600'
                      }`}
                    >
                      {item.checked && <Check className="h-3.5 w-3.5" strokeWidth={2.5} />}
                    </span>
                    <div>
                      <div
                        className={`text-sm font-medium transition-colors ${
                          item.checked ? 'text-slate-400 line-through' : 'text-slate-900'
                        }`}
                      >
                        {item.title}
                      </div>
                      <p className="mt-1 text-xs leading-relaxed text-slate-500">{item.detail}</p>
                    </div>
                  </button>
                ))}
              </div>
            </section>
          );
        })}
      </div>
    </div>
  );
}
