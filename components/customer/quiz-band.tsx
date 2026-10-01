import Image from "next/image";
import Link from "next/link";
import { ArrowRight } from "lucide-react";
import { Button } from "@/components/ui/button";
import { NatureAccent } from "@/components/shared/nature-accent";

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
              // Three answers, three plants: the shortlist the quiz ends on,
              // drawn with the real cutouts rather than an empty frame.
              <span className="absolute inset-x-0 bottom-0 flex items-end justify-center gap-2 px-6 sm:gap-6">
                <NatureAccent inline name="snake-plant-potted" width={120} className="pn-leaf-sway-slow h-auto w-[26%] translate-y-2" />
                <NatureAccent inline name="peace-lily-potted" width={170} className="pn-leaf-sway h-auto w-[36%]" />
                <NatureAccent inline name="pothos-potted" width={130} className="pn-leaf-sway-slow h-auto w-[28%] translate-y-1" />
              </span>
            )}
          </div>

          {!image && (
            <ul aria-hidden className="absolute top-6 left-6 hidden flex-col gap-2 sm:flex">
              {["Bright, no direct sun", "Waters on weekends", "A cat lives here"].map((answer, i) => (
                <li
                  key={answer}
                  className="pn-rise w-fit rounded-full bg-pn-ivory py-1.5 pr-3.5 pl-2 text-xs font-semibold text-pn-charcoal shadow-pn-sm"
                  style={{ "--pn-delay": `${i * 90}ms` } as React.CSSProperties}
                >
                  <span className="mr-1.5 inline-flex size-5 items-center justify-center rounded-full bg-pn-sage-100 text-[0.6875rem] text-pn-green-700">
                    {i + 1}
                  </span>
                  {answer}
                </li>
              ))}
            </ul>
          )}
        </div>
      </div>
    </section>
  );
}
