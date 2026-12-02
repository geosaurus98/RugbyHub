import type { EvaluationSummary, Id, Match, Prediction } from '../domain/types';
import { finishedMatches, type FinishedMatch, type ModelSpec } from './model';

/** A result is only treated as known this long after kick-off (match length + reporting lag). */
export const RESULT_LAG_MS = 3 * 3_600_000;

export class LeakageError extends Error {}

/** Matches whose result could genuinely have been known at `madeAt`. */
export function knownAt(matches: Match[], madeAt: string, competitionId?: Id): FinishedMatch[] {
  const t = Date.parse(madeAt);
  return finishedMatches(matches).filter((m) => (!competitionId || m.competitionId === competitionId) && Date.parse(m.kickoffUtc) + RESULT_LAG_MS <= t);
}

export function assertNoLeakage(train: Match[], madeAt: string, target: { id: Id; kickoffUtc: string }): void {
  if (Date.parse(madeAt) >= Date.parse(target.kickoffUtc)) throw new LeakageError(`prediction for ${target.id} made at/after kick-off`);
  for (const m of train) {
    if (m.id === target.id) throw new LeakageError(`training set contains the target match ${target.id}`);
    if (Date.parse(m.kickoffUtc) + RESULT_LAG_MS > Date.parse(madeAt)) throw new LeakageError(`training match ${m.id} not yet complete at ${madeAt}`);
  }
}

export interface ScoredPrediction extends Prediction {
  competitionId: Id;
  seasonId: Id;
  outcome: 'H' | 'D' | 'A';
  actualHome: number;
  actualAway: number;
}

export interface BacktestOptions {
  models: ModelSpec[];
  /** Matches needed in a competition before predictions start. */
  minTrain?: number;
  /** Only score matches kicking off at or after this instant. */
  from?: string;
}

/**
 * Walk-forward backtest. Predictions are grouped by UTC day; for each group, every model is refitted on results
 * that were complete one minute before the earliest kick-off of that group, then predicts the group.
 */
export function walkForward(matches: Match[], opts: BacktestOptions): { predictions: ScoredPrediction[]; snapshots: Prediction[] } {
  const minTrain = opts.minTrain ?? 40;
  const fm = finishedMatches(matches);
  const byComp = new Map<Id, FinishedMatch[]>();
  for (const m of fm) (byComp.get(m.competitionId) ?? byComp.set(m.competitionId, []).get(m.competitionId)!).push(m);

  const predictions: ScoredPrediction[] = [];
  for (const [, comp] of byComp) {
    const days = new Map<string, FinishedMatch[]>();
    for (const m of comp) (days.get(m.kickoffUtc.slice(0, 10)) ?? days.set(m.kickoffUtc.slice(0, 10), []).get(m.kickoffUtc.slice(0, 10))!).push(m);
    for (const [, group] of [...days.entries()].sort(([a], [b]) => a.localeCompare(b))) {
      const first = group[0]!;
      const madeAt = new Date(Date.parse(first.kickoffUtc) - 60_000).toISOString();
      const train = knownAt(comp, madeAt);
      if (train.length < minTrain) continue;
      if (opts.from && first.kickoffUtc < opts.from) continue;
      for (const m of group) assertNoLeakage(train, madeAt, m);
      for (const spec of opts.models) {
        const trained = spec.fit(train, madeAt);
        for (const m of group) {
          const p = trained.predict({ matchId: m.id, homeId: m.homeId, awayId: m.awayId, competitionId: m.competitionId, kickoffUtc: m.kickoffUtc, neutral: m.neutral }, madeAt);
          predictions.push({ ...p, competitionId: m.competitionId, seasonId: m.seasonId, outcome: m.score.home > m.score.away ? 'H' : m.score.home < m.score.away ? 'A' : 'D', actualHome: m.score.home, actualAway: m.score.away });
        }
      }
    }
  }
  const snapshots: Prediction[] = predictions.map((p) => ({
    matchId: p.matchId, modelId: p.modelId, madeAt: p.madeAt, pHome: p.pHome, pDraw: p.pDraw, pAway: p.pAway, expHome: p.expHome, expAway: p.expAway,
    expMargin: p.expMargin, marginLo: p.marginLo, marginHi: p.marginHi, factors: [],
  }));
  return { predictions, snapshots };
}

const favBucket = (p: number) => (p < 0.6 ? '50–60%' : p < 0.7 ? '60–70%' : p < 0.8 ? '70–80%' : '80%+');

