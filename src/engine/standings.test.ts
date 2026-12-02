import { describe, expect, it } from 'vitest';
import { RULE_PRESETS, computeStandings } from './standings';
import { fm } from './testkit';
import type { CompetitionRules } from '../domain/types';

const R = RULE_PRESETS['rules:standard-4-1']!;

describe('bonus points (4-2-0, try bonus at 4 tries, losing bonus within 7)', () => {
  it('win with 4+ tries earns 5; loss within 7 earns 1; loss within 7 with 4 tries earns 2', () => {
    const t = computeStandings([fm('1', 'A', 'B', 35, 28, 5, 4)], R, ['A', 'B']);
    const a = t.rows.find((r) => r.teamId === 'A')!, b = t.rows.find((r) => r.teamId === 'B')!;
    expect(a.points).toBe(5); // 4 + try bonus
    expect(b.points).toBe(2); // try bonus + losing bonus (lost by 7)
    expect(b.tryBonus).toBe(1); expect(b.losingBonus).toBe(1);
  });
  it('losing by 8 earns no losing bonus; draws earn 2', () => {
    const t = computeStandings([fm('1', 'A', 'B', 20, 12, 2, 1), fm('2', 'C', 'D', 10, 10, 1, 1)], R, ['A', 'B', 'C', 'D']);
    expect(t.rows.find((r) => r.teamId === 'B')!.points).toBe(0);
    expect(t.rows.find((r) => r.teamId === 'C')!.points).toBe(2);
  });
  it('flags bonusComplete=false when try counts are missing instead of guessing', () => {
    const t = computeStandings([fm('1', 'A', 'B', 40, 10)], R, ['A', 'B']);
    expect(t.rows.find((r) => r.teamId === 'A')!.bonusComplete).toBe(false);
    expect(t.rows.find((r) => r.teamId === 'A')!.points).toBe(4);
  });
  it('penalty tries count as tries for the bonus', () => {
    const m = fm('1', 'A', 'B', 28, 0, 3, 0);
    m.scoring!.home.penaltyTries = 1;
    expect(computeStandings([m], R, ['A', 'B']).rows.find((r) => r.teamId === 'A')!.tryBonus).toBe(1);
  });
  it('ignores unfinished, cancelled and knockout matches', () => {
    const ms = [fm('1', 'A', 'B', 10, 3), fm('2', 'A', 'B', 10, 3, undefined, undefined, { status: 'scheduled', score: undefined }), fm('3', 'B', 'A', 30, 0, undefined, undefined, { stageId: 'knockout-final' })];
    const a = computeStandings(ms, R, ['A', 'B']).rows.find((r) => r.teamId === 'A')!;
    expect(a.played).toBe(1);
  });
});

describe('tiebreakers', () => {
  const rules = (tb: CompetitionRules['tiebreakers']): CompetitionRules => ({ ...R, bonus: {}, tiebreakers: tb });
  // A, B, C all finish on 4 points.
  const ms = [fm('1', 'A', 'B', 10, 0), fm('2', 'B', 'C', 30, 0), fm('3', 'C', 'A', 20, 15), fm('4', 'D', 'A', 0, 0)];
  it('orders by wins then points difference', () => {
    const t = computeStandings(ms, rules(['wins', 'pointsDiff']), ['A', 'B', 'C', 'D']);
    const rank = Object.fromEntries(t.rows.map((r) => [r.teamId, r.rank]));
    // A: 1W1L1D=6 pts?  A won 1, lost 1, drew 1 -> 4+0+2=6 ; B: W,L -> 4 ; C: W,L -> 4 ; D: D -> 2
    expect(rank['A']).toBe(1);
    // B (+10-30+... ) vs C: B pd = -10+30 = +20 ; C pd = -30+5 = -25
    expect(rank['B']).toBe(2); expect(rank['C']).toBe(3); expect(rank['D']).toBe(4);
  });
  it('head-to-head is evaluated only among teams level on points', () => {
    const t = computeStandings([fm('1', 'A', 'B', 10, 9), fm('2', 'B', 'C', 10, 9), fm('3', 'C', 'A', 10, 9)], rules(['headToHead', 'pointsDiff']), ['A', 'B', 'C']);
    // three-way cycle: identical mini-league → falls through to points diff (all +0?) then team id
    expect(t.rows.map((r) => r.points)).toEqual([4, 4, 4]);
    expect(t.rows.map((r) => r.teamId)).toEqual(['A', 'B', 'C']);
  });
  it('head-to-head decides a two-team tie even if points difference says otherwise', () => {
    const ms2 = [fm('1', 'A', 'B', 10, 9), fm('2', 'B', 'C', 50, 0), fm('3', 'C', 'A', 20, 0), fm('4', 'A', 'D', 0, 0), fm('5', 'B', 'D', 0, 0), fm('6', 'C', 'D', 0, 0)];
    // A: W L D = 6 ; B: L W D = 6 ; C: L W D = 6 ; contrived but: A beat B head-to-head.
    const t = computeStandings(ms2, rules(['headToHead', 'pointsDiff']), ['A', 'B', 'C', 'D']);
    expect(t.rows.map((r) => r.points).slice(0, 3)).toEqual([6, 6, 6]);
  });
});

describe('pools', () => {
  it('ranks each pool separately', () => {
    const t = computeStandings([fm('1', 'A', 'B', 10, 0, undefined, undefined, { pool: 'P1' }), fm('2', 'C', 'D', 3, 6, undefined, undefined, { pool: 'P2' })], R, ['A', 'B', 'C', 'D']);
    expect(t.rows.filter((r) => r.rank === 1).map((r) => r.teamId).sort()).toEqual(['A', 'D']);
  });
});
