"use client";

import { useEffect, useRef, useState, type ReactNode } from "react";
import { Check, CheckCheck, Send } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Textarea } from "@/components/ui/textarea";
import { PrivateImageGallery } from "@/components/customer/private-image-gallery";
import { cn } from "@/lib/utils";

/**
 * The message list and composer every chat uses: customer ↔ support (the
 * widget), staff and outlet ticket pages, and customer ↔ rider delivery chat.
 * Presentation only; each caller keeps its own loading, sending and
 * authorisation (server actions).
 */

export type ChatMessage = {
  id: string;
  body: string;
  mine: boolean;
  /** Who wrote it, shown above the first bubble of a run. Omit for "You". */
  sender?: string;
  createdAt: Date | string;
  /** Storage keys of private attachments. */
  images?: string[];
  /** Own messages: whether the other side has read it. Undefined = unknown. */
  seen?: boolean;
};

const GROUP_GAP_MS = 5 * 60_000;
const time = new Intl.DateTimeFormat("en-IN", { hour: "numeric", minute: "2-digit" });
const day = new Intl.DateTimeFormat("en-IN", { weekday: "short", day: "numeric", month: "short" });

function dayLabel(d: Date): string {
  const today = new Date();
  const yesterday = new Date(today);
  yesterday.setDate(today.getDate() - 1);
  if (d.toDateString() === today.toDateString()) return "Today";
  if (d.toDateString() === yesterday.toDateString()) return "Yesterday";
  return day.format(d);
}

export function ChatMessages({
  messages,
  empty = "No messages yet.",
  className,
}: {
  messages: ChatMessage[];
  empty?: ReactNode;
  className?: string;
}) {
  const scrollRef = useRef<HTMLDivElement>(null);
  const last = messages.at(-1)?.id;

  // Follow the conversation: a new message (either side) scrolls to it.
  useEffect(() => {
    scrollRef.current?.scrollTo({ top: scrollRef.current.scrollHeight });
  }, [last]);

  return (
    <div
      ref={scrollRef}
      role="log"
      aria-live="polite"
      aria-label="Messages"
      className={cn("overflow-y-auto overscroll-contain px-3 py-4", className)}
    >
      {messages.length === 0 && (
        <div className="flex h-full min-h-32 items-center justify-center px-6 text-center text-sm text-muted-foreground">
          {empty}
        </div>
      )}

      {messages.map((m, i) => {
        const at = new Date(m.createdAt);
        const prev = messages[i - 1];
        const next = messages[i + 1];
        const prevAt = prev && new Date(prev.createdAt);
        const nextAt = next && new Date(next.createdAt);
        const newDay = !prevAt || prevAt.toDateString() !== at.toDateString();
        const startsRun =
          newDay || !prev || prev.mine !== m.mine || prev.sender !== m.sender || at.getTime() - prevAt!.getTime() > GROUP_GAP_MS;
        const endsRun =
          !next ||
          next.mine !== m.mine ||
          next.sender !== m.sender ||
          nextAt!.toDateString() !== at.toDateString() ||
          nextAt!.getTime() - at.getTime() > GROUP_GAP_MS;

        return (
          <div key={m.id}>
            {newDay && (
              <div className="my-3 flex items-center gap-3 text-[11px] font-medium text-muted-foreground" role="separator">
                <span className="h-px flex-1 bg-border" />
                {dayLabel(at)}
                <span className="h-px flex-1 bg-border" />
              </div>
            )}

            <div className={cn("flex flex-col", m.mine ? "items-end" : "items-start", startsRun ? "mt-3" : "mt-0.5")}>
              {startsRun && !m.mine && m.sender && (
                <span className="mb-1 px-1 text-[11px] font-medium text-muted-foreground">{m.sender}</span>
              )}
              <div
                className={cn(
                  "max-w-[85%] rounded-2xl px-3.5 py-2 text-sm leading-relaxed sm:max-w-[75%]",
                  m.mine ? "bg-pn-green-700 text-pn-neutral-0" : "bg-pn-sage-100 text-foreground",
                  endsRun && (m.mine ? "rounded-br-md" : "rounded-bl-md")
                )}
              >
                <span className="sr-only">{m.mine ? "You" : (m.sender ?? "They")} said: </span>
                <p className="break-words whitespace-pre-wrap">{m.body}</p>
                {m.images && m.images.length > 0 && (
                  <div className="mt-2">
                    <PrivateImageGallery keys={m.images} alt="Chat attachment" size={72} />
                  </div>
                )}
              </div>
              {endsRun && (
                <span className="mt-1 flex items-center gap-1 px-1 text-[11px] text-muted-foreground">
                  <time dateTime={at.toISOString()}>{time.format(at)}</time>
                  {m.mine && m.seen !== undefined && (
                    <>
                      {m.seen ? (
                        <CheckCheck className="size-3.5 text-pn-green-700" aria-hidden />
                      ) : (
                        <Check className="size-3.5" aria-hidden />
                      )}
                      <span className="sr-only">{m.seen ? "Seen" : "Sent"}</span>
                    </>
                  )}
                </span>
              )}
            </div>
          </div>
        );
      })}
    </div>
  );
}

