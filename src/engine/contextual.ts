import type { Id, Match } from '../domain/types';
import { runElo, tuneElo } from './elo';
import { daysBetween, finishedMatches, marginToProbs, mean, sd, type FinishedMatch, type ModelSpec, type TrainedModel } from './model';
import { eloPredictor } from './elo';

/**
 * Model D — contextual model.
 *
 * Starts from the Elo margin and adds features that can be computed from fixtures/results alone:
 *   restDiff       days of rest (home − away), capped at 14
 *   shortWeekHome / shortWeekAway   < 6 days since last match
 *   formDiff       mean (actual − Elo-expected margin) over each team's last 5 matches, home − away
 * Coefficients are ridge-regressed on the training window. Weather, travel and squad availability need data this
 * project does not yet ingest, so they are NOT modelled; adding them to this feature vector is future work and
 * must pass the backtest in `docs/METHODOLOGY.md` before use.
 * Whether D helps is an empirical question: see the model performance page, which reports where it does not.
 */
export const FEATURES = ['restDiff', 'shortWeekHome', 'shortWeekAway', 'formDiff'] as const;
export type FeatureVector = Record<(typeof FEATURES)[number], number>;

interface TeamHist { lastKickoff?: string; resid: number[] }

function features(h: TeamHist | undefined, a: TeamHist | undefined, kickoff: string): FeatureVector {
  const rest = (t?: TeamHist) => (t?.lastKickoff ? Math.min(14, daysBetween(t.lastKickoff, kickoff)) : 7);
  const form = (t?: TeamHist) => (t && t.resid.length ? mean(t.resid.slice(-5)) : 0);
  const rh = rest(h), ra = rest(a);
  return { restDiff: rh - ra, shortWeekHome: rh < 6 ? 1 : 0, shortWeekAway: ra < 6 ? 1 : 0, formDiff: form(h) - form(a) };
}

/** Ridge regression via normal equations (tiny dimension). */
export function ridge(X: number[][], y: number[], lambda: number): number[] {
  const p = X[0]?.length ?? 0;
  const A: number[][] = Array.from({ length: p }, (_, i) => Array.from({ length: p }, (_, j) => (i === j ? lambda : 0)));
  const b = new Array<number>(p).fill(0);
  X.forEach((row, n) => { for (let i = 0; i < p; i++) { b[i]! += row[i]! * y[n]!; for (let j = 0; j < p; j++) A[i]![j]! += row[i]! * row[j]!; } });
  for (let i = 0; i < p; i++) {
    let piv = i;
    for (let r = i + 1; r < p; r++) if (Math.abs(A[r]![i]!) > Math.abs(A[piv]![i]!)) piv = r;
    [A[i], A[piv]] = [A[piv]!, A[i]!]; [b[i], b[piv]] = [b[piv]!, b[i]!];
    const d = A[i]![i]! || 1e-9;
    for (let r = i + 1; r < p; r++) { const f = A[r]![i]! / d; for (let c = i; c < p; c++) A[r]![c]! -= f * A[i]![c]!; b[r]! -= f * b[i]!; }
  }
  const x = new Array<number>(p).fill(0);
  for (let i = p - 1; i >= 0; i--) { let s = b[i]!; for (let c = i + 1; c < p; c++) s -= A[i]![c]! * x[c]!; x[i] = s / (A[i]![i]! || 1e-9); }
  return x;
}

export const contextualModel: ModelSpec = {
  id: 'contextual',
  name: 'Model D — Contextual (Elo + rest + form)',
  description: 'Elo margin plus ridge-regressed rest and opposition-adjusted recent-form features, fitted on the training window only.',
  fit(train: Match[], asOf: string): TrainedModel {
    const fm = finishedMatches(train);
    const tuned = tuneElo(fm);
    const st = runElo(fm, tuned.params);

    // Re-walk training matches to build (features, residual) rows using only information available pre-match.
    const hist = new Map<Id, TeamHist>();
    const X: number[][] = [], y: number[] = [];
    const byId = new Map(st.trace.map((t) => [t.matchId, t]));
    const walk = (m: FinishedMatch) => {
      const t = byId.get(m.id);
      if (!t) return;
      const f = features(hist.get(m.homeId), hist.get(m.awayId), m.kickoffUtc);
      const resid = t.margin - t.dr * tuned.marginPerElo;
      if (fm.length > 40) { X.push(FEATURES.map((k) => f[k])); y.push(resid); }
      for (const [id, r] of [[m.homeId, resid], [m.awayId, -resid]] as const) {
        const h = hist.get(id) ?? { resid: [] };
        h.lastKickoff = m.kickoffUtc; h.resid.push(r); hist.set(id, h);
      }
    };
    fm.forEach(walk);
    const beta = X.length >= 40 ? ridge(X, y, 50 * X.length / 100) : FEATURES.map(() => 0);
    const resSd = X.length >= 40 ? sd(y.map((v, i) => v - X[i]!.reduce((a, x, j) => a + x * beta[j]!, 0))) : tuned.marginSd;
    const pr = eloPredictor(tuned, st, asOf);

    return {
      id: 'contextual',
      predict(ctx, madeAt) {
        const { dr } = pr.predictRaw(ctx);
        const f = features(hist.get(ctx.homeId), hist.get(ctx.awayId), ctx.kickoffUtc);
        const adj = FEATURES.reduce((a, k, i) => a + f[k] * beta[i]!, 0);
        const margin = dr * tuned.marginPerElo + adj;
        const [pHome, pDraw, pAway] = marginToProbs(margin, resSd);
        const z = 1.2816 * resSd;
        return {
          matchId: ctx.matchId, modelId: 'contextual', madeAt, pHome, pDraw, pAway,
          expHome: (tuned.leagueTotal + margin) / 2, expAway: (tuned.leagueTotal - margin) / 2,
          expMargin: margin, marginLo: margin - z, marginHi: margin + z,
          factors: [
            { label: 'Elo gap incl. home advantage', value: `${Math.round(dr)} Elo`, effect: dr * tuned.marginPerElo },
            { label: 'Rest (home − away)', value: `${f.restDiff.toFixed(1)} days`, effect: f.restDiff * beta[0]! },
            { label: 'Short week (home / away)', value: `${f.shortWeekHome ? 'home ' : ''}${f.shortWeekAway ? 'away' : ''}`.trim() || 'none', effect: f.shortWeekHome * beta[1]! + f.shortWeekAway * beta[2]! },
            { label: 'Recent form vs expectation', value: `${f.formDiff.toFixed(1)} pts`, effect: f.formDiff * beta[3]! },
          ],
        };
      },
    };
  },
};

