"use client";

import { useState, useEffect, useRef, useTransition } from "react";
import { MessageCircle, X, Send } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Badge } from "@/components/ui/badge";
import {
  createTicket,
  getMyTickets,
  sendTicketMessage,
} from "@/lib/actions/support";

type Message = {
  id: string;
  body: string;
  isStaff: boolean;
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
 * authorisation exists — Firestore cannot identify our NextAuth users without
 * a service account, so it is not trusted for access control (see
 * lib/firebase.ts). Live updates come from a poll while the panel is open,
 * which at this volume is cheaper to reason about than a realtime mirror we
 * cannot yet secure per user.
 */
const POLL_MS = 8000;

export function ChatWidget({ unreadCount }: { unreadCount: number }) {
  const [open, setOpen] = useState(false);
  const [tickets, setTickets] = useState<Ticket[]>([]);
  const [activeId, setActiveId] = useState<string | null>(null);
  const [draft, setDraft] = useState("");
  const [subject, setSubject] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [pending, startTransition] = useTransition();
  const scrollRef = useRef<HTMLDivElement>(null);

  const active = tickets.find((t) => t.id === activeId) ?? null;

  async function refresh() {
    const mine = (await getMyTickets()) as unknown as Ticket[];
    setTickets(mine);
    if (!activeId && mine.length > 0) setActiveId(mine[0].id);
  }

  // The effect only sets up the poll — the first load happens in the open
  // handler below, because that is a user action rather than a render effect.
  // Fetching here too would call setState from the effect body and force a
  // second render on every open.
  useEffect(() => {
    if (!open) return;
    const timer = setInterval(() => void refresh(), POLL_MS);
    return () => clearInterval(timer);
    // refresh reads activeId only to pick a default; listing it would restart
    // the poll on every message.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open]);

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
          await sendTicketMessage({ ticketId: active.id, body });
        } else {
          const created = await createTicket({
            subject: subject.trim() || body.slice(0, 60),
            message: body,
          });
          setActiveId(created.id);
          setSubject("");
        }
        setDraft("");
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
        className="fixed right-4 bottom-4 z-50 flex size-12 items-center justify-center rounded-full bg-primary text-primary-foreground shadow-lg transition-transform hover:scale-105"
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
    <div className="fixed right-4 bottom-4 z-50 flex h-[28rem] w-[22rem] flex-col overflow-hidden rounded-xl border bg-card shadow-xl">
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
                  ? "shrink-0 rounded-md bg-primary px-2 py-1 text-xs text-primary-foreground"
                  : "shrink-0 rounded-md px-2 py-1 text-xs text-muted-foreground hover:bg-muted"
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
        <div className="flex gap-2">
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
