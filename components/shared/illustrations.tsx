import { cn } from "@/lib/utils";

/**
 * PEACE NURSERY PAINTERLY ILLUSTRATIONS (Guide §23)
 *
 * The site draws in three registers and this file owns one of them:
 *
 *   painterly  — here. Layered flat shapes, 3–5 tones, one soft shadow,
 *                no outline. Carries emotional and category work.
 *   duotone    — `icons.tsx`. One green mass, one marigold highlight.
 *                Must read at 20px, which painterly does not.
 *   outline    — `icons.tsx` `Pot*` family. Single stroke, for pickers
 *                where the customer is comparing silhouettes.
 *
 * Rules these obey, all from Guide §23:
 *
 *   - 32×32 viewBox, so a painterly mark and a duotone icon line up when
 *     they sit in one row.
 *   - Exactly one soft shadow per illustration, under the object. It
 *     grounds the thing; a second one makes it float.
 *   - No gradients, no strokes on the fills, no 3D.
 *   - Foliage uses `currentColor` for its mid tone wherever the mark has
 *     to survive `.pn-band-pine`.
 *
 * Every one of these was rasterised with `sharp` and looked at before it
 * shipped. That is not optional — the first duotone pass had a watering can
 * that read as a backpack, and the path data gave no hint of it.
 */

type IllustrationProps = React.SVGProps<SVGSVGElement> & {
  className?: string;
};

/* The palette, resolved once. Illustration-scoped tints (Guide §23) plus the
   brand greens. Written as `var()` so a theme change reaches the artwork. */
const LEAF_DARK = "var(--pn-green-800)";
const LEAF_MID = "var(--pn-green-600)";
const LEAF_LIT = "var(--pn-sage-400)";
const LEAF_PALE = "var(--pn-sage-200)";
const GOLD = "var(--pn-marigold)";
const GOLD_DEEP = "var(--pn-gold-500)";
const CLAY = "var(--pn-ill-terracotta)";
const CLAY_DARK = "var(--pn-ill-clay)";
const SOIL = "var(--pn-ill-soil)";
const BLUSH = "var(--pn-ill-blush)";

function Illustration({
  className,
  children,
  ...rest
}: IllustrationProps & { children: React.ReactNode }) {
  return (
    <svg
      viewBox="0 0 32 32"
      fill="none"
      aria-hidden
      focusable="false"
      {...rest}
      className={cn("size-16", className)}
    >
      {children}
    </svg>
  );
}

/** The one shadow. Every illustration gets this and only this. */
function Ground({
  cx = 16,
  rx = 9.5,
  cy = 29.4,
}: {
  cx?: number | string;
  rx?: number | string;
  cy?: number | string;
}) {
  return <ellipse cx={cx} cy={cy} rx={rx} ry="1.5" fill="rgb(32 39 34 / 9%)" />;
}

/* -------------------------------------------------------------------------
   PLANTS
   ------------------------------------------------------------------------- */

/** Big-leaf houseplant in a terracotta pot. Indoor plants, the default mark. */
export function IllustrationLeafyPlant({ className, ...rest }: IllustrationProps) {
  return (
    <Illustration className={className} {...rest}>
      <Ground />
      <path d="M15.4 20.5c-.8-5.6-4.2-8.9-9.6-9.4.3 5.8 3.6 9.4 9.6 9.4Z" fill={LEAF_DARK} />
      <path d="M16.6 17.8c.5-6 4-9.6 9.8-10.1-.2 6.2-3.7 10.1-9.8 10.1Z" fill="currentColor" />
      <path d="M15.8 15.2c-1.6-4.7-1-8.7 1.9-11.8 2.3 3.6 2 7.6-1.9 11.8Z" fill={LEAF_LIT} />
      <path d="M16 21.5v-7.8" stroke={LEAF_DARK} strokeWidth="1.3" strokeLinecap="round" />
      <path d="M8.2 20.6h15.6l-1.5 6.6a2.2 2.2 0 0 1-2.1 1.7h-8.4a2.2 2.2 0 0 1-2.1-1.7Z" fill={CLAY} />
      <path d="M16 20.6h7.8l-1.5 6.6a2.2 2.2 0 0 1-2.1 1.7H16Z" fill={CLAY_DARK} />
      <rect x="7.2" y="18.6" width="17.6" height="2.9" rx="1.45" fill={CLAY} />
      <rect x="16" y="18.6" width="8.8" height="2.9" rx="1.45" fill={CLAY_DARK} />
    </Illustration>
  );
}

