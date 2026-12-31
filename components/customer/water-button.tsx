"use client";

import { useTransition } from "react";
import { useRouter } from "next/navigation";
import { Droplet } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { ButtonSpinner } from "@/components/ui/loaders";
import { logPlantCare } from "@/lib/actions/plants";
import { PLANT_CARE_ACTIONS } from "@/lib/constants";
import { errorText } from "@/lib/user-error";

export function WaterButton({ plantId, name }: { plantId: string; name: string }) {
  const [pending, startTransition] = useTransition();
  const router = useRouter();
  return (
    <Button
      size="lg"
      className="shrink-0 rounded-full"
      aria-label={`Mark ${name} as watered`}
      disabled={pending}
      aria-busy={pending}
      onClick={() =>
        startTransition(async () => {
          try {
            await logPlantCare({ plantId, action: PLANT_CARE_ACTIONS.WATERED });
            toast.success(`${name} watered`);
            router.refresh();
          } catch (error) {
            toast.error(errorText(error, "Couldn't save that. Try again."));
          }
        })
      }
    >
      {pending ? <ButtonSpinner pending /> : <Droplet data-icon="inline-start" aria-hidden />}
      Watered
    </Button>
  );
}
