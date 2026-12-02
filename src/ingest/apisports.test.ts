import { describe, expect, it, vi } from 'vitest';
import type { Competition, Team } from '../domain/types';
import { createApiSports, formatLeagueReport, mapStatus, matchTargets, newTeams, normaliseGames, throwIfApiError, type ApiGame, type ApiLeague } from './providers/apisports';
import { matchTeam } from './identity';
import { mergeMatches } from './merge';

const comp: Competition = { id: 'comp:x', name: 'Demo League', short: 'DL', level: 'club', gender: 'men', nzFocus: true, providerIds: {} };
const json = (body: unknown, status = 200, headers: Record<string, string> = {}) => new Response(JSON.stringify(body), { status, headers });
const opts = (f: typeof fetch) => ({ fetchImpl: f, sleep: async () => {}, minIntervalMs: 0, maxRetries: 0 });
const game = (over: Partial<ApiGame> & { id: number }): ApiGame => ({ date: '2026-03-01T19:35:00+13:00', timestamp: null, week: 'Round 1', status: { long: 'Match Finished', short: 'FT' }, teams: { home: { id: 11, name: 'Harbour Mariners' }, away: { id: 12, name: 'Southern Stags' } }, scores: { home: 24, away: 17 }, periods: { first: { home: 10, away: 7 } }, ...over });
const ctx = (teams: Team[]) => ({ competition: comp, seasonId: 'season:x', teams, fetchedAt: '2026-03-02T00:00:00Z', sourceId: 'src:as' });

describe('API-Sports: requests, keys and quota', () => {
  it('sends the key in a header, never in the URL, and records quota headers', async () => {
    const f = vi.fn<typeof fetch>(async () => json({ errors: [], results: 0, response: [] }, 200, { 'x-ratelimit-requests-remaining': '97', 'x-ratelimit-requests-limit': '100' }));
    const api = createApiSports('SECRET-KEY', opts(f));
    await api.leagues();
    const [url, init] = f.mock.calls[0]!;
    expect(url).toBe('https://v1.rugby.api-sports.io/leagues');
    expect(url).not.toContain('SECRET');
    expect((init!.headers as Record<string, string>)['x-apisports-key']).toBe('SECRET-KEY');
    expect(api.quota).toMatchObject({ remainingToday: 97, limitToday: 100 });
  });
  it('requests games with league and season parameters', async () => {
    const f = vi.fn<typeof fetch>(async () => json({ errors: [], response: [] }));
    await createApiSports('k', opts(f)).games(123, 2026);
    expect(f.mock.calls[0]![0]).toBe('https://v1.rugby.api-sports.io/games?league=123&season=2026');
  });
});

describe('API-Sports: failures hidden inside HTTP 200', () => {
  it('maps token and plan-access errors (e.g. a free plan asking for a restricted season) to unauthorised', () => {
    expect(() => throwIfApiError({ errors: { token: 'Error/Missing application key.' }, response: [] })).toThrowError(expect.objectContaining({ kind: 'unauthorised' }));
    expect(() => throwIfApiError({ errors: { plan: 'Free plans do not have access to this season.' }, response: [] })).toThrowError(expect.objectContaining({ kind: 'unauthorised' }));
    expect(() => throwIfApiError({ errors: { something: 'unrelated problem' }, response: [] })).toThrowError(expect.objectContaining({ kind: 'bad-response' }));
  });
  it('maps quota exhaustion to rate-limited', () => {
    expect(() => throwIfApiError({ errors: { requests: 'You have reached the request limit for the day.' }, response: [] })).toThrowError(expect.objectContaining({ kind: 'rate-limited' }));
    expect(() => throwIfApiError({ errors: { rateLimit: 'Too many requests.' }, response: [] })).toThrowError(expect.objectContaining({ kind: 'rate-limited' }));
  });
  it('accepts empty error containers ([] and {}) and rejects non-envelopes', () => {
    expect(() => throwIfApiError({ errors: [], response: [] })).not.toThrow();
    expect(() => throwIfApiError({ errors: {}, response: [] })).not.toThrow();
    expect(() => throwIfApiError('<html>')).toThrowError(expect.objectContaining({ kind: 'bad-response' }));
  });
  it('fails without partial output when a game has an unexpected shape', async () => {
    const api = createApiSports('k', opts(vi.fn<typeof fetch>(async () => json({ errors: [], response: [{ id: 1, nope: true }] }))));
    await expect(api.games(1, 2026)).rejects.toMatchObject({ kind: 'bad-response' });
  });
  it('surfaces HTTP-level rate limiting and auth failures from the shared client', async () => {
    await expect(createApiSports('k', opts(vi.fn<typeof fetch>(async () => json({}, 429)))).leagues()).rejects.toMatchObject({ kind: 'rate-limited' });
    await expect(createApiSports('k', opts(vi.fn<typeof fetch>(async () => json({}, 401)))).leagues()).rejects.toMatchObject({ kind: 'unauthorised' });
  });
});

