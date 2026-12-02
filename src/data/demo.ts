/** Builds the labelled SYNTHETIC demo bundle. See synthetic.ts: nothing here is real rugby data. */
import type { Competition, CompetitionRules, DataBundle, Id, Match, MatchEvent, Player, PlayerMatchStatistics, Position, Season, Squad, Team, TeamMatchStatistics, Venue } from '../domain/types';
import { evaluate, walkForward } from '../engine/backtest';
import { MODELS, modelById } from '../engine/models';
import { makeRng, type Rng } from '../engine/rng';
import { RULE_PRESETS } from '../engine/standings';
import { DEMO_CLUBS, DEMO_NATIONS, SYNTH_SOURCE, SYNTH_SOURCES, generateCompetition, type TeamSeed } from './synthetic';
import { buildPuzzles, CURATED_SOURCES, HISTORY } from './reference';
import { finishedMatches } from '../engine/model';

export const DEMO_AS_OF = '2026-12-04T07:30:00Z';
const LEAGUE = 'comp:demo-league', NATIONS = 'comp:demo-nations';

const SHIRT_POS: Position[] = ['prop', 'hooker', 'prop', 'lock', 'lock', 'flanker', 'flanker', 'number8', 'halfback', 'first-five', 'wing', 'second-five', 'centre', 'wing', 'fullback', 'hooker', 'prop', 'prop', 'lock', 'flanker', 'halfback', 'first-five', 'centre'];
const FIRST = ['Aroha', 'Tane', 'Ben', 'Liam', 'Josh', 'Mika', 'Sione', 'Rawiri', 'Eli', 'Kai', 'Noa', 'Finn', 'Jack', 'Tomas', 'Hemi', 'Callum', 'Ravi', 'Leo', 'Manu', 'Zac', 'Ollie', 'Taj', 'Reece', 'Ari'];
const LAST = ['Walker', 'Parata', 'Fonoti', 'Hayes', 'Ngata', 'Cooper', 'Tuilagi-Demo', 'Reid', 'Smith', 'Kereama', 'Lowe', 'Marsh', 'Tamati', 'Bright', 'Ellis', 'Penn', 'Rowe', 'Savea-Demo', 'Moss', 'Haddad', 'Quinn', 'Wihongi', 'Dunn', 'Ford'];
const NATIONALITY: Record<string, string> = {};

const clamp = (x: number, a: number, b: number) => Math.max(a, Math.min(b, x));

function makeTeams(seeds: TeamSeed[], prefix: string, kind: Team['kind']): Team[] {
  return seeds.map((s) => ({ id: `${prefix}${s.slug}`, name: s.name, short: s.short, kind, colour: s.colour, aliases: [s.slug], providerIds: {}, coach: { name: 'Synthetic coach', verified: false }, founded: 1990 }));
}

function makePlayers(teams: Team[], rng: Rng): { players: Player[]; squads: Squad[]; byTeam: Map<Id, Player[]> } {
  const players: Player[] = [], squads: Squad[] = [], byTeam = new Map<Id, Player[]>();
  let n = 0;
  for (const t of teams) {
    const list: Player[] = [];
    SHIRT_POS.forEach((pos, i) => {
      const name = `${FIRST[n % FIRST.length]} ${LAST[Math.floor(n / FIRST.length) % LAST.length]}`; // 24×24 unique combinations
      const id = `player:synthetic-${t.id.split(':').pop()}-${i + 1}`;
      const p: Player = {
        id, name: `${name} (demo)`, nationality: 'Synthetic', position: pos, careerTeams: [{ teamId: t.id, fromYear: 2022 + Math.floor(rng.next() * 4) }], aliases: [],
        dateOfBirth: `${1993 + Math.floor(rng.next() * 11)}-${String(1 + Math.floor(rng.next() * 12)).padStart(2, '0')}-${String(1 + Math.floor(rng.next() * 28)).padStart(2, '0')}`,
        heightCm: Math.round(clamp(170 + (['prop', 'lock', 'number8', 'flanker', 'hooker'].includes(pos) ? 14 : 6) + rng.normal() * 5, 165, 205)),
        weightKg: Math.round(clamp((['prop'].includes(pos) ? 118 : ['lock'].includes(pos) ? 112 : ['hooker', 'flanker', 'number8'].includes(pos) ? 104 : 88) + rng.normal() * 5, 70, 130)), providerIds: {},
      };
      NATIONALITY[id] = 'Synthetic';
      list.push(p); players.push(p); n++;
    });
    byTeam.set(t.id, list);
    squads.push({ id: `squad:${t.id}:current`, teamId: t.id, seasonId: 'season:demo-league-2026', playerIds: list.map((p) => p.id) });
  }
  return { players, squads, byTeam };
}

