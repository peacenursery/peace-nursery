import Image from "next/image";
import Link from "next/link";
import { ArrowRight } from "lucide-react";
import { ImagePlaceholder } from "@/components/shared/image-placeholder";
import { SectionHeading } from "@/components/customer/section-heading";
import { cn } from "@/lib/utils";

type Tile = {
  href: string;
  name: string;
  image?: string | null;
};

/**
 * The four-up collection strip.
 *
 * Alternate tiles drop half a step on desktop. The stagger is what stops four
 * identical 4:5 rectangles reading as a table, and it only applies from `md`
 * up — on a phone the tiles are stacked, where an offset would just look like
 * broken spacing.
 *
 * Photography carries each tile and the label sits on it, so every card needs
 * a scrim: a category photo is unpredictable — a pale seed packet and a dark
 * jungle leaf both have to hold cream text. Tiles with no image fall back to
 * the Sage field the rest of the site uses for missing photography rather
 * than collapsing the layout.
 */
export function CuratedCollections({
  tiles,
  title = "Curated collections",
  action,
}: {
  tiles: Tile[];
  title?: string;
  action?: { href: string; label: string };
}) {
  if (tiles.length === 0) return null;
  const lone = (i: number) => tiles.length % 2 === 1 && i === tiles.length - 1;

  return (
    <section className="pn-container pn-section">
      {/* The shared heading, so the action carries the same arrow and sits
          on the title's row like every other band on the page. */}
      <SectionHeading title={title} action={action} />

      {/* The stagger leaves the last row uneven by design, so the grid keeps
          bottom room for the dropped tiles instead of clipping them. */}
      <ul className={cn("pn-heading-gap grid grid-cols-2 gap-3 md:gap-4 md:pb-8", tiles.length === 3 ? "lg:grid-cols-3" : "lg:grid-cols-4")}>
        {tiles.map((tile, i) => (
          <li
            key={tile.href}
            className={cn(
              i % 2 === 1 && "md:translate-y-8",
              // An odd last tile takes the full two-up row below `lg` instead
              // of sitting alone beside an empty cell.
              lone(i) && "col-span-2 lg:col-span-1"
            )}
          >
            <Link
              href={tile.href}
              className={cn(
                "group pn-panel pn-lift relative block aspect-4/5 overflow-hidden bg-pn-sage-100 ring-1 ring-foreground/8",
                lone(i) && "aspect-8/5 lg:aspect-4/5"
              )}
            >
              {tile.image ? (
                <Image
                  src={tile.image}
                  alt=""
                  // Decorative: the tile's own label is the accessible name,
                  // so a duplicated alt would just be read twice.
                  aria-hidden
                  fill
                  className="object-cover transition-transform duration-700 ease-out group-hover:scale-[1.04] motion-reduce:transition-none"
                  sizes="(max-width: 768px) 100vw, (max-width: 1024px) 50vw, 25vw"
                  priority={i < 2}
                />
              ) : (
                <ImagePlaceholder
                  label={`${tile.name} photo`}
                  hint="4:5, the collection together in one room"
                  className="pb-20 md:pb-28"
                  compact
                />
              )}

              <span
                aria-hidden
                className={cn(
                  "absolute inset-0 bg-gradient-to-t to-transparent",
                  tile.image
                    ? "from-pn-forest-pine/85 via-pn-forest-pine/30"
                    : "from-pn-forest-pine/90 via-transparent via-45%"
                )}
              />

              <span className="absolute inset-x-0 bottom-0 p-4 md:p-6">
                <span className="pn-editorial block text-base leading-tight font-semibold text-pn-cream sm:text-xl md:text-2xl">
                  {tile.name}
                </span>

                {/* Reveals on hover, but the tile is a link with a visible
                    title either way — this is emphasis, never the only cue
                    that the card is clickable. */}
                <span className="mt-2 flex translate-y-3 items-center gap-1.5 text-sm font-semibold text-pn-marigold opacity-0 transition-all duration-300 group-hover:opacity-100 group-focus-visible:translate-y-0 group-focus-visible:opacity-100">
                  Explore
                  <ArrowRight className="size-4" aria-hidden />
                </span>
              </span>
            </Link>
          </li>
        ))}
      </ul>
    </section>
  );
}
