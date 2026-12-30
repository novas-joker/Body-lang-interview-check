from fastapi import FastAPI, Request
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import JSONResponse
from slowapi import _rate_limit_exceeded_handler
from slowapi.errors import RateLimitExceeded
from app.config import get_settings
from app.api.routes.report import router as report_router, limiter

settings = get_settings()

app = FastAPI(
    title="PostureLens Coaching API",
    description="Stateless FastAPI endpoint validating client-side body language telemetry and generating grounded coaching reports.",
    version="1.0.0",
)

app.state.limiter = limiter
app.add_exception_handler(RateLimitExceeded, _rate_limit_exceeded_handler)

app.add_middleware(
    CORSMiddleware,
    allow_origins=settings.cors_origin_list,
    allow_credentials=True,
    allow_methods=["GET", "POST", "OPTIONS"],
    allow_headers=["Content-Type", "Authorization"],
)


@app.middleware("http")
async def limit_payload_size(request: Request, call_next):
    content_length = request.headers.get("content-length")
    if content_length and int(content_length) > settings.max_payload_bytes:
        return JSONResponse(
            status_code=413,
            content={"detail": f"Payload too large. Maximum allowed size is {settings.max_payload_bytes} bytes (16 KB)."},
        )
    return await call_next(request)


@app.get("/health")
@app.get("/api/v1/health")
async def health_check() -> dict:
    return {
        "status": "ok",
        "runtime": "fastapi",
        "max_payload_bytes": settings.max_payload_bytes,
        "llm_configured": bool(settings.gemini_api_key),
        "supabase_configured": settings.supabase_configured,
    }


app.include_router(report_router)
