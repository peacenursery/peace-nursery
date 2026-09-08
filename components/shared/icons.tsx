import { cn } from "@/lib/utils";

/**
 * PEACE NURSERY ICON SET
 *
 * The brand's icon language is fixed by `public/assets/07_icon_set.png`:
 * a solid botanical-green silhouette carrying exactly one marigold element,
 * drawn chunky enough to survive at 20px. Lucide is a generic 1.5px outline
 * set and cannot express that, so every icon that is a *brand moment* — a
 * care pillar, a delivery promise, a trust claim, an empty state — is drawn
 * here instead.
 *
 * Lucide keeps the affordances: arrows, chevrons, close, search, check,
 * cart, heart. Those are interface furniture and should look like everyone
 * else's, because that is how people recognise them.
 *
 * Colour contract
 * ---------------
 * The green mass is `currentColor`, so an icon inverts correctly inside
 * `.pn-band-pine` by inheriting the band's ink. The accent is
 * `var(--pn-icon-accent)`, defaulting to Marigold; a caller on a ground where
 * Marigold fails can override it on any ancestor. Marigold is never used for
 * a shape that carries meaning on its own — it is always a highlight on top
 * of a form that already reads (Guide §27).
 */

type IconProps = React.SVGProps<SVGSVGElement> & {
  className?: string;
  /** Overrides the marigold highlight for grounds where it does not read. */
  accent?: string;
};

function Svg({
  className,
  accent,
  style,
  children,
  ...rest
}: IconProps & { children: React.ReactNode }) {
  return (
    <svg
      viewBox="0 0 32 32"
      fill="none"
      aria-hidden
      focusable="false"
      {...rest}
      className={cn("size-6", className)}
      style={
        accent
          ? ({ ...style, "--pn-icon-accent": accent } as React.CSSProperties)
          : style
      }
    >
      {children}
    </svg>
  );
}

/** The marigold highlight. Kept in one place so no icon hard-codes the hex. */
const ACCENT = "var(--pn-icon-accent, var(--pn-marigold))";

/* -------------------------------------------------------------------------
   PLANTS
   ------------------------------------------------------------------------- */

/** A potted plant. The catalogue's default mark and the empty-image well. */
export function IconPottedPlant({ className, accent, ...rest }: IconProps) {
  return (
    <Svg className={className} accent={accent} {...rest}>
      <path
        d="M15.4 14.9c0-4.4-3-7.6-7.6-8-.5 4.5 2.7 8 7.6 8Z"
        fill="currentColor"
      />
      <path
        d="M16.6 12.6c0-4.4 3-7.6 7.6-8 .5 4.5-2.7 8-7.6 8Z"
        fill="currentColor"
      />
      <path
        d="M16 20.5v-8"
        stroke="currentColor"
        strokeWidth="1.9"
        strokeLinecap="round"
      />
      <rect x="7" y="18.6" width="18" height="3.8" rx="1.9" fill={ACCENT} />
      <path
        d="M8.9 23.4h14.2l-1.3 5.3a1.9 1.9 0 0 1-1.9 1.5h-7.8a1.9 1.9 0 0 1-1.9-1.5Z"
        fill={ACCENT}
      />
    </Svg>
  );
}

