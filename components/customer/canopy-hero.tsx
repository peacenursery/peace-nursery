import Image from "next/image";
import Link from "next/link";
import { ArrowRight, MapPin } from "lucide-react";
import type { CSSProperties } from "react";
import { Button } from "@/components/ui/button";
import { LocationPicker } from "@/components/customer/location-picker";
import { PriceDisplay } from "@/components/customer/price-display";
import { StatusBadges } from "@/components/customer/status-badges";
import { Emphasis, plain } from "@/components/customer/emphasis";
import { IconDeliveryTruck, IconParcelLeaf } from "@/components/shared/icons";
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
  /**
   * The soonest real arrival for this pincode, e.g. "Arrives Thu 22 Oct" —
   * null when no pincode is set or nothing reaches it.
   */
  arrival: string | null;
  /** True when that arrival comes from a nursery near the visitor. */
  local: boolean;
  /** Counted, never typed: published products, live nurseries, cities served. */
  counts: { products: number; nurseries: number; cities: number };
  /** A featured product, so the first screen already holds something to buy. */
  spotlight?: Spotlight | null;
  content: HomeContent["hero"];
};

const rise = (ms: number) => ({ "--pn-delay": `${ms}ms` }) as CSSProperties;

/**
 * next/image may resize a file only from this site or the public R2 bucket
 * (next.config.ts); anything else an admin pastes is shown as it is, so a
 * stray URL can never break the page.
 */
export function optimisable(url: string) {
  const cdn = process.env.R2_PUBLIC_URL?.replace(/\/$/, "");
  return url.startsWith("/") || (!!cdn && url.startsWith(`${cdn}/`));
}

function Plant({ src, sizes, priority }: { src: string; sizes: string; priority?: boolean }) {
  if (!src) return null;
  return optimisable(src) ? (
    <Image src={src} alt="" fill sizes={sizes} priority={priority} className="object-contain object-bottom" />
  ) : (
    // eslint-disable-next-line @next/next/no-img-element
    <img src={src} alt="" className="absolute inset-0 size-full object-contain object-bottom" />
  );
}

/**
 * The nursery bench: a sage panel where real potted plants (CMS cutouts on
 * R2) stand at their own scale beside the facts that matter — what's in
 * stock, how many nurseries grow it, and when it reaches this pincode.
 *
 * Every number here is counted or comes from the outlets that actually reach
 * the visitor; the replacement promise is an existing policy.
 */
