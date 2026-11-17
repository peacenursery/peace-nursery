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

  // Each copy slides left by its own width, so the loop is seamless only if
  // one copy is wider than the screen; three short offers left a bare strip
  // on wide monitors. Repeating the offers to at least MIN_ITEMS per copy
  // (even ~220px each clears a 2560px screen). Repeats are hidden from screen
  // readers and the keyboard, and the duration grows with the copy so the
  // scroll speed stays the same.
  const MIN_ITEMS = 12;
  const repeats = Math.ceil(MIN_ITEMS / items.length);
  const run = Array.from({ length: repeats }, (_, r) =>
    items.map((item) => ({ ...item, key: `${r}-${item.id}`, repeat: r > 0 }))
  ).flat();
  const duration = { animationDuration: `${run.length * 12.5}s` };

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
        <div
          style={duration}
          className="flex shrink-0 animate-[pn-marquee_38s_linear_infinite] items-center gap-10 pr-10 whitespace-nowrap will-change-transform group-hover:[animation-play-state:paused]"
        >
          {run.map((item) => (
            <MarqueeItem key={item.key} item={item} hidden={item.repeat} />
          ))}
        </div>
        <div
          aria-hidden
          style={duration}
          className="flex shrink-0 animate-[pn-marquee_38s_linear_infinite] items-center gap-10 pr-10 whitespace-nowrap will-change-transform group-hover:[animation-play-state:paused]"
        >
          {run.map((item) => (
            <MarqueeItem key={`dup-${item.key}`} item={item} hidden />
          ))}
        </div>
      </div>
    </div>
  );
}

/** `hidden`: a visual repeat — skipped by screen readers and by Tab. */
function MarqueeItem({
  item,
  hidden = false,
}: {
  item: { text: string; link: string | null };
  hidden?: boolean;
}) {
  const label = (
    <span aria-hidden={hidden || undefined} className="text-xs font-medium tracking-wide">
      {item.text}
    </span>
  );

  return item.link ? (
    <Link
      href={item.link}
      className="hover:underline"
      aria-hidden={hidden || undefined}
      tabIndex={hidden ? -1 : undefined}
    >
      {label}
    </Link>
  ) : (
    label
  );
}
