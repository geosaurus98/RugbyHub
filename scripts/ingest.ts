/**
 * Ingestion CLI. Raw payloads are saved under <out>/raw, normalised entities go into <out>/bundle.json, and the
 * calculated layer (backtest evaluation) is recomputed. Run `npm run ingest -- --help`.
 */
import { readFileSync } from 'node:fs';
import { basename } from 'node:path';
import type { Competition, CompetitionRules, DataSource, Season, Team } from '../src/domain/types';
import { RULE_PRESETS } from '../src/engine/standings';
import { importResultsCsv, parseCsv } from '../src/ingest/csv';
import { slug } from '../src/ingest/identity';
import { mergeMatches } from '../src/ingest/merge';
import { ProviderError } from '../src/ingest/providers/http';
import { createTheSportsDb, normaliseEvents } from '../src/ingest/providers/thesportsdb';
import { createApiSports, formatLeagueReport, newTeams, normaliseGames } from '../src/ingest/providers/apisports';
import { DEFAULT_OUT, loadBundle, recompute, saveBundle } from './lib/bundle';

const args = process.argv.slice(2);
const cmd = args[0];
const opt = (k: string, d?: string) => { const i = args.indexOf(`--${k}`); return i >= 0 ? args[i + 1] : d; };

if (!cmd || cmd === '--help') {
  console.log(`Usage:
  npm run ingest -- csv <file.csv> --competition "Name" [--level club|provincial|international] [--gender men|women]
                    [--tz Pacific/Auckland] [--source "Provider/Dataset name"] [--licence "terms"] [--out dir]
  npm run ingest -- apisports-leagues [--search "regex"] [--all]           (1 API request; shows what your key covers)
  npm run ingest -- apisports --league <id> --season <year> --competition "Name" [--level ...] [--gender ...] [--out dir]
  npm run ingest -- tsdb --league <id> --season <label> --competition "Name" [--key $THESPORTSDB_KEY] [--teams teams.json] [--out dir]

CSV columns: date,time,competition,season,round,home,away,homeScore,awayScore,homeTries,awayTries,neutral,venue
Blank cells stay missing (never 0). Rows with unresolved teams are reported and skipped.`);
  process.exit(0);
}

const apiKey = () => {
  const key = process.env.APISPORTS_KEY ?? opt('key');
  if (!key) { console.error('Set APISPORTS_KEY in the environment (preferred: --key would be saved in your shell history).'); process.exit(2); }
  return key;
};

if (cmd === 'apisports-leagues') {
  const api = createApiSports(apiKey(), {}, process.env.APISPORTS_BASE_URL);
  api.leagues().then((l) => console.log(formatLeagueReport(l, { search: opt('search'), all: args.includes('--all'), quota: api.quota })), (e: unknown) => {
    console.error(e instanceof ProviderError ? `provider error (${e.kind}): ${e.message}` : (e as Error).message);
    process.exit(1);
  });
} else {
  void run();
}

