import { describe, expect, it } from 'vitest';
import type { Match } from '../domain/types';
import { LeakageError, RESULT_LAG_MS, assertNoLeakage, evaluate, knownAt, verdicts, walkForward } from './backtest';
import { eloModel } from './elo';
import { MODELS } from './models';
import type { ModelSpec } from './model';
import { fm, synthLeague } from './testkit';

const league = synthLeague();

describe('leakage prevention', () => {
  it('knownAt excludes matches that have not finished by the prediction time', () => {
    const m = fm('1', 'A', 'B', 1, 0, undefined, undefined, { kickoffUtc: '2026-03-01T06:00:00Z' });
    expect(knownAt([m], new Date(Date.parse(m.kickoffUtc) + RESULT_LAG_MS - 1).toISOString())).toHaveLength(0);
    expect(knownAt([m], new Date(Date.parse(m.kickoffUtc) + RESULT_LAG_MS).toISOString())).toHaveLength(1);
  });
  it('assertNoLeakage rejects future training data, the target itself, and post-kick-off predictions', () => {
    const t = { id: 'T', kickoffUtc: '2026-03-08T06:00:00Z' };
    expect(() => assertNoLeakage([fm('F', 'A', 'B', 1, 0, undefined, undefined, { kickoffUtc: '2026-03-09T06:00:00Z' })], '2026-03-08T05:59:00Z', t)).toThrow(LeakageError);
    expect(() => assertNoLeakage([fm('T', 'A', 'B', 1, 0)], '2026-03-08T05:59:00Z', t)).toThrow(LeakageError);
    expect(() => assertNoLeakage([], '2026-03-08T06:00:00Z', t)).toThrow(LeakageError);
  });
  it('a model never sees results from the future in walk-forward fitting', () => {
    const seen: { asOf: string; latest: string }[] = [];
    const spy: ModelSpec = { id: 'spy', name: 'spy', description: '', fit: (train, asOf) => { seen.push({ asOf, latest: train.map((m) => m.kickoffUtc).sort().at(-1)! }); return eloModel.fit(train, asOf); } };
    walkForward(league, { models: [spy], minTrain: 40 });
    expect(seen.length).toBeGreaterThan(20);
    for (const s of seen) expect(Date.parse(s.latest) + RESULT_LAG_MS).toBeLessThanOrEqual(Date.parse(s.asOf));
  });
  it('predictions do not depend on the outcome of the match being predicted', () => {
    const target = league.filter((m) => m.status === 'finished').at(-1)!;
    const tampered: Match[] = league.map((m) => (m.id === target.id ? { ...m, score: { home: 99, away: 0 }, scoring: undefined } : m));
    const a = walkForward(league, { models: MODELS }).predictions.filter((p) => p.matchId === target.id);
    const b = walkForward(tampered, { models: MODELS }).predictions.filter((p) => p.matchId === target.id);
    expect(a.length).toBe(MODELS.length);
    for (const [i, p] of a.entries()) { expect(b[i]!.pHome).toBe(p.pHome); expect(b[i]!.expMargin).toBe(p.expMargin); }
  });
  it('snapshots are made before kick-off', () => {
    const { snapshots } = walkForward(league, { models: [eloModel] });
    const k = new Map(league.map((m) => [m.id, m.kickoffUtc]));
    expect(snapshots.length).toBeGreaterThan(100);
    for (const s of snapshots) expect(Date.parse(s.madeAt)).toBeLessThan(Date.parse(k.get(s.matchId)!));
  });
});

describe('evaluation', () => {
  const { predictions } = walkForward(league, { models: MODELS });
  const sums = MODELS.map((m) => evaluate(predictions, 'comp:t', m.id));
  it('metrics are finite and in range', () => {
    for (const s of sums) {
      expect(s.n).toBeGreaterThan(100);
      expect(s.accuracy).toBeGreaterThan(0.45); expect(s.accuracy).toBeLessThanOrEqual(1);
      expect(s.brier).toBeGreaterThan(0); expect(s.brier).toBeLessThan(1.2);
      expect(s.logLoss).toBeGreaterThan(0.5); expect(s.logLoss).toBeLessThan(1.3);
      expect(s.marginMae).toBeGreaterThan(5);
    }
  });
  it('a sensible model beats a coin-flip log loss (ln 3 ≈ 1.099 for 3-way uniform)', () => { expect(Math.min(...sums.map((s) => s.logLoss))).toBeLessThan(1.0); });
  it('calibration bins cover predictions and observed frequency tracks predicted for the best model', () => {
    const best = sums.reduce((a, b) => (a.logLoss < b.logLoss ? a : b));
    expect(best.calibration.reduce((a, b) => a + b.n, 0)).toBe(best.n);
    const big = best.calibration.filter((b) => b.n >= 30);
    for (const b of big) expect(Math.abs(b.observed - b.predicted)).toBeLessThan(0.2);
  });
  it('verdicts flag models that do not beat simpler ones', () => {
    const v = verdicts(sums, MODELS.map((m) => m.id));
    expect(v[0]!.message).toBe('Reference model.');
    for (const x of v.slice(1)) expect(x.message).toMatch(/improves on simpler models|does not improve/i);
    const fake = verdicts([{ ...sums[0]!, modelId: 'baseline', logLoss: 0.9 }, { ...sums[1]!, modelId: 'elo', logLoss: 1.0 }], ['baseline', 'elo']);
    expect(fake[1]!.message).toMatch(/does not improve/i);
  });
});
