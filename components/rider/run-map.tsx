"use client";

import { CircleMarker, MapContainer, Marker, TileLayer, Tooltip } from "react-leaflet";
import { divIcon, latLngBounds } from "leaflet";
import "leaflet/dist/leaflet.css";
import type { RunStop } from "@/components/rider/run-map-loader";

/** A numbered pin; the number matches the card below the map. */
const pin = (n: number, onTheWay: boolean) =>
  divIcon({
    className: "",
    iconSize: [30, 30],
    iconAnchor: [15, 15],
    html: `<span style="display:flex;width:30px;height:30px;align-items:center;justify-content:center;border-radius:9999px;border:2px solid #fff;font:600 13px/1 system-ui;color:#fff;background:${onTheWay ? "#1c4b38" : "#8a8f8c"};box-shadow:0 1px 4px rgba(0,0,0,.35)">${n}</span>`,
  });

/**
 * Today's drops on one map, numbered like the cards, with the nursery to
 * pick up from. Tapping a pin jumps to that drop's card.
 */
export function RunMap({ stops, nurseries }: { stops: RunStop[]; nurseries: { name: string; lat: number; lng: number }[] }) {
  const bounds = latLngBounds([...stops, ...nurseries].map((p) => [p.lat, p.lng] as [number, number]));
  return (
    <MapContainer bounds={bounds.pad(0.2)} maxZoom={16} className="h-64 w-full rounded-xl ring-1 ring-foreground/8" scrollWheelZoom={false}>
      <TileLayer
        attribution='&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a> contributors'
        url="https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png"
      />
      {nurseries.map((n) => (
        <CircleMarker key={n.name} center={[n.lat, n.lng]} radius={8} pathOptions={{ color: "#fff", weight: 2, fillColor: "#c9862b", fillOpacity: 1 }}>
          <Tooltip direction="top" offset={[0, -8]}>Pick up: {n.name}</Tooltip>
        </CircleMarker>
      ))}
      {stops.map((s) => (
        <Marker
          key={s.id}
          position={[s.lat, s.lng]}
          icon={pin(s.n, s.onTheWay)}
          eventHandlers={{ click: () => document.getElementById(`drop-${s.id}`)?.scrollIntoView({ behavior: "smooth" }) }}
        >
          <Tooltip direction="top" offset={[0, -14]}>
            {s.n}. {s.label}
          </Tooltip>
        </Marker>
      ))}
    </MapContainer>
  );
}
