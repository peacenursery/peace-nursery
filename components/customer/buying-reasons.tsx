import Image from "next/image";
import { Check } from "lucide-react";
import { LeafMark } from "@/components/shared/leaf-mark";

/**
 * "Reasons to buy this plant" — the deep Pine band partway down the product
 * page, where someone who has scrolled past the buy box is deciding whether
 * to scroll back up to it.
 *
 * The count is taken from the list rather than hard-coded to five: an admin
 * who writes three reasons should get a heading that says three, not a
 * heading that lies by two.
 *
 * Renders nothing when the list is empty, which is the normal state for a
 * pot or a bag of soil.
 */
export function BuyingReasons({
  reasons,
  productName,
  image,
}: {
  reasons: string[];
  productName: string;
  image?: { url: string; alt: string | null } | null;
}) {
  if (reasons.length === 0) return null;

  return (
    <section className="pn-band-pine py-14 md:py-20">
      <div className="pn-container grid items-center gap-10 md:grid-cols-2 md:gap-16">
        <div className="pn-arch relative aspect-square bg-pn-green-800">
          {image ? (
            <Image
              src={image.url}
              alt={image.alt || productName}
              fill
              className="object-cover"
              sizes="(max-width: 768px) 100vw, 45vw"
            />
          ) : (
            <span className="flex size-full items-center justify-center text-pn-green-500">
              <LeafMark className="size-14" strokeWidth={1.25} />
            </span>
          )}
        </div>

        <div>
          <h2 className="pn-editorial text-3xl leading-tight md:text-4xl">
            {reasons.length} reasons to{" "}
            <em className="italic">buy this plant.</em>
          </h2>

          <ul className="mt-7 space-y-3.5">
            {reasons.map((reason) => (
              <li key={reason} className="flex items-start gap-3">
                {/* Marigold on Pine is the one high-contrast pairing the
                    palette allows itself, and a list of ticks is exactly
                    where it earns its keep. */}
                <Check
                  className="mt-0.5 size-4 shrink-0 text-pn-marigold"
                  strokeWidth={2.5}
                  aria-hidden
                />
                <span className="text-sm leading-relaxed text-pn-gold-200">
                  {reason}
                </span>
              </li>
            ))}
          </ul>
        </div>
      </div>
    </section>
  );
}
