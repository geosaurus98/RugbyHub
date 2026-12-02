import { useMemo, useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import type { Id } from '../../domain/types';
import { aggregatePlayer, per80, PLAYER_STAT_KEYS, type PlayerStatKey } from '../../engine/metrics';
import { RANKINGS, ROLE_OF, rankRole } from '../../engine/rankings';
import { playerRowsForSeason, seasonsWithPlayerStats } from '../../store/derive';
import { useData } from '../../store/data';
import { usePrefs } from '../../store/prefs';
import { age, num } from '../helpers';
import { Card, CoveragePill, Empty, Star, TeamLink } from '../components';
import { LineChart, Radar } from '../charts';

const LABEL: Record<string, string> = { tries: 'Tries', points: 'Points', tackles: 'Tackles', tacklesMissed: 'Missed tackles', carries: 'Carries', metresGained: 'Metres', turnoversWon: 'Turnovers won', offloads: 'Offloads', lineBreaks: 'Line breaks', defendersBeaten: 'Defenders beaten', penaltiesConceded: 'Penalties conceded', yellowCards: 'Yellow cards', redCards: 'Red cards', lineoutsWon: 'Lineouts won', conversionsMade: 'Conversions', conversionsAttempted: 'Conv. attempts', penaltyGoalsMade: 'Penalty goals', penaltyGoalsAttempted: 'Pen. attempts' };
const MILESTONES: Partial<Record<PlayerStatKey, number[]>> = { tries: [10, 25, 50, 100], points: [100, 250, 500, 1000], tackles: [100, 250, 500, 1000], metresGained: [500, 1000, 2500, 5000] };

export default function PlayerPage() {
  const { id: raw = '' } = useParams();
  const id = decodeURIComponent(raw);
  const { bundle, d } = useData();
  const { prefs, togglePlayer } = usePrefs();
  const seasons = seasonsWithPlayerStats(bundle);
  const [seasonId, setSeasonId] = useState(seasons[0]?.id ?? '');
  const [trend, setTrend] = useState<PlayerStatKey>('metresGained');
  const p = bundle.players.find((x) => x.id === id);
  const rows = useMemo(() => (seasonId ? playerRowsForSeason(bundle, seasonId) : []), [bundle, seasonId]);
  if (!p) return <Empty>Player not found.</Empty>;
  const mine = rows.filter((r) => r.playerId === id).sort((a, b) => (d.matchById.get(a.matchId)?.kickoffUtc ?? '').localeCompare(d.matchById.get(b.matchId)?.kickoffUtc ?? ''));
  const t = aggregatePlayer(id, rows);
  const allT = aggregatePlayer(id, bundle.playerStats);
  const spec = RANKINGS.find((r) => r.role === ROLE_OF[p.position])!;
  const ranked = rankRole(spec, bundle.players, rows, 160);
  const me = ranked.find((r) => r.playerId === id);
  const squadTeam = bundle.squads.find((s) => s.playerIds.includes(id))?.teamId;
  const starts = mine.filter((r) => r.started).length;
  const season = d.seasonById.get(seasonId);
  const trendPts = mine.map((r, i) => ({ x: i + 1, y: r[trend] as number | undefined }));
  const peers = ranked.filter((r) => r.score !== undefined).map((r) => ({ age: age(bundle.players.find((x) => x.id === r.playerId)?.dateOfBirth, d.now), score: r.score!, me: r.playerId === id }));
  return (
    <div>
      <div className="spread"><h1>{p.name}</h1><Star on={prefs.favouritePlayers.includes(id)} onClick={() => togglePlayer(id)} label={p.name} /></div>
      <p className="muted">{p.position} · {squadTeam ? <TeamLink id={squadTeam} /> : 'no current team'} · {p.nationality ?? 'nationality n/a'} · age {age(p.dateOfBirth, d.now) ?? 'n/a'} · {p.heightCm ? `${p.heightCm} cm` : 'height n/a'} · {p.weightKg ? `${p.weightKg} kg` : 'weight n/a'} · Test caps: {p.testCaps ?? 'not available'}</p>
      <div className="filters"><label className="field">Season<select value={seasonId} onChange={(e) => setSeasonId(e.target.value)}>{seasons.map((s) => <option key={s.id} value={s.id}>{d.compById.get(s.competitionId)?.short} {s.label}</option>)}</select></label>
        {season && <CoveragePill coverage={season.coverage} />}</div>
      <div className="banner info">Coverage: player statistics exist for {seasons.map((s) => `${d.compById.get(s.competitionId)?.short} ${s.label}`).join(', ') || 'no season'} only. Earlier seasons and other competitions have <b>no player-level data</b> in this dataset, so career totals below are “within ingested coverage”, not full-career figures.</div>
      <div className="grid">
        <Card title={`Season statistics (${t.matches} appearances, ${starts} starts, ${t.minutes ?? '—'} min)`}>
          {mine.length ? <div className="table-wrap"><table><thead><tr><th className="l">Statistic</th><th>Total</th><th>Per match</th><th>Per 80</th><th title="Matches where this statistic was recorded">Data</th></tr></thead>
            <tbody>{PLAYER_STAT_KEYS.map((k) => { const x = t.totals[k]; return <tr key={k}><td className="l">{LABEL[k]}</td><td>{x ? x.sum : <span className="muted">n/a</span>}</td><td>{x ? num(x.sum / x.matches, 2) : '—'}</td><td>{num(per80(t, k), 2)}</td><td className="meta">{x ? `${x.matches}/${t.matches}` : `0/${t.matches}`}</td></tr>; })}</tbody></table></div> : <Empty>No appearances recorded in this season.</Empty>}
          <p className="meta">“n/a” means the source never recorded the statistic for this player — not zero. Kicking: {t.totals.conversionsAttempted ? `${t.totals.conversionsMade?.sum ?? 0}/${t.totals.conversionsAttempted.sum} conversions` : 'no kicking data'}.</p>
        </Card>
        <div className="grid cols-2">
          <Card title="Position-relative percentiles" right={<span className="meta">vs {spec.title.toLowerCase()}, ≥160 min</span>}>
            {me ? <><Radar title={`${p.name} percentiles`} axes={me.parts.map((x) => x.label.replace(' /80', ''))} series={[{ name: p.name, values: me.parts.map((x) => x.percentile) }]} />
              <p>Composite score: <b>{me.score === undefined ? 'insufficient data' : me.score.toFixed(0)}</b> <span className="meta">({(me.weightCoverage * 100).toFixed(0)}% of metric weight available)</span></p><p className="meta">{spec.caveat}</p></> : <Empty>Not enough minutes or peers (need ≥5 {spec.title.toLowerCase()} with 160+ minutes) for percentiles.</Empty>}
          </Card>
          <Card title="Season trend" right={<select value={trend} onChange={(e) => setTrend(e.target.value as PlayerStatKey)} aria-label="Trend statistic">{PLAYER_STAT_KEYS.map((k) => <option key={k} value={k}>{LABEL[k]}</option>)}</select>}>
            <LineChart title={`${LABEL[trend]} by appearance`} series={[{ name: LABEL[trend]!, points: trendPts }]} xLabel="appearance #" yFormat={(v) => v.toFixed(0)} />
            <p className="meta">Gaps = the statistic was not recorded in that match.</p>
          </Card>
        </div>
        <div className="grid cols-2">
          <Card title="Milestone tracker (within ingested data)">
            <table><tbody>{(Object.entries(MILESTONES) as [PlayerStatKey, number[]][]).map(([k, ms]) => { const cur = allT.totals[k]?.sum; if (cur === undefined) return <tr key={k}><td className="l">{LABEL[k]}</td><td className="muted">n/a</td></tr>; const nxt = ms.find((m) => m > cur); return <tr key={k}><td className="l">{LABEL[k]}</td><td>{cur}</td><td className="meta">{nxt ? `${nxt - cur} to ${nxt}` : 'all milestones passed'}</td></tr>; })}</tbody></table>
            <p className="meta">Career milestones need full career data; these count only the seasons with player statistics.</p>
          </Card>
          <Card title="Career timeline">
            {p.careerTeams.length ? <ul className="timeline">{p.careerTeams.map((c, i) => <li key={i}><b>{c.fromYear}</b><span><TeamLink id={c.teamId} />{c.toYear ? ` to ${c.toYear}` : ' – present'}</span></li>)}</ul> : <Empty>No career history ingested.</Empty>}
            <p className="meta">Previous teams and international appearances need a provider with career data.</p>
          </Card>
        </div>
        {peers.length >= 5 && <Card title="Age profile of position peers (this season)"><AgeScatter peers={peers} /><p className="meta">Composite score against age for {spec.title.toLowerCase()} in one season. A genuine age curve needs multiple seasons per player, which this dataset lacks, so no ageing trend is claimed. Age-adjusted comparisons are not offered for the same reason.</p></Card>}
        <Card title="Match log">
          {mine.length ? <div className="table-wrap"><table><thead><tr><th className="l">Match</th><th>Min</th><th>Tries</th><th>Pts</th><th>Tackles</th><th>Carries</th><th>Metres</th></tr></thead>
            <tbody>{[...mine].reverse().map((r) => { const m = d.matchById.get(r.matchId)!; const opp = m.homeId === r.teamId ? m.awayId : m.homeId; return <tr key={r.matchId}><td className="l"><Link to={`/match/${encodeURIComponent(m.id)}`}>R{m.round} {m.homeId === r.teamId ? 'v' : '@'} {d.teamById.get(opp)?.short}</Link></td><td>{r.minutes ?? '—'}</td><td>{r.tries ?? '—'}</td><td>{r.points ?? '—'}</td><td>{r.tackles ?? '—'}</td><td>{r.carries ?? '—'}</td><td>{r.metresGained ?? '—'}</td></tr>; })}</tbody></table></div> : <Empty>No matches.</Empty>}
        </Card>
        <p className="meta"><Link to={`/compare?p=${encodeURIComponent(id)}`}>Compare this player with others →</Link></p>
      </div>
    </div>
  );
}

function AgeScatter({ peers }: { peers: { age: number | undefined; score: number; me: boolean }[] }) {
  const pts = peers.filter((p): p is { age: number; score: number; me: boolean } => p.age !== undefined);
  if (!pts.length) return <Empty>No ages available.</Empty>;
  const W = 640, H = 200, m = { l: 36, r: 10, t: 10, b: 26 };
  const [a0, a1] = [Math.min(...pts.map((p) => p.age)) - 1, Math.max(...pts.map((p) => p.age)) + 1];
  const sx = (a: number) => m.l + ((a - a0) / (a1 - a0)) * (W - m.l - m.r), sy = (s: number) => H - m.b - (s / 100) * (H - m.t - m.b);
  return <svg className="chart" viewBox={`0 0 ${W} ${H}`} role="img" aria-label="Composite score by age"><line className="axis" x1={m.l} x2={W - m.r} y1={H - m.b} y2={H - m.b} /><line className="axis" x1={m.l} x2={m.l} y1={m.t} y2={H - m.b} />{[0, 50, 100].map((v) => <text key={v} x={m.l - 4} y={sy(v) + 3} textAnchor="end">{v}</text>)}{pts.map((p, i) => <circle key={i} cx={sx(p.age)} cy={sy(p.score)} r={p.me ? 6 : 4} fill={p.me ? 'var(--accent)' : 'var(--c1)'} opacity={0.85} />)}<text x={W - m.r} y={H - 8} textAnchor="end">age</text></svg>;
}
void ({} as Id);
