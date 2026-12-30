from fastapi import APIRouter, HTTPException, Request
from slowapi import Limiter
from slowapi.util import get_remote_address
from app.schemas.telemetry import SessionTelemetryRequest, CoachingReportResponse, ImprovementItem
from app.services.coach_service import generate_coaching_report
from app.services.db_service import save_session_bundle

limiter = Limiter(key_func=get_remote_address)
router = APIRouter(prefix="/api/v1", tags=["coaching"])


@router.post("/report", response_model=CoachingReportResponse)
@limiter.limit("10/hour")
async def create_coaching_report(request: Request, payload: SessionTelemetryRequest) -> CoachingReportResponse:
    # Guardrail 1: Short-circuit poor tracking reliability before calling the LLM
    if payload.reliability.low_light_flag or payload.reliability.face_tracked_ratio < 0.75:
        tracked_pct = int(payload.reliability.face_tracked_ratio * 100)
        note = (
            "Insufficient front lighting was detected during the session."
            if payload.reliability.low_light_flag
            else f"Face landmarks were reliably tracked for {tracked_pct}% of frames (minimum threshold: 75%)."
        )
        return CoachingReportResponse(
            is_reliable=False,
            summary="Tracking quality was too low to reliably evaluate body language signals. Adjust lighting and framing, then retry.",
            strengths=[],
            improvements=[
                ImprovementItem(
                    habit="Camera & Lighting Setup",
                    evidence=f"{note} Face tracking ratio: {tracked_pct}%.",
                    drill="Face a window or desk lamp directly, place the camera at eye level, and keep your head and shoulders centered before recalibrating.",
                )
            ],
        )

    try:
        report = await generate_coaching_report(payload)
    except Exception as exc:
        raise HTTPException(status_code=502, detail=str(exc)) from exc

    # Persist session, metrics, and report if Supabase credentials are configured
    await save_session_bundle(user_id=None, payload=payload, report=report)
    return report
