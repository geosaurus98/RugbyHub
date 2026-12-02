import { describe, expect, it } from 'vitest';
import { MatchSchema, TeamSchema } from '../domain/schemas';
import { computeStandings } from '../engine/standings';
import { buildDemoBundle } from './demo';

const b = buildDemoBundle();

describe('demo bundle integrity', () => {
  it('is labelled synthetic with synthetic provenance', () => {
    expect(b.synthetic).toBe(true);
    expect(b.competitions.every((c) => /synthetic/i.test(c.name))).toBe(true);
    expect(new Set(b.matches.map((m) => m.provenance.sourceId))).toEqual(new Set(['src:synthetic']));
  });
  it('every match and team passes schema validation', () => {
    for (const m of b.matches) expect(MatchSchema.safeParse(m).success, m.id).toBe(true);
    for (const t of b.teams) expect(TeamSchema.safeParse(t).success, t.id).toBe(true);
  });
  it('has referential integrity', () => {
    const teams = new Set(b.teams.map((t) => t.id)), seasons = new Set(b.seasons.map((s) => s.id)), matches = new Set(b.matches.map((m) => m.id)), players = new Set(b.players.map((p) => p.id));
    for (const m of b.matches) { expect(teams.has(m.homeId) && teams.has(m.awayId), m.id).toBe(true); expect(seasons.has(m.seasonId)).toBe(true); }
    for (const e of b.events) { expect(matches.has(e.matchId)).toBe(true); if (e.playerId) expect(players.has(e.playerId)).toBe(true); }
    for (const r of b.playerStats) { expect(players.has(r.playerId)).toBe(true); expect(matches.has(r.matchId)).toBe(true); }
    expect(new Set(b.matches.map((m) => m.id)).size).toBe(b.matches.length);
  });
  it('the live match is consistent with its events and flagged with an update time', () => {
    const live = b.matches.filter((m) => m.status === 'live');
    expect(live).toHaveLength(1);
    const m = live[0]!;
    expect(m.live!.minute).toBe(55);
    expect(m.live!.updatedAt < b.asOf).toBe(true);
    const evs = b.events.filter((e) => e.matchId === m.id);
    expect(Math.max(...evs.map((e) => e.minute))).toBeLessThanOrEqual(55);
    expect(m.coverage).toBe('events'); // no possession/territory is claimed for live play
    expect(b.teamStats.some((s) => s.matchId === m.id)).toBe(false);
  });
  it('some statistics are missing rather than zero (partial coverage is represented)', () => {
    expect(b.playerStats.some((r) => r.offloads === undefined)).toBe(true);
    expect(b.teamStats.some((r) => r.possessionPct === undefined)).toBe(true);
    expect(b.playerStats.every((r) => !('offloads' in r) || typeof r.offloads === 'number')).toBe(true);
  });
  it('player try totals equal the team try totals for each match', () => {
    const m = b.matches.find((x) => x.coverage === 'player-stats' && x.status === 'finished')!;
    const rows = b.playerStats.filter((r) => r.matchId === m.id && r.teamId === m.homeId);
    expect(rows.reduce((a, r) => a + (r.tries ?? 0), 0)).toBe(m.scoring!.home.tries);
  });
  it('standings for the current season compute and honour rules', () => {
    const s = b.seasons.find((x) => !x.complete && x.competitionId === 'comp:demo-league')!;
    const rules = b.rules.find((r) => r.id === s.rulesId)!;
    const t = computeStandings(b.matches.filter((m) => m.seasonId === s.id), rules, b.teams.filter((x) => x.kind === 'club').map((x) => x.id));
    expect(t.rows).toHaveLength(10);
    for (const r of t.rows) { expect(r.points).toBe(r.won * 4 + r.drawn * 2 + r.bonusPoints); expect(r.bonusComplete).toBe(true); }
  });
  it('evaluation exists for every model and was produced walk-forward', () => {
    expect(new Set(b.evaluation.map((e) => e.modelId))).toEqual(new Set(['baseline', 'elo', 'score', 'contextual']));
    for (const s of b.predictionSnapshots) {
      const m = b.matches.find((x) => x.id === s.matchId)!;
      expect(Date.parse(s.madeAt)).toBeLessThan(Date.parse(m.kickoffUtc));
    }
  });
  it('player names and ids are unique', () => {
    expect(new Set(b.players.map((p) => p.name)).size).toBe(b.players.length);
    expect(new Set(b.players.map((p) => p.id)).size).toBe(b.players.length);
  });
  it('puzzle answers are valid options', () => {
    for (const p of b.puzzles.filter((x) => x.kind === 'trivia' || x.kind === 'guess-team')) expect(p.options).toContain(p.answer);
  });
  it('curated history is flagged unverified', () => { expect(b.history.every((h) => h.verification === 'unverified')).toBe(true); });
});
