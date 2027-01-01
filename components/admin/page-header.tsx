import Link from "next/link";
import {
  AlertTriangle,
  ArrowDownRight,
  ArrowRight,
  ArrowUpRight,
  Ban,
  Inbox,
  CheckCircle2,
  ChevronLeft,
  ChevronRight,
  Info,
  type LucideIcon,
} from "lucide-react";
import { cn } from "@/lib/utils";

/**
 * Every admin page rolled its own title — a mix of `text-2xl font-bold`,
 * `text-xl font-semibold` and Fraunces, at three different top margins. This
 * is the one shape, for admin, outlet and rider alike.
 *
 * Plus Jakarta Sans throughout: Guide §3 keeps display type off admin, and
 * §30 says admin prioritises function over expression.
 *
 * `back` is the one way out of a sub-page: same place, same look on every
 * detail, new and edit screen.
 */
export function PageHeader({
  title,
  description,
  actions,
  back,
  className,
}: {
  title: string;
  description?: React.ReactNode;
  actions?: React.ReactNode;
  back?: { href: string; label: string };
  className?: string;
}) {
  return (
    <div className={cn("space-y-3", className)}>
      {back && (
        <Link
          href={back.href}
          className="-ml-2 inline-flex min-h-9 items-center gap-1 rounded-lg px-2 text-sm font-medium text-pn-neutral-650 transition-colors hover:bg-pn-sage-100 hover:text-foreground"
        >
          <ChevronLeft className="size-4" aria-hidden />
          {back.label}
        </Link>
      )}
      <div className="flex flex-wrap items-end justify-between gap-x-6 gap-y-3">
        <div className="min-w-0">
          <h1 className="text-2xl font-bold tracking-tight text-pn-charcoal">{title}</h1>
          {description && (
            <p className="mt-1.5 max-w-[68ch] text-sm text-pn-neutral-650">{description}</p>
          )}
        </div>
        {actions && (
          <div className="flex min-h-9 flex-wrap items-center gap-2">{actions}</div>
        )}
      </div>
    </div>
  );
}

const NOTICE_TONES: Record<
  "info" | "warning" | "danger" | "success",
  { box: string; icon: string; Icon: LucideIcon }
> = {
  info: { box: "bg-pn-info-tint", icon: "text-pn-info-ink", Icon: Info },
  warning: {
    box: "bg-pn-warning-tint",
    icon: "text-pn-warning-ink",
    Icon: AlertTriangle,
  },
  danger: { box: "bg-pn-danger-tint", icon: "text-pn-danger-ink", Icon: Ban },
  success: {
    box: "bg-pn-success-tint",
    icon: "text-pn-success-ink",
    Icon: CheckCircle2,
  },
};

/**
 * The one callout: a state the person should know about before they act.
 * Tinted by meaning, always with an icon, so it never rests on colour alone.
 */
export function Notice({
  tone = "info",
  title,
  icon,
  action,
  className,
  children,
}: {
  tone?: keyof typeof NOTICE_TONES;
  title?: React.ReactNode;
  icon?: LucideIcon;
  action?: React.ReactNode;
  className?: string;
  children?: React.ReactNode;
}) {
  const t = NOTICE_TONES[tone];
  const Icon = icon ?? t.Icon;
  return (
    <div
      role={tone === "danger" || tone === "warning" ? "alert" : "status"}
      className={cn(
        "flex flex-wrap items-start gap-3 rounded-xl p-4 text-sm text-foreground",
        t.box,
        className
      )}
    >
      <Icon className={cn("mt-0.5 size-5 shrink-0", t.icon)} aria-hidden />
      <div className="min-w-0 flex-1 space-y-0.5">
        {title && <p className="font-semibold">{title}</p>}
        {children && <div className="text-foreground/80">{children}</div>}
      </div>
      {action && <div className="shrink-0 self-center max-sm:w-full max-sm:pl-8">{action}</div>}
    </div>
  );
}

/**
 * The panel every staff table and form group sits in: ivory card on the
 * ivory sheet, told apart by a hairline and a 20px radius, not by shadow —
 * a page of elevated cards is noise in a dense tool. A flush table body
 * (`bodyClassName="p-0"`) runs edge to edge under the title.
 */
