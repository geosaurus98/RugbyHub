import { describe, expect, it, vi } from 'vitest';
import type { Competition, Match, Player, Team } from '../domain/types';
import { zonedToUtc } from '../engine/timezone';
import { importResultsCsv, parseCsv } from './csv';
import { matchPlayer, matchTeam, normaliseName } from './identity';
import { mergeMatches } from './merge';
import { ProviderError, createHttp } from './providers/http';
import { createTheSportsDb, normaliseEvents, type TsdbEvent } from './providers/thesportsdb';
import { fm } from '../engine/testkit';

const team = (id: string, name: string, aliases: string[] = [], providerIds: Record<string, string> = {}): Team => ({ id, name, short: name.slice(0, 3), kind: 'club', colour: '#000', aliases, providerIds });
const teams = [team('team:a', 'Harbour Mariners', ['Mariners']), team('team:b', 'Southern Stags', ['Stags RFC'], { thesportsdb: '777' }), team('team:c', 'Southern Stars')];
const comp: Competition = { id: 'comp:x', name: 'Demo League', short: 'DL', level: 'club', gender: 'men', nzFocus: true, providerIds: {} };

describe('identity matching', () => {
  it('normalises case, diacritics, punctuation and noise words', () => {
    expect(normaliseName('  Hārbour-Mariners R.F.C. ')).toBe('harbour mariners');
    expect(normaliseName('The Fijian Drua Rugby Club')).toBe('fijian drua');
  });
  it('matches by provider id first, then exact, then alias', () => {
    expect(matchTeam('anything', teams, { providerId: { provider: 'thesportsdb', id: '777' } })).toMatchObject({ status: 'matched', id: 'team:b', method: 'provider-id' });
    expect(matchTeam('harbour mariners', teams)).toMatchObject({ id: 'team:a', method: 'exact' });
    expect(matchTeam('Mariners', teams)).toMatchObject({ id: 'team:a', method: 'alias' });
  });
  it('fuzzy-matches clear typos but refuses near-ties', () => {
    expect(matchTeam('Harbor Mariners', teams)).toMatchObject({ status: 'matched', id: 'team:a', method: 'fuzzy' });
    const r = matchTeam('Southern Star', teams); // equidistant-ish between Stags and Stars
    expect(r.status).not.toBe('unmatched');
    expect(matchTeam('Completely Different', teams).status).toBe('unmatched');
  });
  const players: Player[] = [
    { id: 'p1', name: 'Sam Test', dateOfBirth: '1999-01-01', position: 'wing', careerTeams: [], aliases: [], providerIds: {} },
    { id: 'p2', name: 'Sam Test', dateOfBirth: '2001-05-05', position: 'prop', careerTeams: [], aliases: [], providerIds: {} },
  ];
  it('players: DOB disambiguates same-name players; same name + different DOB is not a match', () => {
    expect(matchPlayer({ name: 'Sam Test', dateOfBirth: '2001-05-05' }, players)).toMatchObject({ status: 'matched', id: 'p2' });
    expect(matchPlayer({ name: 'Sam Test' }, players).status).toBe('ambiguous');
    expect(matchPlayer({ name: 'Sam Test', dateOfBirth: '1980-01-01' }, players).status).toBe('unmatched');
  });
});

describe('time zone conversion on import', () => {
  it('converts Auckland wall-clock to UTC across DST', () => {
    expect(zonedToUtc('2026-12-04', '19:35', 'Pacific/Auckland')).toBe('2026-12-04T06:35:00Z');
    expect(zonedToUtc('2026-07-04', '19:35', 'Pacific/Auckland')).toBe('2026-07-04T07:35:00Z');
    expect(zonedToUtc('2026-04-05', '02:30', 'Pacific/Auckland')).toBe('2026-04-04T13:30:00Z'); // ambiguous hour → first (NZDT) occurrence
  });
});

