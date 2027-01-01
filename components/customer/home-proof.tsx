import Image from "next/image";
import Link from "next/link";
import { ArrowUpRight, BadgeCheck, Quote, Star } from "lucide-react";
import { optimisable } from "@/components/customer/canopy-hero";
import { SectionHeading } from "@/components/customer/section-heading";
import type { HomeContent } from "@/lib/home-content";

type HomeReview = {
  id: string;
  rating: number;
  title: string | null;
  comment: string | null;
  isVerified: boolean;
  user: { name: string | null } | null;
  product: { name: string; slug: string };
};

/** "Priya Sharma" → "Priya S." — a reviewer is named, not exposed. */
const shortName = (name: string | null | undefined) => {
  const [first, ...rest] = (name ?? "").trim().split(/\s+/);
  if (!first) return "A customer";
  const last = rest.at(-1);
  return last ? `${first} ${last[0]}.` : first;
};

/**
 * Real reviews from product pages: approved, four stars or more, with words.
 * The page only renders this band when at least one exists — nothing here is
 * written by us.
 */
export function ReviewsBand({ content, reviews }: { content: HomeContent["reviews"]; reviews: HomeReview[] }) {
  return (
    <section className="pn-section pn-container">
      <SectionHeading title={content.title} description={content.description || undefined} align="center" />
      <ul className="pn-heading-gap grid gap-4 md:grid-cols-3 md:gap-5">
        {reviews.map((r) => (
          <li key={r.id}>
            <figure className="flex h-full flex-col rounded-[1.75rem] bg-pn-ivory p-6 ring-1 ring-pn-neutral-200 md:p-7">
              <div className="flex items-center justify-between gap-3">
                <span className="grid size-11 place-items-center rounded-2xl bg-pn-sage-100 text-pn-green-600">
                  <Quote className="size-5 fill-current" aria-hidden />
                </span>
                <span className="flex items-center gap-0.5" role="img" aria-label={`Rated ${r.rating} out of 5`}>
                  {Array.from({ length: 5 }, (_, i) => (
                    <Star
                      key={i}
                      aria-hidden
                      className={`size-4 ${i < r.rating ? "fill-pn-marigold text-pn-marigold" : "fill-pn-neutral-200 text-pn-neutral-200"}`}
                    />
                  ))}
                </span>
              </div>
              <blockquote className="mt-5 flex-1 text-[0.95rem] leading-relaxed text-pn-neutral-800">
                {r.title && <p className="mb-1.5 font-semibold text-pn-charcoal">{r.title}</p>}
                <p className="line-clamp-6">{r.comment}</p>
              </blockquote>
              <figcaption className="mt-6 flex items-center gap-3 border-t border-pn-neutral-200 pt-5">
                <span aria-hidden className="grid size-10 shrink-0 place-items-center rounded-full bg-pn-green-100 text-sm font-semibold text-pn-green-700">
                  {shortName(r.user?.name).charAt(0)}
                </span>
                <span className="min-w-0 text-sm">
                  <span className="flex items-center gap-1 font-semibold text-pn-charcoal">
                    {shortName(r.user?.name)}
                    {r.isVerified && (
                      <BadgeCheck className="size-4 text-pn-green-600" aria-label="Verified buyer" />
                    )}
                  </span>
                  <Link
                    href={`/shop/${r.product.slug}`}
                    className="block truncate text-pn-neutral-700 underline-offset-4 hover:text-primary hover:underline"
                  >
                    on {r.product.name}
                  </Link>
                </span>
              </figcaption>
            </figure>
          </li>
        ))}
      </ul>
    </section>
  );
}

/**
 * A strip of real catalogue photos — the plants as they were shot at the
 * nursery — each the way into its product. Scrolls sideways on a phone.
 */
export function NurseryGallery({
  content,
  photos,
}: {
  content: HomeContent["gallery"];
  photos: Array<{ href: string; name: string; image: string; alt?: string | null }>;
}) {
  return (
    <section className="pn-section overflow-x-clip">
      <div className="pn-container">
        <SectionHeading
          title={content.title}
          description={content.description || undefined}
          align="center"
          action={content.actionLabel ? { href: "/shop", label: content.actionLabel } : undefined}
        />
      </div>
      <ul className="pn-heading-gap flex snap-x snap-mandatory scroll-px-4 gap-3 overflow-x-auto px-[max(1rem,calc((100vw-var(--pn-container-wide))/2))] pb-2 [scrollbar-width:none] md:gap-4 [&::-webkit-scrollbar]:hidden">
        {photos.map((p, i) => (
          <li
            key={p.image}
            className={`w-[62vw] shrink-0 snap-center sm:w-[15rem] lg:w-auto lg:flex-1 ${i % 2 === 1 ? "lg:mt-10" : ""}`}
          >
            <Link
              href={p.href}
              className="group relative block aspect-[3/4] overflow-hidden rounded-[2rem] bg-pn-sage-100"
            >
              <Image
                src={p.image}
                // Pasted from elsewhere, next/image would refuse it and break the page.
                unoptimized={!optimisable(p.image)}
                alt={p.alt || p.name || "Peace Nursery"}
                fill
                sizes="(max-width: 640px) 62vw, (max-width: 1024px) 240px, 17vw"
                className="object-cover transition-transform duration-700 ease-out group-hover:scale-[1.05] motion-reduce:transition-none"
              />
              <span className="absolute inset-0 flex items-end bg-gradient-to-t from-pn-forest-pine/80 via-pn-forest-pine/10 to-transparent p-4 opacity-0 transition-opacity duration-300 group-hover:opacity-100 group-focus-visible:opacity-100">
                <span className="flex w-full items-center justify-between gap-2 text-sm font-semibold text-pn-ivory">
                  <span className="truncate">{p.name}</span>
                  <span className="grid size-8 shrink-0 place-items-center rounded-full bg-pn-ivory text-pn-forest-pine">
                    <ArrowUpRight className="size-4" aria-hidden />
                  </span>
                </span>
              </span>
            </Link>
          </li>
        ))}
      </ul>
    </section>
  );
}
