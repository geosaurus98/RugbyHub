import { z } from 'zod';

/** Validation for external data entering the system. Unknown/NaN stats are rejected rather than coerced to 0. */
const stat = z.number().finite().nonnegative().optional();
const iso = z.string().refine((s) => !Number.isNaN(Date.parse(s)), 'invalid ISO date-time');

export const ProvenanceSchema = z.object({ sourceId: z.string().min(1), fetchedAt: iso, providerRef: z.string().optional() });

export const ComponentsSchema = z.object({
  tries: stat, penaltyTries: stat, conversions: stat, penaltyGoals: stat, dropGoals: stat,
});

export const MatchSchema = z.object({
  id: z.string().min(1),
  seasonId: z.string().min(1),
  competitionId: z.string().min(1),
  stageId: z.string().optional(),
  pool: z.string().optional(),
  round: z.union([z.number(), z.string()]),
  homeId: z.string().min(1),
  awayId: z.string().min(1),
  neutral: z.boolean(),
  kickoffUtc: iso,
  venueId: z.string().optional(),
  referee: z.string().optional(),
  broadcast: z.object({ text: z.string(), verified: z.boolean() }).optional(),
  status: z.enum(['scheduled', 'live', 'finished', 'postponed', 'cancelled', 'abandoned']),
  score: z.object({
    home: z.number().int().nonnegative(), away: z.number().int().nonnegative(),
    halfTimeHome: z.number().int().nonnegative().optional(), halfTimeAway: z.number().int().nonnegative().optional(),
    extraTime: z.boolean().optional(),
  }).optional(),
  live: z.object({ minute: z.number(), period: z.string(), updatedAt: iso, delayedBySeconds: z.number().optional() }).optional(),
  scoring: z.object({ home: ComponentsSchema, away: ComponentsSchema }).optional(),
  coverage: z.enum(['results', 'scoring', 'events', 'team-stats', 'player-stats']),
  postponedTo: iso.optional(),
  provenance: ProvenanceSchema,
}).refine((m) => m.homeId !== m.awayId, 'a team cannot play itself')
  .refine((m) => m.status !== 'finished' || m.score !== undefined, 'finished match requires a score');

export const TeamSchema = z.object({
  id: z.string().min(1), name: z.string().min(1), short: z.string().min(1),
  kind: z.enum(['club', 'provincial', 'national']), country: z.string().optional(), colour: z.string(),
  founded: z.number().int().optional(), aliases: z.array(z.string()), providerIds: z.record(z.string(), z.string()),
  coach: z.object({ name: z.string(), verified: z.boolean() }).optional(),
});

export const PreferencesSchema = z.object({
  version: z.literal(1),
  timeZone: z.string(),
  favouriteTeams: z.array(z.string()),
  favouritePlayers: z.array(z.string()),
  favouriteMatches: z.array(z.string()),
  competitionIds: z.array(z.string()),
  dashboardCards: z.array(z.object({ id: z.string(), enabled: z.boolean() })),
  theme: z.enum(['dark', 'light', 'system']),
  seasonByCompetition: z.record(z.string(), z.string()),
});

export const CsvResultRowSchema = z.object({
  date: z.string().regex(/^\d{4}-\d{2}-\d{2}/),
  time: z.string().regex(/^\d{2}:\d{2}$/).optional(),
  competition: z.string().min(1),
  season: z.string().min(1),
  round: z.string().optional(),
  home: z.string().min(1),
  away: z.string().min(1),
  homeScore: z.coerce.number().int().nonnegative().optional(),
  awayScore: z.coerce.number().int().nonnegative().optional(),
  homeTries: z.coerce.number().int().nonnegative().optional(),
  awayTries: z.coerce.number().int().nonnegative().optional(),
  neutral: z.string().optional(),
  venue: z.string().optional(),
});
export type CsvResultRow = z.infer<typeof CsvResultRowSchema>;
