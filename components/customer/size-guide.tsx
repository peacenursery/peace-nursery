"use client";

import { useState } from "react";
import { Check, ChevronRight } from "lucide-react";
import { IconPottedPlant } from "@/components/shared/icons";

/**
 * Pot sizing, explained rather than filtered.
 *
 * It would be easy to make each row a /shop link, but nothing in the data
 * model records a pot's diameter — sizes live in free-text variant names, and
 * matching on those would send customers to a grid that quietly omits half
 * the stock. So this reads as what it is: guidance, on the page where someone
 * is deciding, with the shop one honest click away.
 */
const SIZES = [
  {
    id: "small",
    name: "Small",
    range: '4"–6"',
    summary: "Succulents, trailing vines and young plants.",
    detail:
      "Holds roughly half a litre of mix. Dries out fast, which suits anything that hates wet feet — and makes it the wrong home for a thirsty fern.",
  },
  {
    id: "medium",
    name: "Medium",
    range: '6"–10"',
    summary: "Monstera, calathea, ferns and most shelf plants.",
    detail:
      "The size most indoor plants ship in and stay in for a year or two. Repot one step up, never three: a plant swimming in soil sits in water it cannot drink.",
  },
  {
    id: "large",
    name: "Large",
    range: '10" and up',
    summary: "Floor plants, statement palms and mature specimens.",
    detail:
      "Heavy once wet — put it where it will live before you fill it. Needs drainage and a saucer, and appreciates a stand so the floor stays dry.",
  },
] as const;

export function SizeGuide() {
  const [selected, setSelected] = useState<string>("medium");
  const active = SIZES.find((s) => s.id === selected) ?? SIZES[1];

  return (
    <section className="pn-band-pine pn-section">
      <div className="pn-container grid items-center gap-10 md:grid-cols-2 md:gap-14">
        <div>
          {/* The rule, like every other section on the page. This band was
              the one place a title started flush with no mark above it. */}
          <span className="pn-accent-rule" aria-hidden />
          <h2 className="mt-5">Size matters (for pots)</h2>
          <p className="pn-lede pn-title-gap">
            The right pot is the cheapest thing you can do for a plant&rsquo;s
            health. Pick a size to see what it suits.
          </p>

          <ul className="mt-8 space-y-3">
            {SIZES.map((size) => {
              const isActive = size.id === selected;
              return (
                <li key={size.id}>
                  <button
                    type="button"
                    onClick={() => setSelected(size.id)}
                    aria-pressed={isActive}
                    className={`flex w-full items-center gap-4 rounded-card px-5 py-4 text-left transition-colors ${
                      isActive
                        ? "bg-pn-neutral-0/15 ring-1 ring-pn-neutral-0/40"
                        : "bg-pn-neutral-0/5 hover:bg-pn-neutral-0/10"
                    }`}
                  >
                    <span className="min-w-0 flex-1">
                      <span className="block text-sm font-semibold">
                        {size.name} ({size.range})
                      </span>
                      <span className="mt-0.5 block text-xs opacity-75">
                        {size.summary}
                      </span>
                    </span>

                    {isActive ? (
                      <Check className="size-5 shrink-0" aria-hidden />
                    ) : (
                      <ChevronRight
                        className="size-5 shrink-0 opacity-50"
                        aria-hidden
                      />
                    )}
                  </button>
                </li>
              );
            })}
          </ul>
        </div>

        {/* The detail panel is the selector's output, so it announces itself
            to a screen reader when the selection changes rather than leaving
            a sighted-only update. */}
        {/* Left-aligned, not centred. Four lines of centred ragged text was
            the hardest thing on the band to read, and the panel sat
            top-heavy with the copy floating in the middle of it. */}
        <div
          aria-live="polite"
          className="pn-panel flex h-full flex-col justify-center bg-pn-neutral-0/10 p-8 md:p-10"
        >
          <span className="flex size-20 items-center justify-center rounded-full bg-pn-neutral-0/10 text-pn-sage-300">
            <IconPottedPlant className="size-11" />
          </span>
          <p className="pn-editorial mt-6 text-[length:var(--pn-text-h3)] leading-tight">
            {active.name} · {active.range}
          </p>
          <p className="pn-prose mt-3 text-sm leading-relaxed text-muted-foreground">
            {active.detail}
          </p>
        </div>
      </div>
    </section>
  );
}
