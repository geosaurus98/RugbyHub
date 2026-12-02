import type { Id, Match } from '../domain/types';
import { finishedMatches, mean, quantile, type FinishedMatch, type ModelSpec, type PredictCtx, type TrainedModel, normaliseProbs, DAY_MS } from './model';
import { makeRng, type Rng } from './rng';

/**
 * Model C — component-based score model.
 *
 * Rugby points are not Poisson: they arrive in 5/2/3/7 increments, tries are overdispersed, conversions
 * depend on tries, and both teams' scoring is correlated through game tempo. Points are therefore built from:
 *   tries         ~ NegBin(μ_tries · tempo)               (attack × opposition defence × home factor)
 *   conversions   ~ Binomial(tries − penaltyTries, p_conv) (dependent on tries)
 *   penalty goals ~ NegBin(μ_pen · tempo)
 *   drop goals    ~ Poisson(λ_dg)
 *   points = 5·tries + 2·conversions + 3·penalties + 3·drops   (penalty tries add 7 via 5 + auto-conversion 2)
 * `tempo` is a Gamma(s, 1/s) multiplier shared by both teams, estimated from the residual covariance of the
 * two teams' try counts (so open games lift both sides).
 *
 * When try counts are not available the model degrades to `totals-only`: attack/defence on total points with a
 * NegBin on points, and no try/bonus-point output. That structure is reported, never hidden.
 */

export interface TeamStrength { att: number; def: number; attPen: number; defPen: number }

export interface ScoreModelFit {
  structure: 'components' | 'totals-only';
  leagueTries: number; // per team per match
  homeFactor: number;
  convProb: number;
  penMean: number;
  dropMean: number;
  rTries: number;
  rPen: number;
  tempoShape: number;
  strengths: Map<Id, TeamStrength>;
  nMatches: number;
  /** mean points per team per match (totals-only mean / sanity checks) */
  leaguePoints: number;
}

export interface SampledComponents { tries: number; conversions: number; penaltyGoals: number; dropGoals: number }
export interface SampledGame { home: number; away: number; homeTries?: number; awayTries?: number; homeComponents?: SampledComponents; awayComponents?: SampledComponents }

const HALF_LIFE_DAYS = 365;
const KAPPA = 5;

interface Obs { w: number; h: Id; a: Id; yh: number; ya: number; ph: number; pa: number }

function hasComponents(m: FinishedMatch): boolean {
  const s = m.scoring;
  return !!s && s.home.tries !== undefined && s.away.tries !== undefined && s.home.conversions !== undefined && s.away.conversions !== undefined && s.home.penaltyGoals !== undefined && s.away.penaltyGoals !== undefined;
}

