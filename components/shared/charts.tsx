import Link from "next/link";
import { ItemThumb } from "@/components/shared/item-thumb";
import { cn } from "@/lib/utils";

/**
 * Two small charts, plain markup so they render on the server with no
 * chart library: a column per day (DailyBars) and ranked horizontal bars
 * (BarList). One series each, in --chart-1, so neither needs a legend: the
 * panel title names what is plotted. Every value is also in text — a table
 * under DailyBars, the row itself in BarList — so nothing is hover-only.
 */

const DAY = 86_400_000;
const istDay = (d: Date) => d.toLocaleDateString("en-CA", { timeZone: "Asia/Kolkata" });
const shortDate = (key: string) =>
  new Date(`${key}T12:00:00+05:30`).toLocaleDateString("en-IN", { day: "numeric", month: "short", timeZone: "Asia/Kolkata" });

export type DayPoint = { date: string; value: number };

/** Totals per India day for the `days` days up to `end` (today), oldest first, empty days as 0. */
export function perDay(rows: Array<{ at: Date | null; value?: number }>, days: number, end = new Date()): DayPoint[] {
  const totals = new Map<string, number>();
  for (const r of rows) {
    if (!r.at) continue;
    const key = istDay(r.at);
    totals.set(key, (totals.get(key) ?? 0) + (r.value ?? 1));
  }
  const now = end.getTime();
  return Array.from({ length: days }, (_, i) => {
    const key = istDay(new Date(now - (days - 1 - i) * DAY));
    return { date: key, value: totals.get(key) ?? 0 };
  });
}

/** A round number at or above n, not far above it: the axis top. */
function niceMax(n: number) {
  if (n <= 0) return 1;
  const p = 10 ** Math.floor(Math.log10(n));
  return ([1, 2, 3, 4, 5, 6, 8, 10].find((m) => m * p >= n) ?? 10) * p;
}

const compact = new Intl.NumberFormat("en-IN", { notation: "compact", maximumFractionDigits: 1 });

