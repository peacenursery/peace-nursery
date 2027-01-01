import Link from "next/link";
import {
  IllustrationDisc,
  IllustrationFloweringPlant,
  IllustrationLeafyPlant,
  IllustrationOutdoorPlant,
  IllustrationPotStack,
  IllustrationSoilBag,
  IllustrationSucculent,
  IllustrationTools,
} from "@/components/shared/illustrations";
import type { HomeContent } from "@/lib/home-content";

/**
 * Shop by category, as illustration.
 *
 * Nine photographs of nine plants all read as "plant", whereas nine drawings
 * read as nine different errands. This is the painterly register's main home
 * (Guide §23). The words, links and any photo in place of a drawing are home
 * content; the drawings go by position.
 */
const ART = [
  IllustrationLeafyPlant,
  IllustrationFloweringPlant,
  IllustrationSucculent,
  IllustrationOutdoorPlant,
  IllustrationPotStack,
  IllustrationPotStack,
  IllustrationSoilBag,
  IllustrationTools,
] as const;

export function CategoryRail({
  /** Slugs that actually hold published products. */
  available,
  content,
}: {
  available: Set<string>;
  content: HomeContent["categories"];
}) {
  const tiles = content.tiles
    .map((t, i) => ({ ...t, Art: ART[i % ART.length], tone: i % 2 === 0 ? ("sage" as const) : ("gold" as const) }))
    .filter((t) => {
      if (!t.label || !t.href) return false;
      // A category with nothing in it would be a dead end.
      const slug = t.href.match(/[?&]category=([\w-]+)/)?.[1];
      return !slug || available.has(slug);
    });
  if (tiles.length < 3) return null;

  return (
    <section className="pn-section-tight pn-container">
      <h2 className="text-[length:var(--pn-text-h3)]">{content.title}</h2>

      {/* Scrolls on a phone rather than wrapping to three cramped rows. The
          negative margin lets the first tile sit flush with the container and
          the last one still clear the edge. */}
      <ul className="-mx-4 mt-6 flex snap-x snap-mandatory scroll-px-4 gap-3 overflow-x-auto px-4 pb-2 md:mx-0 md:justify-between md:overflow-visible md:px-0">
        {tiles.map(({ href, label, image, Art, tone }) => (
          <li key={`${href}-${label}`} className="snap-start">
            <Link
              href={href}
              className="group flex w-20 flex-col items-center gap-2"
            >
              <IllustrationDisc tone={tone} className={image ? "overflow-hidden" : undefined}>
                {image ? (
                  // eslint-disable-next-line @next/next/no-img-element
                  <img src={image} alt="" loading="lazy" className="size-full object-cover" />
                ) : (
                  <Art className="size-14 duration-300" />
                )}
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
