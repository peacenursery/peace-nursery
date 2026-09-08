import Link from "next/link";
import {
  IconBreeze,
  IconChip,
  IconSunLeaf,
  IconWateringCan,
} from "@/components/shared/icons";
import { NatureAccent } from "@/components/shared/nature-accent";
import { SectionHeading } from "@/components/customer/section-heading";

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
const PILLARS = [
  {
    icon: IconWateringCan,
    title: "Water",
    body: "More plants die of kindness than neglect. Wait until the top inch of soil is dry, then water until it runs out of the bottom.",
    chip: "green",
  },
  {
    icon: IconSunLeaf,
    title: "Light",
    body: "Bright but indirect suits nearly everything indoors. A north window in Hazaribagh still beats the middle of a room.",
    chip: "gold",
  },
  {
    icon: IconBreeze,
    title: "Air",
    body: "Still, dry air is what browns the leaf tips. Keep pots off the path of a cooler or a fan, and group them so they hold their own humidity.",
    chip: "green",
  },
] as const;

export function CareGuideCards({
  action,
}: {
  action?: { href: string; label: string };
}) {
  return (
    <section className="pn-section pn-container relative isolate overflow-x-clip">
      <NatureAccent
        name="pothos-vine-trailing"
        width={170}
        className="-top-6 right-0 -z-10 hidden opacity-55 lg:block"
      />
      <SectionHeading
        eyebrow="Plant care"
        title="Keeping it alive: a guide"
        description="Three things to get right. Everything else is detail."
      />

      {/* One ground for all three, not sage / gold / green.
          Three cards in three different tints made the row read as three
          unrelated things, and it was the only place on the page where a
          card was not Ivory. Colour belongs in the icon chip, which is small
          enough that three of them are an accent rather than three fields. */}
      <ul className="pn-heading-gap grid gap-4 md:grid-cols-3 md:gap-5">
        {PILLARS.map(({ icon: Icon, title, body, chip }) => (
          <li key={title} className="pn-card p-6 md:p-7">
            <IconChip tone={chip}>
              <Icon className="size-7" />
            </IconChip>
            <h3 className="pn-card-title mt-5">{title}</h3>
            <p className="mt-2 text-sm leading-relaxed text-muted-foreground">
              {body}
            </p>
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
