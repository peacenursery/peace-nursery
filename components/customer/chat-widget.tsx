"use client";

import { useEffect, useState, useTransition } from "react";
import { useSearchParams } from "next/navigation";
import { ChevronLeft, MessageCircle, Package, Paperclip, Plus, X } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { ImageUpload } from "@/components/customer/image-upload";
import { ChatComposer, ChatMessages } from "@/components/shared/chat-thread";
import { MEDIA_FOLDERS } from "@/lib/constants";
import { useNudge } from "@/lib/use-nudge";
import { createTicket, getMyTickets, getTicket, sendTicketMessage } from "@/lib/actions/support";
import { cn } from "@/lib/utils";
import { errorText } from "@/lib/user-error";

type Ticket = Awaited<ReturnType<typeof getMyTickets>>[number];

/**
 * What the panel shows: the list of conversations, one conversation, or a
 * new one — general, or about an order (`orderId`).
 */
type View = { kind: "list" } | { kind: "thread"; id: string } | { kind: "new"; orderId?: string };

const unreadIn = (t: Ticket) => t.messages.filter((m) => m.isStaff && !m.readByUser).length;
const isOpen = (t: Ticket) => t.status !== "CLOSED";
const ago = new Intl.RelativeTimeFormat("en-IN", { numeric: "auto" });

function when(d: Date): string {
  const minutes = Math.round((new Date(d).getTime() - Date.now()) / 60_000);
  if (minutes > -60) return ago.format(minutes, "minute");
  if (minutes > -60 * 24) return ago.format(Math.round(minutes / 60), "hour");
  return new Date(d).toLocaleDateString("en-IN", { day: "numeric", month: "short" });
}

const STATUS_LABEL: Record<string, string> = {
  WAITING_CUSTOMER: "Replied",
  RESOLVED: "Resolved",
  CLOSED: "Closed",
};

/**
 * Floating support chat: every conversation a customer has with Peace
 * Nursery, general or about one order.
 *
 * Opens itself from `?chat=<ticketId>` (notification links) or
 * `?chat=order:<orderId>` (the order page's "Chat with support"), which picks
 * that order's open conversation or starts one.
 *
 * Every read and write goes through server actions, which are the only place
 * authorisation exists. Live updates come from the customer's realtime
 * stream (lib/use-nudge.ts): when staff reply or change a ticket the server
 * rings it (lib/realtime.ts) and the widget refetches. The ring carries no
 * message data, so the stream is a doorbell, not a data path.
 */
