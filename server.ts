import 'dotenv/config';
import express from 'express';
import type { Request, Response, NextFunction } from 'express';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { z } from 'zod';
import { GoogleGenAI } from '@google/genai';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const PORT = 3000;
const MAX_PAYLOAD_BYTES = 16_384; // 16 KB strict guardrail
const RATE_LIMIT_WINDOW_MS = 60 * 60 * 1000; // 1 hour
const RATE_LIMIT_MAX = 10;

// Strict schemas mirroring server/app/schemas/telemetry.py (extra="forbid")
const InterviewContextSchema = z
  .object({
    role: z.string().min(2).max(100),
    question: z.string().min(5).max(500),
    duration_seconds: z.number().int().min(15).max(1800),
  })
  .strict();

const ReliabilityMetricsSchema = z
  .object({
    face_tracked_ratio: z.number().min(0).max(1),
    low_light_flag: z.boolean(),
  })
  .strict();

const VisualMetricsSchema = z
  .object({
    camera_gaze_ratio: z.number().min(0).max(1),
    looking_down_streaks: z.number().int().min(0).max(500),
    smile_ratio: z.number().min(0).max(1),
    brow_tension_ratio: z.number().min(0).max(1),
    posture_slouch_seconds: z.number().int().min(0).max(1800),
    hand_to_face_count: z.number().int().min(0).max(200),
  })
  .strict();

const TimelineEventSchema = z
  .object({
    second: z.number().int().min(0).max(1800),
    event: z.enum(['prolonged_downward_gaze', 'shoulder_slouch', 'hand_to_face']),
    duration_sec: z.number().int().min(1).max(1800).nullable().optional(),
  })
  .strict();

const TrackingPreferencesSchema = z
  .object({
    gaze_enabled: z.boolean().default(true),
    expression_enabled: z.boolean().default(true),
  })
  .strict();

const SessionTelemetryRequestSchema = z
  .object({
    interview_context: InterviewContextSchema,
    reliability: ReliabilityMetricsSchema,
    metrics: VisualMetricsSchema,
    timeline_events: z.array(TimelineEventSchema).max(50).default([]),
    tracking_preferences: TrackingPreferencesSchema.optional(),
  })
  .strict();

const CoachingReportResponseSchema = z.object({
  is_reliable: z.boolean(),
  summary: z.string(),
  strengths: z.array(z.string()),
  improvements: z.array(
    z.object({
      habit: z.string(),
      evidence: z.string(),
      drill: z.string(),
    })
  ),
});

type SessionTelemetryRequest = z.infer<typeof SessionTelemetryRequestSchema>;
type CoachingReportResponse = z.infer<typeof CoachingReportResponseSchema>;

const REPORT_JSON_SCHEMA = {
  type: 'object',
  properties: {
    is_reliable: { type: 'boolean' },
    summary: { type: 'string', description: 'Concise 2-3 sentence summary grounded strictly in measured metrics.' },
    strengths: {
      type: 'array',
      items: { type: 'string' },
      description: '2-3 specific observable delivery strengths citing exact ratios or counts.',
    },
    improvements: {
      type: 'array',
      items: {
        type: 'object',
        properties: {
          habit: { type: 'string', description: 'Short title for the observable habit.' },
          evidence: { type: 'string', description: 'Exact numeric measurement and timestamps from the payload.' },
          drill: { type: 'string', description: 'One concrete physical adjustment for the next practice attempt.' },
        },
        required: ['habit', 'evidence', 'drill'],
      },
      description: '2-3 actionable drills grounded in measured signals and timeline timestamps.',
    },
  },
  required: ['is_reliable', 'summary', 'strengths', 'improvements'],
};

const SYSTEM_INSTRUCTION = [
  'You are an objective, practical interview delivery coach analyzing aggregated client-side computer vision telemetry.',
  'STRICT RULES:',
  '1. Only cite ratios, counts, durations, and timestamps present in the JSON telemetry payload. Never invent metrics.',
  '2. Never diagnose psychological states, emotions, honesty, or personality traits. Strictly avoid words like "anxious", "nervous", "dishonest", "unconfident", "stressed", or "insecure". Describe only observable physical delivery habits.',
  '3. Treat smile_ratio and brow_tension_ratio as rough visual expression cues, never as proof of inner feelings.',
  '4. Respect tracking_preferences: if gaze_enabled is false, do NOT evaluate or advise on eye contact or camera gaze. If expression_enabled is false, do NOT evaluate or advise on smiling or brow movement.',
  '5. Return 2-3 concise strengths and 2-3 actionable improvements (habit, evidence with exact numbers/timestamps, and one concrete next-attempt drill).',
  '6. Always set is_reliable to true when generating this report (low-reliability sessions are gated upstream).',
].join('\n');

// Simple in-memory per-IP rate limiter (10 requests/hour)
const rateLimitBuckets = new Map<string, number[]>();

function checkRateLimit(req: Request, res: Response, next: NextFunction): void {
  const ip = req.ip || req.socket.remoteAddress || 'unknown';
  const now = Date.now();
  const recent = (rateLimitBuckets.get(ip) ?? []).filter((t) => now - t < RATE_LIMIT_WINDOW_MS);
  if (recent.length >= RATE_LIMIT_MAX) {
    res.status(429).json({
      error: 'Rate limit exceeded. Maximum 10 coaching reports per hour per client.',
    });
    return;
  }
  recent.push(now);
  rateLimitBuckets.set(ip, recent);
  next();
}

function enforcePayloadLimit(req: Request, res: Response, next: NextFunction): void {
  const lenHeader = req.headers['content-length'];
  if (lenHeader && Number(lenHeader) > MAX_PAYLOAD_BYTES) {
    res.status(413).json({
      error: `Payload too large. Maximum allowed telemetry payload is ${MAX_PAYLOAD_BYTES} bytes (16 KB).`,
    });
    return;
  }
  next();
}

