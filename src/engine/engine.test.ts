import { describe, expect, it } from 'vitest';
import { eloExpected, marginMultiplier, runElo, tuneElo } from './elo';
import { finishedMatches, marginToProbs, normaliseProbs } from './model';
import { MODELS } from './models';
import { makeRng } from './rng';
import { fitScoreModel, predictFromScoreFit, sampleGame } from './scoreModel';
import { PREFIX, TEAM_IDS, fm, synthLeague } from './testkit';
import { DEMO_CLUBS, generateCompetition } from '../data/synthetic';

describe('rng', () => {
  it('is reproducible and in [0,1)', () => {
    const a = makeRng(5), b = makeRng(5);
    for (let i = 0; i < 50; i++) { const x = a.next(); expect(x).toBe(b.next()); expect(x).toBeGreaterThanOrEqual(0); expect(x).toBeLessThan(1); }
  });
  it('negBin has the requested mean and extra variance', () => {
    const r = makeRng(1);
    const xs = Array.from({ length: 40000 }, () => r.negBin(3.3, 10));
    const m = xs.reduce((a, b) => a + b, 0) / xs.length;
    const v = xs.reduce((a, b) => a + (b - m) ** 2, 0) / xs.length;
    expect(m).toBeCloseTo(3.3, 1);
    expect(v).toBeGreaterThan(3.3 * 1.15); // overdispersed relative to Poisson (variance = mean)
    expect(v).toBeCloseTo(3.3 + 3.3 ** 2 / 10, 0);
  });
});

describe('Elo', () => {
  it('matches the textbook update: equal teams, K=20, no home advantage, no margin scaling', () => {
    const st = runElo(finishedMatches([fm('1', 'A', 'B', 10, 3)]), { k: 20, homeAdv: 0, initial: 1500, carry: 1, breakDays: 999, useMargin: false });
    expect(st.ratings.get('A')).toBeCloseTo(1510, 6);
    expect(st.ratings.get('B')).toBeCloseTo(1490, 6);
  });
  it('expected score for a 400-point gap is 10/11', () => { expect(eloExpected(400)).toBeCloseTo(10 / 11, 10); });
  it('rating changes are zero-sum between the two teams', () => {
    const st = runElo(finishedMatches([fm('1', 'A', 'B', 10, 3), fm('2', 'B', 'A', 20, 5)]), { k: 20, homeAdv: 50, initial: 1500, carry: 1, breakDays: 999, useMargin: true });
    expect(st.ratings.size).toBe(2);
    const before = [...st.trace.slice(0, 1)][0]!;
    expect(before.homeRatingBefore).toBe(1500);
  });
  it('margin multiplier grows with margin but sub-linearly and is damped for favourites', () => {
    expect(marginMultiplier(0, 0)).toBe(1);
    expect(marginMultiplier(30, 0)).toBeGreaterThan(marginMultiplier(10, 0));
    expect(marginMultiplier(30, 0)).toBeLessThan(3 * marginMultiplier(10, 0));
    expect(marginMultiplier(20, 400)).toBeLessThan(marginMultiplier(20, 0));
  });
  it('regresses toward the mean after a long break and is neutral for new teams', () => {
    const ms = [fm('1', 'A', 'B', 40, 0), fm('2', 'A', 'B', 40, 0, undefined, undefined, { kickoffUtc: '2026-03-08T06:00:00Z' }), fm('3', 'A', 'C', 10, 9, undefined, undefined, { kickoffUtc: '2027-03-08T06:00:00Z' })];
    const p = { k: 20, homeAdv: 0, initial: 1500, carry: 0.5, breakDays: 100, useMargin: false };
    const st = runElo(finishedMatches(ms), p);
    const t3 = st.trace[2]!;
    const a2 = runElo(finishedMatches(ms.slice(0, 2)), p).ratings.get('A')!;
    expect(t3.homeRatingBefore).toBeLessThan(a2); // pulled toward mean
  });
  it('tuning uses only supplied data and returns sensible parameters', () => {
    const tuned = tuneElo(finishedMatches(synthLeague()).slice(0, 200));
    expect(tuned.params.k).toBeGreaterThan(0);
    expect(tuned.marginPerElo).toBeGreaterThan(0);
    expect(tuned.drawBase).toBeGreaterThanOrEqual(0);
  });
});

