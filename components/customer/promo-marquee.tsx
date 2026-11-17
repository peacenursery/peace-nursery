import Link from "next/link";
import { getContentBlocks } from "@/lib/actions/content";

/**
 * The offer strip along the top of every page.
 *
 * Its content is entirely admin-written — ANNOUNCEMENT blocks on the "global"
 * page — so an empty table renders nothing at all. That is deliberate: a
 * hard-coded "FREE SHIPPING ABOVE ₹499" would be a promise the commerce rules
 * do not necessarily make, and a marquee is the worst possible place to
 * discover a stale offer.
 *
 * The track is duplicated so the loop has no visible seam, and the copy is
 * marked aria-hidden so a screen reader hears each offer once.
 */
export async function PromoMarquee() {
  const blocks = await getContentBlocks("global");
  const offers = blocks.filter((b) => b.type === "ANNOUNCEMENT");

  if (offers.length === 0) return null;

  const items = offers.map((block) => ({
    id: block.id,
    text: block.subtitle ? `${block.title} — ${block.subtitle}` : block.title,
    link: block.link,
  }));

  return (
    <div className="overflow-hidden bg-pn-forest-pine text-pn-neutral-0">
      {/* One static, readable copy for assistive tech and for anyone who has
          asked the OS to stop animations — the CSS below freezes the track
          under prefers-reduced-motion, and a frozen marquee that started
          mid-scroll would clip its first item. */}
      <div className="pn-container flex min-h-9 items-center justify-center py-1.5 text-xs motion-safe:hidden">
        <MarqueeItem item={items[0]} />
      </div>

      {/* Hover pauses on the shared parent, so both copies stop together —
          pausing only one let the other slide over it. */}
      <div className="group relative hidden min-h-9 py-1.5 motion-safe:flex">
        <div className="flex shrink-0 animate-[pn-marquee_38s_linear_infinite] items-center gap-10 pr-10 whitespace-nowrap will-change-transform group-hover:[animation-play-state:paused]">
          {items.map((item) => (
            <MarqueeItem key={item.id} item={item} />
          ))}
        </div>
        <div
          aria-hidden
          className="flex shrink-0 animate-[pn-marquee_38s_linear_infinite] items-center gap-10 pr-10 whitespace-nowrap will-change-transform group-hover:[animation-play-state:paused]"
        >
          {items.map((item) => (
            <MarqueeItem key={`dup-${item.id}`} item={item} />
          ))}
        </div>
      </div>
    </div>
  );
}

function MarqueeItem({
  item,
}: {
  item: { text: string; link: string | null };
}) {
  const label = (
    <span className="text-xs font-medium tracking-wide">{item.text}</span>
  );

  return item.link ? (
    <Link href={item.link} className="hover:underline">
      {label}
    </Link>
  ) : (
    label
  );
}
