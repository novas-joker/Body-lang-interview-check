import { useState } from 'react';
import type { PracticeSession } from '../types';
import type {
  CoachingReportResponse,
  SessionTelemetryRequest,
  TrackingPreferences,
} from '../types/telemetry';
import { INTERVIEW_QUESTION_SETS } from '../data/interviewPrompts';
import { useInterviewTracker } from '../hooks/useInterviewTracker';
import { requestCoachingReport } from '../services/reportApi';
import { SetupCheck } from './SetupCheck';
import { InterviewRoom } from './InterviewRoom';
import { CoachingReport } from './CoachingReport';

type Stage = 'setup' | 'interview' | 'report';

interface MockInterviewFlowProps {
  onSaveSession: (session: PracticeSession) => void;
  onViewHistory: () => void;
  initialReport?: {
    telemetry: SessionTelemetryRequest;
    report: CoachingReportResponse;
  } | null;
  onClearInitialReport?: () => void;
}

export function MockInterviewFlow({
  onSaveSession,
  onViewHistory,
  initialReport,
  onClearInitialReport,
}: MockInterviewFlowProps) {
  const tracker = useInterviewTracker();

  const [stage, setStage] = useState<Stage>(initialReport ? 'report' : 'setup');
  const [role, setRole] = useState(INTERVIEW_QUESTION_SETS[0].role);
  const [question, setQuestion] = useState(INTERVIEW_QUESTION_SETS[0].questions[0]);
  const [preferences, setPreferences] = useState<TrackingPreferences>({
    gaze_enabled: true,
    expression_enabled: true,
  });
  const [submitting, setSubmitting] = useState(false);
  const [submitError, setSubmitError] = useState<string | null>(null);
  const [completedTelemetry, setCompletedTelemetry] = useState<SessionTelemetryRequest | null>(
    initialReport?.telemetry ?? null
  );
  const [completedReport, setCompletedReport] = useState<CoachingReportResponse | null>(
    initialReport?.report ?? null
  );

  const handleEnterInterview = () => {
    setSubmitError(null);
    onClearInitialReport?.();
    tracker.startSession();
    setStage('interview');
  };

  const handleCancelInterview = () => {
    setSubmitError(null);
    tracker.finalizeSession({ role, question, preferences });
    setStage('setup');
  };

  const handleEndInterview = async () => {
    setSubmitError(null);
    const { payload, rawDurationSec } = tracker.finalizeSession({
      role,
      question,
      preferences,
    });

    if (rawDurationSec < 15) {
      setSubmitError('Session must be at least 15 seconds long before generating a coaching report.');
      tracker.startSession();
      return;
    }

    setSubmitting(true);
    try {
      const report = await requestCoachingReport(payload);
      setCompletedTelemetry(payload);
      setCompletedReport(report);

      const session: PracticeSession = {
        id: `interview_${Date.now()}`,
        label: role,
        source: tracker.sourceType === 'video' ? 'video' : 'webcam',
        startedAt: new Date(Date.now() - payload.interview_context.duration_seconds * 1000).toISOString(),
        durationSec: payload.interview_context.duration_seconds,
        avgStillness: Math.round(
          Math.max(0, 100 - (payload.metrics.posture_slouch_seconds / payload.interview_context.duration_seconds) * 100)
        ),
        avgFraming: Math.round(payload.reliability.face_tracked_ratio * 100),
        avgLuminance: tracker.health.luminance || 120,
        avgMotionPercent: 0,
        peakMotionPercent: 0,
        alertsTriggered: [
          ...(payload.reliability.low_light_flag ? ['Low lighting'] : []),
          ...(payload.metrics.posture_slouch_seconds > 0 ? ['Shoulder posture drift'] : []),
          ...(payload.metrics.hand_to_face_count > 0 ? ['Hand near face'] : []),
        ],
        timeline: [],
        role: payload.interview_context.role,
        question: payload.interview_context.question,
        telemetry: payload,
        report,
      };
      onSaveSession(session);
      setStage('report');
    } catch (err) {
      const message =
        err instanceof Error
          ? err.message
          : 'Unable to reach the coaching report API. Please try again.';
      setSubmitError(message);
    } finally {
      setSubmitting(false);
    }
  };

  const handlePracticeAgain = () => {
    setSubmitError(null);
    setCompletedTelemetry(null);
    setCompletedReport(null);
    onClearInitialReport?.();
    setStage('setup');
  };

  if (stage === 'report' && completedTelemetry && completedReport) {
    return (
      <CoachingReport
        telemetry={completedTelemetry}
        report={completedReport}
        onPracticeAgain={handlePracticeAgain}
        onViewHistory={onViewHistory}
      />
    );
  }

  if (stage === 'interview') {
    return (
      <InterviewRoom
        attachVideoElement={tracker.attachVideoElement}
        sourceType={tracker.sourceType}
        role={role}
        question={question}
        elapsedSec={tracker.elapsedSec}
        health={tracker.health}
        workerStatus={tracker.workerStatus}
        submitting={submitting}
        submitError={submitError}
        onEndInterview={() => void handleEndInterview()}
        onCancel={handleCancelInterview}
      />
    );
  }

  return (
    <SetupCheck
      attachVideoElement={tracker.attachVideoElement}
      sourceActive={tracker.sourceActive}
      sourceType={tracker.sourceType}
      cameraError={tracker.cameraError}
      workerMode={tracker.workerMode}
      workerStatus={tracker.workerStatus}
      health={tracker.health}
      isCalibrating={tracker.isCalibrating}
      calibrationProgress={tracker.calibrationProgress}
      baseline={tracker.baseline}
      role={role}
      question={question}
      preferences={preferences}
      onChangeRole={setRole}
      onChangeQuestion={setQuestion}
      onChangePreferences={setPreferences}
      onStartCamera={tracker.startCamera}
      onLoadVideoFile={tracker.loadVideoFile}
      onCalibrate={tracker.runCalibration}
      onEnterInterview={handleEnterInterview}
    />
  );
}
