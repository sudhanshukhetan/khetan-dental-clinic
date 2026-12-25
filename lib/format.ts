/** Human-friendly Indian date/time formatting for patient-facing UI.
 *  Storage stays ISO (YYYY-MM-DD) and 24h (HH:MM); only display changes. */

const MONTHS = [
  "Jan", "Feb", "Mar", "Apr", "May", "Jun",
  "Jul", "Aug", "Sep", "Oct", "Nov", "Dec",
];
const DAYS = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"];

/** "2026-12-25" -> "Fri, 25 Dec 2026" (year optional). */
export function formatDateIN(iso: string, withYear = true): string {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(iso || "");
  if (!m) return iso || "";
  const [, y, mo, d] = m;
  const date = new Date(Number(y), Number(mo) - 1, Number(d));
  if (Number.isNaN(date.getTime())) return iso;
  const base = `${DAYS[date.getDay()]}, ${Number(d)} ${MONTHS[Number(mo) - 1]}`;
  return withYear ? `${base} ${y}` : base;
}

/** "15:30" -> "3:30 PM"; already-12h strings pass through. */
export function formatTime12h(time: string): string {
  const m = /^(\d{1,2}):(\d{2})$/.exec((time || "").trim());
  if (!m) return time || "";
  let h = Number(m[1]);
  const suffix = h >= 12 ? "PM" : "AM";
  h = h % 12 || 12;
  return `${h}:${m[2]} ${suffix}`;
}

export function formatDateTimeIN(iso: string, time: string): string {
  return `${formatDateIN(iso)} at ${formatTime12h(time)}`;
}
