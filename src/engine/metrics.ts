import type { Id, Match, PlayerMatchStatistics, TeamMatchStatistics } from '../domain/types';

/**
 * Advanced rugby metrics with explicit input requirements. A metric returns `undefined` (never 0) unless every
 * input it needs is present for EVERY match counted; `coverage` reports how many matches could be used.
 */

export interface MetricResult { value: number | undefined; used: number; total: number; reason?: string }

export interface MetricDef {
  id: string;
  label: string;
  group: 'attack' | 'defence' | 'set-piece' | 'discipline' | 'kicking';
  unit: string;
  definition: string;
  requires: string[];
  limitations: string;
  higherIsBetter: boolean;
}

type TS = TeamMatchStatistics;
type Sample = { own: TS; opp?: TS; match: Match; isHome: boolean };


interface Def extends MetricDef { calc: (samples: Sample[]) => { num: number; den: number; used: number } | undefined; perMatch?: boolean }

function ratio(pick: (s: Sample) => [number, number] | undefined) {
  return (samples: Sample[]) => {
    let num = 0, den = 0, used = 0;
    for (const s of samples) { const v = pick(s); if (!v) continue; num += v[0]; den += v[1]; used++; }
    return used ? { num, den, used } : undefined;
  };
}
const def = <K extends keyof TS>(o: TS, k: K): number | undefined => (typeof o[k] === 'number' ? (o[k] as number) : undefined);
const pts = (s: Sample) => (s.match.score ? (s.isHome ? s.match.score.home : s.match.score.away) : undefined);
const oppPts = (s: Sample) => (s.match.score ? (s.isHome ? s.match.score.away : s.match.score.home) : undefined);
const triesOf = (s: Sample, own = true) => { const c = s.match.scoring?.[(s.isHome === own) ? 'home' : 'away']; return c?.tries === undefined ? undefined : c.tries + (c.penaltyTries ?? 0); };
const both = (a: number | undefined, b: number | undefined): [number, number] | undefined => (a === undefined || b === undefined ? undefined : [a, b]);