describe('CSV import', () => {
  const csv = `date,time,competition,season,round,home,away,homeScore,awayScore,homeTries,awayTries
2026-03-01,19:35,Demo League,2026,1,Harbour Mariners,Southern Stags,24,17,3,2
2026-03-08,19:35,Demo League,2026,2,Mariners,"Stags RFC",,,,
2026-03-15,19:35,Demo League,2026,3,Nobody FC,Southern Stags,10,3,,
2026-03-22,19:35,Demo League,2026,4,Harbour Mariners,Harbour Mariners,10,3,,
2026-03-29,19:35,Demo League,2026,5,Harbour Mariners,Southern Stags,10,,,`;
  const r = importResultsCsv(csv, { competition: comp, teams, sourceId: 'src:csv', fetchedAt: '2026-03-30T00:00:00Z', timeZone: 'Pacific/Auckland' });
  it('parses quoted fields and CRLF', () => { expect(parseCsv('a,b\r\n"x,1","he said ""hi"""\r\n')).toEqual([{ a: 'x,1', b: 'he said "hi"' }]); });
  it('imports valid rows with UTC kick-offs', () => {
    expect(r.matches).toHaveLength(2);
    expect(r.matches[0]).toMatchObject({ status: 'finished', kickoffUtc: '2026-03-01T06:35:00Z', coverage: 'scoring' });
  });
  it('blank scores are unplayed, NOT 0-0', () => {
    expect(r.matches[1]!.status).toBe('scheduled');
    expect(r.matches[1]!.score).toBeUndefined();
  });
  it('blank try counts stay undefined (never zero)', () => {
    const only = importResultsCsv('date,competition,season,home,away,homeScore,awayScore,homeTries,awayTries\n2026-03-01,Demo League,2026,Mariners,Stags RFC,10,3,,', { competition: comp, teams, sourceId: 's', fetchedAt: '2026-03-30T00:00:00Z' });
    expect(only.matches[0]!.scoring).toBeUndefined();
    expect(only.matches[0]!.coverage).toBe('results');
  });
  it('reports unresolved teams, self-play and half-supplied scores instead of importing them', () => {
    expect(r.unmatchedTeams).toContain('Nobody FC');
    expect(r.errors.map((e) => e.message).join('|')).toMatch(/same team/);
    expect(r.errors.map((e) => e.message).join('|')).toMatch(/only one of/);
    expect(r.errors).toHaveLength(3);
  });
});

describe('fixture updates', () => {
  const base = (over: Partial<Match> = {}) => fm('m1', 'A', 'B', 0, 0, undefined, undefined, { status: 'scheduled', score: undefined, kickoffUtc: '2026-03-01T06:00:00Z', ...over });
  it('adds new, reschedules, and records status/score changes', () => {
    const a = mergeMatches([base()], [base({ kickoffUtc: '2026-03-02T06:00:00Z' }), base({ id: 'm2' })]);
    expect(a.changes.map((c) => c.kind).sort()).toEqual(['added', 'rescheduled']);
    const b = mergeMatches(a.merged, [base({ id: 'm2', status: 'postponed' })]);
    expect(b.changes).toEqual([{ matchId: 'm2', kind: 'status', from: 'scheduled', to: 'postponed' }]);
    const c = mergeMatches(b.merged, [base({ id: 'm2', status: 'finished', score: { home: 10, away: 3 } })]);
    expect(c.changes.map((x) => x.kind).sort()).toEqual(['score', 'status']);
  });
  it('rejects a stale payload that would move a finished match backwards', () => {
    const fin = base({ status: 'finished', score: { home: 20, away: 10 } });
    const out = mergeMatches([fin], [base()]);
    expect(out.changes[0]!.kind).toBe('rejected-regression');
    expect(out.merged[0]!.status).toBe('finished');
    expect(out.merged[0]!.score).toEqual({ home: 20, away: 10 });
  });
  it('does not erase existing detail with an absent field', () => {
    const rich = base({ referee: 'X. Ref', status: 'finished', score: { home: 1, away: 0 }, scoring: { home: { tries: 1 }, away: { tries: 0 } } });
    const out = mergeMatches([rich], [{ ...rich, referee: undefined, scoring: undefined }]);
    expect(out.merged[0]!.referee).toBe('X. Ref');
    expect(out.merged[0]!.scoring).toBeDefined();
  });
});

