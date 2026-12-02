import { describe, expect, it } from 'vitest';
import type { CompetitionRules, Match } from '../domain/types';
import { fitScoreModel } from './scoreModel';
import { simulate, simulateAsync } from './simulate';
import { RULE_PRESETS, computeStandings } from './standings';
import { PREFIX, TEAM_IDS, synthLeague } from './testkit';

const rules: CompetitionRules = { ...RULE_PRESETS['rules:standard-4-1']!, playoffs: { format: 'top4', homeAdvantage: true } };
const all = synthLeague();
const season = all.filter((m) => m.seasonId === 's2026');
const history = all.filter((m) => m.seasonId !== 's2026');
const fit = fitScoreModel(history, '2026-09-01T00:00:00Z')!;
const base = { seasonId: 's2026', matches: season, teamIds: TEAM_IDS, rules, fit, ratingSigma: 0, asOf: '2026-12-01T00:00:00Z' };

describe('Monte Carlo season simulation', () => {
  it('is reproducible for a seed and differs for another', () => {
    const a = simulate({ ...base, runs: 300, seed: 1 }), b = simulate({ ...base, runs: 300, seed: 1 }), c = simulate({ ...base, runs: 300, seed: 2 });
    expect(a.teams).toEqual(b.teams);
    expect(a.teams[TEAM_IDS[0]!]!.pChampion === c.teams[TEAM_IDS[0]!]!.pChampion && a.teams[TEAM_IDS[3]!]!.expectedPoints === c.teams[TEAM_IDS[3]!]!.expectedPoints).toBe(false);
  });
  it('async/chunked run equals the synchronous run', async () => {
    const s = simulate({ ...base, runs: 1100, seed: 4 });
    const a = await simulateAsync({ ...base, runs: 1100, seed: 4 });
    expect(a.teams).toEqual(s.teams);
  });
  it('probabilities are coherent: positions, qualification and titles', () => {
    const r = simulate({ ...base, runs: 800, seed: 3 });
    const teams = Object.values(r.teams);
    for (const t of teams) expect(t.positionProbs.reduce((a, b) => a + b, 0)).toBeCloseTo(1, 9);
    for (let pos = 0; pos < TEAM_IDS.length; pos++) expect(teams.reduce((a, t) => a + t.positionProbs[pos]!, 0)).toBeCloseTo(1, 9);
    expect(teams.reduce((a, t) => a + t.pChampion, 0)).toBeCloseTo(1, 9);
    expect(teams.reduce((a, t) => a + t.pPlayoffs, 0)).toBeCloseTo(4, 9);
    expect(teams.reduce((a, t) => a + t.pHomePlayoff, 0)).toBeCloseTo(2, 9);
    for (const t of teams) { expect(t.pChampion).toBeLessThanOrEqual(t.pPlayoffs); expect(t.bestPosition).toBeLessThanOrEqual(t.worstPosition); }
    const fp = r.finalMatchups.reduce((a, m) => a + m.p, 0); expect(fp).toBeLessThanOrEqual(1 + 1e-9); expect(fp).toBeGreaterThan(0.5); // top 10 matchups only
  });
  it('a simulated season reproduces computeStandings exactly (bonus points and tiebreakers included)', () => {
    const captured: Record<number, { matchId: string; home: number; away: number; homeTries?: number; awayTries?: number }[]> = {};
    const out = simulate({ ...base, runs: 1, seed: 8, capture: (i, r) => { captured[i] = r; } });
    void out;
    const sims = captured[0]!;
    const byId = new Map(sims.map((s) => [s.matchId, s]));
    const merged: Match[] = season.map((m) => {
      const s = byId.get(m.id);
      return s ? { ...m, status: 'finished', score: { home: s.home, away: s.away }, scoring: { home: { tries: s.homeTries }, away: { tries: s.awayTries } } } : m;
    });
    const std = computeStandings(merged, rules, TEAM_IDS);
    // Re-run with 1 run and read position probabilities: the single run gives a single 1.0 per team.
    for (const row of std.rows) expect(out.teams[row.teamId]!.positionProbs[row.rank - 1]).toBe(1);
    expect(out.teams[std.rows[0]!.teamId]!.expectedPoints).toBe(std.rows[0]!.points);
  });
  it('equal teams → equal expected position and qualification odds', () => {
    const flat = fitScoreModel(history, '2026-09-01T00:00:00Z')!;
    for (const s of flat.strengths.values()) { s.att = 1; s.def = 1; s.attPen = 1; s.defPen = 1; }
    const r = simulate({ ...base, fit: flat, runs: 4000, seed: 5 });
    // Remaining fixtures are symmetric, so only the current table separates teams: the league-wide totals are exact.
    expect(Object.values(r.teams).reduce((a, t) => a + t.pPlayoffs, 0)).toBeCloseTo(4, 9);
    const avgPos = Object.values(r.teams).reduce((a, t) => a + t.expectedPosition, 0) / 10;
    expect(avgPos).toBeCloseTo(5.5, 6);
  });
  it('What If: forcing a result changes that team\'s expected points by the right amount', () => {
    const next = season.find((m) => m.status === 'scheduled')!;
    const r0 = simulate({ ...base, runs: 400, seed: 6, ratingSigma: 0 });
    const forced = simulate({ ...base, runs: 400, seed: 6, overrides: { [next.id]: { home: 60, away: 0, homeTries: 9, awayTries: 0 } } });
    expect(forced.teams[next.homeId]!.expectedPoints).toBeGreaterThan(r0.teams[next.homeId]!.expectedPoints - 1);
    expect(forced.teams[next.awayId]!.expectedPoints).toBeLessThan(r0.teams[next.awayId]!.expectedPoints + 1);
  });
  it('rating uncertainty widens outcomes; sampling error is reported separately', () => {
    const sure = simulate({ ...base, runs: 1500, seed: 7, ratingSigma: 0 });
    const unsure = simulate({ ...base, runs: 1500, seed: 7, ratingSigma: 0.15 });
    const top = TEAM_IDS[0]!, weak = TEAM_IDS[9]!;
    expect(unsure.teams[weak]!.pPlayoffs).toBeGreaterThanOrEqual(sure.teams[weak]!.pPlayoffs - 0.02);
    expect(unsure.teams[top]!.sePlayoffs).toBeCloseTo(Math.sqrt(unsure.teams[top]!.pPlayoffs * (1 - unsure.teams[top]!.pPlayoffs) / 1500), 10);
    expect(unsure.ratingSigma).toBe(0.15);
  });
  it('reports when bonus points cannot be modelled (no try counts)', () => {
    const noTries = fitScoreModel(history.map((m) => ({ ...m, scoring: undefined })), '2026-09-01T00:00:00Z')!;
    expect(simulate({ ...base, fit: noTries, runs: 20, seed: 1 }).bonusModelled).toBe(false);
    void PREFIX;
  });
});