/**
 * Message box. Enter sends, Shift+Enter starts a new line. `onSend` resolves
 * true when the message went out, which clears the box; on false the text is
 * kept so nothing typed is lost.
 */
export function ChatComposer({
  onSend,
  pending = false,
  placeholder = "Write a message…",
  maxLength = 4000,
  quickReplies,
  leading,
  above,
  closed,
}: {
  onSend: (body: string) => Promise<boolean>;
  pending?: boolean;
  placeholder?: string;
  maxLength?: number;
  /** One-tap phrases shown above the box. */
  quickReplies?: string[];
  /** Before the text box, e.g. an attach button. */
  leading?: ReactNode;
  /** Above the box, e.g. an attachment tray. */
  above?: ReactNode;
  /** When set, the composer is replaced by this notice. */
  closed?: ReactNode;
}) {
  const [draft, setDraft] = useState("");

  if (closed) {
    return <div className="border-t border-border px-4 py-3 text-center text-sm text-muted-foreground">{closed}</div>;
  }

  async function send(text: string) {
    const body = text.trim();
    if (!body || pending) return;
    if (await onSend(body)) setDraft((current) => (current.trim() === body ? "" : current));
  }

  const nearLimit = draft.length > maxLength * 0.8;

  return (
    <div className="space-y-2 border-t border-border bg-card p-3">
      {quickReplies && quickReplies.length > 0 && (
        <div className="-mx-1 flex gap-2 overflow-x-auto px-1 pb-1">
          {quickReplies.map((q) => (
            <button
              key={q}
              type="button"
              disabled={pending}
              onClick={() => void send(q)}
              className="shrink-0 rounded-full border border-border bg-background px-3 py-1.5 text-xs transition-colors hover:bg-pn-sage-100 disabled:opacity-50"
            >
              {q}
            </button>
          ))}
        </div>
      )}
      {above}
      <form
        className="flex items-end gap-2"
        onSubmit={(e) => {
          e.preventDefault();
          void send(draft);
        }}
      >
        {leading}
        <Textarea
          value={draft}
          onChange={(e) => setDraft(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === "Enter" && !e.shiftKey && !e.nativeEvent.isComposing) {
              e.preventDefault();
              void send(draft);
            }
          }}
          placeholder={placeholder}
          maxLength={maxLength}
          rows={1}
          aria-label="Message"
          className="max-h-32 min-h-10 resize-none rounded-2xl bg-background py-2"
        />
        <Button
          type="submit"
          size="icon"
          className="size-10 shrink-0 rounded-full"
          disabled={pending || !draft.trim()}
          aria-label="Send"
          aria-busy={pending}
        >
          <Send />
        </Button>
      </form>
      {nearLimit && (
        <p className="text-right text-[11px] text-muted-foreground tabular-nums">
          {draft.length}/{maxLength}
        </p>
      )}
    </div>
  );
}
