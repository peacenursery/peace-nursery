"use client";

import { useEffect, useState, useTransition } from "react";
import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { ChevronLeft, ChevronRight, Leaf, MessageCircle, Plus, X } from "lucide-react";
import { Button } from "@/components/ui/button";
import { SortedQuestion } from "@/components/admin/ticket-conversation";
import { ChoiceGroup } from "@/components/customer/choice-group";
import { useChatPhotos } from "@/components/shared/chat-attach";
import { ChatComposer, ChatMessages } from "@/components/shared/chat-thread";
import { ItemThumb } from "@/components/shared/item-thumb";
import { SupportRowBody, supportRowClass } from "@/components/shared/support-list";
import { orderStatusLabel } from "@/lib/constants";
import { ASKER_STATES, SUPPORT_TOPICS, supportView } from "@/lib/support";
import { useNudge } from "@/lib/use-nudge";
import { createTicket, getMyOrdersToAskAbout, getMyTickets, getTicket, sendTicketMessage } from "@/lib/actions/support";
import { errorText } from "@/lib/user-error";

type Ticket = Awaited<ReturnType<typeof getMyTickets>>[number];
type OrderChoice = Awaited<ReturnType<typeof getMyOrdersToAskAbout>>[number];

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
 *
 * Someone not signed in gets the same button, leading to the contact form.
 */
