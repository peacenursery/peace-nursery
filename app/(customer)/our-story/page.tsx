import type { Metadata } from "next";
import Link from "next/link";
import { ArrowRight } from "lucide-react";
import { FounderNote } from "@/components/customer/founder-note";
import { CareGuideCards } from "@/components/customer/care-guide-cards";
import { LeafRule } from "@/components/shared/leaf-mark";
import { STORY_PRINCIPLES } from "@/lib/brand-story";

export const metadata: Metadata = {
  title: "Our story",
  description:
    "Peace Nursery is a working nursery in Hazaribagh, Jharkhand. We grow what we sell, list only what we can vouch for, and deliver same-day inside our own city.",
  alternates: { canonical: "/our-story" },
};

/**
 * The About page.
 *
 * It reuses the home page's founder block rather than restating it in
 * different words — one story, told once, in lib/brand-story.ts. What this
 * page adds is the part that does not fit on a home page: how the nursery
 * works and what it refuses to do.
 */
export default function OurStoryPage() {
  return (
    <>
      <section className="pn-band-pine py-16 md:py-24">
        <div className="pn-container max-w-3xl text-center">
          <p className="pn-eyebrow opacity-70">Hazaribagh, Jharkhand</p>
          <h1 className="pn-editorial mt-4 text-4xl leading-[1.1] md:text-6xl">
            A nursery, not a warehouse with a plant section
          </h1>
          <p className="mx-auto mt-5 max-w-xl text-base leading-relaxed opacity-85">
            Everything here is potted, hardened off and watered by the same
            people who pack it. That is the whole business model, and it is why
            the catalogue is short.
          </p>
        </div>
      </section>

      <FounderNote />

      <div className="pn-container">
        <LeafRule />
      </div>

      <section className="pn-container py-14 md:py-20">
        <div className="max-w-xl">
          <p className="pn-eyebrow text-pn-green-700">How we work</p>
          <h2 className="mt-3">Three things we will not compromise on</h2>
        </div>

        <ul className="mt-10 grid gap-4 md:grid-cols-3">
          {STORY_PRINCIPLES.map((principle, i) => (
            <li
              key={principle.title}
              className="rounded-3xl bg-pn-ivory p-6 ring-1 ring-foreground/8"
            >
              {/* The numeral is the only ornament, and it is Fraunces doing
                  editorial work rather than an icon standing in for meaning. */}
              <span className="pn-editorial block text-3xl text-pn-sage-500">
                {String(i + 1).padStart(2, "0")}
              </span>
              <h3 className="mt-4 text-lg font-semibold">{principle.title}</h3>
              <p className="mt-2 text-sm leading-relaxed text-pn-neutral-700">
                {principle.body}
              </p>
            </li>
          ))}
        </ul>
      </section>

      <CareGuideCards />

      <section className="bg-pn-sage-100 py-14 md:py-20">
        <div className="pn-container text-center">
          <h2 className="pn-editorial text-3xl leading-tight md:text-4xl">
            Come and see what is ready this week
          </h2>
          <p className="mx-auto mt-3 max-w-md text-pn-neutral-700">
            The shop changes with what is actually growing. It is short on
            purpose.
          </p>
          <Link
            href="/shop"
            className="group mt-7 inline-flex min-h-11 items-center gap-1.5 rounded-lg bg-primary px-6 text-sm font-medium text-primary-foreground transition-colors hover:bg-primary/90"
          >
            Browse the shop
            <ArrowRight
              className="size-4 transition-transform group-hover:translate-x-0.5"
              aria-hidden
            />
          </Link>
        </div>
      </section>
    </>
  );
}
