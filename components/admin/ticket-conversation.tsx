"use client";

import { useEffect, useTransition } from "react";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import { Check, RotateCcw, UserCheck } from "lucide-react";
import { Button } from "@/components/ui/button";
import { ButtonSpinner } from "@/components/ui/loaders";
import { ConfirmDialog } from "@/components/shared/confirm-dialog";
import { ChatComposer, ChatMessages } from "@/components/shared/chat-thread";
import { useChatPhotos } from "@/components/shared/chat-attach";
import { assignTicket, markMyTicketSorted, sendTicketMessage, updateTicketStatus } from "@/lib/actions/support";
import { supportView, type SupportKind } from "@/lib/support";
import { useNudge } from "@/lib/use-nudge";
import { cn } from "@/lib/utils";
import { errorText } from "@/lib/user-error";

export type ConversationMessage = {
  id: string;
  body: string;
  isStaff: boolean;
  images: string[];
  createdAt: Date;
  readByUser: boolean;
  readByStaff: boolean;
};

/** New messages ring (useNudge); this only catches one that was missed. */
const POLL_MS = 30_000;

/** Phrases an agent writes many times a day. Tapping one fills the box. */
const STAFF_QUICK: Record<SupportKind, string[]> = {
  customer: ["Thanks, we're looking into this now.", "Could you share a photo of the plant or the package?", "Sorry about that. We'll make it right.", "This is sorted. Anything else we can help with?"],
  shop: ["Thanks, we're looking into this now.", "Which order is this about?", "This is sorted. Anything else?"],
  rider: ["We're calling the customer now.", "Please take it back to the shop.", "Could you send a photo?", "Thanks, you can carry on."],
};

/**
 * One support conversation: for a Peace Nursery agent (`side="staff"`), or for
 * the shop or delivery person who asked (`side="asker"`). The server decides
 * who may write as staff; "asker" only ever takes that away.
 */
export function TicketConversation({
  ticketId,
  status,
  messages,
  side,
  kind,
  otherLabel = "Peace Nursery",
  className,
}: {
  ticketId: string;
  status: string;
  messages: ConversationMessage[];
  side: "staff" | "asker";
  kind: SupportKind;
  /** Who's on the other end, over their messages. */
  otherLabel?: string;
  className?: string;
}) {
  const staff = side === "staff";
  const [pending, startTransition] = useTransition();
  const router = useRouter();
  const photos = useChatPhotos();

  useNudge("notification", () => router.refresh(), true, { initial: false });
  useEffect(() => {
    const timer = setInterval(() => {
      if (document.visibilityState === "visible") router.refresh();
    }, POLL_MS);
    return () => clearInterval(timer);
  }, [router]);

  function reply(body: string): Promise<boolean> {
    return new Promise((resolve) =>
      startTransition(async () => {
        try {
          await sendTicketMessage({ ticketId, body, images: photos.keys, ...(staff ? {} : { side: "asker" as const }) });
          photos.clear();
          router.refresh();
          resolve(true);
        } catch (error) {
          toast.error(errorText(error, "Could not send"));
          resolve(false);
        }
      })
    );
  }

  return (
    <div className={cn("flex min-h-0 flex-col", className)}>
      <ChatMessages
        className="min-h-0 flex-1"
        messages={messages.map((m) => {
          const mine = m.isStaff === staff;
          return {
            id: m.id,
            body: m.body,
            mine,
            sender: mine ? undefined : otherLabel,
            createdAt: m.createdAt,
            images: m.images,
            seen: mine ? (staff ? m.readByUser : m.readByStaff) : undefined,
          };
        })}
      />
      {!staff && supportView(status) === "waiting" && <SortedQuestion ticketId={ticketId} onDone={() => router.refresh()} />}
      <ChatComposer
        onSend={reply}
        pending={pending}
        leading={photos.button}
        above={photos.tray}
        placeholder={staff ? "Write a reply…" : "Write to Peace Nursery…"}
        quickReplies={staff ? STAFF_QUICK[kind] : undefined}
        quickFill
        closed={
          status === "CLOSED" &&
          (staff ? "This conversation is closed. Open it again to reply." : "This conversation is closed. Start a new one if you need more help.")
        }
      />
    </div>
  );
}

/** Under an answer: one tap says it's sorted, so nobody has to chase it. */
export function SortedQuestion({ ticketId, onDone }: { ticketId: string; onDone: () => void | Promise<void> }) {
  const [pending, startTransition] = useTransition();
  return (
    <div className="flex flex-wrap items-center justify-between gap-x-3 gap-y-2 border-t border-border bg-pn-green-50 px-4 py-2.5 text-sm">
      <span>Did that sort it? If not, just reply.</span>
      <Button
        type="button"
        variant="outline"
        className="h-11 rounded-xl bg-pn-ivory md:h-9"
        disabled={pending}
        aria-busy={pending}
        onClick={() =>
          startTransition(async () => {
            try {
              await markMyTicketSorted(ticketId);
              toast.success("Glad it's sorted");
              await onDone();
            } catch (error) {
              toast.error(errorText(error, "Could not save that"));
            }
          })
        }
      >
        <ButtonSpinner pending={pending}>
          <Check data-icon="inline-start" />
        </ButtonSpinner>
        Yes, sorted
      </Button>
    </div>
  );
}

/** What an agent does with a conversation besides replying. */
export function TicketActions({ ticketId, status, mine, me }: { ticketId: string; status: string; mine: boolean; me: string }) {
  const [pending, startTransition] = useTransition();
  const router = useRouter();
  const done = supportView(status) === "sorted";

  function run(work: () => Promise<unknown>, said: string) {
    startTransition(async () => {
      try {
        await work();
        toast.success(said);
        router.refresh();
      } catch (error) {
        toast.error(errorText(error, "Could not save that"));
      }
    });
  }
  const button = "h-11 rounded-xl md:h-9";

  if (done) {
    return (
      <div className="flex flex-wrap gap-2">
        <Button variant="outline" className={button} disabled={pending} onClick={() => run(() => updateTicketStatus(ticketId, "IN_PROGRESS"), "Open again")}>
          <RotateCcw data-icon="inline-start" />
          Open again
        </Button>
        {status !== "CLOSED" && (
          <ConfirmDialog
            trigger={
              <Button variant="ghost" className={button}>
                Close for good
              </Button>
            }
            title="Close this conversation?"
            confirm="Close it"
            cancel="Keep it open"
            onConfirm={async () => {
              await updateTicketStatus(ticketId, "CLOSED");
              router.refresh();
            }}
          >
            Nobody can reply after this. They can always start a new one.
          </ConfirmDialog>
        )}
      </div>
    );
  }
  return (
    <div className="flex flex-wrap gap-2">
      {!mine && (
        <Button variant="outline" className={button} disabled={pending} onClick={() => run(() => assignTicket(ticketId, me), "It's yours")}>
          <UserCheck data-icon="inline-start" />
          Take it
        </Button>
      )}
      <Button className={button} disabled={pending} onClick={() => run(() => updateTicketStatus(ticketId, "RESOLVED"), "Marked as sorted")}>
        <Check data-icon="inline-start" />
        Mark sorted
      </Button>
    </div>
  );
}
