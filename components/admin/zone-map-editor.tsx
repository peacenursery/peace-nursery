"use client";

import { useCallback, useMemo, useState, useTransition } from "react";
import { MapContainer, TileLayer, Polygon, useMapEvents } from "react-leaflet";
import { cellToBoundary, latLngToCell, polygonToCells } from "h3-js";
import { toast } from "sonner";
import { useRouter } from "next/navigation";
import { Button } from "@/components/ui/button";
import { ButtonSpinner } from "@/components/ui/loaders";
import { Badge } from "@/components/ui/badge";
import { saveAreaCoverage } from "@/lib/actions/inventory";
import "leaflet/dist/leaflet.css";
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

type LatLngTuple = [number, number];

function cellPolygon(cell: string): LatLngTuple[] {
  return cellToBoundary(cell) as LatLngTuple[];
}

/**
 * Draws the paintable grid for whatever is on screen, and turns clicks and
 * drags into cell toggles.
 */
function CellGrid({
  selected,
  onToggle,
}: {
  selected: Set<string>;
  onToggle: (cell: string, additive: boolean) => void;
}) {
  const [bounds, setBounds] = useState<{
    cells: string[];
    editable: boolean;
  }>({ cells: [], editable: false });
  const [painting, setPainting] = useState(false);

  const recompute = useCallback((map: L.Map) => {
    const zoom = map.getZoom();
    if (zoom < MIN_EDIT_ZOOM) {
      setBounds({ cells: [], editable: false });
      return;
    }

    const b = map.getBounds();
    const ring: number[][] = [
      [b.getNorth(), b.getWest()],
      [b.getNorth(), b.getEast()],
      [b.getSouth(), b.getEast()],
      [b.getSouth(), b.getWest()],
    ];

    try {
      const cells = polygonToCells(ring, RESOLUTION);
      setBounds({
        cells: cells.slice(0, MAX_RENDERED_CELLS),
        editable: true,
      });
    } catch {
      setBounds({ cells: [], editable: false });
    }
  }, []);

  const map = useMapEvents({
    load: () => recompute(map),
    moveend: () => recompute(map),
    zoomend: () => recompute(map),
    mousedown: () => setPainting(true),
    mouseup: () => setPainting(false),
    click: (e) => {
      if (!bounds.editable) return;
      onToggle(latLngToCell(e.latlng.lat, e.latlng.lng, RESOLUTION), false);
    },
    mousemove: (e) => {
      // Drag to paint a run of cells rather than clicking each one.
      if (!painting || !bounds.editable) return;
      onToggle(latLngToCell(e.latlng.lat, e.latlng.lng, RESOLUTION), true);
    },
  });

  return (
    <>
      {bounds.cells.map((cell) => {
        const isSelected = selected.has(cell);
        return (
          <Polygon
            key={cell}
            positions={cellPolygon(cell)}
            pathOptions={{
              color: isSelected ? "#245C45" : "#8FAF8A",
              weight: isSelected ? 1.5 : 0.5,
              fillColor: isSelected ? "#245C45" : "#FFFFFF",
              fillOpacity: isSelected ? 0.45 : 0.05,
            }}
          />
        );
      })}
    </>
  );
}

/** Cells already selected but outside the current viewport still render. */
function SelectedOverlay({ selected }: { selected: Set<string> }) {
  return (
    <>
      {Array.from(selected).map((cell) => (
        <Polygon
          key={`sel-${cell}`}
          positions={cellPolygon(cell)}
          pathOptions={{
            color: "#245C45",
            weight: 1.5,
            fillColor: "#245C45",
            fillOpacity: 0.45,
          }}
        />
      ))}
    </>
  );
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
  const router = useRouter();

  const initial = useMemo(() => new Set(initialCells), [initialCells]);
  const dirty =
    selected.size !== initial.size ||
    Array.from(selected).some((c) => !initial.has(c));

  const toggle = useCallback((cell: string, additive: boolean) => {
    setSelected((prev) => {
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
            Click a hexagon to add or remove it. Drag to paint. Zoom in past
            street level to edit.
          </p>
        </div>
        <div className="flex gap-2">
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
        <MapContainer
          center={[centre.lat, centre.lng]}
          zoom={13}
          className="isolate z-0 h-full w-full"
          scrollWheelZoom
        >
          <TileLayer
            attribution='&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a> contributors'
            url="https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png"
          />
          <SelectedOverlay selected={selected} />
          <CellGrid selected={selected} onToggle={toggle} />
        </MapContainer>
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
