import type { HistoricalRecord, Puzzle } from '../domain/types';

/**
 * Curated rugby history. Written from general knowledge, NOT ingested from a licensed dataset, so every record is
 * marked `verification: 'unverified'` and attributed to `src:curated`. Cross-check against World Rugby / Rugby World
 * Cup official records and NZ Rugby before treating any entry as authoritative. Only widely documented facts are
 * included; counts that change each season are deliberately left out.
 */
export const CURATED_SOURCE = 'src:curated';
export const CURATED_SOURCES = [{ id: CURATED_SOURCE, name: 'Curated history (general knowledge)', kind: 'curated' as const, licence: 'Facts only; no third-party text reproduced', redistributable: true, attribution: 'Verify against official World Rugby / NZ Rugby records' }];

type WC = [year: number, winner: string, runnerUp: string, score: string, extra?: string];
export const MENS_WORLD_CUP_FINALS: WC[] = [
  [1987, 'New Zealand', 'France', '29–9'], [1991, 'Australia', 'England', '12–6'], [1995, 'South Africa', 'New Zealand', '15–12', 'after extra time'],
  [1999, 'Australia', 'France', '35–12'], [2003, 'England', 'Australia', '20–17', 'after extra time'], [2007, 'South Africa', 'England', '15–6'],
  [2011, 'New Zealand', 'France', '8–7'], [2015, 'New Zealand', 'Australia', '34–17'], [2019, 'South Africa', 'England', '32–12'], [2023, 'South Africa', 'New Zealand', '12–11'],
];
export const WOMENS_WORLD_CUP_FINALS: WC[] = [
  [1991, 'United States', 'England', '19–6'], [1994, 'England', 'United States', '38–23'], [1998, 'New Zealand', 'United States', '44–12'],
  [2002, 'New Zealand', 'England', '19–9'], [2006, 'New Zealand', 'England', '25–17'], [2010, 'New Zealand', 'England', '13–10'],
  [2014, 'England', 'Canada', '21–9'], [2017, 'New Zealand', 'England', '41–32'], [2021, 'New Zealand', 'England', '34–31', 'played in November 2022'], [2025, 'England', 'Canada', '33–13'],
];

const rec = (r: Omit<HistoricalRecord, 'sourceId' | 'verification'>): HistoricalRecord => ({ ...r, sourceId: CURATED_SOURCE, verification: 'unverified' });

export const HISTORY: HistoricalRecord[] = [
  ...MENS_WORLD_CUP_FINALS.map(([year, w, r, score, extra]) => rec({ id: `hist:rwc-m-${year}`, kind: 'world-cup-final', competition: "Men's Rugby World Cup", year, title: `${year} final: ${w} beat ${r}`, body: `${w} won the ${year} Men's Rugby World Cup final ${score}${extra ? ` (${extra})` : ''}.`, teams: [w, r], score })),
  ...WOMENS_WORLD_CUP_FINALS.map(([year, w, r, score, extra]) => rec({ id: `hist:rwc-w-${year}`, kind: 'world-cup-final', competition: "Women's Rugby World Cup", year, title: `${year} final: ${w} beat ${r}`, body: `${w} won the ${year} Women's Rugby World Cup final ${score}${extra ? ` (${extra})` : ''}.`, teams: [w, r], score })),
  rec({ id: 'hist:first-allblacks-test', kind: 'timeline', year: 1903, title: 'First All Blacks Test', body: 'New Zealand played their first official Test, against Australia in Sydney, winning 22–3.', teams: ['New Zealand', 'Australia'], score: '22–3' }),
  rec({ id: 'hist:originals', kind: 'timeline', year: 1905, title: "The 'Originals' tour", body: "The 1905–06 New Zealand tour of the British Isles, France and North America established the team's reputation and the 'All Blacks' name in the northern hemisphere.", teams: ['New Zealand'] }),
  rec({ id: 'hist:ranfurly-1902', kind: 'ranfurly', year: 1902, title: 'The Ranfurly Shield is first held', body: "The Ranfurly Shield, a challenge trophy for New Zealand provincial teams donated by the Governor, the Earl of Ranfurly, was first contested in 1902; Auckland were its first holders.", teams: ['Auckland'] }),
  rec({ id: 'hist:ranfurly-rules', kind: 'fact', year: 1902, title: 'How the Ranfurly Shield works', body: 'The holder defends the Shield in home matches against challengers; a challenger who wins takes the Shield. It is not tied to a league table, which is why RugbyHub models it as a separate challenge history, not a standings competition.' }),
  rec({ id: 'hist:super-12', kind: 'timeline', year: 1996, title: 'Super 12 begins', body: 'The Super 12 provincial/franchise competition began in 1996 with New Zealand, Australian and South African teams, later becoming Super 14, Super Rugby and, from 2022, Super Rugby Pacific.', teams: [] }),
  rec({ id: 'hist:tri-nations', kind: 'timeline', year: 1996, title: 'Tri Nations begins', body: 'The Tri Nations (New Zealand, Australia, South Africa) began in 1996; Argentina joined in 2012, forming The Rugby Championship.' }),
  rec({ id: 'hist:six-nations', kind: 'timeline', year: 2000, title: 'Six Nations formed', body: 'Italy joined the Five Nations in 2000, creating the Six Nations.' }),
  rec({ id: 'hist:lions-2017', kind: 'timeline', year: 2017, title: 'Lions draw in New Zealand', body: 'The 2017 British & Irish Lions series against New Zealand finished level at one win each with one draw.', teams: ['British & Irish Lions', 'New Zealand'] }),
  rec({ id: 'hist:lions-2025', kind: 'timeline', year: 2025, title: 'Lions win in Australia', body: 'The British & Irish Lions won the 2025 series against Australia 2–1.', teams: ['British & Irish Lions', 'Australia'] }),
  rec({ id: 'hist:srp-2022', kind: 'timeline', year: 2022, title: 'Super Rugby Pacific launched', body: 'Super Rugby Pacific began in 2022 with five New Zealand sides, five Australian sides and two Pacific teams (Fijian Drua and Moana Pasifika), without South African sides.' }),
  rec({ id: 'hist:aupiki', kind: 'timeline', year: 2022, title: 'Super Rugby Aupiki', body: "Super Rugby Aupiki, New Zealand's women's franchise competition, launched in 2022." }),
];

