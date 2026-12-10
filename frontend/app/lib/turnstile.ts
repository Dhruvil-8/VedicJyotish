const encoder = new TextEncoder();

export function getTurnstileSecret(): string {
  const raw =
    process.env.TURNSTILE_SECRET_KEY ||
    (typeof globalThis !== "undefined" && (globalThis as any).TURNSTILE_SECRET_KEY) ||
    (typeof globalThis !== "undefined" && (globalThis as any).__ENV__?.TURNSTILE_SECRET_KEY) ||
    "";
  return String(raw)
    .replace(/^["']|["']$/g, "")
    .trim();
}

export function getTurnstileSiteKey(): string {
  const raw =
    process.env.NEXT_PUBLIC_TURNSTILE_SITE_KEY ||
    (typeof globalThis !== "undefined" && (globalThis as any).NEXT_PUBLIC_TURNSTILE_SITE_KEY) ||
    (typeof globalThis !== "undefined" &&
      (globalThis as any).__ENV__?.NEXT_PUBLIC_TURNSTILE_SITE_KEY) ||
    "";
  return String(raw)
    .replace(/^["']|["']$/g, "")
    .trim();
}

async function importHmacKey(secret: string): Promise<CryptoKey> {
  // Domain separation: never use the raw Turnstile secret as the cookie
  // signing key directly, so the two purposes cannot be confused.
  return crypto.subtle.importKey(
    "raw",
    encoder.encode(`vj-human-session-v1:${secret}`),
    { name: "HMAC", hash: "SHA-256" },
    false,
    ["sign", "verify"],
  );
}

function toHex(buf: ArrayBuffer): string {
  return Array.from(new Uint8Array(buf))
    .map((b) => b.toString(16).padStart(2, "0"))
    .join("");
}

function constantTimeEqual(a: string, b: string): boolean {
  if (a.length !== b.length) return false;
  let diff = 0;
  for (let i = 0; i < a.length; i++) {
    diff |= a.charCodeAt(i) ^ b.charCodeAt(i);
  }
  return diff === 0;
}

export async function signHumanSession(secret: string, ttlSeconds = 7200): Promise<string> {
  const exp = Math.floor(Date.now() / 1000) + ttlSeconds;
  const payload = String(exp);
  const key = await importHmacKey(secret);
  const sig = await crypto.subtle.sign("HMAC", key, encoder.encode(payload));
  return `${payload}.${toHex(sig)}`;
}

export async function verifyHumanSession(cookieValue: string, secret: string): Promise<boolean> {
  const dot = cookieValue.indexOf(".");
  if (dot <= 0) return false;
  const payload = cookieValue.slice(0, dot);
  const sigHex = cookieValue.slice(dot + 1);
  const exp = Number(payload);
  if (!Number.isInteger(exp) || exp <= Math.floor(Date.now() / 1000)) {
    return false;
  }
  const key = await importHmacKey(secret);
  const expectedSig = toHex(await crypto.subtle.sign("HMAC", key, encoder.encode(payload)));
  return constantTimeEqual(sigHex, expectedSig);
}

export async function verifyTurnstileToken(
  token: string,
  secret: string,
  remoteIp?: string,
): Promise<{ ok: boolean; errorCodes?: string[] }> {
  if (!token || token.length > 4096) return { ok: false, errorCodes: ["missing-input-response"] };
  const form = new URLSearchParams();
  form.set("secret", secret);
  form.set("response", token);
  if (remoteIp) form.set("remoteip", remoteIp);

  const res = await fetch("https://challenges.cloudflare.com/turnstile/v0/siteverify", {
    method: "POST",
    headers: { "content-type": "application/x-www-form-urlencoded" },
    body: form.toString(),
  });
  if (!res.ok) return { ok: false, errorCodes: [`http-${res.status}`] };
  const data = (await res.json()) as { success?: boolean; "error-codes"?: string[] };
  return { ok: data.success === true, errorCodes: data["error-codes"] };
}
