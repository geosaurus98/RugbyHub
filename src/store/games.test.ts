import { describe, expect, it } from 'vitest';
import { bestStreak, currentStreak, emptyGames, pickAccuracy, recordResult } from './games';
import { fm } from '../engine/testkit';

describe('daily game streaks', () => {
  let s = emptyGames();
  for (const d of ['2026-12-01', '2026-12-02', '2026-12-03']) s = recordResult(s, d, 'trivia', true);
  s = recordResult(s, '2026-11-20', 'trivia', true);
  it('counts consecutive correct days through today, or yesterday if not yet played today', () => {
    expect(currentStreak(s, 'trivia', '2026-12-03')).toBe(3);
    expect(currentStreak(s, 'trivia', '2026-12-04')).toBe(3);
    expect(currentStreak(s, 'trivia', '2026-12-05')).toBe(0);
  });
  it('a wrong answer breaks the streak and only the first attempt of a day is scored', () => {
    const w = recordResult(s, '2026-12-04', 'trivia', false);
    expect(currentStreak(w, 'trivia', '2026-12-04')).toBe(0);
    expect(recordResult(w, '2026-12-04', 'trivia', true)).toBe(w);
  });
  it('best streak and per-game isolation', () => { expect(bestStreak(s, 'trivia')).toBe(3); expect(currentStreak(s, 'order', '2026-12-03')).toBe(0); });
  it('pick accuracy only counts settled matches', () => {
    const ms = [fm('a', 'H', 'A', 10, 3), fm('b', 'H', 'A', 3, 10), fm('c', 'H', 'A', 0, 0, undefined, undefined, { status: 'scheduled', score: undefined })];
    expect(pickAccuracy({ a: 'H', b: 'H', c: 'A' }, ms)).toEqual({ made: 3, settled: 2, correct: 1 });
  });
});
