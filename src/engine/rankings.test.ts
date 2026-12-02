import { describe, expect, it } from 'vitest';
import type { Player, PlayerMatchStatistics } from '../domain/types';
import { RANKINGS, rankRole, metricValue } from './rankings';
import { aggregatePlayer } from './metrics';

const mk = (id: string, position: Player['position']): Player => ({ id, name: id, position, careerTeams: [], aliases: [], providerIds: {} });
const row = (playerId: string, o: Partial<PlayerMatchStatistics>): PlayerMatchStatistics => ({ matchId: 'm', playerId, teamId: 't', shirt: 1, minutes: 80, ...o });
const prop = RANKINGS.find((r) => r.role === 'prop')!;

describe('position-relative rankings', () => {
  const players = ['a', 'b', 'c', 'd', 'e', 'f'].map((id) => mk(id, 'prop')).concat([mk('w', 'wing')]);
  const rows = [
    ...['a', 'b', 'c', 'd', 'e', 'f'].flatMap((id, i) => [row(id, { tackles: 4 + i * 2, carries: 5, metresGained: 10, penaltiesConceded: 1 })]),
    row('w', { tackles: 99, carries: 99 }),
  ];
  it('ranks only within the role group and orders by composite', () => {
    const r = rankRole(prop, players, rows, 60);
    expect(r.map((x) => x.playerId)).not.toContain('w');
    expect(r[0]!.playerId).toBe('f');
    expect(r.at(-1)!.playerId).toBe('a');
  });
  it('applies the minimum-minutes filter', () => {
    const lowMin = rows.map((x) => (x.playerId === 'f' ? { ...x, minutes: 20 } : x));
    expect(rankRole(prop, players, lowMin, 60).map((x) => x.playerId)).not.toContain('f');
  });
  it('does not rank a player whose metrics cover < 60% of the weight (missing ≠ zero)', () => {
    const sparse = rows.map((x) => (x.playerId === 'c' ? { playerId: 'c', matchId: 'm', teamId: 't', shirt: 1, minutes: 80, tackles: 8 } : x));
    const c = rankRole(prop, players, sparse, 60).find((x) => x.playerId === 'c')!;
    expect(c.weightCoverage).toBeCloseTo(3 / 7, 6);
    expect(c.score).toBeUndefined();
  });
  it('inverts "lower is better" metrics', () => {
    const rs = rows.map((x) => (x.playerId === 'a' ? { ...x, penaltiesConceded: 0 } : { ...x, penaltiesConceded: 5 }));
    const a = rankRole(prop, players, rs, 60).find((x) => x.playerId === 'a')!;
    expect(a.parts.find((p) => p.label.startsWith('Penalties'))!.percentile).toBeGreaterThan(80);
  });
  it('goal-kick percentage needs a minimum number of attempts', () => {
    const t = aggregatePlayer('k', [row('k', { conversionsMade: 3, conversionsAttempted: 4 })]);
    expect(metricValue(t, 'goalKickPct')).toBeUndefined();
    const t2 = aggregatePlayer('k', [row('k', { conversionsMade: 6, conversionsAttempted: 8 })]);
    expect(metricValue(t2, 'goalKickPct')).toBe(0.75);
  });
  it('every ranking documents what it cannot measure', () => { for (const r of RANKINGS) expect(r.caveat.length).toBeGreaterThan(20); });
});
