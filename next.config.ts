import type { NextConfig } from "next";

/** next/image may optimise only the public R2 catalogue (lib/storage.ts). */
function catalogueRemotePattern() {
  try {
    const url = new URL(process.env.R2_PUBLIC_URL ?? "");
    return [
      {
        protocol: url.protocol.replace(":", "") as "http" | "https",
        hostname: url.hostname,
        port: url.port,
        pathname: `${url.pathname.replace(/\/$/, "")}/**`,
        search: "",
      },
    ];
  } catch {
    return [];
  }
}

/**
 * Tunnels used to reach the dev server from outside (a phone, Cashfree's
 * webhook): VS Code dev tunnels. Development only — in production these
 * origins must not be trusted to call server actions.
 */
const DEV_TUNNELS = ["*.devtunnels.ms"];
const isDev = process.env.NODE_ENV !== "production";

/**
 * What the pages may load. Inline scripts stay allowed: Next needs them, and a
 * nonce would force every static page to render per request. Image and media
 * sources stay open because admins can paste any image URL.
 */
const CSP = [
  "default-src 'self'",
  `script-src 'self' 'unsafe-inline' blob: https://sdk.cashfree.com https://*.googleapis.com https://*.gstatic.com https://www.google.com https://apis.google.com${isDev ? " 'unsafe-eval'" : ""}`,
  "style-src 'self' 'unsafe-inline' https://fonts.googleapis.com",
  "font-src 'self' data: https://fonts.gstatic.com",
  `img-src 'self' data: blob: https:${isDev ? " http://127.0.0.1:* http://localhost:*" : ""}`,
  "media-src 'self' blob: https:",
  `connect-src 'self' https://*.googleapis.com https://*.google.com https://*.gstatic.com https://*.cashfree.com https://*.r2.cloudflarestorage.com${isDev ? " ws: http://127.0.0.1:* http://localhost:*" : ""}`,
  "frame-src 'self' https://*.cashfree.com https://www.google.com https://*.firebaseapp.com",
  "worker-src 'self' blob:",
  "form-action 'self' https://*.cashfree.com",
  // The admin home editor previews the shop in a frame of this same site.
  "frame-ancestors 'self'",
  "base-uri 'self'",
  "object-src 'none'",
].join("; ");

const nextConfig: NextConfig = {
  poweredByHeader: false,
  async headers() {
    return [
      {
        source: "/:path*",
        headers: [
          { key: "Content-Security-Policy", value: CSP },
          { key: "X-Frame-Options", value: "SAMEORIGIN" },
          { key: "X-Content-Type-Options", value: "nosniff" },
          { key: "Referrer-Policy", value: "strict-origin-when-cross-origin" },
          { key: "Permissions-Policy", value: "camera=(self), geolocation=(self), microphone=()" },
          ...(isDev ? [] : [{ key: "Strict-Transport-Security", value: "max-age=31536000" }]),
        ],
      },
    ];
  },
  // Dev assets (HMR, page chunks) requested through a tunnel's origin.
  ...(isDev ? { allowedDevOrigins: DEV_TUNNELS } : {}),
  // Server actions check that the browser's Origin matches the host; through a
  // tunnel they differ, so trust the tunnel domain — in development only.
  ...(isDev ? { experimental: { serverActions: { allowedOrigins: DEV_TUNNELS } } } : {}),
  // A self-contained server in .next/standalone for the Docker image (Dockerfile).
  output: "standalone",
  // Caddy compresses (infra/Caddyfile); Next's gzip would also hold back the
  // realtime stream (/api/realtime) until a buffer fills.
  compress: false,
  images: {
    remotePatterns: catalogueRemotePattern(),
    // Keys are timestamped, so an image never changes under the same URL: a
    // month-long cache means each size is optimised once.
    minimumCacheTTL: 2678400,
  },
};

export default nextConfig;
