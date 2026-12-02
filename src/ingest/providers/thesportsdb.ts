import { z } from 'zod';
import type { Competition, Match, MatchStatus, Team } from '../../domain/types';
import { matchTeam, slug } from '../identity';
import { ProviderError, createHttp, type HttpOptions } from './http';

/**
 * TheSportsDB v1 adapter (results/fixtures only — it supplies no event-level or player statistics we rely on).
 * Endpoint shapes follow the public v1 documentation; they could not be exercised from the build environment, so
 * the response schema is validated strictly and every failure is typed. Confirm the key's plan covers the league.
 * Scores that are null/absent mean "not played" — they are never coerced to 0.
 */
const EventSchema = z.object({
  idEvent: z.string(),
  strHomeTeam: z.string(),
  strAwayTeam: z.string(),
  idHomeTeam: z.string().nullish(),
  idAwayTeam: z.string().nullish(),
  intHomeScore: z.union([z.string(), z.number()]).nullish(),
  intAwayScore: z.union([z.string(), z.number()]).nullish(),
  intRound: z.union([z.string(), z.number()]).nullish(),
  strTimestamp: z.string().nullish(),
  dateEvent: z.string().nullish(),
  strTime: z.string().nullish(),
  strStatus: z.string().nullish(),
  strPostponed: z.string().nullish(),
  strVenue: z.string().nullish(),
});
const EventsResponse = z.object({ events: z.array(EventSchema).nullable().optional() });
export type TsdbEvent = z.infer<typeof EventSchema>;

export function mapStatus(e: TsdbEvent, hasScore: boolean): MatchStatus {
  const s = (e.strStatus ?? '').toLowerCase();
  if (/postpon/.test(s) || (e.strPostponed ?? '').toLowerCase() === 'yes') return 'postponed';
  if (/cancel/.test(s)) return 'cancelled';
  if (/abandon/.test(s)) return 'abandoned';
  if (/(finished|ft|aet|full time)/.test(s)) return hasScore ? 'finished' : 'scheduled'; // "finished" without a score is not trusted
  if (/(live|1h|2h|ht|half)/.test(s)) return 'live';
  return 'scheduled';
}

const toInt = (v: string | number | null | undefined): number | undefined => {
  if (v === null || v === undefined || v === '') return undefined;
  const n = Number(v);
  return Number.isInteger(n) && n >= 0 ? n : undefined;
};

export function normaliseEvents(events: TsdbEvent[], ctx: { competition: Competition; seasonId: string; teams: Team[]; fetchedAt: string; sourceId: string }): { matches: Match[]; skipped: { id: string; reason: string }[] } {
  const matches: Match[] = [], skipped: { id: string; reason: string }[] = [];
  for (const e of events) {
    const h = matchTeam(e.strHomeTeam, ctx.teams, e.idHomeTeam ? { providerId: { provider: 'thesportsdb', id: e.idHomeTeam } } : {});
    const a = matchTeam(e.strAwayTeam, ctx.teams, e.idAwayTeam ? { providerId: { provider: 'thesportsdb', id: e.idAwayTeam } } : {});
    if (h.status !== 'matched' || a.status !== 'matched') { skipped.push({ id: e.idEvent, reason: `unresolved team: ${e.strHomeTeam} v ${e.strAwayTeam}` }); continue; }
    const stamp = e.strTimestamp ? (e.strTimestamp.endsWith('Z') ? e.strTimestamp : `${e.strTimestamp}Z`) : e.dateEvent ? `${e.dateEvent}T${e.strTime ?? '00:00:00'}Z` : undefined;
    if (!stamp || Number.isNaN(Date.parse(stamp))) { skipped.push({ id: e.idEvent, reason: 'no usable kick-off time' }); continue; }
    const hs = toInt(e.intHomeScore), as = toInt(e.intAwayScore);
    const hasScore = hs !== undefined && as !== undefined;
    const status = mapStatus(e, hasScore);
    matches.push({
      id: `match:${slug(ctx.competition.name)}:tsdb-${e.idEvent}`, seasonId: ctx.seasonId, competitionId: ctx.competition.id, stageId: 'regular', round: e.intRound ?? '',
      homeId: h.id, awayId: a.id, neutral: false, kickoffUtc: new Date(stamp).toISOString().replace('.000Z', 'Z'), status,
      score: hasScore && (status === 'finished' || status === 'live') ? { home: hs, away: as } : undefined, coverage: 'results',
      provenance: { sourceId: ctx.sourceId, fetchedAt: ctx.fetchedAt, providerRef: e.idEvent },
    });
  }
  return { matches, skipped };
}

export function createTheSportsDb(key: string, http: HttpOptions = {}) {
  const get = createHttp({ minIntervalMs: 2200, ...http });
  const base = `https://www.thesportsdb.com/api/v1/json/${encodeURIComponent(key)}`;
  const events = async (path: string): Promise<TsdbEvent[]> => {
    const parsed = EventsResponse.safeParse(await get(`${base}/${path}`));
    if (!parsed.success) throw new ProviderError(`unexpected response shape: ${parsed.error.issues[0]?.message ?? ''}`, 'bad-response');
    return parsed.data.events ?? [];
  };
  return {
    season: (leagueId: string, season: string) => events(`eventsseason.php?id=${encodeURIComponent(leagueId)}&s=${encodeURIComponent(season)}`),
    next: (leagueId: string) => events(`eventsnextleague.php?id=${encodeURIComponent(leagueId)}`),
    past: (leagueId: string) => events(`eventspastleague.php?id=${encodeURIComponent(leagueId)}`),
  };
}
