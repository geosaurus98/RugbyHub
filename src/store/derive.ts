import type { DataBundle, Id, Match, Season, StandingRow } from '../domain/types';
import { runElo, tuneElo } from '../engine/elo';
import { finishedMatches, type TrainedModel } from '../engine/model';
import { modelById } from '../engine/models';
import { computeStandings } from '../engine/standings';
import { fitScoreModel } from '../engine/scoreModel';

/** Memoised derived data keyed by bundle identity: calculated layer, never persisted into the raw bundle. */
const cache = new WeakMap<DataBundle, Map<string, unknown>>();
function memo<T>(b: DataBundle, key: string, f: () => T): T {
  let m = cache.get(b);
  if (!m) cache.set(b, (m = new Map()));
  if (!m.has(key)) m.set(key, f());
  return m.get(key) as T;
}

export function seasonTeams(b: DataBundle, seasonId: Id): Id[] {
  return memo(b, `st:${seasonId}`, () => [...new Set(b.matches.filter((m) => m.seasonId === seasonId).flatMap((m) => [m.homeId, m.awayId]))]);
}

export function standingsFor(b: DataBundle, season: Season): StandingRow[] {
  return memo(b, `stand:${season.id}`, () => {
    const rules = b.rules.find((r) => r.id === season.rulesId);
    if (!rules) return [];
    return computeStandings(b.matches.filter((m) => m.seasonId === season.id), rules, seasonTeams(b, season.id)).rows;
  });
}

export function competitionSeasons(b: DataBundle, competitionId: Id): Season[] {
  return b.seasons.filter((s) => s.competitionId === competitionId).sort((a, c) => c.startDate.localeCompare(a.startDate));
}

export function currentSeason(b: DataBundle, competitionId: Id): Season | undefined {
  const ss = competitionSeasons(b, competitionId);
  return ss.find((s) => !s.complete) ?? ss[0];
}

/** Matches of a competition with all results known strictly before `now`. */
export function trainingMatches(b: DataBundle, competitionId: Id): Match[] {
  return memo(b, `train:${competitionId}`, () => finishedMatches(b.matches.filter((m) => m.competitionId === competitionId)));
}

export function fittedModel(b: DataBundle, competitionId: Id, modelId: string, asOf: string): TrainedModel {
  return memo(b, `model:${competitionId}:${modelId}`, () => modelById(modelId).fit(trainingMatches(b, competitionId), asOf));
}

export function scoreFit(b: DataBundle, competitionId: Id, asOf: string) {
  return memo(b, `fit:${competitionId}`, () => fitScoreModel(trainingMatches(b, competitionId), asOf));
}

export function eloTimeline(b: DataBundle, competitionId: Id) {
  return memo(b, `elo:${competitionId}`, () => {
    const tm = trainingMatches(b, competitionId) as Parameters<typeof runElo>[0];
    const tuned = tuneElo(tm);
    const st = runElo(tm, tuned.params, true);
    return { ratings: st.ratings, history: st.history, params: tuned.params, matches: st.played, trace: st.trace };
  });
}

/** Headline model: lowest backtest log loss for the competition, falling back to Elo. Chosen from stored evaluation, not hard-coded. */
export function headlineModelId(b: DataBundle, competitionId: Id): string {
  const ev = b.evaluation.filter((e) => e.competitionId === competitionId && Number.isFinite(e.logLoss));
  if (!ev.length) return 'elo';
  return ev.reduce((a, c) => (c.logLoss < a.logLoss ? c : a)).modelId;
}

/** Player rows for a season (calculated slice; the bundle itself is never mutated). */
export function playerRowsForSeason(b: DataBundle, seasonId: Id) {
  return memo(b, `prow:${seasonId}`, () => {
    const ids = new Set(b.matches.filter((m) => m.seasonId === seasonId).map((m) => m.id));
    return b.playerStats.filter((r) => ids.has(r.matchId));
  });
}

/** Seasons with player-level statistics, newest first. */
export function seasonsWithPlayerStats(b: DataBundle): Season[] {
  return memo(b, 'psseasons', () => {
    const matchSeason = new Map(b.matches.map((m) => [m.id, m.seasonId]));
    const have = new Set(b.playerStats.map((r) => matchSeason.get(r.matchId)));
    return b.seasons.filter((s) => have.has(s.id)).sort((a, c) => c.startDate.localeCompare(a.startDate));
  });
}
