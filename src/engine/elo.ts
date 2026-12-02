import type { Id, Match, Prediction } from '../domain/types';
import { DAY_MS, daysBetween, finishedMatches, mean, normaliseProbs, sd, type FinishedMatch, type ModelSpec, type PredictCtx, type TrainedModel } from './model';

export interface EloParams {
  k: number;
  /** Home advantage in Elo points (0 applied for neutral venues). */
  homeAdv: number;
  initial: number;
  /** Fraction of the distance to the mean retained after a long break (season boundary / inactivity). */
  carry: number;
  /** Gap in days that counts as an off-season. */
  breakDays: number;
  useMargin: boolean;
}

export const DEFAULT_ELO: EloParams = { k: 24, homeAdv: 60, initial: 1500, carry: 0.75, breakDays: 100, useMargin: true };

/** Per-competition starting points. They are *defaults only*: `tuneElo` replaces them from data when enough history exists. */
export const ELO_DEFAULTS_BY_COMPETITION: Record<string, Partial<EloParams>> = {};

export const eloExpected = (dr: number) => 1 / (1 + Math.pow(10, -dr / 400));

export interface EloTrace {
  matchId: Id;
  kickoffUtc: string;
  homeId: Id;
  awayId: Id;
  dr: number;
  expected: number;
  margin: number;
  homeRatingBefore: number;
  awayRatingBefore: number;
}

export interface EloState {
  ratings: Map<Id, number>;
  last: Map<Id, string>;
  played: Map<Id, number>;
  trace: EloTrace[];
  history: { teamId: Id; date: string; elo: number }[];
}

/** Margin-of-victory multiplier (FiveThirtyEight-style): diminishing returns on blow-outs, damped for favourites. */
export function marginMultiplier(margin: number, winnerDr: number): number {
  const m = Math.abs(margin);
  if (m === 0) return 1;
  return Math.log(m + 1) * (2.2 / (0.001 * Math.max(0, winnerDr) + 2.2));
}

export function runElo(matches: FinishedMatch[], p: EloParams, keepHistory = false): EloState {
  const st: EloState = { ratings: new Map(), last: new Map(), played: new Map(), trace: [], history: [] };
  const get = (id: Id, now: string): number => {
    const r = st.ratings.get(id);
    if (r === undefined) return newTeamRating(st, p);
    const last = st.last.get(id);
    if (last && daysBetween(last, now) > p.breakDays) {
      const mu = leagueMean(st, p);
      return mu + (r - mu) * p.carry;
    }
    return r;
  };
  for (const m of matches) {
    const rh = get(m.homeId, m.kickoffUtc), ra = get(m.awayId, m.kickoffUtc);
    const dr = rh - ra + (m.neutral ? 0 : p.homeAdv);
    const e = eloExpected(dr);
    const margin = m.score.home - m.score.away;
    st.trace.push({ matchId: m.id, kickoffUtc: m.kickoffUtc, homeId: m.homeId, awayId: m.awayId, dr, expected: e, margin, homeRatingBefore: rh, awayRatingBefore: ra });
    const actual = margin > 0 ? 1 : margin < 0 ? 0 : 0.5;
    const winnerDr = margin >= 0 ? dr : -dr;
    const mult = p.useMargin ? marginMultiplier(margin, winnerDr) : 1;
    const delta = p.k * mult * (actual - e);
    st.ratings.set(m.homeId, rh + delta);
    st.ratings.set(m.awayId, ra - delta);
    for (const id of [m.homeId, m.awayId]) {
      st.last.set(id, m.kickoffUtc);
      st.played.set(id, (st.played.get(id) ?? 0) + 1);
    }
    if (keepHistory) {
      st.history.push({ teamId: m.homeId, date: m.kickoffUtc.slice(0, 10), elo: rh + delta });
      st.history.push({ teamId: m.awayId, date: m.kickoffUtc.slice(0, 10), elo: ra - delta });
    }
  }
  return st;
}

function leagueMean(st: EloState, p: EloParams): number {
  return st.ratings.size ? mean([...st.ratings.values()]) : p.initial;
}
/** New teams start slightly below the average of existing teams rather than at an arbitrary constant. */
function newTeamRating(st: EloState, p: EloParams): number {
  return st.ratings.size ? leagueMean(st, p) - 30 : p.initial;
}

/** Online log loss of 3-way predictions using `drawBase`; used for parameter tuning. */
function onlineLogLoss(trace: EloTrace[], burnIn: number, drawBase: number): number {
  let ll = 0, n = 0;
  trace.forEach((t, i) => {
    if (i < burnIn) return;
    const pd = drawBase * 4 * t.expected * (1 - t.expected);
    const [h, d, a] = normaliseProbs(t.expected - pd / 2, pd, 1 - t.expected - pd / 2);
    ll -= Math.log(t.margin > 0 ? h : t.margin === 0 ? d : a);
    n++;
  });
  return n ? ll / n : Infinity;
}

