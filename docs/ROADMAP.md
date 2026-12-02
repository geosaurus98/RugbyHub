# Roadmap

_Generated from `src/data/roadmap.ts` by `npm run docs`. Do not edit by hand._

Status: **implemented** (working, tested), **partial** (works within stated limits), **unavailable** (blocked on data/licensing, not on code), **planned**.

| Area | Feature | Status | Note |
| --- | --- | --- | --- |
| Platform | App shell, routing, dark/light, responsive layout, PWA manifest + service worker | implemented | Vite + React 19, strict TypeScript, hash routing for static hosting. |
| Platform | Time zones (UTC storage, Pacific/Auckland default, 24-hour, selectable) | implemented | DST changeovers tested. |
| Platform | Preferences, favourites, dashboard customisation | implemented | localStorage with schema validation. IndexedDB/offline data cache planned. |
| Platform | Push/other notifications | planned | Needs a backend or push service; not available on static hosting. |
| Data | Domain model (all 21 requested entities), Zod schemas, provenance & coverage flags | implemented | src/domain. |
| Data | CSV importer, identity matching, fixture-update merge, rate-limited provider HTTP | implemented | Tested. |
| Data | API-Sports adapter + league coverage command | partial | Fixtures/results only. Validated strictly and tested against mocks; not yet run against the live API. Free-plan season restrictions are reported as errors. |
| Data | TheSportsDB adapter | partial | Implemented and failure-tested; could not be run against the live API from the build sandbox. Free tier limits apply. |
| Data | Real competition data for Super Rugby Pacific, NPC, Farah Palmer Cup, Aupiki, Six Nations, etc. | unavailable | Needs a verified provider key or licensed dataset (see provider matrix). The app ships with a labelled SYNTHETIC demo instead. |
| Data | Official World Rugby rankings | unavailable | No verified machine-readable source; RankingSnapshot supports it. |
| Data | Scheduled background refresh | planned | Needs a cron host (GitHub Actions / server). Manual `npm run ingest` works. |
| Scores | Match centre: filters, date navigation, rounds, statuses, referees, broadcast (only when supplied) | implemented |  |
| Scores | Live match centre (score, clock, events, win probability, recent scoring) | partial | UI and model ready; real live data depends on a provider with live support. Possession/territory/live stats appear only when supplied. |
| Matches | Preview: form, H2H, standings, ratings, rest, model predictions, line-ups (confirmed vs projected) | implemented | Travel, weather and availability not modelled (no verified data). |
| Matches | Post-match report, turning points from events, preserved-snapshot comparison, recap card (copy/PNG) | implemented |  |
| Teams | Team pages: overview, season records, Elo history, H2H, season comparison, squad, metrics | implemented | Championship history and squad history need honours/squad datasets. |
| Players | Profiles, per-80, match logs, percentiles, milestones, leaders, comparison, position rankings, tier list | partial | Works wherever player statistics exist; age curves and cross-era comparison need multi-season player data. |
| Analytics | Advanced team metrics with explicit inputs and coverage | implemented | Possession-count, maul and kick-effectiveness metrics are intentionally not produced. |
| Competitions | Configurable standings, bonus points, tiebreakers, pools, per-season rules | implemented | Rule presets must be verified per competition/season. |
| Predictions | Models A–D, walk-forward backtest, leakage guards, calibration, snapshots | implemented | Evaluated on synthetic data in this build; re-run on real data. |
| Predictions | Weather, travel and squad-availability features | unavailable | No verified data source. |
| Simulation | Monte Carlo seasons, playoffs, What If, seeds, sampling vs model uncertainty | implemented | Playoff formats: top 2/4/6/8 fixed brackets. |
| International | Internal Elo, H2H, streaks, records, World Cup finals (curated) | implemented | Official ranking replication intentionally not attempted. |
| History | NZ history section, interactive timeline, World Cup tables | partial | Small curated, unverified set. Ranfurly Shield challenge ledger, provincial and Super Rugby season data planned. |
| Games | Daily trivia, team guess, order winners, higher/lower, pick’em, streaks, share | partial | Career-history and grid games need player career data. |
| Quality | Unit/integration tests, Playwright e2e, lint, type-check, production build | implemented | See README. |
