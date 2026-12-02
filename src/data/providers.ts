/**
 * Provider capability matrix. Findings come from public web search summaries on 2026-12-01; the build sandbox could not
 * reach any provider host directly (egress blocked), so NOTHING here was confirmed against an official page or live API.
 * `unknown` means not established. Re-verify every row (and the licence/redistribution terms) before paying or ingesting.
 */
export type Cap = 'yes' | 'no' | 'partial' | 'unknown';
export interface Provider {
  id: string;
  name: string;
  status: 'adapter-implemented' | 'candidate' | 'not-recommended' | 'reference-only';
  coverage: string;
  history: string;
  fixtures: Cap; live: Cap; playerStats: Cap; events: Cap; lineups: Cap;
  rateLimit: string;
  pricing: string;
  licence: string;
  notes: string;
  source: string;
}

export const PROVIDERS: Provider[] = [
  { id: 'thesportsdb', name: 'TheSportsDB', status: 'adapter-implemented', coverage: 'Community database with rugby leagues; a third-party integration guide lists Super Rugby Pacific (league id 4551) as a premium-tier league. NPC, Farah Palmer Cup and Aupiki coverage not established.', history: 'Varies by league; not established.', fixtures: 'partial', live: 'partial', playerStats: 'no', events: 'no', lineups: 'unknown', rateLimit: 'Free ≈30 requests/min (premium ≈100/min), per third-party docs.', pricing: 'Free key (official docs cite “123”; some tools cite “3”). Premium reported from about US$9/month (third-party review; unconfirmed). Free tier limits events per league per day.', licence: 'Not verified. Check terms for storage/redistribution and attribution before publishing derived data.', notes: 'Results/fixtures only. Live scores reported as premium (v2). Adapter in src/ingest/providers/thesportsdb.ts is schema-validated and failure-tested but could not be run against the live API here.', source: 'thesportsdb.com/docs_api_guide; pharaoh-labs.github.io/teamarr (secondary)' },
  { id: 'api-sports', name: 'API-Sports (Rugby)', status: 'candidate', coverage: 'Official page claims 142 leagues & cups. Which of Super Rugby Pacific, NPC, Farah Palmer Cup, Aupiki, Six Nations, Rugby Championship, World Cups are included is not established.', history: 'Claims 20 years and ~49,948 games.', fixtures: 'yes', live: 'unknown', playerStats: 'unknown', events: 'unknown', lineups: 'unknown', rateLimit: 'Free 100 requests/day; paid 7,500 / 75,000 / 150,000 per day.', pricing: 'Free; paid tiers listed as 15 / 25 / 35 (currency and billing period not confirmed on the retrieved page).', licence: 'Not verified; redistribution of stored data must be confirmed.', notes: 'Best-documented low-cost candidate. Verify league ids and depth of player/event statistics with a free key before subscribing.', source: 'api-sports.io/sports/rugby' },
  { id: 'sportmonks', name: 'Sportmonks', status: 'not-recommended', coverage: 'No evidence of a rugby product was found; offering appears football-focused.', history: 'n/a', fixtures: 'unknown', live: 'unknown', playerStats: 'unknown', events: 'unknown', lineups: 'unknown', rateLimit: 'n/a', pricing: 'n/a for rugby', licence: 'n/a', notes: 'Confirm with Sportmonks sales if desired.', source: 'sportmonks.com (football pages only)' },
  { id: 'statscore', name: 'Statscore SportsAPI', status: 'candidate', coverage: 'Lists rugby union including Premiership, Six Nations and URC; “ask for full coverage” for others.', history: 'Unknown.', fixtures: 'yes', live: 'yes', playerStats: 'unknown', events: 'unknown', lineups: 'unknown', rateLimit: 'Contract-based.', pricing: 'Enterprise; on request.', licence: 'Commercial contract.', notes: 'Likely out of budget for a personal project; relevant if the app is ever commercialised.', source: 'statscore.com/coverage/sportsapi/rugby' },
  { id: 'world-rugby', name: 'World Rugby (rankings & official publications)', status: 'reference-only', coverage: 'Official men’s and women’s rankings and results publications on world.rugby.', history: 'Rankings history published; machine-readable access not verified.', fixtures: 'unknown', live: 'no', playerStats: 'no', events: 'no', lineups: 'no', rateLimit: 'n/a', pricing: 'Free to read; no verified public API.', licence: 'Not verified. Do not scrape; seek permission or use a licensed feed.', notes: 'Official rankings are modelled as a separate RankingSnapshot kind; RugbyHub does not recompute them.', source: 'world.rugby' },
  { id: 'espn', name: 'ESPN rugby (undocumented endpoints)', status: 'not-recommended', coverage: 'Public site endpoints exist but are undocumented and unlicensed for third-party use.', history: 'Varies.', fixtures: 'partial', live: 'partial', playerStats: 'partial', events: 'partial', lineups: 'unknown', rateLimit: 'Unpublished.', pricing: 'Free but unsupported.', licence: 'No permission to store or redistribute verified. NBA Stats Hub uses such endpoints; RugbyHub does not ingest them by default.', notes: 'Only use if you have confirmed the terms for your own non-public use.', source: 'n/a' },
  { id: 'wikidata', name: 'Wikidata & open datasets', status: 'reference-only', coverage: 'Identifiers for teams, players and venues (CC0); no live match data.', history: 'Sparse for results.', fixtures: 'no', live: 'no', playerStats: 'no', events: 'no', lineups: 'no', rateLimit: 'Polite use.', pricing: 'Free.', licence: 'CC0 for Wikidata items.', notes: 'Useful to seed stable ids, DOBs and aliases for identity matching.', source: 'wikidata.org' },
  { id: 'csv', name: 'Licensed or personal CSV exports', status: 'adapter-implemented', coverage: 'Whatever you supply: results, optional try counts.', history: 'Whatever you supply.', fixtures: 'yes', live: 'no', playerStats: 'no', events: 'no', lineups: 'no', rateLimit: 'n/a', pricing: 'n/a', licence: 'Your responsibility; record it on the DataSource.', notes: 'Primary route for historical depth: src/ingest/csv.ts validates rows, resolves team identities and reports (not guesses) failures. Blank cells stay missing.', source: 'local' },
];
