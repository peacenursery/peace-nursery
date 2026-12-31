const IST_OFFSET_MS = 5.5 * 60 * 60 * 1000;
const DAY_MS = 24 * 60 * 60 * 1000;

/**
 * Format a date for an `<input type="datetime-local">` value, as India's wall
 * clock (whatever the server's or browser's zone). Read back with fromDatetimeLocal.
 */
export function toDatetimeLocal(date: Date | string | null | undefined): string {
  if (!date) return "";
  const d = new Date(date);
  if (isNaN(d.getTime())) return "";
  return new Date(d.getTime() + IST_OFFSET_MS).toISOString().slice(0, 16);
}

/** A datetime-local value ("2026-12-01T09:30") read as India time; null if blank or malformed. */
export function fromDatetimeLocal(value: string | null | undefined): Date | null {
  if (!value || !/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}(:\d{2})?$/.test(value)) return null;
  const d = new Date(`${value.length === 16 ? `${value}:00` : value}+05:30`);
  return isNaN(d.getTime()) ? null : d;
}

/** The day an instant falls on in India, "YYYY-MM-DD". */
export function istDay(date: Date | string | number = Date.now()): string {
  return new Date(new Date(date).getTime() + IST_OFFSET_MS).toISOString().slice(0, 10);
}

/** Midnight (India) starting `istDay`'s day, `daysBack` days earlier, as an instant. */
export function istDayStart(date: Date | string | number = Date.now(), daysBack = 0): Date {
  return new Date(Date.parse(`${istDay(date)}T00:00:00+05:30`) - daysBack * DAY_MS);
}

/** Whole days from today until `date`, by the calendar in India. Negative once it has passed. */
export function daysUntil(date: Date | string | number, now: Date | string | number = Date.now()): number {
  return (Date.parse(istDay(date)) - Date.parse(istDay(now))) / DAY_MS;
}

/** 9 → "9 AM", 19 → "7 PM", 0 and 24 → "12 AM". */
export function hourLabel(h: number): string {
  const h12 = h % 12 === 0 ? 12 : h % 12;
  return `${h12} ${h % 24 < 12 ? "AM" : "PM"}`;
}

/**
 * `hours` of opening time after `from`, counting only open..close (IST) on
 * each day. 2 business hours from 6 pm with 9–7 opening is 10 am tomorrow.
 */
export function addBusinessHours(from: Date, hours: number, open: number, close: number): Date {
  let t = from.getTime() + IST_OFFSET_MS; // IST wall-clock, as UTC ms
  let left = hours * 60 * 60 * 1000;
  while (left > 0) {
    const day = Math.floor(t / DAY_MS) * DAY_MS;
    const opens = day + open * 60 * 60 * 1000;
    const closes = day + close * 60 * 60 * 1000;
    if (t < opens) t = opens;
    if (t >= closes) {
      t = day + DAY_MS + open * 60 * 60 * 1000;
      continue;
    }
    const step = Math.min(left, closes - t);
    t += step;
    left -= step;
  }
  return new Date(t - IST_OFFSET_MS);
}
