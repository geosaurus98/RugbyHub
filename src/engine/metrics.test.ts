import { describe, expect, it } from 'vitest';
import type { PlayerMatchStatistics, TeamMatchStatistics } from '../domain/types';
import { aggregatePlayer, allMetrics, per80, percentile } from './metrics';
import { fm } from './testkit';

describe('advanced team metrics never treat missing data as zero', () => {
  const m1 = fm('1', 'A', 'B', 30, 10, 4, 1), m2 = fm('2', 'B', 'A', 20, 20, 2, 2);
  it('results-only inputs yield points metrics but undefined carry metrics', () => {
    const r = allMetrics('A', [m1, m2], []);
    expect(r.pointsPerMatch!.value).toBe(25);
    expect(r.triesPerMatch!.value).toBe(3);
    expect(r.metresPerCarry!.value).toBeUndefined();
    expect(r.metresPerCarry!.reason).toMatch(/Missing/);
    expect(r.scrumSuccess!.value).toBeUndefined();
  });
  it('uses only matches where all inputs exist and reports coverage', () => {
    const stats: TeamMatchStatistics[] = [{ matchId: '1', teamId: 'A', metresGained: 400, carries: 100 }, { matchId: '2', teamId: 'A', metresGained: 300 /* carries missing */ }];
    const r = allMetrics('A', [m1, m2], stats).metresPerCarry!;
    expect(r.value).toBe(4); expect(r.used).toBe(1); expect(r.total).toBe(2);
  });
  it('a stat of 0 is a real zero, distinct from missing', () => {
    const r = allMetrics('A', [m1], [{ matchId: '1', teamId: 'A', yellowCards: 0, redCards: 0 }]).cardsPerMatch!;
    expect(r.value).toBe(0);
  });
  it('opposition-dependent metrics need the opposition statistics', () => {
    const a = allMetrics('A', [m1], [{ matchId: '1', teamId: 'A', penaltiesConceded: 8 }]).penaltyDiff!;
    expect(a.value).toBeUndefined();
    const b = allMetrics('A', [m1], [{ matchId: '1', teamId: 'A', penaltiesConceded: 8 }, { matchId: '1', teamId: 'B', penaltiesConceded: 11 }]).penaltyDiff!;
    expect(b.value).toBe(3);
  });
  it('tackle completion is a ratio of made/(made+missed)', () => {
    expect(allMetrics('A', [m1], [{ matchId: '1', teamId: 'A', tacklesMade: 90, tacklesMissed: 10 }]).tackleCompletion!.value).toBe(90);
  });
});

describe('player aggregation', () => {
  const rows: PlayerMatchStatistics[] = [
    { matchId: '1', playerId: 'p', teamId: 'A', shirt: 1, minutes: 80, tackles: 10, offloads: 2 },
    { matchId: '2', playerId: 'p', teamId: 'A', shirt: 1, minutes: 40, tackles: 5 /* offloads unavailable */ },
  ];
  const t = aggregatePlayer('p', rows);
  it('sums only supplied values and per-80 uses only minutes with data', () => {
    expect(t.totals.tackles).toEqual({ sum: 15, matches: 2, minutes: 120 });
    expect(per80(t, 'tackles')).toBeCloseTo(10, 9);
    expect(per80(t, 'offloads')).toBeCloseTo(2, 9); // 2 offloads in the 80 minutes where recorded — not diluted by the 40 unknown minutes
    expect(per80(t, 'lineBreaks')).toBeUndefined();
  });
  it('percentile needs a minimum population', () => {
    expect(percentile(5, [1, 2, 3])).toBeUndefined();
    expect(percentile(5, [1, 2, 3, 4, 6])).toBe(80);
  });
});
