import type { NextRequest } from "next/server";

// Configure Edge Runtime for Cloudflare Pages and Vercel Edge Functions
export const runtime = "edge";

// Allow up to 60 seconds for long-running Server-Sent Events (SSE) AI report streaming
export const maxDuration = 60;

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

async function proxyRequest(
  req: NextRequest,
  paramsPromise: Promise<{ path: string[] }>,
): Promise<Response> {
  try {
    const resolvedParams = await Promise.resolve(paramsPromise);
    const path = resolvedParams?.path;
    const subpath = Array.isArray(path) ? path.join("/") : "";
    const reqUrl = new URL(req.url);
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
      const bodyText = await req.text();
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
    return new Response(
      JSON.stringify({
        detail: "Backend service unreachable via server proxy.",
        error: sanitized,
      }),
      {
        status: 502,
        headers: { "content-type": "application/json" },
      },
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
