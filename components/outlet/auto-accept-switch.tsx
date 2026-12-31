"use client";

import { useTransition } from "react";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import { Switch } from "@/components/ui/switch";
import { setOutletAutoAccept } from "@/lib/actions/outlet";
import { errorText } from "@/lib/user-error";

/** Accept every new order the moment it arrives (its stock is already held for it). */
export function AutoAcceptSwitch({ slug, on, disabled }: { slug: string; on: boolean; disabled?: boolean }) {
  const [pending, start] = useTransition();
  const router = useRouter();
  return (
    <label className="flex items-start gap-3 text-sm">
      <Switch
        checked={on}
        disabled={disabled || pending}
        aria-label="Accept new orders automatically"
        onCheckedChange={(next) =>
          start(async () => {
            try {
              await setOutletAutoAccept(slug, next);
              toast.success(next ? "New orders are accepted for you" : "You'll accept each new order yourself");
              router.refresh();
            } catch (error) {
              toast.error(errorText(error, "Could not change it"));
            }
          })
        }
      />
      <span>
        <span className="font-medium">Accept new orders automatically</span>
        <span className="block text-muted-foreground">
          Each order is routed to you only when you have its stock, so with this on it goes straight to &ldquo;To pack&rdquo;.
          Turn it off when you can&apos;t keep up; pause the shop when you&apos;re closed.
        </span>
      </span>
    </label>
  );
}
