import Link from "next/link";
import { Bike, MessageCircle, Package, Store } from "lucide-react";
import { StatusPill } from "@/components/shared/status-pill";
import { ASKER_STATES, STAFF_STATES, supportView, type SupportKind } from "@/lib/support";
import { cn } from "@/lib/utils";

const KIND_ICONS = { customer: MessageCircle, shop: Store, rider: Bike };

export type SupportRow = {
  id: string;
  subject: string;
  status: string;
  kind: SupportKind;
  aboutOrder: boolean;
  /** Who it's with, for staff; who started it, for a shop. */
  who?: string | null;
  last?: { body: string; mine: boolean } | null;
  when: string;
  unread: number;
};

/** What one conversation looks like in any list: who, what was said last, when, and whose turn it is. */
export function SupportRowBody({ row: r, side }: { row: SupportRow; side: "staff" | "asker" }) {
  const Icon = r.aboutOrder && r.kind === "customer" ? Package : KIND_ICONS[r.kind];
  const state = (side === "staff" ? STAFF_STATES : ASKER_STATES)[supportView(r.status)];
  return (
    <>
      <span className={cn("mt-0.5 grid size-10 shrink-0 place-items-center rounded-full", r.unread > 0 ? "bg-pn-gold-100 text-pn-charcoal" : "bg-pn-sage-100 text-pn-green-700")} aria-hidden>
        <Icon className="size-[1.125rem]" />
      </span>
      <span className="min-w-0 flex-1">
        <span className="flex items-baseline justify-between gap-2">
          <span className={cn("truncate text-[0.9375rem]", r.unread > 0 ? "font-bold" : "font-semibold")}>{r.who ?? r.subject}</span>
          <span className="shrink-0 text-xs text-pn-neutral-650 tabular-nums">{r.when}</span>
        </span>
        {r.who && <span className="block truncate text-sm">{r.subject}</span>}
        <span className="block truncate text-sm text-pn-neutral-650">{r.last ? `${r.last.mine ? "You: " : ""}${r.last.body}` : "No messages yet"}</span>
        <span className="mt-1.5 flex items-center gap-2">
          <StatusPill status={r.status} label={state.label} tone={state.tone} />
          {r.unread > 0 && (
            <span className="rounded-full bg-pn-marigold px-2 py-0.5 text-xs font-bold text-pn-charcoal tabular-nums">
              {r.unread} new
            </span>
          )}
        </span>
      </span>
    </>
  );
}

export const supportRowClass = "flex w-full items-start gap-3 px-4 py-3.5 text-left transition-colors hover:bg-pn-sage-50 focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-pn-green-700";

/** A page's list of conversations; `current` is the one open beside it. */
export function SupportList({ rows, side, href, current }: { rows: SupportRow[]; side: "staff" | "asker"; href: (id: string) => string; current?: string }) {
  return (
    <ul className="divide-y divide-pn-neutral-200">
      {rows.map((r) => (
        <li key={r.id}>
          <Link
            href={href(r.id)}
            aria-current={r.id === current ? "page" : undefined}
            className={cn(supportRowClass, r.id === current && "bg-pn-green-50 shadow-[inset_3px_0_0_var(--color-pn-green-700)]")}
          >
            <SupportRowBody row={r} side={side} />
          </Link>
        </li>
      ))}
    </ul>
  );
}
