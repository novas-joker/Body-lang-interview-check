import type {
  BaselineCalibration,
  SessionTelemetryRequest,
  TimelineEvent,
  TrackingPreferences,
  VisionFrameSample,
} from '../types/telemetry';

const ROLLING_WINDOW_SIZE = 8; // 1 second at 8 FPS
const GAZE_YAW_THRESHOLD_DEG = 12;
const GAZE_PITCH_THRESHOLD_DEG = 10;
const EYE_LOOK_DOWN_THRESHOLD = 0.45;
const DOWNWARD_GAZE_EVENT_SEC = 4.0;
const SLOUCH_DROP_THRESHOLD = 0.12;
const SLOUCH_EVENT_SEC = 5.0;
const HAND_TO_FACE_ENTER = 0.35;
const HAND_TO_FACE_EXIT = 0.55;
const HAND_TO_FACE_HOLD_SEC = 0.8;
const MAX_TIMELINE_EVENTS = 50;

function average(values: number[]): number {
  if (values.length === 0) return 0;
  return values.reduce((acc, v) => acc + v, 0) / values.length;
}

function clamp01(value: number): number {
  return Math.max(0, Math.min(1, value));
}

function dist2D(ax: number, ay: number, bx: number, by: number): number {
  return Math.hypot(ax - bx, ay - by);
}

export class MetricsAccumulator {
  private baseline: BaselineCalibration | null = null;
  private startTimeMs = 0;
  private lastSampleMs = 0;

  // Frame counters
  private totalFrames = 0;
  private faceVisibleFrames = 0;
  private lowLightFrames = 0;

  // Metric counters (based on tracked frames)
  private gazeAlignedFrames = 0;
  private gazeEvaluatedFrames = 0;
  private smileFrames = 0;
  private browTensionFrames = 0;
  private expressionEvaluatedFrames = 0;

  // Rolling 1-second smoothing buffers
  private yawWindow: number[] = [];
  private pitchWindow: number[] = [];
  private lookDownWindow: number[] = [];
  private smileWindow: number[] = [];
  private browWindow: number[] = [];
  private shoulderYWindow: number[] = [];

  // Event state machines (debouncing + hysteresis)
  private downwardGazeStartMs: number | null = null;
  private downwardGazeLoggedForStreak = false;
  private lookingDownStreaks = 0;

  private slouchStartMs: number | null = null;
  private slouchEventLoggedForStreak = false;
  private postureSlouchAccumMs = 0;

  private handNearStartMs: number | null = null;
  private handCountedForCurrentTouch = false;
  private handToFaceCount = 0;

  private timelineEvents: TimelineEvent[] = [];

  public reset(startTimeMs = Date.now()): void {
    this.startTimeMs = startTimeMs;
    this.lastSampleMs = startTimeMs;

    this.totalFrames = 0;
    this.faceVisibleFrames = 0;
    this.lowLightFrames = 0;

    this.gazeAlignedFrames = 0;
    this.gazeEvaluatedFrames = 0;
    this.smileFrames = 0;
    this.browTensionFrames = 0;
    this.expressionEvaluatedFrames = 0;

    this.yawWindow = [];
    this.pitchWindow = [];
    this.lookDownWindow = [];
    this.smileWindow = [];
    this.browWindow = [];
    this.shoulderYWindow = [];

    this.downwardGazeStartMs = null;
    this.downwardGazeLoggedForStreak = false;
    this.lookingDownStreaks = 0;

    this.slouchStartMs = null;
    this.slouchEventLoggedForStreak = false;
    this.postureSlouchAccumMs = 0;

    this.handNearStartMs = null;
    this.handCountedForCurrentTouch = false;
    this.handToFaceCount = 0;

    this.timelineEvents = [];
  }

  public setBaseline(calibration: BaselineCalibration): void {
    this.baseline = calibration;
  }

  public getBaseline(): BaselineCalibration | null {
    return this.baseline;
  }

  public static computeBaselineFromSamples(samples: VisionFrameSample[]): BaselineCalibration {
    const shoulderMidYs: number[] = [];
    const shoulderWidths: number[] = [];
    const yaws: number[] = [];
    const pitches: number[] = [];

    for (const s of samples) {
      if (s.leftShoulder && s.rightShoulder) {
        const midY = (s.leftShoulder.y + s.rightShoulder.y) / 2;
        const width = Math.max(0.12, Math.hypot(s.leftShoulder.x - s.rightShoulder.x, s.leftShoulder.y - s.rightShoulder.y));
        shoulderMidYs.push(midY);
        shoulderWidths.push(width);
      }
      if (s.headYawDeg !== null) yaws.push(s.headYawDeg);
      if (s.headPitchDeg !== null) pitches.push(s.headPitchDeg);
    }

    return {
      shoulderMidY: Number((shoulderMidYs.length ? average(shoulderMidYs) : 0.68).toFixed(4)),
      shoulderWidth: Number((shoulderWidths.length ? average(shoulderWidths) : 0.34).toFixed(4)),
      headYawOffsetDeg: Number((yaws.length ? average(yaws) : 0).toFixed(2)),
      headPitchOffsetDeg: Number((pitches.length ? average(pitches) : 0).toFixed(2)),
      sampleCount: samples.length,
      calibratedAt: new Date().toISOString(),
    };
  }

