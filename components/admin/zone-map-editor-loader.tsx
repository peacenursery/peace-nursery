"use client";

import dynamic from "next/dynamic";
import { Skeleton } from "@/components/ui/skeleton";

/** The area maths is a big download, so the editor loads only when it is opened. */
export const ZoneMapEditorLoader = dynamic(
  () => import("@/components/admin/zone-map-editor").then((m) => m.ZoneMapEditor),
  {
    ssr: false,
    loading: () => <Skeleton className="h-[28rem] w-full rounded-xl" />,
  }
);

export default ZoneMapEditorLoader;