export function fitScoreModel(train: Match[], asOf: string, halfLife = HALF_LIFE_DAYS): ScoreModelFit | undefined {
  const fm = finishedMatches(train);
  if (fm.length < 8) return undefined;
  const comp = fm.filter(hasComponents);
  const useComponents = comp.length >= Math.max(8, fm.length * 0.7);
  const base = useComponents ? comp : fm;
  const obs: Obs[] = base.map((m) => {
    const w = Math.pow(0.5, Math.max(0, (Date.parse(asOf) - Date.parse(m.kickoffUtc)) / DAY_MS) / halfLife);
    if (useComponents) {
      const s = m.scoring!;
      return { w, h: m.homeId, a: m.awayId, yh: s.home.tries! + (s.home.penaltyTries ?? 0), ya: s.away.tries! + (s.away.penaltyTries ?? 0), ph: s.home.penaltyGoals!, pa: s.away.penaltyGoals! };
    }
    return { w, h: m.homeId, a: m.awayId, yh: m.score.home, ya: m.score.away, ph: 0, pa: 0 };
  });

  const teamIds = [...new Set(obs.flatMap((o) => [o.h, o.a]))];
  const fitMultiplicative = (pick: (o: Obs) => [number, number]) => {
    const W = obs.reduce((acc, o) => acc + o.w, 0);
    const L = obs.reduce((acc, o) => acc + o.w * (pick(o)[0] + pick(o)[1]) / 2, 0) / W;
    let home = 1.05;
    const att = new Map<Id, number>(teamIds.map((t) => [t, 1]));
    const def = new Map<Id, number>(teamIds.map((t) => [t, 1]));
    for (let it = 0; it < 25; it++) {
      for (const t of teamIds) {
        let num = KAPPA * L, den = KAPPA * L;
        for (const o of obs) {
          const [yh, ya] = pick(o);
          if (o.h === t) { num += o.w * yh; den += o.w * L * home * def.get(o.a)!; }
          if (o.a === t) { num += o.w * ya; den += o.w * L * def.get(o.h)! / home; }
        }
        att.set(t, num / den);
      }
      for (const t of teamIds) {
        let num = KAPPA * L, den = KAPPA * L;
        for (const o of obs) {
          const [yh, ya] = pick(o);
          if (o.h === t) { num += o.w * ya; den += o.w * L * att.get(o.a)! / home; }
          if (o.a === t) { num += o.w * yh; den += o.w * L * home * att.get(o.h)!; }
        }
        def.set(t, num / den);
      }
      let hn = 0, hd = 0, an = 0, ad = 0;
      for (const o of obs) {
        const [yh, ya] = pick(o);
        hn += o.w * yh; hd += o.w * L * att.get(o.h)! * def.get(o.a)!;
        an += o.w * ya; ad += o.w * L * att.get(o.a)! * def.get(o.h)!;
      }
      const hf = Math.sqrt((hn / hd) / (an / ad));
      home = Number.isFinite(hf) ? Math.min(1.5, Math.max(0.8, hf)) : 1;
    }
    return { L, home, att, def };
  };

  const main = fitMultiplicative((o) => [o.yh, o.ya]);
  const pen = useComponents ? fitMultiplicative((o) => [o.ph, o.pa]) : undefined;

  // Dispersion + tempo from residuals of the main (tries or points) fit.
  let sRes = 0, sMu2 = 0, sCov = 0, sMuMu = 0;
  for (const o of obs) {
    const mh = main.L * main.home * main.att.get(o.h)! * main.def.get(o.a)!;
    const ma = main.L * main.att.get(o.a)! * main.def.get(o.h)! / main.home;
    for (const [y, mu] of [[o.yh, mh], [o.ya, ma]] as const) { sRes += (y - mu) ** 2 - mu; sMu2 += mu * mu; }
    sCov += (o.yh - mh) * (o.ya - ma); sMuMu += mh * ma;
  }
  const rTotal = sRes > 0 ? Math.min(400, Math.max(2, sMu2 / sRes)) : 400;
  const tempoShape = sCov > 0 ? Math.min(400, Math.max(4, sMuMu / sCov)) : 400;
  const rTries = Math.min(400, 1 / Math.max(1 / 400, 1 / rTotal - 1 / tempoShape));

  const totalConv = useComponents ? comp.reduce((a, m) => a + m.scoring!.home.conversions! + m.scoring!.away.conversions!, 0) : 0;
  const totalConvAtt = useComponents ? comp.reduce((a, m) => a + (m.scoring!.home.tries! + m.scoring!.away.tries!), 0) : 1;
  const dg = useComponents ? mean(comp.flatMap((m) => [m.scoring!.home.dropGoals ?? 0, m.scoring!.away.dropGoals ?? 0])) : 0;
  const strengths = new Map<Id, TeamStrength>();
  for (const t of teamIds) strengths.set(t, { att: main.att.get(t)!, def: main.def.get(t)!, attPen: pen?.att.get(t) ?? 1, defPen: pen?.def.get(t) ?? 1 });

  return {
    structure: useComponents ? 'components' : 'totals-only',
    leagueTries: main.L, homeFactor: main.home,
    convProb: useComponents ? Math.min(0.95, Math.max(0.3, totalConv / Math.max(1, totalConvAtt))) : 0,
    penMean: pen?.L ?? 0, dropMean: dg,
    rTries, rPen: 12, tempoShape, strengths, nMatches: obs.length, leaguePoints: mean(fm.flatMap((m) => [m.score.home, m.score.away])),
  };
}

const NEUTRAL: TeamStrength = { att: 1, def: 1, attPen: 1, defPen: 1 };

/** Optional per-sample strength perturbation (log-scale) used by the season simulator for shared model uncertainty. */
export type Perturb = (teamId: Id) => { att: number; def: number };

