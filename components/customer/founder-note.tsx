import Image from "next/image";
import Link from "next/link";
import { ArrowRight } from "lucide-react";
import { LeafMark } from "@/components/shared/leaf-mark";
import { NatureAccent } from "@/components/shared/nature-accent";
import { Button } from "@/components/ui/button";
import {
  FOUNDER,
  STORY_BODY,
  STORY_HEADLINE,
  STORY_STATS,
} from "@/lib/brand-story";

/**
 * The story teaser: portrait on the left, the brand statement on the right.
 *
 * Fraunces is doing emotional work here, which is exactly what §3 reserves it
 * for — and the emphasis word is italic rather than a second colour, so the
 * headline stays one thought instead of two.
 *
 * The portrait frame is the site's arch. When no photograph exists it holds
 * the Sage field rather than a stock image of someone who does not work here.
 */
export function FounderNote() {
  return (
    <section className="pn-container pn-section relative">
      <NatureAccent
        name="olive-branch-with-olives"
        width={180}
        className="top-4 right-0 hidden opacity-55 lg:block"
      />
      <div className="grid items-center gap-8 md:grid-cols-[0.85fr_1.15fr] md:gap-14">
        <div className="relative">
          <div className="pn-arch relative aspect-4/5 overflow-hidden bg-pn-sage-100">
            {FOUNDER.portrait ? (
              <Image
                src={FOUNDER.portrait}
                alt={FOUNDER.name}
                fill
                className="object-cover"
                sizes="(max-width: 768px) 100vw, 40vw"
              />
            ) : (
              <LeafMark
                className="absolute top-6 left-6 size-8 text-pn-sage-400"
                strokeWidth={1.25}
              />
            )}
          </div>

          {/* No founder photograph yet, so the well becomes a planter: a real
              potted plant rooted at the base with its leaves breaking past the
              arch rim. Sits outside the clipped `.pn-arch` on purpose
              (nature/README allows the overflow). */}
          {!FOUNDER.portrait && (
            <NatureAccent
              name="peace-lily-potted"
              width={300}
              className="bottom-0 left-1/2 -translate-x-1/2"
            />
          )}

          {/* Name plate overlaps the frame's foot — the one place the layout
              breaks its own grid, which is what makes it read as a portrait
              rather than another content tile. */}
          <div className="pn-panel relative z-10 mx-4 -mt-8 bg-pn-forest-pine px-5 py-4 text-pn-neutral-0 shadow-pn-md">
            <p className="text-base font-semibold">{FOUNDER.name}</p>
            <p className="text-xs opacity-80">{FOUNDER.role}</p>
          </div>
        </div>

        <div>
          <p className="pn-eyebrow text-pn-green-700">Our story</p>

          <h2 className="mt-3 text-[length:var(--pn-text-h1)] leading-[1.06]">
            {STORY_HEADLINE.lead}{" "}
            <em className="text-pn-green-700 italic">
              {STORY_HEADLINE.emphasis}
            </em>
          </h2>

          {STORY_BODY.map((paragraph) => (
            <p
              key={paragraph.slice(0, 24)}
              className="pn-prose mt-4 text-muted-foreground"
            >
              {paragraph}
            </p>
          ))}

          {/* The stats are the only numerals on the page. Marigold rules set
              them apart from the running copy without a card each. */}
          <dl className="mt-9 grid gap-6 sm:grid-cols-3">
            {STORY_STATS.map((stat) => (
              <div key={stat.label}>
                <dt className="sr-only">{stat.label}</dt>
                <dd>
                  <span className="pn-accent-rule w-8" aria-hidden />
                  <span className="pn-editorial pn-numeric mt-3 block text-3xl leading-tight">
                    {stat.value}
                  </span>
                  <span className="mt-1.5 block text-xs text-muted-foreground">
                    {stat.label}
                  </span>
                </dd>
              </div>
            ))}
          </dl>

          <Button size="lg" className="group mt-9" asChild>
            <Link href="/our-story">
              Read our story
              <ArrowRight
                data-icon="inline-end"
                className="transition-transform group-hover:translate-x-0.5"
              />
            </Link>
          </Button>
        </div>
      </div>
    </section>
  );
}