async function run() {
const out = opt('out', DEFAULT_OUT)!;
const now = new Date().toISOString().replace(/\.\d+Z$/, 'Z');
const name = opt('competition');
if (!name) { console.error('--competition is required'); process.exit(2); }
const bundle = loadBundle(out, now);

const comp: Competition = bundle.competitions.find((c) => c.name === name) ?? { id: `comp:${slug(name)}`, name, short: name.split(' ').map((w) => w[0]).join('').toUpperCase().slice(0, 4), level: (opt('level', 'club') as Competition['level']), gender: (opt('gender', 'men') as Competition['gender']), nzFocus: false, providerIds: {} };
if (!bundle.competitions.includes(comp)) bundle.competitions.push(comp);
const rules: CompetitionRules = { ...RULE_PRESETS['rules:standard-4-1']!, id: `rules:${slug(name)}`, description: `${RULE_PRESETS['rules:standard-4-1']!.description} PLACEHOLDER: verify this competition's regulations and edit the stored rules.` };
if (!bundle.rules.some((r) => r.id === rules.id)) bundle.rules.push(rules);

const providerName = cmd === 'csv' ? basename(args[1] ?? 'csv') : cmd === 'apisports' ? 'API-Sports Rugby' : 'TheSportsDB';
const source: DataSource = { id: `src:${slug(opt('source', providerName)!)}`, name: opt('source', providerName)!, kind: cmd === 'csv' ? 'csv' : 'api', licence: opt('licence', 'UNSPECIFIED — confirm before redistributing')!, redistributable: false };
if (!bundle.sources.some((s) => s.id === source.id)) bundle.sources.push(source);

function ensureSeasons(labels: string[], matches: { seasonId: string; kickoffUtc: string }[]) {
  for (const m of matches) {
    if (bundle.seasons.some((s) => s.id === m.seasonId)) continue;
    const ds = matches.filter((x) => x.seasonId === m.seasonId).map((x) => x.kickoffUtc.slice(0, 10)).sort();
    const done = ds.at(-1)! < now.slice(0, 10);
    const s: Season = { id: m.seasonId, competitionId: comp.id, label: labels.find((l) => m.seasonId.endsWith(slug(l))) ?? m.seasonId, startDate: ds[0]!, endDate: ds.at(-1)!, rulesId: rules.id, stages: [{ id: 'regular', name: 'Regular season', kind: 'regular' }], coverage: 'results', complete: done };
    bundle.seasons.push(s);
  }
}

async function main() {
  let incoming: ReturnType<typeof importResultsCsv>['matches'];
  let rawData: { name: string; data: unknown };
  if (cmd === 'csv') {
    const file = args[1];
    if (!file) throw new Error('csv file path required');
    const text = readFileSync(file, 'utf8');
    // First import: create team entities from the distinct names in the file (reported below). Later imports match existing ones.
    const rows = parseCsv(text);
    for (const n of new Set(rows.flatMap((r) => [r.home, r.away]).filter((x): x is string => !!x))) {
      if (!bundle.teams.some((t) => t.name === n)) bundle.teams.push({ id: `team:${slug(n)}`, name: n, short: n.replace(/[^A-Za-z]/g, '').slice(0, 3).toUpperCase(), kind: comp.level === 'international' ? 'national' : comp.level === 'provincial' ? 'provincial' : 'club', colour: '#64748b', aliases: [], providerIds: {} } satisfies Team);
    }
    const r = importResultsCsv(text, { competition: comp, teams: bundle.teams, sourceId: source.id, fetchedAt: now, timeZone: opt('tz', 'Pacific/Auckland') });
    incoming = r.matches;
    for (const e of r.errors) console.warn(`  line ${e.line}: ${e.message}`);
    console.log(`csv: ${r.matches.length} matches imported, ${r.errors.length} rows rejected`);
    rawData = { name: `${now.replace(/[:]/g, '')}-${basename(file)}`, data: text };
  } else if (cmd === 'tsdb') {
    const key = opt('key', process.env.THESPORTSDB_KEY);
    const league = opt('league'), season = opt('season');
    if (!key || !league || !season) throw new Error('--league, --season and a key (--key or THESPORTSDB_KEY) are required');
    const tf = opt('teams');
    if (tf) for (const t of JSON.parse(readFileSync(tf, 'utf8')) as Partial<Team>[]) if (t.name && !bundle.teams.some((x) => x.name === t.name)) bundle.teams.push({ id: `team:${slug(t.name)}`, name: t.name, short: t.short ?? t.name.slice(0, 3).toUpperCase(), kind: t.kind ?? 'club', colour: t.colour ?? '#64748b', aliases: t.aliases ?? [], providerIds: t.providerIds ?? {} });
    const events = await createTheSportsDb(key).season(league, season);
    comp.providerIds['thesportsdb'] = league;
    const seasonId = `season:${slug(name!)}-${slug(season)}`;
    const norm = normaliseEvents(events, { competition: comp, seasonId, teams: bundle.teams, fetchedAt: now, sourceId: source.id });
    incoming = norm.matches;
    for (const s of norm.skipped) console.warn(`  event ${s.id}: ${s.reason}`);
    console.log(`tsdb: ${events.length} events → ${norm.matches.length} matches, ${norm.skipped.length} skipped (add missing teams via --teams)`);
    rawData = { name: `${now.replace(/[:]/g, '')}-tsdb-${league}-${season}.json`, data: events };
  } else if (cmd === 'apisports') {
    const league = opt('league'), season = opt('season');
    if (!league || !season) throw new Error('--league and --season are required (find the id with apisports-leagues)');
    const api = createApiSports(apiKey(), {}, process.env.APISPORTS_BASE_URL);
    const games = await api.games(league, season);
    comp.providerIds['apisports'] = league;
    bundle.teams.push(...newTeams(games, bundle.teams, comp.level === 'international' ? 'national' : comp.level === 'provincial' ? 'provincial' : 'club'));
    const seasonId = `season:${slug(name!)}-${slug(season)}`;
    const norm = normaliseGames(games, { competition: comp, seasonId, teams: bundle.teams, fetchedAt: now, sourceId: source.id });
    incoming = norm.matches;
    for (const s of norm.skipped) console.warn(`  game ${s.id}: ${s.reason}`);
    console.log(`apisports: ${games.length} games → ${norm.matches.length} matches, ${norm.skipped.length} skipped. Quota: ${api.quota.remainingToday ?? '?'} requests left today.`);
    if (games.length === 0) console.warn('  No games returned: check the league id, the season, and that your plan includes them.');
    rawData = { name: `${now.replace(/[:]/g, '')}-apisports-${league}-${season}.json`, data: games };
  } else throw new Error(`unknown command ${cmd}`);

  ensureSeasons([], incoming);
  const merged = mergeMatches(bundle.matches, incoming);
  for (const c of merged.changes.filter((x) => x.kind !== 'added')) console.log(`  change: ${c.matchId} ${c.kind} ${c.from ?? ''} → ${c.to ?? ''}`);
  bundle.matches = merged.merged;
  bundle.generatedAt = now; bundle.asOf = now; bundle.synthetic = false;
  saveBundle(recompute(bundle), out, rawData);
  console.log(`saved ${out}/bundle.json (${bundle.matches.length} matches). Reload the app to see it.`);
}

main().catch((e: unknown) => {
  if (e instanceof ProviderError) console.error(`provider error (${e.kind}): ${e.message}. Nothing was written.`);
  else console.error((e as Error).message);
  process.exit(1);
});
}
