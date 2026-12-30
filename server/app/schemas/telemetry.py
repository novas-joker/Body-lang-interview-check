from typing import Literal
from pydantic import BaseModel, Field, ConfigDict


class StrictModel(BaseModel):
    model_config = ConfigDict(extra="forbid")


class InterviewContext(StrictModel):
    role: str = Field(..., min_length=2, max_length=100)
    question: str = Field(..., min_length=5, max_length=500)
    duration_seconds: int = Field(..., ge=15, le=1800)


class ReliabilityMetrics(StrictModel):
    face_tracked_ratio: float = Field(..., ge=0.0, le=1.0)
    low_light_flag: bool


class VisualMetrics(StrictModel):
    camera_gaze_ratio: float = Field(..., ge=0.0, le=1.0)
    looking_down_streaks: int = Field(..., ge=0, le=500)
    smile_ratio: float = Field(..., ge=0.0, le=1.0)
    brow_tension_ratio: float = Field(..., ge=0.0, le=1.0)
    posture_slouch_seconds: int = Field(..., ge=0, le=1800)
    hand_to_face_count: int = Field(..., ge=0, le=200)


class TimelineEvent(StrictModel):
    second: int = Field(..., ge=0, le=1800)
    event: Literal["prolonged_downward_gaze", "shoulder_slouch", "hand_to_face"]
    duration_sec: int | None = Field(default=None, ge=1, le=1800)


class TrackingPreferences(StrictModel):
    gaze_enabled: bool = True
    expression_enabled: bool = True


class SessionTelemetryRequest(StrictModel):
    interview_context: InterviewContext
    reliability: ReliabilityMetrics
    metrics: VisualMetrics
    timeline_events: list[TimelineEvent] = Field(default_factory=list, max_length=50)
    tracking_preferences: TrackingPreferences | None = None


class ImprovementItem(BaseModel):
    habit: str
    evidence: str
    drill: str


class CoachingReportResponse(BaseModel):
    is_reliable: bool
    summary: str
    strengths: list[str]
    improvements: list[ImprovementItem]
