import { getContentBlocks } from "@/lib/actions/content";
import { Announcement, Band } from "@/components/customer/content-block-views";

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
  page: "home" | "shop";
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
