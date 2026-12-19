const isDev = process.env.NODE_ENV === "development";

// Optional direct-to-backend origin (client browsers bypassing the proxy).
let directApiOrigin = null;
try {
  if (process.env.NEXT_PUBLIC_DIRECT_API_URL) {
    directApiOrigin = new URL(process.env.NEXT_PUBLIC_DIRECT_API_URL).origin;
  }
} catch {
  directApiOrigin = null;
}

const contentSecurityPolicy = [
  "default-src 'self'",
  "base-uri 'self'",
  "form-action 'self'",
  "frame-ancestors 'none'",
  "object-src 'none'",
  `script-src 'self' 'unsafe-inline' 'wasm-unsafe-eval' https://challenges.cloudflare.com${isDev ? " 'unsafe-eval'" : ""}`,
  "style-src 'self' 'unsafe-inline'",
  "font-src 'self' data:",
  "img-src 'self' data: blob:",
  `connect-src 'self' https://photon.komoot.io https://nominatim.openstreetmap.org https://challenges.cloudflare.com${directApiOrigin ? ` ${directApiOrigin}` : ""}${isDev ? " ws://localhost:* http://localhost:*" : ""}`,
  "frame-src https://challenges.cloudflare.com",
  "worker-src 'self' 'wasm-unsafe-eval' blob:",
  "manifest-src 'self'",
  "media-src 'self'",
].join("; ");

/** @type {import('next').NextConfig} */
const nextConfig = {
  // Type errors fail the build (verified clean via `bun run typecheck` in CI).
  poweredByHeader: false,
  async headers() {
    return [
      {
        source: "/(.*)",
        headers: [
          { key: "Content-Security-Policy", value: contentSecurityPolicy },
          { key: "X-Frame-Options", value: "DENY" },
          { key: "X-Content-Type-Options", value: "nosniff" },
          { key: "Referrer-Policy", value: "strict-origin-when-cross-origin" },
          {
            key: "Permissions-Policy",
            value: "camera=(), microphone=(), geolocation=()",
          },
          {
            key: "Strict-Transport-Security",
            value: "max-age=31536000; includeSubDomains",
          },
        ],
      },
      {
        source: "/sw.js",
        headers: [{ key: "Cache-Control", value: "no-cache" }],
      },
      {
        source: "/swisseph.wasm",
        headers: [
          { key: "Content-Type", value: "application/wasm" },
          { key: "Cache-Control", value: "public, max-age=3600" },
        ],
      },
      {
        source: "/jyotish_wasm_bg.wasm",
        headers: [
          { key: "Content-Type", value: "application/wasm" },
          { key: "Cache-Control", value: "public, max-age=3600" },
        ],
      },
    ];
  },
};

module.exports = nextConfig;
