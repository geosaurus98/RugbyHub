import { useMemo, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import type { Match } from '../../domain/types';
import { formatDateLong, localDate, shiftDate } from '../../engine/timezone';
import { useData } from '../../store/data';
import { usePrefs } from '../../store/prefs';
import { competitionSeasons } from '../../store/derive';
import { Card, Empty, MatchRow, Tabs } from '../components';

export default function Scores() {
  const { bundle, d } = useData();
  const { prefs } = usePrefs();
  const [sp, setSp] = useSearchParams();
  const today = localDate(d.now, prefs.timeZone);
  const date = sp.get('date') ?? today;
  const comp = sp.get('comp') ?? '';
  const team = sp.get('team') ?? '';
  const status = sp.get('status') ?? '';
  const season = sp.get('season') ?? '';
  const [mode, setMode] = useState<'day' | 'season'>('day');
  const set = (k: string, v: string) => { const n = new URLSearchParams(sp); if (v) n.set(k, v); else n.delete(k); setSp(n, { replace: true }); };

  const filter = (m: Match) => (!comp || m.competitionId === comp) && (!team || m.homeId === team || m.awayId === team) && (!status || (status === 'upcoming' ? m.status === 'scheduled' : m.status === status)) && (!season || m.seasonId === season);
  const onDay = useMemo(() => bundle.matches.filter((m) => localDate(m.kickoffUtc, prefs.timeZone) === date && filter(m)).sort((a, b) => a.kickoffUtc.localeCompare(b.kickoffUtc)), [bundle, date, comp, team, status, season, prefs.timeZone]); // eslint-disable-line react-hooks/exhaustive-deps
  const seasons = comp ? competitionSeasons(bundle, comp) : bundle.seasons;
  const rounds = useMemo(() => {
    if (!season) return [];
    const by = new Map<string, Match[]>();
    for (const m of bundle.matches.filter((x) => x.seasonId === season && filter(x))) (by.get(String(m.round)) ?? by.set(String(m.round), []).get(String(m.round))!).push(m);
    return [...by.entries()].sort((a, b) => Number(a[0]) - Number(b[0]) || a[0].localeCompare(b[0]));
  }, [bundle, season, comp, team, status]); // eslint-disable-line react-hooks/exhaustive-deps
  const near = useMemo(() => {
    const ds = [...new Set(bundle.matches.filter(filter).map((m) => localDate(m.kickoffUtc, prefs.timeZone)))].sort(); // eslint-disable-line react-hooks/exhaustive-deps
    return { prev: [...ds].reverse().find((x) => x < date), next: ds.find((x) => x > date) };
  }, [bundle, date, comp, team, status, season, prefs.timeZone]); // eslint-disable-line react-hooks/exhaustive-deps

  return (
    <div>
      <h1>Scores &amp; fixtures</h1>
      <p className="muted">Kick-offs are stored in UTC and shown in {prefs.timeZone}. Live scores, delays and last-updated times are shown only when the data source supplies them.</p>
      <div className="filters">
        <label className="field">Competition<select value={comp} onChange={(e) => { set('comp', e.target.value); set('season', ''); }}><option value="">All</option>{bundle.competitions.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}</select></label>
        <label className="field">Season<select value={season} onChange={(e) => set('season', e.target.value)}><option value="">Any</option>{seasons.map((s) => <option key={s.id} value={s.id}>{d.compById.get(s.competitionId)?.short} {s.label}</option>)}</select></label>
        <label className="field">Team<select value={team} onChange={(e) => set('team', e.target.value)}><option value="">All</option>{bundle.teams.map((t) => <option key={t.id} value={t.id}>{t.name}</option>)}</select></label>
        <label className="field">Status<select value={status} onChange={(e) => set('status', e.target.value)}><option value="">All</option><option value="live">Live</option><option value="upcoming">Upcoming</option><option value="finished">Finished</option><option value="postponed">Postponed</option><option value="cancelled">Cancelled</option></select></label>
      </div>
      <Tabs tabs={[{ id: 'day', label: 'By day' }, { id: 'season', label: 'By round' }]} value={mode} onChange={setMode} />
      {mode === 'day' ? (
        <>
          <div className="row" style={{ marginBottom: 12 }}>
            <button onClick={() => set('date', shiftDate(date, -1))} aria-label="Previous day">←</button>
            <input type="date" value={date} onChange={(e) => e.target.value && set('date', e.target.value)} aria-label="Date" />
            <button onClick={() => set('date', shiftDate(date, 1))} aria-label="Next day">→</button>
            <button onClick={() => set('date', '')}>Today</button>
            {near.prev && <button onClick={() => set('date', near.prev!)}>Previous match day</button>}
            {near.next && <button onClick={() => set('date', near.next!)}>Next match day</button>}
          </div>
          <Card title={formatDateLong(date)} right={<span className="meta">{onDay.length} match{onDay.length === 1 ? '' : 'es'}</span>}>
            {onDay.length ? onDay.map((m) => <MatchRow key={m.id} m={m} showComp />) : <Empty>No matches on this day for these filters. Use “Previous/Next match day”.</Empty>}
          </Card>
        </>
      ) : !season ? <Empty>Choose a season above to browse by round.</Empty> : rounds.length ? rounds.map(([r, ms]) => <Card key={r} title={`Round ${r}`}>{ms.map((m) => <MatchRow key={m.id} m={m} showDate />)}</Card>) : <Empty>No matches for these filters.</Empty>}
    </div>
  );
}
