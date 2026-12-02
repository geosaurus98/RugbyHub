/**
 * SYNTHETIC test/demo data. Every team, player, score and statistic produced here is invented by a seeded
 * random generator. None of it describes real rugby. Entities use fictional names and `synthetic:` provenance so
 * they can never be mistaken for ingested data.
 */
import type { Components, Competition, CompetitionRules, DataBundle, Id, Match, MatchEvent, Player, PlayerMatchStatistics, Position, Season, Squad, Team, TeamMatchStatistics, Venue } from '../domain/types';
import { makeRng, type Rng } from '../engine/rng';
import { sampleGame, type ScoreModelFit, type TeamStrength } from '../engine/scoreModel';
import { RULE_PRESETS } from '../engine/standings';

export const SYNTH_SOURCE = 'src:synthetic';

export const SYNTH_SOURCES = [{ id: SYNTH_SOURCE, name: 'RugbyHub synthetic generator', kind: 'synthetic' as const, licence: 'Invented data; no real-world meaning', redistributable: true, attribution: 'Synthetic — not real rugby results' }];

export interface TeamSeed { slug: string; name: string; short: string; colour: string; att: number; def: number; city: string }

export const DEMO_CLUBS: TeamSeed[] = [
  { slug: 'mariners', name: 'Harbour Mariners', short: 'HAR', colour: '#1d4ed8', att: 1.18, def: 0.88, city: 'Harbourton' },
  { slug: 'stags', name: 'Southern Stags', short: 'STA', colour: '#b91c1c', att: 1.1, def: 0.92, city: 'Southgate' },
  { slug: 'wardens', name: 'Capital Wardens', short: 'WAR', colour: '#facc15', att: 1.0, def: 0.95, city: 'Capital City' },
  { slug: 'tuatara', name: 'Northland Tuatara', short: 'TUA', colour: '#15803d', att: 0.95, def: 1.0, city: 'Northland' },
  { slug: 'kea', name: 'Alpine Kea', short: 'KEA', colour: '#9a3412', att: 1.02, def: 1.05, city: 'Alpine Valley' },
  { slug: 'otters', name: 'Lakeside Otters', short: 'OTT', colour: '#0e7490', att: 0.92, def: 1.02, city: 'Lakeside' },
  { slug: 'corsairs', name: 'Coastal Corsairs', short: 'COR', colour: '#111827', att: 1.06, def: 1.1, city: 'Coastal Bay' },
  { slug: 'thistles', name: 'Highland Thistles', short: 'THI', colour: '#7c3aed', att: 0.88, def: 1.0, city: 'Highlands' },
  { slug: 'rams', name: 'Valley Rams', short: 'RAM', colour: '#475569', att: 0.85, def: 1.12, city: 'Valley Flats' },
  { slug: 'cormorants', name: 'Bay Cormorants', short: 'CRM', colour: '#0f766e', att: 0.8, def: 1.15, city: 'Baymouth' },
];

export const DEMO_NATIONS: TeamSeed[] = [
  { slug: 'aurelia', name: 'Aurelia', short: 'AUR', colour: '#111827', att: 1.2, def: 0.85, city: 'Aurelia' },
  { slug: 'boreal', name: 'Boreal', short: 'BOR', colour: '#16a34a', att: 1.1, def: 0.9, city: 'Boreal' },
  { slug: 'cascadia', name: 'Cascadia', short: 'CAS', colour: '#2563eb', att: 1.0, def: 0.98, city: 'Cascadia' },
  { slug: 'dalmora', name: 'Dalmora', short: 'DAL', colour: '#dc2626', att: 0.95, def: 1.0, city: 'Dalmora' },
  { slug: 'eastmark', name: 'Eastmark', short: 'EAS', colour: '#ea580c', att: 0.88, def: 1.08, city: 'Eastmark' },
  { slug: 'fenland', name: 'Fenland', short: 'FEN', colour: '#6d28d9', att: 0.8, def: 1.15, city: 'Fenland' },
];

