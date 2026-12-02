/**
 * RugbyHub domain model.
 *
 * Conventions
 *  - Every identifier is a stable, provider-independent string (e.g. `team:blues`). Provider ids live in
 *    `providerIds` so a provider can be swapped without rewriting history.
 *  - A field that is `undefined` means "not supplied by any source". It is NEVER treated as zero.
 *  - Raw ingested payloads, normalised entities (this file) and calculated statistics (engine/) are
 *    kept in separate layers.
 */

export type Id = string;
export type IsoDateTime = string; // UTC, e.g. 2026-03-14T06:35:00Z
export type IsoDate = string; // YYYY-MM-DD

export type SourceKind = 'official' | 'api' | 'csv' | 'curated' | 'synthetic';

export interface DataSource {
  id: Id;
  name: string;
  kind: SourceKind;
  licence: string;
  url?: string;
  attribution?: string;
  /** May the data be stored and redistributed in this app's bundle? */
  redistributable: boolean;
}

export interface Provenance {
  sourceId: Id;
  fetchedAt: IsoDateTime;
  providerRef?: string;
}

/** How deep the data goes for a match / season. Drives which UI sections are shown. */
export type Coverage = 'results' | 'scoring' | 'events' | 'team-stats' | 'player-stats';
export const COVERAGE_ORDER: Coverage[] = ['results', 'scoring', 'events', 'team-stats', 'player-stats'];

export type Gender = 'men' | 'women';
export type CompetitionLevel = 'club' | 'provincial' | 'international';

export interface Competition {
  id: Id;
  name: string;
  short: string;
  level: CompetitionLevel;
  gender: Gender;
  country?: string;
  /** Show in the default New Zealand focus set. */
  nzFocus: boolean;
  providerIds: Record<string, string>;
}

export type TiebreakerKey =
  | 'wins'
  | 'pointsDiff'
  | 'pointsFor'
  | 'triesFor'
  | 'triesDiff'
  | 'headToHead'
  | 'headToHeadPointsDiff'
  | 'alphabetical';

export type PlayoffFormat = 'none' | 'top2' | 'top4' | 'top6' | 'top8';

export interface CompetitionRules {
  id: Id;
  description: string;
  /** Where these rules are documented. */
  citation?: string;
  points: { win: number; draw: number; loss: number };
  bonus: {
    /** Number of tries (inclusive) that earns an attacking bonus point; undefined = no try bonus. */
    tryBonusAt?: number;
    /** Lose by this many points or fewer (inclusive) for a losing bonus point; undefined = none. */
    losingBonusMargin?: number;
  };
  tiebreakers: TiebreakerKey[];
  playoffs: { format: PlayoffFormat; /** Top N seeds host in round one. */ homeAdvantage: boolean };
  /** Number of teams that win promotion/automatic qualification are expressed as playoffs only. */
}

export interface Stage {
  id: Id;
  name: string;
  kind: 'pool' | 'regular' | 'knockout';
}

export interface Season {
  id: Id;
  competitionId: Id;
  label: string;
  startDate: IsoDate;
  endDate: IsoDate;
  rulesId: Id;
  stages: Stage[];
  /** Highest data coverage available for this season. */
  coverage: Coverage;
  complete: boolean;
  champion?: Id;
  /** Official table published by the competition (if ingested). Kept separate from calculated standings. */
  officialStandings?: OfficialStandingRow[];
}

export interface OfficialStandingRow {
  teamId: Id;
  played: number;
  won: number;
  drawn: number;
  lost: number;
  pointsFor: number;
  pointsAgainst: number;
  points: number;
}

export type TeamKind = 'club' | 'provincial' | 'national';

export interface Team {
  id: Id;
  name: string;
  short: string;
  kind: TeamKind;
  country?: string;
  colour: string;
  founded?: number;
  coach?: { name: string; verified: boolean };
  aliases: string[];
  providerIds: Record<string, string>;
}

export type Position =
  | 'prop' | 'hooker' | 'lock' | 'flanker' | 'number8'
  | 'halfback' | 'first-five' | 'second-five' | 'centre' | 'wing' | 'fullback';
export const POSITION_GROUP: Record<Position, 'front-row' | 'second-row' | 'back-row' | 'halves' | 'midfield' | 'outside-back'> = {
  prop: 'front-row', hooker: 'front-row', lock: 'second-row', flanker: 'back-row', number8: 'back-row',
  halfback: 'halves', 'first-five': 'halves', 'second-five': 'midfield', centre: 'midfield', wing: 'outside-back', fullback: 'outside-back',
};