describe('provider HTTP resilience', () => {
  const res = (status: number, body: unknown = {}, headers: Record<string, string> = {}) => new Response(JSON.stringify(body), { status, headers });
  it('retries on 429 honouring Retry-After, then succeeds', async () => {
    const sleeps: number[] = [];
    const f = vi.fn().mockResolvedValueOnce(res(429, {}, { 'retry-after': '3' })).mockResolvedValueOnce(res(200, { ok: 1 }));
    const get = createHttp({ fetchImpl: f as unknown as typeof fetch, sleep: async (ms) => { sleeps.push(ms); }, minIntervalMs: 0 });
    expect(await get('http://x')).toEqual({ ok: 1 });
    expect(sleeps).toContain(3000);
  });
  it('gives up after max retries with a typed error', async () => {
    const f = vi.fn().mockImplementation(async () => res(503));
    const get = createHttp({ fetchImpl: f as unknown as typeof fetch, sleep: async () => {}, minIntervalMs: 0, maxRetries: 2 });
    await expect(get('http://x')).rejects.toMatchObject({ kind: 'unavailable' });
    expect(f).toHaveBeenCalledTimes(3);
  });
  it('reports rate-limit exhaustion, auth failure, network failure and invalid JSON distinctly', async () => {
    const mk = (impl: () => Promise<Response>, retries = 0) => createHttp({ fetchImpl: vi.fn(impl) as unknown as typeof fetch, sleep: async () => {}, minIntervalMs: 0, maxRetries: retries });
    await expect(mk(async () => res(429))('x')).rejects.toMatchObject({ kind: 'rate-limited' });
    await expect(mk(async () => res(401))('x')).rejects.toMatchObject({ kind: 'unauthorised' });
    await expect(mk(async () => { throw new Error('ECONNRESET'); })('x')).rejects.toMatchObject({ kind: 'unavailable' });
    await expect(mk(async () => new Response('<html>', { status: 200 }))('x')).rejects.toMatchObject({ kind: 'bad-response' });
  });
  it('spaces requests by the minimum interval', async () => {
    let t = 0; const sleeps: number[] = [];
    const get = createHttp({ fetchImpl: vi.fn(async () => res(200, {})) as unknown as typeof fetch, sleep: async (ms) => { sleeps.push(ms); t += ms; }, now: () => t, minIntervalMs: 2000 });
    await get('a'); await get('b');
    expect(sleeps).toEqual([2000]);
  });
});

describe('TheSportsDB adapter', () => {
  const ev = (over: Partial<TsdbEvent> = {}): TsdbEvent => ({ idEvent: '1', strHomeTeam: 'Harbour Mariners', strAwayTeam: 'Southern Stags', intHomeScore: '24', intAwayScore: '17', strTimestamp: '2026-03-01T06:35:00', strStatus: 'Match Finished', ...over });
  const ctx = { competition: comp, seasonId: 'season:x', teams, fetchedAt: '2026-03-02T00:00:00Z', sourceId: 'src:tsdb' };
  it('maps finished, scheduled (null scores), postponed and drops unresolved teams', () => {
    const { matches, skipped } = normaliseEvents([ev(), ev({ idEvent: '2', intHomeScore: null, intAwayScore: null, strStatus: 'Not Started' }), ev({ idEvent: '3', strStatus: 'Postponed', intHomeScore: null, intAwayScore: null }), ev({ idEvent: '4', strHomeTeam: 'Mystery XV' })], ctx);
    expect(matches.map((m) => m.status)).toEqual(['finished', 'scheduled', 'postponed']);
    expect(matches[0]!.score).toEqual({ home: 24, away: 17 });
    expect(matches[1]!.score).toBeUndefined();
    expect(skipped).toHaveLength(1);
  });
  it('does not trust "finished" with no score, and never turns null into 0', () => {
    const { matches } = normaliseEvents([ev({ intHomeScore: null, intAwayScore: null })], ctx);
    expect(matches[0]!.status).toBe('scheduled'); expect(matches[0]!.score).toBeUndefined();
  });
  it('rejects malformed provider responses without partial output', async () => {
    const f = vi.fn(async () => new Response(JSON.stringify({ events: [{ nope: true }] }), { status: 200 }));
    const api = createTheSportsDb('k', { fetchImpl: f as unknown as typeof fetch, sleep: async () => {}, minIntervalMs: 0 });
    await expect(api.season('1', '2026')).rejects.toBeInstanceOf(ProviderError);
  });
  it('treats `events: null` (no fixtures) as empty, not an error', async () => {
    const f = vi.fn(async () => new Response(JSON.stringify({ events: null }), { status: 200 }));
    const api = createTheSportsDb('k', { fetchImpl: f as unknown as typeof fetch, sleep: async () => {}, minIntervalMs: 0 });
    expect(await api.next('1')).toEqual([]);
  });
});

describe('re-ingestion', () => {
  it('importing the same file twice is idempotent (no duplicate matches, no changes)', () => {
    const csv = 'date,competition,season,home,away,homeScore,awayScore\n2026-03-01,Demo League,2026,Mariners,Stags RFC,10,3';
    const a = importResultsCsv(csv, { competition: comp, teams, sourceId: 's', fetchedAt: '2026-03-02T00:00:00Z' }).matches;
    const first = mergeMatches([], a);
    const second = mergeMatches(first.merged, a);
    expect(second.merged).toHaveLength(1);
    expect(second.changes).toEqual([]);
  });
});