export function trueFit(seeds: TeamSeed[], prefix: string): ScoreModelFit {
  const strengths = new Map<Id, TeamStrength>();
  for (const s of seeds) strengths.set(`${prefix}${s.slug}`, { att: s.att, def: s.def, attPen: 1, defPen: 1 });
  return { structure: 'components', leagueTries: 3.3, homeFactor: 1.12, convProb: 0.74, penMean: 1.4, dropMean: 0.07, rTries: 25, rPen: 12, tempoShape: 40, strengths, nMatches: 0, leaguePoints: 25 };
}

/** Circle-method double round robin. Returns rounds of [home, away] pairs. */
export function doubleRoundRobin(ids: Id[]): [Id, Id][][] {
  const n = ids.length;
  const arr = [...ids];
  const rounds: [Id, Id][][] = [];
  for (let r = 0; r < n - 1; r++) {
    const round: [Id, Id][] = [];
    for (let i = 0; i < n / 2; i++) {
      const a = arr[i]!, b = arr[n - 1 - i]!;
      round.push((r + i) % 2 === 0 ? [a, b] : [b, a]);
    }
    rounds.push(round);
    arr.splice(1, 0, arr.pop()!);
  }
  return [...rounds, ...rounds.map((rd) => rd.map(([h, a]): [Id, Id] => [a, h]))];
}

export function singleRoundRobin(ids: Id[]): [Id, Id][][] {
  return doubleRoundRobin(ids).slice(0, ids.length - 1);
}

const KICKOFF_OFFSETS: [number, string][] = [[0, '06:35'], [0, '08:45'], [1, '04:05'], [1, '06:35'], [2, '03:35']];

function addDays(date: string, d: number): string {
  return new Date(Date.parse(`${date}T00:00:00Z`) + d * 86_400_000).toISOString().slice(0, 10);
}

export interface SeasonPlan { id: string; label: string; start: string; complete: boolean; mode: 'double' | 'single'; seed: number }

export interface GeneratedLeague { matches: Match[]; events: MatchEvent[] }

export function sampleEvents(matchId: Id, homeId: Id, awayId: Id, hs: Components, as: Components, rng: Rng): MatchEvent[] {
  const ev: MatchEvent[] = [];
  let n = 0;
  const push = (minute: number, type: MatchEvent['type'], teamId: Id) => ev.push({ id: `${matchId}:e${n++}`, matchId, minute, type, teamId });
  for (const [teamId, c] of [[homeId, hs], [awayId, as]] as const) {
    const tries = c.tries ?? 0, conv = c.conversions ?? 0;
    for (let i = 0; i < tries; i++) {
      const minute = 3 + Math.floor(rng.next() * 76);
      push(minute, 'try', teamId);
      if (i < conv) push(minute, 'conversion', teamId); else push(minute, 'missed-kick', teamId);
    }
    for (let i = 0; i < (c.penaltyGoals ?? 0); i++) push(2 + Math.floor(rng.next() * 77), 'penalty-goal', teamId);
    for (let i = 0; i < (c.dropGoals ?? 0); i++) push(5 + Math.floor(rng.next() * 72), 'drop-goal', teamId);
    if (rng.next() < 0.18) push(8 + Math.floor(rng.next() * 70), 'yellow-card', teamId);
    if (rng.next() < 0.015) push(10 + Math.floor(rng.next() * 65), 'red-card', teamId);
  }
  // Conversions should follow their try in the timeline.
  return ev.sort((a, b) => a.minute - b.minute || order(a.type) - order(b.type)).map((e, i) => ({ ...e, id: `${matchId}:e${i}` }));
}
const order = (t: MatchEvent['type']) => (t === 'try' ? 0 : t === 'conversion' || t === 'missed-kick' ? 1 : 2);

export function scoreFromEvents(events: MatchEvent[], homeId: Id): { home: number; away: number } {
  let home = 0, away = 0;
  for (const e of events) {
    const v = e.type === 'try' ? 5 : e.type === 'conversion' ? 2 : e.type === 'penalty-goal' || e.type === 'drop-goal' ? 3 : e.type === 'penalty-try' ? 7 : 0;
    if (e.teamId === homeId) home += v; else away += v;
  }
  return { home, away };
}

