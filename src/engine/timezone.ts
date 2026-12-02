/** Time-zone helpers. All stored times are UTC; display defaults to Pacific/Auckland, 24-hour. */
export const DEFAULT_TZ = 'Pacific/Auckland';

export const TIME_ZONES = [
  'Pacific/Auckland', 'Australia/Sydney', 'Australia/Perth', 'Pacific/Fiji', 'Pacific/Apia',
  'Europe/London', 'Europe/Paris', 'Africa/Johannesburg', 'America/Argentina/Buenos_Aires', 'Asia/Tokyo', 'America/New_York', 'UTC',
];

export function isValidTimeZone(tz: string): boolean {
  try { new Intl.DateTimeFormat('en-NZ', { timeZone: tz }); return true; } catch { return false; }
}

function parts(iso: string, tz: string, opts: Intl.DateTimeFormatOptions): Record<string, string> {
  const out: Record<string, string> = {};
  for (const p of new Intl.DateTimeFormat('en-NZ', { timeZone: tz, hourCycle: 'h23', ...opts }).formatToParts(new Date(iso))) out[p.type] = p.value;
  return out;
}

/** `HH:mm` in 24-hour time. */
export function formatTime(iso: string, tz = DEFAULT_TZ): string {
  const p = parts(iso, tz, { hour: '2-digit', minute: '2-digit' });
  return `${p.hour}:${p.minute}`;
}

/** Local calendar date `YYYY-MM-DD` in the given zone (used for grouping fixtures by day). */
export function localDate(iso: string, tz = DEFAULT_TZ): string {
  const p = parts(iso, tz, { year: 'numeric', month: '2-digit', day: '2-digit' });
  return `${p.year}-${p.month}-${p.day}`;
}

export function formatDateLong(isoDate: string): string {
  const [y, m, d] = isoDate.split('-').map(Number) as [number, number, number];
  return new Intl.DateTimeFormat('en-NZ', { timeZone: 'UTC', weekday: 'short', day: 'numeric', month: 'short', year: 'numeric' }).format(new Date(Date.UTC(y, m - 1, d)));
}

export function formatDateTime(iso: string, tz = DEFAULT_TZ): string {
  return `${formatDateLong(localDate(iso, tz))}, ${formatTime(iso, tz)}`;
}

export function shiftDate(isoDate: string, days: number): string {
  const [y, m, d] = isoDate.split('-').map(Number) as [number, number, number];
  return new Date(Date.UTC(y, m - 1, d + days)).toISOString().slice(0, 10);
}

/** Short zone label such as `NZDT` / `GMT+13`, for the UI. */
export function zoneLabel(iso: string, tz = DEFAULT_TZ): string {
  return parts(iso, tz, { timeZoneName: 'short' }).timeZoneName ?? tz;
}

export function relativeAge(updatedIso: string, nowIso: string): string {
  const s = Math.max(0, Math.round((Date.parse(nowIso) - Date.parse(updatedIso)) / 1000));
  if (s < 90) return `${s}s ago`;
  if (s < 5400) return `${Math.round(s / 60)} min ago`;
  if (s < 129600) return `${Math.round(s / 3600)} h ago`;
  return `${Math.round(s / 86400)} d ago`;
}
