import type { Competition, Id, Match, Team } from '../domain/types';
import { CsvResultRowSchema } from '../domain/schemas';
import { zonedToUtc } from '../engine/timezone';
import { matchTeam, slug } from './identity';

/** RFC-4180-ish CSV parser (quoted fields, escaped quotes, CRLF). */
export function parseCsv(text: string): Record<string, string>[] {
  const rows: string[][] = [];
  let row: string[] = [], cell = '', inQ = false;
  for (let i = 0; i < text.length; i++) {
    const c = text[i]!;
    if (inQ) {
      if (c === '"') { if (text[i + 1] === '"') { cell += '"'; i++; } else inQ = false; } else cell += c;
    } else if (c === '"') inQ = true;
    else if (c === ',') { row.push(cell); cell = ''; }
    else if (c === '\n' || c === '\r') { if (c === '\r' && text[i + 1] === '\n') i++; row.push(cell); cell = ''; if (row.some((x) => x.trim() !== '')) rows.push(row); row = []; }
    else cell += c;
  }
  row.push(cell); if (row.some((x) => x.trim() !== '')) rows.push(row);
  const [head, ...body] = rows;
  if (!head) return [];
  const keys = head.map((h) => h.trim());
  return body.map((r) => Object.fromEntries(keys.map((k, i) => [k, (r[i] ?? '').trim()])));
}

export interface ImportReport { matches: Match[]; errors: { line: number; message: string }[]; unmatchedTeams: string[]; ambiguousTeams: string[] }

export interface CsvImportOptions {
  competition: Competition;
  teams: Team[];
  sourceId: Id;
  fetchedAt: string;
  /** Zone the CSV's date/time columns are written in. Defaults to UTC. */
  timeZone?: string;
  /** Season id builder; defaults to `season:<competition>-<label>`. */
  seasonId?: (label: string) => Id;
}

/**
 * Import result rows. Empty cells become `undefined` (NEVER 0): `z.coerce.number()` would turn '' into 0, so blanks
 * are stripped before validation. Rows that cannot be validated or whose teams cannot be matched are reported and
 * skipped; nothing is guessed.
 */
export function importResultsCsv(text: string, o: CsvImportOptions): ImportReport {
  const rows = parseCsv(text);
  const matches: Match[] = [], errors: ImportReport['errors'] = [];
  const unmatched = new Set<string>(), ambiguous = new Set<string>();
  rows.forEach((raw, i) => {
    const line = i + 2;
    const cleaned = Object.fromEntries(Object.entries(raw).filter(([, v]) => v !== ''));
    const parsed = CsvResultRowSchema.safeParse(cleaned);
    if (!parsed.success) { errors.push({ line, message: parsed.error.issues.map((x) => `${x.path.join('.')}: ${x.message}`).join('; ') }); return; }
    const r = parsed.data;
    if ((r.homeScore === undefined) !== (r.awayScore === undefined)) { errors.push({ line, message: 'only one of homeScore/awayScore supplied' }); return; }
    const home = matchTeam(r.home, o.teams), away = matchTeam(r.away, o.teams);
    for (const [res, name] of [[home, r.home], [away, r.away]] as const) {
      if (res.status === 'unmatched') unmatched.add(name); else if (res.status === 'ambiguous') ambiguous.add(name);
    }
    if (home.status !== 'matched' || away.status !== 'matched') { errors.push({ line, message: `team identity not resolved (${r.home} v ${r.away})` }); return; }
    if (home.id === away.id) { errors.push({ line, message: 'home and away resolve to the same team' }); return; }
    const date = r.date.slice(0, 10);
    const kickoffUtc = r.time ? zonedToUtc(date, r.time, o.timeZone ?? 'UTC') : `${date}T00:00:00Z`;
    const played = r.homeScore !== undefined;
    const hasTries = r.homeTries !== undefined && r.awayTries !== undefined;
    const seasonId = o.seasonId ? o.seasonId(r.season) : `season:${slug(o.competition.name)}-${slug(r.season)}`;
    matches.push({
      id: `match:${slug(o.competition.name)}:${date}:${home.id.split(':').pop()}-${away.id.split(':').pop()}`,
      seasonId, competitionId: o.competition.id, stageId: 'regular', round: r.round ?? '', homeId: home.id, awayId: away.id,
      neutral: /^(1|true|yes|y)$/i.test(r.neutral ?? ''), kickoffUtc, status: played ? 'finished' : 'scheduled',
      score: played ? { home: r.homeScore!, away: r.awayScore! } : undefined,
      scoring: played && hasTries ? { home: { tries: r.homeTries }, away: { tries: r.awayTries } } : undefined,
      coverage: played && hasTries ? 'scoring' : 'results',
      provenance: { sourceId: o.sourceId, fetchedAt: o.fetchedAt },
    });
  });
  return { matches, errors, unmatchedTeams: [...unmatched], ambiguousTeams: [...ambiguous] };
}
