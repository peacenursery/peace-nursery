import Image from "next/image";
import Link from "next/link";
import { ArrowRight } from "lucide-react";
import { ImagePlaceholder } from "@/components/shared/image-placeholder";
import { Button } from "@/components/ui/button";
import {
  FOUNDER,
  STORY_BODY,
  STORY_HEADLINE,
  STORY_STATS,
} from "@/lib/brand-story";

/**
 * The story teaser: portrait on the left, the brand statement on the right.
 */
export function FounderNote() {
  return (
    <section className="pn-container pn-section relative">
      <div className="grid items-center gap-8 md:grid-cols-[0.85fr_1.15fr] md:gap-14">
        <div className="relative">
          <div className="pn-arch relative aspect-4/5 overflow-hidden bg-pn-sage-100 transition-transform duration-500 hover:scale-[1.01]">
            {FOUNDER.portrait ? (
              <Image
                src={FOUNDER.portrait}
                alt={FOUNDER.name}
                fill
                className="object-cover"
                sizes="(max-width: 768px) 100vw, 40vw"
              />
            ) : (
              <ImagePlaceholder
                label="Founder portrait"
                hint="4:5, at work among the nursery beds"
                className="pb-16"
              />
            )}
          </div>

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

          <dl className="mt-9 grid gap-6 sm:grid-cols-3">
            {STORY_STATS.map((stat) => (
              <div key={stat.label} className="group">
                <dt className="sr-only">{stat.label}</dt>
                <dd>
                  <span
                    className="pn-accent-rule w-8 transition-all duration-300 group-hover:w-12"
                    aria-hidden
                  />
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
                className="transition-transform duration-300 group-hover:translate-x-1"
              />
            </Link>
          </Button>
        </div>
      </div>
    </section>
  );
}
