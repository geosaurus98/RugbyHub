# RugbyHub

Rugby union statistics, analytics, fixtures, predictions and season simulation — built in the spirit of [NBA Stats Hub](https://github.com/geosaurus98/NbaStats), adapted for rugby.

> **Read this first.** The app ships with a clearly labelled **synthetic demo dataset** (fictional teams, invented scores). It exists so every feature can be explored and tested. **No real rugby results are bundled**, because no verified, licensed data provider could be reached from the build environment. Real data comes in through the importers described in [docs/SETUP.md](docs/SETUP.md). See [docs/DATA_SOURCES.md](docs/DATA_SOURCES.md) for the provider comparison and [docs/ROADMAP.md](docs/ROADMAP.md) for what is implemented, partial, unavailable and planned.

## Quick start

```bash
npm install
npm run dev          # http://localhost:5173
```

| Script | Purpose |
| --- | --- |
| `npm run typecheck` | `tsc -b`, strict mode |
| `npm run lint` | ESLint (typescript-eslint, react-hooks) |
| `npm test` | Vitest — engine, ingestion, data integrity, stores |
| `npm run e2e` | Playwright — builds, serves, drives the real UI (desktop, phone, tablet) |
| `npm run build` | Type-check + production build into `dist/` |
| `npm run data:demo` | Regenerate the synthetic demo bundle (deterministic) |
| `npm run ingest -- csv file.csv --competition "Name"` | Import real results (see SETUP) |
| `npm run backtest` | Walk-forward evaluation of all models on the active bundle |
| `npm run docs` | Regenerate `docs/ROADMAP.md` |

## What it does

Dashboard (15 reorderable cards, favourites, time zone) · scores with competition/season/team/status/date filters · match preview, live centre and post-match report with recap card · configurable standings with bonus points and tiebreakers · team and player pages · player/team comparison with radar charts · position-relative player rankings with inspectable methodology · four prediction models with walk-forward backtesting and calibration · Monte Carlo season simulation with playoffs and What If · internal Elo ratings kept separate from official rankings · history timeline · daily puzzle games.

## Principles the code enforces

- **Missing is not zero.** Every statistic is optional in the domain model; metrics return `undefined` unless every input exists, and the UI shows “unavailable”/“not supplied”. CSV import strips blank cells before validation (Zod would otherwise coerce `''` to `0`).
- **No invented live data.** Live panels render only what the record contains and state the match’s coverage level. Win probability is labelled a model estimate.
- **No leakage.** Backtests refit using only results complete before each day’s first kick-off; predictions made at/after kick-off or training on the target throw `LeakageError`. Finished matches show *preserved* pre-match snapshots, never retro-computed ones.
- **Official ≠ internal.** `RankingSnapshot.kind` separates World Rugby rankings from RugbyHub Elo; calculated standings are labelled as calculated.
- **Provenance everywhere.** Every match carries a `DataSource` id and fetch time; curated history is flagged `unverified`.

## Layout

```
src/domain      entities (types.ts) and Zod schemas
src/engine      pure, UI-independent logic: standings, Elo, score model, contextual model,
                backtest, simulation, live probability, metrics, rankings, time zones
src/ingest      CSV importer, identity matching, fixture merge, rate-limited provider HTTP, TheSportsDB adapter
src/data        synthetic generator + demo bundle, curated reference data, provider matrix, roadmap
src/store       data/preferences contexts, derived-data memoisation, games state
src/ui          pages and components (hand-written SVG charts)
scripts         demo generation, ingest, backtest CLIs
e2e             Playwright specs
docs            architecture, data sources, methodology, setup, roadmap
```

Prediction logic lives entirely in `src/engine` with no React imports, so it can be reused from scripts, workers or a server.

## Honest limitations

- Model performance numbers in the app are measured on **synthetic** data and say nothing about real rugby. Re-run `npm run backtest` after ingesting real results.
- The TheSportsDB adapter is schema-validated and failure-tested against mocked responses but was **not run against the live API** (the build sandbox’s network blocked provider hosts).
- Weather, travel and squad availability are not modelled: no verified source is ingested.
- Browser storage is `localStorage`; IndexedDB/offline data caching and push notifications are planned, not built.
