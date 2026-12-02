import type { CompetitionRules, Id, Match, StandingRow, StandingsResult, TiebreakerKey } from '../domain/types';

/**
 * Configurable standings. Rules are data (`CompetitionRules`) stored per season, not code.
 *
 * Bonus points: try bonus is awarded for scoring >= `tryBonusAt` tries (penalty tries count as tries when
 * supplied); losing bonus for losing by <= `losingBonusMargin`. If try counts are missing for any played
 * match the row is flagged `bonusComplete = false` and no try bonus is assumed for that match.
 */

type Rec = StandingRow & { _h2h: Map<Id, { pf: number; pa: number; w: number }> };

function tries(c: { tries?: number; penaltyTries?: number } | undefined): number | undefined {
  if (!c || c.tries === undefined) return undefined;
  return c.tries + (c.penaltyTries ?? 0);
}

/** Knockout/final matches never count towards the table. */
export function isRegularMatch(m: Pick<Match, 'stageId'>): boolean {
  return !m.stageId || !/knockout|playoff|final/i.test(m.stageId);
}

export function computeStandings(matches: Match[], rules: CompetitionRules, teamIds: Id[]): StandingsResult {
  const rec = new Map<Id, Rec>();
  const ensure = (id: Id, pool?: string): Rec => {
    let r = rec.get(id);
    if (!r) {
      r = { teamId: id, pool, played: 0, won: 0, drawn: 0, lost: 0, pointsFor: 0, pointsAgainst: 0, pointsDiff: 0, triesFor: 0, triesAgainst: 0, tryBonus: 0, losingBonus: 0, bonusPoints: 0, points: 0, rank: 0, form: [], bonusComplete: true, _h2h: new Map() };
      rec.set(id, r);
    }
    if (pool && !r.pool) r.pool = pool;
    return r;
  };
  for (const id of teamIds) ensure(id);

  const played = matches.filter((m) => m.status === 'finished' && m.score && isRegularMatch(m)).sort((a, b) => a.kickoffUtc.localeCompare(b.kickoffUtc));
  for (const m of played) {
    const s = m.score!;
    const sides = [
      { r: ensure(m.homeId, m.pool), opp: ensure(m.awayId, m.pool), pf: s.home, pa: s.away, t: tries(m.scoring?.home), ot: tries(m.scoring?.away) },
      { r: ensure(m.awayId, m.pool), opp: ensure(m.homeId, m.pool), pf: s.away, pa: s.home, t: tries(m.scoring?.away), ot: tries(m.scoring?.home) },
    ];
    for (const { r, opp, pf, pa, t, ot } of sides) {
      r.played++;
      r.pointsFor += pf; r.pointsAgainst += pa;
      if (t !== undefined) r.triesFor += t;
      if (ot !== undefined) r.triesAgainst += ot;
      if (t === undefined && rules.bonus.tryBonusAt !== undefined) r.bonusComplete = false;
      const h = r._h2h.get(opp.teamId) ?? { pf: 0, pa: 0, w: 0 };
      h.pf += pf; h.pa += pa;
      if (pf > pa) { r.won++; r.points += rules.points.win; r.form.push('W'); h.w++; }
      else if (pf === pa) { r.drawn++; r.points += rules.points.draw; r.form.push('D'); }
      else { r.lost++; r.points += rules.points.loss; r.form.push('L'); }
      r._h2h.set(opp.teamId, h);
      if (rules.bonus.tryBonusAt !== undefined && t !== undefined && t >= rules.bonus.tryBonusAt) { r.tryBonus++; r.points++; }
      if (rules.bonus.losingBonusMargin !== undefined && pf < pa && pa - pf <= rules.bonus.losingBonusMargin) { r.losingBonus++; r.points++; }
    }
  }
  for (const r of rec.values()) { r.pointsDiff = r.pointsFor - r.pointsAgainst; r.bonusPoints = r.tryBonus + r.losingBonus; }

  const applied = new Set<string>();
  const cmp = (a: Rec, b: Rec, group: Rec[]): number => {
    if (a.points !== b.points) return b.points - a.points;
    for (const key of rules.tiebreakers) {
      const d = tieValue(key, a, b, group);
      if (d !== 0) { applied.add(key); return d; }
    }
    return a.teamId.localeCompare(b.teamId);
  };

  const pools = new Map<string, Rec[]>();
  for (const r of rec.values()) { const k = r.pool ?? ''; (pools.get(k) ?? pools.set(k, []).get(k)!).push(r); }
  const rows: StandingRow[] = [];
  for (const [, group] of [...pools.entries()].sort(([a], [b]) => a.localeCompare(b))) {
    const ordered = rankGroup(group, cmp);
    ordered.forEach((r, i) => { r.rank = i + 1; rows.push(strip(r)); });
  }
  return { rows, origin: 'calculated', rulesId: rules.id, tiebreakersApplied: [...applied] };
}

/** Sort by points, then resolve ties. Head-to-head only compares teams level on points within the tied subset. */
function rankGroup(group: Rec[], cmp: (a: Rec, b: Rec, g: Rec[]) => number): Rec[] {
  const sorted = [...group].sort((a, b) => b.points - a.points || a.teamId.localeCompare(b.teamId));
  const out: Rec[] = [];
  let i = 0;
  while (i < sorted.length) {
    let j = i + 1;
    while (j < sorted.length && sorted[j]!.points === sorted[i]!.points) j++;
    const tied = sorted.slice(i, j);
    out.push(...(tied.length > 1 ? [...tied].sort((a, b) => cmp(a, b, tied)) : tied));
    i = j;
  }
  return out;
}

function tieValue(key: TiebreakerKey, a: Rec, b: Rec, group: Rec[]): number {
  switch (key) {
    case 'wins': return b.won - a.won;
    case 'pointsDiff': return b.pointsDiff - a.pointsDiff;
    case 'pointsFor': return b.pointsFor - a.pointsFor;
    case 'triesFor': return b.triesFor - a.triesFor;
    case 'triesDiff': return (b.triesFor - b.triesAgainst) - (a.triesFor - a.triesAgainst);
    case 'headToHead': return miniLeague(b, group, 'w') - miniLeague(a, group, 'w');
    case 'headToHeadPointsDiff': return miniLeague(b, group, 'pd') - miniLeague(a, group, 'pd');
    case 'alphabetical': return a.teamId.localeCompare(b.teamId);
  }
}

function miniLeague(r: Rec, group: Rec[], what: 'w' | 'pd'): number {
  let v = 0;
  for (const o of group) {
    if (o === r) continue;
    const h = r._h2h.get(o.teamId);
    if (!h) continue;
    v += what === 'w' ? h.w : h.pf - h.pa;
  }
  return v;
}

function strip(r: Rec): StandingRow {
  const { _h2h, ...row } = r;
  void _h2h;
  return row;
}

/** Documented rule presets. Citations must be checked against the season's published competition regulations. */
export const RULE_PRESETS: Record<string, CompetitionRules> = {
  'rules:standard-4-1': {
    id: 'rules:standard-4-1', description: '4 for a win, 2 for a draw, 0 for a loss; 1 bonus point for 4+ tries; 1 losing bonus point for losing by 7 or fewer.',
    citation: 'Common southern/northern hemisphere club convention (e.g. Super Rugby, URC, Premiership). Verify per-season regulations.',
    points: { win: 4, draw: 2, loss: 0 }, bonus: { tryBonusAt: 4, losingBonusMargin: 7 },
    tiebreakers: ['wins', 'pointsDiff', 'triesFor', 'headToHead'], playoffs: { format: 'top8', homeAdvantage: true },
  },
};
