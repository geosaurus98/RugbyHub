import { useMemo, useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import type { Id, Match } from '../../domain/types';
import { METRICS, allMetrics } from '../../engine/metrics';
import { computeStandings } from '../../engine/standings';
import { eloTimeline, fittedModel, headlineModelId, competitionSeasons, standingsFor } from '../../store/derive';
import { useData } from '../../store/data';
import { usePrefs } from '../../store/prefs';
import { age, formOf, headToHead, isFinished, num, pct, resultFor, teamMatches } from '../helpers';
import { Card, Empty, FormBadges, MatchRow, Star, Tabs, TeamDot, TeamLink } from '../components';
import { LineChart, colour } from '../charts';

type Tab = 'overview' | 'seasons' | 'ratings' | 'h2h' | 'squad' | 'compare' | 'metrics';

export default function TeamPage() {
  const { id: raw = '' } = useParams();
  const id = decodeURIComponent(raw);
  const { bundle, d } = useData();
  const { prefs, toggleTeam } = usePrefs();
  const [tab, setTab] = useState<Tab>('overview');
  const team = d.teamById.get(id);
  const ms = useMemo(() => teamMatches(id, bundle.matches), [bundle, id]);
  if (!team) return <Empty>Team not found.</Empty>;
  const compIds = [...new Set(ms.map((m) => m.competitionId))];
  return (
    <div>
      <div className="spread"><h1 className="row"><TeamDot team={team} />{team.name}</h1><Star on={prefs.favouriteTeams.includes(id)} onClick={() => toggleTeam(id)} label={team.name} /></div>
      <p className="muted">{team.kind} team · {compIds.map((c) => d.compById.get(c)?.name).join(', ') || 'no matches in dataset'}{team.coach ? ` · Coach: ${team.coach.name}${team.coach.verified ? '' : ' (unverified)'}` : ' · Coach: not available'}</p>
      <Tabs<Tab> tabs={[{ id: 'overview', label: 'Overview' }, { id: 'seasons', label: 'Season records' }, { id: 'ratings', label: 'Strength ratings' }, { id: 'h2h', label: 'Head-to-head' }, { id: 'compare', label: 'Compare seasons' }, { id: 'squad', label: 'Squad' }, { id: 'metrics', label: 'Analytics' }]} value={tab} onChange={setTab} />
      {tab === 'overview' && <Overview id={id} ms={ms} />}
      {tab === 'seasons' && <SeasonRecords id={id} />}
      {tab === 'ratings' && <Ratings id={id} compIds={compIds} />}
      {tab === 'h2h' && <H2H id={id} ms={ms} />}
      {tab === 'compare' && <CompareSeasons id={id} ms={ms} />}
      {tab === 'squad' && <Squad id={id} />}
      {tab === 'metrics' && <Metrics id={id} ms={ms} />}
    </div>
  );
}

function Overview({ id, ms }: { id: Id; ms: Match[] }) {
  const { bundle, d } = useData();
  const cur = [...ms].reverse().find((m) => m.status !== 'scheduled') ?? ms.at(-1);
  const season = cur ? d.seasonById.get(cur.seasonId) : undefined;
  const row = season ? standingsFor(bundle, season).find((r) => r.teamId === id) : undefined;
  const next = ms.find((m) => m.status === 'scheduled' || m.status === 'live');
  const finished = ms.filter(isFinished);
  const f10 = formOf(id, ms, 10);
  const elo = cur ? eloTimeline(bundle, cur.competitionId).ratings.get(id) : undefined;
  const nextPred = next ? fittedModel(bundle, next.competitionId, headlineModelId(bundle, next.competitionId), d.now).predict({ matchId: next.id, homeId: next.homeId, awayId: next.awayId, competitionId: next.competitionId, kickoffUtc: next.kickoffUtc, neutral: next.neutral }, d.now) : undefined;
  const win = finished.length ? finished.filter((m) => resultFor(id, m) === 'W').length / finished.length : undefined;
  const home = finished.filter((m) => m.homeId === id), away = finished.filter((m) => m.awayId === id);
  const rec = (xs: Match[]) => `${xs.filter((m) => resultFor(id, m) === 'W').length}-${xs.filter((m) => resultFor(id, m) === 'D').length}-${xs.filter((m) => resultFor(id, m) === 'L').length}`;
  const pf = finished.map((m) => (m.homeId === id ? m.score!.home : m.score!.away)), pa = finished.map((m) => (m.homeId === id ? m.score!.away : m.score!.home));
  const avg = (xs: number[]) => (xs.length ? xs.reduce((a, b) => a + b, 0) / xs.length : undefined);
  const triesFor = finished.filter((m) => m.scoring?.home.tries !== undefined).map((m) => (m.homeId === id ? m.scoring!.home.tries! : m.scoring!.away.tries!));
  const nextHome = next && next.homeId === id;
  return (
    <div className="grid">
      <div className="grid cols-3">
        <Card title="Current standing">{row ? <div className="kpi"><b>{row.rank}{['th', 'st', 'nd', 'rd'][row.rank % 10 > 3 || [11, 12, 13].includes(row.rank % 100) ? 0 : row.rank % 10]}</b><span>{row.points} pts · {row.won}-{row.drawn}-{row.lost}</span><span className="meta">{season ? d.compById.get(season.competitionId)?.short : ''} {season?.label} · calculated</span></div> : <Empty>No standings.</Empty>}</Card>
        <Card title="Strength (internal Elo)"><div className="kpi"><b>{num(elo, 0)}</b><span className="meta">RugbyHub Elo for the competition; not an official ranking</span></div></Card>
        <Card title="Recent form"><FormBadges results={f10.slice(-10).map((x) => x.r)} /><p className="meta">Last {f10.length}: {pct(f10.length ? f10.filter((x) => x.r === 'W').length / f10.length : undefined)} wins</p></Card>
      </div>
      <div className="grid cols-2">
        <Card title="Next match">{next ? <><MatchRow m={next} showDate showComp />{nextPred && <p>Win probability: <b>{pct(nextHome ? nextPred.pHome : nextPred.pAway)}</b> (draw {pct(nextPred.pDraw, 1)}) — statistical estimate.</p>}</> : <Empty>No upcoming fixtures in this dataset.</Empty>}</Card>
        <Card title="Records (all competitions in dataset)">
          <table><tbody>
            <tr><td className="l">Played</td><td>{finished.length}</td></tr><tr><td className="l">Win %</td><td>{pct(win, 1)}</td></tr>
            <tr><td className="l">Home W-D-L</td><td>{rec(home)}</td></tr><tr><td className="l">Away W-D-L</td><td>{rec(away)}</td></tr>
            <tr><td className="l">Points for / against per match</td><td>{num(avg(pf))} / {num(avg(pa))}</td></tr>
            <tr><td className="l">Tries per match</td><td>{num(avg(triesFor))}{triesFor.length < finished.length ? ` (${triesFor.length}/${finished.length} matches with try data)` : ''}</td></tr>
          </tbody></table>
        </Card>
      </div>
      <Card title="Fixtures & results">{ms.slice(-12).reverse().map((m) => <MatchRow key={m.id} m={m} showDate />)}</Card>
      <Card title="Championship history"><Empty>No champions recorded for this team in the dataset. Titles need an ingested honours list (planned: HistoricalRecord import).</Empty></Card>
    </div>
  );
}

function SeasonRecords({ id }: { id: Id }) {
  const { bundle, d } = useData();
  const rows = bundle.seasons.filter((s) => bundle.matches.some((m) => m.seasonId === s.id && (m.homeId === id || m.awayId === id))).sort((a, b) => b.startDate.localeCompare(a.startDate)).map((s) => {
    const r = standingsFor(bundle, s).find((x) => x.teamId === id);
    const ms = bundle.matches.filter((m) => m.seasonId === s.id && isFinished(m) && (m.homeId === id || m.awayId === id));
    const hw = ms.filter((m) => m.homeId === id && resultFor(id, m) === 'W').length, aw = ms.filter((m) => m.awayId === id && resultFor(id, m) === 'W').length;
    return { s, r, hw, aw, hp: ms.filter((m) => m.homeId === id).length, ap: ms.filter((m) => m.awayId === id).length };
  });
  return (
    <Card title="Historical season records (calculated from results)">
      <div className="table-wrap"><table><thead><tr><th className="l">Season</th><th>Rank</th><th>P</th><th>W</th><th>D</th><th>L</th><th>Win %</th><th>PF</th><th>PA</th><th>Home W%</th><th>Away W%</th><th>Pts</th></tr></thead>
        <tbody>{rows.map(({ s, r, hw, aw, hp, ap }) => <tr key={s.id}><td className="l">{d.compById.get(s.competitionId)?.short} {s.label}{!s.complete && ' (in progress)'}</td><td>{r?.rank ?? '—'}</td><td>{r?.played}</td><td>{r?.won}</td><td>{r?.drawn}</td><td>{r?.lost}</td><td>{r ? pct(r.won / (r.played || 1)) : '—'}</td><td>{r?.pointsFor}</td><td>{r?.pointsAgainst}</td><td>{pct(hp ? hw / hp : undefined)}</td><td>{pct(ap ? aw / ap : undefined)}</td><td>{r?.points}</td></tr>)}</tbody></table></div>
    </Card>
  );
}

function Ratings({ id, compIds }: { id: Id; compIds: Id[] }) {
  const { bundle, d } = useData();
  const series = compIds.map((c, i) => {
    const h = eloTimeline(bundle, c).history.filter((x) => x.teamId === id);
    return { name: d.compById.get(c)?.short ?? c, colour: colour(i), points: h.map((x) => ({ x: Date.parse(x.date) / 86_400_000, y: x.elo })) };
  });
  const all = series.flatMap((s) => s.points.map((p) => p.x));
  const ticks = all.length ? [Math.min(...all), Math.max(...all)].map((x) => ({ x, label: new Date(x * 86_400_000).toISOString().slice(0, 7) })) : [];
  return (
    <div className="grid">
      <Card title="Historical Elo rating (internal)"><LineChart title="Elo rating over time" series={series} xTicks={ticks} />
        <p className="meta">Calculated by RugbyHub from results with parameters tuned on this dataset (see Methodology). Ratings from different competitions are on separate scales and must not be compared with each other. Official World Rugby rankings are kept separate on the Rankings page.</p></Card>
    </div>
  );
}

function H2H({ id, ms }: { id: Id; ms: Match[] }) {
  const { bundle } = useData();
  const opps = [...new Set(ms.map((m) => (m.homeId === id ? m.awayId : m.homeId)))];
  const [opp, setOpp] = useState(opps[0] ?? '');
  const h = opp ? headToHead(id, opp, bundle.matches) : undefined;
  return (
    <Card title="Head-to-head" right={<select value={opp} onChange={(e) => setOpp(e.target.value)} aria-label="Opponent">{opps.map((o) => <option key={o} value={o}>{bundle.teams.find((t) => t.id === o)?.name}</option>)}</select>}>
      {h && h.matches.length ? <><p><b>{h.aw}</b> wins · {h.d} draws · <b>{h.bw}</b> losses · points {h.pa}–{h.pb} over {h.matches.length} matches</p>{h.matches.map((m) => <MatchRow key={m.id} m={m} showDate />)}</> : <Empty>No meetings.</Empty>}
    </Card>
  );
}

function CompareSeasons({ id, ms }: { id: Id; ms: Match[] }) {
  const { bundle, d } = useData();
  const seasons = [...new Set(ms.map((m) => m.seasonId))].map((s) => d.seasonById.get(s)!).sort((a, b) => b.startDate.localeCompare(a.startDate));
  const [a, setA] = useState(seasons[0]?.id ?? ''), [b, setB] = useState(seasons[1]?.id ?? seasons[0]?.id ?? '');
  const line = (sid: Id, name: string, i: number) => {
    let cum = 0, n = 0;
    return { name, colour: colour(i), points: ms.filter((m) => m.seasonId === sid && isFinished(m)).map((m) => { n++; const mine = m.homeId === id ? m.score!.home - m.score!.away : m.score!.away - m.score!.home; cum += mine; return { x: n, y: cum }; }) };
  };
  void bundle;
  return (
    <Card title="Cumulative points difference by match" right={<span className="row"><select value={a} onChange={(e) => setA(e.target.value)} aria-label="Season A">{seasons.map((s) => <option key={s.id} value={s.id}>{s.label}</option>)}</select><select value={b} onChange={(e) => setB(e.target.value)} aria-label="Season B">{seasons.map((s) => <option key={s.id} value={s.id}>{s.label}</option>)}</select></span>}>
      <LineChart title="Cumulative points difference" series={[line(a, `${d.seasonById.get(a)?.label}`, 0), line(b, `${d.seasonById.get(b)?.label}`, 1)]} xLabel="match #" yFormat={(v) => v.toFixed(0)} />
      <p className="meta">Seasons may have different lengths and opposition; compare shapes, not just endpoints.</p>
    </Card>
  );
}

function Squad({ id }: { id: Id }) {
  const { bundle, d } = useData();
  const sq = bundle.squads.find((s) => s.teamId === id);
  const ps = sq ? sq.playerIds.map((pid) => bundle.players.find((p) => p.id === pid)!).filter(Boolean) : [];
  return (
    <Card title="Current squad">
      {ps.length ? <div className="table-wrap"><table><thead><tr><th className="l">Player</th><th>Position</th><th>Age</th><th>Height</th><th>Weight</th></tr></thead><tbody>{ps.map((p) => <tr key={p.id}><td className="l"><Link to={`/players/${encodeURIComponent(p.id)}`}>{p.name}</Link></td><td>{p.position}</td><td>{age(p.dateOfBirth, d.now) ?? '—'}</td><td>{p.heightCm ? `${p.heightCm} cm` : '—'}</td><td>{p.weightKg ? `${p.weightKg} kg` : '—'}</td></tr>)}</tbody></table></div> : <Empty>No squad ingested for this team.</Empty>}
      <p className="meta">Squad changes between seasons need historical squad snapshots; only the current squad is stored.</p>
    </Card>
  );
}

function Metrics({ id, ms }: { id: Id; ms: Match[] }) {
  const { bundle, d } = useData();
  const seasons = [...new Set(ms.map((m) => m.seasonId))].map((s) => d.seasonById.get(s)!).sort((a, b) => b.startDate.localeCompare(a.startDate));
  const [sid, setSid] = useState(seasons[0]?.id ?? '');
  const res = allMetrics(id, ms.filter((m) => m.seasonId === sid), bundle.teamStats);
  void competitionSeasons; void computeStandings;
  return (
    <Card title="Advanced metrics" right={<select value={sid} onChange={(e) => setSid(e.target.value)} aria-label="Season">{seasons.map((s) => <option key={s.id} value={s.id}>{s.label}</option>)}</select>}>
      <div className="table-wrap"><table><thead><tr><th className="l">Metric</th><th>Value</th><th>Matches with data</th><th className="l">Requires</th></tr></thead>
        <tbody>{METRICS.map((m) => { const r = res[m.id]!; return <tr key={m.id}><td className="l" title={m.definition}>{m.label}</td><td>{r.value === undefined ? <span className="muted">unavailable</span> : `${num(r.value, 2)}${m.unit === '%' ? '%' : ''}`}</td><td>{r.used}/{r.total}</td><td className="l meta">{m.requires.join(', ')}</td></tr>; })}</tbody></table></div>
      <p className="meta">Metrics are computed only from matches where every required input exists; otherwise they read “unavailable”, never zero. Definitions and limitations: <Link to="/about#metrics">Methodology</Link>.</p>
    </Card>
  );
}
