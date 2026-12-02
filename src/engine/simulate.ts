import type { CompetitionRules, Id, Match, SimulationResult } from '../domain/types';
import { isRegularMatch } from './standings';
import { makeRng, type Rng } from './rng';
import { sampleGame, type ScoreModelFit } from './scoreModel';

export interface SimInput {
  seasonId: Id;
  matches: Match[];
  teamIds: Id[];
  rules: CompetitionRules;
  fit: ScoreModelFit;
  runs: number;
  seed: number;
  /** Std-dev (log scale) of a per-run shared perturbation of each team's attack/defence: model uncertainty. */
  ratingSigma: number;
  asOf: string;
  /** What-if: force the result of a specific fixture. */
  overrides?: Record<Id, { home: number; away: number; homeTries?: number; awayTries?: number }>;
  /** Test hook: receives the simulated regular-season results of each run. */
  capture?: (run: number, results: { matchId: Id; home: number; away: number; homeTries?: number; awayTries?: number }[]) => void;
}

const HOSTS: Record<string, number> = { none: 0, top2: 1, top4: 2, top6: 4, top8: 4 };
const QUALIFIERS: Record<string, number> = { none: 0, top2: 2, top4: 4, top6: 6, top8: 8 };

interface Acc {
  n: number;
  posCount: number[][];
  points: number[];
  playoffs: number[];
  home: number[];
  champ: number[];
  finals: Map<string, number>;
  runs: number;
}

class Table {
  readonly n: number;
  pts: Int32Array; won: Int32Array; pf: Int32Array; pa: Int32Array; tf: Int32Array; ta: Int32Array;
  h2hW: Int32Array; h2hD: Int32Array;
  constructor(n: number) {
    this.n = n; this.pts = new Int32Array(n); this.won = new Int32Array(n); this.pf = new Int32Array(n); this.pa = new Int32Array(n);
    this.tf = new Int32Array(n); this.ta = new Int32Array(n); this.h2hW = new Int32Array(n * n); this.h2hD = new Int32Array(n * n);
  }
  copyFrom(o: Table) { this.pts.set(o.pts); this.won.set(o.won); this.pf.set(o.pf); this.pa.set(o.pa); this.tf.set(o.tf); this.ta.set(o.ta); this.h2hW.set(o.h2hW); this.h2hD.set(o.h2hD); }
  add(h: number, a: number, hs: number, as: number, ht: number | undefined, at: number | undefined, r: CompetitionRules) {
    const play = (x: number, y: number, pf: number, pa: number, tf: number | undefined, ta: number | undefined) => {
      this.pf[x]! += pf; this.pa[x]! += pa;
      if (tf !== undefined) this.tf[x]! += tf;
      if (ta !== undefined) this.ta[x]! += ta;
      this.h2hD[x * this.n + y]! += pf - pa;
      if (pf > pa) { this.pts[x]! += r.points.win; this.won[x]!++; this.h2hW[x * this.n + y]!++; }
      else if (pf === pa) this.pts[x]! += r.points.draw; else this.pts[x]! += r.points.loss;
      if (r.bonus.tryBonusAt !== undefined && tf !== undefined && tf >= r.bonus.tryBonusAt) this.pts[x]!++;
      if (r.bonus.losingBonusMargin !== undefined && pf < pa && pa - pf <= r.bonus.losingBonusMargin) this.pts[x]!++;
    };
    play(h, a, hs, as, ht, at); play(a, h, as, hs, at, ht);
  }
}

/** Rank teams by points then rules.tiebreakers; head-to-head is evaluated within the group tied on points. */
export function rankTable(t: Table, rules: CompetitionRules, ids: Id[]): number[] {
  const idx = ids.map((_, i) => i);
  const groups = new Map<number, number[]>();
  for (const i of idx) (groups.get(t.pts[i]!) ?? groups.set(t.pts[i]!, []).get(t.pts[i]!)!).push(i);
  const out: number[] = [];
  for (const [, g] of [...groups.entries()].sort((a, b) => b[0] - a[0])) {
    const mini = (i: number, kind: 'w' | 'd') => g.reduce((s, j) => (j === i ? s : s + (kind === 'w' ? t.h2hW[i * t.n + j]! : t.h2hD[i * t.n + j]!)), 0);
    g.sort((a, b) => {
      for (const k of rules.tiebreakers) {
        let d = 0;
        switch (k) {
          case 'wins': d = t.won[b]! - t.won[a]!; break;
          case 'pointsDiff': d = (t.pf[b]! - t.pa[b]!) - (t.pf[a]! - t.pa[a]!); break;
          case 'pointsFor': d = t.pf[b]! - t.pf[a]!; break;
          case 'triesFor': d = t.tf[b]! - t.tf[a]!; break;
          case 'triesDiff': d = (t.tf[b]! - t.ta[b]!) - (t.tf[a]! - t.ta[a]!); break;
          case 'headToHead': d = mini(b, 'w') - mini(a, 'w'); break;
          case 'headToHeadPointsDiff': d = mini(b, 'd') - mini(a, 'd'); break;
          case 'alphabetical': d = ids[a]!.localeCompare(ids[b]!); break;
        }
        if (d !== 0) return d;
      }
      return ids[a]!.localeCompare(ids[b]!);
    });
    out.push(...g);
  }
  return out;
}