/** Marigold blooms over foliage. Flowering plants. */
export function IllustrationFloweringPlant({ className, ...rest }: IllustrationProps) {
  return (
    <Illustration className={className} {...rest}>
      <Ground />
      <path d="M16 21.2c-4.6-.4-7.3-3-8-7.7 4.7.5 7.4 3.1 8 7.7Z" fill={LEAF_DARK} />
      <path d="M16 21.2c4.6-.4 7.3-3 8-7.7-4.7.5-7.4 3.1-8 7.7Z" fill="currentColor" />
      <path d="M16 21.6v-8.4" stroke={LEAF_DARK} strokeWidth="1.3" strokeLinecap="round" />
      {/* Three blooms, not one — a single flower reads as a logo. */}
      <circle cx="10.6" cy="9.4" r="3.4" fill={GOLD} />
      <circle cx="10.6" cy="9.4" r="1.3" fill={GOLD_DEEP} />
      <circle cx="21.6" cy="10.8" r="2.8" fill={GOLD} />
      <circle cx="21.6" cy="10.8" r="1.1" fill={GOLD_DEEP} />
      <circle cx="16.2" cy="5.4" r="3.9" fill={GOLD} />
      <circle cx="16.2" cy="5.4" r="1.5" fill={GOLD_DEEP} />
      <path d="M9 21.2h14l-1.3 6.3a2.2 2.2 0 0 1-2.1 1.8h-7.2a2.2 2.2 0 0 1-2.1-1.8Z" fill={BLUSH} />
      <path d="M16 21.2h7l-1.3 6.3a2.2 2.2 0 0 1-2.1 1.8H16Z" fill={CLAY} />
    </Illustration>
  );
}

/** Rosette succulent in a low bowl. Succulents and cacti. */
export function IllustrationSucculent({ className, ...rest }: IllustrationProps) {
  return (
    <Illustration className={className} {...rest} >
      <Ground rx="10" />
      {/* A rosette, drawn outermost pair first so the inner leaves overlap
          them. The first pass stacked five leaves up the centre, which reads
          as a small plant in a tall cup rather than a succulent. */}
      <path d="M16 20.4C10.8 19.6 7.6 16.6 6.4 11.2c5.2 1.2 8.4 4.2 9.6 9.2Z" fill={LEAF_DARK} />
      <path d="M16 20.4c5.2-.8 8.4-3.8 9.6-9.2-5.2 1.2-8.4 4.2-9.6 9.2Z" fill="currentColor" />
      <path d="M16 20.4c-3.8-2.6-5.2-6.2-4.2-10.6 3.4 2.4 4.8 6 4.2 10.6Z" fill={LEAF_MID} />
      <path d="M16 20.4c3.8-2.6 5.2-6.2 4.2-10.6-3.4 2.4-4.8 6-4.2 10.6Z" fill={LEAF_LIT} />
      <path d="M16 20.4c-2-3.6-2-7 0-10.2 2 3.2 2 6.6 0 10.2Z" fill={LEAF_PALE} />
      {/* A low, wide bowl. Succulents are sold in shallow dishes and the
          silhouette is half of how the category is recognised. */}
      <path d="M4.6 20.6h22.8v1.8c0 3.6-2.9 6.5-6.5 6.5h-9.8c-3.6 0-6.5-2.9-6.5-6.5Z" fill={CLAY} />
      <path d="M16 20.6h11.4v1.8c0 3.6-2.9 6.5-6.5 6.5H16Z" fill={CLAY_DARK} />
      {/* Grit mulch — what makes it a planted dish rather than a bowl. */}
      <circle cx="9.6" cy="22.2" r="1.1" fill={GOLD} />
      <circle cx="13.4" cy="23" r="0.8" fill={BLUSH} />
      <circle cx="21.4" cy="22.4" r="1" fill={BLUSH} />
    </Illustration>
  );
}

