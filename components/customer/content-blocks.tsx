import Link from "next/link";
import { ArrowRight, Megaphone } from "lucide-react";
import { getContentBlocks } from "@/lib/actions/content";
import { LeafMark } from "@/components/shared/leaf-mark";

type Block = Awaited<ReturnType<typeof getContentBlocks>>[number];

/**
 * Content blocks, finally rendered.
 *
 * `getContentBlocks` had no caller anywhere, so the whole feature was a
 * closed loop: an admin could write a banner, schedule it, activate it, and
 * no visitor would ever see it. The scheduling window in that query — the
 * four-way start/end date OR — had never once been exercised.
 *
 * Types map to weight, not to decoration: an ANNOUNCEMENT is a line, a
 * PROMO or BANNER is a band, a HERO or SECTION is an editorial block. None
 * of them replaces designed page structure; they sit alongside it.
 */
export async function ContentBlocks({
  page,
  className,
}: {
  page: "home" | "shop" | "quick";
  className?: string;
}) {
  const blocks = await getContentBlocks(page);
  if (blocks.length === 0) return null;

  const announcements = blocks.filter((b) => b.type === "ANNOUNCEMENT");
  const rest = blocks.filter((b) => b.type !== "ANNOUNCEMENT");

  return (
    <div className={className}>
      {announcements.map((block) => (
        <Announcement key={block.id} block={block} />
      ))}
      {rest.map((block) => (
        <Band key={block.id} block={block} />
      ))}
    </div>
  );
}

/** One line, full width, quiet. Marigold is the accent, not the ground. */
function Announcement({ block }: { block: Block }) {
  const body = (
    <>
      <Megaphone className="size-4 shrink-0 text-pn-green-700" aria-hidden />
      <span>
        <span className="font-medium">{block.title}</span>
        {block.subtitle && (
          <span className="text-muted-foreground"> — {block.subtitle}</span>
        )}
      </span>
      {block.link && (
        <ArrowRight className="size-4 shrink-0 text-primary" aria-hidden />
      )}
    </>
  );

  return (
    <div className="bg-pn-gold-100">
      <div className="pn-container flex min-h-11 items-center justify-center gap-2 py-2 text-center text-sm">
        {block.link ? (
          <Link
            href={block.link}
            className="flex items-center gap-2 hover:underline"
          >
            {body}
          </Link>
        ) : (
          body
        )}
      </div>
    </div>
  );
}

/**
 * PROMO, BANNER, HERO and SECTION all render as one band, on one of three
 * grounds. A PROMO is an offer, so it takes the Marigold-tinted ground where
 * the accent is allowed to be the surface; a HERO takes the deep Forest Pine;
 * everything else sits on Sage. Emphasis, not decoration.
 */
function Band({ block }: { block: Block }) {
  const promo = block.type === "PROMO";
  const hero = block.type === "HERO";

  // The block's own CTA wording. An offer band saying "Take a look" wastes
  // the one line a customer actually reads, but the admin form has only ever
  // written title/subtitle/link, so the fallback has to stay.
  const cta =
    typeof (block.content as Record<string, unknown> | null)?.ctaLabel === "string"
      ? ((block.content as Record<string, string>).ctaLabel as string)
      : "Take a look";

  return (
    <section
      className={
        hero
          ? "pn-band-pine py-14 md:py-20"
          : promo
            ? "bg-pn-gold-50 py-14 md:py-20"
            : "bg-pn-sage-100 py-14 md:py-20"
      }
    >
      <div className="pn-container grid items-center gap-8 md:grid-cols-[1.1fr_0.9fr]">
        <div>
          <p className="pn-eyebrow text-pn-green-700 md:text-current md:opacity-70">
            {promo ? "Bundle & save" : "From the nursery"}
          </p>
          <h2 className="pn-editorial mt-3 text-3xl leading-tight md:text-4xl">
            {block.title}
          </h2>
          {block.subtitle && (
            <p className="mt-3 max-w-prose text-muted-foreground">
              {block.subtitle}
            </p>
          )}
          {block.link && (
            <Link
              href={block.link}
              className="mt-6 inline-flex min-h-11 items-center gap-1.5 rounded-lg bg-primary px-5 text-sm font-medium text-primary-foreground transition-colors hover:bg-primary/90"
            >
              {cta}
              <ArrowRight className="size-4" aria-hidden />
            </Link>
          )}
        </div>

        <div className="pn-arch relative aspect-4/3 bg-pn-sage-200">
          {block.image ? (
            /* Deliberately a plain <img>: this URL is typed in by an admin
               and need not be on the R2 host, and `next/image` answers 400
               for any host absent from `images.remotePatterns`. A CMS field
               must not be able to break the page it sits on. */
            // eslint-disable-next-line @next/next/no-img-element
            <img
              src={block.image}
              alt=""
              loading="lazy"
              className="size-full object-cover"
            />
          ) : (
            <span className="flex size-full items-center justify-center text-pn-sage-400">
              <LeafMark className="size-10" strokeWidth={1.25} />
            </span>
          )}
        </div>
      </div>
    </section>
  );
}