/** Watering can. The "water" care pillar and every watering reminder. */
export function IconWateringCan({ className, accent, ...rest }: IconProps) {
  return (
    <Svg className={className} accent={accent} {...rest}>
      {/* Spout first, so the body's fill covers where the two meet. */}
      <path
        d="M14 19 6 12.4"
        stroke="currentColor"
        strokeWidth="3.2"
        strokeLinecap="round"
      />
      <path
        d="M3.2 8.6 8.6 13a1.4 1.4 0 0 1-1.8 2.1L2.5 11.4a1.4 1.4 0 0 1 .7-2.8Z"
        fill="currentColor"
      />
      <path
        d="M15.4 11.6c0-2.4 1.6-3.8 3.9-3.8s3.9 1.4 3.9 3.8"
        stroke="currentColor"
        strokeWidth="2.2"
        strokeLinecap="round"
      />
      <path
        d="M13.4 11.6h11.4a1.6 1.6 0 0 1 1.6 1.6v9.6a4.2 4.2 0 0 1-4.2 4.2h-6.2a4.2 4.2 0 0 1-4.2-4.2v-9.6a1.6 1.6 0 0 1 1.6-1.6Z"
        fill="currentColor"
      />
      {/* Two drops leaving the rose, the only marigold in the mark. */}
      <path
        d="M5.4 17.4c1.4 1.9 2.1 3.1 2.1 3.6a2.1 2.1 0 1 1-4.2 0c0-.5.7-1.7 2.1-3.6Z"
        fill={ACCENT}
      />
      <path
        d="M9.6 23.4c1 1.4 1.5 2.2 1.5 2.6a1.5 1.5 0 1 1-3 0c0-.4.5-1.2 1.5-2.6Z"
        fill={ACCENT}
      />
    </Svg>
  );
}

/** Sun over a leaf. The "light" care pillar. */
export function IconSunLeaf({ className, accent, ...rest }: IconProps) {
  return (
    <Svg className={className} accent={accent} {...rest}>
      <circle cx="20.5" cy="10.5" r="5.4" fill={ACCENT} />
      <g stroke={ACCENT} strokeWidth="2" strokeLinecap="round">
        <path d="M20.5 2.2v1.8M20.5 17v1.8M28.8 10.5H27M14 10.5h-1.8M26.4 4.6l-1.3 1.3M15.9 15.1l-1.3 1.3M26.4 16.4l-1.3-1.3M15.9 5.9 14.6 4.6" />
      </g>
      <path
        d="M13.4 28.4c-5.6 0-9.3-4.2-8.6-10 5.3.7 9 4.5 8.6 10Z"
        fill="currentColor"
      />
      <path
        d="M13.4 29.8V21"
        stroke="currentColor"
        strokeWidth="1.9"
        strokeLinecap="round"
      />
    </Svg>
  );
}

/** Leaf in moving air. The "air" care pillar. */
export function IconBreeze({ className, accent, ...rest }: IconProps) {
  return (
    <Svg className={className} accent={accent} {...rest}>
      <path
        d="M17.6 22.2c0-6.8 4.7-11.6 11.7-12.3.8 7-4.2 12.3-11.7 12.3Z"
        fill="currentColor"
      />
      <path
        d="M17.6 27.6V19"
        stroke="currentColor"
        strokeWidth="1.9"
        strokeLinecap="round"
      />
      <g stroke={ACCENT} strokeWidth="2.4" strokeLinecap="round">
        <path d="M3.4 9.4h8.4M3.4 15.2h11.8M3.4 21h6" />
      </g>
    </Svg>
  );
}

/* -------------------------------------------------------------------------
   DELIVERY & FULFILMENT
   ------------------------------------------------------------------------- */

/** Delivery van. Standard delivery, zones, and the coverage map. */
export function IconDeliveryTruck({ className, accent, ...rest }: IconProps) {
  return (
    <Svg className={className} accent={accent} {...rest}>
      <rect x="1.4" y="8.4" width="15.4" height="14.4" rx="1.8" fill="currentColor" />
      <path
        d="M16.8 12.8h4.6a2 2 0 0 1 1.6.8l3.9 5.2a2 2 0 0 1 .4 1.2v2.8H16.8Z"
        fill="currentColor"
      />
      {/* The windscreen is a cut-out rather than a second colour, so the cab
          reads as a cab at 20px instead of a wedge. */}
      <path d="M18.6 14.8h2.7l2.5 3.3h-5.2Z" fill={ACCENT} />
      <circle cx="8.4" cy="25.2" r="2.9" fill={ACCENT} />
      <circle cx="22" cy="25.2" r="2.9" fill={ACCENT} />
    </Svg>
  );
}

