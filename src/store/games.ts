import type { Id, Match } from '../domain/types';
import { shiftDate } from '../engine/timezone';

export type Pick = 'H' | 'D' | 'A';
export interface GamesState {
  v: 1;
  results: Record<string, Record<string, { correct: boolean; attempts: number }>>; // date → game → result
  picks: Record<Id, Pick>;
}
export const emptyGames = (): GamesState => ({ v: 1, results: {}, picks: {} });
const KEY = 'rugbyhub.games.v1';

export function loadGames(): GamesState {
  try {
    const raw = JSON.parse(localStorage.getItem(KEY) ?? 'null') as GamesState | null;
    return raw && raw.v === 1 && raw.results && raw.picks ? raw : emptyGames();
  } catch { return emptyGames(); }
}
export function saveGames(s: GamesState) { try { localStorage.setItem(KEY, JSON.stringify(s)); } catch { /* storage unavailable */ } }

export function recordResult(s: GamesState, date: string, game: string, correct: boolean, attempts = 1): GamesState {
  if (s.results[date]?.[game]) return s; // one scored attempt per game per day
  return { ...s, results: { ...s.results, [date]: { ...s.results[date], [game]: { correct, attempts } } } };
}

/** Consecutive days (ending today, or yesterday if today isn't played yet) with a correct result. */
export function currentStreak(s: GamesState, game: string, today: string): number {
  const t = s.results[today]?.[game];
  if (t && !t.correct) return 0; // a wrong answer today breaks the streak
  let d = t ? today : shiftDate(today, -1);
  let n = 0;
  while (s.results[d]?.[game]?.correct) { n++; d = shiftDate(d, -1); }
  return n;
}

export function bestStreak(s: GamesState, game: string): number {
  const days = Object.keys(s.results).filter((d) => s.results[d]![game]?.correct).sort();
  let best = 0, cur = 0, prev = '';
  for (const d of days) { cur = prev && shiftDate(prev, 1) === d ? cur + 1 : 1; best = Math.max(best, cur); prev = d; }
  return best;
}

/** Prediction accuracy over picks whose matches have finished (draws count as a pick of 'D'). */
export function pickAccuracy(picks: Record<Id, Pick>, matches: Match[]): { made: number; settled: number; correct: number } {
  const byId = new Map(matches.map((m) => [m.id, m]));
  let settled = 0, correct = 0;
  for (const [id, p] of Object.entries(picks)) {
    const m = byId.get(id);
    if (!m || m.status !== 'finished' || !m.score) continue;
    settled++;
    const out: Pick = m.score.home > m.score.away ? 'H' : m.score.home < m.score.away ? 'A' : 'D';
    if (out === p) correct++;
  }
  return { made: Object.keys(picks).length, settled, correct };
}