/** A shrub rooted in open ground. Outdoor plants. */
export function IllustrationOutdoorPlant({ className, ...rest }: IllustrationProps) {
  return (
    <Illustration className={className} {...rest}>
      <Ground rx="12" cy="29.6" />
      {/* Foliage carries this one, not the soil. The first pass gave the bed
          a third of the height and the shrub read as a seedling. */}
      <path d="M16 24.6V10.2" stroke={SOIL} strokeWidth="2" strokeLinecap="round" />
      <path d="M15.4 21.4C10 20.8 6.9 17.6 6.2 11.6c5.5.7 8.6 3.9 9.2 9.8Z" fill={LEAF_DARK} />
      <path d="M16.6 17.8c.6-5.9 3.7-9.1 9.2-9.8-.7 6-3.8 9.2-9.2 9.8Z" fill="currentColor" />
      <path d="M16 13.6c-3.8-3.4-4.7-7.4-2.6-12 4 2.7 4.9 6.7 2.6 12Z" fill={LEAF_LIT} />
      <path d="M4.4 24.8h23.2a1.7 1.7 0 0 1 1.6 2.2c-.7 1.9-2.6 2.9-5.7 2.9H8.5c-3.1 0-5-1-5.7-2.9a1.7 1.7 0 0 1 1.6-2.2Z" fill={SOIL} />
      <path d="M8 26.6h4.6M19.2 27h4.8" stroke={CLAY} strokeWidth="1.2" strokeLinecap="round" />
    </Illustration>
  );
}

/* -------------------------------------------------------------------------
   POTS
   ------------------------------------------------------------------------- */

/** Three pots, nested. Pots and planters. */
export function IllustrationPotStack({ className, ...rest }: IllustrationProps) {
  return (
    <Illustration className={className} {...rest}>
      <Ground rx="11" />
      <path d="M2.6 12.4h11.2l-1.4 13.4a2 2 0 0 1-2 1.8H6a2 2 0 0 1-2-1.8Z" fill={BLUSH} />
      <rect x="1.8" y="10.6" width="12.8" height="2.6" rx="1.3" fill={BLUSH} />
      <path d="M17.6 16.2h11.8l-1.3 10.2a2 2 0 0 1-2 1.7h-5.2a2 2 0 0 1-2-1.7Z" fill={CLAY} />
      <path d="M23.5 16.2h5.9l-1.3 10.2a2 2 0 0 1-2 1.7h-2.6Z" fill={CLAY_DARK} />
      <rect x="16.8" y="14.4" width="13.4" height="2.6" rx="1.3" fill={CLAY} />
      <rect x="23.5" y="14.4" width="6.7" height="2.6" rx="1.3" fill={CLAY_DARK} />
      <path d="M11 20.4h11l-1.1 7.2a2 2 0 0 1-2 1.7h-4.8a2 2 0 0 1-2-1.7Z" fill={LEAF_LIT} />
      <rect x="10.2" y="18.8" width="12.6" height="2.4" rx="1.2" fill={LEAF_PALE} />
    </Illustration>
  );
}

/* -------------------------------------------------------------------------
   SOIL, FEED AND SEED
   ------------------------------------------------------------------------- */

