"use client";

import { useEffect, useRef, useState } from "react";
import { MapPinOff } from "lucide-react";
import { loadGoogle, onMapsRefused } from "@/lib/google-maps";
import { cn } from "@/lib/utils";

/**
 * One Google map. `options` are read once, when it is created; the parent
 * draws on the map it gets from `onMap`. Each mount is one billed map load.
 */
export function GoogleMap({
  options,
  onMap,
  onFail,
  className,
}: {
  options: google.maps.MapOptions;
  onMap: (map: google.maps.Map) => void;
  onFail?: () => void;
  className?: string;
}) {
  const box = useRef<HTMLDivElement>(null);
  const [failed, setFailed] = useState(false);
  const latest = useRef({ options, onMap, onFail });
  useEffect(() => {
    latest.current = { options, onMap, onFail };
  });

  useEffect(() => {
    let gone = false;
    const fail = () => {
      if (gone) return;
      setFailed(true);
      latest.current.onFail?.();
    };
    const off = onMapsRefused(fail);
    Promise.all([loadGoogle("maps"), loadGoogle("marker"), loadGoogle("core")])
      .then(([{ Map }, , { ControlPosition }]) => {
        if (gone || !box.current) return;
        latest.current.onMap(
          new Map(box.current, {
            gestureHandling: "greedy",
            scrollwheel: false,
            clickableIcons: false,
            disableDefaultUI: true,
            zoomControl: true,
            zoomControlOptions: { position: ControlPosition.RIGHT_TOP },
            maxZoom: 20,
            ...latest.current.options,
          })
        );
      })
      .catch((error: unknown) => {
        console.warn("[maps] Google Maps did not load", error);
        fail();
      });
    return () => {
      gone = true;
      off();
    };
  }, []);

  if (failed) {
    return (
      <div className={cn("flex flex-col items-center justify-center gap-2 bg-muted p-6 text-center text-sm text-muted-foreground", className)}>
        <MapPinOff className="size-5" aria-hidden />
        The map couldn&apos;t load.
      </div>
    );
  }
  // isolate: keeps Google's own layers under the sticky header and tab bar.
  return <div ref={box} className={cn("isolate z-0 bg-muted", className)} />;
}