// `userId` stays in the props for callers; realtime keys on the session now.
export function ChatWidget({ unreadCount }: { userId?: string; unreadCount: number }) {
  const [open, setOpen] = useState(false);
  const [tickets, setTickets] = useState<Ticket[] | null>(null);
  const [view, setView] = useState<View>({ kind: "list" });
  const [subject, setSubject] = useState("");
  const [error, setError] = useState<string | null>(null);
  // Storage keys for the pending message's attachments, revealed on demand.
  const [attachments, setAttachments] = useState<string[]>([]);
  const [showAttach, setShowAttach] = useState(false);
  const [pending, startTransition] = useTransition();
  const chatParam = useSearchParams().get("chat");

  const active = view.kind === "thread" ? (tickets?.find((t) => t.id === view.id) ?? null) : null;
  const badge = tickets ? tickets.reduce((n, t) => n + unreadIn(t), 0) : unreadCount;

  /** Reading a thread marks staff replies read (getTicket does that). */
  async function markRead(ticket: Ticket | undefined) {
    if (!ticket || unreadIn(ticket) === 0) return;
    await getTicket(ticket.id);
    setTickets((ts) =>
      ts?.map((t) =>
        t.id === ticket.id ? { ...t, messages: t.messages.map((m) => ({ ...m, readByUser: true })) } : t
      ) ?? ts
    );
  }

  async function load(): Promise<Ticket[]> {
    const mine = await getMyTickets();
    setTickets(mine);
    return mine;
  }

  function closePanel() {
    setOpen(false);
    // Drop `?chat=`, or the same link could not open it a second time.
    const url = new URL(window.location.href);
    if (url.searchParams.has("chat")) {
      url.searchParams.delete("chat");
      window.history.replaceState(null, "", url);
    }
  }

  function openPanel(next?: View) {
    setOpen(true);
    setError(null);
    void load().then((mine) => {
      const target = next ?? (mine.length === 0 ? { kind: "new" as const } : { kind: "list" as const });
      setView(target);
      if (target.kind === "thread") void markRead(mine.find((t) => t.id === target.id));
    });
  }

  // Deep links. The state changes happen once the tickets arrive, so the
  // effect body itself only starts the fetch.
  useEffect(() => {
    if (!chatParam) return;
    let cancelled = false;
    void getMyTickets().then((mine) => {
      if (cancelled) return;
      setTickets(mine);
      let target: View = mine.length === 0 ? { kind: "new" } : { kind: "list" };
      if (chatParam.startsWith("order:")) {
        const orderId = chatParam.slice("order:".length);
        const existing = mine.find((t) => t.orderId === orderId && isOpen(t));
        target = existing ? { kind: "thread", id: existing.id } : { kind: "new", orderId };
      } else if (mine.some((t) => t.id === chatParam)) {
        target = { kind: "thread", id: chatParam };
      }
      setView(target);
      setOpen(true);
      if (target.kind === "thread") void markRead(mine.find((t) => t.id === target.id));
    });
    return () => {
      cancelled = true;
    };
  }, [chatParam]);

  // Live while the panel is open. Each (re)connect refetches too, covering
  // anything that landed while the stream was down.
  const activeId = active?.id;
  useNudge(
    "support",
    () =>
      void getMyTickets().then((mine) => {
        setTickets(mine);
        if (activeId) void markRead(mine.find((t) => t.id === activeId));
      }),
    open
  );

  const [tucked, setTucked] = useState(false);

  function send(body: string): Promise<boolean> {
    setError(null);
    return new Promise((resolve) =>
      startTransition(async () => {
        try {
          if (active) {
            await sendTicketMessage({ ticketId: active.id, body, images: attachments });
          } else if (view.kind === "new") {
            const created = await createTicket({
              subject: view.orderId ? undefined : subject.trim() || body.slice(0, 60),
              message: body,
              orderId: view.orderId,
              images: attachments,
            });
            setSubject("");
            setView({ kind: "thread", id: created.id });
          }
          setAttachments([]);
          setShowAttach(false);
          await load();
          resolve(true);
        } catch (e) {
          setError(errorText(e, "Could not send"));
          resolve(false);
        }
      })
    );
  }

  // On phones it slides away while reading down the page, so it never sits on
  // a price or a button, and comes back on the way up.
  useEffect(() => {
    let last = window.scrollY;
    const onScroll = () => {
      const y = window.scrollY;
      if (Math.abs(y - last) < 12) return;
      setTucked(y > last && y > 80);
      last = y;
    };
    window.addEventListener("scroll", onScroll, { passive: true });
    return () => window.removeEventListener("scroll", onScroll);
  }, []);

  if (!open) {
    return (
      <button
        type="button"
        onClick={() => openPanel()}
        className={`fixed right-4 bottom-[calc(var(--pn-mobile-nav-height)+var(--pn-buy-bar-height,0px)+1rem)] z-50 flex size-12 items-center justify-center rounded-full bg-primary text-primary-foreground shadow-lg transition-transform hover:scale-105 focus-visible:translate-y-0 md:bottom-4 md:translate-y-0 ${tucked ? "translate-y-48" : ""}`}
        aria-label={badge > 0 ? `Support chat, ${badge} unread` : "Open support chat"}
      >
        <MessageCircle className="size-5" aria-hidden />
        {badge > 0 && (
          <span className="absolute -top-1 -right-1 flex size-5 items-center justify-center rounded-full bg-pn-marigold text-[10px] font-semibold text-pn-charcoal">
            {badge > 9 ? "9+" : badge}
          </span>
        )}
      </button>
    );
  }

  const title =
    view.kind === "thread" && active
      ? active.subject
      : view.kind === "new"
        ? view.orderId
          ? "About your order"
          : "New conversation"
        : "Help & support";
  const subtitle =
    view.kind === "thread" && active
      ? (STATUS_LABEL[active.status] ?? "Open")
      : view.kind === "new"
        ? "We usually reply within a few hours"
        : "Questions about an order, a plant or anything else";

  const attach = (
    <Button
      type="button"
      variant="ghost"
      size="icon"
      className="relative size-10 shrink-0 rounded-full"
      onClick={() => setShowAttach((v) => !v)}
      aria-label={
        attachments.length > 0
          ? `${attachments.length} photo${attachments.length === 1 ? "" : "s"} attached — ${showAttach ? "hide" : "show"} attachments`
          : "Attach a photo"
      }
      aria-expanded={showAttach}
    >
      <Paperclip />
      {/* The count stays visible when the tray is collapsed, so a photo can't
          be sent or forgotten without the sender seeing it. */}
      {attachments.length > 0 && (
        <span
          aria-hidden
          className="absolute -top-0.5 -right-0.5 flex size-4 items-center justify-center rounded-full bg-pn-green-700 text-[10px] font-semibold text-pn-neutral-0 tabular-nums"
        >
          {attachments.length}
        </span>
      )}
    </Button>
  );
  const tray = showAttach && (
    <ImageUpload
      folder={MEDIA_FOLDERS.SUPPORT}
      value={attachments}
      onChange={setAttachments}
      max={3}
      label="Add a photo"
      hint="A photo of the plant or the package helps us help you"
    />
  );

  return (
    <div
      role="dialog"
      aria-label="Support chat"
      className="fixed inset-0 z-50 flex flex-col overflow-hidden bg-card sm:inset-auto sm:right-4 sm:bottom-4 sm:h-[36rem] sm:max-h-[calc(100dvh-2rem)] sm:w-[24rem] sm:rounded-card sm:border sm:shadow-xl"
    >
      <header className="flex items-center gap-2 bg-pn-forest-pine px-3 py-3 text-pn-neutral-0">
        {view.kind !== "list" && (tickets?.length ?? 0) > 0 && (
          <Button
            variant="ghost"
            size="icon-sm"
            className="text-pn-neutral-0 hover:bg-pn-neutral-0/10 hover:text-pn-neutral-0"
            onClick={() => {
              setView({ kind: "list" });
              setError(null);
            }}
          >
            <ChevronLeft />
            <span className="sr-only">All conversations</span>
          </Button>
        )}
        <div className="min-w-0 flex-1 px-1">
          <p className="truncate text-sm font-semibold">{title}</p>
          <p className="truncate text-xs opacity-75">{subtitle}</p>
        </div>
        <Button
          variant="ghost"
          size="icon-sm"
          className="text-pn-neutral-0 hover:bg-pn-neutral-0/10 hover:text-pn-neutral-0"
          onClick={closePanel}
        >
          <X />
          <span className="sr-only">Close chat</span>
        </Button>
      </header>

      {view.kind === "list" && (
        <div className="flex min-h-0 flex-1 flex-col">
          <div className="p-3">
            <Button className="w-full" onClick={() => setView({ kind: "new" })}>
              <Plus data-icon="inline-start" />
              New conversation
            </Button>
          </div>
          {tickets === null ? (
            <p className="p-6 text-center text-sm text-muted-foreground">Loading…</p>
          ) : (
            <ul className="min-h-0 flex-1 divide-y divide-border overflow-y-auto border-t border-border">
              {tickets.map((t) => {
                const last = t.messages.at(-1);
                const unread = unreadIn(t);
                return (
                  <li key={t.id}>
                    <button
                      type="button"
                      onClick={() => {
                        setView({ kind: "thread", id: t.id });
                        void markRead(t);
                      }}
                      className="flex w-full items-start gap-3 px-4 py-3 text-left transition-colors hover:bg-muted/60"
                    >
                      <span
                        className={cn(
                          "mt-0.5 flex size-9 shrink-0 items-center justify-center rounded-full",
                          t.orderId ? "bg-pn-sage-100 text-pn-green-700" : "bg-muted text-muted-foreground"
                        )}
                        aria-hidden
                      >
                        {t.orderId ? <Package className="size-4" /> : <MessageCircle className="size-4" />}
                      </span>
                      <span className="min-w-0 flex-1">
                        <span className="flex items-baseline justify-between gap-2">
                          <span className={cn("truncate text-sm", unread > 0 ? "font-semibold" : "font-medium")}>
                            {t.subject}
                          </span>
                          <span className="shrink-0 text-[11px] text-muted-foreground">{when(t.updatedAt)}</span>
                        </span>
                        <span className="mt-0.5 flex items-center justify-between gap-2">
                          <span className="truncate text-xs text-muted-foreground">
                            {last ? `${last.isStaff ? "" : "You: "}${last.body}` : ""}
                          </span>
                          {unread > 0 ? (
                            <span className="flex size-5 shrink-0 items-center justify-center rounded-full bg-pn-marigold text-[10px] font-semibold text-pn-charcoal">
                              {unread}
                              <span className="sr-only"> unread</span>
                            </span>
                          ) : (
                            STATUS_LABEL[t.status] && (
                              <span className="shrink-0 text-[11px] text-muted-foreground">{STATUS_LABEL[t.status]}</span>
                            )
                          )}
                        </span>
                      </span>
                    </button>
                  </li>
                );
              })}
            </ul>
          )}
        </div>
      )}

      {view.kind === "thread" && active && (
        <>
          <ChatMessages
            className="min-h-0 flex-1"
            messages={active.messages.map((m) => ({
              id: m.id,
              body: m.body,
              mine: !m.isStaff,
              sender: m.isStaff ? "Peace Nursery" : undefined,
              createdAt: m.createdAt,
              images: m.images,
              seen: m.isStaff ? undefined : m.readByStaff,
            }))}
          />
          {error && <p role="alert" className="px-4 pb-2 text-sm text-destructive">{error}</p>}
          <ChatComposer
            onSend={send}
            pending={pending}
            leading={attach}
            above={tray}
            closed={
              active.status === "CLOSED" && (
                <>
                  This conversation is closed.{" "}
                  <button
                    type="button"
                    className="font-medium text-primary underline underline-offset-4"
                    onClick={() => setView({ kind: "new", orderId: active.orderId ?? undefined })}
                  >
                    Start a new one
                  </button>
                </>
              )
            }
          />
        </>
      )}

      {view.kind === "new" && (
        <>
          <div className="min-h-0 flex-1 space-y-3 overflow-y-auto p-4">
            <p className="text-sm text-muted-foreground">
              {view.orderId
                ? "Tell us what's wrong with this order. We'll see the order details, so there's no need to repeat them."
                : "Tell us what you need help with and we'll pick it up from here."}
            </p>
            {!view.orderId && (
              <Input
                placeholder="Subject (optional)"
                value={subject}
                onChange={(e) => setSubject(e.target.value)}
                aria-label="Subject"
                maxLength={200}
              />
            )}
          </div>
          {error && <p role="alert" className="px-4 pb-2 text-sm text-destructive">{error}</p>}
          <ChatComposer onSend={send} pending={pending} leading={attach} above={tray} placeholder="Describe the problem…" />
        </>
      )}
    </div>
  );
}