/** A loose mound of potting mix. Soil and cocopeat. */
export function IllustrationSoilMound({ className, ...rest }: IllustrationProps) {
  return (
    <Illustration className={className} {...rest}>
      <Ground rx="11.5" />
      <path d="M3 27.4c1.4-7.2 5.7-11 13-11.4 7.3.4 11.6 4.2 13 11.4Z" fill={SOIL} />
      <path d="M16 16c7.3.4 11.6 4.2 13 11.4h-13Z" fill={CLAY_DARK} />
      {/* Clods, so the mound reads as loose mix rather than a hill. They were
          Clay on Soil at the first pass — four points apart, invisible. */}
      <circle cx="10.4" cy="23.4" r="1.5" fill={BLUSH} />
      <circle cx="16.6" cy="20.6" r="1.2" fill={GOLD} />
      <circle cx="21.8" cy="24" r="1.4" fill={BLUSH} />
      <circle cx="13.6" cy="26.4" r="1" fill={CLAY} />
    </Illustration>
  );
}

/** An open sack of mix. Fertiliser, compost, cocopeat blocks. */
export function IllustrationSoilBag({ className, ...rest }: IllustrationProps) {
  return (
    <Illustration className={className} {...rest}>
      <Ground rx="10" />
      {/* The two pinched corners are the whole trick. Without them a sack
          silhouette is just a cup, which is what the first pass drew. */}
      <path d="M8.6 12.4C6.6 9.6 6.9 7.8 9.4 7.2c2.4-.6 4 .6 4.6 3.6Z" fill={CLAY_DARK} />
      <path d="M23.4 12.4c2-2.8 1.7-4.6-.8-5.2-2.4-.6-4 .6-4.6 3.6Z" fill={CLAY_DARK} />
      {/* Bottom-heavy body: a filled sack slumps outward at the foot. */}
      <path d="M9 11.6h14a2 2 0 0 1 2 1.8l1 11.4a3.4 3.4 0 0 1-3.4 3.7H9.4A3.4 3.4 0 0 1 6 24.8l1-11.4a2 2 0 0 1 2-1.8Z" fill={BLUSH} />
      <path d="M16 11.6h7a2 2 0 0 1 2 1.8l1 11.4a3.4 3.4 0 0 1-3.4 3.7H16Z" fill={CLAY} />
      {/* Rolled top band, then the mix showing above the fold. */}
      <path d="M10.4 11.6c1.4-2.6 3.3-3.9 5.6-3.9s4.2 1.3 5.6 3.9Z" fill={SOIL} />
      <rect x="7.6" y="11.2" width="16.8" height="3.2" rx="1.6" fill={CLAY_DARK} />
      {/* A marigold label, because a bag of feed always carries one. */}
      <rect x="11.4" y="17.4" width="9.2" height="6" rx="1.2" fill={GOLD} />
      <path d="M16 22.2v-3" stroke={LEAF_MID} strokeWidth="1.1" strokeLinecap="round" />
      <path d="M15.7 20.4c-1.5-.1-2.4-1-2.6-2.6 1.6.2 2.5 1.1 2.6 2.6Z" fill={LEAF_MID} />
    </Illustration>
  );
}

/** Two beans, one splitting into a sprout. Seeds. */
export function IllustrationSeeds({ className, ...rest }: IllustrationProps) {
  return (
    <Illustration className={className} {...rest}>
      <Ground rx="10" />
      <ellipse cx="9.4" cy="23.2" rx="5.6" ry="4.4" transform="rotate(-18 9.4 23.2)" fill={SOIL} />
      <path d="M7.4 21.6c1.2-1 2.6-1.4 4.2-1.2" stroke={CLAY} strokeWidth="1.2" strokeLinecap="round" />
      <ellipse cx="21.6" cy="21.8" rx="5.4" ry="4.2" transform="rotate(14 21.6 21.8)" fill={CLAY_DARK} />
      <path d="M21.4 17.8V8.6" stroke={LEAF_MID} strokeWidth="1.4" strokeLinecap="round" />
      <path d="M20.8 11.6c-3.1-.3-4.9-2.2-5.3-5.4 3.2.4 5 2.2 5.3 5.4Z" fill={LEAF_DARK} />
      <path d="M22 9.6c.3-3.2 2.1-5 5.3-5.4-.4 3.2-2.2 5.1-5.3 5.4Z" fill="currentColor" />
    </Illustration>
  );
}

