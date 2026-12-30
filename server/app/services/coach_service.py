import json
from google import genai
from google.genai import types
from app.config import get_settings
from app.schemas.telemetry import SessionTelemetryRequest, CoachingReportResponse

SYSTEM_INSTRUCTION = """You are an objective, practical interview delivery coach analyzing aggregated client-side computer vision telemetry.
STRICT RULES:
1. Only cite ratios, counts, durations, and timestamps present in the JSON telemetry payload. Never invent metrics.
2. Never diagnose psychological states, emotions, honesty, or personality traits. Strictly avoid words like "anxious", "nervous", "dishonest", "unconfident", "stressed", or "insecure". Describe only observable physical delivery habits.
3. Treat smile_ratio and brow_tension_ratio as rough visual expression cues, never as proof of inner feelings.
4. Respect tracking_preferences: if gaze_enabled is false, do NOT evaluate or advise on eye contact or camera gaze. If expression_enabled is false, do NOT evaluate or advise on smiling or brow movement.
5. Return 2-3 concise strengths and 2-3 actionable improvements (habit, evidence with exact numbers/timestamps, and one concrete next-attempt drill).
6. Always set is_reliable to true when generating this report."""


async def generate_coaching_report(payload: SessionTelemetryRequest) -> CoachingReportResponse:
    settings = get_settings()
    if not settings.gemini_api_key:
        raise RuntimeError("GEMINI_API_KEY is not configured.")

    client = genai.Client(api_key=settings.gemini_api_key)
    prompt = (
        "Generate a structured, non-judgmental interview body language coaching report "
        "from this verified telemetry JSON:\n\n"
        f"{json.dumps(payload.model_dump(), indent=2)}"
    )

    response = await client.aio.models.generate_content(
        model=settings.gemini_model,
        contents=prompt,
        config=types.GenerateContentConfig(
            system_instruction=SYSTEM_INSTRUCTION,
            response_mime_type="application/json",
            response_schema=CoachingReportResponse,
            max_output_tokens=700,
        ),
    )

    raw = response.text or ""
    if not raw.strip():
        raise RuntimeError("Model returned an empty coaching report.")

    report = CoachingReportResponse.model_validate_json(raw)
    report.is_reliable = True
    return report