/** A parcel with the nursery's leaf on the tape. "Potted and packed here." */
export function IconParcelLeaf({ className, accent, ...rest }: IconProps) {
  return (
    <Svg className={className} accent={accent} {...rest}>
      {/* A sprig growing out of the carton — the tape runs across, not down,
          so this cannot be confused with the gift box. */}
      <path
        d="M15.2 9.2c0-3.5-2.4-6-6.1-6.4-.4 3.6 2.2 6.4 6.1 6.4Z"
        fill="currentColor"
      />
      <path
        d="M16.8 7.6c0-3.5 2.4-6 6.1-6.4.4 3.6-2.2 6.4-6.1 6.4Z"
        fill="currentColor"
      />
      <path
        d="M16 11.4V5.6"
        stroke="currentColor"
        strokeWidth="1.8"
        strokeLinecap="round"
      />
      <rect x="2.8" y="11.4" width="26.4" height="17.6" rx="2.4" fill="currentColor" />
      <rect x="2.8" y="16.6" width="26.4" height="4.4" fill={ACCENT} />
    </Svg>
  );
}

/** Leaf struck through by a bolt. Quick delivery, everywhere it is offered. */
export function IconQuickBolt({ className, accent, ...rest }: IconProps) {
  return (
    <Svg className={className} accent={accent} {...rest}>
      <path
        d="M16 28.6C7.9 28.6 2.6 22.5 3.6 14.1c8.4 1 14.4 6.4 12.4 14.5Z"
        fill="currentColor"
      />
      <path
        d="M16 30V16.6"
        stroke="currentColor"
        strokeWidth="2"
        strokeLinecap="round"
      />
      <path
        d="M21.8 2.4 14.4 12.7a.7.7 0 0 0 .6 1.1h4.3l-2.5 8.9a.7.7 0 0 0 1.2.7l8.1-10.6a.7.7 0 0 0-.6-1.1h-4.5l2.2-8.2a.7.7 0 0 0-1.2-.7Z"
        fill={ACCENT}
      />
    </Svg>
  );
}

/* -------------------------------------------------------------------------
   PLACE & PEOPLE
   ------------------------------------------------------------------------- */

/** A house with something growing in it. "For your home", indoor plants. */
export function IconPlantHouse({ className, accent, ...rest }: IconProps) {
  return (
    <Svg className={className} accent={accent} {...rest}>
      {/* Roof overhangs the walls. Without the overhang the silhouette is an
          envelope, which is what the first pass drew. */}
      <path
        d="M15.1 3.2a1.5 1.5 0 0 1 1.8 0l14 10.5a1.1 1.1 0 0 1-.7 2H1.8a1.1 1.1 0 0 1-.7-2Z"
        fill="currentColor"
      />
      <rect x="4.6" y="15.7" width="22.8" height="13.6" rx="1.8" fill="currentColor" />
      <path
        d="M15.3 26.4c0-3.4-2.3-5.9-5.9-6.2-.4 3.5 2.1 6.2 5.9 6.2Z"
        fill={ACCENT}
      />
      <path
        d="M16.7 24.6c0-3.4 2.3-5.9 5.9-6.2.4 3.5-2.1 6.2-5.9 6.2Z"
        fill={ACCENT}
      />
      <path
        d="M16 28.2v-6.4"
        stroke={ACCENT}
        strokeWidth="1.8"
        strokeLinecap="round"
      />
    </Svg>
  );
}