const TRY_W = [0.25, 0.5, 0.25, 0.5, 0.5, 0.9, 0.9, 1.2, 0.9, 0.6, 2, 1.2, 1.2, 2, 1.4, 0.1, 0.05, 0.05, 0.1, 0.2, 0.1, 0.1, 0.2];
const TACKLE: Partial<Record<Position, number>> = { prop: 8, hooker: 9, lock: 9, flanker: 12, number8: 10, halfback: 7, 'first-five': 6, 'second-five': 8, centre: 8, wing: 3, fullback: 3 };
const CARRY: Partial<Record<Position, number>> = { prop: 6, hooker: 5, lock: 5, flanker: 8, number8: 10, halfback: 3, 'first-five': 5, 'second-five': 7, centre: 7, wing: 6, fullback: 6 };
const MPC: Partial<Record<Position, number>> = { prop: 2.6, hooker: 2.8, lock: 3, flanker: 3.2, number8: 4, halfback: 3.4, 'first-five': 4, 'second-five': 4.6, centre: 5, wing: 5.6, fullback: 6 };

function weighted(rng: Rng, w: number[]): number {
  const tot = w.reduce((a, b) => a + b, 0);
  let x = rng.next() * tot;
  for (let i = 0; i < w.length; i++) { x -= w[i]!; if (x <= 0) return i; }
  return w.length - 1;
}

function playerRows(m: Match, team: Id, opp: Id, list: Player[], events: MatchEvent[], rng: Rng, partial: boolean): PlayerMatchStatistics[] {
  const own = m.scoring![m.homeId === team ? 'home' : 'away'];
  const minutes = list.map((_, i) => (i < 15 ? (rng.next() < 0.45 ? 55 + Math.floor(rng.next() * 20) : 80) : rng.next() < 0.85 ? 8 + Math.floor(rng.next() * 25) : 0));
  const weights = TRY_W.map((w, i) => w * minutes[i]!);
  const tries = new Array<number>(list.length).fill(0);
  for (let t = 0; t < (own.tries ?? 0); t++) tries[weighted(rng, weights)]!++;
  const kicker = 9;
  const teamEv = events.filter((e) => e.teamId === team);
  const pool = tries.flatMap((c, i) => new Array<number>(c).fill(i));
  let pi = 0;
  const ev: MatchEvent[] = teamEv;
  for (const e of ev) {
    if (e.type === 'try') e.playerId = list[pool[pi++] ?? 0]?.id;
    else if (['conversion', 'penalty-goal', 'drop-goal', 'missed-kick'].includes(e.type)) e.playerId = list[kicker]!.id;
    else if (e.type === 'yellow-card' || e.type === 'red-card') e.playerId = list[Math.floor(rng.next() * 15)]!.id;
  }
  const cards = (type: MatchEvent['type'], id: Id) => ev.filter((e) => e.type === type && e.playerId === id).length;
  void opp;
  return list.map((p, i) => {
    const min = minutes[i]!;
    const f = min / 80;
    const pos = p.position;
    const tk = rng.poisson((TACKLE[pos] ?? 6) * f), ca = rng.poisson((CARRY[pos] ?? 5) * f);
    const isK = i === kicker;
    const row: PlayerMatchStatistics = {
      matchId: m.id, playerId: p.id, teamId: team, shirt: i + 1, minutes: min, started: i < 15,
      tries: tries[i], tackles: tk, tacklesMissed: rng.binomial(tk, 0.1), carries: ca, metresGained: Math.round(ca * (MPC[pos] ?? 4) * (0.7 + rng.next() * 0.6)),
      turnoversWon: rng.poisson((pos === 'flanker' ? 1.2 : 0.25) * f), penaltiesConceded: rng.poisson(0.9 * f), yellowCards: cards('yellow-card', p.id), redCards: cards('red-card', p.id),
      lineBreaks: rng.poisson((['wing', 'centre', 'fullback', 'second-five'].includes(pos) ? 0.9 : 0.15) * f), defendersBeaten: rng.poisson((['wing', 'centre', 'fullback', 'second-five'].includes(pos) ? 2.4 : 0.6) * f),
      offloads: rng.poisson(0.7 * f), lineoutsWon: [3, 4, 5, 6, 7].includes(i) ? rng.poisson(3 * f) : undefined,
      conversionsMade: isK ? own.conversions : undefined, conversionsAttempted: isK ? (own.tries ?? 0) - (own.penaltyTries ?? 0) : undefined,
      penaltyGoalsMade: isK ? own.penaltyGoals : undefined, penaltyGoalsAttempted: isK ? (own.penaltyGoals ?? 0) + (rng.next() < 0.4 ? 1 : 0) : undefined,
    };
    row.points = (tries[i] ?? 0) * 5 + (isK ? (own.conversions ?? 0) * 2 + (own.penaltyGoals ?? 0) * 3 + (own.dropGoals ?? 0) * 3 : 0);
    if (partial) { delete row.offloads; delete row.defendersBeaten; }
    return row;
  });
}

