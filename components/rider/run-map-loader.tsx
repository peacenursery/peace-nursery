"use client";

import dynamic from "next/dynamic";
import { Skeleton } from "@/components/ui/skeleton";

export type RunStop = { id: string; n: number; lat: number; lng: number; label: string; onTheWay: boolean; href?: string };

// Leaflet needs `window`, so the map loads in the browser only.
export const RunMap = dynamic(() => import("@/components/rider/run-map").then((m) => m.RunMap), {
  ssr: false,
  loading: () => <Skeleton className="h-64 w-full rounded-none" />,
});