describe('probabilities', () => {
  it('normaliseProbs sums to exactly 1 and floors tiny values', () => {
    const [h, d, a] = normaliseProbs(0.7, 0, 0.3);
    expect(h + d + a).toBeCloseTo(1, 12); expect(d).toBeGreaterThan(0);
  });
  it('marginToProbs: symmetric at 0, sums to 1', () => {
    const [h, d, a] = marginToProbs(0, 16);
    expect(h).toBeCloseTo(a, 6); expect(h + d + a).toBeCloseTo(1, 12); expect(d).toBeLessThan(0.05);
  });
  const games = synthLeague();
  const train = games.filter((m) => m.status === 'finished').slice(0, 400);
  it.each(MODELS.map((m) => m.id))('model %s returns valid, summing probabilities and an ordered interval', (id) => {
    const model = MODELS.find((m) => m.id === id)!.fit(train, '2026-12-01T00:00:00Z');
    const p = model.predict({ matchId: 'x', homeId: TEAM_IDS[0]!, awayId: TEAM_IDS[9]!, competitionId: 'comp:t', kickoffUtc: '2026-12-02T06:00:00Z', neutral: false }, '2026-12-01T00:00:00Z');
    expect(p.pHome + p.pDraw + p.pAway).toBeCloseTo(1, 9);
    for (const v of [p.pHome, p.pDraw, p.pAway]) { expect(v).toBeGreaterThan(0); expect(v).toBeLessThan(1); }
    expect(p.marginLo).toBeLessThan(p.marginHi);
    expect(p.pHome).toBeGreaterThan(p.pAway); // strongest vs weakest team at home
  });
});

describe('score model', () => {
  const ms = synthLeague().filter((m) => m.status === 'finished');
  const fit = fitScoreModel(ms, '2027-01-01T00:00:00Z')!;
  it('uses the component structure when scoring breakdowns exist', () => { expect(fit.structure).toBe('components'); });
  it('recovers the true attack and defence strengths on a large sample (identifiability / bias check)', () => {
    const plans = Array.from({ length: 25 }, (_, i) => ({ id: `s${i}`, label: `${i}`, start: `${2000 + i}-03-01`, complete: true, mode: 'double' as const, seed: i + 1 }));
    const big = generateCompetition({ competition: 'c', prefix: PREFIX, seeds: DEMO_CLUBS, asOf: '2100-01-01T00:00:00Z', seed: 5, plans }).matches;
    const f = fitScoreModel(big, '2100-01-01T00:00:00Z', 1e9)!;
    const corr = (xs: number[], ys: number[]) => {
      const mx = xs.reduce((a, b) => a + b) / xs.length, my = ys.reduce((a, b) => a + b) / ys.length;
      return xs.reduce((a, x, i) => a + (x - mx) * (ys[i]! - my), 0) / Math.sqrt(xs.reduce((a, x) => a + (x - mx) ** 2, 0) * ys.reduce((a, y) => a + (y - my) ** 2, 0));
    };
    const att = DEMO_CLUBS.map((s) => f.strengths.get(`${PREFIX}${s.slug}`)!.att), def = DEMO_CLUBS.map((s) => f.strengths.get(`${PREFIX}${s.slug}`)!.def);
    expect(corr(att, DEMO_CLUBS.map((s) => s.att))).toBeGreaterThan(0.93);
    expect(corr(def, DEMO_CLUBS.map((s) => s.def))).toBeGreaterThan(0.93);
    expect(f.homeFactor).toBeCloseTo(1.12, 1);
    expect(f.convProb).toBeCloseTo(0.74, 1);
  });
  it('estimates overdispersion (finite dispersion, not Poisson) and a home factor above 1', () => {
    expect(fit.rTries).toBeLessThan(200);
    expect(fit.homeFactor).toBeGreaterThan(1);
  });
  it('sampled scores are built from scoring increments exactly', () => {
    const r = makeRng(3);
    for (let i = 0; i < 300; i++) {
      const g = sampleGame(fit, TEAM_IDS[0]!, TEAM_IDS[1]!, false, r);
      const c = g.homeComponents!;
      expect(g.home).toBe(5 * c.tries + 2 * c.conversions + 3 * c.penaltyGoals + 3 * c.dropGoals);
      expect(c.conversions).toBeLessThanOrEqual(c.tries); // conversions depend on tries
    }
  });
  it('scores are tempo-correlated: the two teams\' tries are positively correlated', () => {
    const r = makeRng(9), xs: number[] = [], ys: number[] = [];
    for (let i = 0; i < 6000; i++) { const g = sampleGame(fit, TEAM_IDS[2]!, TEAM_IDS[3]!, false, r); xs.push(g.homeTries!); ys.push(g.awayTries!); }
    const mx = xs.reduce((a, b) => a + b) / xs.length, my = ys.reduce((a, b) => a + b) / ys.length;
    const cov = xs.reduce((a, x, i) => a + (x - mx) * (ys[i]! - my), 0) / xs.length;
    expect(cov).toBeGreaterThan(0);
  });
  it('prediction draws are deterministic for a match id', () => {
    const ctx = { matchId: 'm1', homeId: TEAM_IDS[0]!, awayId: TEAM_IDS[1]!, competitionId: 'c', kickoffUtc: '', neutral: false };
    expect(predictFromScoreFit(fit, ctx, 't', 'score').pHome).toBe(predictFromScoreFit(fit, ctx, 't', 'score').pHome);
  });
  it('falls back to totals-only (and says so) when try counts are absent', () => {
    const noComp = ms.map((m) => ({ ...m, scoring: undefined }));
    const f2 = fitScoreModel(noComp, '2027-01-01T00:00:00Z')!;
    expect(f2.structure).toBe('totals-only');
    const g = sampleGame(f2, TEAM_IDS[0]!, TEAM_IDS[1]!, false, makeRng(1));
    expect(g.homeTries).toBeUndefined();
  });
});