export function CanopyHero({ pincode, arrival, local, counts, spotlight, content }: CanopyHeroProps) {
  const prices = spotlight?.variants.filter((v) => v.isActive !== false).map((v) => Number(v.price));
  const fromPrice = prices && prices.length > 0 ? Math.min(...prices) : null;
  const spotlightImage = spotlight?.media[0];

  const promises = [
    {
      icon: IconDeliveryTruck,
      value: arrival ?? content.courierValue,
      label: arrival ? `${local ? "from a nursery near" : "by courier to"} ${pincode}` : content.courierLabel,
    },
    { icon: IconParcelLeaf, value: content.promiseValue, label: content.promiseLabel },
  ].filter((p) => p.value);

  const stats = [
    { value: counts.products, label: content.statProducts },
    // One of them reads as one, as long as the words are still ours.
    { value: counts.nurseries, label: counts.nurseries === 1 ? content.statNurseries.replace(/^nurseries\b/, "nursery") : content.statNurseries },
    { value: counts.cities, label: counts.cities === 1 ? content.statCities.replace(/^cities\b/, "city") : content.statCities },
  ].filter((s) => s.value > 0 && s.label);

  const seal = (content.seal || "Peace Nursery · ").repeat(content.seal && content.seal.length < 30 ? 2 : 1);

  return (
    <section className="pn-container pt-3 pb-10 md:pt-5 md:pb-14">
      <div className="relative isolate grid grid-cols-[minmax(0,1fr)] overflow-hidden rounded-[2rem] bg-pn-sage-100 md:min-h-[min(42rem,calc(100dvh-8.5rem))] md:grid-cols-[minmax(0,1.05fr)_minmax(0,0.95fr)] md:rounded-[2.5rem] lg:grid-cols-[minmax(0,1fr)_minmax(0,1.1fr)]">
        {/* Light falling on the bench from the top left. */}
        <span
          aria-hidden
          className="absolute -top-40 -left-32 -z-10 size-[34rem] rounded-full bg-pn-ivory/55 blur-3xl"
        />

        <div className="relative z-10 order-2 flex flex-col justify-center px-6 pt-3 pb-8 sm:px-10 md:order-none md:py-14 md:pr-4 lg:pl-16">
          <h1
            className="pn-rise max-w-[16ch] font-display text-[clamp(2.4rem,5.4vw,4.6rem)] leading-[1.02] font-semibold tracking-[-0.035em] text-balance text-pn-forest-pine"
            style={rise(0)}
          >
            <Emphasis text={content.headline} className="text-pn-green-600" />
          </h1>

          <p className="pn-rise mt-4 max-w-[42ch] text-base leading-relaxed text-pretty text-pn-neutral-800 sm:mt-5 md:text-lg" style={rise(80)}>
            {content.lede}
          </p>

          <div className="pn-rise mt-6 flex flex-wrap items-center gap-3 sm:mt-8" style={rise(160)}>
            <Button size="lg" className="h-12 rounded-full px-7 text-[0.95rem] shadow-pn-sm" asChild>
              <Link href={content.primaryHref || "/shop"}>
                {content.primaryLabel}
                <ArrowRight data-icon="inline-end" />
              </Link>
            </Button>
            {content.secondaryLabel ? (
              <Button
                size="lg"
                variant="outline"
                className="h-12 rounded-full border-pn-forest-pine/30 bg-transparent px-6 text-[0.95rem] text-pn-forest-pine hover:bg-pn-ivory/70"
                asChild
              >
                <Link href={content.secondaryHref || "/plant-match"}>{content.secondaryLabel}</Link>
              </Button>
            ) : null}
          </div>

          <LocationPicker
            pincode={pincode}
            className="pn-rise mt-6 inline-flex min-h-11 w-fit max-w-full items-center gap-2 rounded-2xl bg-pn-gold-100 py-1.5 pr-4 pl-1.5 text-[0.8125rem] leading-snug text-pn-charcoal transition-colors sm:text-sm hover:bg-pn-gold-200 sm:rounded-full"
          >
            <span className="grid size-7 shrink-0 place-items-center rounded-full bg-pn-marigold text-pn-charcoal">
              <IconDeliveryTruck className="size-4" />
            </span>
            <span className="min-w-0">
              {arrival ? (
                <>
                  <span className="font-semibold">{arrival}</span> to {pincode}
                </>
              ) : (
                content.pincodePrompt || "Set your pincode"
              )}
            </span>
          </LocationPicker>

          <ul className="pn-rise mt-8 grid max-w-lg grid-cols-2 gap-5 border-t border-pn-forest-pine/12 pt-6" style={rise(240)}>
            {promises.map(({ icon: Icon, value, label }) => (
              <li key={label} className="flex min-w-0 gap-3">
                <span className="grid size-10 shrink-0 place-items-center rounded-2xl bg-pn-ivory text-pn-green-700 shadow-pn-xs">
                  <Icon className="size-5" />
                </span>
                <span className="min-w-0">
                  <span className="block truncate text-[0.95rem] font-semibold text-pn-charcoal">{value}</span>
                  <span className="block text-xs leading-snug text-pn-neutral-700">{label}</span>
                </span>
              </li>
            ))}
          </ul>

          {stats.length > 0 && (
            <ul className="mt-6 grid grid-cols-3 gap-3 sm:hidden">
              {stats.map((s) => (
                <li key={s.label} className="min-w-0">
                  <span className="block font-display text-2xl leading-none font-semibold text-pn-forest-pine tabular-nums">
                    {s.value.toLocaleString("en-IN")}
                  </span>
                  <span className="mt-1 block text-xs leading-snug text-pn-neutral-700">{s.label}</span>
                </li>
              ))}
            </ul>
          )}
        </div>

        {/* The bench: plants on the right (first on phones), the counts beside them. */}
        <div className="relative order-1 grid md:order-none lg:grid-cols-[minmax(0,1fr)_9.5rem]">
          {/* Its own height on phones and tablets: shared with the counts row,
              the pots were squeezed up into the copy above. */}
          <div className="relative min-h-[14rem] sm:min-h-[24rem] md:min-h-[30rem] lg:min-h-0">
            <span
              aria-hidden
              className="absolute top-[52%] left-1/2 aspect-square w-[min(25rem,86%)] max-sm:w-[13rem] -translate-x-1/2 -translate-y-1/2 rounded-full bg-pn-sage-200/80"
            />
            {content.badge && (
              <p className="pn-rise absolute top-4 right-4 z-20 inline-flex max-w-[min(17rem,calc(100%-2rem))] items-center gap-1.5 rounded-full bg-pn-ivory/90 py-1.5 pr-3.5 pl-2.5 text-xs font-semibold text-pn-charcoal shadow-pn-xs backdrop-blur-sm md:top-7 md:right-7" style={rise(120)}>
                <MapPin className="size-3.5 text-pn-green-700" aria-hidden />
                <span className="truncate">{content.badge}</span>
              </p>
            )}

            {/* Hanging from the top edge, swaying a little. */}
            <div className="pn-leaf-sway absolute top-0 left-[4%] aspect-[286/473] w-[5.25rem] sm:w-[9rem] lg:w-[10.5rem]">
              <Plant src={content.plants.hanging} sizes="170px" priority />
            </div>

            {/* A soft shadow so the pots stand on the bench, not float. */}
            <span aria-hidden className="absolute right-[12%] bottom-[7%] left-[30%] h-5 rounded-[50%] bg-pn-green-900/15 blur-md sm:bottom-[20%]" />
            <div className="absolute bottom-[7%] left-[50%] aspect-[250/339] w-[7.25rem] -translate-x-1/2 sm:bottom-[21%] sm:w-[13rem] lg:w-[15.5rem]">
              <Plant src={content.plants.main} sizes="250px" priority />
            </div>
            <div className="absolute right-[8%] bottom-[7%] aspect-[169/317] w-[4.25rem] sm:bottom-[21%] sm:w-[7rem] lg:w-[8rem]">
              <Plant src={content.plants.side} sizes="130px" />
            </div>

            {/* The seal: brand words on a slow turn around the logo. */}
            <div aria-hidden className="absolute bottom-[34%] left-[3%] hidden size-28 sm:block lg:size-32">
              <svg viewBox="0 0 120 120" className="pn-seal-turn size-full">
                <defs>
                  <path id="pn-seal-ring" d="M60,60 m-46,0 a46,46 0 1,1 92,0 a46,46 0 1,1 -92,0" />
                </defs>
                <circle cx="60" cy="60" r="58" fill="var(--pn-ivory)" />
                <text className="fill-pn-forest-pine text-[0.66rem] font-semibold tracking-[0.18em] uppercase">
                  <textPath href="#pn-seal-ring" textLength="289" lengthAdjust="spacing">
                    {plain(seal)}
                  </textPath>
                </text>
              </svg>
              <span className="absolute inset-0 m-auto grid size-[3.75rem] place-items-center rounded-full bg-pn-sage-100 lg:size-[4.5rem]">
                <Image src="/assets/logo.png" alt="" width={2400} height={1266} sizes="64px" className="w-[3.1rem] lg:w-[3.75rem]" />
              </span>
            </div>

            {spotlight && (
              <Link
                href={`/shop/${spotlight.slug}`}
                className="pn-rise group absolute bottom-4 left-4 z-20 hidden w-[min(18rem,calc(100%-2rem))] items-center gap-3 rounded-[1.25rem] bg-pn-ivory p-2.5 pr-4 shadow-pn-lg ring-1 ring-foreground/6 transition-transform duration-300 hover:-translate-y-0.5 sm:flex md:bottom-6 md:left-6"
                style={rise(320)}
              >
                <span className="relative size-16 shrink-0 overflow-hidden rounded-2xl bg-pn-sage-50">
                  {spotlightImage ? (
                    <Image src={spotlightImage.url} alt="" fill sizes="64px" className="object-cover" />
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
                <span className="grid size-9 shrink-0 place-items-center rounded-full bg-primary text-primary-foreground transition-transform duration-300 group-hover:translate-x-0.5">
                  <ArrowRight className="size-4" aria-hidden />
                </span>
              </Link>
            )}
          </div>

          {stats.length > 0 && (
            <ul className="relative z-10 hidden grid-cols-3 gap-3 border-t sm:grid border-pn-forest-pine/10 bg-pn-sage-100/80 px-6 py-5 sm:px-10 lg:flex lg:flex-col lg:justify-center lg:gap-9 lg:border-t-0 lg:border-l lg:bg-transparent lg:px-0 lg:py-0 lg:pr-6 lg:pl-7">
              {stats.map((s) => (
                <li key={s.label} className="min-w-0">
                  <span className="block font-display text-[1.75rem] leading-none font-semibold tracking-tight text-pn-forest-pine tabular-nums lg:text-[2.25rem]">
                    {s.value.toLocaleString("en-IN")}
                  </span>
                  <span className="mt-1.5 block text-xs leading-snug text-pn-neutral-700">{s.label}</span>
                </li>
              ))}
            </ul>
          )}
        </div>
      </div>
    </section>
  );
}
