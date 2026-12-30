from typing import Any
from app.config import get_settings
from app.schemas.telemetry import SessionTelemetryRequest, CoachingReportResponse


async def save_session_bundle(
    user_id: str | None,
    payload: SessionTelemetryRequest,
    report: CoachingReportResponse,
) -> dict[str, Any] | None:
    """Persist session metadata, metrics, and report in Supabase when configured."""
    settings = get_settings()
    if not settings.supabase_configured or not user_id:
        return None

    from supabase import create_client

    client = create_client(settings.supabase_url, settings.supabase_service_role_key)

    session_res = (
        client.table("sessions")
        .insert(
            {
                "user_id": user_id,
                "target_role": payload.interview_context.role,
                "question_text": payload.interview_context.question,
                "duration_seconds": payload.interview_context.duration_seconds,
                "reliability_score": round(payload.reliability.face_tracked_ratio, 2),
            }
        )
        .execute()
    )
    session_row = session_res.data[0]
    session_id = session_row["id"]

    client.table("session_metrics").insert(
        {
            "session_id": session_id,
            "camera_gaze_ratio": round(payload.metrics.camera_gaze_ratio, 2),
            "smile_ratio": round(payload.metrics.smile_ratio, 2),
            "brow_tension_ratio": round(payload.metrics.brow_tension_ratio, 2),
            "posture_slouch_seconds": payload.metrics.posture_slouch_seconds,
            "hand_to_face_count": payload.metrics.hand_to_face_count,
            "timeline_events": [evt.model_dump() for evt in payload.timeline_events],
        }
    ).execute()

    client.table("coaching_reports").insert(
        {
            "session_id": session_id,
            "summary": report.summary,
            "strengths": report.strengths,
            "improvements": [item.model_dump() for item in report.improvements],
            "model_used": settings.gemini_model,
        }
    ).execute()

    return {"session_id": session_id}
