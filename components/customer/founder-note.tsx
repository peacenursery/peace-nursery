import Image from "next/image";
import Link from "next/link";
import { ArrowRight } from "lucide-react";
import { LeafMark } from "@/components/shared/leaf-mark";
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
    <section className="pn-container py-14 md:py-20">
      <div className="grid items-center gap-8 md:grid-cols-[0.85fr_1.15fr] md:gap-14">
        <div className="relative">
          <div className="pn-arch relative aspect-4/5 bg-pn-sage-100">
            {FOUNDER.portrait ? (
              <Image
                src={FOUNDER.portrait}
                alt={FOUNDER.name}
                fill
                className="object-cover"
                sizes="(max-width: 768px) 100vw, 40vw"
              />
            ) : (
              <span className="flex h-full flex-col items-center justify-center gap-3 text-pn-sage-400">
                <LeafMark className="size-12" strokeWidth={1.25} />
              </span>
            )}
          </div>

          {/* Name plate overlaps the frame's foot — the one place the layout
              breaks its own grid, which is what makes it read as a portrait
              rather than another content tile. */}
          <div className="mx-4 -mt-8 rounded-2xl bg-pn-forest-pine px-5 py-4 text-pn-neutral-0 shadow-pn-md">
            <p className="text-base font-semibold">{FOUNDER.name}</p>
            <p className="text-xs opacity-80">{FOUNDER.role}</p>
          </div>
        </div>

        <div>
          <p className="pn-eyebrow text-pn-green-700">Our story</p>

          <h2 className="pn-editorial mt-3 text-4xl leading-[1.1] md:text-5xl">
            {STORY_HEADLINE.lead}{" "}
            <em className="text-pn-green-700 italic">
              {STORY_HEADLINE.emphasis}
            </em>
          </h2>

          {STORY_BODY.map((paragraph) => (
            <p
              key={paragraph.slice(0, 24)}
              className="mt-4 max-w-prose leading-relaxed text-pn-neutral-700"
            >
              {paragraph}
            </p>
          ))}

          <dl className="mt-8 grid gap-6 sm:grid-cols-3">
            {STORY_STATS.map((stat) => (
              <div key={stat.label}>
                <dt className="sr-only">{stat.label}</dt>
                <dd>
                  <span className="pn-editorial block text-2xl leading-tight">
                    {stat.value}
                  </span>
                  <span className="mt-1 block text-xs text-muted-foreground">
                    {stat.label}
                  </span>
                </dd>
              </div>
            ))}
          </dl>

          <Link
            href="/our-story"
            className="group mt-8 inline-flex min-h-11 items-center gap-1.5 rounded-lg bg-primary px-5 text-sm font-medium text-primary-foreground transition-colors hover:bg-primary/90"
          >
            Read our story
            <ArrowRight
              className="size-4 transition-transform group-hover:translate-x-0.5"
              aria-hidden
            />
          </Link>
        </div>
      </div>
    </section>
  );
}
