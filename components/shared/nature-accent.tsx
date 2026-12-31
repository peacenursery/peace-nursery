import Image from "next/image";
import { cn } from "@/lib/utils";
import natureManifest from "@/public/assets/nature/manifest.json";

/**
 * PHOTOGRAPHIC NATURE CUTOUTS (Guide §23, fourth register)
 *
 * The site draws in three code registers — painterly, duotone, outline. This
 * is the fourth and the only one that is an image file: a real photographed
 * plant, alpha-matted out of the element sheets and living in
 * `public/assets/nature/`. It is decoration, never content: every instance is
 * `aria-hidden`, ignores the pointer, and carries no meaning a screen reader
 * would miss.
 *
 * Placement rules come from `public/assets/nature/README.md`:
 *   - hero / corner accents  — large leaves and vines, bled off a corner,
 *                              behind the text, one or two per viewport.
 *   - base                   — grass, moss, soil, sat on a band's bottom edge.
 *   - sprinkle               — small single leaves, scattered, out of tap
 *                              targets.
 *
 * Hold the line: no pinks or lilacs (Guide §23 — those are Ugaoo's palette),
 * never over text that needs contrast, and the big bleeds are `md:` and up so
 * a phone gets at most one small mark.
 */

const DIMENSIONS = Object.fromEntries(
  (natureManifest as { name: string; width: number; height: number }[]).map(
    (entry) => [entry.name, { w: entry.width, h: entry.height }]
  )
) as Record<string, { w: number; h: number }>;

/**
 * Every cutout in `public/assets/nature/`, as a literal union so a typo is a
 * type error. Kept in step with `manifest.json` by the assertion below — the
 * directory is generated, so this list only changes when a sheet is re-sliced.
 */
export const NATURE_NAMES = [
  "areca-palm-frond",
  "banana-leaf",
  "bird-of-paradise-leaves",
  "bonsai-tree-potted",
  "boxwood-shrub-round",
  "butterfly-monarch",
  "calathea-plant",
  "creeper-vine-light-green",
  "eucalyptus-branch",
  "eucalyptus-branch-round-leaves",
  "eucalyptus-leaf-round",
  "fan-palm-cluster",
  "fern-frond",
  "fiddle-leaf-fig-plant",
  "flower-white-single",
  "flowering-groundcover-white",
  "flowering-shrub-white",
  "foliage-sprig-branching",
  "grass-patch",
  "grass-tuft",
  "hibiscus-flower-pink",
  "hibiscus-flower-pink-large",
  "ivy-vine",
  "jasmine-flowers-white",
  "jasmine-flowers-white-cluster",
  "leaf-bright-textured",
  "leaf-broad-horizontal",
  "leaf-curved-broad",
  "leaf-dark-glossy",
  "leaf-glossy-large",
  "leaf-lime-small",
  "leaf-pink",
  "leaf-pointed-diagonal",
  "leaf-round-textured",
  "leaf-slim-diagonal",
  "leaf-slim-tilted",
  "leaf-small-flat",
  "leaf-veined-small",
  "leaf-with-dew",
  "monstera-cluster",
  "monstera-leaf",
  "moss-rock-with-clover",
  "mossy-boulder",
  "mossy-rocks-cluster",
  "mossy-rocks-with-plants",
  "olive-branch",
  "olive-branch-with-olives",
  "palm-frond",
  "peace-lily-flower",
  "peace-lily-plant",
  "peace-lily-potted-v2",
  "plumeria-flowers-white",
  "plumeria-flowers-white-cluster",
  "pothos-leaf-heart",
  "pothos-leaf-variegated",
  "pothos-potted-v2",
  "pothos-vine-lush",
  "pothos-vine-trailing",
  "rubber-plant-burgundy",
  "seedling-in-soil",
  "snake-plant",
  "snake-plant-potted",
  "soil-mound",
  "topiary-tree-on-moss",
  "zen-stones-stacked",
] as const;

export type NatureName = (typeof NATURE_NAMES)[number];

if (process.env.NODE_ENV !== "production") {
  const listed = new Set<string>(NATURE_NAMES);
  const shipped = new Set(Object.keys(DIMENSIONS));
  const missing = [...shipped].filter((n) => !listed.has(n));
  const stale = [...listed].filter((n) => !shipped.has(n));
  if (missing.length || stale.length) {
    console.warn(
      "[nature-accent] NATURE_NAMES is out of step with manifest.json" +
        (missing.length ? ` — missing: ${missing.join(", ")}` : "") +
        (stale.length ? ` — stale: ${stale.join(", ")}` : "")
    );
  }
}

type NatureAccentProps = {
  name: NatureName;
  /**
   * Rendered width in CSS pixels. Height follows the cutout's own aspect
   * ratio, so a layout only ever picks one number.
   */
  width: number;
  /**
   * Positioning and effects. This is where the `absolute inset-*`, rotation
   * and `opacity-*` utilities go — the component only sets `pointer-events`
   * and `select-none`. Pass `inline` to keep the image in normal flow
   * (e.g. centered inside an arch) instead of absolute positioning.
   */
  className?: string;
  style?: React.CSSProperties;
  /** Set on an accent that is above the fold and large enough to matter. */
  priority?: boolean;
  /** Keep the cutout in document flow instead of `position: absolute`. */
  inline?: boolean;
};

/**
 * One photographic cutout, positioned by the caller. Decorative only.
 */
export function NatureAccent({
  name,
  width,
  className,
  style,
  priority = false,
  inline = false,
}: NatureAccentProps) {
  const dim = DIMENSIONS[name] ?? { w: width, h: width };
  const height = Math.round((width / dim.w) * dim.h);

  return (
    <Image
      src={`/assets/nature/${name}.png`}
      alt=""
      aria-hidden
      role="presentation"
      draggable={false}
      width={width}
      height={height}
      sizes={`${width}px`}
      priority={priority}
      className={cn(
        "pointer-events-none select-none",
        !inline && "absolute",
        className
      )}
      style={style}
    />
  );
}
