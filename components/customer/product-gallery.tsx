"use client";

import { useState } from "react";
import Image from "next/image";
import { AnimatePresence, motion } from "motion/react";
import { ImagePlaceholder } from "@/components/shared/image-placeholder";
import { cn } from "@/lib/utils";

type Media = {
  id: string;
  url: string;
  alt: string | null;
  isPrimary: boolean;
};

/**
 * The product gallery: a thumbnail rail beside one large image.
 *
 * The rail is vertical on desktop and horizontal on phones, because a column
 * of thumbnails next to a full-width image leaves neither enough room. Its
 * own scroll is capped to the height of the main image so a product with
 * twelve photographs cannot make the left column taller than the right.
 *
 * Selection is client state, which is the only reason this is a client
 * component — the page around it stays server-rendered.
 */
export function ProductGallery({
  media,
  productName,
}: {
  media: Media[];
  productName: string;
}) {
  // The admin's primary flag decides what opens, not array order.
  const initial = Math.max(
    media.findIndex((m) => m.isPrimary),
    0
  );
  const [activeIdx, setActiveIdx] = useState(initial);
  const active = media[activeIdx];

  return (
    <div className="flex flex-col-reverse gap-3 md:flex-row">
      {media.length > 1 && (
        <ul
          className="flex gap-2 overflow-x-auto md:max-h-[calc(100svh-17rem)] md:w-20 md:shrink-0 md:flex-col md:overflow-x-visible md:overflow-y-auto"
          aria-label="Product images"
        >
          {media.map((m, i) => (
            <li key={m.id}>
              <button
                type="button"
                onClick={() => setActiveIdx(i)}
                aria-label={`Show image ${i + 1} of ${media.length}`}
                aria-current={i === activeIdx ? "true" : undefined}
                className={cn(
                  "relative block size-16 shrink-0 overflow-hidden rounded-inset transition-opacity md:size-20",
                  i === activeIdx
                    ? "ring-2 ring-pn-green-600"
                    : "opacity-70 ring-1 ring-foreground/10 hover:opacity-100"
                )}
              >
                <Image
                  src={m.url}
                  alt=""
                  fill
                  className="object-cover"
                  sizes="80px"
                />
              </button>
            </li>
          ))}
        </ul>
      )}

      <div className="min-w-0 flex-1">
        {/* Capped to the viewport under the sticky header, so the whole
            photo is visible without scrolling. */}
        <div className="pn-arch relative aspect-4/5 w-full bg-pn-sage-100 md:max-w-[calc((100svh-17rem)*0.8)]">
          {active ? (
            <AnimatePresence initial={false}>
              <motion.div
                key={active.id}
                className="absolute inset-0"
                initial={{ opacity: 0, scale: 1.02 }}
                animate={{ opacity: 1, scale: 1 }}
                exit={{ opacity: 0 }}
                transition={{ duration: 0.35, ease: "easeOut" }}
              >
                <Image
                  src={active.url}
                  alt={active.alt || productName}
                  fill
                  className="object-cover"
                  sizes="(max-width: 768px) 100vw, 45vw"
                  priority
                />
              </motion.div>
            </AnimatePresence>
          ) : (
            <ImagePlaceholder
              label={`${productName} photo`}
              hint="4:5, the plant in a lived-in room, daylight"
              className="rounded-[inherit]"
            />
          )}
        </div>
      </div>
    </div>
  );
}