/** A sprout held in a cupped hand, with the logo's sun behind it. */
export function IconHandSprout({ className, accent, ...rest }: IconProps) {
  return (
    <Svg className={className} accent={accent} {...rest}>
      <circle cx="23.4" cy="7.4" r="4.6" fill={ACCENT} />
      <path
        d="M15.2 17.4c0-3.9-2.6-6.7-6.7-7.1-.4 4 2.4 7.1 6.7 7.1Z"
        fill="currentColor"
      />
      <path
        d="M16.8 15.4c0-3.9 2.6-6.7 6.7-7.1.4 4-2.4 7.1-6.7 7.1Z"
        fill="currentColor"
      />
      <path
        d="M16 20.6v-7"
        stroke="currentColor"
        strokeWidth="1.9"
        strokeLinecap="round"
      />
      {/* The thumb is what separates a cupped hand from a bowl. */}
      <path
        d="M5 21.4c-1.8-.5-2.9-1.7-2.6-3s1.9-2 3.9-1.6"
        stroke="currentColor"
        strokeWidth="2.2"
        strokeLinecap="round"
      />
      <path
        d="M4.4 21.2a1.7 1.7 0 0 1 1.7-1.7h19.8a1.7 1.7 0 0 1 1.7 1.7c0 4.9-5.2 8.6-11.6 8.6S4.4 26.1 4.4 21.2Z"
        fill="currentColor"
      />
    </Svg>
  );
}

/** A gift box tied with marigold ribbon. Gift cards and gifting collections. */
export function IconGiftLeaf({ className, accent, ...rest }: IconProps) {
  return (
    <Svg className={className} accent={accent} {...rest}>
      <path
        d="M12.7 3.4c2 0 3.4 2 3.3 5.2-3.2.1-5.2-1.2-5.2-3.2a2 2 0 0 1 1.9-2ZM19.3 3.4a2 2 0 0 1 1.9 2c0 2-2 3.3-5.2 3.2-.1-3.2 1.3-5.2 3.3-5.2Z"
        fill="currentColor"
      />
      <path d="M4.2 10.4h23.6a1 1 0 0 1 1 1v4.4a1 1 0 0 1-1 1H4.2a1 1 0 0 1-1-1v-4.4a1 1 0 0 1 1-1Z" fill="currentColor" />
      <path d="M5.6 18.4h20.8v8.4a2 2 0 0 1-2 2H7.6a2 2 0 0 1-2-2Z" fill="currentColor" />
      <path d="M13.4 10.4h5.2v18.4h-5.2Z" fill={ACCENT} />
    </Svg>
  );
}

/* -------------------------------------------------------------------------
   CHIP
   ------------------------------------------------------------------------- */

/**
 * The circular well the icon set is drawn inside on the brand sheet.
 *
 * `tone` is the ground, not the icon: the icon itself always inherits ink
 * from the chip so a single icon component works on Cream, Sage and Pine
 * without a second set of colour props.
 */
export function IconChip({
  tone = "sage",
  size = "md",
  className,
  children,
}: {
  tone?: "sage" | "cream" | "green" | "gold" | "pine";
  size?: "sm" | "md" | "lg";
  className?: string;
  children: React.ReactNode;
}) {
  return (
    <span
      className={cn(
        "inline-flex shrink-0 items-center justify-center rounded-full",
        {
          sage: "bg-pn-sage-100 text-pn-green-700",
          cream: "bg-pn-cream text-pn-green-700",
          green: "bg-pn-green-600 text-pn-neutral-0",
          gold: "bg-pn-gold-100 text-pn-green-800",
          // On Pine the marigold accent is the only thing with contrast, so
          // the green mass borrows the band's cream ink instead.
          pine: "bg-pn-forest-pine text-pn-sage-300",
        }[tone],
        { sm: "size-9", md: "size-12", lg: "size-16" }[size],
        className
      )}
    >
      {children}
    </span>
  );
}

/* -------------------------------------------------------------------------
   POTS — the outline register (Guide §23)

   These exist for exactly one job: a picker where the customer is comparing
   silhouettes. Fills would make eight planters read as eight colours rather
   than eight shapes, which is the only thing that actually differs between
   them. Single 1.5px stroke, no fill, no accent — the marigold would become
   the loudest thing in a grid of eight and defeat the comparison.
   ------------------------------------------------------------------------- */

