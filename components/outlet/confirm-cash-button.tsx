"use client";

import { useTransition } from "react";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { ButtonSpinner } from "@/components/ui/loaders";
import { confirmRiderCash } from "@/lib/actions/outlet-orders";
import { errorText } from "@/lib/user-error";

/** The manager counted a rider's cash in. */
export function ConfirmCashButton({ slug, riderId }: { slug: string; riderId: string }) {
  const [pending, startTransition] = useTransition();
  const router = useRouter();
  return (
    <Button
      className="h-11 md:h-8"
      disabled={pending}
      onClick={() =>
        startTransition(async () => {
          try {
            const count = await confirmRiderCash(slug, riderId);
            toast.success(`Cash from ${count} drop${count === 1 ? "" : "s"} confirmed`);
            router.refresh();
          } catch (error) {
            toast.error(errorText(error, "Could not save"));
          }
        })
      }
    >
      <ButtonSpinner pending={pending} />
      Cash received
    </Button>
  );
}
