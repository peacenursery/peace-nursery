"use client";

import dynamic from "next/dynamic";
import { Skeleton } from "@/components/ui/skeleton";

// Kept out of areas-map.tsx, so the page doesn't load the map code to read a type.
export type MapArea = {
  id: string;
  name: string;
  mode: string;
  radiusKm: number | null;
  centerLat: number | null;
  centerLng: number | null;
  h3Cells: string[];
  pincodes: string[];
  isActive: boolean;
};

/** One colour per area, in order; paused areas are drawn grey. */
const COLOURS = ["#1c4b38", "#c9862b", "#3f7cac", "#9b4f96", "#5a8f29", "#b5473a"];

export const areaColour = (i: number, active: boolean) => (active ? COLOURS[i % COLOURS.length] : "#8a8f8c");

// The area maths is a big download, so it loads with the map, in the browser only.
const AreasMap = dynamic(() => import("@/components/shared/areas-map").then((m) => m.AreasMap), {
  ssr: false,
  loading: () => <Skeleton className="h-80 w-full rounded-lg" />,
});

/** The delivery-area map with its legend underneath. */
export function AreasMapPanel({
  centre,
  outletName,
  areas,
}: {
  centre: { lat: number; lng: number };
  outletName: string;
  areas: MapArea[];
}) {
  return (
    <div className="space-y-3">
      <AreasMap centre={centre} outletName={outletName} areas={areas} />
      <ul className="flex flex-wrap gap-x-5 gap-y-2 text-sm">
        {areas.map((area, i) => (
          <li key={area.id} className="flex items-center gap-2">
            <span
              aria-hidden
              className="size-3 shrink-0 rounded-sm"
              style={{ background: areaColour(i, area.isActive) }}
            />
            <span className="font-medium">{area.name}</span>
            <span className="text-muted-foreground">
              {area.mode === "RADIUS" && area.radiusKm
                ? `${area.radiusKm} km around the nursery`
                : area.h3Cells.length > 0
                  ? "drawn on the map"
                  : "pincodes only, no shape to draw"}
              {area.isActive ? "" : " · paused"}
            </span>
          </li>
        ))}
      </ul>
    </div>
  );
}
