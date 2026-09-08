"use client";

import { useState } from "react";
import Image from "next/image";
import { LeafMark } from "@/components/shared/leaf-mark";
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
          className="flex max-h-[34rem] gap-2 overflow-x-auto md:w-20 md:shrink-0 md:flex-col md:overflow-x-visible md:overflow-y-auto"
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
                  "relative block size-16 shrink-0 overflow-hidden rounded-inset transition-all md:size-20",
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
        <div className="pn-arch relative aspect-4/5 bg-pn-sage-100">
          {active ? (
            <Image
              src={active.url}
              alt={active.alt || productName}
              fill
              className="object-cover"
              sizes="(max-width: 768px) 100vw, 45vw"
              priority
            />
          ) : (
            /* The catalogue still has products with no photography. The arch
               and the Sage field are what the rest of the site shows in that
               case — a deliberate empty frame, not a broken one. */
            <span className="flex h-full flex-col items-center justify-center gap-3 text-pn-sage-400">
              <LeafMark className="size-14" strokeWidth={1.25} />
              <span className="pn-eyebrow text-pn-sage-700">
                Photography coming
              </span>
            </span>
          )}
        </div>
      </div>
    </div>
  );
}