export const METRICS: Def[] = [
  { id: 'pointsPerMatch', label: 'Points per match', group: 'attack', unit: 'pts', definition: 'Total points scored ÷ matches.', requires: ['final score'], limitations: 'Not adjusted for opposition.', higherIsBetter: true, calc: ratio((s) => both(pts(s), 1)) },
  { id: 'triesPerMatch', label: 'Tries per match', group: 'attack', unit: 'tries', definition: 'Tries (incl. penalty tries) ÷ matches.', requires: ['tries scored'], limitations: 'Needs a scoring breakdown for each match.', higherIsBetter: true, calc: ratio((s) => both(triesOf(s), 1)) },
  { id: 'pointsPerPossession', label: 'Points per 10% possession', group: 'attack', unit: 'pts', definition: 'Points ÷ (possession% ÷ 10). Possession is a provider-supplied observed statistic.', requires: ['final score', 'possession %'], limitations: 'Possession definitions differ between providers; do not compare across providers. Not a possession-count metric.', higherIsBetter: true, calc: ratio((s) => { const p = def(s.own, 'possessionPct'), x = pts(s); return p === undefined || x === undefined || p <= 0 ? undefined : [x, p / 10]; }) },
  { id: 'pointsPer22Entry', label: 'Points per opposition 22 entry', group: 'attack', unit: 'pts', definition: 'Points ÷ entries into the opposition 22.', requires: ['final score', '22 entries'], limitations: 'Only where the provider counts 22 entries; not inferred.', higherIsBetter: true, calc: ratio((s) => { const e = def(s.own, 'twentyTwoEntries'), x = pts(s); return e === undefined || x === undefined ? undefined : [x, e]; }) },
  { id: 'metresPerCarry', label: 'Metres per carry', group: 'attack', unit: 'm', definition: 'Metres gained ÷ carries.', requires: ['metres gained', 'carries'], limitations: 'Metres gained definition varies by provider.', higherIsBetter: true, calc: ratio((s) => both(def(s.own, 'metresGained'), def(s.own, 'carries'))) },
  { id: 'lineBreaksPer100Carries', label: 'Line breaks per 100 carries', group: 'attack', unit: '', definition: '100 × line breaks ÷ carries.', requires: ['line breaks', 'carries'], limitations: 'Line-break classification is provider-specific.', higherIsBetter: true, calc: ratio((s) => { const l = def(s.own, 'lineBreaks'), c = def(s.own, 'carries'); return l === undefined || c === undefined ? undefined : [l * 100, c]; }) },
  { id: 'pointsPerTry', label: 'Points per try scored', group: 'attack', unit: 'pts', definition: 'Points ÷ tries. A scoring-mix indicator (kicks lift it above 5), not an attacking opportunity conversion rate.', requires: ['final score', 'tries'], limitations: 'Try conversion from attacking opportunities needs possession-level data and is not produced.', higherIsBetter: true, calc: ratio((s) => both(pts(s), triesOf(s))) },

  { id: 'pointsConcededPerMatch', label: 'Points conceded per match', group: 'defence', unit: 'pts', definition: 'Points conceded ÷ matches.', requires: ['final score'], limitations: 'Not adjusted for opposition.', higherIsBetter: false, calc: ratio((s) => both(oppPts(s), 1)) },
  { id: 'triesConcededPerMatch', label: 'Tries conceded per match', group: 'defence', unit: 'tries', definition: 'Opposition tries ÷ matches.', requires: ['tries conceded'], limitations: 'Needs a scoring breakdown.', higherIsBetter: false, calc: ratio((s) => both(triesOf(s, false), 1)) },
  { id: 'tackleCompletion', label: 'Tackle completion', group: 'defence', unit: '%', definition: '100 × tackles made ÷ (made + missed).', requires: ['tackles made', 'tackles missed'], limitations: 'Provider definitions of a missed tackle differ.', higherIsBetter: true, calc: ratio((s) => { const m = def(s.own, 'tacklesMade'), x = def(s.own, 'tacklesMissed'); return m === undefined || x === undefined || m + x === 0 ? undefined : [m * 100, m + x]; }) },
  { id: 'turnoversWonPerMatch', label: 'Turnovers won per match', group: 'defence', unit: '', definition: 'Turnovers won ÷ matches.', requires: ['turnovers won'], limitations: 'Includes all turnover types the provider counts.', higherIsBetter: true, calc: ratio((s) => both(def(s.own, 'turnoversWon'), 1)) },
  { id: 'pointsConcededPer22Entry', label: 'Points conceded per opposition 22 entry', group: 'defence', unit: 'pts', definition: 'Points conceded ÷ opposition 22 entries.', requires: ['final score', 'opposition 22 entries'], limitations: 'Needs opponent-side team statistics.', higherIsBetter: false, calc: ratio((s) => { const e = s.opp ? def(s.opp, 'twentyTwoEntries') : undefined, x = oppPts(s); return e === undefined || x === undefined ? undefined : [x, e]; }) },

  { id: 'scrumSuccess', label: 'Scrum success', group: 'set-piece', unit: '%', definition: '100 × scrums won on own feed ÷ scrums put in.', requires: ['scrums won', 'scrums put in'], limitations: 'Team-level only; individual front-row contribution cannot be isolated from it.', higherIsBetter: true, calc: ratio((s) => { const w = def(s.own, 'scrumsWon'), p = def(s.own, 'scrumsPut'); return w === undefined || p === undefined || p === 0 ? undefined : [w * 100, p]; }) },
  { id: 'lineoutSuccess', label: 'Lineout success', group: 'set-piece', unit: '%', definition: '100 × lineouts won on own throw ÷ lineouts thrown.', requires: ['lineouts won', 'lineouts thrown'], limitations: 'Team-level; hooker/jumper split needs player-level data.', higherIsBetter: true, calc: ratio((s) => { const w = def(s.own, 'lineoutsWon'), p = def(s.own, 'lineoutsThrown'); return w === undefined || p === undefined || p === 0 ? undefined : [w * 100, p]; }) },
  { id: 'scrumPenaltyDiff', label: 'Scrum penalty differential', group: 'set-piece', unit: '/match', definition: '(scrum penalties won − conceded) ÷ matches.', requires: ['scrum penalties won', 'scrum penalties conceded'], limitations: 'Referee-dependent.', higherIsBetter: true, calc: ratio((s) => { const w = def(s.own, 'scrumPenaltiesWon'), c = def(s.own, 'scrumPenaltiesConceded'); return w === undefined || c === undefined ? undefined : [w - c, 1]; }) },
  { id: 'lineoutStealsPerMatch', label: 'Lineout steals per match', group: 'set-piece', unit: '', definition: 'Opposition lineouts stolen ÷ matches.', requires: ['lineout steals'], limitations: 'Maul effectiveness is not produced: it needs maul-level event data.', higherIsBetter: true, calc: ratio((s) => both(def(s.own, 'lineoutSteals'), 1)) },

  { id: 'penaltiesConcededPerMatch', label: 'Penalties conceded per match', group: 'discipline', unit: '', definition: 'Penalties conceded ÷ matches.', requires: ['penalties conceded'], limitations: 'Referee and law-emphasis dependent.', higherIsBetter: false, calc: ratio((s) => both(def(s.own, 'penaltiesConceded'), 1)) },
  { id: 'penaltyDiff', label: 'Penalty differential', group: 'discipline', unit: '/match', definition: '(opposition penalties conceded − own penalties conceded) ÷ matches.', requires: ['penalties conceded (both teams)'], limitations: 'Points conceded from penalties needs event-level data and is not derived here.', higherIsBetter: true, calc: ratio((s) => { const a = s.opp ? def(s.opp, 'penaltiesConceded') : undefined, b = def(s.own, 'penaltiesConceded'); return a === undefined || b === undefined ? undefined : [a - b, 1]; }) },
  { id: 'cardsPerMatch', label: 'Cards per match', group: 'discipline', unit: '', definition: '(yellow + red) ÷ matches.', requires: ['yellow cards', 'red cards'], limitations: 'Small counts are noisy.', higherIsBetter: false, calc: ratio((s) => { const y = def(s.own, 'yellowCards'), r = def(s.own, 'redCards'); return y === undefined || r === undefined ? undefined : [y + r, 1]; }) },

  { id: 'goalKicking', label: 'Goal-kicking success', group: 'kicking', unit: '%', definition: '100 × goal kicks made ÷ attempted (conversions + penalty goals).', requires: ['goal kicks made', 'goal kicks attempted'], limitations: 'Kick difficulty is not adjusted.', higherIsBetter: true, calc: ratio((s) => { const m = def(s.own, 'goalKicksMade'), a = def(s.own, 'goalKicksAttempted'); return m === undefined || a === undefined || a === 0 ? undefined : [m * 100, a]; }) },
  { id: 'kickMetresPerKick', label: 'Tactical kick distance', group: 'kicking', unit: 'm', definition: 'Kick metres ÷ kicks in play.', requires: ['kick metres', 'kicks in play'], limitations: 'Kick metres definition (gross/net) is provider-specific.', higherIsBetter: true, calc: ratio((s) => both(def(s.own, 'kickMetres'), def(s.own, 'kicksInPlay'))) },
  { id: 'kickRetention', label: 'Kick retention', group: 'kicking', unit: '%', definition: '100 × kicks regathered by own team ÷ kicks in play.', requires: ['kicks retained', 'kicks in play'], limitations: 'Kicking effectiveness beyond retention needs kick-outcome data.', higherIsBetter: true, calc: ratio((s) => { const r = def(s.own, 'kicksRetained'), k = def(s.own, 'kicksInPlay'); return r === undefined || k === undefined || k === 0 ? undefined : [r * 100, k]; }) },
];

