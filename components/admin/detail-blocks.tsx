import Link from "next/link";
import {
  Ban,
  Banknote,
  CircleCheckBig,
  ClipboardCheck,
  Coins,
  CreditCard,
  LifeBuoy,
  LogIn,
  MessageSquareWarning,
  RotateCcw,
  ScrollText,
  ShoppingBag,
  Star,
  Truck,
  TriangleAlert,
  Wallet,
  type LucideIcon,
} from "lucide-react";
import { EmptyRow, Panel } from "@/components/admin/page-header";
import { EntityPeek } from "@/components/shared/entity-peek";
import { LeafMark } from "@/components/shared/leaf-mark";
import { formatDate } from "@/lib/utils";
import { decimalToPaise, formatINR } from "@/lib/commerce/money";
import type { Activity, ActivityKind } from "@/lib/admin/activity";

/** Rupees from a Decimal or number column, the en-IN way. */
export const inr = (value: unknown) => formatINR(decimalToPaise(value));

const stamp = new Intl.DateTimeFormat("en-IN", {
  timeZone: "Asia/Kolkata",
  day: "numeric",
  month: "short",
  year: "numeric",
  hour: "numeric",
  minute: "2-digit",
});

/** "26 Nov 2026, 3:04 pm", India time. */
export const dateTime = (d: Date) => stamp.format(d);

const ago = new Intl.RelativeTimeFormat("en-IN", { numeric: "auto", style: "short" });

/** "5 min ago", up to a week; a date after that. */
export function timeAgo(at: Date) {
  // Never "in 3 hr": a clock a little ahead of ours is still "just now".
  const s = Math.min(0, (at.getTime() - Date.now()) / 1000);
  const a = Math.abs(s);
  if (a < 60) return "just now";
  if (a < 3600) return ago.format(Math.round(s / 60), "minute");
  if (a < 86400) return ago.format(Math.round(s / 3600), "hour");
  if (a < 7 * 86400) return ago.format(Math.round(s / 86400), "day");
  return formatDate(at);
}

const SAGE = "bg-pn-sage-100 text-pn-green-700";
const KINDS: Record<ActivityKind, { icon: LucideIcon; chip: string }> = {
  order: { icon: ShoppingBag, chip: SAGE },
  status: { icon: ClipboardCheck, chip: "bg-pn-info-tint text-pn-info-ink" },
  payment: { icon: CreditCard, chip: SAGE },
  refund: { icon: RotateCcw, chip: "bg-pn-warning-tint text-pn-warning-ink" },
  cash: { icon: Banknote, chip: SAGE },
  delivery: { icon: Truck, chip: "bg-pn-info-tint text-pn-info-ink" },
  delivered: { icon: CircleCheckBig, chip: "bg-pn-success-tint text-pn-success-ink" },
  failed: { icon: TriangleAlert, chip: "bg-pn-danger-tint text-pn-danger-ink" },
  closed: { icon: Ban, chip: "bg-pn-danger-tint text-pn-danger-ink" },
  complaint: { icon: MessageSquareWarning, chip: "bg-pn-warning-tint text-pn-warning-ink" },
  ticket: { icon: LifeBuoy, chip: "bg-pn-info-tint text-pn-info-ink" },
  review: { icon: Star, chip: "bg-pn-gold-100 text-pn-gold-700" },
  points: { icon: Coins, chip: "bg-pn-gold-100 text-pn-gold-700" },
  signin: { icon: LogIn, chip: "bg-pn-neutral-200 text-pn-neutral-700" },
  money: { icon: Wallet, chip: SAGE },
  approval: { icon: ClipboardCheck, chip: SAGE },
  audit: { icon: ScrollText, chip: "bg-pn-neutral-200 text-pn-neutral-700" },
};

/** The detail pages' timeline: icon, who, what, when — newest first. */
export function ActivityTimeline({
  items,
  description = "Newest first, the latest 50.",
  className,
}: {
  items: Activity[];
  description?: string;
  className?: string;
}) {
  return (
    <Panel title="Activity" description={description} bodyClassName="px-2 pb-3" className={className}>
      {items.length === 0 ? (
        <EmptyRow message="Nothing recorded yet" />
      ) : (
        <ol className="space-y-0.5">
          {items.map((a) => {
            const { icon: Icon, chip } = KINDS[a.kind];
            const body = (
              <>
                <span className={`mt-0.5 grid size-9 shrink-0 place-items-center rounded-full ${chip}`}>
                  <Icon className="size-4" aria-hidden />
                </span>
                <span className="min-w-0 flex-1 text-sm leading-snug">
                  <span className="font-semibold text-pn-charcoal">{a.who}</span>{" "}
                  <span className="text-pn-neutral-700 [overflow-wrap:anywhere]">{a.what}</span>
                  <span className="mt-0.5 block text-xs text-pn-neutral-650">
                    <time dateTime={a.at.toISOString()} title={dateTime(a.at)}>
                      {timeAgo(a.at)}
                    </time>
                  </span>
                </span>
              </>
            );
            return (
              <li key={a.id}>
                {a.href ? (
                  <Link href={a.href} className="flex items-start gap-3 rounded-xl px-3 py-2.5 transition-colors hover:bg-pn-sage-50">
                    {body}
                  </Link>
                ) : (
                  <div className="flex items-start gap-3 px-3 py-2.5">{body}</div>
                )}
              </li>
            );
          })}
        </ol>
      )}
    </Panel>
  );
}

