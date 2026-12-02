import { z } from 'zod';
import type { Competition, Match, MatchStatus, Team } from '../../domain/types';
import { slug } from '../identity';
import { ProviderError, createHttp, type HttpOptions } from './http';

/**
 * API-Sports Rugby adapter (https://v1.rugby.api-sports.io), fixtures/results only.
 *
 * The request/response shapes follow the public API-Sports documentation as remembered at build time and could NOT
 * be exercised against the live API (the build sandbox blocked the host). Responses are therefore validated strictly:
 * an unexpected shape fails with `bad-response` and writes nothing. The API reports many failures inside a 200
 * response (`errors`), which are mapped to typed errors here. The key travels in a header, never in a URL or log.
 * Scores that are null mean "not played" and are never coerced to 0.
 */
export const APISPORTS_BASE = 'https://v1.rugby.api-sports.io';

const Envelope = z.object({
  errors: z.union([z.array(z.unknown()), z.record(z.string(), z.unknown())]).optional(),
  results: z.number().optional(),
  response: z.array(z.unknown()).optional(),
});

const LeagueSchema = z.object({
  id: z.number(),
  name: z.string(),
  type: z.string().nullish(),
  country: z.object({ name: z.string().nullish(), code: z.string().nullish() }).nullish(),
  seasons: z.array(z.object({ season: z.union([z.number(), z.string()]), current: z.boolean().nullish(), start: z.string().nullish(), end: z.string().nullish() })).nullish(),
});
export type ApiLeague = z.infer<typeof LeagueSchema>;

const Score = z.number().int().nonnegative().nullish();
const GameSchema = z.object({
  id: z.number(),
  date: z.string().nullish(),
  timestamp: z.number().nullish(),
  week: z.union([z.string(), z.number()]).nullish(),
  status: z.object({ long: z.string().nullish(), short: z.string().nullish() }),
  teams: z.object({ home: z.object({ id: z.number(), name: z.string() }), away: z.object({ id: z.number(), name: z.string() }) }),
  scores: z.object({ home: Score, away: Score }),
  periods: z.object({ first: z.object({ home: Score, away: Score }).nullish() }).partial().nullish(),
});
export type ApiGame = z.infer<typeof GameSchema>;

export interface Quota { remainingToday?: number; limitToday?: number; remainingPerMinute?: number }

/** Map API-Sports short status codes. Unknown codes are treated as not-started rather than guessed. */
export function mapStatus(short: string | null | undefined, hasScore: boolean): MatchStatus {
  switch ((short ?? '').toUpperCase()) {
    case 'FT': case 'AET': case 'AOT': case 'AWD': case 'WO': return hasScore ? 'finished' : 'scheduled';
    case '1H': case 'HT': case '2H': case 'ET': case 'BT': case 'PT': case 'LIVE': return 'live';
    case 'PST': case 'SUSP': case 'INTR': return 'postponed';
    case 'CANC': return 'cancelled';
    case 'ABD': return 'abandoned';
    default: return 'scheduled'; // NS, TBD and anything unrecognised
  }
}

function parseItems<T>(schema: z.ZodType<T>, items: unknown[], what: string): T[] {
  const out: T[] = [];
  for (const [i, it] of items.entries()) {
    const r = schema.safeParse(it);
    if (!r.success) throw new ProviderError(`unexpected ${what} shape at item ${i}: ${r.error.issues[0]?.path.join('.')} ${r.error.issues[0]?.message ?? ''}`, 'bad-response');
    out.push(r.data);
  }
  return out;
}

/** The API signals auth/quota problems in `errors` even on HTTP 200. */
export function throwIfApiError(body: unknown): void {
  const env = Envelope.safeParse(body);
  if (!env.success) throw new ProviderError('response is not an API-Sports envelope', 'bad-response');
  const errs = env.data.errors;
  const entries = Array.isArray(errs) ? errs.map((e) => ['', String(e)] as const) : Object.entries(errs ?? {}).map(([k, v]) => [k, String(v)] as const);
  if (!entries.length) return;
  const text = entries.map(([k, v]) => `${k ? `${k}: ` : ''}${v}`).join('; ');
  if (entries.some(([k, v]) => /token|key|auth|subscription|access/i.test(`${k} ${v}`))) throw new ProviderError(`API-Sports rejected the credentials or plan (${text})`, 'unauthorised');
  if (entries.some(([k, v]) => /rate|request|limit|quota/i.test(`${k} ${v}`))) throw new ProviderError(`API-Sports quota or rate limit reached (${text})`, 'rate-limited');
  throw new ProviderError(`API-Sports error: ${text}`, 'bad-response');
}