  private pushWindow(buf: number[], value: number): number {
    buf.push(value);
    if (buf.length > ROLLING_WINDOW_SIZE) {
      buf.shift();
    }
    return average(buf);
  }

  private addEvent(second: number, event: TimelineEvent['event'], durationSec?: number): void {
    if (this.timelineEvents.length >= MAX_TIMELINE_EVENTS) return;
    const entry: TimelineEvent = {
      second: Math.max(0, Math.min(1800, Math.round(second))),
      event,
    };
    if (typeof durationSec === 'number' && durationSec >= 1) {
      entry.duration_sec = Math.min(1800, Math.round(durationSec));
    }
    this.timelineEvents.push(entry);
  }

  public ingest(sample: VisionFrameSample): void {
    if (this.startTimeMs === 0) {
      this.startTimeMs = sample.timestampMs;
      this.lastSampleMs = sample.timestampMs;
    }

    const dtMs = Math.max(0, Math.min(500, sample.timestampMs - this.lastSampleMs));
    this.lastSampleMs = sample.timestampMs;
    const elapsedSec = Math.max(0, (sample.timestampMs - this.startTimeMs) / 1000);

    this.totalFrames += 1;
    if (sample.lowLightFlag) this.lowLightFrames += 1;
    if (sample.faceDetected) this.faceVisibleFrames += 1;

    const baseYaw = this.baseline?.headYawOffsetDeg ?? 0;
    const basePitch = this.baseline?.headPitchOffsetDeg ?? 0;
    const baseShoulderY = this.baseline?.shoulderMidY ?? 0.68;
    const baseShoulderW = Math.max(0.12, this.baseline?.shoulderWidth ?? 0.34);

    // 1. Gaze & head orientation (1-second smoothed)
    if (sample.faceDetected && sample.headYawDeg !== null && sample.headPitchDeg !== null) {
      const smoothYaw = this.pushWindow(this.yawWindow, sample.headYawDeg - baseYaw);
      const smoothPitch = this.pushWindow(this.pitchWindow, sample.headPitchDeg - basePitch);
      const smoothLookDown = this.pushWindow(this.lookDownWindow, sample.eyeLookDown ?? 0);

      this.gazeEvaluatedFrames += 1;
      const onCamera =
        Math.abs(smoothYaw) < GAZE_YAW_THRESHOLD_DEG &&
        Math.abs(smoothPitch) < GAZE_PITCH_THRESHOLD_DEG &&
        smoothLookDown < EYE_LOOK_DOWN_THRESHOLD;
      if (onCamera) {
        this.gazeAlignedFrames += 1;
      }

      const lookingDownNow = smoothLookDown >= EYE_LOOK_DOWN_THRESHOLD || smoothPitch > 12;
      if (lookingDownNow) {
        if (this.downwardGazeStartMs === null) {
          this.downwardGazeStartMs = sample.timestampMs;
          this.downwardGazeLoggedForStreak = false;
        }
        const streakSec = (sample.timestampMs - this.downwardGazeStartMs) / 1000;
        if (streakSec >= DOWNWARD_GAZE_EVENT_SEC && !this.downwardGazeLoggedForStreak) {
          this.lookingDownStreaks += 1;
          this.downwardGazeLoggedForStreak = true;
          this.addEvent(elapsedSec - streakSec, 'prolonged_downward_gaze', Math.round(streakSec));
        }
      } else {
        this.downwardGazeStartMs = null;
        this.downwardGazeLoggedForStreak = false;
      }
    }

    // 2. Expression cues (rough visual indicators)
    if (sample.faceDetected && sample.smileScore !== null && sample.browDownScore !== null) {
      const smoothSmile = this.pushWindow(this.smileWindow, sample.smileScore);
      const smoothBrow = this.pushWindow(this.browWindow, sample.browDownScore);
      this.expressionEvaluatedFrames += 1;
      if (smoothSmile >= 0.28) this.smileFrames += 1;
      if (smoothBrow >= 0.35) this.browTensionFrames += 1;
    }

    // 3. Posture slouch relative to calibrated shoulder midpoint
    if (sample.poseDetected && sample.leftShoulder && sample.rightShoulder) {
      const currentShoulderY = (sample.leftShoulder.y + sample.rightShoulder.y) / 2;
      const smoothShoulderY = this.pushWindow(this.shoulderYWindow, currentShoulderY);
      const deltaY = (smoothShoulderY - baseShoulderY) / baseShoulderW;

      if (deltaY > SLOUCH_DROP_THRESHOLD) {
        if (this.slouchStartMs === null) {
          this.slouchStartMs = sample.timestampMs;
          this.slouchEventLoggedForStreak = false;
        }
        const slouchSec = (sample.timestampMs - this.slouchStartMs) / 1000;
        if (slouchSec >= SLOUCH_EVENT_SEC) {
          this.postureSlouchAccumMs += dtMs;
          if (!this.slouchEventLoggedForStreak) {
            this.slouchEventLoggedForStreak = true;
            this.addEvent(elapsedSec - slouchSec, 'shoulder_slouch', Math.round(slouchSec));
          }
        }
      } else {
        this.slouchStartMs = null;
        this.slouchEventLoggedForStreak = false;
      }
    }

    // 4. Hand-to-face detection with hysteresis & cooldown
    if (sample.poseDetected && sample.nose) {
      const nose = sample.nose;
      const handPoints = [sample.leftWrist, sample.rightWrist, sample.leftIndex, sample.rightIndex].filter(
        (pt): pt is NonNullable<typeof pt> => pt !== null && (pt.visibility === undefined || pt.visibility > 0.35)
      );

      if (handPoints.length > 0) {
        const minNormDist = Math.min(
          ...handPoints.map((pt) => dist2D(pt.x, pt.y, nose.x, nose.y) / baseShoulderW)
        );

        if (minNormDist < HAND_TO_FACE_ENTER) {
          if (this.handNearStartMs === null) {
            this.handNearStartMs = sample.timestampMs;
          }
          const holdSec = (sample.timestampMs - this.handNearStartMs) / 1000;
          if (holdSec >= HAND_TO_FACE_HOLD_SEC && !this.handCountedForCurrentTouch) {
            this.handToFaceCount += 1;
            this.handCountedForCurrentTouch = true;
            this.addEvent(elapsedSec, 'hand_to_face');
          }
        } else if (minNormDist > HAND_TO_FACE_EXIT) {
          this.handNearStartMs = null;
          this.handCountedForCurrentTouch = false;
        }
      }
    }
  }

