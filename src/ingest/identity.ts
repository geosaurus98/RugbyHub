import type { Id, Player, Team } from '../domain/types';

/** Lower-case, strip diacritics/punctuation and noise words so "Fijian Drua", "Fijian Drua RFC" and "fijian-drua" agree. */
export function normaliseName(s: string): string {
  return s
    .normalize('NFD').replace(/[̀-ͯ]/g, '')
    .toLowerCase()
    .replace(/\./g, '')
    .replace(/&/g, ' and ')
    .replace(/[^a-z0-9 ]+/g, ' ')
    .replace(/\b(rfc|rugby|club|union|fc|the)\b/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

export function levenshtein(a: string, b: string): number {
  const dp = Array.from({ length: a.length + 1 }, (_, i) => [i, ...new Array<number>(b.length).fill(0)]);
  for (let j = 1; j <= b.length; j++) dp[0]![j] = j;
  for (let i = 1; i <= a.length; i++) for (let j = 1; j <= b.length; j++) dp[i]![j] = Math.min(dp[i - 1]![j]! + 1, dp[i]![j - 1]! + 1, dp[i - 1]![j - 1]! + (a[i - 1] === b[j - 1] ? 0 : 1));
  return dp[a.length]![b.length]!;
}
const similarity = (a: string, b: string) => (a || b ? 1 - levenshtein(a, b) / Math.max(a.length, b.length) : 1);

export type MatchMethod = 'provider-id' | 'exact' | 'alias' | 'fuzzy';
export type IdentityResult =
  | { status: 'matched'; id: Id; method: MatchMethod; confidence: number }
  | { status: 'ambiguous'; candidates: { id: Id; confidence: number }[] }
  | { status: 'unmatched' };

const FUZZY_MIN = 0.86;
const FUZZY_MARGIN = 0.06;

/**
 * Resolve an external team name to a stable team id. Order: provider id → exact name → alias → fuzzy.
 * Fuzzy matches must be both close and clearly better than the runner-up; otherwise the result is
 * `ambiguous`/`unmatched` and the importer reports it rather than guessing.
 */
export function matchTeam(name: string, teams: Team[], opts: { providerId?: { provider: string; id: string } } = {}): IdentityResult {
  if (opts.providerId) {
    const hit = teams.find((t) => t.providerIds[opts.providerId!.provider] === opts.providerId!.id);
    if (hit) return { status: 'matched', id: hit.id, method: 'provider-id', confidence: 1 };
  }
  const n = normaliseName(name);
  const exact = teams.filter((t) => normaliseName(t.name) === n);
  if (exact.length === 1) return { status: 'matched', id: exact[0]!.id, method: 'exact', confidence: 1 };
  const alias = teams.filter((t) => t.aliases.some((a) => normaliseName(a) === n));
  if (alias.length === 1) return { status: 'matched', id: alias[0]!.id, method: 'alias', confidence: 0.98 };
  if (exact.length + alias.length > 1) return { status: 'ambiguous', candidates: [...exact, ...alias].map((t) => ({ id: t.id, confidence: 1 })) };
  const scored = teams.map((t) => ({ id: t.id, confidence: Math.max(similarity(n, normaliseName(t.name)), ...t.aliases.map((a) => similarity(n, normaliseName(a)))) })).sort((a, b) => b.confidence - a.confidence);
  const [best, next] = scored;
  if (best && best.confidence >= FUZZY_MIN && (!next || best.confidence - next.confidence >= FUZZY_MARGIN)) return { status: 'matched', id: best.id, method: 'fuzzy', confidence: best.confidence };
  const close = scored.filter((s) => s.confidence >= FUZZY_MIN);
  return close.length ? { status: 'ambiguous', candidates: close } : { status: 'unmatched' };
}

/** Player identity needs more than a name: a matching date of birth is required to treat two records as one person. */
export function matchPlayer(rec: { name: string; dateOfBirth?: string; nationality?: string }, players: Player[]): IdentityResult {
  const n = normaliseName(rec.name);
  const named = players.filter((p) => normaliseName(p.name) === n || p.aliases.some((a) => normaliseName(a) === n));
  if (!named.length) return { status: 'unmatched' };
  if (rec.dateOfBirth) {
    const dob = named.filter((p) => p.dateOfBirth === rec.dateOfBirth);
    if (dob.length === 1) return { status: 'matched', id: dob[0]!.id, method: 'exact', confidence: 1 };
    const conflicting = named.filter((p) => p.dateOfBirth && p.dateOfBirth !== rec.dateOfBirth);
    if (conflicting.length === named.length) return { status: 'unmatched' }; // same name, different person
  }
  if (named.length === 1 && (!rec.nationality || !named[0]!.nationality || named[0]!.nationality === rec.nationality) && !(rec.dateOfBirth && named[0]!.dateOfBirth && rec.dateOfBirth !== named[0]!.dateOfBirth))
    return { status: 'matched', id: named[0]!.id, method: 'exact', confidence: rec.dateOfBirth ? 0.9 : 0.75 };
  return { status: 'ambiguous', candidates: named.map((p) => ({ id: p.id, confidence: 0.5 })) };
}

export function slug(s: string): string { return normaliseName(s).replace(/ /g, '-'); }
