"use client";

import Link from "next/link";
import { ArrowRight, MapPin, Package, Sprout } from "lucide-react";
import type { CSSProperties } from "react";
import { Button } from "@/components/ui/button";
import { Magnetic } from "@/components/customer/magnetic";
import { IconQuickBolt } from "@/components/shared/icons";

type CanopyHeroProps = {
  pincode?: string;
  quickEta: string | null;
  standardEta: string | null;
};

/**
 * Split canopy hero — brand + copy left, soft sage field right.
 * Decorative plant cutouts live only on the final homepage bands.
 */
export function CanopyHero({
  pincode,
  quickEta,
  standardEta,
}: CanopyHeroProps) {
  const trust = [
    {
      icon: MapPin,
      value: "Hazaribagh",
      label: "Grown here",
    },
    {
      icon: Package,
      value: quickEta
        ? quickEta
        : standardEta
          ? standardEta
          : "Pan-India",
      label: quickEta
        ? pincode
          ? `Quick to ${pincode}`
          : "Quick delivery"
        : "Standard delivery",
    },
    {
      icon: Sprout,
      value: "By hand",
      label: "Packed at the nursery",
    },
  ] as const;

  return (
    <section className="relative isolate overflow-x-clip bg-pn-ivory">
      <div className="pn-container relative z-10 grid items-center gap-10 py-10 md:min-h-[calc(100dvh-6.5rem)] md:grid-cols-[minmax(0,0.92fr)_minmax(0,1.08fr)] md:gap-6 md:py-14 lg:gap-8 lg:py-16">
        <div className="relative z-20 flex max-w-xl flex-col md:py-4">
          <p
            className="pn-rise font-display text-[clamp(2.6rem,6vw,4.75rem)] leading-[0.98] font-semibold tracking-[-0.035em] text-pn-forest-pine"
            style={{ "--pn-delay": "0ms" } as CSSProperties}
          >
            Peace Nursery
          </p>

          <h1
            className="pn-rise mt-5 max-w-[16ch] text-[clamp(1.55rem,3.2vw,2.35rem)] leading-[1.12] font-semibold tracking-[-0.025em] text-balance text-pn-charcoal"
            style={{ "--pn-delay": "60ms" } as CSSProperties}
          >
            Your corner, but quieter and{" "}
            <span className="text-pn-botanical-green">greener</span>.
          </h1>

          <p
            className="pn-lede pn-rise mt-5 max-w-[36ch] text-base md:text-lg"
            style={{ "--pn-delay": "120ms" } as CSSProperties}
          >
            Plants, pots, and the small things that make a room feel alive —
            grown in Hazaribagh, Jharkhand.
          </p>

          <div
            className="pn-rise mt-8 flex flex-wrap items-center gap-3"
            style={{ "--pn-delay": "180ms" } as CSSProperties}
          >
            <Magnetic>
              <Button
                size="lg"
                className="group rounded-full px-7 shadow-pn-sm"
                asChild
              >
                <Link href="/shop">
                  Browse the shop
                  <ArrowRight
                    data-icon="inline-end"
                    className="transition-transform duration-300 group-hover:translate-x-1"
                  />
                </Link>
              </Button>
            </Magnetic>

            {quickEta && (
              <Magnetic strength={0.2}>
                <Button
                  variant="outline"
                  size="lg"
                  className="group rounded-full bg-pn-ivory/80"
                  asChild
                >
                  <Link href="/shop?commerceMode=QUICK">
                    <IconQuickBolt
                      data-icon="inline-start"
                      className="size-5 transition-transform duration-300 group-hover:scale-110"
                    />
                    Aaj hi chahiye
                  </Link>
                </Button>
              </Magnetic>
            )}
          </div>

          <ul
            className="pn-rise mt-8 grid grid-cols-3 gap-3 border-t border-foreground/8 pt-6 sm:mt-12 sm:gap-6 sm:pt-8"
            style={{ "--pn-delay": "240ms" } as CSSProperties}
          >
            {trust.map(({ icon: Icon, value, label }) => (
              <li key={label} className="group min-w-0">
                <Icon
                  className="size-5 text-pn-botanical-green transition-transform duration-300 group-hover:-translate-y-0.5 group-hover:rotate-6"
                  strokeWidth={1.6}
                  aria-hidden
                />
                <p className="pn-numeric mt-2 truncate text-base font-semibold tracking-tight text-pn-charcoal sm:text-lg">
                  {value}
                </p>
                <p className="mt-0.5 text-[0.7rem] leading-snug text-muted-foreground sm:text-xs">
                  {label}
                </p>
              </li>
            ))}
          </ul>
        </div>

        {/* Soft sage field — shape only, no plant cutouts */}
        <div className="relative z-10 mx-auto w-full max-w-lg pt-4 md:max-w-none md:justify-self-end md:pt-10">
          <div className="relative ml-auto aspect-[4/5] w-[min(100%,34rem)] overflow-hidden rounded-[2rem] rounded-tl-[3.25rem] bg-pn-sage-100 sm:rounded-[2.75rem] sm:rounded-tl-[4.25rem]">
            <span
              aria-hidden
              className="pn-sun absolute -top-8 -right-6 size-36 opacity-90 sm:size-44"
            />
            <span
              aria-hidden
              className="pointer-events-none absolute inset-x-10 bottom-10 h-24 rounded-full bg-pn-forest-pine/10 blur-2xl"
            />
            <div className="absolute inset-0 bg-[radial-gradient(70%_55%_at_50%_70%,color-mix(in_oklch,var(--pn-green-200)_55%,transparent),transparent_70%)]" />
          </div>

          <div className="absolute bottom-[8%] left-2 z-20 w-[38%] max-w-[10.5rem] sm:left-0 sm:max-w-[12rem] md:-translate-x-[14%] lg:-translate-x-[22%]">
            <div className="pn-lift aspect-[3/4] overflow-hidden rounded-[1.25rem] bg-gradient-to-b from-pn-sage-50 to-pn-ivory shadow-pn-md ring-1 ring-foreground/6 sm:rounded-[1.6rem]" />
          </div>
        </div>
      </div>
    </section>
  );
}