function PotOutline({
  className,
  paths,
  ...rest
}: Omit<IconProps, "d"> & { paths: React.ReactNode }) {
  return (
    <svg
      viewBox="0 0 32 32"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.5"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden
      focusable="false"
      {...rest}
      className={cn("size-10", className)}
    >
      {paths}
    </svg>
  );
}

/** Straight-tapered nursery pot. The default. */
export function PotTapered(props: IconProps) {
  return (
    <PotOutline
      {...props}
      paths={
        <>
          <path d="M7 10h18l-2 15.5a2 2 0 0 1-2 1.8H11a2 2 0 0 1-2-1.8Z" />
          <path d="M6 10h20" />
        </>
      }
    />
  );
}

/** Rounded cylinder with a soft foot. */
export function PotRounded(props: IconProps) {
  return (
    <PotOutline
      {...props}
      paths={
        <>
          <path d="M7.5 10h17v11.5a5.8 5.8 0 0 1-5.8 5.8h-5.4a5.8 5.8 0 0 1-5.8-5.8Z" />
          <path d="M6.5 10h19" />
        </>
      }
    />
  );
}

/** Short bowl with a flared lip. */
export function PotBowl(props: IconProps) {
  return (
    <PotOutline
      {...props}
      paths={
        <>
          <path d="M5.5 13h21l-1.4 3.6a9 9 0 0 1-8.4 5.8h-1.4a9 9 0 0 1-8.4-5.8Z" />
          <path d="M4.5 13h23" />
        </>
      }
    />
  );
}

/** Footed goblet planter. */
export function PotFooted(props: IconProps) {
  return (
    <PotOutline
      {...props}
      paths={
        <>
          <path d="M8 8h16l-1.6 10.5a4 4 0 0 1-4 3.4h-4.8a4 4 0 0 1-4-3.4Z" />
          <path d="M7 8h18" />
          <path d="M16 21.9v3.2" />
          <path d="M11.5 27h9" />
        </>
      }
    />
  );
}

/** Barrel, widest at the belly. */
export function PotBarrel(props: IconProps) {
  return (
    <PotOutline
      {...props}
      paths={
        <>
          <path d="M9 10c-1.6 4-1.6 8.4 0 13a2 2 0 0 0 1.8 1.2h10.4a2 2 0 0 0 1.8-1.2c1.6-4.6 1.6-9 0-13Z" />
          <path d="M7.5 10h17" />
        </>
      }
    />
  );
}

/** Faceted, cut like a gemstone. */
export function PotFaceted(props: IconProps) {
  return (
    <PotOutline
      {...props}
      paths={
        <>
          <path d="M7.5 11h17l-3.4 14.6a2 2 0 0 1-2 1.6h-6.2a2 2 0 0 1-2-1.6Z" />
          <path d="M6.5 11h19" />
          <path d="M12 11.5 16 27.2 20 11.5" />
          <path d="M9.4 18.6h13.2" />
        </>
      }
    />
  );
}

/** Drum with a ribbed waist. */
export function PotDrum(props: IconProps) {
  return (
    <PotOutline
      {...props}
      paths={
        <>
          <path d="M8.5 10.5h15v14a2.8 2.8 0 0 1-2.8 2.8H11.3a2.8 2.8 0 0 1-2.8-2.8Z" />
          <path d="M7.5 10.5h17" />
          <path d="M8.5 15.5h15M8.5 22h15" />
        </>
      }
    />
  );
}

/** Tall, fluted top to bottom. */
export function PotFluted(props: IconProps) {
  return (
    <PotOutline
      {...props}
      paths={
        <>
          <path d="M8.5 9.5h15l-1.4 16.2a2 2 0 0 1-2 1.8h-8.2a2 2 0 0 1-2-1.8Z" />
          <path d="M7.5 9.5h17" />
          <path d="M12 10v17M16 10v17.4M20 10v17" />
        </>
      }
    />
  );
}
