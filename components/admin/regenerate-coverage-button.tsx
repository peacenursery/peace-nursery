"use client";

import { useTransition } from "react";
import { toast } from "sonner";
import { RefreshCw } from "lucide-react";
import { Button } from "@/components/ui/button";
import { regenerateZoneCoverage } from "@/lib/actions/inventory";

export function RegenerateCoverageButton({ zoneId }: { zoneId: string }) {
  const [pending, startTransition] = useTransition();

  return (
    <Button
      variant="outline"
      size="sm"
      disabled={pending}
      onClick={() =>
        startTransition(async () => {
          const result = await regenerateZoneCoverage(zoneId);
          if (result.ok) {
            toast.success(`Coverage regenerated — ${result.cells} cells`);
          } else {
            toast.error(result.error ?? "Could not regenerate coverage");
          }
        })
      }
    >
      <RefreshCw data-icon="inline-start" />
      {pending ? "Working…" : "Regenerate"}
    </Button>
  );
}
