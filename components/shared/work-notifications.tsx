"use client";

import { useCallback, useState, useTransition } from "react";
import Link from "next/link";
import {
  Bell,
  CheckCheck,
  CircleAlert,
  MessageSquare,
  PackageCheck,
  PackageX,
  ShoppingBag,
  Truck,
  Wallet,
  type LucideIcon,
} from "lucide-react";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { useNudge } from "@/lib/use-nudge";
import { getMyInbox, markAllNotificationsRead, markNotificationRead } from "@/lib/actions/in-app-notifications";
import { cn } from "@/lib/utils";

type Item = Awaited<ReturnType<typeof getMyInbox>>["items"][number];

/** One icon and tint per kind, so a glance says money, stock or a message. */
const KINDS: Record<string, { icon: LucideIcon; chip: string; group: Filter }> = {
  NEW_ORDER: { icon: ShoppingBag, chip: "bg-pn-sage-100 text-pn-green-700", group: "orders" },
  ORDER_UPDATE: { icon: PackageCheck, chip: "bg-pn-sage-100 text-pn-green-700", group: "orders" },
  DELIVERY: { icon: Truck, chip: "bg-pn-info-tint text-pn-info-ink", group: "orders" },
  WITHDRAWAL: { icon: Wallet, chip: "bg-pn-gold-100 text-pn-gold-700", group: "money" },
  PAYMENT: { icon: Wallet, chip: "bg-pn-gold-100 text-pn-gold-700", group: "money" },
  MESSAGE: { icon: MessageSquare, chip: "bg-pn-info-tint text-pn-info-ink", group: "messages" },
  APPROVAL: { icon: PackageCheck, chip: "bg-pn-warning-tint text-pn-warning-ink", group: "approvals" },
  STOCK: { icon: PackageX, chip: "bg-pn-danger-tint text-pn-danger-ink", group: "stock" },
};
const FALLBACK = { icon: CircleAlert, chip: "bg-pn-neutral-200 text-pn-neutral-700", group: "all" as const };

type Filter = "all" | "orders" | "money" | "messages" | "approvals" | "stock";
const FILTERS: { value: Filter; label: string }[] = [
  { value: "all", label: "All" },
  { value: "orders", label: "Orders" },
  { value: "stock", label: "Stock" },
  { value: "messages", label: "Messages" },
  { value: "approvals", label: "Approvals" },
  { value: "money", label: "Money" },
];

const rtf = new Intl.RelativeTimeFormat("en-IN", { numeric: "auto", style: "short" });
function timeAgo(iso: string) {
  const s = Math.min(0, (Date.parse(iso) - Date.now()) / 1000);
  const a = Math.abs(s);
  if (a < 60) return "just now";
  if (a < 3600) return rtf.format(Math.round(s / 60), "minute");
  if (a < 86400) return rtf.format(Math.round(s / 3600), "hour");
  return rtf.format(Math.round(s / 86400), "day");
}

/**
 * The staff bell (admin, outlet, rider): new orders, deliveries, withdrawals,
 * messages, approvals and stock alerts, each with its quick actions. Fetched
 * by the client and refreshed live on every realtime nudge, so it never
 * slows the page render and never goes stale while a tab stays open.
 */
