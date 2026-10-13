import Image from "next/image";
import Link from "next/link";
import { ArrowRight, Droplets } from "lucide-react";
import type { CSSProperties } from "react";
import { Button } from "@/components/ui/button";
import { Magnetic } from "@/components/customer/magnetic";
import { PriceDisplay } from "@/components/customer/price-display";
import { StatusBadges } from "@/components/customer/status-badges";
import {
  IconParcelLeaf,
  IconPlantHouse,
  IconPottedPlant,
  IconQuickBolt,
} from "@/components/shared/icons";
import { ImagePlaceholder } from "@/components/shared/image-placeholder";
import type { HomeContent } from "@/lib/home-content";

type Spotlight = {
  name: string;
  slug: string;
  isFeatured?: boolean;
  difficulty?: string | null;
  petSafe?: boolean | null;
  wateringIntervalDays?: number | null;
  variants: { price: unknown; isActive?: boolean }[];
  media: { url: string; alt?: string | null }[];
};

type CanopyHeroProps = {
  pincode?: string;
  quickEta: string | null;
  standardEta: string | null;
  /** Published products, counted — the one number the hero may state. */
  catalogueCount: number;
  /** A featured product, so the first screen already holds something to buy. */
  spotlight?: Spotlight | null;
  content: HomeContent["hero"];
};

const rise = (ms: number) => ({ "--pn-delay": `${ms}ms` }) as CSSProperties;

/**
 * Wordmark, one calm headline, one support line, the way in — and on the
 * right a real room where a photograph belongs, under living greenery.
 *
 * Every figure in the trust row is something the site can show: the
 * catalogue count is counted, the delivery time comes from the visitor's
 * zone, and the replacement promise is an existing policy.
 */
