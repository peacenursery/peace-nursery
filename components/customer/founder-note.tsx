import Link from "next/link";
import { ArrowRight } from "lucide-react";
import { ImagePlaceholder } from "@/components/shared/image-placeholder";
import { Button } from "@/components/ui/button";
import type { HomeContent } from "@/lib/home-content";

/**
 * The story teaser: portrait on the left, the brand statement on the right.
 */
export function FounderNote({
  content,
  /** Off on /our-story itself, where "Read our story" would link to the page it is on. */
  cta = true,
}: {
  content: HomeContent["story"];
  cta?: boolean;
}) {
  const paragraphs = content.body.split(/\n\s*\n/).map((p) => p.trim()).filter(Boolean);
  const stats = content.stats.filter((s) => s.value);
  return (
    <section className="pn-container pn-section relative">
      <div className="grid items-center gap-8 md:grid-cols-[0.85fr_1.15fr] md:gap-14">
        <div className="relative">
          <div className="pn-arch relative aspect-4/3 overflow-hidden sm:aspect-4/5 bg-pn-sage-100 duration-500">
            {content.portrait ? (
              // eslint-disable-next-line @next/next/no-img-element
              <img
                src={content.portrait}
                alt={content.name}
                loading="lazy"
                className="absolute inset-0 size-full object-cover"
              />
            ) : (
              <ImagePlaceholder
                label="Founder portrait"
                hint="4:5, at work among the nursery beds"
                className="pb-16"
              />
            )}
          </div>

          {/* No caption until a real name is set (lib/brand-story.ts). */}
          {content.name && content.name !== "Our founder" && (
            <div className="pn-panel relative z-10 mx-4 -mt-8 bg-pn-forest-pine px-5 py-4 text-pn-neutral-0 shadow-pn-md">
              <p className="text-base font-semibold">{content.name}</p>
              <p className="text-xs opacity-80">{content.role}</p>
            </div>
          )}
        </div>

        <div>
          <h2 className="max-w-[18ch] text-[length:var(--pn-text-h1)] leading-[1.06] text-balance">
            {content.headlineLead}{" "}
            <span className="text-pn-green-600">{content.headlineEmphasis}</span>
          </h2>

          {paragraphs.map((paragraph) => (
            <p
              key={paragraph.slice(0, 24)}
              className="pn-prose mt-4 text-muted-foreground"
            >
              {paragraph}
            </p>
          ))}

          <dl className="mt-8 grid grid-cols-1 gap-5 sm:grid-cols-3 sm:gap-6 md:mt-9">
            {stats.map((stat) => (
              <div key={stat.label} className="group">
                <dt className="sr-only">{stat.label}</dt>
                <dd>
                  <span
                    className="block h-0.5 w-8 rounded-full bg-pn-green-300 transition-all duration-300 group-hover:w-12"
                    aria-hidden
                  />
                  <span className="pn-editorial pn-numeric mt-3 block text-2xl leading-tight md:text-3xl">
                    {stat.value}
                  </span>
                  <span className="mt-1.5 block text-xs text-muted-foreground">
                    {stat.label}
                  </span>
                </dd>
              </div>
            ))}
          </dl>

          {cta && (
            <Button size="lg" className="group mt-9" asChild>
              <Link href="/our-story">
                {content.ctaLabel}
                <ArrowRight
                  data-icon="inline-end"
                  className="duration-300"
                />
              </Link>
            </Button>
          )}
        </div>
      </div>
    </section>
  );
}
