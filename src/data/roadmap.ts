export type Status = 'implemented' | 'partial' | 'unavailable' | 'planned';
export interface Item { area: string; feature: string; status: Status; note: string }

/** Single source of truth for the roadmap shown in-app and rendered to docs/ROADMAP.md (npm run docs). */
export const ROADMAP: Item[] = [
  { area: 'Platform', feature: 'App shell, routing, dark/light, responsive layout, PWA manifest + service worker', status: 'implemented', note: 'Vite + React 19, strict TypeScript, hash routing for static hosting.' },
  { area: 'Platform', feature: 'Time zones (UTC storage, Pacific/Auckland default, 24-hour, selectable)', status: 'implemented', note: 'DST changeovers tested.' },
  { area: 'Platform', feature: 'Preferences, favourites, dashboard customisation', status: 'implemented', note: 'localStorage with schema validation. IndexedDB/offline data cache planned.' },
  { area: 'Platform', feature: 'Push/other notifications', status: 'planned', note: 'Needs a backend or push service; not available on static hosting.' },
  { area: 'Data', feature: 'Domain model (all 21 requested entities), Zod schemas, provenance & coverage flags', status: 'implemented', note: 'src/domain.' },
  { area: 'Data', feature: 'CSV importer, identity matching, fixture-update merge, rate-limited provider HTTP', status: 'implemented', note: 'Tested.' },
  { area: 'Data', feature: 'API-Sports adapter + league coverage command', status: 'partial', note: 'Fixtures/results only. Validated strictly and tested against mocks; not yet run against the live API. Free-plan season restrictions are reported as errors.' },
  { area: 'Data', feature: 'TheSportsDB adapter', status: 'partial', note: 'Implemented and failure-tested; could not be run against the live API from the build sandbox. Free tier limits apply.' },
  { area: 'Data', feature: 'Real competition data for Super Rugby Pacific, NPC, Farah Palmer Cup, Aupiki, Six Nations, etc.', status: 'unavailable', note: 'Needs a verified provider key or licensed dataset (see provider matrix). The app ships with a labelled SYNTHETIC demo instead.' },
  { area: 'Data', feature: 'Official World Rugby rankings', status: 'unavailable', note: 'No verified machine-readable source; RankingSnapshot supports it.' },
  { area: 'Data', feature: 'Scheduled background refresh', status: 'planned', note: 'Needs a cron host (GitHub Actions / server). Manual `npm run ingest` works.' },
  { area: 'Scores', feature: 'Match centre: filters, date navigation, rounds, statuses, referees, broadcast (only when supplied)', status: 'implemented', note: '' },
  { area: 'Scores', feature: 'Live match centre (score, clock, events, win probability, recent scoring)', status: 'partial', note: 'UI and model ready; real live data depends on a provider with live support. Possession/territory/live stats appear only when supplied.' },
  { area: 'Matches', feature: 'Preview: form, H2H, standings, ratings, rest, model predictions, line-ups (confirmed vs projected)', status: 'implemented', note: 'Travel, weather and availability not modelled (no verified data).' },
  { area: 'Matches', feature: 'Post-match report, turning points from events, preserved-snapshot comparison, recap card (copy/PNG)', status: 'implemented', note: '' },
  { area: 'Teams', feature: 'Team pages: overview, season records, Elo history, H2H, season comparison, squad, metrics', status: 'implemented', note: 'Championship history and squad history need honours/squad datasets.' },
  { area: 'Players', feature: 'Profiles, per-80, match logs, percentiles, milestones, leaders, comparison, position rankings, tier list', status: 'partial', note: 'Works wherever player statistics exist; age curves and cross-era comparison need multi-season player data.' },
  { area: 'Analytics', feature: 'Advanced team metrics with explicit inputs and coverage', status: 'implemented', note: 'Possession-count, maul and kick-effectiveness metrics are intentionally not produced.' },
  { area: 'Competitions', feature: 'Configurable standings, bonus points, tiebreakers, pools, per-season rules', status: 'implemented', note: 'Rule presets must be verified per competition/season.' },
  { area: 'Predictions', feature: 'Models A–D, walk-forward backtest, leakage guards, calibration, snapshots', status: 'implemented', note: 'Evaluated on synthetic data in this build; re-run on real data.' },
  { area: 'Predictions', feature: 'Weather, travel and squad-availability features', status: 'unavailable', note: 'No verified data source.' },
  { area: 'Simulation', feature: 'Monte Carlo seasons, playoffs, What If, seeds, sampling vs model uncertainty', status: 'implemented', note: 'Playoff formats: top 2/4/6/8 fixed brackets.' },
  { area: 'International', feature: 'Internal Elo, H2H, streaks, records, World Cup finals (curated)', status: 'implemented', note: 'Official ranking replication intentionally not attempted.' },
  { area: 'History', feature: 'NZ history section, interactive timeline, World Cup tables', status: 'partial', note: 'Small curated, unverified set. Ranfurly Shield challenge ledger, provincial and Super Rugby season data planned.' },
  { area: 'Games', feature: 'Daily trivia, team guess, order winners, higher/lower, pick’em, streaks, share', status: 'partial', note: 'Career-history and grid games need player career data.' },
  { area: 'Quality', feature: 'Unit/integration tests, Playwright e2e, lint, type-check, production build', status: 'implemented', note: 'See README.' },
];