export interface Player {
  id: Id;
  name: string;
  nationality?: string;
  dateOfBirth?: IsoDate;
  heightCm?: number;
  weightKg?: number;
  position: Position;
  /** Appearances for the national side, when reliably sourced. */
  testCaps?: number;
  careerTeams: { teamId: Id; fromYear: number; toYear?: number }[];
  aliases: string[];
  providerIds: Record<string, string>;
}

export interface Squad {
  id: Id;
  teamId: Id;
  seasonId: Id;
  playerIds: Id[];
}

export interface Venue {
  id: Id;
  name: string;
  city?: string;
  country?: string;
  timeZone?: string;
}

export type MatchStatus = 'scheduled' | 'live' | 'finished' | 'postponed' | 'cancelled' | 'abandoned';

export interface Components {
  tries?: number;
  penaltyTries?: number;
  conversions?: number;
  penaltyGoals?: number;
  dropGoals?: number;
}

export interface Match {
  id: Id;
  seasonId: Id;
  competitionId: Id;
  stageId?: Id;
  pool?: string;
  round: number | string;
  homeId: Id;
  awayId: Id;
  neutral: boolean;
  kickoffUtc: IsoDateTime;
  venueId?: Id;
  referee?: string;
  broadcast?: { text: string; verified: boolean };
  status: MatchStatus;
  /** Present once there is a result or a live score. */
  score?: { home: number; away: number; halfTimeHome?: number; halfTimeAway?: number; extraTime?: boolean };
  /** Live only: minute of play and provider-supplied "last updated". */
  live?: { minute: number; period: string; updatedAt: IsoDateTime; delayedBySeconds?: number };
  scoring?: { home: Components; away: Components };
  coverage: Coverage;
  /** Teams lineups: confirmed selections only. Absent until named. */
  lineups?: { home: Lineup; away: Lineup };
  postponedTo?: IsoDateTime;
  provenance: Provenance;
}

export interface Lineup {
  confirmed: boolean;
  /** 1-15 starters then replacements 16-23. */
  players: { playerId: Id; shirt: number }[];
}

export type MatchEventType = 'try' | 'penalty-try' | 'conversion' | 'penalty-goal' | 'drop-goal' | 'yellow-card' | 'red-card' | 'substitution' | 'missed-kick';

export interface MatchEvent {
  id: Id;
  matchId: Id;
  minute: number;
  type: MatchEventType;
  teamId: Id;
  playerId?: Id;
  detail?: string;
}

/** All fields optional: undefined = not supplied. */
export interface TeamMatchStatistics {
  matchId: Id;
  teamId: Id;
  possessionPct?: number;
  territoryPct?: number;
  carries?: number;
  metresGained?: number;
  lineBreaks?: number;
  defendersBeaten?: number;
  offloads?: number;
  tacklesMade?: number;
  tacklesMissed?: number;
  turnoversWon?: number;
  turnoversConceded?: number;
  penaltiesConceded?: number;
  yellowCards?: number;
  redCards?: number;
  scrumsWon?: number;
  scrumsPut?: number;
  lineoutsWon?: number;
  lineoutsThrown?: number;
  lineoutSteals?: number;
  scrumPenaltiesWon?: number;
  scrumPenaltiesConceded?: number;
  twentyTwoEntries?: number;
  kicksInPlay?: number;
  kickMetres?: number;
  kicksRetained?: number;
  goalKicksAttempted?: number;
  goalKicksMade?: number;
}

export interface PlayerMatchStatistics {
  matchId: Id;
  playerId: Id;
  teamId: Id;
  shirt: number;
  minutes?: number;
  started?: boolean;
  tries?: number;
  points?: number;
  conversionsMade?: number;
  conversionsAttempted?: number;
  penaltyGoalsMade?: number;
  penaltyGoalsAttempted?: number;
  tackles?: number;
  tacklesMissed?: number;
  carries?: number;
  metresGained?: number;
  turnoversWon?: number;
  offloads?: number;
  lineBreaks?: number;
  defendersBeaten?: number;
  penaltiesConceded?: number;
  yellowCards?: number;
  redCards?: number;
  lineoutsWon?: number;
}

export interface StandingRow {
  teamId: Id;
  pool?: string;
  played: number;
  won: number;
  drawn: number;
  lost: number;
  pointsFor: number;
  pointsAgainst: number;
  pointsDiff: number;
  triesFor: number;
  triesAgainst: number;
  tryBonus: number;
  losingBonus: number;
  bonusPoints: number;
  points: number;
  rank: number;
  form: ('W' | 'D' | 'L')[];
  /** False when try counts are missing for some matches, so bonus points may be understated. */
  bonusComplete: boolean;
}

