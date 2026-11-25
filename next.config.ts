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

const nextConfig: NextConfig = {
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