export const METRIC_BY_ID = new Map(METRICS.map((m) => [m.id, m]));

/** Build per-team samples from matches + team statistics. */
export function teamSamples(teamId: Id, matches: Match[], stats: TeamMatchStatistics[]): Sample[] {
  const byKey = new Map(stats.map((s) => [`${s.matchId}|${s.teamId}`, s]));
  const out: Sample[] = [];
  for (const m of matches) {
    if (m.status !== 'finished' || !m.score) continue;
    if (m.homeId !== teamId && m.awayId !== teamId) continue;
    const isHome = m.homeId === teamId;
    const own = byKey.get(`${m.id}|${teamId}`) ?? { matchId: m.id, teamId };
    const opp = byKey.get(`${m.id}|${isHome ? m.awayId : m.homeId}`);
    out.push({ own, opp, match: m, isHome });
  }
  return out;
}

export function computeMetric(def: MetricDef, samples: Sample[]): MetricResult {
  const d = METRICS.find((m) => m.id === def.id)!;
  const r = d.calc(samples);
  if (!r || r.den === 0) return { value: undefined, used: 0, total: samples.length, reason: `Missing: ${d.requires.join(', ')}` };
  return { value: r.num / r.den, used: r.used, total: samples.length };
}

export function allMetrics(teamId: Id, matches: Match[], stats: TeamMatchStatistics[]): Record<string, MetricResult> {
  const samples = teamSamples(teamId, matches, stats);
  return Object.fromEntries(METRICS.map((m) => [m.id, computeMetric(m, samples)]));
}

