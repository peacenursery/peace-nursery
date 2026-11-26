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

const nextConfig: NextConfig = {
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
