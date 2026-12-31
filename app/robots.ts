import type { MetadataRoute } from "next";
import { SITE_URL } from "@/lib/constants";

/** Next.js serves this at /robots.txt automatically. */
export default function robots(): MetadataRoute.Robots {
  // Vercel only hosts the testing site (docs/DEPLOYMENT.md). Crawlers there
  // burn Hobby's 4h/month CPU and would index a copy of the shop.
  if (process.env.VERCEL) return { rules: { userAgent: "*", disallow: "/" } };

  return {
    rules: {
      userAgent: "*",
      allow: "/",
      // Everything here is either behind auth, per-visitor, or an API surface.
      // Crawling it wastes budget on routes that redirect or 403, and in the
      // case of /checkout and /cart produces nothing indexable anyway.
      disallow: ["/admin", "/account", "/cart", "/checkout", "/api", "/auth", "/q"],
    },
    sitemap: `${SITE_URL}/sitemap.xml`,
  };
}
