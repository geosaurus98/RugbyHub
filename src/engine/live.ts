import type { Id, MatchEvent } from '../domain/types';
import { makeRng } from './rng';
import { sampleGame, type ScoreModelFit } from './scoreModel';

/**
 * Live win probability: the pre-match scoring model is scaled to the minutes remaining and added to the current
 * score. It is an estimate from score and clock only; it does not know about cards, injuries or momentum.
 */
export function liveWinProbability(fit: ScoreModelFit, o: { homeId: Id; awayId: Id; neutral: boolean; minute: number; home: number; away: number; draws?: number; seed?: number }): { pHome: number; pDraw: number; pAway: number } {
  const remaining = Math.max(0, Math.min(80, 80 - o.minute)) / 80;
  if (remaining === 0) return o.home > o.away ? { pHome: 1, pDraw: 0, pAway: 0 } : o.home < o.away ? { pHome: 0, pDraw: 0, pAway: 1 } : { pHome: 0, pDraw: 1, pAway: 0 };
  const scaled: ScoreModelFit = { ...fit, leagueTries: fit.leagueTries * remaining, penMean: fit.penMean * remaining, dropMean: fit.dropMean * remaining };
  const rng = makeRng(o.seed ?? 1);
  const n = o.draws ?? 3000;
  let h = 0, d = 0, a = 0;
  for (let i = 0; i < n; i++) {
    const g = sampleGame(scaled, o.homeId, o.awayId, o.neutral, rng);
    const dh = o.home + g.home, da = o.away + g.away;
    if (dh > da) h++; else if (dh === da) d++; else a++;
  }
  return { pHome: h / n, pDraw: d / n, pAway: a / n };
}

const VALUE: Partial<Record<MatchEvent['type'], number>> = { try: 5, 'penalty-try': 7, conversion: 2, 'penalty-goal': 3, 'drop-goal': 3 };

export interface ProgressPoint { minute: number; home: number; away: number }

/** Cumulative score after each scoring event, from event data only. */
export function scoreProgression(events: MatchEvent[], homeId: Id): ProgressPoint[] {
  const out: ProgressPoint[] = [{ minute: 0, home: 0, away: 0 }];
  let h = 0, a = 0;
  for (const e of [...events].sort((x, y) => x.minute - y.minute)) {
    const v = VALUE[e.type];
    if (!v) continue;
    if (e.teamId === homeId) h += v; else a += v;
    out.push({ minute: e.minute, home: h, away: a });
  }
  return out;
}

export interface KeyMoment { minute: number; text: string; kind: 'lead-change' | 'run' | 'card' }

/** Turning points that the event data directly supports: lead changes, unanswered scoring runs of 14+, red cards. */
export function keyMoments(events: MatchEvent[], homeId: Id, names: (id: Id) => string): KeyMoment[] {
  const prog = scoreProgression(events, homeId);
  const out: KeyMoment[] = [];
  let leader: 'h' | 'a' | 'd' = 'd';
  for (const p of prog.slice(1)) {
    const cur = p.home > p.away ? 'h' : p.home < p.away ? 'a' : 'd';
    if (cur !== leader && leader !== 'd' && cur !== 'd') out.push({ minute: p.minute, kind: 'lead-change', text: `${cur === 'h' ? 'Home' : 'Away'} side takes the lead (${p.home}–${p.away})` });
    if (cur !== leader && leader === 'd' && prog.indexOf(p) > 1) out.push({ minute: p.minute, kind: 'lead-change', text: `${cur === 'h' ? 'Home' : 'Away'} side edges ahead (${p.home}–${p.away})` });
    leader = cur;
  }
  // unanswered runs
  let run = { team: '' as Id, pts: 0, from: 0 };
  for (const e of [...events].sort((x, y) => x.minute - y.minute)) {
    const v = VALUE[e.type];
    if (!v) continue;
    if (e.teamId === run.team) run.pts += v; else { if (run.pts >= 14) out.push({ minute: run.from, kind: 'run', text: `${names(run.team)} score ${run.pts} unanswered points` }); run = { team: e.teamId, pts: v, from: e.minute }; }
  }
  if (run.pts >= 14) out.push({ minute: run.from, kind: 'run', text: `${names(run.team)} score ${run.pts} unanswered points` });
  for (const e of events) if (e.type === 'red-card') out.push({ minute: e.minute, kind: 'card', text: `Red card: ${names(e.teamId)}` });
  return out.sort((a, b) => a.minute - b.minute);
}

/** Points scored by each side in the last `window` minutes up to `minute` — a plain scoring-recency indicator, not tracked momentum. */
export function recentScoring(events: MatchEvent[], homeId: Id, minute: number, window = 10): { home: number; away: number } {
  let home = 0, away = 0;
  for (const e of events) {
    const v = VALUE[e.type];
    if (!v || e.minute > minute || e.minute <= minute - window) continue;
    if (e.teamId === homeId) home += v; else away += v;
  }
  return { home, away };
}