export function createApiSports(key: string, http: HttpOptions = {}, baseUrl: string = APISPORTS_BASE) {
  const quota: Quota = {};
  const get = createHttp({
    minIntervalMs: 2200,
    ...http,
    onResponse: (res) => {
      const n = (h: string) => { const v = Number(res.headers.get(h)); return res.headers.get(h) !== null && Number.isFinite(v) ? v : undefined; };
      quota.remainingToday = n('x-ratelimit-requests-remaining') ?? quota.remainingToday;
      quota.limitToday = n('x-ratelimit-requests-limit') ?? quota.limitToday;
      quota.remainingPerMinute = n('x-ratelimit-remaining') ?? quota.remainingPerMinute;
      http.onResponse?.(res);
    },
  });
  const call = async (path: string): Promise<unknown[]> => {
    const body = await get(`${baseUrl}/${path}`, { 'x-apisports-key': key });
    throwIfApiError(body);
    return Envelope.parse(body).response ?? [];
  };
  return {
    quota,
    /** One request returns every league on the plan; filter client-side to save quota. */
    leagues: async (): Promise<ApiLeague[]> => parseItems(LeagueSchema, await call('leagues'), 'league'),
    games: async (leagueId: number | string, season: number | string): Promise<ApiGame[]> => parseItems(GameSchema, await call(`games?league=${encodeURIComponent(String(leagueId))}&season=${encodeURIComponent(String(season))}`), 'game'),
  };
}

/** Competitions this project cares about, as case-insensitive patterns over the league name. */
export const TARGETS: { label: string; pattern: RegExp; countryHint?: RegExp }[] = [
  { label: 'Super Rugby Pacific', pattern: /super rugby/i },
  { label: 'NPC (National Provincial Championship)', pattern: /\bnpc\b|national provincial|bunnings/i },
  { label: 'Farah Palmer Cup', pattern: /farah palmer/i },
  { label: 'Super Rugby Aupiki', pattern: /aupiki/i },
  { label: 'Ranfurly Shield', pattern: /ranfurly/i },
  { label: 'Rugby Championship', pattern: /rugby championship|tri.?nations/i },
  { label: 'Six Nations', pattern: /six nations/i },
  { label: "Men's Rugby World Cup", pattern: /world cup/i },
  { label: 'British & Irish Lions', pattern: /lions/i },
  { label: 'International tests', pattern: /international|test match/i },
  { label: 'English Premiership', pattern: /premiership/i },
  { label: 'United Rugby Championship', pattern: /united rugby|\burc\b/i },
  { label: 'Top 14', pattern: /top 14/i },
];

export function matchTargets(leagues: ApiLeague[]): { label: string; leagues: ApiLeague[] }[] {
  return TARGETS.map((t) => ({ label: t.label, leagues: leagues.filter((l) => t.pattern.test(l.name)) }));
}

export function seasonRange(l: ApiLeague): string {
  const ys = (l.seasons ?? []).map((s) => Number(s.season)).filter(Number.isFinite).sort((a, b) => a - b);
  if (!ys.length) return 'no seasons listed';
  const cur = (l.seasons ?? []).find((s) => s.current);
  return `${ys[0]}–${ys.at(-1)} (${ys.length} season${ys.length === 1 ? '' : 's'}${cur ? `, current ${cur.season}` : ''})`;
}

const toIso = (g: ApiGame): string | undefined => {
  const ms = g.timestamp != null ? g.timestamp * 1000 : g.date ? Date.parse(g.date) : NaN;
  return Number.isNaN(ms) ? undefined : new Date(ms).toISOString().replace('.000Z', 'Z');
};