/** Men's World Cup titles through 2023, derived from the finals table above (not hard-coded). */
export function worldCupTitles(finals: WC[]): Record<string, number> {
  const out: Record<string, number> = {};
  for (const [, w] of finals) out[w] = (out[w] ?? 0) + 1;
  return out;
}

export const SUPER_RUGBY_PACIFIC_CITIES: { team: string; city: string }[] = [
  { team: 'Blues', city: 'Auckland' }, { team: 'Chiefs', city: 'Hamilton' }, { team: 'Crusaders', city: 'Christchurch' }, { team: 'Highlanders', city: 'Dunedin' },
  { team: 'Hurricanes', city: 'Wellington' }, { team: 'Moana Pasifika', city: 'Auckland' }, { team: 'Fijian Drua', city: 'Fiji' }, { team: 'Brumbies', city: 'Canberra' },
  { team: 'Reds', city: 'Brisbane' }, { team: 'Waratahs', city: 'Sydney' }, { team: 'Western Force', city: 'Perth' },
];

/** Stable string hash → uint32. */
export function hash(s: string): number {
  let h = 2166136261;
  for (let i = 0; i < s.length; i++) { h ^= s.charCodeAt(i); h = Math.imul(h, 16777619); }
  return h >>> 0;
}

/** Deterministic daily pick: the same date gives the same puzzle for everyone. */
export const dailyIndex = (date: string, salt: string, n: number) => hash(`${date}|${salt}`) % Math.max(1, n);

export function buildPuzzles(): Puzzle[] {
  const puzzles: Puzzle[] = [];
  const winnersM = [...new Set(MENS_WORLD_CUP_FINALS.map((f) => f[1]))];
  for (const [year, w, r, score] of MENS_WORLD_CUP_FINALS) {
    const options = [...new Set([w, r, ...winnersM])].slice(0, 4).sort((a, b) => hash(a + year) - hash(b + year));
    if (!options.includes(w)) options[0] = w;
    puzzles.push({ id: `puz:winner-m-${year}`, kind: 'trivia', difficulty: year >= 2003 ? 'easy' : 'medium', prompt: `Who won the ${year} Men's Rugby World Cup?`, options, answer: w, explanation: `${w} beat ${r} ${score} in the final.`, sourceId: CURATED_SOURCE });
  }
  for (const [year, w, r, score] of WOMENS_WORLD_CUP_FINALS) {
    const pool = [...new Set(WOMENS_WORLD_CUP_FINALS.flatMap((f) => [f[1], f[2]]))];
    const options = pool.sort((a, b) => hash(a + year) - hash(b + year)).slice(0, 4);
    if (!options.includes(w)) options[0] = w;
    puzzles.push({ id: `puz:winner-w-${year}`, kind: 'trivia', difficulty: 'medium', prompt: `Who won the ${year} Women's Rugby World Cup?`, options, answer: w, explanation: `${w} beat ${r} ${score} in the final.`, sourceId: CURATED_SOURCE });
  }
  puzzles.push({ id: 'puz:order-winners-m', kind: 'order-winners', difficulty: 'hard', prompt: "Put these Men's Rugby World Cup winners in order, earliest first.", options: [1987, 1995, 2003, 2011, 2023].map((y) => `${y}: ${MENS_WORLD_CUP_FINALS.find((f) => f[0] === y)![1]}`), answer: [1987, 1995, 2003, 2011, 2023].map((y) => `${y}: ${MENS_WORLD_CUP_FINALS.find((f) => f[0] === y)![1]}`), sourceId: CURATED_SOURCE });
  for (const { team, city } of SUPER_RUGBY_PACIFIC_CITIES) {
    const others = SUPER_RUGBY_PACIFIC_CITIES.filter((c) => c.city !== city).sort((a, b) => hash(a.team + team) - hash(b.team + team)).slice(0, 3).map((c) => c.team);
    puzzles.push({ id: `puz:team-${team.toLowerCase().replace(/ /g, '-')}`, kind: 'guess-team', difficulty: 'easy', prompt: `Which Super Rugby Pacific team is based in ${city}${team === 'Blues' || team === 'Moana Pasifika' ? ' (one of two)' : ''}?`, options: [team, ...others].sort((a, b) => hash(a) - hash(b)), answer: team, sourceId: CURATED_SOURCE });
  }
  return puzzles;
}
