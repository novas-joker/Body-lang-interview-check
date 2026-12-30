import type { CoachingReportResponse, SessionTelemetryRequest } from '../types/telemetry';

const API_BASE_URL = (import.meta.env.VITE_API_BASE_URL || '').replace(/\/+$/, '');
const MAX_PAYLOAD_BYTES = 16_384;

export interface ReportApiError {
  status: number;
  message: string;
}

export async function requestCoachingReport(
  payload: SessionTelemetryRequest
): Promise<CoachingReportResponse> {
  const serialized = JSON.stringify(payload);
  const byteSize = new Blob([serialized]).size;

  if (byteSize > MAX_PAYLOAD_BYTES) {
    throw new Error(
      `Session summary (${byteSize} bytes) exceeded the 16 KB privacy limit.`
    );
  }

  const endpoint = `${API_BASE_URL}/api/v1/report`;
  const response = await fetch(endpoint, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
    },
    body: serialized,
  });

  if (!response.ok) {
    let errorMessage = `Request failed (${response.status}).`;
    try {
      const errBody = (await response.json()) as { error?: string; detail?: string | Array<{ msg?: string }> };
      if (typeof errBody.error === 'string') {
        errorMessage = errBody.error;
      } else if (typeof errBody.detail === 'string') {
        errorMessage = errBody.detail;
      } else if (Array.isArray(errBody.detail) && errBody.detail[0]?.msg) {
        errorMessage = errBody.detail[0].msg;
      }
    } catch {
      // Keep status-based message
    }
    throw new Error(errorMessage);
  }

  return (await response.json()) as CoachingReportResponse;
}

export async function checkApiHealth(): Promise<{
  ok: boolean;
  runtime?: string;
  llmConfigured?: boolean;
}> {
  try {
    const res = await fetch(`${API_BASE_URL}/api/v1/health`);
    if (!res.ok) return { ok: false };
    const data = (await res.json()) as { runtime?: string; llm_configured?: boolean };
    return {
      ok: true,
      runtime: data.runtime,
      llmConfigured: Boolean(data.llm_configured),
    };
  } catch {
    return { ok: false };
  }
}
