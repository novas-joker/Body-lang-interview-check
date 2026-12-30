import { useState, useCallback } from 'react';
import { AppTab, ChecklistItem, PracticeSession } from './types';
import type { CoachingReportResponse, SessionTelemetryRequest } from './types/telemetry';
import {
  DEFAULT_CHECKLIST,
  loadChecklist,
  loadSessions,
  saveChecklist,
  saveSessions,
} from './utils/storage';
import { TopBar } from './components/TopBar';
import { MockInterviewFlow } from './components/MockInterviewFlow';
import { LiveStudio } from './components/LiveStudio';
import { SessionHistory } from './components/SessionHistory';
import { PrepChecklist } from './components/PrepChecklist';

export default function App() {
  const [activeTab, setActiveTab] = useState<AppTab>('interview');
  const [sessions, setSessions] = useState<PracticeSession[]>(() => loadSessions());
  const [checklist, setChecklist] = useState<ChecklistItem[]>(() => loadChecklist());
  const [sourceActive, setSourceActive] = useState(false);
  const [isRecording, setIsRecording] = useState(false);
  const [startSignal, setStartSignal] = useState(0);
  const [stopSignal, setStopSignal] = useState(0);
  const [openedReport, setOpenedReport] = useState<{
    telemetry: SessionTelemetryRequest;
    report: CoachingReportResponse;
  } | null>(null);

  const handlePrimaryAction = () => {
    if (activeTab === 'studio') {
      if (isRecording) {
        setIsRecording(false);
        setStopSignal((n) => n + 1);
        return;
      }
      if (sourceActive) {
        setIsRecording(true);
        setStartSignal((n) => n + 1);
        return;
      }
      setStartSignal((n) => n + 1);
      return;
    }

    setOpenedReport(null);
    setActiveTab('interview');
  };

  const handleSaveSession = useCallback((session: PracticeSession) => {
    setSessions((prev) => {
      const next = [session, ...prev].slice(0, 50);
      saveSessions(next);
      return next;
    });
  }, []);

  const handleDeleteSession = (id: string) => {
    setSessions((prev) => {
      const next = prev.filter((s) => s.id !== id);
      saveSessions(next);
      return next;
    });
  };

  const handleOpenReport = (session: PracticeSession) => {
    if (session.telemetry && session.report) {
      setOpenedReport({
        telemetry: session.telemetry,
        report: session.report,
      });
      setActiveTab('interview');
    }
  };

  const handleToggleChecklist = (id: string) => {
    setChecklist((prev) => {
      const next = prev.map((item) =>
        item.id === id ? { ...item, checked: !item.checked } : item
      );
      saveChecklist(next);
      return next;
    });
  };

  const handleResetChecklist = () => {
    setChecklist(DEFAULT_CHECKLIST);
    saveChecklist(DEFAULT_CHECKLIST);
  };

  return (
    <div className="min-h-screen bg-slate-50 text-slate-900 flex flex-col">
      <TopBar
        activeTab={activeTab}
        onSelectTab={(tab) => {
          if (tab !== 'interview') {
            setOpenedReport(null);
          }
          setActiveTab(tab);
        }}
        sessionCount={sessions.length}
        isRecording={isRecording}
        cameraActive={sourceActive}
        onPrimaryAction={handlePrimaryAction}
      />

      <main className="mx-auto w-full max-w-6xl flex-1 px-4 py-8 sm:px-6 lg:px-8">
        {activeTab === 'interview' && (
          <MockInterviewFlow
            key={openedReport ? `report_${openedReport.telemetry.interview_context.question}` : 'new_interview'}
            onSaveSession={handleSaveSession}
            onViewHistory={() => setActiveTab('history')}
            initialReport={openedReport}
            onClearInitialReport={() => setOpenedReport(null)}
          />
        )}

        {activeTab === 'studio' && (
          <div className="space-y-6">
            <div>
              <h1 className="text-2xl font-semibold tracking-tight text-slate-900 text-balance">
                Interview body language monitor
              </h1>
              <p className="mt-1 text-sm text-slate-500">
                Real-time framing alignment, stillness tracking, and lighting feedback powered locally in your browser.
              </p>
            </div>
            <LiveStudio
              sourceActive={sourceActive}
              setSourceActive={setSourceActive}
              isRecording={isRecording}
              onStopRecording={handleSaveSession}
              onStartRecordingSignal={startSignal}
              onStopRecordingSignal={stopSignal}
            />
          </div>
        )}

        {activeTab === 'history' && (
          <SessionHistory
            sessions={sessions}
            onDeleteSession={handleDeleteSession}
            onGoToStudio={() => setActiveTab('interview')}
            onOpenReport={handleOpenReport}
          />
        )}

        {activeTab === 'checklist' && (
          <PrepChecklist
            items={checklist}
            onToggle={handleToggleChecklist}
            onReset={handleResetChecklist}
          />
        )}
      </main>

      <footer className="border-t border-slate-200 bg-white">
        <div className="mx-auto flex max-w-6xl flex-wrap items-center justify-between gap-4 px-4 py-4 text-xs text-slate-500 sm:px-6 lg:px-8">
          <span>PostureLens · Client-side interview practice utility</span>
          <span>Video stays in your browser · Only numeric telemetry leaves on report generation</span>
        </div>
      </footer>
    </div>
  );
}
