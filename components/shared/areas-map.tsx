"use client";

import { Circle, CircleMarker, MapContainer, Polygon, TileLayer, Tooltip } from "react-leaflet";
import { latLng, latLngBounds } from "leaflet";
import { cellsToMultiPolygon } from "h3-js";
import "leaflet/dist/leaflet.css";
import { areaColour, type MapArea } from "@/components/shared/areas-map-loader";

/**
 * Where an outlet delivers, drawn: a circle for a radius area, the painted
 * hexes for a drawn one, and a dot for the nursery. Read-only; areas listed
 * by pincode alone have no shape to draw (the legend says so).
 */
export function AreasMap({
  centre,
  outletName,
  areas,
}: {
  centre: { lat: number; lng: number };
  outletName: string;
  areas: MapArea[];
}) {
  const shapes = areas.map((area, i) => {
    const colour = areaColour(i, area.isActive);
    const style = { color: colour, fillColor: colour, fillOpacity: 0.15, weight: 2, dashArray: area.isActive ? undefined : "6 6" };
    const at = latLng(area.centerLat ?? centre.lat, area.centerLng ?? centre.lng);
    if (area.h3Cells.length > 0) {
      const positions = cellsToMultiPolygon(area.h3Cells).map((poly) => poly.map((ring) => ring.map(([lat, lng]) => latLng(lat, lng))));
      return { area, style, positions, bounds: latLngBounds(positions.flat(2)) };
    }
    if (area.radiusKm) return { area, style, circle: { at, radius: area.radiusKm * 1000 }, bounds: at.toBounds(area.radiusKm * 2000) };
    return { area, style, bounds: null };
  });

  const bounds = latLngBounds([latLng(centre.lat, centre.lng)]);
  shapes.forEach((s) => s.bounds && bounds.extend(s.bounds));

  return (
    <MapContainer bounds={bounds.pad(0.1)} className="isolate z-0 h-80 w-full rounded-lg ring-1 ring-border" scrollWheelZoom={false}>
      <TileLayer
        attribution='&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a> contributors'
        url="https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png"
      />
      {shapes.map(({ area, style, positions, circle }) =>
        positions ? (
          <Polygon key={area.id} positions={positions} pathOptions={style}>
            <Tooltip sticky>{area.name}</Tooltip>
          </Polygon>
        ) : circle ? (
          <Circle key={area.id} center={circle.at} radius={circle.radius} pathOptions={style}>
            <Tooltip sticky>{area.name}</Tooltip>
          </Circle>
        ) : null
      )}
      <CircleMarker center={[centre.lat, centre.lng]} radius={7} pathOptions={{ color: "#fff", weight: 2, fillColor: "#1c4b38", fillOpacity: 1 }}>
        <Tooltip permanent direction="top" offset={[0, -8]}>
          {outletName}
        </Tooltip>
      </CircleMarker>
    </MapContainer>
  );
}