describe('API-Sports: game normalisation', () => {
  const teams = newTeams([game({ id: 1 })], [], 'club');
  it('creates teams keyed by provider id and matches by id even if names later change', () => {
    expect(teams.map((t) => t.providerIds['apisports']).sort()).toEqual(['11', '12']);
    expect(newTeams([game({ id: 2 })], teams, 'club')).toEqual([]);
    expect(matchTeam('Renamed Club', teams, { providerId: { provider: 'apisports', id: '11' } })).toMatchObject({ status: 'matched', method: 'provider-id' });
  });
  it('maps finished, half-time, extra time, scheduled (null scores), live, postponed, cancelled', () => {
    const { matches } = normaliseGames([
      game({ id: 1 }),
      game({ id: 2, status: { long: 'After Extra Time', short: 'AET' }, scores: { home: 30, away: 27 } }),
      game({ id: 3, status: { long: 'Not Started', short: 'NS' }, scores: { home: null, away: null }, periods: null }),
      game({ id: 4, status: { long: 'Second Half', short: '2H' }, scores: { home: 12, away: 9 } }),
      game({ id: 5, status: { long: 'Postponed', short: 'PST' }, scores: { home: null, away: null } }),
      game({ id: 6, status: { long: 'Cancelled', short: 'CANC' }, scores: { home: null, away: null } }),
    ], ctx(teams));
    expect(matches.map((m) => m.status)).toEqual(['finished', 'finished', 'scheduled', 'live', 'postponed', 'cancelled']);
    expect(matches[0]!.score).toEqual({ home: 24, away: 17, halfTimeHome: 10, halfTimeAway: 7 });
    expect(matches[1]!.score!.extraTime).toBe(true);
    expect(matches[2]!.score).toBeUndefined();
    expect(matches[0]!.kickoffUtc).toBe('2026-03-01T06:35:00Z');
    expect(matches[0]!.provenance.providerRef).toBe('1');
    expect(matches.every((m) => m.coverage === 'results')).toBe(true);
  });
  it('never turns missing scores into 0-0 and distrusts "finished" without a score', () => {
    expect(mapStatus('FT', false)).toBe('scheduled');
    const { matches } = normaliseGames([game({ id: 7, scores: { home: null, away: null } })], ctx(teams));
    expect(matches[0]!.status).toBe('scheduled'); expect(matches[0]!.score).toBeUndefined();
    expect(mapStatus('ZZZ', false)).toBe('scheduled');
  });
  it('prefers the unix timestamp and skips games with unmapped teams or no time', () => {
    const { matches, skipped } = normaliseGames([game({ id: 8, timestamp: 1772346900, date: null }), game({ id: 9, teams: { home: { id: 99, name: 'Ghost' }, away: { id: 12, name: 'Southern Stags' } } }), game({ id: 10, date: null, timestamp: null })], ctx(teams));
    expect(matches).toHaveLength(1);
    expect(matches[0]!.kickoffUtc).toBe('2026-03-01T06:35:00Z');
    expect(skipped.map((s) => s.id)).toEqual(['9', '10']);
  });
  it('re-importing is idempotent and a stale scheduled copy cannot undo a result', () => {
    const fin = normaliseGames([game({ id: 1 })], ctx(teams)).matches;
    const first = mergeMatches([], fin);
    expect(mergeMatches(first.merged, fin).changes).toEqual([]);
    const stale = normaliseGames([game({ id: 1, status: { long: 'Not Started', short: 'NS' }, scores: { home: null, away: null } })], ctx(teams)).matches;
    expect(mergeMatches(first.merged, stale).changes[0]!.kind).toBe('rejected-regression');
  });
});

describe('API-Sports: league coverage report', () => {
  const lg = (id: number, name: string, country: string, seasons: number[]): ApiLeague => ({ id, name, type: 'League', country: { name: country, code: null }, seasons: seasons.map((s, i) => ({ season: s, current: i === seasons.length - 1 })) });
  const leagues = [lg(1, 'Super Rugby Pacific', 'World', [2022, 2023, 2024]), lg(2, 'Six Nations', 'World', [2020, 2021]), lg(3, 'Premiership Rugby', 'England', [2019])];
  it('reports found and missing target competitions without pretending coverage', () => {
    const t = matchTargets(leagues);
    expect(t.find((x) => x.label === 'Super Rugby Pacific')!.leagues).toHaveLength(1);
    expect(t.find((x) => x.label === 'Farah Palmer Cup')!.leagues).toHaveLength(0);
    const rep = formatLeagueReport(leagues, { quota: { remainingToday: 99, limitToday: 100 } });
    expect(rep).toContain('✔ Super Rugby Pacific');
    expect(rep).toContain('✘ Farah Palmer Cup');
    expect(rep).toContain('2022–2024 (3 seasons, current 2024)');
    expect(rep).toContain('99 of 100 requests remaining');
    expect(rep).toContain('only a lead');
  });
  it('supports --search and --all', () => {
    expect(formatLeagueReport(leagues, { search: 'six' })).toContain('Matches for /six/i: 1');
    expect(formatLeagueReport(leagues, { all: true })).toContain('Premiership Rugby');
  });
});
