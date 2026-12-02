# Setup, deployment and data refresh

## Requirements
Node 20+ (developed on 22), npm. No database or server is required.

## Run
```bash
npm install
npm run dev
```

## Using real data
**CSV (any licensed or personal export):**
```bash
npm run ingest -- csv results.csv --competition "Super Rugby Pacific" --level club --tz Pacific/Auckland \
  --source "My dataset" --licence "personal use"
```
Columns: `date,time,competition,season,round,home,away,homeScore,awayScore,homeTries,awayTries,neutral,venue`. Blank scores = not played; blank try counts stay missing (bonus points then show as incomplete). Output: `public/data/ingested/{raw,bundle.json}`, and `public/data/manifest.json` is switched to it. Re-importing is idempotent; finished matches cannot be dragged back by stale rows. Teams are created from distinct names on the first import — review them (short codes, colours, aliases).

**API-Sports (recommended first source):**
```bash
export APISPORTS_KEY=…          # from your API-Sports dashboard; do not commit it or pass it with --key
npm run ingest -- apisports-leagues                 # 1 request: which target competitions does your key cover?
npm run ingest -- apisports-leagues --search "super rugby|npc"
npm run ingest -- apisports --league <id> --season 2025 --competition "Super Rugby Pacific"
```
`apisports-leagues` costs one request and reports each target competition as found/not found by name, with the seasons the API lists, plus your remaining daily quota (free plan: 100/day). A name match is a lead only; confirm with a real `apisports` run. Teams are created from the API's team ids (`providerIds.apisports`), so later renames don't break matching — review short codes, colours and aliases afterwards. Plan restrictions (e.g. a free plan asking for a restricted season) are reported as `unauthorised`, quota exhaustion as `rate-limited`, and nothing is written on error. Only results and fixtures are ingested: the app's player, event, line-up and advanced-metric pages stay empty for these competitions until a provider with that data is added. Check the API-Sports terms before publishing ingested data on a public site.

**TheSportsDB:**
```bash
THESPORTSDB_KEY=… npm run ingest -- tsdb --league <id> --season 2026 --competition "Super Rugby Pacific" --teams teams.json
```
Needs a key whose plan covers the league (free tiers are limited). Unresolved teams are skipped and listed. Failures are typed (`rate-limited`, `unauthorised`, …) and nothing is written on error.

After ingesting, **edit the stored competition rules** (`CompetitionRules` for the season in `bundle.json`): the importer inserts a *placeholder* 4-2-0 preset that must be checked against the competition’s regulations. `npm run backtest` re-evaluates the models on real results.

To go back to the demo: `npm run data:demo` (restores the manifest only if no ingested bundle exists) or point `public/data/manifest.json` at `data/demo.json`.

## Build and deploy
```bash
npm run build      # dist/ — fully static, relative base path
```
Host `dist/` anywhere (GitHub Pages, Netlify, Cloudflare Pages, S3). Hash routing means no rewrite rules are needed. The service worker only registers over HTTPS and is network-first.

## Refresh
Static hosting has no scheduler. Options: run `npm run ingest …` locally and redeploy; or add a scheduled job (e.g. GitHub Actions cron) that ingests and redeploys. Suggested cadence: fixtures/results daily (hourly on match days); live data only with a provider that offers it, polling no faster than its limit (free tiers are ≈30 requests/minute at best). Ingested bundles are not committed (`.gitignore`) because stored provider data may not be redistributable.

## Quality gates
```bash
npm run typecheck && npm run lint && npm test && npm run build && npm run e2e
```
The e2e suite uses the pre-installed Chromium at `/opt/pw-browsers/chromium` (override with `CHROMIUM_PATH`).

## GitHub Pages
The repo includes `.github/workflows/pages.yml`, which type-checks, lints, tests, builds and deploys `dist/` on every push to `main`. In the repository settings, set **Pages → Source** to **GitHub Actions** (not “Deploy from a branch”: the app must be built, and serving the repo root would only show the README). The build uses a relative base path and hash routing, so it works under `https://<user>.github.io/RugbyHub/` with no extra configuration. The committed synthetic demo bundle is what gets published unless you add real data (see above, and mind provider licence terms before publishing ingested data).
