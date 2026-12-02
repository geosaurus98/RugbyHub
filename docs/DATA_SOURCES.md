# Data sources

Research date: 2026-12-01. Method: public web-search summaries. **The build sandbox’s network blocked every provider host, so no endpoint was called and no claim below was confirmed against an official page.** Treat each cell as a lead, and verify licence/redistribution terms before ingesting or publishing derived data.

| Provider | Competition coverage | History | Fixtures/results | Live | Player stats | Events | Line-ups | Limits | Pricing | Status |
| --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- |
| TheSportsDB | Rugby leagues exist; a third-party guide lists Super Rugby Pacific (id 4551) as premium-tier. NPC/FPC/Aupiki not established | varies | partial | premium only (reported) | no | no | unknown | free ≈30 req/min; premium ≈100 | free key (docs cite `123`; some tools cite `3`); premium reported from ≈US$9/mo (unconfirmed) | adapter implemented |
| API-Sports Rugby (adapter implemented, untested live) | “142 leagues & cups” claimed; which NZ/Pacific/international competitions unknown | “20 years”, ~49,948 games | yes | unknown | unknown | unknown | unknown | free 100/day; paid 7,500 / 75,000 / 150,000 per day | free; paid listed 15 / 25 / 35 (currency/period unconfirmed) | best-documented candidate; test a free key first |
| Sportmonks | no rugby product found (football-focused) | – | – | – | – | – | – | – | – | not recommended |
| Statscore | lists Premiership, Six Nations, URC; others “on request” | unknown | yes | yes | unknown | unknown | unknown | contract | enterprise | out of budget for personal use |
| World Rugby | official rankings/results on world.rugby | published | unknown | no | no | no | no | – | free to read; no verified API | reference only; do not scrape |
| ESPN undocumented endpoints | exist, unlicensed | varies | partial | partial | partial | partial | unknown | unpublished | free, unsupported | not used by default |
| Wikidata | identifiers only (CC0) | sparse | no | no | no | no | no | polite use | free | seed ids/DOBs/aliases |
| Licensed/personal CSV | whatever you supply | whatever you supply | yes | no | no | no | no | – | – | implemented (primary route for history) |

## Recommendation

1. **Results-first.** Start with API-Sports (free key, 100 req/day) or TheSportsDB for fixtures/results, and CSV for historical depth. Confirm which of Super Rugby Pacific, NPC, Farah Palmer Cup, Super Rugby Aupiki, tests, Rugby Championship, Six Nations, World Cups and Lions tours are actually present before relying on them.
2. **Player and event data are the gap.** Nothing verified supplies per-player tackles/carries/metres or match events at low cost. Until a provider is confirmed, the app’s advanced metrics, player pages and live timelines stay empty for real competitions (by design) rather than approximated.
3. **Ongoing cost:** hosting is static (free tier); data is free to ≈US$15–35/month depending on provider; no other running costs.
4. **Redistribution.** Bundles written by `ingest` mark sources `redistributable: false` until you edit them. Do not publish a site with stored provider data until the licence allows it.