export function sampleGame(fit: ScoreModelFit, homeId: Id, awayId: Id, neutral: boolean, rng: Rng, perturb?: Perturb): SampledGame {
  const h = fit.strengths.get(homeId) ?? NEUTRAL, a = fit.strengths.get(awayId) ?? NEUTRAL;
  const ph = perturb?.(homeId), pa = perturb?.(awayId);
  const hf = neutral ? 1 : fit.homeFactor, af = neutral ? 1 : 1 / fit.homeFactor;
  const hAtt = h.att * (ph?.att ?? 1), hDef = h.def * (ph?.def ?? 1), aAtt = a.att * (pa?.att ?? 1), aDef = a.def * (pa?.def ?? 1);
  const tempo = fit.tempoShape >= 400 ? 1 : rng.gamma(fit.tempoShape) / fit.tempoShape;
  const muH = fit.leagueTries * hf * hAtt * aDef * tempo;
  const muA = fit.leagueTries * af * aAtt * hDef * tempo;
  if (fit.structure === 'totals-only') {
    return { home: rng.negBin(muH, fit.rTries), away: rng.negBin(muA, fit.rTries) };
  }
  const side = (muT: number, attPen: number, defOppPen: number, penHome: number) => {
    const tries = rng.negBin(muT, fit.rTries);
    const conv = rng.binomial(tries, fit.convProb);
    const pens = rng.negBin(fit.penMean * attPen * defOppPen * penHome * tempo, fit.rPen);
    const dg = rng.poisson(fit.dropMean);
    return { tries, pts: 5 * tries + 2 * conv + 3 * pens + 3 * dg, comp: { tries, conversions: conv, penaltyGoals: pens, dropGoals: dg } };
  };
  const sh = side(muH, h.attPen, a.defPen, neutral ? 1 : Math.sqrt(fit.homeFactor));
  const sa = side(muA, a.attPen, h.defPen, neutral ? 1 : 1 / Math.sqrt(fit.homeFactor));
  return { home: sh.pts, away: sa.pts, homeTries: sh.tries, awayTries: sa.tries, homeComponents: sh.comp, awayComponents: sa.comp };
}

function hashSeed(s: string): number {
  let h = 2166136261;
  for (let i = 0; i < s.length; i++) { h ^= s.charCodeAt(i); h = Math.imul(h, 16777619); }
  return h >>> 0;
}

export const SCORE_DRAWS = 4000;

export function predictFromScoreFit(fit: ScoreModelFit, ctx: PredictCtx, madeAt: string, modelId: string, draws = SCORE_DRAWS, perturb?: Perturb) {
  const rng = makeRng(hashSeed(ctx.matchId + modelId));
  let hw = 0, d = 0, aw = 0, sh = 0, sa = 0;
  const margins: number[] = [];
  for (let i = 0; i < draws; i++) {
    const g = sampleGame(fit, ctx.homeId, ctx.awayId, ctx.neutral, rng, perturb);
    if (g.home > g.away) hw++; else if (g.home === g.away) d++; else aw++;
    sh += g.home; sa += g.away; margins.push(g.home - g.away);
  }
  margins.sort((x, y) => x - y);
  const [pHome, pDraw, pAway] = normaliseProbs(hw / draws, d / draws, aw / draws);
  const expHome = sh / draws, expAway = sa / draws;
  return { matchId: ctx.matchId, modelId, madeAt, pHome, pDraw, pAway, expHome, expAway, expMargin: expHome - expAway, marginLo: quantile(margins, 0.1), marginHi: quantile(margins, 0.9), margins };
}

export const scoreModel: ModelSpec = {
  id: 'score',
  name: 'Model C — Component score model',
  description: 'Tries (overdispersed, tempo-correlated), conversions given tries, penalty goals and drop goals; attack/defence strengths with recency weighting and shrinkage.',
  fit(train: Match[], asOf: string): TrainedModel {
    const fit = fitScoreModel(train, asOf);
    return {
      id: 'score',
      predict(ctx, madeAt) {
        if (!fit) {
          return { matchId: ctx.matchId, modelId: 'score', madeAt, pHome: 0.45, pDraw: 0.03, pAway: 0.52, expMargin: 0, marginLo: -20, marginHi: 20, factors: [{ label: 'Insufficient training data', value: 'fewer than 8 results', effect: 0 }] };
        }
        const r = predictFromScoreFit(fit, ctx, madeAt, 'score');
        const hs = fit.strengths.get(ctx.homeId) ?? NEUTRAL, as = fit.strengths.get(ctx.awayId) ?? NEUTRAL;
        const { margins, ...pred } = r;
        void margins;
        return {
          ...pred,
          factors: [
            { label: fit.structure === 'components' ? 'Home attack (tries vs league)' : 'Home attack (points vs league)', value: `${(hs.att * 100).toFixed(0)}%`, effect: hs.att - 1 },
            { label: 'Home defence (tries conceded vs league; lower is better)', value: `${(hs.def * 100).toFixed(0)}%`, effect: 1 - hs.def },
            { label: 'Away attack', value: `${(as.att * 100).toFixed(0)}%`, effect: 1 - as.att },
            { label: 'Away defence (lower is better)', value: `${(as.def * 100).toFixed(0)}%`, effect: as.def - 1 },
            { label: 'Home factor', value: ctx.neutral ? 'neutral' : `×${fit.homeFactor.toFixed(2)}`, effect: ctx.neutral ? 0 : fit.homeFactor - 1 },
          ],
        };
      },
    };
  },
};
