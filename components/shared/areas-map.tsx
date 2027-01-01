"use client";

import { useEffect, useState } from "react";
import { cellsToMultiPolygon } from "h3-js";
import { areaColour, type MapArea } from "@/components/shared/areas-map-loader";
import { GoogleMap } from "@/components/shared/google-map";

/**
 * Where an outlet delivers, drawn: a circle for a radius area, the painted
 * hexes for a drawn one, and a dot for the nursery. Read-only; areas listed
 * by pincode alone have no shape to draw (the legend says so). Tapping a
 * shape names it.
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
  const [map, setMap] = useState<google.maps.Map | null>(null);

  useEffect(() => {
    if (!map) return;
    const bounds = new google.maps.LatLngBounds(centre);
    const info = new google.maps.InfoWindow();
    const drawn: google.maps.MVCObject[] = [];

    areas.forEach((area, i) => {
      const colour = areaColour(i, area.isActive);
      const style = { map, strokeColor: colour, fillColor: colour, fillOpacity: 0.15, strokeWeight: 2 };
      let shape: google.maps.Polygon | google.maps.Circle;
      if (area.h3Cells.length > 0) {
        const paths = cellsToMultiPolygon(area.h3Cells).flatMap((poly) => poly.map((ring) => ring.map(([lat, lng]) => ({ lat, lng }))));
        paths.flat().forEach((p) => bounds.extend(p));
        shape = new google.maps.Polygon({ ...style, paths });
      } else if (area.radiusKm) {
        shape = new google.maps.Circle({
          ...style,
          center: { lat: area.centerLat ?? centre.lat, lng: area.centerLng ?? centre.lng },
          radius: area.radiusKm * 1000,
        });
        bounds.union(shape.getBounds()!);
      } else return;
      shape.addListener("click", (e: google.maps.MapMouseEvent) => {
        // A node, not a string: Google renders a string as HTML.
        const name = document.createElement("span");
        name.textContent = area.name;
        info.setContent(name);
        info.setPosition(e.latLng);
        info.open(map);
      });
      drawn.push(shape);
    });

    drawn.push(
      new google.maps.Marker({
        map,
        position: centre,
        title: outletName,
        label: { text: outletName, className: "rounded-md bg-card px-2 py-1 shadow", fontSize: "13px", fontWeight: "600", color: "#202722" },
        icon: {
          path: google.maps.SymbolPath.CIRCLE,
          scale: 7,
          fillColor: "#1c4b38",
          fillOpacity: 1,
          strokeColor: "#fff",
          strokeWeight: 2,
          labelOrigin: new google.maps.Point(0, -3.5),
        },
      })
    );
    if (drawn.length > 1) map.fitBounds(bounds, 24);

    return () => {
      info.close();
      drawn.forEach((d) => {
        google.maps.event.clearInstanceListeners(d);
        (d as google.maps.Marker).setMap(null);
      });
    };
  }, [map, centre, outletName, areas]);

  return <GoogleMap options={{ center: centre, zoom: 13 }} onMap={setMap} className="h-80 w-full overflow-hidden rounded-lg ring-1 ring-border" />;
}
