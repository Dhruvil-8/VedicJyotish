import type { NextRequest } from "next/server";
import { getTurnstileSecret, verifyHumanSession } from "@/app/lib/turnstile";

// Configure Edge Runtime for Cloudflare Pages and Vercel Edge Functions
export const runtime = "edge";

// Allow up to 60 seconds for long-running Server-Sent Events (SSE) AI report streaming
export const maxDuration = 60;

const MAX_BODY_BYTES = 1024 * 1024; // 1 MiB

const ALLOWED_GET_PATHS = new Set(["", "search_city", "api/v1/capabilities"]);

const ALLOWED_POST_PATHS = new Set([
  "calculate_chart",
  "calculate_calendar",
  "calculate_transits",
  "calculate_muhurtha",
  "api/v1/muhurtha",
  "generate_report",
  "chat_with_astrologer",
  "api/v1/match/compatibility",
  "api/v1/chart/full",
  "api/v1/ai/chart-context",
  "api/v1/chart/rasi",
  "api/v1/chart/navamsa",
  "api/v1/chart/varga",
  "api/v1/chart/yogas",
  "api/v1/chart/doshas",
  "api/v1/chart/jaimini",
  "api/v1/chart/argala",
  "api/v1/chart/panchanga",
  "api/v1/chart/ashtakavarga",
  "api/v1/chart/dasha",
  "api/v1/chart/dasha/chara",
  "api/v1/chart/drishti",
]);

const AI_PROTECTED_PATHS = new Set(["generate_report", "chat_with_astrologer"]);

/**
 * Resolve backend URL dynamically per request (direct process.env.* access for Next.js compiler).
 */
function getBackendUrl(): string {
  const raw = process.env.BACKEND_URL || process.env.NEXT_PUBLIC_API_URL || "http://127.0.0.1:7860";
  return String(raw).replace(/\/+$/, "");
}

/**
 * Resolve server-only API key dynamically per request (never exposed to browser).
 */
