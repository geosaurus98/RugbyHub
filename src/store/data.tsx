import { createContext, useContext, useEffect, useMemo, useState, type ReactNode } from 'react';
import type { Competition, DataBundle, Id, Match, Season, Team } from '../domain/types';

export interface Derived {
  teamById: Map<Id, Team>;
  compById: Map<Id, Competition>;
  seasonById: Map<Id, Season>;
  matchById: Map<Id, Match>;
  now: string;
}
interface Ctx { bundle: DataBundle; d: Derived }
const C = createContext<Ctx | null>(null);

/**
 * Loads the bundle named by `data/manifest.json` (real, locally ingested data or the labelled synthetic demo).
 * The synthetic demo's clock is frozen at its `asOf`; real data uses the browser clock.
 */
async function load(): Promise<DataBundle> {
  const json = async <T,>(p: string): Promise<T> => {
    const r = await fetch(new URL(p, document.baseURI), { cache: 'no-cache' });
    if (!r.ok) throw new Error(`${p}: HTTP ${r.status}`);
    return (await r.json()) as T;
  };
  // data/manifest.json says which bundle is active; `npm run ingest` points it at ingested data, `npm run data:demo` at the demo.
  const manifest = await json<{ bundle: string }>('data/manifest.json').catch(() => ({ bundle: 'data/demo.json' }));
  return json<DataBundle>(manifest.bundle);
}

export function DataProvider({ children }: { children: ReactNode }) {
  const [state, setState] = useState<{ bundle?: DataBundle; error?: string }>({});
  useEffect(() => { load().then((bundle) => setState({ bundle }), (e: Error) => setState({ error: e.message })); }, []);
  const ctx = useMemo<Ctx | undefined>(() => {
    const b = state.bundle;
    if (!b) return undefined;
    return { bundle: b, d: { teamById: new Map(b.teams.map((t) => [t.id, t])), compById: new Map(b.competitions.map((c) => [c.id, c])), seasonById: new Map(b.seasons.map((s) => [s.id, s])), matchById: new Map(b.matches.map((m) => [m.id, m])), now: b.synthetic ? b.asOf : new Date().toISOString() } };
  }, [state.bundle]);
  if (state.error) return <div className="boot"><h1>RugbyHub couldn’t load its data</h1><p>{state.error}</p><p>Run <code>npm run data:demo</code> (synthetic demo) or <code>npm run ingest</code> (real data), then reload.</p></div>;
  if (!ctx) return <div className="boot" role="status">Loading RugbyHub…</div>;
  return <C.Provider value={ctx}>{children}</C.Provider>;
}

export function useData(): Ctx {
  const c = useContext(C);
  if (!c) throw new Error('useData outside DataProvider');
  return c;
}