function teamStatsFor(m: Match, rng: Rng, partial: boolean): TeamMatchStatistics[] {
  const hs = m.score!.home, as = m.score!.away;
  const poss = clamp(50 + (hs - as) * 0.15 + rng.normal() * 5, 33, 67);
  const terr = clamp(poss + rng.normal() * 4, 30, 70);
  return (['home', 'away'] as const).map((side) => {
    const homeSide = side === 'home';
    const p = homeSide ? poss : 100 - poss, t = homeSide ? terr : 100 - terr;
    const c = m.scoring![side];
    const carries = rng.poisson(100 * p / 50);
    const scrumsPut = 6 + rng.poisson(4), lineoutsThrown = 9 + rng.poisson(4);
    const tm = rng.poisson(120 * (100 - p) / 50), tmiss = rng.binomial(tm, 0.12);
    const kicks = 14 + rng.poisson(10), goalAtt = (c.tries ?? 0) + (c.penaltyGoals ?? 0) + rng.binomial(2, 0.35);
    const row: TeamMatchStatistics = {
      matchId: m.id, teamId: homeSide ? m.homeId : m.awayId, possessionPct: Math.round(p), territoryPct: Math.round(t), carries, metresGained: Math.round(carries * (3.8 + rng.next() * 1.6)),
      lineBreaks: rng.poisson(carries * 0.07), offloads: rng.poisson(9), tacklesMade: tm, tacklesMissed: tmiss, turnoversWon: rng.poisson(8), turnoversConceded: rng.poisson(12),
      penaltiesConceded: 6 + rng.poisson(5), yellowCards: m.scoring ? 0 : undefined, redCards: 0, scrumsPut, scrumsWon: Math.round(scrumsPut * (0.82 + rng.next() * 0.16)), lineoutsThrown, lineoutsWon: Math.round(lineoutsThrown * (0.8 + rng.next() * 0.17)),
      lineoutSteals: rng.poisson(1.2), scrumPenaltiesWon: rng.poisson(1), scrumPenaltiesConceded: rng.poisson(1), twentyTwoEntries: Math.max((c.tries ?? 0) + 1, Math.round((c.tries ?? 0) * 1.6 + rng.poisson(4))),
      kicksInPlay: kicks, kickMetres: Math.round(kicks * (28 + rng.next() * 14)), kicksRetained: Math.round(kicks * (0.28 + rng.next() * 0.15)), goalKicksAttempted: goalAtt, goalKicksMade: (c.conversions ?? 0) + (c.penaltyGoals ?? 0),
    };
    if (partial) { delete row.possessionPct; delete row.territoryPct; }
    return row;
  });
}

