"use client";

import { useEffect, useState, useTransition } from "react";
import { MessageCircle } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Sheet, SheetContent, SheetDescription, SheetHeader, SheetTitle } from "@/components/ui/sheet";
import { ChatComposer, ChatMessages } from "@/components/shared/chat-thread";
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
  const [error, setError] = useState<string | null>(null);
  const [badge, setBadge] = useState(unread);
  const [pending, startTransition] = useTransition();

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

  function send(body: string): Promise<boolean> {
    setError(null);
    return new Promise((resolve) =>
      startTransition(async () => {
        try {
          await sendDeliveryMessage(deliveryId, body);
          await refresh();
          resolve(true);
        } catch (e) {
          setError(e instanceof Error ? e.message : "Could not send");
          resolve(false);
        }
      })
    );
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

          <ChatMessages
            className="min-h-40 flex-1"
            empty={chat ? "No messages yet. Say hello, or tap a quick reply." : "Loading…"}
            messages={(chat?.messages ?? []).map((m) => ({
              id: m.id,
              body: m.body,
              mine: m.mine,
              sender: m.mine ? undefined : chat?.otherName,
              createdAt: m.createdAt,
              seen: m.mine ? !!m.readAt : undefined,
            }))}
          />

          {error && (
            <p role="alert" className="px-4 pb-2 text-sm text-destructive">
              {error}
            </p>
          )}
          {chat && (
            <ChatComposer
              onSend={send}
              pending={pending}
              maxLength={500}
              placeholder="Type a message"
              quickReplies={QUICK[as]}
              closed={!chat.canWrite && "This delivery is closed. The chat is kept here for reference."}
            />
          )}
        </SheetContent>
      </Sheet>
    </>
  );
}