/** Label / value pairs for a side summary. Empty values are left out. */
export function Facts({ items }: { items: Array<[string, React.ReactNode]> }) {
  const shown = items.filter(([, v]) => v !== null && v !== undefined && v !== "");
  return (
    <dl className="grid grid-cols-[minmax(7rem,auto)_1fr] gap-x-4 gap-y-2.5 text-sm">
      {shown.map(([label, value]) => (
        <div key={label} className="contents">
          <dt className="text-pn-neutral-650">{label}</dt>
          <dd className="min-w-0 font-medium [overflow-wrap:anywhere] text-pn-charcoal">{value}</dd>
        </div>
      ))}
    </dl>
  );
}

/**
 * An inline link in a table or a sentence. With `peek` it previews the order,
 * customer, product or outlet on hover and focus (EntityPeek), looking the same.
 */
export function TextLink({
  href,
  children,
  mono,
  peek,
}: {
  href: string;
  children: React.ReactNode;
  mono?: boolean;
  peek?: { kind: "order" | "customer" | "product" | "outlet"; id: string };
}) {
  const className = `${mono ? "font-mono " : ""}font-medium text-pn-green-700 underline-offset-4 hover:underline`;
  return peek ? (
    <EntityPeek kind={peek.kind} id={peek.id} href={href} className={className}>
      {children}
    </EntityPeek>
  ) : (
    <Link href={href} className={className}>
      {children}
    </Link>
  );
}

/** A product's first photo, or the leaf mark when it has none. 40px, rounded. */
export function Thumb({ src }: { src?: string | null }) {
  return src ? (
    // Catalogue URLs come from several hosts; a plain img never trips next/image's allow-list.
    // eslint-disable-next-line @next/next/no-img-element
    <img src={src} alt="" loading="lazy" className="size-10 shrink-0 rounded-md bg-pn-sage-50 object-cover" />
  ) : (
    <span aria-hidden className="grid size-10 shrink-0 place-items-center rounded-md bg-pn-sage-100 text-pn-sage-400">
      <LeafMark className="size-4" />
    </span>
  );
}

/**
 * A detail page's sections as underline tabs: plain links (`?tab=value`) so
 * the server renders only the open one and the URL can be shared. The open
 * tab is marked by a 2px bar as well as green text, and by `aria-current`.
 * Other params are kept; page params are dropped (they belong to one tab).
 */
export function DetailTabs({
  tabs,
  active,
  pathname,
  searchParams,
  param = "tab",
}: {
  tabs: { value: string; label: string; icon?: LucideIcon; count?: number }[];
  active: string;
  pathname: string;
  searchParams: Record<string, string | string[] | undefined>;
  param?: string;
}) {
  const base = Object.fromEntries(Object.entries(searchParams).filter(([k]) => !/^page$|Page$/.test(k)));
  return (
    <nav aria-label="Sections" className="-mx-1 overflow-x-auto overflow-y-hidden border-b border-pn-neutral-200">
      <ul className="flex min-w-max gap-1 px-1">
        {tabs.map(({ value, label, icon: Icon, count }, i) => {
          const on = value === active;
          const query = { ...base };
          // The first tab is the default: no param, a clean URL.
          if (i === 0) delete query[param];
          else query[param] = value;
          return (
            <li key={value}>
              <Link
                href={{ pathname, query }}
                aria-current={on ? "page" : undefined}
                className={`relative inline-flex min-h-11 items-center gap-2 rounded-t-lg px-3 text-sm whitespace-nowrap transition-colors after:absolute after:inset-x-2 after:bottom-0 after:h-0.5 after:rounded-full ${
                  on
                    ? "font-semibold text-pn-green-600 after:bg-pn-green-600"
                    : "font-medium text-pn-neutral-650 hover:bg-pn-sage-50 hover:text-pn-charcoal"
                }`}
              >
                {Icon && <Icon className="size-4 shrink-0" aria-hidden />}
                {label}
                {count !== undefined && (
                  <span
                    className={`rounded-full px-1.5 py-px text-xs tabular-nums ${
                      on ? "bg-pn-green-50 text-pn-green-700" : "bg-pn-neutral-200 text-pn-neutral-700"
                    }`}
                  >
                    {count.toLocaleString("en-IN")}
                  </span>
                )}
              </Link>
            </li>
          );
        })}
      </ul>
    </nav>
  );
}
