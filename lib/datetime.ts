/** Format a date for an `<input type="datetime-local">` value. */
export function toDatetimeLocal(date: Date | string | null | undefined): string {
  if (!date) return ""
  const d = new Date(date)
  if (isNaN(d.getTime())) return ""
  return d.toISOString().slice(0, 16)
}
