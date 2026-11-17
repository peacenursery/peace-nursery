"use client";

import { useEffect, useRef, useState, useTransition } from "react";
import { MessageCircle, Send } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Sheet, SheetContent, SheetDescription, SheetHeader, SheetTitle } from "@/components/ui/sheet";
import { supportTopic } from "@/lib/constants";
import { createSupabaseBrowserClient } from "@/lib/supabase/client";
import { getDeliveryChat, sendDeliveryMessage } from "@/lib/actions/delivery-chat";
import { cn } from "@/lib/utils";

type Chat = Awaited<ReturnType<typeof getDeliveryChat>>;

/** One-tap phrases: a rider on a bike shouldn't have to type. */
const QUICK = {
  rider: ["I'm on the way", "I've reached, please come to the gate", "Can't find the address, please call me"],
  customer: ["Please leave it with the guard", "I'll be there in 5 minutes", "Please call when you arrive"],
};

/**
 * Customer ↔ rider chat for one delivery, as a bottom sheet. Live while
 * open: the user's private support channel rings on every new message and
 * the sheet refetches through the authorised server action.
 */
export function DeliveryChat({
  deliveryId,
  userId,
  as,
  label,
  unread = 0,
  className,
}: {
  deliveryId: string;
  userId: string;
  as: "rider" | "customer";
  label: string;
  unread?: number;
  className?: string;
}) {
  const [open, setOpen] = useState(false);
  const [chat, setChat] = useState<Chat | null>(null);
  const [draft, setDraft] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [badge, setBadge] = useState(unread);
  const [pending, startTransition] = useTransition();
  const scrollRef = useRef<HTMLDivElement>(null);

  async function refresh() {
    try {
      setChat(await getDeliveryChat(deliveryId));
      setBadge(0);
    } catch (e) {
      setError(e instanceof Error ? e.message : "Could not load the chat");
    }
  }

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
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open, userId, deliveryId]);

  useEffect(() => {
    scrollRef.current?.scrollTo({ top: scrollRef.current.scrollHeight });
  }, [chat?.messages.length]);

  function send(text: string) {
    const body = text.trim();
    if (!body) return;
    setError(null);
    startTransition(async () => {
      try {
        await sendDeliveryMessage(deliveryId, body);
        setDraft("");
        await refresh();
      } catch (e) {
        setError(e instanceof Error ? e.message : "Could not send");
      }
    });
  }

  return (
    <>
      <Button
        type="button"
        variant="outline"
        className={cn("relative", className)}
        onClick={() => {
          setOpen(true);
          void refresh();
        }}
      >
        <MessageCircle aria-hidden />
        {label}
        {badge > 0 && (
          <span className="absolute -top-1.5 -right-1.5 flex size-5 items-center justify-center rounded-full bg-pn-marigold text-[10px] font-semibold text-pn-charcoal">
            {badge}
          </span>
        )}
      </Button>

      <Sheet open={open} onOpenChange={setOpen}>
        <SheetContent side="bottom" className="mx-auto max-h-[85dvh] w-full max-w-xl rounded-t-2xl">
          <SheetHeader>
            <SheetTitle>Chat with {chat?.otherName ?? (as === "rider" ? "the customer" : "your rider")}</SheetTitle>
            <SheetDescription>
              {chat && !chat.canWrite ? "This delivery is closed. The chat is kept here for reference." : "Messages arrive instantly. For anything urgent, call."}
            </SheetDescription>
          </SheetHeader>

          <div ref={scrollRef} className="min-h-40 flex-1 space-y-2 overflow-y-auto px-4">
            {chat?.messages.length === 0 && <p className="py-6 text-center text-sm text-muted-foreground">No messages yet.</p>}
            {chat?.messages.map((m) => (
              <div key={m.id} className={cn("flex", m.mine ? "justify-end" : "justify-start")}>
                <div
                  className={cn(
                    "max-w-[80%] rounded-2xl px-3 py-2 text-sm",
                    m.mine ? "rounded-br-sm bg-pn-green-700 text-pn-neutral-0" : "rounded-bl-sm bg-pn-sage-100"
                  )}
                >
                  <p className="whitespace-pre-wrap">{m.body}</p>
                  <p className={cn("mt-0.5 text-[10px]", m.mine ? "text-pn-neutral-0/70" : "text-muted-foreground")}>
                    {new Date(m.createdAt).toLocaleTimeString("en-IN", { hour: "numeric", minute: "2-digit" })}
                    {m.mine && (m.readAt ? " · Seen" : " · Sent")}
                  </p>
                </div>
              </div>
            ))}
          </div>

          {chat?.canWrite && (
            <div className="space-y-2 border-t border-border p-4">
              <div className="flex gap-2 overflow-x-auto pb-1">
                {QUICK[as].map((q) => (
                  <button
                    key={q}
                    type="button"
                    disabled={pending}
                    onClick={() => send(q)}
                    className="shrink-0 rounded-full border border-border px-3 py-1.5 text-xs hover:bg-pn-sage-100"
                  >
                    {q}
                  </button>
                ))}
              </div>
              <form
                className="flex gap-2"
                onSubmit={(e) => {
                  e.preventDefault();
                  send(draft);
                }}
              >
                <Input
                  value={draft}
                  onChange={(e) => setDraft(e.target.value)}
                  placeholder="Type a message"
                  maxLength={500}
                  aria-label="Message"
                />
                <Button type="submit" size="icon" disabled={pending || !draft.trim()} aria-label="Send">
                  <Send />
                </Button>
              </form>
              {error && (
                <p role="alert" className="text-sm text-destructive">
                  {error}
                </p>
              )}
            </div>
          )}
        </SheetContent>
      </Sheet>
    </>
  );
}