  public getLiveSnapshot(): {
    framesProcessed: number;
    faceTrackedRatio: number;
    lowLightFlag: boolean;
    handToFaceCount: number;
    slouchSeconds: number;
  } {
    const faceTrackedRatio = this.totalFrames ? this.faceVisibleFrames / this.totalFrames : 0;
    const lowLightRatio = this.totalFrames ? this.lowLightFrames / this.totalFrames : 0;
    return {
      framesProcessed: this.totalFrames,
      faceTrackedRatio: Number(clamp01(faceTrackedRatio).toFixed(2)),
      lowLightFlag: lowLightRatio > 0.35,
      handToFaceCount: this.handToFaceCount,
      slouchSeconds: Math.round(this.postureSlouchAccumMs / 1000),
    };
  }

  public finalize(params: {
    role: string;
    question: string;
    durationSeconds: number;
    preferences: TrackingPreferences;
  }): SessionTelemetryRequest {
    const safeDuration = Math.max(15, Math.min(1800, Math.round(params.durationSeconds)));
    const faceTrackedRatio = this.totalFrames ? this.faceVisibleFrames / this.totalFrames : 0;
    const lowLightFlag = this.totalFrames > 0 ? this.lowLightFrames / this.totalFrames > 0.35 : true;

    const gazeRatio = this.gazeEvaluatedFrames
      ? this.gazeAlignedFrames / this.gazeEvaluatedFrames
      : 0;
    const smileRatio = this.expressionEvaluatedFrames
      ? this.smileFrames / this.expressionEvaluatedFrames
      : 0;
    const browRatio = this.expressionEvaluatedFrames
      ? this.browTensionFrames / this.expressionEvaluatedFrames
      : 0;

    // Filter events according to user accessibility opt-outs
    const filteredEvents = this.timelineEvents.filter((evt) => {
      if (!params.preferences.gaze_enabled && evt.event === 'prolonged_downward_gaze') {
        return false;
      }
      return true;
    });

    return {
      interview_context: {
        role: params.role.trim().slice(0, 100),
        question: params.question.trim().slice(0, 500),
        duration_seconds: safeDuration,
      },
      reliability: {
        face_tracked_ratio: Number(clamp01(faceTrackedRatio).toFixed(2)),
        low_light_flag: lowLightFlag,
      },
      metrics: {
        camera_gaze_ratio: params.preferences.gaze_enabled
          ? Number(clamp01(gazeRatio).toFixed(2))
          : 0,
        looking_down_streaks: params.preferences.gaze_enabled ? this.lookingDownStreaks : 0,
        smile_ratio: params.preferences.expression_enabled
          ? Number(clamp01(smileRatio).toFixed(2))
          : 0,
        brow_tension_ratio: params.preferences.expression_enabled
          ? Number(clamp01(browRatio).toFixed(2))
          : 0,
        posture_slouch_seconds: Math.min(safeDuration, Math.round(this.postureSlouchAccumMs / 1000)),
        hand_to_face_count: Math.min(200, this.handToFaceCount),
      },
      timeline_events: filteredEvents.slice(0, MAX_TIMELINE_EVENTS),
      tracking_preferences: {
        gaze_enabled: params.preferences.gaze_enabled,
        expression_enabled: params.preferences.expression_enabled,
      },
    };
  }
}