export interface StandingsResult {
  rows: StandingRow[];
  /** `calculated` = derived by RugbyHub from match results; never presented as the official table. */
  origin: 'calculated';
  rulesId: Id;
  tiebreakersApplied: string[];
}

export interface RankingSnapshot {
  id: Id;
  /** `official` = World Rugby; `internal-elo` = RugbyHub calculation. Never mixed. */
  kind: 'official' | 'internal-elo';
  date: IsoDate;
  gender: Gender;
  entries: { teamId: Id; rank: number; rating: number }[];
  sourceId: Id;
}

export interface TeamRating {
  teamId: Id;
  competitionId: Id;
  date: IsoDate;
  elo: number;
  matches: number;
}

export interface Prediction {
  matchId: Id;
  modelId: string;
  /** Snapshot time; must precede kickoff. */
  madeAt: IsoDateTime;
  pHome: number;
  pDraw: number;
  pAway: number;
  expHome?: number;
  expAway?: number;
  expMargin: number;
  /** 80% prediction interval for the home margin. */
  marginLo: number;
  marginHi: number;
  factors: { label: string; value: string; effect: number }[];
}

export interface SimulationResult {
  seasonId: Id;
  seed: number;
  runs: number;
  asOf: IsoDateTime;
  modelId: string;
  teams: Record<Id, {
    expectedPosition: number;
    expectedPoints: number;
    positionProbs: number[];
    pPlayoffs: number;
    pHomePlayoff: number;
    pChampion: number;
    /** 5th percentile (best-case) and 95th percentile (worst-case) final position. */
    bestPosition: number;
    worstPosition: number;
    /** Monte Carlo standard errors: sqrt(p(1-p)/runs). These measure sampling noise, not model uncertainty. */
    sePlayoffs: number;
    seChampion: number;
  }>;
  finalMatchups: { a: Id; b: Id; p: number }[];
  /** Standard deviation (log scale) of the shared team-strength perturbation applied per run; 0 = none. */
  ratingSigma: number;
  /** False when the model had no try counts, so bonus points could not be simulated. */
  bonusModelled: boolean;
}

export interface HistoricalRecord {
  id: Id;
  kind: 'world-cup-final' | 'ranfurly' | 'milestone' | 'record' | 'fact' | 'timeline';
  competition?: string;
  year: number;
  title: string;
  body: string;
  teams?: string[];
  score?: string;
  sourceId: Id;
  /** `unverified` = curated from general knowledge; cross-check before relying on it. */
  verification: 'verified' | 'unverified';
}

export interface Puzzle {
  id: Id;
  kind: 'trivia' | 'higher-lower' | 'order-winners' | 'guess-team' | 'guess-player';
  difficulty: 'easy' | 'medium' | 'hard';
  prompt: string;
  options?: string[];
  answer: string | string[];
  explanation?: string;
  sourceId: Id;
}

export interface PuzzleResult {
  puzzleId: Id;
  date: IsoDate;
  correct: boolean;
  attempts: number;
}

export interface UserPreferences {
  version: 1;
  timeZone: string;
  favouriteTeams: Id[];
  favouritePlayers: Id[];
  favouriteMatches: Id[];
  competitionIds: Id[];
  dashboardCards: { id: string; enabled: boolean }[];
  theme: 'dark' | 'light' | 'system';
  seasonByCompetition: Record<Id, Id>;
}

export interface EvaluationSummary {
  competitionId: Id;
  modelId: string;
  n: number;
  accuracy: number;
  brier: number;
  logLoss: number;
  scoreMae: number;
  marginMae: number;
  calibration: { lo: number; hi: number; n: number; predicted: number; observed: number }[];
  bySeason: Record<string, { n: number; accuracy: number; logLoss: number }>;
  byFavourite: Record<string, { n: number; accuracy: number; logLoss: number }>;
}

export interface DataBundle {
  schemaVersion: 1;
  generatedAt: IsoDateTime;
  /** Clock used by the UI. For synthetic bundles this is frozen so labelled demo data stays coherent. */
  asOf: IsoDateTime;
  synthetic: boolean;
  sources: DataSource[];
  competitions: Competition[];
  rules: CompetitionRules[];
  seasons: Season[];
  teams: Team[];
  players: Player[];
  squads: Squad[];
  venues: Venue[];
  matches: Match[];
  events: MatchEvent[];
  teamStats: TeamMatchStatistics[];
  playerStats: PlayerMatchStatistics[];
  rankings: RankingSnapshot[];
  history: HistoricalRecord[];
  puzzles: Puzzle[];
  evaluation: EvaluationSummary[];
  /** Pre-match prediction snapshots preserved for honest evaluation. */
  predictionSnapshots: Prediction[];
}