/**
 * Generate a full competition schedule across seasons. `asOf` is the demo clock: kick-offs before it are
 * finished, one match in progress is live (if `liveMinutes` set), later ones are scheduled.
 */
export function generateCompetition(opts: {
  competition: Id; prefix: string; seeds: TeamSeed[]; plans: SeasonPlan[]; asOf: string; seed: number; neutral?: boolean; liveMatchIndex?: { season: string; round: number; index: number; minute: number };
}): GeneratedLeague {
  const { competition, prefix, seeds, plans, asOf } = opts;
  const fit = trueFit(seeds, prefix);
  const ids = seeds.map((s) => `${prefix}${s.slug}`);
  const matches: Match[] = [], events: MatchEvent[] = [];
  for (const plan of plans) {
    const rng = makeRng(opts.seed ^ plan.seed);
    const rounds = plan.mode === 'double' ? doubleRoundRobin(ids) : singleRoundRobin(ids);
    rounds.forEach((round, ri) => {
      const date = addDays(plan.start, ri * 7);
      round.forEach(([homeId, awayId], mi) => {
        const [dayOff, time] = KICKOFF_OFFSETS[mi % KICKOFF_OFFSETS.length]!;
        const kickoffUtc = `${addDays(date, dayOff)}T${time}:00Z`;
        const id = `match:${plan.id}:r${ri + 1}-${mi + 1}`;
        const base: Match = {
          id, seasonId: plan.id, competitionId: competition, stageId: 'regular', round: ri + 1, homeId, awayId, neutral: !!opts.neutral && false, kickoffUtc,
          venueId: `venue:${homeId.replace(prefix, '')}`, status: 'scheduled', coverage: 'results', provenance: { sourceId: SYNTH_SOURCE, fetchedAt: asOf },
        };
        const startedMs = Date.parse(kickoffUtc), nowMs = Date.parse(asOf);
        const live = opts.liveMatchIndex && opts.liveMatchIndex.season === plan.id && opts.liveMatchIndex.round === ri + 1 && opts.liveMatchIndex.index === mi;
        if (startedMs > nowMs) { matches.push(base); return; }
        const g = sampleGame(fit, homeId, awayId, base.neutral, rng);
        const hc: Components = { ...g.homeComponents!, penaltyTries: 0 }, ac: Components = { ...g.awayComponents!, penaltyTries: 0 };
        const evs = sampleEvents(id, homeId, awayId, hc, ac, rng);
        const isCurrent = !plan.complete;
        if (live) {
          const minute = opts.liveMatchIndex!.minute;
          const partial = evs.filter((e) => e.minute <= minute);
          const sc = scoreFromEvents(partial, homeId);
          matches.push({ ...base, status: 'live', score: sc, live: { minute, period: '2nd half', updatedAt: new Date(nowMs - 20_000).toISOString(), delayedBySeconds: 0 }, coverage: 'events' });
          events.push(...partial);
          return;
        }
        const ht = scoreFromEvents(evs.filter((e) => e.minute <= 40), homeId);
        matches.push({
          ...base, status: 'finished', score: { home: g.home, away: g.away, halfTimeHome: ht.home, halfTimeAway: ht.away },
          scoring: { home: hc, away: ac }, coverage: isCurrent ? 'player-stats' : 'scoring', referee: isCurrent ? REFEREES[Math.floor(rng.next() * REFEREES.length)] : undefined,
        });
        if (isCurrent) events.push(...evs);
      });
    });
  }
  return { matches, events };
}

const REFEREES = ['A. Demo-Referee', 'B. Test-Official', 'C. Sample-Whistle', 'D. Synthetic-Ref'];

export type { Rng };
export { RULE_PRESETS };
export type SynthTypes = { Competition: Competition; Rules: CompetitionRules; Season: Season; Team: Team; Player: Player; Squad: Squad; Venue: Venue; DataBundle: DataBundle; Pos: Position; TS: TeamMatchStatistics; PS: PlayerMatchStatistics };
