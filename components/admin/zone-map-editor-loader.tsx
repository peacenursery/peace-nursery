"use client";

import dynamic from "next/dynamic";
import { Skeleton } from "@/components/ui/skeleton";

/**
 * Leaflet reaches for `window` at module scope, so the editor cannot be
 * server-rendered. This loader is the client boundary that defers it —
 * `ssr: false` is only permitted inside a client component.
 */
export const ZoneMapEditorLoader = dynamic(
  () => import("@/components/admin/zone-map-editor").then((m) => m.ZoneMapEditor),
  {
    ssr: false,
    loading: () => <Skeleton className="h-[28rem] w-full rounded-xl" />,
  }
);

export default ZoneMapEditorLoader;
