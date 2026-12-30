export type TimelineEventType =
  | 'prolonged_downward_gaze'
  | 'shoulder_slouch'
  | 'hand_to_face';

export interface InterviewContext {
  role: string;
  question: string;
  duration_seconds: number;
}

export interface ReliabilityMetrics {
  face_tracked_ratio: number;
  low_light_flag: boolean;
}

export interface VisualMetrics {
  camera_gaze_ratio: number;
  looking_down_streaks: number;
  smile_ratio: number;
  brow_tension_ratio: number;
  posture_slouch_seconds: number;
  hand_to_face_count: number;
}

export interface TimelineEvent {
  second: number;
  event: TimelineEventType;
  duration_sec?: number | null;
}

export interface TrackingPreferences {
  gaze_enabled: boolean;
  expression_enabled: boolean;
}

export interface SessionTelemetryRequest {
  interview_context: InterviewContext;
  reliability: ReliabilityMetrics;
  metrics: VisualMetrics;
  timeline_events: TimelineEvent[];
  tracking_preferences?: TrackingPreferences;
}

export interface ImprovementItem {
  habit: string;
  evidence: string;
  drill: string;
}

export interface CoachingReportResponse {
  is_reliable: boolean;
  summary: string;
  strengths: string[];
  improvements: ImprovementItem[];
}

export interface NormalizedPoint2D {
  x: number;
  y: number;
  visibility?: number;
}

export interface VisionFrameSample {
  timestampMs: number;
  luminance: number;
  lowLightFlag: boolean;
  faceDetected: boolean;
  headYawDeg: number | null;
  headPitchDeg: number | null;
  eyeLookDown: number | null;
  smileScore: number | null;
  browDownScore: number | null;
  poseDetected: boolean;
  nose: NormalizedPoint2D | null;
  leftShoulder: NormalizedPoint2D | null;
  rightShoulder: NormalizedPoint2D | null;
  leftWrist: NormalizedPoint2D | null;
  rightWrist: NormalizedPoint2D | null;
  leftIndex: NormalizedPoint2D | null;
  rightIndex: NormalizedPoint2D | null;
  /** Center X/Y for lightweight framing overlay */
  frameCenterX: number;
  frameCenterY: number;
}

export interface BaselineCalibration {
  shoulderMidY: number;
  shoulderWidth: number;
  headYawOffsetDeg: number;
  headPitchOffsetDeg: number;
  sampleCount: number;
  calibratedAt: string;
}

export interface WorkerOutMessage {
  type: 'ready' | 'error' | 'sample' | 'status';
  mode?: 'mediapipe' | 'canvas-fallback';
  message?: string;
  sample?: VisionFrameSample;
}