/* -------------------------------------------------------------------------
   TOOLS AND CARE
   ------------------------------------------------------------------------- */

/** Hand fork and trowel, crossed. Gardening supplies. */
export function IllustrationTools({ className, ...rest }: IllustrationProps) {
  return (
    <Illustration className={className} {...rest}>
      <Ground rx="10" />
      {/* Fork on the left, trowel on the right, splayed further apart than
          the first pass — at ±14° the two heads overlapped and the pair read
          as three paint brushes. */}
      <g transform="rotate(-20 16 24)">
        <rect x="8.4" y="15.6" width="3.2" height="12.8" rx="1.6" fill={CLAY} />
        <rect x="6.8" y="11.6" width="6.4" height="4.6" rx="1" fill={LEAF_MID} />
        <path d="M7.4 3.6v8.4M10 3.6v8.4M12.6 3.6v8.4" stroke={LEAF_MID} strokeWidth="2.1" strokeLinecap="round" />
      </g>
      <g transform="rotate(20 16 24)">
        <rect x="20.4" y="15.6" width="3.2" height="12.8" rx="1.6" fill={BLUSH} />
        {/* A trowel is a teardrop with a point at the top, not a rounded
            paddle — the point is what separates it from the fork's handle. */}
        <path d="M22 2.6c2.6 2.8 3.9 5.9 3.9 9.2 0 3-1.3 4.6-3.9 4.6s-3.9-1.6-3.9-4.6c0-3.3 1.3-6.4 3.9-9.2Z" fill={LEAF_LIT} />
        <path d="M22 2.6c2.6 2.8 3.9 5.9 3.9 9.2 0 3-1.3 4.6-3.9 4.6Z" fill={LEAF_MID} />
      </g>
    </Illustration>
  );
}

/** Watering can, mid-pour. Watering and the care guide. */
export function IllustrationWateringCan({ className, ...rest }: IllustrationProps) {
  return (
    <Illustration className={className} {...rest}>
      <Ground cx="19" rx="8" />
      <path d="M13.6 17.8 5.4 11.6" stroke={GOLD_DEEP} strokeWidth="3" strokeLinecap="round" />
      <path d="M2.6 8 8 12.2a1.5 1.5 0 0 1-1.9 2.3L1.4 10.6A1.5 1.5 0 0 1 2.6 8Z" fill={GOLD_DEEP} />
      <path d="M14.4 10.4c0-2.4 1.7-3.8 4.2-3.8s4.2 1.4 4.2 3.8" stroke={GOLD_DEEP} strokeWidth="2.2" strokeLinecap="round" />
      <path d="M12.4 10.6h15a1.6 1.6 0 0 1 1.6 1.6v9.6a6.4 6.4 0 0 1-6.4 6.4h-5.4a6.4 6.4 0 0 1-6.4-6.4v-9.6a1.6 1.6 0 0 1 1.6-1.6Z" fill={GOLD} />
      <path d="M19 10.6h8.4a1.6 1.6 0 0 1 1.6 1.6v9.6a6.4 6.4 0 0 1-6.4 6.4H19Z" fill={GOLD_DEEP} />
      <path d="M4.4 17.2c1.5 2 2.2 3.3 2.2 3.9a2.2 2.2 0 1 1-4.4 0c0-.6.7-1.9 2.2-3.9Z" fill={LEAF_LIT} />
      <path d="M8.8 23.4c1 1.4 1.5 2.3 1.5 2.7a1.5 1.5 0 1 1-3 0c0-.4.5-1.3 1.5-2.7Z" fill={LEAF_LIT} />
    </Illustration>
  );
}

