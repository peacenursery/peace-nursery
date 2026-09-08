import Image from "next/image";
import Link from "next/link";
import { ArrowRight } from "lucide-react";
import { LeafMark } from "@/components/shared/leaf-mark";
import { Button } from "@/components/ui/button";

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
    <section className="bg-pn-sage-100 pn-section">
      <div className="pn-container grid items-center gap-8 md:grid-cols-2 md:gap-14">
        <div>
          <span className="pn-accent-rule" aria-hidden />
          <h2 className="mt-5">Plant lene aaye, confuse ho gaye?</h2>
          <p className="pn-lede mt-4">
            Three questions about your light, your routine and whether a cat
            shares the room. We turn the answers into a shortlist you can buy
            from — no email required.
          </p>

          {/* Was a hand-rolled anchor styled to look like a button, with its
              own radius and height. Three of those had drifted apart across
              the homepage; they are all `Button asChild` now. */}
          <Button size="lg" className="group mt-8" asChild>
            <Link href="/plant-match">
              Take the plant match
              <ArrowRight
                data-icon="inline-end"
                className="transition-transform group-hover:translate-x-0.5"
              />
            </Link>
          </Button>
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
