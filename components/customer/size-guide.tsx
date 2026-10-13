"use client";

import { useState } from "react";
import { Check, ChevronRight } from "lucide-react";
import { IconPottedPlant } from "@/components/shared/icons";
import { NatureAccent } from "@/components/shared/nature-accent";
import type { HomeContent } from "@/lib/home-content";

/** Pot sizing, explained rather than filtered. Copy comes from home content. */
export function SizeGuide({ content }: { content: HomeContent["sizes"] }) {
  const sizes = content.items
    .filter((s) => s.name)
    .map((s, i) => ({ ...s, id: String(i) }));
  const [selected, setSelected] = useState<string>(String(Math.min(1, sizes.length - 1)));
  const active = sizes.find((s) => s.id === selected) ?? sizes[0];
  if (!active) return null;

  return (
    <section className="pn-band-pine pn-section relative isolate overflow-x-clip">
      <NatureAccent
        name="fern-frond"
        width={160}
        className="pn-leaf-sway -top-4 right-4 -z-10 hidden opacity-50 lg:block"
      />
      <div className="pn-container grid items-center gap-10 md:grid-cols-2 md:gap-14">
        <div>
          <span className="pn-accent-rule" aria-hidden />
          <h2 className="mt-5">{content.title}</h2>
          <p className="pn-lede pn-title-gap">{content.lede}</p>

          <ul className="mt-8 space-y-3">
            {sizes.map((size) => {
              const isActive = size.id === selected;
              return (
                <li key={size.id}>
                  <button
                    type="button"
                    onClick={() => setSelected(size.id)}
                    aria-pressed={isActive}
                    className={`flex w-full items-center gap-4 rounded-card px-5 py-4 text-left transition-[background-color,transform] duration-200 active:scale-[0.99] ${
                      isActive
                        ? "bg-pn-neutral-0/15 ring-1 ring-pn-neutral-0/40"
                        : "bg-pn-neutral-0/5 hover:translate-x-0.5 hover:bg-pn-neutral-0/10"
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

        <div
          aria-live="polite"
          key={active.id}
          className="pn-panel pn-rise flex h-full flex-col justify-center bg-pn-neutral-0/10 p-8 md:p-10"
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
