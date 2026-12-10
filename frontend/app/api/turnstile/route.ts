import type { NextRequest } from "next/server";
import {
  getTurnstileSecret,
  getTurnstileSiteKey,
  signHumanSession,
  verifyTurnstileToken,
} from "@/app/lib/turnstile";
import { clientIp, isLocalHostname, turnstileIpLimiter } from "@/app/lib/rateLimit";

export const runtime = "edge";

export async function GET(): Promise<Response> {
  const secret = getTurnstileSecret();
  const siteKey = getTurnstileSiteKey();
  return Response.json(
    {
      enabled: Boolean(secret),
      siteKey,
    },
    { headers: { "Cache-Control": "no-store" } },
  );
}

export async function POST(req: NextRequest): Promise<Response> {
  if (!turnstileIpLimiter.consume(clientIp(req.headers))) {
    return Response.json({ detail: "Rate limit exceeded. Please try again shortly." }, { status: 429 });
  }

  const secret = getTurnstileSecret();
  if (!secret) {
    // Fail closed on deployed hosts so a missing secret never silently
    // disables bot protection in production/preview.
    if (!isLocalHostname(new URL(req.url).hostname)) {
      return Response.json(
        { verified: false, detail: "Human verification is not configured on this deployment." },
        { status: 503 },
      );
    }
    return Response.json({ verified: true, mode: "disabled" });
  }

  let token = "";
  try {
    const body = (await req.json()) as { token?: unknown };
    if (typeof body?.token === "string") {
      token = body.token.trim();
    }
  } catch {
    return Response.json({ detail: "Invalid JSON payload." }, { status: 400 });
  }

  const remoteIp = req.headers.get("cf-connecting-ip") || req.headers.get("x-real-ip") || undefined;
  const { ok, errorCodes } = await verifyTurnstileToken(token, secret, remoteIp);
  if (!ok) {
    return Response.json(
      { detail: "Turnstile verification failed.", errorCodes: errorCodes || [] },
      { status: 403 },
    );
  }

  const signed = await signHumanSession(secret, 3600);
  const isHttps = new URL(req.url).protocol === "https:";
  // __Host- prefix (requires Secure + Path=/ + no Domain) prevents subdomain
  // cookie injection; plain name only for local http development.
  const cookieName = isHttps ? "__Host-vj_human" : "vj_human";
  const cookieParts = [`${cookieName}=${signed}`, "Path=/", "HttpOnly", "SameSite=Lax", "Max-Age=3600"];
  if (isHttps) cookieParts.push("Secure");

  return new Response(JSON.stringify({ verified: true }), {
    status: 200,
    headers: {
      "content-type": "application/json",
      "set-cookie": cookieParts.join("; "),
    },
  });
}
