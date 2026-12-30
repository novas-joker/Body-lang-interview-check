import { AppTab } from '../types';

interface TopBarProps {
  activeTab: AppTab;
  onSelectTab: (tab: AppTab) => void;
  sessionCount: number;
  isRecording: boolean;
  cameraActive: boolean;
  onPrimaryAction: () => void;
}

const NAV_ITEMS: { id: AppTab; label: string }[] = [
  { id: 'interview', label: 'Mock Interview' },
  { id: 'studio', label: 'Live Studio' },
  { id: 'history', label: 'History' },
  { id: 'checklist', label: 'Checklist' },
];

export function TopBar({
  activeTab,
  onSelectTab,
  sessionCount,
  isRecording,
  cameraActive,
  onPrimaryAction,
}: TopBarProps) {
  const primaryLabel =
    activeTab === 'studio'
      ? isRecording
        ? 'End Session'
        : cameraActive
          ? 'Start Session'
          : 'Enable Camera'
      : 'Practice Now';

  return (
    <header className="sticky top-0 z-20 border-b border-slate-200 bg-white/95 backdrop-blur-sm">
      <div className="mx-auto flex h-16 max-w-6xl items-center justify-between gap-8 px-4 sm:px-6 lg:px-8">
        {/* Zone 1: Single text element wordmark */}
        <button
          type="button"
          onClick={() => onSelectTab('studio')}
          className="text-lg font-bold tracking-tight text-slate-900 whitespace-nowrap shrink-0 cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-teal-600 focus-visible:ring-offset-2 rounded"
        >
          PostureLens
        </button>

        {/* Zone 2: Clean single-line text navigation */}
        <nav className="flex h-full items-center gap-6 overflow-x-auto" aria-label="Main navigation">
          {NAV_ITEMS.map((item) => {
            const active = activeTab === item.id;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => onSelectTab(item.id)}
                className={`relative flex h-full items-center text-sm font-medium whitespace-nowrap shrink-0 transition-colors cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-teal-600 focus-visible:ring-inset rounded ${
                  active ? 'text-slate-900' : 'text-slate-500 hover:text-slate-900'
                }`}
              >
                {item.label}
                {item.id === 'history' && sessionCount > 0 && (
                  <span className="ml-1.5 font-mono text-xs text-slate-400 tabular-nums">
                    {sessionCount}
                  </span>
                )}
                {active && (
                  <span className="absolute inset-x-0 bottom-0 h-0.5 bg-teal-700" />
                )}
              </button>
            );
          })}
        </nav>

        {/* Zone 3: Single primary action */}
        <div className="shrink-0">
          <button
            type="button"
            onClick={onPrimaryAction}
            className={`px-4 py-2 text-sm font-medium rounded-lg whitespace-nowrap shrink-0 transition-colors cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-offset-2 ${
              isRecording
                ? 'bg-red-600 text-white hover:bg-red-700 focus-visible:ring-red-600'
                : 'bg-teal-700 text-white hover:bg-teal-800 focus-visible:ring-teal-700'
            }`}
          >
            {primaryLabel}
          </button>
        </div>
      </div>
    </header>
  );
}
