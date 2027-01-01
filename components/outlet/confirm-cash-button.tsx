"use client";

import { useRouter } from "next/navigation";
import { toast } from "sonner";
import { ConfirmDialog } from "@/components/shared/confirm-dialog";
import { Button } from "@/components/ui/button";
import { confirmRiderCash } from "@/lib/actions/outlet-orders";

/** The manager counted a rider's cash in. */
export function ConfirmCashButton({ slug, riderId, name, amount, className = "h-11 md:h-8" }: { slug: string; riderId: string; name: string; amount: number; className?: string }) {
  const router = useRouter();
  const cash = `₹${amount.toLocaleString("en-IN")}`;
  return (
    <ConfirmDialog
      trigger={<Button className={className}>Count and confirm {cash}</Button>}
      title={`Got ${cash} from ${name}?`}
      confirm={`Yes, I have ${cash}`}
      cancel="Not yet"
      onConfirm={async () => {
        await confirmRiderCash(slug, riderId, amount);
        toast.success(`${cash} from ${name} confirmed`);
        router.refresh();
      }}
    >
      Count it first. After this it&apos;s no longer theirs to hand in, and you can&apos;t undo it.
    </ConfirmDialog>
  );
}