export function CanopyHero({
  pincode,
  quickEta,
  standardEta,
  catalogueCount,
  spotlight,
  content,
}: CanopyHeroProps) {
  const prices = spotlight?.variants
    .filter((v) => v.isActive !== false)
    .map((v) => Number(v.price));
  const fromPrice = prices && prices.length > 0 ? Math.min(...prices) : null;
  const spotlightImage = spotlight?.media[0];

  const trust = [
    {
      icon: IconPottedPlant,
      value: String(catalogueCount),
      label: "plants, pots and care things, all from one nursery",
    },
    {
      icon: IconQuickBolt,
      value: quickEta ?? standardEta ?? "Pan-India",
      label: quickEta
        ? pincode
          ? `Quick delivery to ${pincode}`
          : "Quick delivery"
        : standardEta
          ? "standard delivery to you"
          : "standard delivery",
    },
    {
      icon: IconParcelLeaf,
      value: content.promiseValue,
      label: content.promiseLabel,
    },
  ];

  return (
    <section className="relative isolate overflow-x-clip bg-pn-ivory">

      <div className="pn-container relative grid items-center gap-10 pt-8 pb-16 md:min-h-[calc(100dvh-6.5rem)] md:grid-cols-[minmax(0,1.08fr)_minmax(0,0.92fr)] md:gap-10 md:py-12 lg:gap-14">
        <div className="relative z-20 flex max-w-2xl flex-col">
          <p
            className="pn-rise inline-flex w-fit items-center gap-2 rounded-full bg-pn-sage-100 py-1.5 pr-3.5 pl-2 text-sm font-medium text-pn-charcoal"
            style={rise(0)}
          >
            <IconPlantHouse className="size-5 text-pn-green-700" />
            {content.badge}
          </p>

          <p
            className="pn-rise mt-6 font-display text-[clamp(2.75rem,5.6vw,5rem)] leading-[0.95] font-semibold tracking-[-0.035em] text-pn-forest-pine md:whitespace-nowrap"
            style={rise(60)}
          >
            {content.brand}
          </p>

          <h1
            className="pn-rise mt-5 max-w-[17ch] text-[clamp(1.55rem,3vw,2.25rem)] leading-[1.12] font-semibold tracking-[-0.025em] text-balance text-pn-charcoal"
            style={rise(120)}
          >
            {content.headline}
          </h1>

          <p
            className="pn-lede pn-rise mt-4 max-w-[38ch] text-base md:text-lg"
            style={rise(180)}
          >
            {content.lede}
          </p>

          <div className="pn-rise mt-8 flex flex-wrap items-center gap-3" style={rise(240)}>
            <Magnetic>
              <Button size="lg" className="group rounded-full px-7 shadow-pn-sm" asChild>
                <Link href={content.primaryHref || "/shop"}>
                  {content.primaryLabel}
                  <ArrowRight
                    data-icon="inline-end"
                    className="transition-transform duration-300 group-hover:translate-x-1"
                  />
                </Link>
              </Button>
            </Magnetic>

            {quickEta ? (
              <Button variant="outline" size="lg" className="rounded-full bg-pn-ivory/80" asChild>
                <Link href="/shop?commerceMode=QUICK">
                  <IconQuickBolt data-icon="inline-start" className="size-5" />
                  Aaj hi chahiye
                </Link>
              </Button>
            ) : content.secondaryLabel ? (
              <Link
                href={content.secondaryHref || "/plant-match"}
                className="inline-flex min-h-11 items-center px-2 text-sm font-semibold text-primary"
              >
                <span className="pn-underline-accent pb-0.5">{content.secondaryLabel}</span>
              </Link>
            ) : null}
          </div>

          <ul
            className="pn-rise mt-8 grid grid-cols-3 gap-3 border-t border-foreground/8 pt-6 sm:mt-10 sm:gap-8"
            style={rise(300)}
          >
            {trust.map(({ icon: Icon, value, label }) => (
              <li key={label} className="min-w-0">
                <Icon className="size-6 text-pn-green-700" />
                <p className="pn-numeric mt-2 truncate text-lg font-semibold tracking-tight text-pn-charcoal sm:text-xl">
                  {value}
                </p>
                <p className="mt-0.5 text-xs leading-snug text-muted-foreground">{label}</p>
              </li>
            ))}
          </ul>
        </div>

        <div className="relative z-10 mx-auto w-full max-w-md md:max-w-none">
          <span
            aria-hidden
            className="pn-sun absolute -top-6 right-2 -z-10 size-32 opacity-90 sm:size-44 md:-right-4"
          />

          <div className="pn-rise relative ml-auto aspect-4/3 w-[min(100%,32rem)] sm:aspect-4/5" style={rise(120)}>
            <div className="pn-arch absolute inset-0 overflow-hidden shadow-pn-lg ring-1 ring-foreground/6">
              {content.image ? (
                // Plain <img>: an admin-entered URL need not be on the
                // next/image allowlist, and must not be able to break the page.
                // eslint-disable-next-line @next/next/no-img-element
                <img
                  src={content.image}
                  alt=""
                  fetchPriority="high"
                  className="size-full object-cover"
                />
              ) : (
                <ImagePlaceholder
                  label="Hero photo"
                  hint="4:5, our plants styled in a sunlit Indian living room"
                />
              )}
            </div>

            {spotlight?.wateringIntervalDays && (
              <p className="pn-rise absolute top-[64%] left-3 z-20 inline-flex max-w-[calc(100%-1.5rem)] items-center gap-2 rounded-full bg-pn-ivory py-2 pr-4 pl-2.5 text-xs font-semibold text-pn-charcoal shadow-pn-md sm:-left-10 sm:max-w-none" style={rise(420)}>
                <span className="flex size-6 items-center justify-center rounded-full bg-pn-sage-100">
                  <Droplets className="size-3.5 text-pn-green-700" aria-hidden />
                </span>
                {spotlight.name}: water about every {spotlight.wateringIntervalDays} days
              </p>
            )}

            {spotlight && (
              <Link
                href={`/shop/${spotlight.slug}`}
                className="pn-rise group absolute -bottom-6 left-3 z-20 flex w-[min(19rem,calc(100%-1.5rem))] items-center gap-3 rounded-card bg-pn-ivory p-2.5 pr-4 shadow-pn-lg ring-1 ring-foreground/6 transition-transform duration-300 hover:-translate-y-1 sm:-left-12"
                style={rise(360)}
              >
                <span className="relative size-18 shrink-0 overflow-hidden rounded-inset">
                  {spotlightImage ? (
                    <Image
                      src={spotlightImage.url}
                      alt=""
                      fill
                      sizes="72px"
                      className="object-cover"
                    />
                  ) : (
                    <ImagePlaceholder label={`${spotlight.name} photo`} compact />
                  )}
                </span>
                <span className="min-w-0 flex-1">
                  <StatusBadges product={spotlight} max={1} size="sm" />
                  <span className="mt-1 block truncate text-sm font-semibold">{spotlight.name}</span>
                  {fromPrice !== null && (
                    <span className="flex items-baseline gap-1.5 text-xs text-muted-foreground">
                      {prices!.length > 1 && "From"}
                      <PriceDisplay price={fromPrice} />
                    </span>
                  )}
                </span>
                <ArrowRight
                  className="size-4 shrink-0 text-primary transition-transform duration-300 group-hover:translate-x-1"
                  aria-hidden
                />
              </Link>
            )}
          </div>
        </div>
      </div>
    </section>
  );
}