export function WorkNotifications() {
  const [items, setItems] = useState<Item[]>([]);
  const [unread, setUnread] = useState(0);
  const [filter, setFilter] = useState<Filter>("all");
  const [open, setOpen] = useState(false);
  const [, start] = useTransition();

  const load = useCallback(() => {
    void getMyInbox(30)
      .then((inbox) => {
        setItems(inbox.items);
        setUnread(inbox.unread);
      })
      .catch(() => null);
  }, []);
  // Loads once on mount, then again on each nudge and after a reconnect.
  useNudge("notification", load);

  function read(id: string) {
    const item = items.find((i) => i.id === id);
    if (!item || item.isRead) return;
    setItems((list) => list.map((i) => (i.id === id ? { ...i, isRead: true } : i)));
    setUnread((n) => Math.max(0, n - 1));
    start(() => markNotificationRead(id));
  }

  function readAll() {
    setItems((list) => list.map((i) => ({ ...i, isRead: true })));
    setUnread(0);
    start(() => markAllNotificationsRead());
  }

  const shown = items.filter((i) => filter === "all" || (KINDS[i.type] ?? FALLBACK).group === filter);

  return (
    <Popover open={open} onOpenChange={setOpen}>
      <PopoverTrigger
        render={
          <button
            type="button"
            aria-label={unread > 0 ? `Notifications, ${unread} unread` : "Notifications"}
            className="relative grid size-9 place-items-center rounded-xl text-pn-neutral-700 transition-colors hover:bg-pn-sage-100 hover:text-foreground"
          />
        }
      >
        <Bell className="size-[1.125rem]" aria-hidden />
        {unread > 0 && (
          <span className="absolute -top-0.5 -right-0.5 min-w-[1.125rem] rounded-full bg-pn-danger px-1 text-center text-[0.6875rem] leading-[1.125rem] font-semibold text-white tabular-nums ring-2 ring-pn-ivory">
            {unread > 99 ? "99+" : unread}
          </span>
        )}
      </PopoverTrigger>

      <PopoverContent align="end" sideOffset={8} className="w-[min(26rem,calc(100vw-1.5rem))] gap-0 overflow-hidden rounded-2xl p-0">
        <div className="flex items-center justify-between gap-3 border-b border-pn-neutral-200 px-4 py-3">
          <div>
            <p className="text-sm font-semibold">Notifications</p>
            <p className="text-xs text-pn-neutral-650">{unread > 0 ? `${unread} unread` : "You're all caught up"}</p>
          </div>
          {unread > 0 && (
            <button
              type="button"
              onClick={readAll}
              className="inline-flex h-8 items-center gap-1.5 rounded-lg px-2 text-xs font-semibold text-primary hover:bg-pn-sage-100"
            >
              <CheckCheck className="size-3.5" aria-hidden />
              Mark all read
            </button>
          )}
        </div>

        <div role="tablist" aria-label="Filter notifications" className="flex gap-1 overflow-x-auto border-b border-pn-neutral-200 px-3 py-2 [scrollbar-width:none]">
          {FILTERS.map((f) => (
            <button
              key={f.value}
              type="button"
              role="tab"
              aria-selected={filter === f.value}
              onClick={() => setFilter(f.value)}
              className={cn(
                "h-7 shrink-0 rounded-full px-3 text-xs font-medium transition-colors",
                filter === f.value ? "bg-primary text-primary-foreground" : "text-pn-neutral-700 hover:bg-pn-sage-100"
              )}
            >
              {f.label}
            </button>
          ))}
        </div>

        {shown.length === 0 ? (
          <div className="flex flex-col items-center px-6 py-10 text-center">
            <span className="grid size-11 place-items-center rounded-2xl bg-pn-sage-100 text-pn-green-700">
              <Bell className="size-5" aria-hidden />
            </span>
            <p className="mt-3 text-sm font-semibold">Nothing here</p>
            <p className="mt-1 text-xs text-pn-neutral-650">New orders, stock alerts, messages and approvals land here.</p>
          </div>
        ) : (
          <ul className="max-h-[min(30rem,70vh)] divide-y divide-pn-neutral-200 overflow-y-auto">
            {shown.map((n) => {
              const kind = KINDS[n.type] ?? FALLBACK;
              const Icon = kind.icon;
              const actions = n.actions.length ? n.actions : n.link ? [{ label: "Open", href: n.link }] : [];
              return (
                <li key={n.id} className={cn("relative flex gap-3 px-4 py-3.5", !n.isRead && "bg-pn-sage-50")}>
                  <span className={cn("mt-0.5 grid size-9 shrink-0 place-items-center rounded-full", kind.chip)}>
                    <Icon className="size-4" aria-hidden />
                  </span>
                  <div className="min-w-0 flex-1">
                    <div className="flex items-start justify-between gap-2">
                      <p className={cn("text-sm leading-snug", n.isRead ? "font-medium" : "font-semibold")}>{n.title}</p>
                      <time dateTime={n.createdAt} className="shrink-0 text-[0.6875rem] text-pn-neutral-650">
                        {timeAgo(n.createdAt)}
                      </time>
                    </div>
                    <p className="mt-0.5 line-clamp-2 text-[0.8125rem] leading-snug text-pn-neutral-700">{n.message}</p>
                    {actions.length > 0 && (
                      <div className="mt-2.5 flex flex-wrap gap-1.5">
                        {actions.map((a, i) => (
                          <Link
                            key={a.href + a.label}
                            href={a.href}
                            onClick={() => {
                              read(n.id);
                              setOpen(false);
                            }}
                            className={cn(
                              "inline-flex h-8 items-center rounded-lg px-3 text-xs font-semibold transition-colors",
                              i === 0
                                ? "bg-primary text-primary-foreground hover:bg-pn-green-700"
                                : "border border-pn-neutral-300 bg-pn-ivory text-pn-charcoal hover:border-pn-sage-400 hover:bg-pn-sage-50"
                            )}
                          >
                            {a.label}
                          </Link>
                        ))}
                        {!n.isRead && (
                          <button
                            type="button"
                            onClick={() => read(n.id)}
                            className="inline-flex h-8 items-center rounded-lg px-2 text-xs font-medium text-pn-neutral-650 hover:bg-pn-sage-100 hover:text-foreground"
                          >
                            Mark read
                          </button>
                        )}
                      </div>
                    )}
                  </div>
                  {!n.isRead && <span aria-hidden className="absolute top-4 left-1.5 size-1.5 rounded-full bg-primary" />}
                </li>
              );
            })}
          </ul>
        )}
      </PopoverContent>
    </Popover>
  );
}
