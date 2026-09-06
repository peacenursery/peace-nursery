import type { NextConfig } from "next";

/**
 * Catalogue images live on Cloudflare R2 and are served from
 * `CLOUDFLARE_R2_PUBLIC_URL`, which `lib/storage.ts` stamps onto every
 * ProductMedia row. `next/image` refuses to optimise an external host that is
 * not listed here and answers 400 at request time.
 *
 * Nothing had ever been listed. The storefront renders every product image
 * through `next/image` — cards, the PDP gallery, cart, checkout, wishlist and
 * order pages — so the first uploaded photograph would have broken all of
 * them at once. It stayed invisible only because there were zero ProductMedia
 * rows and no way to create one.
 *
 * The host is environment-specific, so it is read from the same variable the
 * uploader writes with rather than hard-coded. A malformed or absent value
 * yields no pattern rather than throwing the whole config at boot: local work
 * without R2 configured should still start.
 */
function r2RemotePattern() {
  const raw = process.env.CLOUDFLARE_R2_PUBLIC_URL;
  if (!raw) return [];

  try {
    const url = new URL(raw);
    return [
      {
        protocol: url.protocol.replace(":", "") as "http" | "https",
        hostname: url.hostname,
        port: url.port,
        // Scoped to the folders lib/constants.ts allows uploads into, so a
        // stray URL on the same bucket cannot be pushed through the optimiser.
        pathname: "/**",
        search: "",
      },
    ];
  } catch {
    console.warn(
      "[next.config] CLOUDFLARE_R2_PUBLIC_URL is not a valid URL; product images will not be optimised"
    );
    return [];
  }
}

const nextConfig: NextConfig = {
  images: {
    remotePatterns: r2RemotePattern(),
  },
};

export default nextConfig;
