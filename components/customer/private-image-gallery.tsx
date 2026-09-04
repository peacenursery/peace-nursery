"use client";

import { useEffect, useState } from "react";
import Image from "next/image";
import { getSignedMediaUrls } from "@/lib/actions/media";

/**
 * Renders customer-uploaded images from their storage keys.
 *
 * These live in a private part of the bucket, so the URL has to be signed at
 * view time rather than stored. Signing happens in one batched call for the
 * whole set — a gallery should not cost one round trip per photo.
 */
export function PrivateImageGallery({
  keys,
  alt = "Attached photo",
  size = 96,
}: {
  keys: string[];
  alt?: string;
  size?: number;
}) {
  const [urls, setUrls] = useState<Record<string, string>>({});
  const [failed, setFailed] = useState(false);

  useEffect(() => {
    if (keys.length === 0) return;
    let cancelled = false;

    getSignedMediaUrls(keys)
      .then((signed) => {
        if (!cancelled) setUrls(signed);
      })
      .catch(() => {
        if (!cancelled) setFailed(true);
      });

    return () => {
      cancelled = true;
    };
  }, [keys]);

  if (keys.length === 0) return null;

  if (failed) {
    return (
      <p className="text-sm text-muted-foreground">
        Photos could not be loaded right now.
      </p>
    );
  }

  return (
    <div className="flex flex-wrap gap-2">
      {keys.map((key) => {
        const url = urls[key];
        return (
          <div
            key={key}
            className="relative overflow-hidden rounded-lg border bg-muted"
            style={{ width: size, height: size }}
          >
            {url ? (
              <Image
                src={url}
                alt={alt}
                fill
                className="object-cover"
                // Signed URLs expire, so Next's optimizer would cache a link
                // that stops working. Serve them directly instead.
                unoptimized
                sizes={`${size}px`}
              />
            ) : (
              <div className="h-full w-full animate-pulse bg-muted" />
            )}
          </div>
        );
      })}
    </div>
  );
}
