import { NextRequest } from "next/server";
import { handleChatStream, handleReportStream } from "@/app/lib/geminiStream";
import { getTurnstileSecret, verifyHumanSession } from "@/app/lib/turnstile";
import { setPrecompiledWasmModules } from "@/app/lib/ephemeris/engine";
import {
  aiGlobalLimiter,
  aiIpLimiter,
  clientIp,
  generalIpLimiter,
  isLocalHostname,
  searchIpLimiter,
} from "@/app/lib/rateLimit";
// @ts-expect-error Next.js Edge Runtime bundles ?module imports as WebAssembly.Module
import sweWasmModule from "../../../../public/swisseph.wasm?module";
// @ts-expect-error Next.js Edge Runtime bundles ?module imports as WebAssembly.Module
import vedicWasmModule from "../../../../public/jyotish_wasm_bg.wasm?module";

const ALLOWED_GET_PATHS = new Set(["search_city", "health", "api/v1/capabilities"]);

const ALLOWED_POST_PATHS = new Set([
  "calculate_chart",
  "generate_report",
  "chat_with_astrologer",
  "calculate_transits",
  "calculate_calendar",
  "calculate_muhurtha",
  "api/v1/match/compatibility",
]);

const AI_PROTECTED_PATHS = new Set(["generate_report", "chat_with_astrologer"]);

const MAX_BODY_BYTES = 1024 * 1024; // 1 MiB

function isAllowedOrigin(req: NextRequest): boolean {
  const reqHost = new URL(req.url).host.toLowerCase();
  const origin = req.headers.get("origin");
  if (origin) {
    try {
      return new URL(origin).host.toLowerCase() === reqHost;
    } catch {
      return false;
    }
  }
  const referer = req.headers.get("referer");
  if (referer) {
    try {
      return new URL(referer).host.toLowerCase() === reqHost;
    } catch {
      return false;
    }
  }
  return false;
}

// Configure Edge Runtime for Cloudflare Pages and Vercel Edge Functions
export const runtime = "edge";

// Allow up to 60 seconds for long-running Server-Sent Events (SSE) AI report streaming
export const maxDuration = 60;

/**
 * Dynamically resolve the Gemini API Key from environment variables at request time.
 * In Edge runtimes (Cloudflare Pages / Vercel Edge), direct static property access
 * (e.g. process.env.GEMINI_API_KEY) is required so the Next.js compiler inlines
 * and binds the variable properly.
 */
