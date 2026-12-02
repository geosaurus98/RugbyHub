import { describe, expect, it } from 'vitest';
import type { MatchEvent } from '../domain/types';
import { keyMoments, liveWinProbability, recentScoring, scoreProgression } from './live';
import { fitScoreModel } from './scoreModel';
import { TEAM_IDS, synthLeague } from './testkit';

const fit = fitScoreModel(synthLeague().filter((m) => m.status === 'finished'), '2026-12-01T00:00:00Z')!;
const base = { homeId: TEAM_IDS[0]!, awayId: TEAM_IDS[1]!, neutral: false };

describe('live win probability', () => {
  it('sums to 1, favours the leader, and sharpens as time runs out', () => {
    const early = liveWinProbability(fit, { ...base, minute: 10, home: 7, away: 0 });
    const late = liveWinProbability(fit, { ...base, minute: 70, home: 7, away: 0 });
    for (const p of [early, late]) expect(p.pHome + p.pDraw + p.pAway).toBeCloseTo(1, 9);
    expect(late.pHome).toBeGreaterThan(early.pHome);
    expect(early.pHome).toBeGreaterThan(early.pAway);
  });
  it('is deterministic given the seed and exact at full time', () => {
    expect(liveWinProbability(fit, { ...base, minute: 40, home: 0, away: 0 })).toEqual(liveWinProbability(fit, { ...base, minute: 40, home: 0, away: 0 }));
    expect(liveWinProbability(fit, { ...base, minute: 80, home: 10, away: 12 })).toEqual({ pHome: 0, pDraw: 0, pAway: 1 });
    expect(liveWinProbability(fit, { ...base, minute: 80, home: 12, away: 12 })).toEqual({ pHome: 0, pDraw: 1, pAway: 0 });
  });
});

describe('event insights', () => {
  const ev = (minute: number, type: MatchEvent['type'], teamId: string): MatchEvent => ({ id: `${minute}${type}${teamId}`, matchId: 'm', minute, type, teamId });
  const events = [ev(5, 'try', 'H'), ev(5, 'conversion', 'H'), ev(20, 'try', 'A'), ev(20, 'conversion', 'A'), ev(30, 'try', 'A'), ev(30, 'conversion', 'A'), ev(50, 'red-card', 'H'), ev(60, 'try', 'H')];
  it('progression is cumulative and ignores non-scoring events', () => {
    expect(scoreProgression(events, 'H').at(-1)).toEqual({ minute: 60, home: 12, away: 14 });
  });
  it('reports lead changes, unanswered runs and red cards that the events support', () => {
    const k = keyMoments(events, 'H', (id) => id);
    expect(k.some((x) => x.kind === 'lead-change' && x.minute === 30)).toBe(true);
    expect(k.some((x) => x.kind === 'run' && /14 unanswered/.test(x.text))).toBe(true);
    expect(k.some((x) => x.kind === 'card' && x.minute === 50)).toBe(true);
  });
  it('recent scoring window', () => { expect(recentScoring(events, 'H', 60, 10)).toEqual({ home: 5, away: 0 }); });
});
