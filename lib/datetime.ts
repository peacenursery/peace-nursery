/** Format a date for an `<input type="datetime-local">` value. */
export function toDatetimeLocal(date: Date | string | null | undefined): string {
  if (!date) return ""
  const d = new Date(date)
  if (isNaN(d.getTime())) return ""
  return d.toISOString().slice(0, 16)
}

/** 9 → "9 AM", 19 → "7 PM", 0 and 24 → "12 AM". */
export function hourLabel(h: number): string {
  const h12 = h % 12 === 0 ? 12 : h % 12;
  return `${h12} ${h % 24 < 12 ? "AM" : "PM"}`;
}

const IST_OFFSET_MS = 5.5 * 60 * 60 * 1000;
const DAY_MS = 24 * 60 * 60 * 1000;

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
