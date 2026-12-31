"use client";

import { useTransition } from "react";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import { Bike } from "lucide-react";
import { ButtonSpinner } from "@/components/ui/loaders";
import { startRiderDelivery } from "@/lib/actions/rider";
import { errorText } from "@/lib/user-error";

/** "Picked up" straight from the Today card: one tap, no detail page. */
export function StartDropButton({ deliveryId, className }: { deliveryId: string; className?: string }) {
  const [pending, start] = useTransition();
  const router = useRouter();
  return (
    <button
      type="button"
      className={className}
      disabled={pending}
      onClick={() =>
        start(async () => {
          try {
            await startRiderDelivery(deliveryId);
            toast.success("On the way");
            router.refresh();
          } catch (error) {
            toast.error(errorText(error, "Could not start it"));
          }
        })
      }
    >
      {pending ? <ButtonSpinner pending /> : <Bike className="size-4" aria-hidden />}
      Picked up
    </button>
  );
}
