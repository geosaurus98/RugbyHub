# Architecture

## Review of NBA Stats Hub (`geosaurus98/NbaStats`, read-only)

The existing project is a Vite + React 19 + React Router single-page app (TypeScript, Vitest, no CSS framework, no backend). Data comes from ESPN endpoints at runtime plus gzipped JSON snapshots bundled at build time; preferences (favourite team, dashboard layout, game progress) live in `localStorage`; heavy analysis is plain TypeScript in `src/lib` with colocated tests; a standalone single-file build exists for double-click use.

Patterns reused (re-implemented, not copied, since nothing needed to change in that repository):

| NBA Stats Hub pattern | RugbyHub equivalent |
| --- | --- |
| `useAsync` + snapshot-first data API | Bundle loaded once via `data/manifest.json`; derived data memoised per bundle (`store/derive.ts`) |
| Customisable dashboard (`dashboard.ts`, ⚙ Customise) | `store/prefs.tsx` + `Home.tsx` (show/hide/reorder, schema-validated persistence) |
| Season picker context | `useCompSeason` (URL + remembered per competition) |
| Favourite team / follow | `favouriteTeams/Players/Matches` in preferences |
| Projections, what-if, lottery simulation | `engine/simulate.ts` with seeds, chunking, overrides |
| Daily puzzles, pick’em | `Games.tsx`, `store/games.ts` (streaks, shareable text) |
| Recap card | `Match.tsx` recap (copy text / PNG) |
| Pure `lib/` + tests | `engine/`, `ingest/` with Vitest |

## Stack decision

The brief prefers Next.js; I kept **Vite + React + strict TypeScript** because it matches the existing app, deploys to any static host (GitHub Pages, Netlify, S3) at zero running cost, and the “secure server-side ingestion layer” is satisfied by Node CLI scripts (`scripts/ingest.ts`) that hold API keys outside the browser and emit static JSON. Trade-off: no server-side scheduled refresh or push notifications until a host with cron/functions is added (documented in SETUP). Tailwind and Recharts were not adopted: the UI uses a small token-based stylesheet and hand-written SVG charts, which keeps the bundle at ~135 kB gzipped and avoids dependency churn; both are easy to swap in. Python was not needed — all modelling is TypeScript, tested, and shared between scripts and the browser.

## Layers

```
raw ingested payloads  (public/data/ingested/raw/*)         untouched provider/CSV input
normalised entities    (DataBundle: matches, teams, …)      stable ids, provenance, coverage
calculated statistics  (evaluation, snapshots, standings,   derived; never written back into
                        ratings, simulations)                normalised entities
```

- **Stable ids and provider mappings:** `team:<slug>`, `match:<comp>:<date>:<home>-<away>`; provider ids live in `providerIds`/`provenance.providerRef`.
- **Identity:** provider id → exact → alias → fuzzy (must be clearly closest). Ambiguous names are reported, never guessed. Players additionally need a matching date of birth.
- **Rules are data:** `CompetitionRules` per season (points, bonus thresholds, tiebreakers, playoff format); no format is hard-coded.
- **Coverage:** `Match.coverage` ∈ results < scoring < events < team-stats < player-stats gates UI sections.
- **Time:** UTC storage; display via `Intl` with the user’s zone (default Pacific/Auckland, 24-hour).

## Entities

All 21 requested entities exist in `src/domain/types.ts`: Competition, Season, CompetitionRules, Team, Player, Squad, Venue, Match, MatchEvent, TeamMatchStatistics, PlayerMatchStatistics, Standings (`StandingsResult`), RankingSnapshot, TeamRating, Prediction, SimulationResult, HistoricalRecord, DataSource, UserPreferences, Puzzle, PuzzleResult. `TeamRating`, `SimulationResult` and `PuzzleResult` are produced at runtime or stored in the browser rather than shipped in the bundle.

## Live data and polling

The UI shows live data only if a match record has `status: 'live'`, with `live.updatedAt` and optional `delayedBySeconds`. The shipped static build does not poll. For a live provider, add a refresh job that rewrites the bundle (or an API) and poll no faster than the provider allows; `createHttp` already enforces a minimum request interval, honours `Retry-After`, and backs off on 429/5xx.