// ---- Player metrics -------------------------------------------------------------------------------------------

export interface PlayerTotals {
  playerId: Id;
  matches: number;
  minutes: number | undefined;
  /** Totals only over matches where that stat was supplied. */
  totals: Record<string, { sum: number; matches: number; minutes: number }>;
}

const PLAYER_KEYS = ['tries', 'points', 'tackles', 'tacklesMissed', 'carries', 'metresGained', 'turnoversWon', 'offloads', 'lineBreaks', 'defendersBeaten', 'penaltiesConceded', 'yellowCards', 'redCards', 'lineoutsWon', 'conversionsMade', 'conversionsAttempted', 'penaltyGoalsMade', 'penaltyGoalsAttempted'] as const;
export type PlayerStatKey = (typeof PLAYER_KEYS)[number];
export const PLAYER_STAT_KEYS: readonly PlayerStatKey[] = PLAYER_KEYS;

export function aggregatePlayer(playerId: Id, rows: PlayerMatchStatistics[]): PlayerTotals {
  const mine = rows.filter((r) => r.playerId === playerId);
  const totals: PlayerTotals['totals'] = {};
  let minutes = 0, anyMin = false;
  for (const r of mine) {
    if (r.minutes !== undefined) { minutes += r.minutes; anyMin = true; }
    for (const k of PLAYER_KEYS) {
      const v = r[k];
      if (typeof v !== 'number') continue; // unavailable ≠ zero
      const t = totals[k] ?? (totals[k] = { sum: 0, matches: 0, minutes: 0 });
      t.sum += v; t.matches++; t.minutes += r.minutes ?? 0;
    }
  }
  return { playerId, matches: mine.length, minutes: anyMin ? minutes : undefined, totals };
}

/** Per-80 rate over only the minutes where the stat was recorded. Undefined if minutes are unknown or the stat was never supplied. */
export function per80(t: PlayerTotals, key: PlayerStatKey): number | undefined {
  const x = t.totals[key];
  if (!x || x.minutes <= 0) return undefined;
  return (x.sum / x.minutes) * 80;
}

/** Percentile (0–100, mid-rank) of `value` within `population`, among players of the same position group. */
export function percentile(value: number, population: number[]): number | undefined {
  if (population.length < 5) return undefined;
  const below = population.filter((v) => v < value).length;
  const equal = population.filter((v) => v === value).length;
  return ((below + equal / 2) / population.length) * 100;
}