export interface TunedElo {
  params: EloParams;
  marginPerElo: number;
  marginSd: number;
  drawBase: number;
  leagueTotal: number;
  tunedOn: number;
}

/**
 * Chronological parameter tuning: each candidate is scored by sequential (predict-then-update) log loss on
 * the training window only, so no future information is used. Falls back to defaults with little data.
 */
export function tuneElo(train: FinishedMatch[], base: EloParams = DEFAULT_ELO): TunedElo {
  const drawRate = train.length ? train.filter((m) => m.score.home === m.score.away).length / train.length : 0.025;
  let best = base;
  if (train.length >= 60) {
    const burn = Math.floor(train.length * 0.2);
    let bestLl = Infinity;
    for (const k of [15, 25, 40]) for (const homeAdv of [30, 60, 90]) for (const carry of [0.6, 0.85]) {
      const cand = { ...base, k, homeAdv, carry };
      const tr = runElo(train, cand).trace;
      const avg4 = mean(tr.map((t) => 4 * t.expected * (1 - t.expected)));
      const ll = onlineLogLoss(tr, burn, drawRate / (avg4 || 1));
      if (ll < bestLl) { bestLl = ll; best = cand; }
    }
  }
  const st = runElo(train, best);
  const tr = st.trace;
  let sxy = 0, sxx = 0;
  for (const t of tr) { sxy += t.dr * t.margin; sxx += t.dr * t.dr; }
  const marginPerElo = sxx > 0 ? Math.max(0.01, sxy / sxx) : 0.06;
  const resid = tr.map((t) => t.margin - marginPerElo * t.dr);
  const marginSd = tr.length > 5 ? sd(resid) : 17;
  const avg4 = tr.length ? mean(tr.map((t) => 4 * t.expected * (1 - t.expected))) : 0.8;
  const leagueTotal = train.length ? mean(train.map((m) => m.score.home + m.score.away)) : 50;
  return { params: best, marginPerElo, marginSd, drawBase: Math.min(0.2, drawRate / (avg4 || 1)), leagueTotal, tunedOn: train.length };
}

export function eloPredictor(tuned: TunedElo, st: EloState, asOf: string): { predictRaw: (ctx: PredictCtx) => { dr: number; e: number } } {
  const p = tuned.params;
  const rating = (id: Id) => {
    const r = st.ratings.get(id);
    if (r === undefined) return newTeamRating(st, p);
    const last = st.last.get(id);
    if (last && (Date.parse(asOf) - Date.parse(last)) / DAY_MS > p.breakDays) { const mu = leagueMean(st, p); return mu + (r - mu) * p.carry; }
    return r;
  };
  return {
    predictRaw: (ctx) => {
      const dr = rating(ctx.homeId) - rating(ctx.awayId) + (ctx.neutral ? 0 : p.homeAdv);
      return { dr, e: eloExpected(dr) };
    },
  };
}

export const eloModel: ModelSpec = {
  id: 'elo',
  name: 'Model B — Elo',
  description: 'Team ratings with home advantage, margin-of-victory scaling, off-season regression and chronologically tuned parameters.',
  fit(train: Match[], asOf: string): TrainedModel {
    const fm = finishedMatches(train);
    const tuned = tuneElo(fm);
    const st = runElo(fm, tuned.params);
    const pr = eloPredictor(tuned, st, asOf);
    return {
      id: 'elo',
      predict(ctx, madeAt): Prediction {
        const { dr, e } = pr.predictRaw(ctx);
        const margin = dr * tuned.marginPerElo;
        const pd = tuned.drawBase * 4 * e * (1 - e);
        const [pHome, pDraw, pAway] = normaliseProbs(e - pd / 2, pd, 1 - e - pd / 2);
        const z = 1.2816 * tuned.marginSd;
        const hfa = ctx.neutral ? 0 : tuned.params.homeAdv;
        return {
          matchId: ctx.matchId, modelId: 'elo', madeAt, pHome, pDraw, pAway,
          expHome: (tuned.leagueTotal + margin) / 2, expAway: (tuned.leagueTotal - margin) / 2,
          expMargin: margin, marginLo: margin - z, marginHi: margin + z,
          factors: [
            { label: 'Rating gap (home − away)', value: `${Math.round(dr - hfa)} Elo`, effect: (dr - hfa) * tuned.marginPerElo },
            { label: 'Home advantage', value: ctx.neutral ? 'neutral venue' : `${hfa} Elo`, effect: hfa * tuned.marginPerElo },
          ],
        };
      },
    };
  },
};

