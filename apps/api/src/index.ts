import { analyzeImage, enhanceImage, type EnhanceSettings } from "../../../packages/engine/src/index";
import { decodeRgbaPng, encodeRgbaPng } from "./png";

interface Env {
  RATE_LIMITER: DurableObjectNamespace;
}

interface LimitResult {
  allowed: boolean;
  limit: number;
  remaining: number;
  minuteRemaining: number;
  dailyRemaining: number;
  resetMs: number;
  retryAfter: number;
}

const API_PREFIX = "/api/v1";
const MAX_UPLOAD_BYTES = 10 * 1024 * 1024;
const MAX_INPUT_PIXELS = 4_000_000;
const MAX_OUTPUT_PIXELS = 8_000_000;

function copyArrayBuffer(bytes: Uint8Array): ArrayBuffer {
  const buffer = new ArrayBuffer(bytes.byteLength);
  new Uint8Array(buffer).set(bytes);
  return buffer;
}
const DEFAULT_CORS = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Methods": "GET, POST, OPTIONS",
  "Access-Control-Allow-Headers": "Content-Type",
  "Access-Control-Expose-Headers": "Content-Disposition, X-RateLimit-Limit, X-RateLimit-Remaining, X-RateLimit-Reset, X-ACTR-Width, X-ACTR-Height, X-ACTR-Processing-Ms",
  "Access-Control-Max-Age": "86400",
};

const json = (data: unknown, status = 200, headers: HeadersInit = {}) => new Response(JSON.stringify(data, null, 2), {
  status,
  headers: { "Content-Type": "application/json; charset=utf-8", ...DEFAULT_CORS, ...headers },
});

function withLimitHeaders(headers: HeadersInit, limit: LimitResult): Headers {
  const result = new Headers(headers);
  result.set("X-RateLimit-Limit", String(limit.limit));
  result.set("X-RateLimit-Remaining", String(limit.remaining));
  result.set("X-RateLimit-Reset", String(Math.ceil((Date.now() + limit.resetMs) / 1000)));
  if (!limit.allowed) result.set("Retry-After", String(Math.max(1, limit.retryAfter)));
  return result;
}

function getClientIp(request: Request): string {
  // Cloudflare overwrites CF-Connecting-IP at its edge. Never trust arbitrary X-Forwarded-For.
  return request.headers.get("CF-Connecting-IP")?.trim() || "unknown-client-ip";
}

async function checkRateLimit(env: Env, ip: string): Promise<LimitResult> {
  const digest = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(ip));
  const key = [...new Uint8Array(digest)].map((byte) => byte.toString(16).padStart(2, "0")).join("");
  const id = env.RATE_LIMITER.idFromName(key);
  const stub = env.RATE_LIMITER.get(id);
  const response = await stub.fetch("https://rate-limiter.internal/check", { method: "POST" });
  if (!response.ok) throw new Error("Rate limiter unavailable.");
  return await response.json() as LimitResult;
}

function cors(response: Response): Response {
  const headers = new Headers(response.headers);
  for (const [key, value] of Object.entries(DEFAULT_CORS)) headers.set(key, value);
  return new Response(response.body, { status: response.status, statusText: response.statusText, headers });
}

async function readBoundedBody(request: Request): Promise<Uint8Array> {
  const declaredLength = Number(request.headers.get("Content-Length") ?? "0");
  if (declaredLength > MAX_UPLOAD_BYTES) throw new Error("UPLOAD_TOO_LARGE: Maximum request size is 10 MB.");
  if (!request.body) throw new Error("IMAGE_REQUIRED: Request body is empty.");
  const reader = request.body.getReader();
  const parts: Uint8Array[] = [];
  let total = 0;
  try {
    while (true) {
      const { done, value } = await reader.read();
      if (done) break;
      total += value.byteLength;
      if (total > MAX_UPLOAD_BYTES) {
        await reader.cancel();
        throw new Error("UPLOAD_TOO_LARGE: Maximum request size is 10 MB.");
      }
      parts.push(value);
    }
  } finally {
    reader.releaseLock();
  }
  const output = new Uint8Array(total);
  let offset = 0;
  for (const part of parts) { output.set(part, offset); offset += part.length; }
  return output;
}

