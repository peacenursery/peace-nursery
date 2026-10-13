import Link from "next/link";
import {
  IconBreeze,
  IconChip,
  IconSunLeaf,
  IconWateringCan,
} from "@/components/shared/icons";
import { SectionHeading } from "@/components/customer/section-heading";
import type { HomeContent } from "@/lib/home-content";

/**
 * The three things that kill a houseplant, in the order they kill it.
 *
 * This is editorial, not catalogue data — it is the same advice for every
 * plant we sell, so it is written here rather than pulled from a table.
 * Anything plant-specific belongs on the product page's care panel instead
 * (see CareChips), and the two must not drift into saying different things.
 *
 * Each pillar's ground is a different tint of the palette so the row reads as
 * three subjects rather than three copies of one card, and the icons are the
 * brand's own set rather than Lucide's droplet/sun/wind — those three are the
 * most generic marks in the entire library and made the section look bought.
 */
// Icons stay with position; the words come from the home content.
const PILLAR_ART = [
  { icon: IconWateringCan, chip: "green" },
  { icon: IconSunLeaf, chip: "gold" },
  { icon: IconBreeze, chip: "green" },
] as const;

export function CareGuideCards({
  content,
  showAction = true,
}: {
  content: HomeContent["care"];
  showAction?: boolean;
}) {
  const pillars = content.pillars
    .map((p, i) => ({ ...p, ...PILLAR_ART[i % PILLAR_ART.length] }))
    .filter((p) => p.title);
  const action =
    showAction && content.actionLabel && content.actionHref
      ? { href: content.actionHref, label: content.actionLabel }
      : null;
  return (
    <section className="pn-section pn-container">
      <SectionHeading
        eyebrow={content.eyebrow || undefined}
        title={content.title}
        description={content.description || undefined}
      />

      {/* One ground for all three, not sage / gold / green.
          Three cards in three different tints made the row read as three
          unrelated things, and it was the only place on the page where a
          card was not Ivory. Colour belongs in the icon chip, which is small
          enough that three of them are an accent rather than three fields. */}
      <ul className="pn-heading-gap grid gap-4 md:grid-cols-3 md:gap-5">
        {pillars.map(({ icon: Icon, title, body, chip }) => (
          <li key={title} className="pn-card pn-lift group flex gap-4 p-5 md:block md:p-7">
            <IconChip
              tone={chip}
              className="shrink-0 transition-transform duration-300 group-hover:-translate-y-1 group-hover:rotate-3"
            >
              <Icon className="size-7" />
            </IconChip>
            <div className="min-w-0">
              <h3 className="pn-card-title md:mt-5">{title}</h3>
              <p className="mt-1.5 text-sm leading-relaxed text-muted-foreground md:mt-2">
                {body}
              </p>
            </div>
          </li>
        ))}
      </ul>

      {action && (
        <div className="mt-9">
          <Link
            href={action.href}
            className="inline-flex min-h-11 items-center text-sm font-semibold text-primary"
          >
            <span className="pn-underline-accent pb-0.5">{action.label}</span>
          </Link>
        </div>
      )}
    </section>
  );
}
