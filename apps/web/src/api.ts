export const API_BASE = (import.meta.env.VITE_API_BASE_URL || "/api/v1").replace(/\/$/, "");

export interface ProcessingSettings {
  scale: 2 | 3 | 4;
  denoise: number;
  edgeStrength: number;
  detailStrength: number;
  sharpen: number;
  contrast: number;
  saturation: number;
}

export async function enhancePng(file: Blob, settings: ProcessingSettings): Promise<{ blob: Blob; width: number; height: number; durationMs: number }> {
  const form = new FormData();
  form.append("image", file, "actr-input.png");
  form.append("settings", JSON.stringify(settings));
  const response = await fetch(`${API_BASE}/enhance`, { method: "POST", body: form });
  if (!response.ok) {
    const body = await response.json().catch(() => null) as { error?: { message?: string; code?: string } } | null;
    const retry = response.headers.get("Retry-After");
    throw new Error(body?.error?.message || (response.status === 429 ? `Rate limit exceeded. Retry in ${retry || "a moment"}.` : `Enhancement failed (${response.status}).`));
  }
  const blob = await response.blob();
  return {
    blob,
    width: Number(response.headers.get("X-ACTR-Width") || 0),
    height: Number(response.headers.get("X-ACTR-Height") || 0),
    durationMs: Number(response.headers.get("X-ACTR-Processing-Ms") || 0),
  };
}

export async function getUsage() {
  const response = await fetch(`${API_BASE}/usage`, { cache: "no-store" });
  if (!response.ok) throw new Error(`Usage endpoint returned ${response.status}.`);
  return response.json() as Promise<{
    requestsPerSecond: { limit: number; remaining: number };
    requestsPerMinute: { limit: number; remaining: number };
    requestsPerDay: { limit: number; remaining: number };
    resetInMs: number;
  }>;
}