async function parseUpload(request: Request): Promise<{ bytes: Uint8Array; settings: Partial<EnhanceSettings> }> {
  const contentType = request.headers.get("Content-Type")?.toLowerCase() ?? "";
  const body = await readBoundedBody(request);
  if (contentType.startsWith("multipart/form-data")) {
    const formRequest = new Request(request.url, { method: "POST", headers: request.headers, body: copyArrayBuffer(body) });
    const form = await formRequest.formData();
    const file = form.get("image");
    if (!(file instanceof File)) throw new Error("IMAGE_REQUIRED: Include a file field named 'image'.");
    if (file.size > MAX_UPLOAD_BYTES) throw new Error("UPLOAD_TOO_LARGE: Maximum upload size is 10 MB.");
    if (file.type && file.type !== "image/png") throw new Error("PNG_REQUIRED: The API currently accepts 8-bit RGB/RGBA PNG uploads. Convert other formats to PNG first.");
    const settingsRaw = form.get("settings");
    let settings: Partial<EnhanceSettings> = {};
    if (typeof settingsRaw === "string" && settingsRaw.trim()) settings = JSON.parse(settingsRaw) as Partial<EnhanceSettings>;
    return { bytes: new Uint8Array(await file.arrayBuffer()), settings };
  }
  if (contentType.startsWith("image/png")) return { bytes: body, settings: {} };
  throw new Error("UNSUPPORTED_MEDIA_TYPE: Send multipart/form-data with an image field or a raw image/png body.");
}

async function handleEnhance(request: Request, limit: LimitResult): Promise<Response> {
  const started = performance.now();
  try {
    const { bytes, settings } = await parseUpload(request);
    const decoded = await decodeRgbaPng(bytes, MAX_INPUT_PIXELS);
    const scale = settings.scale ?? 2;
    if (![2, 3, 4].includes(scale)) return json({ error: { code: "INVALID_SCALE", message: "scale must be 2, 3 or 4." } }, 400, withLimitHeaders({}, limit));
    if (decoded.width * decoded.height * scale * scale > MAX_OUTPUT_PIXELS) {
      return json({ error: { code: "OUTPUT_TOO_LARGE", message: "Enhanced image would exceed the 8-megapixel output limit. Use a smaller image or lower scale." } }, 413, withLimitHeaders({}, limit));
    }
    const output = enhanceImage(decoded, settings);
    const png = await encodeRgbaPng(output);
    const elapsed = Math.round(performance.now() - started);
    const headers = withLimitHeaders({
      "Content-Type": "image/png",
      "Content-Disposition": 'attachment; filename="actr-enhanced.png"',
      "Cache-Control": "no-store",
      "X-ACTR-Width": String(output.width),
      "X-ACTR-Height": String(output.height),
      "X-ACTR-Processing-Ms": String(elapsed),
      "X-ACTR-Engine": "ACTR-0.1.0",
    }, limit);
    return new Response(copyArrayBuffer(png), { status: 200, headers });
  } catch (error) {
    const message = error instanceof Error ? error.message : "Unexpected image processing error.";
    const [code, ...rest] = message.split(":");
    const codeValue = rest.length ? code : "PROCESSING_FAILED";
    const description = rest.length ? rest.join(":").trim() : message;
    const status = codeValue === "UPLOAD_TOO_LARGE" ? 413 : codeValue === "UNSUPPORTED_MEDIA_TYPE" || codeValue === "PNG_REQUIRED" ? 415 : codeValue === "IMAGE_REQUIRED" ? 400 : 422;
    return json({ error: { code: codeValue, message: description } }, status, withLimitHeaders({}, limit));
  }
}

export class RateLimiter {
  private readonly state: DurableObjectState;

  constructor(state: DurableObjectState) {
    this.state = state;
  }

