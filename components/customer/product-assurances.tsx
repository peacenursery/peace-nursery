import Link from "next/link";
import {
  IconHandSprout,
  IconParcelLeaf,
  IconWateringCan,
} from "@/components/shared/icons";

/**
 * The three promises, stated where the customer is deciding.
 *
 * Marigold bars, which is the accent's loudest legitimate use anywhere on the
 * site: Charcoal on Marigold is 8.6:1, the bars are small, and they sit
 * against Cream where nothing else is competing. Two tones so the row reads
 * as three items rather than one block.
 *
 * Every line here is something the business can actually keep, and each one
 * points at the surface that keeps it. Ugaoo's own version of this strip
 * promises a "30-Day Plant Guarantee" — we do not have that policy, so we do
 * not print it. A promise on a product page is an operational commitment
 * (Guide §13).
 */
const ASSURANCES = [
  {
    icon: IconParcelLeaf,
    label: "Arrives healthy, or we replace it",
    href: "/account/orders",
    tone: "bg-pn-marigold",
  },
  {
    icon: IconWateringCan,
    label: "Free care support",
    href: "/services/diagnosis",
    tone: "bg-pn-gold-300",
  },
  {
    icon: IconHandSprout,
    label: "Watering reminders",
    href: "/account/plants",
    tone: "bg-pn-gold-300",
  },
] as const;

export function ProductAssurances() {
  return (
    <ul className="grid gap-2">
      {ASSURANCES.map(({ icon: Icon, label, href, tone }) => (
        <li key={label}>
          <Link
            href={href}
            className={`flex min-h-11 items-center gap-2.5 rounded-inset px-3.5 py-2.5 text-sm font-semibold text-pn-charcoal transition-opacity hover:opacity-90 ${tone}`}
          >
            <Icon className="size-5 shrink-0" accent="var(--pn-charcoal)" />
            {label}
          </Link>
        </li>
      ))}
    </ul>
  );
}
