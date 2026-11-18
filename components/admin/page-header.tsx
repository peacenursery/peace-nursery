import Link from "next/link";
import {
  AlertTriangle,
  Ban,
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
    <div className={cn("space-y-2", className)}>
      {back && (
        <Link
          href={back.href}
          className="-ml-1 inline-flex min-h-8 items-center gap-1 rounded-md px-1 text-sm text-muted-foreground transition-colors hover:text-foreground"
        >
          <ChevronLeft className="size-4" aria-hidden />
          {back.label}
        </Link>
      )}
      <div className="flex flex-wrap items-start justify-between gap-x-6 gap-y-3">
        <div className="min-w-0">
          <h1 className="text-xl font-semibold tracking-tight">{title}</h1>
          {description && (
            <p className="mt-1 text-sm text-muted-foreground">{description}</p>
          )}
        </div>
        {actions && (
          <div className="flex min-h-7 flex-wrap items-center gap-2">{actions}</div>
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
      {action && <div className="shrink-0 self-center">{action}</div>}
    </div>
  );
}

/**
 * The panel every admin table and form group sits in. Ivory on the Cream
 * canvas, hairline ring, no shadow — Guide §21 asks for restraint, and a page
 * of elevated cards is noise in a dense tool.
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
        "overflow-hidden rounded-xl bg-pn-ivory ring-1 ring-foreground/8",
        className
      )}
    >
      {(title || actions) && (
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-border px-5 py-3.5">
          <div className="min-w-0">
            {title && <h2 className="text-sm font-semibold">{title}</h2>}
            {description && (
              <p className="mt-0.5 text-xs text-muted-foreground">
                {description}
              </p>
            )}
          </div>
          {actions && <div className="flex flex-wrap gap-2">{actions}</div>}
        </div>
      )}
      <div
        className={cn(
          bodyClassName ?? "p-5",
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
 * A single number with its label. Deliberately not a Card: four cards with
 * headers and borders around four integers is more chrome than content.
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
}: {
  label: string;
  value: string | number;
  hint?: React.ReactNode;
  icon?: React.ReactNode;
  tone?: "default" | "warning";
  href?: string;
}) {
  const warn = tone === "warning";
  const body = (
    <>
      <div className="flex items-center justify-between gap-3">
        <p className="text-xs font-medium tracking-wide text-muted-foreground uppercase">
          {label}
        </p>
        {(icon || warn) && (
          <span
            className={cn(
              "shrink-0 [&_svg]:size-4",
              warn ? "text-pn-warning-ink" : "text-muted-foreground"
            )}
          >
            {icon ?? <AlertTriangle aria-hidden />}
          </span>
        )}
      </div>
      <p className="mt-2 text-2xl font-semibold tabular-nums">{value}</p>
      {hint && (
        // Clear of the corner chevron on a linked tile.
        <p className={cn("mt-1 text-xs text-muted-foreground", href && "pr-5")}>
          {hint}
        </p>
      )}
      {href && (
        <ChevronRight
          className="absolute right-3 bottom-3 size-4 text-muted-foreground transition-transform group-hover:translate-x-0.5"
          aria-hidden
        />
      )}
    </>
  );
  const cls = cn(
    "relative rounded-xl bg-pn-ivory p-4 ring-1 ring-foreground/8 md:p-5",
    warn && "ring-pn-warning/50"
  );

  return href ? (
    <Link
      href={href}
      className={cn(
        cls,
        "group block transition-colors hover:bg-pn-cream hover:ring-pn-sage-400"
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
    <div className="flex flex-col items-center px-5 py-12 text-center">
      <p className="text-sm font-medium">{message}</p>
      {hint && (
        <p className="mt-1 max-w-sm text-sm text-muted-foreground">{hint}</p>
      )}
      {action && <div className="mt-4">{action}</div>}
    </div>
  );
}
