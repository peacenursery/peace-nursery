import Link from "next/link";
import {
  IllustrationDisc,
  IllustrationFloweringPlant,
  IllustrationGift,
  IllustrationLeafyPlant,
  IllustrationOutdoorPlant,
  IllustrationPotStack,
  IllustrationSeeds,
  IllustrationSoilBag,
  IllustrationSoilMound,
  IllustrationSprayer,
  IllustrationSucculent,
  IllustrationTools,
  IllustrationWateringCan,
} from "@/components/shared/illustrations";
import { QUICK_COMMERCE_ENABLED } from "@/lib/constants";

/**
 * Shop by category, as illustration.
 *
 * Category photography does not exist and would not work here anyway: nine
 * photographs of nine plants all read as "plant", whereas nine drawings read
 * as nine different errands. This is the painterly register's main home
 * (Guide §23).
 *
 * `slug` is matched against the real category and product-type slugs, so a
 * tile only renders when there is something behind it — a rail of nine tiles
 * where four are dead ends is worse than a rail of five.
 */
const TILES = [
  { slug: "indoor-plants", href: "/shop?category=indoor-plants", label: "Indoor plants", art: IllustrationLeafyPlant, tone: "sage" },
  { slug: "flowering-plants", href: "/shop?category=flowering-plants", label: "Flowering", art: IllustrationFloweringPlant, tone: "gold" },
  { slug: "succulents", href: "/shop?category=succulents", label: "Succulents", art: IllustrationSucculent, tone: "sage" },
  { slug: "outdoor-plants", href: "/shop?category=outdoor-plants", label: "Outdoor", art: IllustrationOutdoorPlant, tone: "cream" },
  { slug: "pots-planters", href: "/shop?category=pots-planters", label: "Pots", art: IllustrationPotStack, tone: "gold" },
  { slug: "ceramic-pots", href: "/shop?category=ceramic-pots", label: "Ceramic", art: IllustrationPotStack, tone: "cream" },
  { slug: "plant-care", href: "/shop?category=plant-care", label: "Soil & feed", art: IllustrationSoilBag, tone: "sage" },
  { slug: "gardening-supplies", href: "/shop?category=gardening-supplies", label: "Tools", art: IllustrationTools, tone: "cream" },
] as const;

/** Extras that are not categories but are real destinations. */
const EXTRAS = QUICK_COMMERCE_ENABLED
  ? ([
      {
        slug: "__quick",
        href: "/shop?commerceMode=QUICK",
        label: "Need it today",
        art: IllustrationSprayer,
        tone: "gold",
      },
    ] as const)
  : ([] as const);

/** Kept so the unused-art lint stays honest about what the set contains. */
const RESERVE = [
  IllustrationSoilMound,
  IllustrationSeeds,
  IllustrationWateringCan,
  IllustrationGift,
  ...(QUICK_COMMERCE_ENABLED ? [] : [IllustrationSprayer]),
];
void RESERVE;

export function CategoryRail({
  /** Slugs that actually hold published products. */
  available,
  title = "What are you here for?",
}: {
  available: Set<string>;
  title?: string;
}) {
  const tiles = [...TILES.filter((t) => available.has(t.slug)), ...EXTRAS];
  if (tiles.length < 3) return null;

  return (
    <section className="pn-section-tight pn-container">
      <h2 className="text-[length:var(--pn-text-h3)]">{title}</h2>

      {/* Scrolls on a phone rather than wrapping to three cramped rows. The
          negative margin lets the first tile sit flush with the container and
          the last one still clear the edge. */}
      <ul className="-mx-4 mt-6 flex snap-x snap-mandatory gap-3 overflow-x-auto px-4 pb-2 md:mx-0 md:grid md:grid-cols-5 md:gap-4 md:overflow-visible md:px-0 lg:grid-cols-9">
        {tiles.map(({ href, label, art: Art, tone }) => (
          <li key={href} className="snap-start">
            <Link
              href={href}
              className="group flex w-20 flex-col items-center gap-2 md:w-auto"
            >
              <IllustrationDisc
                tone={tone}
                className="transition-transform duration-300 ease-out group-hover:-translate-y-1.5 group-hover:scale-105 group-active:scale-95"
              >
                <Art className="size-14 transition-transform duration-300 group-hover:rotate-3" />
              </IllustrationDisc>
              <span className="text-center text-xs leading-snug font-medium text-balance transition-colors group-hover:text-pn-botanical-green">
                {label}
              </span>
            </Link>
          </li>
        ))}
      </ul>
    </section>
  );
}
