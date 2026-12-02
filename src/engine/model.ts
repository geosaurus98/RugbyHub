import type { Id, Match, Prediction } from '../domain/types';

export interface PredictCtx {
  matchId: Id;
  homeId: Id;
  awayId: Id;
  competitionId: Id;
  kickoffUtc: string;
  neutral: boolean;
}

/** A model trained on matches strictly before `asOf`. */
export interface TrainedModel {
  id: string;
  predict(ctx: PredictCtx, madeAt: string): Prediction;
}

export interface ModelSpec {
  id: string;
  name: string;
  description: string;
  fit(train: Match[], asOf: string): TrainedModel;
}

export type FinishedMatch = Match & { score: NonNullable<Match['score']> };

export function finishedMatches(ms: Match[]): FinishedMatch[] {
  return ms
    .filter((m): m is FinishedMatch => m.status === 'finished' && !!m.score)
    .sort((a, b) => a.kickoffUtc.localeCompare(b.kickoffUtc) || a.id.localeCompare(b.id));
}

export const DAY_MS = 86_400_000;
export const daysBetween = (a: string, b: string) => (Date.parse(b) - Date.parse(a)) / DAY_MS;

/** Clip tiny probabilities (so one draw cannot give infinite log loss) and renormalise so they sum to exactly 1. */
export function normaliseProbs(h: number, d: number, a: number, floor = 0.004): [number, number, number] {
  const c = [Math.max(h, floor), Math.max(d, floor), Math.max(a, floor)];
  const s = c[0]! + c[1]! + c[2]!;
  return [c[0]! / s, c[1]! / s, c[2]! / s];
}

/** Standard normal CDF (Abramowitz–Stegun 7.1.26 via erf). */
export function normCdf(x: number): number {
  const t = 1 / (1 + 0.3275911 * Math.abs(x) / Math.SQRT2);
  const y = 1 - (((((1.061405429 * t - 1.453152027) * t) + 1.421413741) * t - 0.284496736) * t + 0.254829592) * t * Math.exp(-(x * x) / 2);
  return x >= 0 ? 0.5 * (1 + y) : 0.5 * (1 - y);
}

/** Three-way probabilities from a normal margin model (integer margins; draw = margin 0). */
export function marginToProbs(mean: number, sd: number): [number, number, number] {
  const up = normCdf((0.5 - mean) / sd);
  const dn = normCdf((-0.5 - mean) / sd);
  return normaliseProbs(1 - up, up - dn, dn);
}

export function quantile(sorted: number[], q: number): number {
  if (!sorted.length) return NaN;
  const i = (sorted.length - 1) * q;
  const lo = Math.floor(i), hi = Math.ceil(i);
  return sorted[lo]! + (sorted[hi]! - sorted[lo]!) * (i - lo);
}

export function mean(xs: number[]): number { return xs.length ? xs.reduce((a, b) => a + b, 0) / xs.length : NaN; }
export function sd(xs: number[]): number {
  if (xs.length < 2) return NaN;
  const m = mean(xs);
  return Math.sqrt(xs.reduce((a, b) => a + (b - m) ** 2, 0) / (xs.length - 1));
}
