import type { Id, Player, PlayerMatchStatistics, Position } from '../domain/types';
import { aggregatePlayer, per80, percentile, type PlayerStatKey, type PlayerTotals } from './metrics';

export type RoleGroup = 'prop' | 'hooker' | 'lock' | 'loose-forward' | 'halfback' | 'first-five' | 'midfield' | 'outside-back';
export const ROLE_OF: Record<Position, RoleGroup> = { prop: 'prop', hooker: 'hooker', lock: 'lock', flanker: 'loose-forward', number8: 'loose-forward', halfback: 'halfback', 'first-five': 'first-five', 'second-five': 'midfield', centre: 'midfield', wing: 'outside-back', fullback: 'outside-back' };

export type MetricKey = PlayerStatKey | 'goalKickPct';
export interface RankMetric { key: MetricKey; label: string; weight: number; /** lower is better */ invert?: boolean }
export interface RankSpec { role: RoleGroup; title: string; metrics: RankMetric[]; caveat: string }

/** Methodology is data so the UI can show exactly what each ranking uses. */
export const RANKINGS: RankSpec[] = [
  { role: 'prop', title: 'Props', metrics: [{ key: 'tackles', label: 'Tackles /80', weight: 3 }, { key: 'carries', label: 'Carries /80', weight: 2 }, { key: 'metresGained', label: 'Metres /80', weight: 1 }, { key: 'penaltiesConceded', label: 'Penalties conceded /80', weight: 1, invert: true }], caveat: 'Scrum contribution cannot be isolated from team scrum statistics, so it is NOT included.' },
  { role: 'hooker', title: 'Hookers', metrics: [{ key: 'tackles', label: 'Tackles /80', weight: 3 }, { key: 'carries', label: 'Carries /80', weight: 2 }, { key: 'tries', label: 'Tries /80', weight: 1 }, { key: 'penaltiesConceded', label: 'Penalties conceded /80', weight: 1, invert: true }], caveat: 'Lineout throwing accuracy is team-level in the data model, so hooker lineout performance is NOT included.' },
  { role: 'lock', title: 'Locks', metrics: [{ key: 'lineoutsWon', label: 'Lineouts won /80', weight: 3 }, { key: 'tackles', label: 'Tackles /80', weight: 3 }, { key: 'carries', label: 'Carries /80', weight: 2 }, { key: 'penaltiesConceded', label: 'Penalties conceded /80', weight: 1, invert: true }], caveat: 'Lineout wins are credited to the player only where the provider records them per player.' },
  { role: 'loose-forward', title: 'Loose forwards', metrics: [{ key: 'tackles', label: 'Tackles /80', weight: 3 }, { key: 'turnoversWon', label: 'Turnovers won /80', weight: 3 }, { key: 'carries', label: 'Carries /80', weight: 2 }, { key: 'metresGained', label: 'Metres /80', weight: 2 }], caveat: 'Breakdown work (cleans, jackals) beyond turnovers won is not available.' },
  { role: 'halfback', title: 'Halfbacks', metrics: [{ key: 'tackles', label: 'Tackles /80', weight: 2 }, { key: 'carries', label: 'Carries /80', weight: 1 }, { key: 'lineBreaks', label: 'Line breaks /80', weight: 1 }, { key: 'points', label: 'Points /80', weight: 1 }], caveat: 'Passing volume and tactical kicking are not in the player data, so distribution is NOT measured.' },
  { role: 'first-five', title: 'First five-eighths', metrics: [{ key: 'goalKickPct', label: 'Goal-kick success', weight: 3 }, { key: 'points', label: 'Points /80', weight: 2 }, { key: 'lineBreaks', label: 'Line breaks /80', weight: 1 }, { key: 'defendersBeaten', label: 'Defenders beaten /80', weight: 1 }, { key: 'tackles', label: 'Tackles /80', weight: 1 }], caveat: 'Tactical kicking and playmaking are not in the player data, so only goal-kicking and attacking output are measured.' },
  { role: 'midfield', title: 'Midfielders', metrics: [{ key: 'tackles', label: 'Tackles /80', weight: 3 }, { key: 'lineBreaks', label: 'Line breaks /80', weight: 2 }, { key: 'defendersBeaten', label: 'Defenders beaten /80', weight: 2 }, { key: 'metresGained', label: 'Metres /80', weight: 2 }, { key: 'offloads', label: 'Offloads /80', weight: 1 }], caveat: 'Distribution is not measured; missed-tackle rate is not used because tackle opportunities differ by role.' },
  { role: 'outside-back', title: 'Outside backs', metrics: [{ key: 'metresGained', label: 'Metres /80', weight: 3 }, { key: 'tries', label: 'Tries /80', weight: 3 }, { key: 'lineBreaks', label: 'Line breaks /80', weight: 2 }, { key: 'defendersBeaten', label: 'Defenders beaten /80', weight: 2 }], caveat: 'Attacking opportunities (ball received) are not recorded, so efficiency per opportunity is NOT measured.' },
];

export interface PlayerValue { value: number | undefined }

export function metricValue(t: PlayerTotals, key: MetricKey): number | undefined {
  if (key === 'goalKickPct') {
    const made = (t.totals.conversionsMade?.sum ?? 0) + (t.totals.penaltyGoalsMade?.sum ?? 0);
    const att = (t.totals.conversionsAttempted?.sum ?? 0) + (t.totals.penaltyGoalsAttempted?.sum ?? 0);
    return att >= 8 ? made / att : undefined; // too few attempts to rate a kicker
  }
  return per80(t, key);
}

export interface RankedPlayer { playerId: Id; score: number | undefined; parts: { label: string; value: number | undefined; percentile: number | undefined }[]; weightCoverage: number; minutes: number }

/**
 * Position-relative composite: each metric is converted to a percentile among eligible players in the SAME role
 * group, then combined by weight. A player needs metrics covering at least 60% of the weight to be ranked.
 */
export function rankRole(spec: RankSpec, players: Player[], rows: PlayerMatchStatistics[], minMinutes: number): RankedPlayer[] {
  const group = players.filter((p) => ROLE_OF[p.position] === spec.role);
  const totals = new Map(group.map((p) => [p.id, aggregatePlayer(p.id, rows)]));
  const eligible = group.filter((p) => (totals.get(p.id)!.minutes ?? 0) >= minMinutes);
  const pops = new Map(spec.metrics.map((m) => [m.key, eligible.map((p) => metricValue(totals.get(p.id)!, m.key)).filter((v): v is number => v !== undefined)]));
  const totalW = spec.metrics.reduce((a, m) => a + m.weight, 0);
  return eligible.map((p) => {
    const t = totals.get(p.id)!;
    let sum = 0, w = 0;
    const parts = spec.metrics.map((m) => {
      const v = metricValue(t, m.key);
      let pc = v === undefined ? undefined : percentile(v, pops.get(m.key)!);
      if (pc !== undefined && m.invert) pc = 100 - pc;
      if (pc !== undefined) { sum += pc * m.weight; w += m.weight; }
      return { label: m.label, value: v, percentile: pc };
    });
    const cov = w / totalW;
    return { playerId: p.id, score: cov >= 0.6 ? sum / w : undefined, parts, weightCoverage: cov, minutes: t.minutes ?? 0 };
  }).sort((a, b) => (b.score ?? -1) - (a.score ?? -1));
}