export function ChatWidget({ signedIn, unreadCount }: { signedIn: boolean; unreadCount: number }) {
  const [open, setOpen] = useState(false);
  const [tickets, setTickets] = useState<Ticket[] | null>(null);
  const [view, setView] = useState<View>({ kind: "list" });
  const [topic, setTopic] = useState("");
  const [orders, setOrders] = useState<OrderChoice[]>([]);
  const [error, setError] = useState<string | null>(null);
  const photos = useChatPhotos("A photo of the plant or the package helps us help you");
  const [pending, startTransition] = useTransition();
  const chatParam = useSearchParams().get("chat");

  const active = view.kind === "thread" ? (tickets?.find((t) => t.id === view.id) ?? null) : null;
  const badge = tickets ? tickets.reduce((n, t) => n + unreadIn(t), 0) : unreadCount;

  /** Reading a thread marks staff replies read (getTicket does that). */
  async function markRead(ticket: Ticket | undefined) {
    if (!ticket || unreadIn(ticket) === 0) return;
    await getTicket(ticket.id, "asker");
    setTickets((ts) =>
      ts?.map((t) =>
        t.id === ticket.id ? { ...t, messages: t.messages.map((m) => ({ ...m, readByUser: true })) } : t
      ) ?? ts
    );
  }

  /** An order's open conversation if there is one, else a new one about it. */
  function askAbout(orderId: string) {
    const existing = tickets?.find((t) => t.orderId === orderId && isOpen(t));
    setView(existing ? { kind: "thread", id: existing.id } : { kind: "new", orderId });
    void markRead(existing);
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
    if (!chatParam || !signedIn) return;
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
  }, [chatParam, signedIn]);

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

  // For "About an order?": asked for once, the first time a new conversation opens.
  const asking = open && view.kind === "new";
  useEffect(() => {
    if (asking) void getMyOrdersToAskAbout().then(setOrders);
  }, [asking]);

  const [tucked, setTucked] = useState(false);

  function send(body: string): Promise<boolean> {
    setError(null);
    return new Promise((resolve) =>
      startTransition(async () => {
        try {
          if (active) {
            await sendTicketMessage({ ticketId: active.id, body, images: photos.keys, side: "asker" });
          } else if (view.kind === "new") {
            const created = await createTicket({
              // "Something else" says nothing in a list, so their own first words do.
              subject: view.orderId ? undefined : topic && topic !== "Something else" ? topic : body.split("\n")[0].slice(0, 60),
              message: body,
              orderId: view.orderId,
              images: photos.keys,
            });
            setTopic("");
            setView({ kind: "thread", id: created.id });
          }
          photos.clear();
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

  const bubble = `fixed right-4 bottom-[calc(var(--pn-mobile-nav-height)+var(--pn-buy-bar-height,0px)+1rem)] z-50 flex size-12 items-center justify-center rounded-full bg-primary text-primary-foreground shadow-lg transition-transform hover:scale-105 focus-visible:translate-y-0 md:bottom-4 md:translate-y-0 ${tucked ? "translate-y-48" : ""}`;
  if (!signedIn) {
    return (
      <Link href="/contact" className={bubble} aria-label="Need help? Write to us" title="Need help? Write to us">
        <MessageCircle className="size-5" aria-hidden />
      </Link>
    );
  }
  if (!open) {
    return (
      <button
        type="button"
        onClick={() => openPanel()}
        className={bubble}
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
      ? ASKER_STATES[supportView(active.status)].label
      : view.kind === "new"
        ? "We usually reply within a few hours"
        : "Questions about an order, a plant or anything else";

  return (
    <div
      role="dialog"
      aria-label="Support chat"
      onKeyDown={(e) => e.key === "Escape" && closePanel()}
      className="fixed inset-0 z-50 flex flex-col overflow-hidden bg-card pb-[env(safe-area-inset-bottom)] sm:inset-auto sm:right-4 sm:bottom-4 sm:h-[40rem] sm:max-h-[calc(100dvh-2rem)] sm:w-[25rem] sm:pb-0 sm:rounded-card sm:border sm:shadow-xl"
    >
      <header className="flex items-center gap-2 bg-pn-forest-pine px-3 py-3 text-pn-neutral-0">
        {view.kind !== "list" && (tickets?.length ?? 0) > 0 && (
          <Button
            variant="ghost"
            size="icon"
            className="size-11 text-pn-neutral-0 hover:bg-pn-neutral-0/10 hover:text-pn-neutral-0"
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
          <p className="truncate text-base font-semibold">{title}</p>
          <p className="truncate text-xs text-pn-green-100">{subtitle}</p>
        </div>
        <Button
          variant="ghost"
          size="icon"
          className="size-11 text-pn-neutral-0 hover:bg-pn-neutral-0/10 hover:text-pn-neutral-0"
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
                return (
                  <li key={t.id}>
                    <button
                      type="button"
                      onClick={() => {
                        setView({ kind: "thread", id: t.id });
                        void markRead(t);
                      }}
                      className={supportRowClass}
                    >
                      <SupportRowBody
                        side="asker"
                        row={{
                          id: t.id,
                          subject: t.subject,
                          status: t.status,
                          kind: "customer",
                          aboutOrder: !!t.orderId,
                          last: last && { body: last.body, mine: !last.isStaff },
                          when: when(t.updatedAt),
                          unread: unreadIn(t),
                        }}
                      />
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
          {supportView(active.status) === "waiting" && <SortedQuestion ticketId={active.id} onDone={async () => void (await load())} />}
          <ChatComposer
            onSend={send}
            pending={pending}
            leading={photos.button}
            above={photos.tray}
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
          <div className="min-h-0 flex-1 space-y-5 overflow-y-auto p-4">
            {view.orderId ? (
              <p className="text-sm text-muted-foreground">Tell us what&apos;s wrong. We can see the order, so there&apos;s no need to repeat its details.</p>
            ) : (
              <>
                {orders.length > 0 && (
                  <section aria-labelledby="chat-orders">
                    <h3 id="chat-orders" className="text-sm font-semibold">
                      About an order?
                    </h3>
                    <ul className="mt-2 divide-y divide-border overflow-hidden rounded-2xl border border-border">
                      {orders.map((o) => (
                        <li key={o.id}>
                          <button type="button" onClick={() => askAbout(o.id)} className="flex min-h-14 w-full items-center gap-3 px-3 py-2 text-left transition-colors hover:bg-pn-sage-50">
                            <ItemThumb src={o.image ?? undefined} className="size-10" />
                            <span className="min-w-0 flex-1">
                              <span className="block truncate text-sm font-semibold">{o.title}</span>
                              <span className="block truncate text-xs text-muted-foreground">
                                {orderStatusLabel(o.status)} · {when(o.createdAt)}
                              </span>
                            </span>
                            <ChevronRight className="size-4 shrink-0 text-muted-foreground" aria-hidden />
                          </button>
                        </li>
                      ))}
                    </ul>
                  </section>
                )}
                <ChoiceGroup
                  label={orders.length > 0 ? "Or something else?" : "What's it about?"}
                  value={topic}
                  onChange={setTopic}
                  options={SUPPORT_TOPICS.customer.map((t) => ({ value: t, label: t }))}
                />
                <Link href="/services/diagnosis" onClick={closePanel} className="flex min-h-12 items-center gap-3 rounded-2xl bg-pn-green-50 px-4 py-3 text-sm text-pn-green-700">
                  <Leaf className="size-4 shrink-0" aria-hidden />
                  <span className="flex-1">
                    <b className="font-semibold">Plant looking unwell?</b> Dr. Green can tell you why.
                  </span>
                  <ChevronRight className="size-4 shrink-0" aria-hidden />
                </Link>
              </>
            )}
          </div>
          {error && (
            <p role="alert" className="px-4 pb-2 text-sm text-destructive">
              {error}
            </p>
          )}
          <ChatComposer onSend={send} pending={pending} leading={photos.button} above={photos.tray} placeholder="What happened?" />
        </>
      )}
    </div>
  );
}
