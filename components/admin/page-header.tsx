import { cn } from "@/lib/utils";

/**
 * Every admin page rolled its own title — a mix of `text-2xl font-bold`,
 * `text-xl font-semibold` and Fraunces, at three different top margins. This
 * is the one shape.
 *
 * Plus Jakarta Sans throughout: Guide §3 keeps display type off admin, and
 * §30 says admin prioritises function over expression.
 */
export function PageHeader({
  title,
  description,
  actions,
  className,
}: {
  title: string;
  description?: string;
  actions?: React.ReactNode;
  className?: string;
}) {
  return (
    <div
      className={cn(
        "flex flex-wrap items-start justify-between gap-x-6 gap-y-3",
        className
      )}
    >
      <div className="min-w-0">
        <h1 className="text-xl font-semibold tracking-tight">{title}</h1>
        {description && (
          <p className="mt-1 text-sm text-muted-foreground">{description}</p>
        )}
      </div>
      {actions && <div className="flex flex-wrap gap-2">{actions}</div>}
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
      <div className={cn(bodyClassName ?? "p-5")}>{children}</div>
    </section>
  );
}

/**
 * A single number with its label. Deliberately not a Card: four cards with
 * headers and borders around four integers is more chrome than content.
 */
export function StatTile({
  label,
  value,
  hint,
  icon,
  tone,
}: {
  label: string;
  value: string | number;
  hint?: string;
  icon?: React.ReactNode;
  tone?: "default" | "warning";
}) {
  return (
    <div className="rounded-xl bg-pn-ivory p-5 ring-1 ring-foreground/8">
      <div className="flex items-center justify-between gap-3">
        <p className="text-xs font-medium tracking-wide text-muted-foreground uppercase">
          {label}
        </p>
        {icon && (
          <span
            className={cn(
              "shrink-0",
              tone === "warning"
                ? "text-pn-warning-ink"
                : "text-muted-foreground"
            )}
          >
            {icon}
          </span>
        )}
      </div>
      <p className="mt-3 text-2xl font-semibold tabular-nums">{value}</p>
      {hint && <p className="mt-1 text-xs text-muted-foreground">{hint}</p>}
    </div>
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