function getServerApiKey(): string {
  const raw = process.env.API_SECRET_KEY || process.env.BACKEND_API_KEY || "";
  return String(raw)
    .replace(/^["']|["']$/g, "")
    .trim();
}

/**
 * Redact accidental API keys, bearer tokens, or secret query parameters from logs and errors.
 */
function sanitizeError(msg: unknown): string {
  if (!msg) return "";
  return String(msg)
    .replace(/AIza[0-9A-Za-z-_]{35}/g, "[REDACTED]")
    .replace(/AQ\.[0-9A-Za-z-_]{20,}/g, "[REDACTED]")
    .replace(/(?:key|apiKey|api_key|token|x-api-key)[=:]\s*["']?[^&\s"'}]+/gi, "key=[REDACTED]");
}

function isAllowedOrigin(req: NextRequest, reqOrigin: string): boolean {
  const originHeader = req.headers.get("origin");
  const refererHeader = req.headers.get("referer");
  let candidate = originHeader?.trim() || "";
  if (!candidate && refererHeader) {
    try {
      candidate = new URL(refererHeader).origin;
    } catch {
      return false;
    }
  }
  if (!candidate) return false;
  if (candidate === reqOrigin) return true;

  const extra = (process.env.ALLOWED_ORIGINS || "")
    .split(",")
    .map((s) => s.trim())
    .filter(Boolean);
  if (extra.includes(candidate)) return true;

  try {
    const parsed = new URL(candidate);
    const host = parsed.hostname.toLowerCase();
    return (
      host === "vedic-jyotish.vercel.app" ||
      host === "vedicjyotish.pages.dev" ||
      host.endsWith(".vedicjyotish.pages.dev") ||
      host === "localhost" ||
      host === "127.0.0.1"
    );
  } catch {
    return false;
  }
}

async function proxyRequest(
  req: NextRequest,
  paramsPromise: Promise<{ path: string[] }>,
): Promise<Response> {
  try {
    const resolvedParams = await Promise.resolve(paramsPromise);
    const path = resolvedParams?.path;
    const subpath = Array.isArray(path) ? path.join("/") : "";

    // Enforce explicit subpath allowlist
    if (req.method === "GET" && !ALLOWED_GET_PATHS.has(subpath)) {
      return Response.json({ detail: "Endpoint not found." }, { status: 404 });
    }
    if (req.method === "POST" && !ALLOWED_POST_PATHS.has(subpath)) {
      return Response.json({ detail: "Endpoint not found." }, { status: 404 });
    }

    const reqUrl = new URL(req.url);

    // Enforce same-origin / allowlisted Origin or Referer on POST requests
    if (req.method === "POST" && !isAllowedOrigin(req, reqUrl.origin)) {
      return Response.json({ detail: "Forbidden: Invalid request origin." }, { status: 403 });
    }

    // Enforce Cloudflare Turnstile human session on AI endpoints when configured
    if (req.method === "POST" && AI_PROTECTED_PATHS.has(subpath)) {
      const turnstileSecret = getTurnstileSecret();
      if (turnstileSecret) {
        const cookieVal = req.cookies.get("vj_human")?.value || "";
        const verified = await verifyHumanSession(cookieVal, turnstileSecret);
        if (!verified) {
          return Response.json(
            { detail: "Human verification required. Please refresh or complete verification." },
            { status: 403 },
          );
        }
      }
    }

    const targetUrl = `${getBackendUrl()}/${subpath}${reqUrl.search}`;

    const headers = new Headers();
    // Pass through relevant incoming headers
    const contentType = req.headers.get("content-type");
    if (contentType) headers.set("content-type", contentType);

    const accept = req.headers.get("accept");
    if (accept) headers.set("accept", accept);

    // Invert client-side key exposure: inject secret securely on the server
    const serverApiKey = getServerApiKey();
    if (serverApiKey) {
      headers.set("X-API-Key", serverApiKey);
    }

    const init: RequestInit = {
      method: req.method,
      headers,
    };

    if (req.method !== "GET" && req.method !== "HEAD") {
      const contentLength = Number(req.headers.get("content-length") || "0");
      if (contentLength > MAX_BODY_BYTES) {
        return Response.json({ detail: "Request body too large." }, { status: 413 });
      }
      const bodyText = await req.text();
      if (bodyText.length > MAX_BODY_BYTES) {
        return Response.json({ detail: "Request body too large." }, { status: 413 });
      }
      if (bodyText.length > 0) {
        init.body = bodyText;
      }
    }

    const backendRes = await fetch(targetUrl, init);

    // Prepare response headers
    const responseHeaders = new Headers();
    const resContentType = backendRes.headers.get("content-type");
    if (resContentType) {
      responseHeaders.set("content-type", resContentType);
    }

    // Pass through SSE buffering control
    const xAccelBuffering = backendRes.headers.get("x-accel-buffering");
    if (xAccelBuffering) {
      responseHeaders.set("x-accel-buffering", xAccelBuffering);
    }

    // Cache safe read-only GET city lookups at the edge with stale-while-revalidate
    if (req.method === "GET" && backendRes.ok && subpath === "search_city") {
      responseHeaders.set("cache-control", "public, s-maxage=3600, stale-while-revalidate=300");
    }

    return new Response(backendRes.body, {
      status: backendRes.status,
      statusText: backendRes.statusText,
      headers: responseHeaders,
    });
  } catch (err: unknown) {
    const sanitized = sanitizeError(err instanceof Error ? err.message : String(err));
    console.error("Backend proxy error:", sanitized);
    return Response.json(
      { detail: "Backend service unreachable via server proxy." },
      { status: 502 },
    );
  }
}

export async function GET(req: NextRequest, context: { params: Promise<{ path: string[] }> }) {
  return proxyRequest(req, context.params);
}

export async function POST(req: NextRequest, context: { params: Promise<{ path: string[] }> }) {
  return proxyRequest(req, context.params);
}

export async function OPTIONS() {
  return new Response(null, {
    status: 204,
    headers: {
      "Access-Control-Allow-Methods": "GET, POST, OPTIONS",
      "Access-Control-Allow-Headers": "Content-Type",
    },
  });
}
