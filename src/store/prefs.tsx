import { createContext, useCallback, useContext, useEffect, useMemo, useState, type ReactNode } from 'react';
import { PreferencesSchema } from '../domain/schemas';
import type { Id, UserPreferences } from '../domain/types';
import { DEFAULT_TZ, isValidTimeZone } from '../engine/timezone';
import { useData } from './data';

export const DASHBOARD_CARDS: { id: string; label: string }[] = [
  { id: 'live', label: 'Live scores' }, { id: 'today', label: "Today's matches" }, { id: 'next-fav', label: 'Favourite team’s next match' },
  { id: 'upcoming', label: 'Upcoming matches' }, { id: 'results', label: 'Recent results' }, { id: 'standings', label: 'Competition standings' },
  { id: 'championship', label: 'Championship probabilities' }, { id: 'predictions', label: 'Predicted winners' }, { id: 'leaders', label: 'Player statistics leaders' },
  { id: 'standouts', label: 'Recent standout performances' }, { id: 'rankings', label: 'World rankings' }, { id: 'intl', label: 'Upcoming international fixtures' },
  { id: 'history', label: 'Rugby history fact' }, { id: 'puzzle', label: 'Daily puzzles' }, { id: 'news', label: 'Rugby news links' },
];

const KEY = 'rugbyhub.prefs.v1';

export function defaultPrefs(nzCompetitions: Id[]): UserPreferences {
  return { version: 1, timeZone: DEFAULT_TZ, favouriteTeams: [], favouritePlayers: [], favouriteMatches: [], competitionIds: nzCompetitions, dashboardCards: DASHBOARD_CARDS.map((c) => ({ id: c.id, enabled: true })), theme: 'system', seasonByCompetition: {} };
}

/** Parse stored prefs; anything invalid falls back to defaults rather than crashing. Adds any new cards at the end. */
export function readPrefs(raw: string | null, fallback: UserPreferences): UserPreferences {
  if (!raw) return fallback;
  try {
    const p = PreferencesSchema.safeParse(JSON.parse(raw));
    if (!p.success) return fallback;
    const known = new Set(p.data.dashboardCards.map((c) => c.id));
    const cards = [...p.data.dashboardCards.filter((c) => DASHBOARD_CARDS.some((d) => d.id === c.id)), ...DASHBOARD_CARDS.filter((d) => !known.has(d.id)).map((d) => ({ id: d.id, enabled: true }))];
    return { ...p.data, dashboardCards: cards, timeZone: isValidTimeZone(p.data.timeZone) ? p.data.timeZone : DEFAULT_TZ };
  } catch { return fallback; }
}

interface Ctx {
  prefs: UserPreferences;
  update: (patch: Partial<UserPreferences>) => void;
  toggleTeam: (id: Id) => void;
  togglePlayer: (id: Id) => void;
  toggleMatch: (id: Id) => void;
  moveCard: (id: string, dir: -1 | 1) => void;
  setCard: (id: string, enabled: boolean) => void;
  reset: () => void;
}
const C = createContext<Ctx | null>(null);

const flip = (xs: Id[], id: Id) => (xs.includes(id) ? xs.filter((x) => x !== id) : [...xs, id]);

export function PrefsProvider({ children }: { children: ReactNode }) {
  const { bundle } = useData();
  const defaults = useMemo(() => defaultPrefs(bundle.competitions.filter((c) => c.nzFocus).map((c) => c.id)), [bundle]);
  const [prefs, setPrefs] = useState<UserPreferences>(() => { try { return readPrefs(localStorage.getItem(KEY), defaults); } catch { return defaults; } });
  useEffect(() => { try { localStorage.setItem(KEY, JSON.stringify(prefs)); } catch { /* storage unavailable: preferences last for this visit only */ } }, [prefs]);
  useEffect(() => {
    const dark = prefs.theme === 'dark' || (prefs.theme === 'system' && matchMedia('(prefers-color-scheme: dark)').matches);
    document.documentElement.dataset.theme = dark ? 'dark' : 'light';
  }, [prefs.theme]);
  const update = useCallback((patch: Partial<UserPreferences>) => setPrefs((p) => ({ ...p, ...patch })), []);
  const value = useMemo<Ctx>(() => ({
    prefs, update,
    toggleTeam: (id) => setPrefs((p) => ({ ...p, favouriteTeams: flip(p.favouriteTeams, id) })),
    togglePlayer: (id) => setPrefs((p) => ({ ...p, favouritePlayers: flip(p.favouritePlayers, id) })),
    toggleMatch: (id) => setPrefs((p) => ({ ...p, favouriteMatches: flip(p.favouriteMatches, id) })),
    moveCard: (id, dir) => setPrefs((p) => {
      const i = p.dashboardCards.findIndex((c) => c.id === id), j = i + dir;
      if (i < 0 || j < 0 || j >= p.dashboardCards.length) return p;
      const next = [...p.dashboardCards]; [next[i], next[j]] = [next[j]!, next[i]!];
      return { ...p, dashboardCards: next };
    }),
    setCard: (id, enabled) => setPrefs((p) => ({ ...p, dashboardCards: p.dashboardCards.map((c) => (c.id === id ? { ...c, enabled } : c)) })),
    reset: () => setPrefs(defaults),
  }), [prefs, update, defaults]);
  return <C.Provider value={value}>{children}</C.Provider>;
}

export function usePrefs(): Ctx {
  const c = useContext(C);
  if (!c) throw new Error('usePrefs outside PrefsProvider');
  return c;
}
