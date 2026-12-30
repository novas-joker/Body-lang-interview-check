# PostureLens — AI Mock Interview Body Language Coach

Privacy-first two-stage mock interview coaching app built with **React + TypeScript + MediaPipe Tasks Vision** on the client and a **FastAPI** backend specification (`server/`), paired with an Express API mirror (`server.ts`) for Node.js runtimes.

## Architecture

1. **Client-Side Computer Vision (`src/workers/vision.worker.ts` & `src/engine/metricsAccumulator.ts`)**
   - Webcam frames stay 100% in the browser. Zero raw video frames, images, or landmark meshes leave the device.
   - `@mediapipe/tasks-vision` runs inside a Web Worker (`FaceLandmarker` with blendshapes & transformation matrices + `PoseLandmarker`) at 8 FPS via zero-copy `ImageBitmap` transfers.
   - 3-second baseline calibration records neutral shoulder Y-midpoint, inter-shoulder width, and head pitch/yaw offset.
   - 1-second rolling window smoothing feeds gaze ratio, prolonged downward gaze streaks, smile/brow cues, shoulder slouch seconds, and debounced hand-to-face counts.
   - Accessibility toggles allow opting out of gaze or expression tracking at any time.

2. **Grounded Coaching API (`POST /api/v1/report`)**
   - Rejects payloads > 16 KB (HTTP `413`).
   - Strict schema validation (`extra="forbid"` in Pydantic v2 / `.strict()` in Zod) rejects unexpected keys or raw media.
   - Rate limited to 10 requests/hour per client.
   - Reliability gate short-circuits low lighting or `< 75%` face tracking before spending an LLM call.
   - Structured JSON coaching reports cite only measured ratios/counts/timestamps and forbid psychological or emotional diagnoses.

## Repository Layout

- `src/` — React + Vite + TypeScript frontend (`SetupCheck`, `InterviewRoom`, `CoachingReport`, `LiveStudio`, `SessionHistory`, `PrepChecklist`).
- `server.ts` — Node/Express mirror of `/api/v1/report` used when running inside Node.js environments (serves Vite in dev and `dist/` in production on port 3000).
- `server/` — Ready-to-run **Python 3.12 FastAPI** backend with Pydantic v2, `google-genai`, optional Supabase persistence, `slowapi` rate limiting, and `pytest` tests.
- `supabase/schema.sql` — PostgreSQL tables (`sessions`, `session_metrics`, `coaching_reports`) with Row-Level Security policies.
- `.devcontainer/devcontainer.json` — GitHub Codespaces setup for Python 3.12 + Node 20.

## Local Setup

### Node.js (Integrated Full-Stack)
```bash
cp .env.example .env
# Set GEMINI_API_KEY in .env
npm install
npm run dev
```

### Companion FastAPI Backend (`server/`)
```bash
cd server
cp .env.example .env
# Set GEMINI_API_KEY (and optional SUPABASE_URL / SUPABASE_SERVICE_ROLE_KEY)
pip install -r requirements.txt
uvicorn app.main:app --reload --port 8000
```
Point the frontend to the standalone FastAPI backend by setting:
```bash
VITE_API_BASE_URL=http://localhost:8000
```

### FastAPI Tests
```bash
cd server
pytest
```