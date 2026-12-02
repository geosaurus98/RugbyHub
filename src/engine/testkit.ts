import type { Match } from '../domain/types';
import { DEMO_CLUBS, generateCompetition } from '../data/synthetic';

export const PREFIX = 'team:t-';
export const TEAM_IDS = DEMO_CLUBS.map((s) => `${PREFIX}${s.slug}`);

/** Synthetic league: two completed seasons + one partly played. */
export function synthLeague(seed = 11): Match[] {
  return generateCompetition({
    competition: 'comp:t', prefix: PREFIX, seeds: DEMO_CLUBS, asOf: '2026-12-04T07:30:00Z', seed,
    plans: [
      { id: 's2024', label: '2024', start: '2024-03-01', complete: true, mode: 'double', seed: 1 },
      { id: 's2025', label: '2025', start: '2025-03-01', complete: true, mode: 'double', seed: 2 },
      { id: 's2026', label: '2026', start: '2026-09-04', complete: false, mode: 'double', seed: 3 },
    ],
  }).matches;
}

export function fm(id: string, h: string, a: string, hs: number, as: number, ht?: number, at?: number, extra: Partial<Match> = {}): Match {
  return {
    id, seasonId: 's', competitionId: 'c', stageId: 'regular', round: 1, homeId: h, awayId: a, neutral: false, kickoffUtc: '2026-03-01T06:00:00Z', status: 'finished',
    score: { home: hs, away: as }, scoring: ht === undefined || at === undefined ? undefined : { home: { tries: ht }, away: { tries: at } }, coverage: 'scoring', provenance: { sourceId: 'src:test', fetchedAt: '2026-03-01T00:00:00Z' }, ...extra,
  };
}