async function generateCoachingReport(payload: SessionTelemetryRequest): Promise<CoachingReportResponse> {
  const apiKey = process.env.GEMINI_API_KEY;
  if (!apiKey) {
    throw new Error('GEMINI_API_KEY is not configured on the server.');
  }

  const ai = new GoogleGenAI({
    apiKey,
    httpOptions: { headers: { 'User-Agent': 'aistudio-build' } },
  });

  const userPrompt = JSON.stringify(payload, null, 2);

  const interaction = await ai.interactions.create({
    model: 'gemini-helium',
    input: `Generate a structured, non-judgmental interview body language coaching report from this verified telemetry JSON:\n\n${userPrompt}`,
    system_instruction: SYSTEM_INSTRUCTION,
    store: false,
    response_format: {
      type: 'text',
      mime_type: 'application/json',
      schema: REPORT_JSON_SCHEMA,
    },
  });

  const rawText = interaction.output_text?.trim();
  if (!rawText) {
    throw new Error('Model returned an empty coaching report.');
  }

  const parsed = JSON.parse(rawText);
  return CoachingReportResponseSchema.parse({
    ...parsed,
    is_reliable: true,
  });
}

async function createServer(): Promise<void> {
  const app = express();
  app.set('trust proxy', 1);

  // Strict CORS origin header reflection for allowed origins
  const allowedOrigins = (process.env.CORS_ORIGINS || '')
    .split(',')
    .map((s) => s.trim())
    .filter(Boolean);

  app.use((req: Request, res: Response, next: NextFunction) => {
    const origin = req.headers.origin;
    if (origin && (allowedOrigins.includes(origin) || origin.startsWith('http://localhost:'))) {
      res.setHeader('Access-Control-Allow-Origin', origin);
      res.setHeader('Access-Control-Allow-Methods', 'GET, POST, OPTIONS');
      res.setHeader('Access-Control-Allow-Headers', 'Content-Type, Authorization');
    }
    if (req.method === 'OPTIONS') {
      res.sendStatus(204);
      return;
    }
    next();
  });

  app.use('/api/v1/report', enforcePayloadLimit);
  app.use(express.json({ limit: MAX_PAYLOAD_BYTES }));

  // Handle oversized body parser errors with 413
  app.use((err: unknown, _req: Request, res: Response, next: NextFunction) => {
    if (
      typeof err === 'object' &&
      err !== null &&
      'type' in err &&
      (err as { type?: string }).type === 'entity.too.large'
    ) {
      res.status(413).json({
        error: `Payload too large. Maximum allowed telemetry payload is ${MAX_PAYLOAD_BYTES} bytes (16 KB).`,
      });
      return;
    }
    next(err);
  });

  const healthHandler = (_req: Request, res: Response) => {
    res.json({
      status: 'ok',
      runtime: 'node-express-mirror',
      schema_contract: 'fastapi-pydantic-v2',
      max_payload_bytes: MAX_PAYLOAD_BYTES,
      llm_configured: Boolean(process.env.GEMINI_API_KEY),
    });
  };

  app.get('/health', healthHandler);
  app.get('/api/v1/health', healthHandler);

  app.post('/api/v1/report', checkRateLimit, async (req: Request, res: Response) => {
    const parsed = SessionTelemetryRequestSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(422).json({
        error: 'Telemetry validation failed. Unexpected keys, raw media payloads, or out-of-range metrics are rejected.',
        details: parsed.error.issues.map((issue) => ({
          path: issue.path.join('.'),
          message: issue.message,
        })),
      });
      return;
    }

    const payload = parsed.data;

    // Guardrail 1: Short-circuit poor tracking reliability before calling the LLM
    if (payload.reliability.low_light_flag || payload.reliability.face_tracked_ratio < 0.75) {
      const trackedPct = Math.round(payload.reliability.face_tracked_ratio * 100);
      const lowLightNote = payload.reliability.low_light_flag
        ? 'Insufficient front lighting was detected during the session.'
        : `Face landmarks were reliably tracked for ${trackedPct}% of frames (minimum threshold: 75%).`;

      res.json({
        is_reliable: false,
        summary: 'Tracking quality was too low to reliably evaluate body language signals. Adjust your lighting and framing, then run another quick attempt.',
        strengths: [],
        improvements: [
          {
            habit: 'Camera & Lighting Setup',
            evidence: `${lowLightNote} Face tracking ratio: ${trackedPct}%.`,
            drill: 'Face a window or desk lamp directly, place the camera at eye level, and keep your head and shoulders centered before recalibrating for 3 seconds.',
          },
        ],
      } satisfies CoachingReportResponse);
      return;
    }

    // Guardrail 2: Generate structured grounded feedback via Gemini Interactions API
    try {
      const report = await generateCoachingReport(payload);
      res.json(report);
    } catch (err) {
      const message = err instanceof Error ? err.message : 'Failed to generate coaching report.';
      console.error('[POST /api/v1/report] error:', message);
      res.status(502).json({
        error: message,
      });
    }
  });

  if (process.env.NODE_ENV === 'production') {
    const distDir = path.join(__dirname, 'dist');
    app.use(express.static(distDir));
    app.get('{*splat}', (_req: Request, res: Response) => {
      res.sendFile(path.join(distDir, 'index.html'));
    });
  } else {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: {
        middlewareMode: true,
        hmr: false,
      },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  }

  app.listen(PORT, '0.0.0.0', () => {
    console.log(`PostureLens server listening on http://0.0.0.0:${PORT}`);
  });
}

void createServer();