  async fetch(): Promise<Response> {
    const now = Date.now();
    const dayKey = new Date(now).toISOString().slice(0, 10);
    const decision = await this.state.storage.transaction(async (txn) => {
      const second = (await txn.get<number[]>("second-window")) ?? [];
      const minute = (await txn.get<number[]>("minute-window")) ?? [];
      const daily = (await txn.get<{ day: string; count: number }>("daily-count")) ?? { day: dayKey, count: 0 };
      const recentSecond = second.filter((timestamp) => now - timestamp < 1000);
      const recentMinute = minute.filter((timestamp) => now - timestamp < 60_000);
      const todayCount = daily.day === dayKey ? daily.count : 0;
      const secondResetMs = recentSecond.length ? Math.max(0, recentSecond[0]! + 1000 - now) : 1000;
      const minuteResetMs = recentMinute.length ? Math.max(0, recentMinute[0]! + 60_000 - now) : 60_000;
      const tomorrowUtc = Date.parse(`${dayKey}T00:00:00.000Z`) + 86_400_000;
      const dailyResetMs = Math.max(1, tomorrowUtc - now);
      const base = {
        limit: 10,
        remaining: Math.max(0, 10 - recentSecond.length),
        minuteRemaining: Math.max(0, 300 - recentMinute.length),
        dailyRemaining: Math.max(0, 5000 - todayCount),
        resetMs: secondResetMs,
        retryAfter: Math.max(1, Math.ceil(secondResetMs / 1000)),
      };
      if (recentSecond.length >= 10 || recentMinute.length >= 300 || todayCount >= 5000) {
        const retryMs = recentSecond.length >= 10 ? secondResetMs : recentMinute.length >= 300 ? minuteResetMs : dailyResetMs;
        return { allowed: false, ...base, resetMs: retryMs, retryAfter: Math.max(1, Math.ceil(retryMs / 1000)) };
      }
      recentSecond.push(now);
      recentMinute.push(now);
      await txn.put("second-window", recentSecond);
      await txn.put("minute-window", recentMinute);
      await txn.put("daily-count", { day: dayKey, count: todayCount + 1 });
      return { allowed: true, ...base, remaining: Math.max(0, 10 - recentSecond.length), minuteRemaining: Math.max(0, 300 - recentMinute.length), dailyRemaining: Math.max(0, 5000 - todayCount - 1) };
    });
    return new Response(JSON.stringify(decision), { headers: { "Content-Type": "application/json" } });
  }
}

const ROUTES = {
  limits: {
    requestsPerSecond: 10,
    requestsPerMinute: 300,
    requestsPerDay: 5000,
    maxUploadBytes: MAX_UPLOAD_BYTES,
    maxInputPixels: MAX_INPUT_PIXELS,
    maxOutputPixels: MAX_OUTPUT_PIXELS,
    acceptedApiFormat: "8-bit RGB/RGBA non-interlaced PNG",
    browserInputFormats: ["PNG", "JPEG", "WebP", "AVIF"],
  },
};

export default {
  async fetch(request: Request, env: Env): Promise<Response> {
    if (request.method === "OPTIONS") return new Response(null, { status: 204, headers: DEFAULT_CORS });
    const url = new URL(request.url);
    if (!url.pathname.startsWith(API_PREFIX)) return cors(json({ error: { code: "NOT_FOUND", message: "Route not found." } }, 404));

    let limit: LimitResult;
    try {
      limit = await checkRateLimit(env, getClientIp(request));
    } catch {
      return cors(json({ error: { code: "RATE_LIMITER_UNAVAILABLE", message: "The rate limiter is unavailable. Requests are temporarily rejected." } }, 503));
    }
    if (!limit.allowed) {
      return cors(json({ error: { code: "RATE_LIMIT_EXCEEDED", message: "Public API limit exceeded. Maximum 10 requests per second per IP, with additional minute and daily caps.", retry_after: limit.retryAfter } }, 429, withLimitHeaders({}, limit)));
    }

    const path = url.pathname.slice(API_PREFIX.length) || "/";
    let response: Response;
    if (path === "/health" && request.method === "GET") {
      response = json({ status: "ok", service: "actr-api", version: "0.1.0" }, 200, withLimitHeaders({}, limit));
    } else if (path === "/limits" && request.method === "GET") {
      response = json(ROUTES.limits, 200, withLimitHeaders({}, limit));
    } else if (path === "/usage" && request.method === "GET") {
      response = json({ requestsPerSecond: { limit: limit.limit, remaining: limit.remaining }, requestsPerMinute: { limit: 300, remaining: limit.minuteRemaining }, requestsPerDay: { limit: 5000, remaining: limit.dailyRemaining }, resetInMs: limit.resetMs }, 200, withLimitHeaders({}, limit));
    } else if (path === "/algorithms" && request.method === "GET") {
      response = json({ engine: "ACTR 0.1.0", methods: ["Lanczos-3 resampling", "structure-tensor edge guidance", "self-similarity patch residual transfer", "bilateral denoising", "adaptive unsharp masking", "linear-light interpolation"], ai: false, note: "Patch residual transfer reconstructs plausible texture from recurring patterns in the same image; it cannot guarantee recovery of unknown scene detail." }, 200, withLimitHeaders({}, limit));
    } else if (path === "/enhance" && request.method === "POST") {
      response = await handleEnhance(request, limit);
    } else {
      response = json({ error: { code: "NOT_FOUND", message: "Endpoint not found or method not allowed." } }, 404, withLimitHeaders({}, limit));
    }
    return cors(response);
  },
};
