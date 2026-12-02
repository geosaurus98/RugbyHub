import { describe, expect, it } from 'vitest';
import { DEMO_CLUBS, generateCompetition } from './synthetic';

describe('synthetic generator', () => {
  const gen = () => generateCompetition({ competition: 'comp:t', prefix: 'team:t-', seeds: DEMO_CLUBS, asOf: '2026-12-04T07:30:00Z', seed: 7, plans: [{ id: 's1', label: '1', start: '2026-09-04', complete: false, mode: 'double', seed: 1 }] });
  it('is deterministic', () => { expect(gen().matches.map((m) => m.score)).toEqual(gen().matches.map((m) => m.score)); });
  it('components add up to the final score exactly', () => {
    for (const m of gen().matches.filter((x) => x.status === 'finished')) {
      const f = (c: NonNullable<typeof m.scoring>['home']) => 5 * c.tries! + 2 * c.conversions! + 3 * (c.penaltyGoals! + c.dropGoals!);
      expect(f(m.scoring!.home), m.id).toBe(m.score!.home);
      expect(f(m.scoring!.away), m.id).toBe(m.score!.away);
    }
  });
});
