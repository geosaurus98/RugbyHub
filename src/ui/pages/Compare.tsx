import { useMemo, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import type { Id } from '../../domain/types';
import { aggregatePlayer, allMetrics, per80, percentile, PLAYER_STAT_KEYS, type PlayerStatKey } from '../../engine/metrics';
import { RANKINGS, ROLE_OF, rankRole } from '../../engine/rankings';
import { eloTimeline, playerRowsForSeason, seasonsWithPlayerStats, standingsFor } from '../../store/derive';
import { useData } from '../../store/data';
import { age, formOf, isFinished, num, pct, resultFor } from '../helpers';
import { Card, Empty, Tabs } from '../components';
import { Radar, colour } from '../charts';

type Tab = 'players' | 'teams';
const AXES: { key: PlayerStatKey; label: string }[] = [{ key: 'tackles', label: 'Tackles' }, { key: 'carries', label: 'Carries' }, { key: 'metresGained', label: 'Metres' }, { key: 'lineBreaks', label: 'Line breaks' }, { key: 'tries', label: 'Tries' }, { key: 'turnoversWon', label: 'Turnovers' }];

export default function Compare() {
  const [tab, setTab] = useState<Tab>('players');
  return <div><h1>Compare</h1><Tabs<Tab> tabs={[{ id: 'players', label: 'Players' }, { id: 'teams', label: 'Teams' }]} value={tab} onChange={setTab} />{tab === 'players' ? <PlayerCompare /> : <TeamCompare />}</div>;
}

function PlayerCompare() {
  const { bundle, d } = useData();
  const [sp] = useSearchParams();
  const seasons = seasonsWithPlayerStats(bundle);
  const [seasonId, setSeasonId] = useState(seasons[0]?.id ?? '');
  const [minMin, setMinMin] = useState(160);
  const [sel, setSel] = useState<Id[]>(() => [sp.get('p'), ...bundle.players.slice(0, 2).map((p) => p.id)].filter((x): x is string => !!x).slice(0, 2));
  const [mode, setMode] = useState<'match' | 'per80' | 'total'>('per80');
  const rows = useMemo(() => (seasonId ? playerRowsForSeason(bundle, seasonId) : []), [bundle, seasonId]);
  if (!seasons.length) return <Empty>No player statistics in this dataset.</Empty>;
  const players = sel.map((id) => bundle.players.find((p) => p.id === id)).filter(Boolean) as typeof bundle.players;
  const perc = (pid: Id, key: PlayerStatKey) => {
    const p = bundle.players.find((x) => x.id === pid)!;
    const peers = bundle.players.filter((x) => ROLE_OF[x.position] === ROLE_OF[p.position]);
    const tot = (x: Id) => aggregatePlayer(x, rows);
    const pop = peers.filter((x) => (tot(x.id).minutes ?? 0) >= minMin).map((x) => per80(tot(x.id), key)).filter((v): v is number => v !== undefined);
    const v = per80(tot(pid), key);
    return v === undefined || (tot(pid).minutes ?? 0) < minMin ? undefined : percentile(v, pop);
  };
  const roles = new Set(players.map((p) => ROLE_OF[p.position]));
  void RANKINGS; void rankRole;
  return (
    <div className="grid">
      <div className="filters">
        {[0, 1, 2, 3].map((i) => <label key={i} className="field">Player {i + 1}<select value={sel[i] ?? ''} onChange={(e) => setSel((s) => { const n = [...s]; if (e.target.value) n[i] = e.target.value; else n.splice(i, 1); return n.filter(Boolean); })}><option value="">{i < 2 ? 'Choose…' : 'None'}</option>{bundle.players.map((p) => <option key={p.id} value={p.id}>{p.name} ({p.position})</option>)}</select></label>)}
        <label className="field">Season<select value={seasonId} onChange={(e) => setSeasonId(e.target.value)}>{seasons.map((s) => <option key={s.id} value={s.id}>{d.compById.get(s.competitionId)?.short} {s.label}</option>)}</select></label>
        <label className="field">Min. minutes<input type="number" min={0} step={40} value={minMin} onChange={(e) => setMinMin(Math.max(0, Number(e.target.value) || 0))} style={{ width: 80 }} /></label>
        <label className="field">Measure<select value={mode} onChange={(e) => setMode(e.target.value as typeof mode)}><option value="per80">Per 80</option><option value="match">Per match</option><option value="total">Total</option></select></label>
      </div>
      {players.length < 2 ? <Empty>Choose at least two players.</Empty> : (
        <>
          <Card title="Radar — position-relative percentiles">
            <Radar title="Player comparison radar" axes={AXES.map((a) => a.label)} series={players.map((p, i) => ({ name: p.name, colour: colour(i), values: AXES.map((a) => perc(p.id, a.key)) }))} />
            <p className="meta">{roles.size > 1 ? 'These players have different roles; each is ranked against his own role group, so a 90 for a prop and a 90 for a wing are not the same kind of output. ' : 'Percentiles among same-role players with at least the minimum minutes. '}Axes without enough data are plotted at the centre and shown as “—” in the table.</p>
          </Card>
          <Card title="Side by side">
            <div className="table-wrap"><table><thead><tr><th className="l">Statistic</th>{players.map((p) => <th key={p.id}>{p.name}</th>)}</tr></thead>
              <tbody>
                <tr><td className="l">Age</td>{players.map((p) => <td key={p.id}>{age(p.dateOfBirth, d.now) ?? '—'}</td>)}</tr>
                <tr><td className="l">Minutes</td>{players.map((p) => <td key={p.id}>{aggregatePlayer(p.id, rows).minutes ?? '—'}</td>)}</tr>
                {PLAYER_STAT_KEYS.filter((k) => players.some((p) => aggregatePlayer(p.id, rows).totals[k])).map((k) => <tr key={k}><td className="l">{k}</td>{players.map((p) => { const t = aggregatePlayer(p.id, rows), x = t.totals[k]; const v = !x ? undefined : mode === 'total' ? x.sum : mode === 'match' ? x.sum / x.matches : per80(t, k); return <td key={p.id}>{v === undefined ? <span className="muted">n/a</span> : mode === 'total' ? v : num(v, 2)}</td>; })}</tr>)}
              </tbody></table></div>
          </Card>
          <div className="banner info"><b>Eras and coverage.</b> Player statistics exist only for the seasons listed in the season picker. Historical-versus-contemporary comparison is possible only if you ingest older player data; the rules of the game, tracking technology and what counts as a “carry” or “tackle” have changed over time, so such comparisons must be read with caution. Age-adjusted comparison is not offered: it needs multi-season data per player.</div>
        </>
      )}
    </div>
  );
}

function TeamCompare() {
  const { bundle, d } = useData();
  const clubs = bundle.teams.filter((t) => bundle.matches.some((m) => m.homeId === t.id || m.awayId === t.id));
  const [a, setA] = useState(clubs[0]?.id ?? ''), [b, setB] = useState(clubs[1]?.id ?? '');
  const seasonOf = (id: Id) => [...bundle.seasons].filter((s) => bundle.matches.some((m) => m.seasonId === s.id && (m.homeId === id || m.awayId === id))).sort((x, y) => y.startDate.localeCompare(x.startDate)).find((s) => !s.complete) ?? [...bundle.seasons].filter((s) => bundle.matches.some((m) => m.seasonId === s.id && (m.homeId === id || m.awayId === id))).sort((x, y) => y.startDate.localeCompare(x.startDate))[0];
  const sa = seasonOf(a), sb = seasonOf(b);
  const same = sa && sb && sa.id === sb.id;
  if (!sa || !sb) return <Empty>No teams with matches.</Empty>;
  const profile = (id: Id, season: typeof sa) => {
    const ms = bundle.matches.filter((m) => m.seasonId === season.id);
    const fin = ms.filter((m) => isFinished(m) && (m.homeId === id || m.awayId === id));
    const pf = (m: typeof fin[number]) => (m.homeId === id ? m.score!.home : m.score!.away), pa = (m: typeof fin[number]) => (m.homeId === id ? m.score!.away : m.score!.home);
    const mean = (xs: number[]) => (xs.length ? xs.reduce((s, x) => s + x, 0) / xs.length : undefined);
    const mt = allMetrics(id, ms, bundle.teamStats);
    const hm = fin.filter((m) => m.homeId === id), am = fin.filter((m) => m.awayId === id);
    const setp = [mt.scrumSuccess?.value, mt.lineoutSuccess?.value].filter((v): v is number => v !== undefined);
    const f5 = formOf(id, ms, 5);
    return {
      attack: mean(fin.map(pf)), defence: mean(fin.map(pa)), setPiece: setp.length ? mean(setp) : undefined, discipline: mt.penaltiesConcededPerMatch?.value,
      form: f5.length ? f5.filter((x) => x.r === 'W').length / f5.length : undefined, home: hm.length ? hm.filter((m) => resultFor(id, m) === 'W').length / hm.length : undefined,
      away: am.length ? am.filter((m) => resultFor(id, m) === 'W').length / am.length : undefined, elo: eloTimeline(bundle, season.competitionId).ratings.get(id), mt,
    };
  };
  const pa = profile(a, sa), pb = profile(b, sb);
  // Percentile among teams of the same season (only meaningful when both teams share a season).
  const field = (key: keyof ReturnType<typeof profile>, id: Id) => { const season = id === a ? sa : sb; const ids = [...new Set(bundle.matches.filter((m) => m.seasonId === season.id).flatMap((m) => [m.homeId, m.awayId]))]; const pop = ids.map((x) => profile(x, season)[key] as number | undefined).filter((v): v is number => v !== undefined); return pop; };
  const pc = (key: 'attack' | 'defence' | 'setPiece' | 'discipline' | 'form' | 'home' | 'away' | 'elo', id: Id, lowerBetter = false) => { const v = (id === a ? pa : pb)[key]; if (v === undefined) return undefined; const p = percentile(v, field(key, id)); return p === undefined ? undefined : lowerBetter ? 100 - p : p; };
  const axes: [string, 'attack' | 'defence' | 'setPiece' | 'discipline' | 'form' | 'home' | 'away' | 'elo', boolean][] = [['Attack', 'attack', false], ['Defence', 'defence', true], ['Set piece', 'setPiece', false], ['Discipline', 'discipline', true], ['Form', 'form', false], ['Home', 'home', false], ['Away', 'away', false], ['Strength (Elo)', 'elo', false]];
  const rows = (id: Id) => standingsFor(bundle, id === a ? sa : sb).find((r) => r.teamId === id);
  return (
    <div className="grid">
      <div className="filters"><label className="field">Team A<select value={a} onChange={(e) => setA(e.target.value)}>{clubs.map((t) => <option key={t.id} value={t.id}>{t.name}</option>)}</select></label><label className="field">Team B<select value={b} onChange={(e) => setB(e.target.value)}>{clubs.map((t) => <option key={t.id} value={t.id}>{t.name}</option>)}</select></label></div>
      {!same && <div className="banner"><b>Different competitions or seasons.</b> {d.compById.get(sa.competitionId)?.short} {sa.label} and {d.compById.get(sb.competitionId)?.short} {sb.label} have different opposition quality, rules and data coverage. Percentiles below are relative to each team’s <i>own</i> competition and must not be read as a direct strength comparison. Internal Elo ratings are on separate scales.</div>}
      <Card title="Profile (percentile within own competition-season; higher is better)">
        <Radar title="Team comparison radar" axes={axes.map((x) => x[0])} series={[{ name: d.teamById.get(a)?.name ?? '', values: axes.map(([, k, lo]) => pc(k, a, lo)) }, { name: d.teamById.get(b)?.name ?? '', values: axes.map(([, k, lo]) => pc(k, b, lo)) }]} />
        <p className="meta">Defence and discipline are inverted (fewer points / penalties conceded = higher). Set piece averages scrum and lineout success and is blank where not supplied. Squad experience is not compared: no reliable caps data is ingested.</p>
      </Card>
      <Card title="Numbers">
        <table><thead><tr><th className="l"></th><th>{d.teamById.get(a)?.short}</th><th>{d.teamById.get(b)?.short}</th></tr></thead><tbody>
          <tr><td className="l">Position (calculated)</td><td>{rows(a)?.rank ?? '—'}</td><td>{rows(b)?.rank ?? '—'}</td></tr>
          <tr><td className="l">Points for per match</td><td>{num(pa.attack)}</td><td>{num(pb.attack)}</td></tr><tr><td className="l">Points against per match</td><td>{num(pa.defence)}</td><td>{num(pb.defence)}</td></tr>
          <tr><td className="l">Set piece (avg success %)</td><td>{num(pa.setPiece, 0)}</td><td>{num(pb.setPiece, 0)}</td></tr><tr><td className="l">Penalties conceded / match</td><td>{num(pa.discipline)}</td><td>{num(pb.discipline)}</td></tr>
          <tr><td className="l">Last-5 win rate</td><td>{pct(pa.form)}</td><td>{pct(pb.form)}</td></tr><tr><td className="l">Home / away win rate</td><td>{pct(pa.home)} / {pct(pa.away)}</td><td>{pct(pb.home)} / {pct(pb.away)}</td></tr>
          <tr><td className="l">Elo (internal)</td><td>{num(pa.elo, 0)}</td><td>{num(pb.elo, 0)}</td></tr>
        </tbody></table>
      </Card>
    </div>
  );
}