export function buildDemoBundle(asOf = DEMO_AS_OF): DataBundle {
  const rng = makeRng(2026);
  const rules: CompetitionRules[] = [
    { ...RULE_PRESETS['rules:standard-4-1']!, id: 'rules:demo-league', playoffs: { format: 'top4', homeAdvantage: true }, description: 'Synthetic: 4-2-0 with try and losing bonus, top four to the playoffs.' },
    { ...RULE_PRESETS['rules:standard-4-1']!, id: 'rules:demo-nations', points: { win: 5, draw: 3, loss: 0 }, tiebreakers: ['pointsDiff', 'pointsFor', 'triesFor'], playoffs: { format: 'none', homeAdvantage: false }, description: 'Synthetic: 5-3-0 with bonus points, no playoffs.' },
  ];
  const competitions: Competition[] = [
    { id: LEAGUE, name: 'Demo Pacific League (synthetic)', short: 'DPL', level: 'club', gender: 'men', country: 'Synthetic', nzFocus: true, providerIds: {} },
    { id: NATIONS, name: 'Demo Nations Cup (synthetic)', short: 'DNC', level: 'international', gender: 'men', nzFocus: false, providerIds: {} },
  ];
  const clubs = makeTeams(DEMO_CLUBS, 'team:demo-', 'club'), nations = makeTeams(DEMO_NATIONS, 'team:demo-nation-', 'national');
  const teams = [...clubs, ...nations];

  const plans = (prefix: string, current: boolean) => [
    { id: `season:${prefix}-2024`, label: '2024', start: prefix === 'demo-league' ? '2024-03-01' : '2024-02-02', complete: true, mode: (prefix === 'demo-league' ? 'double' : 'single') as 'double' | 'single', seed: 1 },
    { id: `season:${prefix}-2025`, label: '2025', start: prefix === 'demo-league' ? '2025-03-01' : '2025-02-01', complete: true, mode: (prefix === 'demo-league' ? 'double' : 'single') as 'double' | 'single', seed: 2 },
    prefix === 'demo-league'
      ? { id: 'season:demo-league-2026', label: '2026–27', start: '2026-09-04', complete: false, mode: 'double' as const, seed: 3 }
      : { id: `season:${prefix}-2026`, label: '2026', start: '2026-02-06', complete: !current, mode: 'single' as const, seed: 3 },
  ];
  const league = generateCompetition({ competition: LEAGUE, prefix: 'team:demo-', seeds: DEMO_CLUBS, plans: plans('demo-league', true), asOf, seed: 101, liveMatchIndex: { season: 'season:demo-league-2026', round: 14, index: 0, minute: 55 } });
  const nationsGen = generateCompetition({ competition: NATIONS, prefix: 'team:demo-nation-', seeds: DEMO_NATIONS, plans: plans('demo-nations', false), asOf, seed: 202 });
  const matches: Match[] = [...league.matches, ...nationsGen.matches];
  const events: MatchEvent[] = [...league.events, ...nationsGen.events];

  const { players, squads, byTeam } = makePlayers(clubs, makeRng(77));
  const teamStats: TeamMatchStatistics[] = [], playerStats: PlayerMatchStatistics[] = [];
  const evByMatch = new Map<Id, MatchEvent[]>();
  for (const e of events) (evByMatch.get(e.matchId) ?? evByMatch.set(e.matchId, []).get(e.matchId)!).push(e);
  let k = 0;
  for (const m of matches) {
    if (m.status !== 'finished' || m.coverage !== 'player-stats' || m.competitionId !== LEAGUE) continue;
    k++;
    const partial = k % 4 === 0; // deliberately incomplete coverage on some matches
    teamStats.push(...teamStatsFor(m, rng, k % 9 === 0));
    const ev = evByMatch.get(m.id) ?? [];
    for (const [team, opp] of [[m.homeId, m.awayId], [m.awayId, m.homeId]] as const) playerRows(m, team, opp, byTeam.get(team)!, ev, rng, partial).forEach((r) => playerStats.push(r));
    // international/other competitions keep results+scoring only.
  }
  // Confirmed line-ups for matches within 48 h of the demo clock.
  const soon = Date.parse(asOf) + 48 * 3_600_000;
  for (const m of matches) {
    if (m.competitionId !== LEAGUE || m.status === 'finished' || Date.parse(m.kickoffUtc) > soon) continue;
    const mk = (id: Id) => ({ confirmed: true, players: byTeam.get(id)!.map((p, i) => ({ playerId: p.id, shirt: i + 1 })) });
    m.lineups = { home: mk(m.homeId), away: mk(m.awayId) };
  }

  const venues: Venue[] = [...DEMO_CLUBS.map((s) => ({ id: `venue:${s.slug}`, name: `${s.city} Demo Stadium`, city: s.city, country: 'Synthetic', timeZone: 'Pacific/Auckland' })), ...DEMO_NATIONS.map((s) => ({ id: `venue:nation-${s.slug}`, name: `${s.city} National Stadium`, city: s.city, country: 'Synthetic' }))];
  for (const m of matches) if (m.competitionId === NATIONS) m.venueId = `venue:nation-${m.homeId.split('nation-').pop()}`;

  const seasons: Season[] = [
    ...['2024', '2025'].map((y): Season => ({ id: `season:demo-league-${y}`, competitionId: LEAGUE, label: y, startDate: `${y}-03-01`, endDate: `${y}-08-15`, rulesId: 'rules:demo-league', stages: [{ id: 'regular', name: 'Regular season', kind: 'regular' }, { id: 'knockout', name: 'Playoffs', kind: 'knockout' }], coverage: 'scoring', complete: true })),
    { id: 'season:demo-league-2026', competitionId: LEAGUE, label: '2026–27', startDate: '2026-09-04', endDate: '2027-01-31', rulesId: 'rules:demo-league', stages: [{ id: 'regular', name: 'Regular season', kind: 'regular' }, { id: 'knockout', name: 'Playoffs', kind: 'knockout' }], coverage: 'player-stats', complete: false },
    ...['2024', '2025', '2026'].map((y): Season => ({ id: `season:demo-nations-${y}`, competitionId: NATIONS, label: y, startDate: `${y}-02-01`, endDate: `${y}-03-31`, rulesId: 'rules:demo-nations', stages: [{ id: 'regular', name: 'Round robin', kind: 'regular' }], coverage: 'scoring', complete: true })),
  ];

  // Backtest + preserved pre-match snapshots (calculated layer, stored separately from raw match data).
  const { predictions, snapshots } = walkForward(matches, { models: MODELS, minTrain: 40 });
  const evaluation = competitions.flatMap((c) => MODELS.map((mo) => evaluate(predictions, c.id, mo.id))).filter((e) => e.n > 0);
  // Snapshots for upcoming matches, taken at the demo clock so evaluation can later score them honestly.
  const train = finishedMatches(matches);
  const upcoming = matches.filter((m) => m.status === 'scheduled' && Date.parse(m.kickoffUtc) <= Date.parse(asOf) + 14 * 86_400_000);
  const upcomingSnaps = MODELS.flatMap((mo) => {
    const fit = new Map<Id, ReturnType<typeof mo.fit>>();
    return upcoming.map((m) => {
      const f = fit.get(m.competitionId) ?? fit.set(m.competitionId, mo.fit(train.filter((t) => t.competitionId === m.competitionId), asOf)).get(m.competitionId)!;
      return f.predict({ matchId: m.id, homeId: m.homeId, awayId: m.awayId, competitionId: m.competitionId, kickoffUtc: m.kickoffUtc, neutral: m.neutral }, asOf);
    });
  });
  void modelById;

  return {
    schemaVersion: 1, generatedAt: asOf, asOf, synthetic: true, sources: [...SYNTH_SOURCES, ...CURATED_SOURCES], competitions, rules, seasons, teams, players, squads, venues, matches, events, teamStats, playerStats,
    rankings: [], history: HISTORY, puzzles: buildPuzzles(), evaluation, predictionSnapshots: [...snapshots.filter((s) => s.modelId === 'elo').slice(-300), ...upcomingSnaps],
  };
}
export { SYNTH_SOURCE };
