"use client";

import { useEffect, useTransition } from "react";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import {
  Select,
  SelectTrigger,
  SelectValue,
  SelectContent,
  SelectItem,
} from "@/components/ui/select";
import { ChatComposer, ChatMessages } from "@/components/shared/chat-thread";
import { sendTicketMessage, updateTicketStatus } from "@/lib/actions/support";
import { TICKET_STATUSES } from "@/lib/constants";
import { humaniseStatus } from "@/components/shared/status-pill";
import { cn } from "@/lib/utils";

export type ConversationMessage = {
  id: string;
  body: string;
  isStaff: boolean;
  images: string[];
  createdAt: Date;
  readByUser: boolean;
  readByStaff: boolean;
};

const statusLabel = (s: string) =>
  s === "WAITING_CUSTOMER" ? "Waiting on customer" : humaniseStatus(s);

/** How often an open conversation re-reads the server while the tab is visible. */
const POLL_MS = 10_000;

/** Phrases an agent sends many times a day. */
const STAFF_QUICK = [
  "Thanks, we're looking into this now.",
  "Could you share a photo of the plant or the package?",
  "This is sorted. Anything else we can help with?",
];

/**
 * One support conversation, for a Peace Nursery agent (`side="staff"`,
 * with the status control) or an outlet team writing to Peace Nursery
 * (`side="outlet"`). Posting derives `isStaff` on the server from the
 * caller's role — the client never asserts it, so a customer replaying this
 * action cannot post as staff.
 *
 * Staff and outlet screens have no realtime channel of their own, so the
 * page re-reads itself every POLL_MS while visible.
 * ponytail: polling; a per-ticket broadcast channel if agents need instant.
 */
export function TicketConversation({
  ticketId,
  status,
  messages,
  side = "staff",
  otherLabel = "Customer",
  statusControl = true,
  className,
  messagesClassName,
}: {
  ticketId: string;
  status: string;
  messages: ConversationMessage[];
  side?: "staff" | "outlet";
  /** What the staff view calls the other party. */
  otherLabel?: string;
  /** Staff only: the status picker above the thread; off when the page shows it elsewhere. */
  statusControl?: boolean;
  className?: string;
  messagesClassName?: string;
}) {
  const staff = side === "staff";
  const [pending, startTransition] = useTransition();
  const router = useRouter();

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
          await sendTicketMessage({ ticketId, body });
          router.refresh();
          resolve(true);
        } catch (error) {
          toast.error(error instanceof Error ? error.message : "Could not send");
          resolve(false);
        }
      })
    );
  }

  return (
    <div className={cn("overflow-hidden rounded-lg border border-border", className)}>
      {staff && statusControl && (
        <div className="flex flex-wrap items-center gap-2 border-b border-border bg-muted/40 px-5 py-2.5">
          <span className="text-sm text-muted-foreground">Status</span>
          <TicketStatusSelect ticketId={ticketId} status={status} className="w-56 bg-background" />
        </div>
      )}

      <ChatMessages
        className={cn("h-[28rem] bg-background", messagesClassName)}
        messages={messages.map((m) => {
          const mine = m.isStaff === staff;
          return {
            id: m.id,
            body: m.body,
            mine,
            sender: mine ? undefined : staff ? otherLabel : "Peace Nursery",
            createdAt: m.createdAt,
            images: m.images,
            // Read by the other side: the customer/outlet for staff, staff for an outlet.
            seen: mine ? (staff ? m.readByUser : m.readByStaff) : undefined,
          };
        })}
      />

      <ChatComposer
        onSend={reply}
        pending={pending}
        placeholder={staff ? `Reply to ${otherLabel}…` : "Write to Peace Nursery…"}
        quickReplies={staff && status !== "CLOSED" ? STAFF_QUICK : undefined}
        closed={
          status === "CLOSED" &&
          (staff
            ? "This conversation is closed. Change the status to reply."
            : "This conversation is closed. Start a new one if you need more help.")
        }
      />
    </div>
  );
}

/** The ticket's status, for staff; saving refreshes the page. */
export function TicketStatusSelect({ ticketId, status, className }: { ticketId: string; status: string; className?: string }) {
  const [pending, startTransition] = useTransition();
  const router = useRouter();
  return (
    <Select
      items={Object.fromEntries(TICKET_STATUSES.map((s) => [s, statusLabel(s)]))}
      value={status}
      disabled={pending}
      onValueChange={(v) =>
        v &&
        startTransition(async () => {
          try {
            await updateTicketStatus(ticketId, v);
            toast.success("Status updated");
            router.refresh();
          } catch (error) {
            toast.error(error instanceof Error ? error.message : "Could not update");
          }
        })
      }
    >
      <SelectTrigger size="sm" aria-label="Status" aria-busy={pending} className={className}>
        <SelectValue />
      </SelectTrigger>
      <SelectContent>
        {TICKET_STATUSES.map((s) => (
          <SelectItem key={s} value={s}>
            {statusLabel(s)}
          </SelectItem>
        ))}
      </SelectContent>
    </Select>
  );
}