/** Teams seen in the games that are not yet known by provider id. Names are taken as supplied; review aliases/short codes. */
export function newTeams(games: ApiGame[], existing: Team[], kind: Team['kind']): Team[] {
  const known = new Set(existing.map((t) => t.providerIds['apisports']).filter(Boolean));
  const out = new Map<number, Team>();
  for (const g of games) for (const t of [g.teams.home, g.teams.away]) {
    if (known.has(String(t.id)) || out.has(t.id)) continue;
    const taken = existing.some((e) => e.id === `team:${slug(t.name)}`) || [...out.values()].some((e) => e.id === `team:${slug(t.name)}`);
    out.set(t.id, { id: taken ? `team:${slug(t.name)}-${t.id}` : `team:${slug(t.name)}`, name: t.name, short: t.name.replace(/[^A-Za-z]/g, '').slice(0, 3).toUpperCase(), kind, colour: '#64748b', aliases: [], providerIds: { apisports: String(t.id) } });
  }
  return [...out.values()];
}

export function normaliseGames(games: ApiGame[], ctx: { competition: Competition; seasonId: string; teams: Team[]; fetchedAt: string; sourceId: string }): { matches: Match[]; skipped: { id: string; reason: string }[] } {
  const byProvider = new Map(ctx.teams.filter((t) => t.providerIds['apisports']).map((t) => [t.providerIds['apisports']!, t.id]));
  const matches: Match[] = [], skipped: { id: string; reason: string }[] = [];
  for (const g of games) {
    const home = byProvider.get(String(g.teams.home.id)), away = byProvider.get(String(g.teams.away.id));
    if (!home || !away) { skipped.push({ id: String(g.id), reason: `team id not mapped: ${g.teams.home.name} v ${g.teams.away.name}` }); continue; }
    const kickoffUtc = toIso(g);
    if (!kickoffUtc) { skipped.push({ id: String(g.id), reason: 'no usable kick-off time' }); continue; }
    const hs = g.scores.home ?? undefined, as = g.scores.away ?? undefined;
    const hasScore = hs !== undefined && as !== undefined;
    const status = mapStatus(g.status.short, hasScore);
    const first = g.periods?.first;
    const ht = first && first.home != null && first.away != null ? { halfTimeHome: first.home, halfTimeAway: first.away } : {};
    matches.push({
      id: `match:${slug(ctx.competition.name)}:as-${g.id}`, seasonId: ctx.seasonId, competitionId: ctx.competition.id, stageId: 'regular', round: g.week ?? '',
      homeId: home, awayId: away, neutral: false, kickoffUtc, status,
      score: hasScore && (status === 'finished' || status === 'live') ? { home: hs, away: as, ...ht, ...((g.status.short ?? '').toUpperCase() === 'AET' ? { extraTime: true } : {}) } : undefined,
      coverage: 'results', provenance: { sourceId: ctx.sourceId, fetchedAt: ctx.fetchedAt, providerRef: String(g.id) },
    });
  }
  return { matches, skipped };
}

/** Plain-text coverage report for `ingest -- apisports-leagues`. */
export function formatLeagueReport(leagues: ApiLeague[], o: { search?: string; all?: boolean; quota?: Quota } = {}): string {
  const lines: string[] = [];
  const line = (l: ApiLeague) => `  ${String(l.id).padStart(5)}  ${l.name}  [${l.type ?? '?'}${l.country?.name ? `, ${l.country.name}` : ''}]  ${seasonRange(l)}`;
  lines.push(`${leagues.length} leagues available on this key.`, '');
  if (o.search) {
    const re = new RegExp(o.search, 'i');
    const hits = leagues.filter((l) => re.test(l.name) || re.test(l.country?.name ?? ''));
    lines.push(`Matches for /${o.search}/i: ${hits.length}`, ...hits.map(line));
  } else if (o.all) {
    lines.push(...[...leagues].sort((a, b) => a.name.localeCompare(b.name)).map(line));
  } else {
    lines.push('Target competitions:');
    for (const t of matchTargets(leagues)) {
      lines.push(t.leagues.length ? `✔ ${t.label}` : `✘ ${t.label}  — not found by name (try --search)`);
      for (const l of t.leagues.slice(0, 6)) lines.push(line(l));
      if (t.leagues.length > 6) lines.push(`        … ${t.leagues.length - 6} more`);
    }
    lines.push('', 'A name match is only a lead: confirm the league id, seasons and results depth with `apisports --league <id> --season <year>` before relying on it.');
  }
  const q = o.quota;
  if (q && (q.remainingToday !== undefined || q.limitToday !== undefined)) lines.push('', `Quota: ${q.remainingToday ?? '?'} of ${q.limitToday ?? '?'} requests remaining today.`);
  return lines.join('\n');
}