function playKnockout(seeds: number[], fit: ScoreModelFit, ids: Id[], rng: Rng, perturb: (id: Id) => { att: number; def: number }, rules: CompetitionRules, finalNeutral: boolean): { champ: number; finalists: [number, number] } {
  const n = seeds.length;
  const game = (hi: number, lo: number, neutral: boolean): number => {
    for (let k = 0; k < 6; k++) {
      const g = sampleGame(fit, ids[hi]!, ids[lo]!, neutral, rng, perturb);
      if (g.home !== g.away) return g.home > g.away ? hi : lo;
    }
    return rng.next() < 0.5 ? hi : lo; // sudden-death tiebreak after repeated draws
  };
  const seedOf = (t: number) => seeds.indexOf(t);
  const play = (a: number, b: number, neutral = false) => (seedOf(a) < seedOf(b) ? game(a, b, neutral) : game(b, a, neutral));
  const S = (k: number) => seeds[k - 1]!;
  void rules;
  let f1: number, f2: number;
  if (n === 2) { f1 = S(1); f2 = S(2); }
  else if (n === 4) { f1 = play(S(1), S(4)); f2 = play(S(2), S(3)); }
  else if (n === 6) {
    const a = play(S(4), S(5)), b = play(S(3), S(6));
    f1 = play(S(1), seedOf(a) > seedOf(b) ? a : b); f2 = play(S(2), seedOf(a) > seedOf(b) ? b : a);
  } else {
    const q1 = play(S(1), S(8)), q2 = play(S(4), S(5)), q3 = play(S(2), S(7)), q4 = play(S(3), S(6));
    f1 = play(q1, q2); f2 = play(q3, q4);
  }
  const champ = play(f1, f2, finalNeutral);
  return { champ, finalists: [f1, f2] };
}

function newAcc(n: number): Acc {
  return { n, posCount: Array.from({ length: n }, () => new Array<number>(n).fill(0)), points: new Array(n).fill(0), playoffs: new Array(n).fill(0), home: new Array(n).fill(0), champ: new Array(n).fill(0), finals: new Map(), runs: 0 };
}

export function simulate(input: SimInput): SimulationResult {
  const acc = newAcc(input.teamIds.length);
  runChunk(input, acc, 0, input.runs, prepare(input));
  return finish(input, acc);
}

export async function simulateAsync(input: SimInput, onProgress?: (done: number) => void): Promise<SimulationResult> {
  const acc = newAcc(input.teamIds.length);
  const prep = prepare(input);
  const chunk = 500;
  for (let r = 0; r < input.runs; r += chunk) {
    runChunk(input, acc, r, Math.min(input.runs, r + chunk), prep);
    onProgress?.(Math.min(input.runs, r + chunk));
    await new Promise((res) => setTimeout(res, 0));
  }
  return finish(input, acc);
}

interface Prep { base: Table; remaining: Match[]; idx: Map<Id, number>; bonusModelled: boolean }

function prepare(input: SimInput): Prep {
  const idx = new Map(input.teamIds.map((id, i) => [id, i]));
  const base = new Table(input.teamIds.length);
  const regular = input.matches.filter(isRegularMatch);
  for (const m of regular) {
    if (m.status !== 'finished' || !m.score || input.overrides?.[m.id]) continue;
    const h = idx.get(m.homeId), a = idx.get(m.awayId);
    if (h === undefined || a === undefined) continue;
    const ht = m.scoring?.home.tries === undefined ? undefined : m.scoring.home.tries + (m.scoring.home.penaltyTries ?? 0);
    const at = m.scoring?.away.tries === undefined ? undefined : m.scoring.away.tries + (m.scoring.away.penaltyTries ?? 0);
    base.add(h, a, m.score.home, m.score.away, ht, at, input.rules);
  }
  const remaining = regular.filter((m) => (m.status !== 'finished' || input.overrides?.[m.id]) && m.status !== 'cancelled' && idx.has(m.homeId) && idx.has(m.awayId)).sort((a, b) => a.kickoffUtc.localeCompare(b.kickoffUtc));
  return { base, remaining, idx, bonusModelled: input.fit.structure === 'components' };
}

