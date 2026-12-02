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

/** Offset (ms) of `tz` from UTC at the given instant. */
function offsetMs(utcMs: number, tz: string): number {
  const p: Record<string, number> = {};
  for (const x of new Intl.DateTimeFormat('en-US', { timeZone: tz, hourCycle: 'h23', year: 'numeric', month: 'numeric', day: 'numeric', hour: 'numeric', minute: 'numeric', second: 'numeric' }).formatToParts(new Date(utcMs))) if (x.type !== 'literal') p[x.type] = Number(x.value);
  return Date.UTC(p.year!, p.month! - 1, p.day!, p.hour!, p.minute!, p.second!) - Math.floor(utcMs / 1000) * 1000;
}

/** Convert a wall-clock time in `tz` to a UTC ISO string. Ambiguous autumn times resolve to the first (earlier) occurrence. */
export function zonedToUtc(date: string, time: string, tz: string): string {
  const [y, mo, d] = date.split('-').map(Number) as [number, number, number];
  const [h, mi] = time.split(':').map(Number) as [number, number];
  const naive = Date.UTC(y, mo - 1, d, h, mi);
  const candidates = new Set([naive - offsetMs(naive - 86_400_000, tz), naive - offsetMs(naive + 86_400_000, tz)]);
  const valid = [...candidates].filter((u) => naive - offsetMs(u, tz) === u).sort((a, b) => a - b);
  const utc = valid[0] ?? naive - offsetMs(naive, tz); // nonexistent spring-forward time: fall back to the nearest offset
  return new Date(utc).toISOString().replace('.000Z', 'Z');
}
