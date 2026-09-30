import Image from "next/image";
import Link from "next/link";
import { ArrowRight } from "lucide-react";
import { Button } from "@/components/ui/button";
import { LeafMark } from "@/components/shared/leaf-mark";

/**
 * The "not sure what to pick?" band — points at /plant-match.
 * Decorative cutouts removed; quiet sage well only.
 */
export function QuizBand({
  image,
}: {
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

          <Button size="lg" className="group mt-8" asChild>
            <Link href="/plant-match">
              Take the plant match
              <ArrowRight
                data-icon="inline-end"
                className="transition-transform duration-300 group-hover:translate-x-1"
              />
            </Link>
          </Button>
        </div>

        <div className="relative aspect-4/3">
          <div className="pn-arch absolute inset-0 overflow-hidden bg-pn-sage-200 transition-transform duration-500 hover:scale-[1.015]">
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
              <span className="flex h-full items-center justify-center text-pn-sage-400">
                <LeafMark className="size-14 opacity-60" strokeWidth={1.25} />
              </span>
            )}
          </div>
        </div>
      </div>
    </section>
  );
}
