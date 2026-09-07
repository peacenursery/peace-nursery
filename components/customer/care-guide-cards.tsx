import Link from "next/link";
import { Droplets, Sun, Wind } from "lucide-react";

/**
 * The three things that kill a houseplant, in the order they kill it.
 *
 * This is editorial, not catalogue data — it is the same advice for every
 * plant we sell, so it is written here rather than pulled from a table.
 * Anything plant-specific belongs on the product page's care panel instead
 * (see CareChips), and the two must not drift into saying different things.
 */
const PILLARS = [
  {
    icon: Droplets,
    title: "Water",
    body: "More plants die of kindness than neglect. Wait until the top inch of soil is dry, then water until it runs out of the bottom.",
    tone: "bg-pn-sage-100",
    iconTone: "bg-pn-green-600 text-pn-neutral-0",
  },
  {
    icon: Sun,
    title: "Light",
    body: "Bright but indirect suits nearly everything indoors. A north window in Hazaribagh still beats the middle of a room.",
    tone: "bg-pn-gold-50",
    iconTone: "bg-pn-gold-400 text-pn-charcoal",
  },
  {
    icon: Wind,
    title: "Air",
    body: "Still, dry air is what browns the leaf tips. Keep pots off the path of a cooler or a fan, and group them so they hold their own humidity.",
    tone: "bg-pn-green-50",
    iconTone: "bg-pn-forest-pine text-pn-neutral-0",
  },
] as const;

export function CareGuideCards({
  action,
}: {
  action?: { href: string; label: string };
}) {
  return (
    <section className="pn-container py-14 md:py-20">
      <div className="text-center">
        <p className="pn-eyebrow text-pn-green-700">Plant care</p>
        <h2 className="mt-3">The care guide</h2>
        <p className="mx-auto mt-3 max-w-md text-muted-foreground">
          Three things to get right. Everything else is detail.
        </p>
      </div>

      <ul className="mt-10 grid gap-4 md:grid-cols-3">
        {PILLARS.map(({ icon: Icon, title, body, tone, iconTone }) => (
          <li
            key={title}
            className={`rounded-3xl p-6 ring-1 ring-foreground/8 ${tone}`}
          >
            <span
              className={`flex size-11 items-center justify-center rounded-full ${iconTone}`}
            >
              <Icon className="size-5" aria-hidden />
            </span>
            <h3 className="pn-editorial mt-5 text-2xl">{title}</h3>
            <p className="mt-2 text-sm leading-relaxed text-pn-neutral-700">
              {body}
            </p>
          </li>
        ))}
      </ul>

      {action && (
        <div className="mt-8 text-center">
          <Link
            href={action.href}
            className="inline-flex min-h-11 items-center text-sm font-medium text-primary underline-offset-4 hover:underline"
          >
            {action.label}
          </Link>
        </div>
      )}
    </section>
  );
}