export function DailyBars({
  points,
  label,
  money = false,
  split,
  hrefFor,
  selected,
  axis = { per: "day", head: "Day", name: shortDate },
}: {
  points: DayPoint[];
  /** What one bar is, for the accessible name: "Orders delivered". */
  label: string;
  /** Values are rupees. */
  money?: boolean;
  /** `points` is the total; `upper` is the part of it drawn on top, in gold, with both parts named. */
  split?: { names: [string, string]; upper: DayPoint[] };
  /** Makes each day a link (Reports: it filters everything below). */
  hrefFor?: (date: string) => string;
  /** The day that's picked; the rest step back. */
  selected?: string;
  /** What a column is when it isn't a day (an hour, a weekday, a month): `name` turns its `date` into words. */
  axis?: { per: string; head: string; name: (key: string) => string };
}) {
  const format = (n: number) => `${money ? "₹" : ""}${Math.round(n).toLocaleString("en-IN")}`;
  const tick = (n: number) => `${money ? "₹" : ""}${compact.format(n)}`;
  const max = Math.max(...points.map((p) => p.value), 0);
  const top = niceMax(max);
  const peak = points.findIndex((p) => p.value === max && max > 0);
  const total = points.reduce((s, p) => s + p.value, 0);
  const n = points.length;
  // A count axis doesn't tick at 2.5.
  const ticks = [0, 0.5, 1].filter((f) => money || Number.isInteger(top * f));
  const first = points[0];
  const last = points[n - 1];
  const summary = `${label} per ${axis.per}, ${axis.name(first.date)} to ${axis.name(last.date)}: ${format(total)} in all${max > 0 ? `, most on ${axis.name(points[peak].date)} (${format(max)})` : ""}.`;

  return (
    <figure className="space-y-3">
      {split && (
        <figcaption className="flex gap-4 text-[0.8125rem] text-pn-neutral-700">
          <span className="flex items-center gap-1.5">
            <span aria-hidden className="size-2.5 rounded-[3px] bg-chart-1" />
            {split.names[0]}
          </span>
          <span className="flex items-center gap-1.5">
            <span aria-hidden className="size-2.5 rounded-[3px] bg-pn-gold-500" />
            {split.names[1]}
          </span>
        </figcaption>
      )}
      <div role={hrefFor ? "group" : "img"} aria-label={summary} className="flex gap-2 pt-6">
        {/* Ticks: 0, half and the top; hairline gridlines behind the bars. */}
        <div aria-hidden className="relative w-12 shrink-0 text-right text-xs tabular-nums text-muted-foreground">
          {ticks.map((f) => (
            <span key={f} className="absolute right-0 translate-y-1/2" style={{ bottom: `${f * 100}%` }}>
              {tick(top * f)}
            </span>
          ))}
        </div>
        <div aria-hidden={!hrefFor} className={cn("relative flex-1", hrefFor ? "h-56" : "h-40")}>
          {ticks.map((f) => (
            <div key={f} className="absolute inset-x-0 border-t border-border" style={{ bottom: `${f * 100}%` }} />
          ))}
          <div className="absolute inset-0 flex items-end gap-0.5">
            {points.map((p, i) => {
              const column = cn(
                "group relative flex h-full flex-1 items-end justify-center rounded-md hover:bg-muted/60",
                selected && selected !== p.date && "opacity-35 hover:opacity-100"
              );
              const body = (
              <>
                {p.value > 0 && (
                  <div className="pn-grow-y flex w-full max-w-9 flex-col gap-0.5" style={{ height: `${(p.value / top) * 100}%`, animationDelay: `${i * 15}ms` }}>
                    {split && split.upper[i].value > 0 && <div className="min-h-0.5 rounded-md bg-pn-gold-500" style={{ flexGrow: split.upper[i].value, flexBasis: 0 }} />}
                    {p.value - (split?.upper[i].value ?? 0) > 0 && <div className="min-h-0.5 rounded-md bg-chart-1" style={{ flexGrow: p.value - (split?.upper[i].value ?? 0), flexBasis: 0 }} />}
                  </div>
                )}
                {/* The one direct label: the busiest day. */}
                {i === peak && (
                  <span
                    className="absolute whitespace-nowrap text-xs font-medium tabular-nums group-hover:invisible group-focus:invisible"
                    style={{ bottom: `calc(${(p.value / top) * 100}% + 2px)` }}
                  >
                    {format(p.value)}
                  </span>
                )}
                <span
                  className={`pointer-events-none absolute -top-1 z-10 hidden -translate-y-full whitespace-nowrap rounded-md bg-popover px-2 py-1 text-xs text-popover-foreground shadow-pn-sm ring-1 ring-border group-hover:block group-focus:block ${
                    i < n / 3 ? "left-0" : i > (2 * n) / 3 ? "right-0" : "left-1/2 -translate-x-1/2"
                  }`}
                >
                  {axis.name(p.date)} · <span className="font-semibold tabular-nums">{format(p.value)}</span>
                  {split && (
                    <span className="block text-muted-foreground tabular-nums">
                      {split.names[0]} {format(p.value - split.upper[i].value)}, {split.names[1]} {format(split.upper[i].value)}
                    </span>
                  )}
                </span>
              </>
              );
              return hrefFor ? (
                <Link key={p.date} href={hrefFor(p.date)} scroll={false} aria-label={`${axis.name(p.date)}: ${format(p.value)}`} aria-current={selected === p.date ? "true" : undefined} className={column}>
                  {body}
                </Link>
              ) : (
                // A tap shows the day's value (hover never fires on touch); keyboards have the table below.
                <div key={p.date} tabIndex={-1} className={cn(column, "outline-none")}>
                  {body}
                </div>
              );
            })}
          </div>
        </div>
      </div>
      <div aria-hidden className="ml-14 flex justify-between gap-0.5 text-xs text-muted-foreground">
        {/* A week fits every name under its own bar; longer runs keep the first, middle and last. */}
        {n <= 7
          ? points.map((p) => (
              <span key={p.date} className="flex-1 text-center">
                {axis.name(p.date)}
              </span>
            ))
          : [first, points[Math.floor(n / 2)], last].map((p) => <span key={p.date}>{axis.name(p.date)}</span>)}
      </div>
      <details className="text-sm">
        <summary className="cursor-pointer text-xs text-muted-foreground hover:text-foreground">Show as a table</summary>
        <table className="mt-2 w-full max-w-xs text-sm">
          <thead>
            <tr className="text-left text-xs text-muted-foreground">
              <th className="py-1 font-medium">{axis.head}</th>
              {split?.names.map((name) => (
                <th key={name} className="py-1 text-right font-medium">{name}</th>
              ))}
              <th className="py-1 text-right font-medium">{label}</th>
            </tr>
          </thead>
          <tbody>
            {points.map((p, i) => (
              <tr key={p.date} className="border-t border-border">
                <td className="py-1">{axis.name(p.date)}</td>
                {split && (
                  <>
                    <td className="py-1 text-right tabular-nums">{format(p.value - split.upper[i].value)}</td>
                    <td className="py-1 text-right tabular-nums">{format(split.upper[i].value)}</td>
                  </>
                )}
                <td className="py-1 text-right tabular-nums">{format(p.value)}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </details>
    </figure>
  );
}

/** Ranked bars: a name and its value in text, a bar under them for size. */
export function BarList({
  rows,
  format = (n) => n.toLocaleString("en-IN"),
}: {
  /** `href` makes the name a link; `gold` is the second kind in a mixed list (its note says which); `image` puts a photo beside it. */
  rows: Array<{ label: string; value: number; note?: string; href?: string; gold?: boolean; image?: string | null }>;
  format?: (n: number) => string;
}) {
  const max = Math.max(...rows.map((r) => r.value), 1);
  return (
    <ul className="space-y-3">
      {rows.map((r, i) => (
        <li key={`${r.label}-${i}`} className={cn(r.image !== undefined && "flex items-center gap-3")}>
          {r.image !== undefined && <ItemThumb src={r.image} />}
          <div className="min-w-0 flex-1 space-y-1">
          <div className="flex items-baseline justify-between gap-3 text-sm">
            <span className="min-w-0 truncate" title={r.label}>
              {r.href ? (
                <Link href={r.href} className="font-medium underline-offset-4 hover:text-primary hover:underline">
                  {r.label}
                </Link>
              ) : (
                r.label
              )}
              {r.note && <span className="text-muted-foreground"> · {r.note}</span>}
            </span>
            <span className="shrink-0 font-medium tabular-nums">{format(r.value)}</span>
          </div>
          <div aria-hidden className="h-2.5 rounded-full bg-pn-sage-100">
            {r.value > 0 && <div className={cn("pn-grow-x h-2.5 rounded-full", r.gold ? "bg-pn-gold-500" : "bg-primary")} style={{ width: `${(r.value / max) * 100}%`, animationDelay: `${i * 60}ms` }} />}
          </div>
          </div>
        </li>
      ))}
    </ul>
  );
}

/**
 * Monotone cubic (Fritsch–Carlson) through the points: smooth like the
 * reference dashboards, but it never overshoots — a quiet day can't dip the
 * line below zero or above the busiest day.
 */
function monotonePath(xs: number[], ys: number[]): string {
  const n = xs.length;
  if (n === 0) return "";
  if (n === 1) return `M${xs[0]},${ys[0]}`;
  const dx = xs.slice(1).map((x, i) => x - xs[i]);
  const slope = ys.slice(1).map((y, i) => (y - ys[i]) / dx[i]);
  const m = xs.map((_, i) => (i === 0 ? slope[0] : i === n - 1 ? slope[n - 2] : slope[i - 1] * slope[i] <= 0 ? 0 : (slope[i - 1] + slope[i]) / 2));
  for (let i = 0; i < n - 1; i++) {
    if (slope[i] === 0) {
      m[i] = 0;
      m[i + 1] = 0;
      continue;
    }
    const a = m[i] / slope[i];
    const b = m[i + 1] / slope[i];
    const h = a * a + b * b;
    if (h > 9) {
      const t = 3 / Math.sqrt(h);
      m[i] = t * a * slope[i];
      m[i + 1] = t * b * slope[i];
    }
  }
  let d = `M${xs[0]},${ys[0]}`;
  for (let i = 0; i < n - 1; i++) {
    const h = dx[i] / 3;
    d += ` C${xs[i] + h},${ys[i] + m[i] * h} ${xs[i + 1] - h},${ys[i + 1] - m[i + 1] * h} ${xs[i + 1]},${ys[i + 1]}`;
  }
  return d;
}

/**
 * One series per day as a soft area under a smooth line (the dashboard
 * trend). Same contract as DailyBars: an accessible summary, the busiest day
 * labelled, a tooltip per day on hover, and the numbers as a table.
 */
export function DailyArea({
  points,
  label,
  money = false,
}: {
  points: DayPoint[];
  label: string;
  money?: boolean;
}) {
  const format = (n: number) => `${money ? "₹" : ""}${Math.round(n).toLocaleString("en-IN")}`;
  const tick = (n: number) => `${money ? "₹" : ""}${compact.format(n)}`;
  const max = Math.max(...points.map((p) => p.value), 0);
  const top = niceMax(max);
  const peak = points.findIndex((p) => p.value === max && max > 0);
  const total = points.reduce((s, p) => s + p.value, 0);
  const n = points.length;
  const ticks = [0, 0.25, 0.5, 0.75, 1].filter((f) => money || Number.isInteger(top * f));
  const W = 1000;
  const H = 200;
  // Mid-column, so the line meets the dots, the hover columns and the dates under them.
  const xs = points.map((_, i) => ((i + 0.5) / n) * W);
  const ys = points.map((p) => H - (p.value / top) * H);
  const line = monotonePath(xs, ys);
  const area = `${line} L${xs[n - 1]},${H} L${xs[0]},${H} Z`;
  const labelEvery = Math.max(1, Math.ceil(n / 6));
  const summary = `${label} per day, ${shortDate(points[0].date)} to ${shortDate(points[n - 1].date)}: ${format(total)} in all${max > 0 ? `, most on ${shortDate(points[peak].date)} (${format(max)})` : ""}.`;

  return (
    <figure className="space-y-3">
      <div role="img" aria-label={summary} className="flex gap-3 pt-7">
        <div aria-hidden className="relative h-64 w-11 shrink-0 text-right text-xs tabular-nums text-pn-neutral-650">
          {ticks.map((f) => (
            <span key={f} className="absolute right-0 translate-y-1/2" style={{ bottom: `${f * 100}%` }}>
              {tick(top * f)}
            </span>
          ))}
        </div>
        <div aria-hidden className="relative h-64 flex-1">
          {ticks.map((f) => (
            <div key={f} className="absolute inset-x-0 border-t border-dashed border-pn-neutral-200" style={{ bottom: `${f * 100}%` }} />
          ))}
          <svg viewBox={`0 0 ${W} ${H}`} preserveAspectRatio="none" className="absolute inset-0 size-full overflow-visible">
            <defs>
              <linearGradient id="pn-area-fill" x1="0" x2="0" y1="0" y2="1">
                <stop offset="0%" stopColor="var(--pn-botanical-green)" stopOpacity="0.22" />
                <stop offset="100%" stopColor="var(--pn-botanical-green)" stopOpacity="0" />
              </linearGradient>
            </defs>
            <path d={area} fill="url(#pn-area-fill)" />
            <path d={line} fill="none" stroke="var(--pn-botanical-green)" strokeWidth="2.25" vectorEffect="non-scaling-stroke" strokeLinejoin="round" />
          </svg>
          <div className="absolute inset-0 flex">
            {points.map((p, i) => {
              const y = (p.value / top) * 100;
              return (
                <div key={p.date} tabIndex={-1} className="group relative h-full flex-1 outline-none">
                  <div className="absolute inset-y-0 left-1/2 hidden w-px bg-pn-green-300 group-hover:block group-focus:block" />
                  <span
                    className={`absolute left-1/2 size-2.5 -translate-x-1/2 translate-y-1/2 rounded-full border-2 border-pn-ivory bg-primary shadow-pn-xs ${i === peak ? "block" : "hidden group-hover:block group-focus:block"}`}
                    style={{ bottom: `${y}%` }}
                  />
                  {i === peak && (
                    <span
                      className="absolute left-1/2 -translate-x-1/2 rounded-md bg-pn-charcoal px-1.5 py-0.5 text-[0.6875rem] font-semibold whitespace-nowrap text-pn-ivory tabular-nums group-hover:invisible group-focus:invisible"
                      style={{ bottom: `calc(${y}% + 12px)` }}
                    >
                      {format(p.value)}
                    </span>
                  )}
                  <span
                    className={`pointer-events-none absolute z-10 hidden -translate-y-full rounded-lg bg-pn-charcoal px-2.5 py-1.5 text-xs whitespace-nowrap text-pn-ivory shadow-pn-sm group-hover:block group-focus:block ${
                      i < n / 3 ? "left-0" : i > (2 * n) / 3 ? "right-0" : "left-1/2 -translate-x-1/2"
                    }`}
                    style={{ bottom: `calc(${y}% + 14px)` }}
                  >
                    {shortDate(p.date)} · <span className="font-semibold tabular-nums">{format(p.value)}</span>
                  </span>
                </div>
              );
            })}
          </div>
        </div>
      </div>
      <div aria-hidden className="ml-14 flex text-xs text-pn-neutral-650">
        {points.map((p, i) => (
          // Phones keep the first, middle and last dates; wider screens every few days.
          <span key={p.date} className="flex-1 text-center whitespace-nowrap">
            {(i % labelEvery === 0 || i === n - 1 || i === Math.floor(n / 2)) && (
              <span className={i === 0 || i === n - 1 || i === Math.floor(n / 2) ? "" : "hidden sm:inline"}>{shortDate(p.date)}</span>
            )}
          </span>
        ))}
      </div>
      <details className="text-sm">
        <summary className="cursor-pointer text-xs text-pn-neutral-650 hover:text-foreground">Show as a table</summary>
        <table className="mt-2 w-full max-w-xs text-sm">
          <thead>
            <tr className="text-left text-xs text-muted-foreground">
              <th className="py-1 font-medium">Day</th>
              <th className="py-1 text-right font-medium">{label}</th>
            </tr>
          </thead>
          <tbody>
            {points.map((p) => (
              <tr key={p.date} className="border-t border-border">
                <td className="py-1">{shortDate(p.date)}</td>
                <td className="py-1 text-right tabular-nums">{format(p.value)}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </details>
    </figure>
  );
}
