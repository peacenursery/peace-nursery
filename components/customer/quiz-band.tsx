import Image from "next/image";
import Link from "next/link";
import { ArrowRight } from "lucide-react";
import { LeafMark } from "@/components/shared/leaf-mark";

/**
 * The "not sure what to pick?" band.
 *
 * It points at /plant-match, which is a real three-question form that ends in
 * a filtered /shop URL — not a lead-capture form and not a promise of a
 * recommendation engine we do not have. The band is deliberately quiet: it
 * sits between product grids and must not out-shout them.
 */
export function QuizBand({
  image,
}: {
  /** Optional photograph. Absent, the tile holds the Sage field. */
  image?: string | null;
}) {
  return (
    <section className="bg-pn-sage-100 py-14 md:py-20">
      <div className="pn-container grid items-center gap-8 md:grid-cols-2 md:gap-14">
        <div>
          <p className="pn-eyebrow text-pn-green-700">Plant match</p>
          <h2 className="pn-editorial mt-3 text-3xl leading-tight md:text-4xl">
            Not sure what to pick?
          </h2>
          <p className="mt-3 max-w-prose text-pn-neutral-700">
            Three questions about your light, your routine and whether a cat
            shares the room. We turn the answers into a shortlist you can buy
            from — no email required.
          </p>

          <Link
            href="/plant-match"
            className="group mt-6 inline-flex min-h-11 items-center gap-1.5 rounded-lg bg-primary px-5 text-sm font-medium text-primary-foreground transition-colors hover:bg-primary/90"
          >
            Take the plant match
            <ArrowRight
              className="size-4 transition-transform group-hover:translate-x-0.5"
              aria-hidden
            />
          </Link>
        </div>

        <div className="pn-arch relative aspect-4/3 bg-pn-sage-200">
          {image ? (
            <Image
              src={image}
              alt=""
              aria-hidden
              fill
              className="object-cover"
              sizes="(max-width: 768px) 100vw, 45vw"
            />
          ) : (
            <span className="flex size-full items-center justify-center text-pn-sage-400">
              <LeafMark className="size-12" strokeWidth={1.25} />
            </span>
          )}
        </div>
      </div>
    </section>
  );
}
