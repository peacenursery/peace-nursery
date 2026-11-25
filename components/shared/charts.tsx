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

/** Totals per India day for the last `days` days, oldest first, empty days as 0. */
export function perDay(rows: Array<{ at: Date | null; value?: number }>, days: number): DayPoint[] {
  const totals = new Map<string, number>();
  for (const r of rows) {
    if (!r.at) continue;
    const key = istDay(r.at);
    totals.set(key, (totals.get(key) ?? 0) + (r.value ?? 1));
  }
  const now = Date.now();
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
}: {
  points: DayPoint[];
  /** What one bar is, for the accessible name: "Orders delivered". */
  label: string;
  /** Values are rupees. */
  money?: boolean;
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
  const summary = `${label} per day, ${shortDate(first.date)} to ${shortDate(last.date)}: ${format(total)} in all${max > 0 ? `, most on ${shortDate(points[peak].date)} (${format(max)})` : ""}.`;

  return (
    <figure className="space-y-3">
      <div role="img" aria-label={summary} className="flex gap-2 pt-6">
        {/* Ticks: 0, half and the top; hairline gridlines behind the bars. */}
        <div aria-hidden className="relative w-12 shrink-0 text-right text-xs tabular-nums text-muted-foreground">
          {ticks.map((f) => (
            <span key={f} className="absolute right-0 translate-y-1/2" style={{ bottom: `${f * 100}%` }}>
              {tick(top * f)}
            </span>
          ))}
        </div>
        <div aria-hidden className="relative h-40 flex-1">
          {ticks.map((f) => (
            <div key={f} className="absolute inset-x-0 border-t border-border" style={{ bottom: `${f * 100}%` }} />
          ))}
          <div className="absolute inset-0 flex items-end gap-0.5">
            {points.map((p, i) => (
              <div key={p.date} className="group relative flex h-full flex-1 items-end justify-center rounded-sm hover:bg-muted/60">
                {p.value > 0 && (
                  <div className="w-full max-w-6 rounded-t-[4px] bg-chart-1" style={{ height: `${(p.value / top) * 100}%` }} />
                )}
                {/* The one direct label: the busiest day. */}
                {i === peak && (
                  <span
                    className="absolute whitespace-nowrap text-xs font-medium tabular-nums group-hover:invisible"
                    style={{ bottom: `calc(${(p.value / top) * 100}% + 2px)` }}
                  >
                    {format(p.value)}
                  </span>
                )}
                <span
                  className={`pointer-events-none absolute -top-1 z-10 hidden -translate-y-full whitespace-nowrap rounded-md bg-popover px-2 py-1 text-xs text-popover-foreground shadow-pn-sm ring-1 ring-border group-hover:block ${
                    i < n / 3 ? "left-0" : i > (2 * n) / 3 ? "right-0" : "left-1/2 -translate-x-1/2"
                  }`}
                >
                  {shortDate(p.date)} · <span className="font-semibold tabular-nums">{format(p.value)}</span>
                </span>
              </div>
            ))}
          </div>
        </div>
      </div>
      <div aria-hidden className="ml-14 flex justify-between text-xs text-muted-foreground">
        <span>{shortDate(first.date)}</span>
        <span>{shortDate(points[Math.floor(n / 2)].date)}</span>
        <span>{shortDate(last.date)}</span>
      </div>
      <details className="text-sm">
        <summary className="cursor-pointer text-xs text-muted-foreground hover:text-foreground">Show as a table</summary>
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

/** Ranked bars: a name and its value in text, a bar under them for size. */
export function BarList({
  rows,
  format = (n) => n.toLocaleString("en-IN"),
}: {
  rows: Array<{ label: string; value: number; note?: string }>;
  format?: (n: number) => string;
}) {
  const max = Math.max(...rows.map((r) => r.value), 1);
  return (
    <ul className="space-y-3">
      {rows.map((r, i) => (
        <li key={`${r.label}-${i}`} className="space-y-1">
          <div className="flex items-baseline justify-between gap-3 text-sm">
            <span className="min-w-0 truncate" title={r.label}>
              {r.label}
              {r.note && <span className="text-muted-foreground"> · {r.note}</span>}
            </span>
            <span className="shrink-0 font-medium tabular-nums">{format(r.value)}</span>
          </div>
          <div aria-hidden className="h-2 rounded-r-[4px] bg-muted">
            {r.value > 0 && <div className="h-2 rounded-r-[4px] bg-chart-1" style={{ width: `${(r.value / max) * 100}%` }} />}
          </div>
        </li>
      ))}
    </ul>
  );
}
