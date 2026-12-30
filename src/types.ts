import type { CoachingReportResponse, SessionTelemetryRequest } from './types/telemetry';

export type AppTab = 'interview' | 'studio' | 'history' | 'checklist';

export type LightingStatus = 'too-dark' | 'optimal' | 'overexposed';
export type PostureStatus = 'centered' | 'off-center' | 'too-low' | 'too-high' | 'no-motion';
export type StillnessStatus = 'composed' | 'active' | 'restless';

export interface FrameMetrics {
  timestamp: number;
  /** Mean frame brightness (0–255) */
  luminance: number;
  /** Percentage of pixels changed from previous frame (0–100) */
  motionPercent: number;
  /** Smoothed composure score derived from stillness (0–100) */
  stillnessScore: number;
  /** Horizontal center of active region (0 = left, 1 = right) */
  centerX: number;
  /** Vertical center of active region (0 = top, 1 = bottom) */
  centerY: number;
  /** Horizontal offset magnitude from frame center (0–0.5) */
  horizontalDrift: number;
  /** Framing alignment score (0–100) */
  framingScore: number;
  /** Contrast ratio proxy (std dev of luminance, 0–128) */
  contrast: number;
  lightingStatus: LightingStatus;
  postureStatus: PostureStatus;
  stillnessStatus: StillnessStatus;
}

export interface TimelinePoint {
  elapsedSec: number;
  stillnessScore: number;
  framingScore: number;
  motionPercent: number;
  luminance: number;
}

export interface PracticeSession {
  id: string;
  label: string;
  source: 'webcam' | 'video';
  startedAt: string;
  durationSec: number;
  avgStillness: number;
  avgFraming: number;
  avgLuminance: number;
  avgMotionPercent: number;
  peakMotionPercent: number;
  alertsTriggered: string[];
  timeline: TimelinePoint[];
  /** Present for coached mock interview sessions */
  role?: string;
  question?: string;
  telemetry?: SessionTelemetryRequest;
  report?: CoachingReportResponse;
}

export interface ChecklistItem {
  id: string;
  category: 'Camera & Framing' | 'Posture & Presence' | 'Lighting & Background';
  title: string;
  detail: string;
  checked: boolean;
}
