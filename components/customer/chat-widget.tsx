"use client";

import { useState, useEffect, useRef, useTransition } from "react";
import { MessageCircle, X, Send, Paperclip } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Badge } from "@/components/ui/badge";
import { ImageUpload } from "@/components/customer/image-upload";
import { PrivateImageGallery } from "@/components/customer/private-image-gallery";
import { MEDIA_FOLDERS, supportTopic } from "@/lib/constants";
import { createSupabaseBrowserClient } from "@/lib/supabase/client";
import {
  createTicket,
  getMyTickets,
  sendTicketMessage,
} from "@/lib/actions/support";

type Message = {
  id: string;
  body: string;
  isStaff: boolean;
  images: string[];
  createdAt: Date;
};

type Ticket = {
  id: string;
  subject: string;
  status: string;
  messages: Message[];
};

/**
 * Floating support chat.
 *
 * Every read and write goes through server actions, which are the only place
 * authorisation exists. Live updates come from the customer's private
 * Supabase Realtime channel: when staff reply or change the ticket's status
 * the server rings it (lib/realtime.ts) and the widget refetches. The ring
 * carries no message data, so the channel is a doorbell, not a data path.
 */

export function ChatWidget({
  userId,
  unreadCount,
}: {
  userId: string;
  unreadCount: number;
}) {
  const [open, setOpen] = useState(false);
  const [tickets, setTickets] = useState<Ticket[]>([]);
  const [activeId, setActiveId] = useState<string | null>(null);
  const [draft, setDraft] = useState("");
  const [subject, setSubject] = useState("");
  const [error, setError] = useState<string | null>(null);
  // Storage keys for the pending message's attachments. The uploader is
  // revealed on demand rather than always shown — a chat box is small, and
  // most messages carry no photo.
  const [attachments, setAttachments] = useState<string[]>([]);
  const [showAttach, setShowAttach] = useState(false);
  const [pending, startTransition] = useTransition();
  const scrollRef = useRef<HTMLDivElement>(null);

  const active = tickets.find((t) => t.id === activeId) ?? null;

  async function refresh() {
    const mine = (await getMyTickets()) as unknown as Ticket[];
    setTickets(mine);
    if (!activeId && mine.length > 0) setActiveId(mine[0].id);
  }

  // Subscribe while the panel is open. The first load happens in the open
  // handler below (a user action, not a render effect); SUBSCRIBED refetches
  // again to cover anything that landed while the socket was connecting or
  // reconnecting, since a broadcast sent then is gone, not queued.
  useEffect(() => {
    if (!open) return;
    const supabase = createSupabaseBrowserClient();
    const channel = supabase
      .channel(supportTopic(userId), { config: { private: true } })
      .on("broadcast", { event: "changed" }, () => void refresh())
      .subscribe((status) => {
        if (status === "SUBSCRIBED") void refresh();
      });
    return () => {
      void supabase.removeChannel(channel);
    };
    // refresh reads activeId only to pick a default; listing it would
    // resubscribe on every message.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open, userId]);

  useEffect(() => {
    scrollRef.current?.scrollTo({ top: scrollRef.current.scrollHeight });
  }, [active?.messages.length]);

  function submit() {
    setError(null);
    const body = draft.trim();
    if (!body) return;

    startTransition(async () => {
      try {
        if (active) {
          await sendTicketMessage({ ticketId: active.id, body, images: attachments });
        } else {
          const created = await createTicket({
            subject: subject.trim() || body.slice(0, 60),
            message: body,
            images: attachments,
          });
          setActiveId(created.id);
          setSubject("");
        }
        setDraft("");
        setAttachments([]);
        setShowAttach(false);
        await refresh();
      } catch (e) {
        setError(e instanceof Error ? e.message : "Could not send");
      }
    });
  }

  if (!open) {
    return (
      <button
        type="button"
        onClick={() => {
          setOpen(true);
          void refresh();
        }}
        className="fixed right-4 bottom-[calc(var(--pn-mobile-nav-height)+1rem)] z-50 flex size-12 md:bottom-4 items-center justify-center rounded-full bg-primary text-primary-foreground shadow-lg transition-transform hover:scale-105"
        aria-label={
          unreadCount > 0
            ? `Support chat, ${unreadCount} unread`
            : "Open support chat"
        }
      >
        <MessageCircle className="size-5" aria-hidden />
        {unreadCount > 0 && (
          <Badge className="absolute -top-1 -right-1 flex size-5 items-center justify-center p-0 text-[10px]">
            {unreadCount > 9 ? "9+" : unreadCount}
          </Badge>
        )}
      </button>
    );
  }

  return (
    <div className="fixed right-4 bottom-[calc(var(--pn-mobile-nav-height)+1rem)] z-50 flex h-[28rem] w-[22rem] max-w-[calc(100vw-2rem)] md:bottom-4 flex-col overflow-hidden rounded-inset border bg-card shadow-xl">
      <div className="flex items-center justify-between border-b px-3 py-2">
        <div>
          <p className="text-sm font-medium">Help & support</p>
          <p className="text-xs text-muted-foreground">
            {active ? active.subject : "We usually reply within a few hours"}
          </p>
        </div>
        <Button variant="ghost" size="icon-sm" onClick={() => setOpen(false)}>
          <X />
          <span className="sr-only">Close chat</span>
        </Button>
      </div>

      {tickets.length > 1 && (
        <div className="flex gap-1 overflow-x-auto border-b px-2 py-1.5">
          {tickets.map((t) => (
            <button
              key={t.id}
              type="button"
              onClick={() => setActiveId(t.id)}
              className={
                t.id === activeId
                  ? "shrink-0 rounded-lg bg-primary px-2 py-1 text-xs text-primary-foreground"
                  : "shrink-0 rounded-lg px-2 py-1 text-xs text-muted-foreground hover:bg-muted"
              }
            >
              {t.subject.slice(0, 18)}
            </button>
          ))}
        </div>
      )}

      <div ref={scrollRef} className="flex-1 space-y-2 overflow-y-auto p-3">
        {!active && (
          <p className="text-sm text-muted-foreground">
            Tell us what you need help with and we&apos;ll pick it up from here.
          </p>
        )}
        {active?.messages.map((m) => (
          <div
            key={m.id}
            className={m.isStaff ? "flex justify-start" : "flex justify-end"}
          >
            <div
              className={
                m.isStaff
                  ? "max-w-[80%] rounded-lg bg-muted px-3 py-2 text-sm"
                  : "max-w-[80%] rounded-lg bg-primary px-3 py-2 text-sm text-primary-foreground"
              }
            >
              <span className="sr-only">
                {m.isStaff ? "Support said: " : "You said: "}
              </span>
              {m.body}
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
        ))}
      </div>

      {error && <p className="px-3 pb-1 text-sm text-destructive">{error}</p>}

      <div className="border-t p-2">
        {!active && (
          <Input
            placeholder="Subject (optional)"
            value={subject}
            onChange={(e) => setSubject(e.target.value)}
            className="mb-2"
            aria-label="Subject"
          />
        )}
        {showAttach && (
          <div className="mb-2">
            <ImageUpload
              folder={MEDIA_FOLDERS.SUPPORT}
              value={attachments}
              onChange={setAttachments}
              max={3}
              label="Add a photo"
              hint="A photo of the plant or the package helps us help you"
            />
          </div>
        )}
        <div className="flex gap-2">
          <Button
            type="button"
            variant="outline"
            size={attachments.length > 0 ? "sm" : "icon"}
            onClick={() => setShowAttach((v) => !v)}
            aria-label={
              attachments.length > 0
                ? `${attachments.length} photo${attachments.length === 1 ? "" : "s"} attached — ${showAttach ? "hide" : "show"} attachments`
                : "Attach a photo"
            }
            aria-expanded={showAttach}
          >
            <Paperclip />
            {/* The count stays visible when the uploader is collapsed, so a
                photo can't be sent or forgotten without the sender seeing it. */}
            {attachments.length > 0 && (
              <span className="text-xs tabular-nums">{attachments.length}</span>
            )}
          </Button>
          <Input
            placeholder="Type a message…"
            value={draft}
            onChange={(e) => setDraft(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === "Enter" && !e.shiftKey && !pending) {
                e.preventDefault();
                submit();
              }
            }}
            aria-label="Message"
          />
          <Button onClick={submit} disabled={pending || !draft.trim()} size="icon">
            <Send />
            <span className="sr-only">Send</span>
          </Button>
        </div>
      </div>
    </div>
  );
}
