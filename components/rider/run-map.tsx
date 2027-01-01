"use client";

import { useEffect, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { GoogleMap } from "@/components/shared/google-map";

export type RunStop = { id: string; n: number; lat: number; lng: number; label: string; onTheWay: boolean; href?: string };

const dot = (fillColor: string, scale: number): google.maps.Symbol => ({
  path: google.maps.SymbolPath.CIRCLE,
  scale,
  fillColor,
  fillOpacity: 1,
  strokeColor: "#fff",
  strokeWeight: 2,
});

/**
 * Today's drops on one map, numbered like the cards, with the nursery to
 * pick up from. Tapping a pin opens that delivery (or jumps to its card).
 */
export function RunMap({
  stops,
  nurseries,
  className = "h-64 w-full lg:h-80",
}: {
  stops: RunStop[];
  nurseries: { name: string; lat: number; lng: number }[];
  className?: string;
}) {
  const router = useRouter();
  const [map, setMap] = useState<google.maps.Map | null>(null);
  const framed = useRef(false);

  useEffect(() => {
    if (!map) return;
    // shortcut: google.maps.Marker is the older marker; the new one needs a Map ID
    // made in Google Cloud. Move over if Google announces an end date.
    const markers = [
      ...nurseries.map((n) => new google.maps.Marker({ map, position: n, title: `Pick up: ${n.name}`, icon: dot("#c9862b", 8) })),
      ...stops.map((s) => {
        const marker = new google.maps.Marker({
          map,
          position: s,
          title: `${s.n}. ${s.label}`,
          label: { text: String(s.n), color: "#fff", fontSize: "13px", fontWeight: "600" },
          icon: dot(s.onTheWay ? "#1c4b38" : "#6c716e", 15),
          zIndex: 1000 - s.n,
        });
        marker.addListener("click", () =>
          s.href ? router.push(s.href) : document.getElementById(`drop-${s.id}`)?.scrollIntoView({ behavior: "smooth" })
        );
        return marker;
      }),
    ];
    // Only once: a refresh mid-run must not throw away where the rider zoomed to.
    if (!framed.current) {
      framed.current = true;
      const bounds = new google.maps.LatLngBounds();
      [...stops, ...nurseries].forEach((p) => bounds.extend(p));
      google.maps.event.addListenerOnce(map, "idle", () => (map.getZoom() ?? 0) > 16 && map.setZoom(16));
      map.fitBounds(bounds, 40);
    }
    return () =>
      markers.forEach((m) => {
        google.maps.event.clearInstanceListeners(m);
        m.setMap(null);
      });
  }, [map, stops, nurseries, router]);

  return <GoogleMap options={{}} onMap={setMap} className={className} />;
}
