import { useEffect, useMemo, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import type { Id, Season } from '../domain/types';
import { competitionSeasons, currentSeason } from '../store/derive';
import { useData } from '../store/data';
import { usePrefs } from '../store/prefs';

/** Competition + season selection, persisted in the URL and remembered per competition in preferences. */
export function useCompSeason(): { compId: Id; season: Season | undefined; seasons: Season[]; setComp: (id: Id) => void; setSeason: (id: Id) => void } {
  const { bundle } = useData();
  const { prefs, update } = usePrefs();
  const [sp, setSp] = useSearchParams();
  const pool = bundle.competitions.filter((c) => prefs.competitionIds.includes(c.id) || sp.get('comp') === c.id);
  const compId = sp.get('comp') ?? pool[0]?.id ?? bundle.competitions[0]?.id ?? '';
  const seasons = useMemo(() => competitionSeasons(bundle, compId), [bundle, compId]);
  const wanted = sp.get('season') ?? prefs.seasonByCompetition[compId];
  const season = seasons.find((s) => s.id === wanted) ?? currentSeason(bundle, compId);
  return {
    compId, season, seasons,
    setComp: (id) => { const n = new URLSearchParams(sp); n.set('comp', id); n.delete('season'); setSp(n, { replace: true }); },
    setSeason: (id) => { const n = new URLSearchParams(sp); n.set('season', id); setSp(n, { replace: true }); update({ seasonByCompetition: { ...prefs.seasonByCompetition, [compId]: id } }); },
  };
}

export function useDebounced<T>(v: T, ms = 200): T {
  const [x, setX] = useState(v);
  useEffect(() => { const t = setTimeout(() => setX(v), ms); return () => clearTimeout(t); }, [v, ms]);
  return x;
}