export function evaluate(preds: ScoredPrediction[], competitionId: Id, modelId: string): EvaluationSummary {
  const ps = preds.filter((p) => p.modelId === modelId && p.competitionId === competitionId);
  const n = ps.length;
  const empty = { n: 0, accuracy: NaN, logLoss: NaN };
  if (!n) return { competitionId, modelId, n: 0, accuracy: NaN, brier: NaN, logLoss: NaN, scoreMae: NaN, marginMae: NaN, calibration: [], bySeason: {}, byFavourite: {} };
  const probOf = (p: ScoredPrediction) => (p.outcome === 'H' ? p.pHome : p.outcome === 'D' ? p.pDraw : p.pAway);
  const brier1 = (p: ScoredPrediction) => (p.pHome - +(p.outcome === 'H')) ** 2 + (p.pDraw - +(p.outcome === 'D')) ** 2 + (p.pAway - +(p.outcome === 'A')) ** 2;
  const decisive = (xs: ScoredPrediction[]) => xs.filter((p) => p.outcome !== 'D');
  const acc = (xs: ScoredPrediction[]) => { const d = decisive(xs); return d.length ? d.filter((p) => (p.pHome >= p.pAway ? 'H' : 'A') === p.outcome).length / d.length : NaN; };
  const ll = (xs: ScoredPrediction[]) => xs.reduce((a, p) => a - Math.log(probOf(p)), 0) / (xs.length || 1);
  const withScores = ps.filter((p) => p.expHome !== undefined && p.expAway !== undefined);
  const group = (key: (p: ScoredPrediction) => string) => {
    const out: Record<string, { n: number; accuracy: number; logLoss: number }> = {};
    for (const k of new Set(ps.map(key))) { const xs = ps.filter((p) => key(p) === k); out[k] = { n: xs.length, accuracy: acc(xs), logLoss: ll(xs) }; }
    return out;
  };
  const calibration = Array.from({ length: 10 }, (_, i) => {
    const lo = i / 10, hi = (i + 1) / 10;
    const xs = ps.filter((p) => p.pHome >= lo && (i === 9 ? p.pHome <= hi : p.pHome < hi));
    return { lo, hi, n: xs.length, predicted: xs.length ? xs.reduce((a, p) => a + p.pHome, 0) / xs.length : NaN, observed: xs.length ? xs.filter((p) => p.outcome === 'H').length / xs.length : NaN };
  }).filter((b) => b.n > 0);
  void empty;
  return {
    competitionId, modelId, n, accuracy: acc(ps), brier: ps.reduce((a, p) => a + brier1(p), 0) / n, logLoss: ll(ps),
    scoreMae: withScores.length ? withScores.reduce((a, p) => a + (Math.abs(p.expHome! - p.actualHome) + Math.abs(p.expAway! - p.actualAway)) / 2, 0) / withScores.length : NaN,
    marginMae: ps.reduce((a, p) => a + Math.abs(p.expMargin - (p.actualHome - p.actualAway)), 0) / n,
    calibration, bySeason: group((p) => p.seasonId), byFavourite: group((p) => favBucket(Math.max(p.pHome, p.pAway))),
  };
}

export interface Verdict { modelId: string; vsBaselineLogLoss: number; beatsBaseline: boolean; message: string }

/** Honest model comparison: reports when added complexity fails to beat simpler models. */
export function verdicts(summaries: EvaluationSummary[], order: string[]): Verdict[] {
  const base = summaries.find((s) => s.modelId === 'baseline');
  return summaries.map((s) => {
    const d = base ? s.logLoss - base.logLoss : NaN;
    const idx = order.indexOf(s.modelId);
    const simpler = summaries.filter((o) => order.indexOf(o.modelId) < idx);
    const bestSimpler = simpler.length ? simpler.reduce((a, b) => (a.logLoss < b.logLoss ? a : b)) : undefined;
    const beats = !!bestSimpler && s.logLoss < bestSimpler.logLoss;
    let message = '';
    if (s.modelId === 'baseline') message = 'Reference model.';
    else if (!base || !Number.isFinite(d)) message = 'No baseline to compare.';
    else if (bestSimpler && !beats) message = `Does NOT improve on simpler model "${bestSimpler.modelId}" (log loss ${s.logLoss.toFixed(3)} vs ${bestSimpler.logLoss.toFixed(3)}).`;
    else message = `Improves on simpler models (log loss ${s.logLoss.toFixed(3)}; baseline ${base.logLoss.toFixed(3)}).`;
    return { modelId: s.modelId, vsBaselineLogLoss: d, beatsBaseline: Number.isFinite(d) && d < 0, message };
  });
}