function getGeminiApiKey(): string {
  const rawKey =
    process.env.GEMINI_API_KEY ||
    process.env.GOOGLE_API_KEY ||
    process.env.GEMINI_KEY ||
    process.env.GOOGLE_GEMINI_API_KEY ||
    process.env.GOOGLE_AI_KEY ||
    (typeof globalThis !== "undefined" && (globalThis as any).GEMINI_API_KEY) ||
    (typeof globalThis !== "undefined" && (globalThis as any).GOOGLE_API_KEY) ||
    (typeof globalThis !== "undefined" && (globalThis as any).GEMINI_KEY) ||
    (typeof globalThis !== "undefined" && (globalThis as any).GOOGLE_GEMINI_API_KEY) ||
    (typeof globalThis !== "undefined" && (globalThis as any).GOOGLE_AI_KEY) ||
    (typeof globalThis !== "undefined" && (globalThis as any).__ENV__?.GEMINI_API_KEY) ||
    (typeof globalThis !== "undefined" && (globalThis as any).__ENV__?.GOOGLE_API_KEY) ||
    "";

  return String(rawKey || "")
    .replace(/^["']|["']$/g, "")
    .trim();
}

/**
 * Dynamically resolve the backend URL at request time.
 */
function getBackendUrl(): string {
  const raw =
    process.env.BACKEND_URL ||
    process.env.NEXT_PUBLIC_API_URL ||
    (typeof globalThis !== "undefined" && (globalThis as any).BACKEND_URL) ||
    (typeof globalThis !== "undefined" && (globalThis as any).NEXT_PUBLIC_API_URL) ||
    (typeof globalThis !== "undefined" && (globalThis as any).__ENV__?.BACKEND_URL) ||
    "http://127.0.0.1:7860";

  return String(raw).replace(/\/+$/, "");
}

/**
 * Dynamically resolve the server backend secret API key.
 */
function getServerApiKey(): string {
  const raw =
    process.env.API_SECRET_KEY ||
    process.env.BACKEND_API_KEY ||
    (typeof globalThis !== "undefined" && (globalThis as any).API_SECRET_KEY) ||
    (typeof globalThis !== "undefined" && (globalThis as any).BACKEND_API_KEY) ||
    (typeof globalThis !== "undefined" && (globalThis as any).__ENV__?.API_SECRET_KEY) ||
    "";

  return String(raw || "")
    .replace(/^["']|["']$/g, "")
    .trim();
}

function isLocalUrl(url: string): boolean {
  try {
    const parsed = new URL(url);
    return (
      parsed.hostname === "127.0.0.1" ||
      parsed.hostname === "localhost" ||
      parsed.hostname === "0.0.0.0" ||
      parsed.hostname === "::1"
    );
  } catch {
    return true;
  }
}

/**
 * Redact any accidental API keys or secrets from error logs and client responses.
 */
function sanitizeError(msg: any): string {
  if (!msg) return "";
  return String(msg)
    .replace(/AIza[0-9A-Za-z-_]{35}/g, "[REDACTED]")
    .replace(/(?:key|apiKey|api_key|token)[=:][\s]*["']?[^&\s"'\\}]+/gi, "key=[REDACTED]");
}

const MAX_QUESTION_CHARS = 5000;
const MAX_HISTORY_MESSAGES = 20;
const MAX_HISTORY_MESSAGE_CHARS = 5000;
const MAX_HISTORY_TOTAL_CHARS = 30_000;

/** Server-side mirror of the Rust backend caps (main.rs chat handler). */
function validateAiPayload(subpath: string, body: any): void {
  if (subpath === "chat_with_astrologer") {
    if (!body || typeof body !== "object" || Array.isArray(body)) {
      throw new Error("Invalid chat payload.");
    }
    const question = typeof body.question === "string" ? body.question : "";
    if (!question.trim() || question.length > MAX_QUESTION_CHARS) {
      throw new Error(`Question must be between 1 and ${MAX_QUESTION_CHARS} characters.`);
    }
    const history = Array.isArray(body.history) ? body.history : [];
    if (history.length > MAX_HISTORY_MESSAGES) {
      throw new Error("Conversation history is too long. Please start a new consultation.");
    }
    let totalChars = 0;
    for (const msg of history) {
      const text = typeof msg?.text === "string" ? msg.text : "";
      if (text.length > MAX_HISTORY_MESSAGE_CHARS) {
        throw new Error("Each history message must be at most 5000 characters.");
      }
      totalChars += text.length;
      if (totalChars > MAX_HISTORY_TOTAL_CHARS) {
        throw new Error("Total conversation history exceeds 30000 characters.");
      }
    }
    if (!body.chart_data || typeof body.chart_data !== "object" || Array.isArray(body.chart_data)) {
      throw new Error("Invalid chart data.");
    }
  } else if (subpath === "generate_report") {
    if (!body || typeof body !== "object" || Array.isArray(body)) {
      throw new Error("Invalid chart data.");
    }
  }
}

async function proxyRequest(
  req: NextRequest,
  paramsPromise: Promise<{ path: string[] }>,
): Promise<Response> {
  try {
    const resolvedParams = await Promise.resolve(paramsPromise);
    const path = resolvedParams?.path;
    const subpath = Array.isArray(path) ? path.join("/") : typeof path === "string" ? path : "";

    if (
      !subpath ||
      subpath.includes("..") ||
      (req.method === "GET" && !ALLOWED_GET_PATHS.has(subpath)) ||
      (req.method === "POST" && !ALLOWED_POST_PATHS.has(subpath)) ||
      (req.method !== "GET" && req.method !== "POST")
    ) {
      return new Response(JSON.stringify({ detail: "Not found" }), {
        status: 404,
        headers: { "content-type": "application/json" },
      });
    }

    if (req.method === "POST" && !isAllowedOrigin(req)) {
      return new Response(JSON.stringify({ detail: "Forbidden origin" }), {
        status: 403,
        headers: { "content-type": "application/json" },
      });
    }

    // Rate limiting (mirrors Rust per-IP + global AI buckets). Runs before
    // body parsing/Gemini so abusive clients are rejected cheaply.
    const ip = clientIp(req.headers);
    if (
      req.method === "GET" &&
      (subpath === "search_city" || subpath === "api/v1/capabilities") &&
      !searchIpLimiter.consume(ip)
    ) {
      return new Response(
        JSON.stringify({ detail: "Rate limit exceeded. Please slow down and try again." }),
        { status: 429, headers: { "content-type": "application/json" } },
      );
    }
    if (req.method === "POST") {
      if (AI_PROTECTED_PATHS.has(subpath)) {
        if (!aiIpLimiter.consume(ip) || !aiGlobalLimiter.consume(ip)) {
          return new Response(
            JSON.stringify({
              detail: "AI request limit reached (max 5/minute). Please wait a moment and try again.",
            }),
            { status: 429, headers: { "content-type": "application/json" } },
          );
        }
      } else if (!generalIpLimiter.consume(ip)) {
        return new Response(
          JSON.stringify({ detail: "Rate limit exceeded. Please slow down and try again." }),
          { status: 429, headers: { "content-type": "application/json" } },
        );
      }
    }

    if (AI_PROTECTED_PATHS.has(subpath)) {
      const turnstileSecret = getTurnstileSecret();
      // Fail closed on deployed (non-localhost) hosts: never expose the
      // server-side Gemini key behind an open proxy if Turnstile is removed.
      if (!turnstileSecret && !isLocalHostname(new URL(req.url).hostname)) {
        return new Response(
          JSON.stringify({
            detail:
              "Human verification is not configured on this deployment. Please try again later.",
          }),
          { status: 503, headers: { "content-type": "application/json" } },
        );
      }
      if (turnstileSecret) {
        const cookieVal =
          req.cookies.get("__Host-vj_human")?.value ?? req.cookies.get("vj_human")?.value;
        const ok = cookieVal ? await verifyHumanSession(cookieVal, turnstileSecret) : false;
        if (!ok) {
          return new Response(
            JSON.stringify({
              detail: "Human verification required. Please refresh or complete the security check.",
            }),
            { status: 403, headers: { "content-type": "application/json" } },
          );
        }
      }
    }

    // Read request body once safely so the body stream is never consumed twice
    let reqBodyText = "";
    let parsedBody: any = null;
    if (req.method !== "GET") {
      const contentLen = Number(req.headers.get("content-length") || "0");
      if (contentLen > MAX_BODY_BYTES) {
        return new Response(JSON.stringify({ detail: "Payload too large" }), {
          status: 413,
          headers: { "content-type": "application/json" },
        });
      }
      try {
        reqBodyText = await req.text();
        if (reqBodyText.length > MAX_BODY_BYTES) {
          return new Response(JSON.stringify({ detail: "Payload too large" }), {
            status: 413,
            headers: { "content-type": "application/json" },
          });
        }
        if (reqBodyText) {
          parsedBody = JSON.parse(reqBodyText);
        }
      } catch {}
    }

    // ─── Direct Serverless Gemini AI Handlers ──────────────────────────────
    // If request is for AI report or chat, handle directly via Gemini API
    const isAiStreaming = subpath === "generate_report" || subpath === "chat_with_astrologer";

    if (isAiStreaming) {
      const geminiApiKey = getGeminiApiKey();

      if (geminiApiKey) {
        try {
          const body = parsedBody || {};
          validateAiPayload(subpath, body);
          if (subpath === "generate_report") {
            return await handleReportStream(body, geminiApiKey);
          } else if (subpath === "chat_with_astrologer") {
            setPrecompiledWasmModules({ swisseph: sweWasmModule, vedic: vedicWasmModule });
            return await handleChatStream(
              body.chart_data,
              body.question,
              body.history || [],
              geminiApiKey,
              new URL(req.url).origin,
            );
          }
        } catch (geminiErr: any) {
          const sanitized = sanitizeError(geminiErr?.message || String(geminiErr));
          console.error("Direct serverless Gemini handler failed:", sanitized);
          return new Response(
            `data: ${JSON.stringify({
              error: `AI Service Error: ${sanitized}`,
            })}\n\n`,
            {
              status: 200,
              headers: {
                "Content-Type": "text/event-stream; charset=utf-8",
                "Cache-Control": "no-cache",
                Connection: "keep-alive",
              },
            },
          );
        }
      }

      // If no Gemini API key is configured and backend URL points to localhost
      // (which is unreachable in Cloudflare Pages / Edge serverless runtime)
      const backendUrl = getBackendUrl();
      if (isLocalUrl(backendUrl)) {
        return new Response(
          `data: ${JSON.stringify({
            error:
              "Gemini AI API key is not configured. Please add GEMINI_API_KEY or GOOGLE_API_KEY to your environment variables in Cloudflare Pages (under both Production and Preview scopes).",
          })}\n\n`,
          {
            status: 200,
            headers: {
              "Content-Type": "text/event-stream; charset=utf-8",
              "Cache-Control": "no-cache",
              Connection: "keep-alive",
            },
          },
        );
      }
    }

    const backendUrl = getBackendUrl();
    const reqUrl = new URL(req.url);
    const targetUrl = `${backendUrl}/${subpath}${reqUrl.search}`;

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

    if (req.method !== "GET" && reqBodyText) {
      init.body = reqBodyText;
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

    return new Response(backendRes.body, {
      status: backendRes.status,
      statusText: backendRes.statusText,
      headers: responseHeaders,
    });
  } catch (err: any) {
    const sanitized = sanitizeError(err?.message || String(err));
    console.error("Backend proxy error:", sanitized);
    return new Response(
      JSON.stringify({
        detail: "Backend service unreachable via server proxy.",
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