/** Trigger mister. Humidity, pest treatment, leaf-shine. */
export function IllustrationSprayer({ className, ...rest }: IllustrationProps) {
  return (
    <Illustration className={className} {...rest}>
      <Ground cx="13.6" rx="8" />
      <path d="M9.4 14.6h8.4a1.6 1.6 0 0 1 1.6 1.6v10.2a2.6 2.6 0 0 1-2.6 2.6h-6.4a2.6 2.6 0 0 1-2.6-2.6V16.2a1.6 1.6 0 0 1 1.6-1.6Z" fill={LEAF_LIT} />
      <path d="M13.6 14.6h4.2a1.6 1.6 0 0 1 1.6 1.6v10.2a2.6 2.6 0 0 1-2.6 2.6h-3.2Z" fill={LEAF_MID} />
      <rect x="11" y="11" width="5.2" height="3.8" fill={CLAY} />
      {/* A trigger head: a barrel reaching right, a cap on top, and a hook
          below it. The first pass drew a cap alone, which is a bottle. */}
      <path d="M10 6.4h6.6a1.4 1.4 0 0 1 1.4 1.4v3.8h-9.4V7.8A1.4 1.4 0 0 1 10 6.4Z" fill={CLAY_DARK} />
      <path d="M18 7.6h5.2a1 1 0 0 1 1 1v1.6a1 1 0 0 1-1 1H18Z" fill={CLAY_DARK} />
      <path d="M11.6 11.6c-.4 2.4-1.9 3.2-4.4 2.4" stroke={CLAY_DARK} strokeWidth="1.9" strokeLinecap="round" />
      {/* The mist, leaving the nozzle rather than floating beside the bottle. */}
      <g fill={GOLD}>
        <circle cx="27" cy="7.4" r="1.5" />
        <circle cx="30" cy="10.6" r="1.1" />
        <circle cx="27.4" cy="13" r="0.9" />
      </g>
    </Illustration>
  );
}

/* -------------------------------------------------------------------------
   MOMENTS
   ------------------------------------------------------------------------- */

/** An empty pot, waiting. The empty cart and the empty wishlist. */
export function IllustrationEmptyPot({ className, ...rest }: IllustrationProps) {
  return (
    <Illustration className={className} {...rest}>
      <Ground />
      <path d="M8.2 13.6h15.6l-1.8 12.4a2.4 2.4 0 0 1-2.4 2h-7.2a2.4 2.4 0 0 1-2.4-2Z" fill={CLAY} />
      <path d="M16 13.6h7.8l-1.8 12.4a2.4 2.4 0 0 1-2.4 2H16Z" fill={CLAY_DARK} />
      <rect x="7.2" y="11.4" width="17.6" height="3.2" rx="1.6" fill={CLAY} />
      <rect x="16" y="11.4" width="8.8" height="3.2" rx="1.6" fill={CLAY_DARK} />
      {/* Soil sits below the rim, so the pot reads as ready rather than used. */}
      <path d="M10 15.4h12l-.4 2.8H10.4Z" fill={SOIL} />
      {/* One hopeful seedling. Any more and it is no longer an empty state. */}
      <path d="M16 15.6V9.4" stroke={LEAF_MID} strokeWidth="1.2" strokeLinecap="round" />
      <path d="M15.6 11.6c-2.4-.2-3.8-1.7-4.1-4.2 2.5.3 3.9 1.7 4.1 4.2Z" fill={LEAF_LIT} />
    </Illustration>
  );
}

