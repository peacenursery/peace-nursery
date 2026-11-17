import type { NextConfig } from "next";

/**
 * Catalogue images are served from the public `catalogue` bucket in Supabase
 * Storage (lib/storage.ts stamps that URL onto every ProductMedia row).
 * `next/image` refuses to optimise an external host that is not listed here
 * and answers 400 at request time — which would break every product image on
 * the storefront at once.
 *
 * The host is per-environment, so it is read from the same variable the app
 * uses to reach Supabase. Scoped to the public catalogue bucket: private
 * customer media is never served through the optimiser (its signed URLs
 * expire, and an optimised copy would outlive the signature). A malformed or
 * absent value yields no pattern rather than throwing the config at boot.
 */
function catalogueRemotePattern() {
  const raw = process.env.NEXT_PUBLIC_SUPABASE_URL;
  if (!raw) return [];

  try {
    const url = new URL(raw);
    return [
      {
        protocol: url.protocol.replace(":", "") as "http" | "https",
        hostname: url.hostname,
        port: url.port,
        pathname: "/storage/v1/object/public/catalogue/**",
        search: "",
      },
    ];
  } catch {
    console.warn(
      "[next.config] NEXT_PUBLIC_SUPABASE_URL is not a valid URL; product images will not be optimised"
    );
    return [];
  }
}

const nextConfig: NextConfig = {
  images: {
    remotePatterns: catalogueRemotePattern(),
    // Upload keys are timestamped (lib/storage.ts), so an image never changes
    // under the same URL. A month-long cache means each size is optimised
    // once, not every 4 hours (Next 16's default), which saves Vercel Hobby's
    // monthly image-optimisation quota.
    minimumCacheTTL: 2678400,
  },
};

export default nextConfig;
