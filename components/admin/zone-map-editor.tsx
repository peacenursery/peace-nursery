"use client";

import { useCallback, useEffect, useMemo, useRef, useState, useTransition } from "react";
import { cellToBoundary, latLngToCell, polygonToCells } from "h3-js";
import { toast } from "sonner";
import { useRouter } from "next/navigation";
import { Button } from "@/components/ui/button";
import { ButtonSpinner } from "@/components/ui/loaders";
import { Badge } from "@/components/ui/badge";
import { GoogleMap } from "@/components/shared/google-map";
import { saveAreaCoverage } from "@/lib/actions/inventory";
import { UnsavedGuard } from "@/components/shared/unsaved-guard";
import { errorText } from "@/lib/user-error";

const RESOLUTION = 8;

/**
 * Below this zoom a city fills with thousands of res-8 hexes — enough to lock
 * the browser. Under it we still draw the existing selection (so you can see
 * the shape) but not the paintable grid.
 */
const MIN_EDIT_ZOOM = 12;

/** Hard stop on how many candidate cells we will ever render at once. */
const MAX_RENDERED_CELLS = 4000;

const cellPath = (cell: string) => cellToBoundary(cell).map(([lat, lng]) => ({ lat, lng }));

const cellStyle = (on: boolean): google.maps.PolygonOptions =>
  on
    ? { strokeColor: "#245C45", strokeWeight: 1.5, fillColor: "#245C45", fillOpacity: 0.45 }
    : { strokeColor: "#6F8F6A", strokeWeight: 0.5, fillColor: "#FFFFFF", fillOpacity: 0.05 };

/**
 * Draws the grid for what is on screen plus every selected cell, and turns
 * clicks and drags into cell changes.
 */
function useCellGrid(
  map: google.maps.Map | null,
  selected: Set<string>,
  painting: boolean,
  onToggle: (cell: string, additive: boolean) => void
) {
  const [view, setView] = useState<string[]>([]);
  const drawn = useRef(new Map<string, { polygon: google.maps.Polygon; on: boolean }>());

  useEffect(() => {
    if (!map) return;
    const listener = map.addListener("idle", () => {
      const b = map.getBounds()?.toJSON();
      if (!b || (map.getZoom() ?? 0) < MIN_EDIT_ZOOM) return setView([]);
      const ring = [[b.north, b.west], [b.north, b.east], [b.south, b.east], [b.south, b.west]];
      setView(polygonToCells(ring, RESOLUTION).slice(0, MAX_RENDERED_CELLS));
    });
    return () => listener.remove();
  }, [map]);

  useEffect(() => {
    if (!map) return;
    const wanted = new Set([...view, ...selected]);
    for (const [cell, { polygon }] of drawn.current) {
      if (wanted.has(cell)) continue;
      polygon.setMap(null);
      drawn.current.delete(cell);
    }
    for (const cell of wanted) {
      const on = selected.has(cell);
      const have = drawn.current.get(cell);
      if (!have) {
        // Not clickable, so the map itself gets every press.
        drawn.current.set(cell, { on, polygon: new google.maps.Polygon({ map, paths: cellPath(cell), clickable: false, ...cellStyle(on) }) });
      } else if (have.on !== on) {
        have.on = on;
        have.polygon.setOptions(cellStyle(on));
      }
    }
  }, [map, view, selected]);

  useEffect(() => {
    if (!map) return;
    // The map stays still while painting, or it would move along with the drag.
    map.setOptions({ draggable: !painting });
    let down = false;
    const stop = () => {
      down = false;
    };
    const cellAt = (e: google.maps.MapMouseEvent) =>
      e.latLng && (map.getZoom() ?? 0) >= MIN_EDIT_ZOOM ? latLngToCell(e.latLng.lat(), e.latLng.lng(), RESOLUTION) : null;
    const paint = (e: google.maps.MapMouseEvent) => {
      const cell = cellAt(e);
      if (down && cell) onToggle(cell, true);
    };
    const listeners = painting
      ? [
          map.addListener("mousedown", (e: google.maps.MapMouseEvent) => {
            down = true;
            paint(e);
          }),
          map.addListener("mousemove", paint),
        ]
      : [
          map.addListener("click", (e: google.maps.MapMouseEvent) => {
            const cell = cellAt(e);
            if (cell) onToggle(cell, false);
          }),
        ];
    window.addEventListener("pointerup", stop);
    return () => {
      listeners.forEach((l) => l.remove());
      window.removeEventListener("pointerup", stop);
    };
  }, [map, painting, onToggle]);
}

export function ZoneMapEditor({
  zoneId,
  zoneName,
  initialCells,
  centre,
}: {
  zoneId: string;
  zoneName: string;
  initialCells: string[];
  centre: { lat: number; lng: number };
}) {
  const [selected, setSelected] = useState<Set<string>>(
    () => new Set(initialCells)
  );
  const [pending, startTransition] = useTransition();
  const [map, setMap] = useState<google.maps.Map | null>(null);
  const [painting, setPainting] = useState(false);
  const router = useRouter();

  const initial = useMemo(() => new Set(initialCells), [initialCells]);
  const dirty =
    selected.size !== initial.size ||
    Array.from(selected).some((c) => !initial.has(c));

  const toggle = useCallback((cell: string, additive: boolean) => {
    setSelected((prev) => {
      if (additive && prev.has(cell)) return prev;
      const next = new Set(prev);
      if (additive) {
        next.add(cell); // painting only ever adds — dragging should not erase
      } else if (next.has(cell)) {
        next.delete(cell);
      } else {
        next.add(cell);
      }
      return next;
    });
  }, []);

  useCellGrid(map, selected, painting, toggle);

  function save() {
    startTransition(async () => {
      try {
        await saveAreaCoverage(zoneId, Array.from(selected));
        toast.success(`Coverage saved — ${selected.size} cells`);
        router.refresh();
      } catch (error) {
        toast.error(errorText(error, "Could not save"));
      }
    });
  }

  return (
    <div className="space-y-3">
      <UnsavedGuard dirty={dirty} />
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2">
          <Badge variant="secondary">{selected.size} cells</Badge>
          <p className="text-sm text-muted-foreground">
            {painting
              ? "Hold the mouse button and drag to add hexagons."
              : "Click a hexagon to add or remove it. Zoom in if you see none."}
          </p>
        </div>
        <div className="flex gap-2">
          <Button variant={painting ? "secondary" : "outline"} size="sm" aria-pressed={painting} onClick={() => setPainting((p) => !p)}>
            Paint by dragging
          </Button>
          <Button
            variant="outline"
            size="sm"
            disabled={pending || selected.size === 0}
            onClick={() => setSelected(new Set())}
          >
            Clear all
          </Button>
          <Button
            size="sm"
            onClick={save}
            disabled={pending || !dirty}
            aria-busy={pending}
          >
            <ButtonSpinner pending={pending} />
            {pending ? "Saving…" : "Save coverage"}
          </Button>
        </div>
      </div>

      <div className="h-[28rem] overflow-hidden rounded-xl border">
        <GoogleMap options={{ center: centre, zoom: 13, scrollwheel: true }} onMap={setMap} className="h-full w-full" />
      </div>

      <p className="text-xs text-muted-foreground">
        Saving switches this area to hand-drawn coverage, so rebuilding from
        centre and radius will no longer overwrite what you have drawn. Area{" "}
        {zoneName}, H3 resolution {RESOLUTION} (about 460 m per hexagon).
      </p>
    </div>
  );
}

export default ZoneMapEditor;