/** A parcel with a plant riding out of it. Delivery, tracking, order states. */
export function IllustrationParcel({ className, ...rest }: IllustrationProps) {
  return (
    <Illustration className={className} {...rest}>
      <Ground rx="10.5" />
      {/* An OPEN carton with the plant riding inside it. Closed box + plant
          on the lid + a thick centre band read as a layer cake — the flaps
          are what say "delivery" instead of "dessert". */}
      <path d="M3 13.2 10.8 10l1.8 4.4-7.8 3.2Z" fill={BLUSH} />
      <path d="M29 13.2 21.2 10l-1.8 4.4 7.8 3.2Z" fill={CLAY} />
      <path d="M15.2 13c-3.1-.3-4.9-2.2-5.3-5.6 3.2.4 5 2.3 5.3 5.6Z" fill={LEAF_DARK} />
      <path d="M16.8 11c.3-3.4 2.1-5.3 5.3-5.6-.4 3.4-2.2 5.3-5.3 5.6Z" fill="currentColor" />
      <path d="M16 15V9" stroke={LEAF_MID} strokeWidth="1.3" strokeLinecap="round" />
      <path d="M6.6 14.4h18.8a1.8 1.8 0 0 1 1.8 1.8v9.4a2.8 2.8 0 0 1-2.8 2.8H7.6a2.8 2.8 0 0 1-2.8-2.8v-9.4a1.8 1.8 0 0 1 1.8-1.8Z" fill={BLUSH} />
      <path d="M16 14.4h9.4a1.8 1.8 0 0 1 1.8 1.8v9.4a2.8 2.8 0 0 1-2.8 2.8H16Z" fill={CLAY} />
      {/* A shipping label, not a band across the middle. A full-width stripe
          between two equal tones is what made this read as a layer cake. */}
      <rect x="8.2" y="19.4" width="7.6" height="5.6" rx="1" fill={GOLD} />
      <path d="M9.8 21.4h4.4M9.8 23.2h2.8" stroke={SOIL} strokeWidth="1" strokeLinecap="round" />
    </Illustration>
  );
}

/** Gift box tied in marigold. Gift cards and gifting collections. */
export function IllustrationGift({ className, ...rest }: IllustrationProps) {
  return (
    <Illustration className={className} {...rest}>
      <Ground rx="10" />
      <path d="M12.4 3.6c2.2 0 3.7 2.2 3.6 5.8-3.6.1-5.8-1.4-5.8-3.6a2.2 2.2 0 0 1 2.2-2.2ZM19.6 3.6a2.2 2.2 0 0 1 2.2 2.2c0 2.2-2.2 3.7-5.8 3.6-.1-3.6 1.4-5.8 3.6-5.8Z" fill={GOLD} />
      <path d="M4 10.4h24a1.2 1.2 0 0 1 1.2 1.2v4a1.2 1.2 0 0 1-1.2 1.2H4a1.2 1.2 0 0 1-1.2-1.2v-4A1.2 1.2 0 0 1 4 10.4Z" fill={LEAF_LIT} />
      <path d="M16 10.4h12a1.2 1.2 0 0 1 1.2 1.2v4a1.2 1.2 0 0 1-1.2 1.2H16Z" fill={LEAF_MID} />
      <path d="M5.4 18.4h21.2v7.8a2.6 2.6 0 0 1-2.6 2.6H8a2.6 2.6 0 0 1-2.6-2.6Z" fill={LEAF_MID} />
      <path d="M16 18.4h10.6v7.8a2.6 2.6 0 0 1-2.6 2.6H16Z" fill="currentColor" />
      <path d="M13.4 10.4h5.2v18.4h-5.2Z" fill={GOLD} />
    </Illustration>
  );
}

/**
 * The cream disc a category illustration sits on, from the brand sheet.
 *
 * Painterly marks carry their own colour, so unlike `IconChip` this does not
 * set ink — it only supplies the ground and the size.
 */
export function IllustrationDisc({
  size = "md",
  tone = "ivory",
  className,
  children,
}: {
  size?: "sm" | "md" | "lg";
  tone?: "ivory" | "cream" | "sage" | "gold";
  className?: string;
  children: React.ReactNode;
}) {
  return (
    <span
      className={cn(
        "inline-flex shrink-0 items-center justify-center rounded-full text-pn-green-600",
        {
          ivory: "bg-pn-ivory",
          cream: "bg-pn-cream",
          sage: "bg-pn-sage-100",
          gold: "bg-pn-gold-50",
        }[tone],
        { sm: "size-14", md: "size-20", lg: "size-28" }[size],
        className
      )}
    >
      {children}
    </span>
  );
}
