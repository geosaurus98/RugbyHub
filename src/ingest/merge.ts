import type { Match, MatchStatus } from '../domain/types';

export interface FixtureChange { matchId: string; kind: 'added' | 'rescheduled' | 'status' | 'score' | 'rejected-regression'; from?: string; to?: string }

const RANK: Record<MatchStatus, number> = { scheduled: 0, postponed: 0, cancelled: 0, live: 1, abandoned: 2, finished: 2 };

/**
 * Merge an incoming fixture list into the stored one, keyed by stable match id, and report what changed.
 * Guard: a *stale* payload cannot drag a finished match back to scheduled/live (status regression) — those are
 * rejected and reported rather than silently applied. Postponed/cancelled are legitimate moves for unfinished matches.
 */
export function mergeMatches(existing: Match[], incoming: Match[]): { merged: Match[]; changes: FixtureChange[] } {
  const byId = new Map(existing.map((m) => [m.id, m]));
  const changes: FixtureChange[] = [];
  for (const inc of incoming) {
    const cur = byId.get(inc.id);
    if (!cur) { byId.set(inc.id, inc); changes.push({ matchId: inc.id, kind: 'added' }); continue; }
    if (RANK[inc.status] < RANK[cur.status] && cur.status === 'finished') {
      changes.push({ matchId: inc.id, kind: 'rejected-regression', from: cur.status, to: inc.status });
      continue;
    }
    let next: Match = cur;
    if (inc.kickoffUtc !== cur.kickoffUtc) { changes.push({ matchId: inc.id, kind: 'rescheduled', from: cur.kickoffUtc, to: inc.kickoffUtc }); next = { ...next, kickoffUtc: inc.kickoffUtc }; }
    if (inc.status !== cur.status) { changes.push({ matchId: inc.id, kind: 'status', from: cur.status, to: inc.status }); next = { ...next, status: inc.status, postponedTo: inc.postponedTo }; }
    if (JSON.stringify(inc.score) !== JSON.stringify(cur.score) && inc.score) {
      changes.push({ matchId: inc.id, kind: 'score', from: cur.score ? `${cur.score.home}-${cur.score.away}` : undefined, to: `${inc.score.home}-${inc.score.away}` });
      next = { ...next, score: inc.score, live: inc.live };
    }
    // Richer detail from the incoming record fills gaps but never overwrites existing detail with `undefined`.
    next = { ...next, scoring: inc.scoring ?? next.scoring, referee: inc.referee ?? next.referee, venueId: inc.venueId ?? next.venueId, broadcast: inc.broadcast ?? next.broadcast, lineups: inc.lineups ?? next.lineups, live: inc.status === 'live' ? inc.live : undefined, provenance: next === cur ? cur.provenance : inc.provenance };
    byId.set(inc.id, next);
  }
  return { merged: [...byId.values()].sort((a, b) => a.kickoffUtc.localeCompare(b.kickoffUtc) || a.id.localeCompare(b.id)), changes };
}
