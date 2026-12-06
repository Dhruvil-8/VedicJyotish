import type { NextRequest } from "next/server";
import {
  getTurnstileSecret,
  getTurnstileSiteKey,
  signHumanSession,
  verifyTurnstileToken,
} from "@/app/lib/turnstile";

export const runtime = "edge";

export async function GET(): Promise<Response> {
  const secret = getTurnstileSecret();
  const siteKey = getTurnstileSiteKey();
  return Response.json({
    enabled: Boolean(secret),
    siteKey,
  });
}

export async function POST(req: NextRequest): Promise<Response> {
  const secret = getTurnstileSecret();
  if (!secret) {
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

  const signed = await signHumanSession(secret, 7200);
  const isHttps = new URL(req.url).protocol === "https:";
  const cookieParts = [`vj_human=${signed}`, "Path=/", "HttpOnly", "SameSite=Lax", "Max-Age=7200"];
  if (isHttps) cookieParts.push("Secure");

  return new Response(JSON.stringify({ verified: true }), {
    status: 200,
    headers: {
      "content-type": "application/json",
      "set-cookie": cookieParts.join("; "),
    },
  });
}