export function Panel({
  title,
  description,
  actions,
  bodyClassName,
  className,
  children,
}: {
  title?: string;
  description?: string;
  actions?: React.ReactNode;
  bodyClassName?: string;
  className?: string;
  children: React.ReactNode;
}) {
  return (
    <section
      className={cn(
        "overflow-hidden rounded-[1.25rem] bg-pn-ivory ring-1 ring-pn-neutral-200",
        className
      )}
    >
      {(title || actions) && (
        <div className="flex flex-wrap items-center justify-between gap-3 px-5 pt-5 pb-4">
          <div className="min-w-0">
            {title && <h2 className="text-base font-semibold tracking-tight text-pn-charcoal">{title}</h2>}
            {description && (
              <p className="mt-0.5 text-[0.8125rem] text-pn-neutral-650">
                {description}
              </p>
            )}
          </div>
          {actions && <div className="flex flex-wrap items-center gap-2">{actions}</div>}
        </div>
      )}
      <div
        className={cn(
          bodyClassName ?? (title || actions ? "px-5 pb-5" : "p-5"),
          // A flush table lines its first and last columns up with the
          // panel title instead of sitting 12px further out.
          bodyClassName?.includes("p-0") &&
            "[&_tr>*:first-child]:pl-5 [&_tr>*:last-child]:pr-5"
        )}
      >
        {children}
      </div>
    </section>
  );
}

/**
 * A single number with its label, Pulse-style: an icon chip and the label on
 * top, the number large, and a line under it saying what the number means —
 * `delta` tints that line by whether the change is good, with an arrow so it
 * never rests on colour alone.
 *
 * With `href` the whole tile is the way to the list behind the number.
 * `tone="warning"` marks a number that needs someone (only when it's > 0 —
 * the caller decides).
 */
export function StatTile({
  label,
  value,
  hint,
  icon,
  tone,
  href,
  delta,
}: {
  label: string;
  value: string | number;
  hint?: React.ReactNode;
  icon?: React.ReactNode;
  tone?: "default" | "warning";
  href?: string;
  /** A change worth reading first: "+12%" with whether up is good news. */
  delta?: { value: string; direction: "up" | "down" | "flat"; good?: boolean };
}) {
  const warn = tone === "warning";
  const chipIcon = icon ?? (warn ? <AlertTriangle aria-hidden /> : null);
  const deltaTone =
    delta?.direction === "flat" || delta?.good === undefined
      ? "text-pn-neutral-700"
      : delta.good
        ? "text-pn-success-ink"
        : "text-pn-danger-ink";
  const DeltaIcon = delta?.direction === "up" ? ArrowUpRight : delta?.direction === "down" ? ArrowDownRight : ArrowRight;
  const body = (
    <>
      <div className="flex items-center gap-2.5">
        {chipIcon && (
          <span
            className={cn(
              "grid size-9 shrink-0 place-items-center rounded-xl [&_svg]:size-[1.125rem]",
              warn ? "bg-pn-warning-tint text-pn-warning-ink" : "bg-pn-sage-100 text-pn-green-700"
            )}
          >
            {chipIcon}
          </span>
        )}
        <p className="min-w-0 text-sm font-medium text-pn-neutral-700">{label}</p>
      </div>
      <p className="mt-3.5 text-2xl leading-none font-bold tracking-tight text-pn-charcoal tabular-nums sm:text-[1.75rem]">{value}</p>
      {(delta || hint) && (
        // Clear of the corner chevron on a linked tile.
        <p className={cn("mt-2.5 text-[0.8125rem] text-pn-neutral-650", href && "pr-6")}>
          {delta && (
            <span className={cn("mr-1 inline-flex items-center gap-0.5 font-semibold tabular-nums", deltaTone)}>
              <DeltaIcon className="size-3.5" aria-hidden />
              {delta.value}
            </span>
          )}
          {hint}
        </p>
      )}
      {href && (
        <ChevronRight
          className="absolute top-4 right-3 size-4 text-pn-neutral-500 sm:top-5 sm:right-4 transition-transform group-hover:translate-x-0.5 group-hover:text-primary"
          aria-hidden
        />
      )}
    </>
  );
  const cls = cn(
    "relative rounded-[1.25rem] bg-pn-ivory p-4 ring-1 ring-pn-neutral-200 sm:p-5",
    warn && "bg-pn-gold-50/60 ring-pn-gold-300"
  );

  return href ? (
    <Link
      href={href}
      className={cn(
        cls,
        "group block transition-[box-shadow,background-color] duration-200 ease-out hover:shadow-pn-sm hover:ring-pn-sage-400"
      )}
    >
      {body}
    </Link>
  ) : (
    <div className={cls}>{body}</div>
  );
}

/** Table and list empty state. Quiet, and says what to do next. */
export function EmptyRow({
  message,
  hint,
  action,
}: {
  message: string;
  hint?: string;
  action?: React.ReactNode;
}) {
  return (
    <div className="flex flex-col items-center px-5 py-14 text-center">
      <span aria-hidden className="mb-3 grid size-11 place-items-center rounded-2xl bg-pn-sage-100 text-pn-green-700">
        <Inbox className="size-5" />
      </span>
      <p className="text-sm font-semibold">{message}</p>
      {hint && (
        <p className="mt-1 max-w-sm text-sm text-pn-neutral-650">{hint}</p>
      )}
      {action && <div className="mt-4">{action}</div>}
    </div>
  );
}