function runChunk(input: SimInput, acc: Acc, from: number, to: number, prep: Prep) {
  const { rules, fit, teamIds } = input;
  const n = teamIds.length;
  const t = new Table(n);
  const Q = QUALIFIERS[rules.playoffs.format] ?? 0;
  const H = rules.playoffs.homeAdvantage ? HOSTS[rules.playoffs.format] ?? 0 : 0;
  for (let run = from; run < to; run++) {
    // Independent stream per run so chunking never changes results for a given seed.
    const rng = makeRng((input.seed * 2654435761 + run * 40503) >>> 0);
    const att = new Float64Array(n), def = new Float64Array(n);
    for (let i = 0; i < n; i++) { att[i] = input.ratingSigma ? Math.exp(input.ratingSigma * rng.normal()) : 1; def[i] = input.ratingSigma ? Math.exp(input.ratingSigma * rng.normal()) : 1; }
    const perturb = (id: Id) => { const i = prep.idx.get(id)!; return { att: att[i]!, def: def[i]! }; };
    t.copyFrom(prep.base);
    const captured: { matchId: Id; home: number; away: number; homeTries?: number; awayTries?: number }[] | undefined = input.capture ? [] : undefined;
    for (const m of prep.remaining) {
      const forced = input.overrides?.[m.id];
      const g = forced ?? sampleGame(fit, m.homeId, m.awayId, m.neutral, rng, input.ratingSigma ? perturb : undefined);
      t.add(prep.idx.get(m.homeId)!, prep.idx.get(m.awayId)!, g.home, g.away, g.homeTries, g.awayTries, rules);
      captured?.push({ matchId: m.id, home: g.home, away: g.away, homeTries: g.homeTries, awayTries: g.awayTries });
    }
    if (captured) input.capture!(run, captured);
    const order = rankTable(t, rules, teamIds);
    order.forEach((team, pos) => { acc.posCount[team]![pos]!++; acc.points[team]! += t.pts[team]!; });
    if (Q > 0 && n >= Q) {
      const seeds = order.slice(0, Q);
      seeds.forEach((team) => acc.playoffs[team]!++);
      for (let k = 0; k < Math.min(H, Q); k++) acc.home[seeds[k]!]!++;
      const { champ, finalists } = playKnockout(seeds, fit, teamIds, rng, perturb, rules, true);
      acc.champ[champ]!++;
      const key = [...finalists].sort((a, b) => a - b).join('|');
      acc.finals.set(key, (acc.finals.get(key) ?? 0) + 1);
    }
    acc.runs++;
  }
}

function finish(input: SimInput, acc: Acc): SimulationResult {
  const n = input.teamIds.length, N = acc.runs || 1;
  const teams: SimulationResult['teams'] = {};
  input.teamIds.forEach((id, i) => {
    const probs = acc.posCount[i]!.map((c) => c / N);
    let cum = 0, best = n, worst = n;
    for (let p = 0; p < n; p++) { cum += probs[p]!; if (cum >= 0.05) { best = p + 1; break; } }
    cum = 0;
    for (let p = 0; p < n; p++) { cum += probs[p]!; if (cum >= 0.95) { worst = p + 1; break; } }
    const se = (p: number) => Math.sqrt((p * (1 - p)) / N);
    teams[id] = {
      expectedPosition: probs.reduce((a, p, k) => a + p * (k + 1), 0), expectedPoints: acc.points[i]! / N, positionProbs: probs,
      pPlayoffs: acc.playoffs[i]! / N, pHomePlayoff: acc.home[i]! / N, pChampion: acc.champ[i]! / N,
      bestPosition: best, worstPosition: worst, sePlayoffs: se(acc.playoffs[i]! / N), seChampion: se(acc.champ[i]! / N),
    };
  });
  const finalMatchups = [...acc.finals.entries()].map(([k, c]) => { const [a, b] = k.split('|').map(Number) as [number, number]; return { a: input.teamIds[a]!, b: input.teamIds[b]!, p: c / N }; }).sort((x, y) => y.p - x.p).slice(0, 10);
  return { seasonId: input.seasonId, seed: input.seed, runs: acc.runs, asOf: input.asOf, modelId: 'score', teams, finalMatchups, ratingSigma: input.ratingSigma, bonusModelled: input.fit.structure === 'components' };
}

export const standardError = (p: number, runs: number) => Math.sqrt((p * (1 - p)) / runs);
