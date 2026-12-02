import type { Id, Match, PlayerMatchStatistics, Team } from '../domain/types';

export const isFinished = (m: Match) => m.status === 'finished' && !!m.score;

export function teamMatches(teamId: Id, matches: Match[]): Match[] {
  return matches.filter((m) => m.homeId === teamId || m.awayId === teamId).sort((a, b) => a.kickoffUtc.localeCompare(b.kickoffUtc));
}

export function resultFor(teamId: Id, m: Match): 'W' | 'D' | 'L' | undefined {
  if (!isFinished(m)) return undefined;
  const mine = m.homeId === teamId ? m.score!.home : m.score!.away, theirs = m.homeId === teamId ? m.score!.away : m.score!.home;
  return mine > theirs ? 'W' : mine < theirs ? 'L' : 'D';
}

export function formOf(teamId: Id, matches: Match[], n: number, before?: string) {
  return teamMatches(teamId, matches).filter((m) => isFinished(m) && (!before || m.kickoffUtc < before)).slice(-n).map((m) => ({ m, r: resultFor(teamId, m)! }));
}

export function headToHead(a: Id, b: Id, matches: Match[], before?: string) {
  const ms = matches.filter((m) => isFinished(m) && ((m.homeId === a && m.awayId === b) || (m.homeId === b && m.awayId === a)) && (!before || m.kickoffUtc < before)).sort((x, y) => y.kickoffUtc.localeCompare(x.kickoffUtc));
  let aw = 0, bw = 0, d = 0, pa = 0, pb = 0;
  for (const m of ms) {
    const as = m.homeId === a ? m.score!.home : m.score!.away, bs = m.homeId === a ? m.score!.away : m.score!.home;
    pa += as; pb += bs;
    if (as > bs) aw++; else if (as < bs) bw++; else d++;
  }
  return { matches: ms, aw, bw, d, pa, pb };
}

export const teamName = (m: Map<Id, Team>, id: Id) => m.get(id)?.name ?? id;
export const pct = (v: number | undefined, digits = 0) => (v === undefined || !Number.isFinite(v) ? '—' : `${(v * 100).toFixed(digits)}%`);
export const num = (v: number | undefined, digits = 1) => (v === undefined || !Number.isFinite(v) ? '—' : v.toFixed(digits));
export const age = (dob: string | undefined, now: string): number | undefined => {
  if (!dob) return undefined;
  const d = new Date(dob), n = new Date(now);
  let a = n.getUTCFullYear() - d.getUTCFullYear();
  if (n.getUTCMonth() < d.getUTCMonth() || (n.getUTCMonth() === d.getUTCMonth() && n.getUTCDate() < d.getUTCDate())) a--;
  return a;
};

/** Rows grouped by player for a set of matches. */
export function rowsByPlayer(rows: PlayerMatchStatistics[]): Map<Id, PlayerMatchStatistics[]> {
  const m = new Map<Id, PlayerMatchStatistics[]>();
  for (const r of rows) (m.get(r.playerId) ?? m.set(r.playerId, []).get(r.playerId)!).push(r);
  return m;
}
