"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import { Send } from "lucide-react";
import { Button } from "@/components/ui/button";
import { ButtonSpinner } from "@/components/ui/loaders";
import { Textarea } from "@/components/ui/textarea";
import {
  Select,
  SelectTrigger,
  SelectValue,
  SelectContent,
  SelectItem,
} from "@/components/ui/select";
import { sendTicketMessage, updateTicketStatus } from "@/lib/actions/support";
import { TICKET_STATUSES } from "@/lib/constants";
import { PrivateImageGallery } from "@/components/customer/private-image-gallery";

export type ConversationMessage = {
  id: string;
  body: string;
  isStaff: boolean;
  images: string[];
  createdAt: Date;
};

/**
 * One support conversation. Posting derives `isStaff` on the server from
 * the caller's role — the client never asserts it, so a customer replaying
 * this action cannot post as staff.
 *
 * `side="staff"` (default) is the agent's view with the status control;
 * `side="outlet"` is an outlet team writing to Peace Nursery.
 */
export function TicketConversation({
  ticketId,
  status,
  messages,
  side = "staff",
  otherLabel = "Customer",
}: {
  ticketId: string;
  status: string;
  messages: ConversationMessage[];
  side?: "staff" | "outlet";
  /** What the staff view calls the other party. */
  otherLabel?: string;
}) {
  const staff = side === "staff";
  const [draft, setDraft] = useState("");
  const [pending, startTransition] = useTransition();
  const router = useRouter();

  function reply() {
    const body = draft.trim();
    if (!body) return;

    startTransition(async () => {
      try {
        await sendTicketMessage({ ticketId, body });
        setDraft("");
        router.refresh();
      } catch (error) {
        toast.error(error instanceof Error ? error.message : "Could not send");
      }
    });
  }

  return (
    <div className="space-y-4">
      {staff && (
      <div className="flex items-center gap-2">
        <span className="text-sm text-muted-foreground">Status</span>
        <Select
          value={status}
          onValueChange={(v) =>
            v &&
            startTransition(async () => {
              try {
                await updateTicketStatus(ticketId, v);
                toast.success("Status updated");
                router.refresh();
              } catch (error) {
                toast.error(
                  error instanceof Error ? error.message : "Could not update"
                );
              }
            })
          }
        >
          <SelectTrigger className="w-56">
            <SelectValue />
          </SelectTrigger>
          <SelectContent>
            {TICKET_STATUSES.map((s) => (
              <SelectItem key={s} value={s}>
                {s.replace(/_/g, " ").toLowerCase()}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
      </div>
      )}

      <div className="max-h-[26rem] space-y-3 overflow-y-auto rounded-lg border p-4">
        {messages.length === 0 && (
          <p className="text-sm text-muted-foreground">No messages yet.</p>
        )}
        {messages.map((m) => {
          const mine = m.isStaff === staff;
          return (
          <div
            key={m.id}
            className={mine ? "flex justify-end" : "flex justify-start"}
          >
            <div
              className={
                mine
                  ? "max-w-[75%] rounded-lg bg-primary px-3 py-2 text-sm text-primary-foreground"
                  : "max-w-[75%] rounded-lg bg-muted px-3 py-2 text-sm"
              }
            >
              <p className="mb-0.5 text-xs opacity-80">
                {mine ? "You" : staff ? otherLabel : "Peace Nursery"} ·{" "}
                {new Date(m.createdAt).toLocaleString("en-IN", {
                  dateStyle: "short",
                  timeStyle: "short",
                })}
              </p>
              {m.body}
              {/* An agent judging a damage claim needs the photo in the
                  thread, not on another screen. Keys are signed at view time. */}
              {m.images?.length > 0 && (
                <div className="mt-1.5">
                  <PrivateImageGallery
                    keys={m.images}
                    alt="Chat attachment"
                    size={64}
                  />
                </div>
              )}
            </div>
          </div>
          );
        })}
      </div>

      {status === "CLOSED" && !staff ? (
        <p className="text-sm text-muted-foreground">This conversation is closed. Start a new one if you need more help.</p>
      ) : (
      <div className="flex gap-2">
        <Textarea
          value={draft}
          onChange={(e) => setDraft(e.target.value)}
          placeholder="Write a reply…"
          rows={3}
          aria-label="Reply"
        />
        <Button
          onClick={reply}
          disabled={pending || !draft.trim()}
          aria-busy={pending}
        >
          <ButtonSpinner pending={pending}>
            <Send data-icon="inline-start" />
          </ButtonSpinner>
          {pending ? "Sending…" : "Send"}
        </Button>
      </div>
      )}
    </div>
  );
}
