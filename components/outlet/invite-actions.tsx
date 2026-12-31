"use client";

import { useTransition } from "react";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { ButtonSpinner } from "@/components/ui/loaders";
import { acceptOutletInvite, declineOutletInvite } from "@/lib/actions/outlet";
import { errorText } from "@/lib/user-error";

/** Accept or turn down an invite to an outlet's team. */
export function InviteActions({ inviteId }: { inviteId: string }) {
  const [pending, startTransition] = useTransition();
  const router = useRouter();

  return (
    <div className="flex gap-2">
      <Button
        size="lg"
        disabled={pending}
        onClick={() =>
          startTransition(async () => {
            try {
              const { slug } = await acceptOutletInvite(inviteId);
              router.push(`/outlet/${slug}`);
            } catch (error) {
              toast.error(errorText(error, "Could not accept the invite"));
            }
          })
        }
      >
        <ButtonSpinner pending={pending} />
        Join
      </Button>
      <Button
        size="lg"
        variant="ghost"
        disabled={pending}
        onClick={() =>
          startTransition(async () => {
            await declineOutletInvite(inviteId);
            router.refresh();
          })
        }
      >
        Decline
      </Button>
    </div>
  );
}
