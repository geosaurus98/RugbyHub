import { useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import type { Id } from '../../domain/types';
import { aggregatePlayer, per80, PLAYER_STAT_KEYS, type PlayerStatKey } from '../../engine/metrics';
import { RANKINGS, ROLE_OF, rankRole } from '../../engine/rankings';
import { playerRowsForSeason, seasonsWithPlayerStats } from '../../store/derive';
import { useData } from '../../store/data';
import { usePrefs } from '../../store/prefs';
import { Card, Empty, Star, Tabs } from '../components';
import { num } from '../helpers';

type Tab = 'leaders' | 'rankings' | 'tiers';
const LABEL: Record<PlayerStatKey, string> = { tries: 'Tries', points: 'Points', tackles: 'Tackles', tacklesMissed: 'Missed tackles', carries: 'Carries', metresGained: 'Metres gained', turnoversWon: 'Turnovers won', offloads: 'Offloads', lineBreaks: 'Line breaks', defendersBeaten: 'Defenders beaten', penaltiesConceded: 'Penalties conceded', yellowCards: 'Yellow cards', redCards: 'Red cards', lineoutsWon: 'Lineouts won', conversionsMade: 'Conversions', conversionsAttempted: 'Conversion attempts', penaltyGoalsMade: 'Penalty goals', penaltyGoalsAttempted: 'Penalty attempts' };
const TIERS = ['S', 'A', 'B', 'C', 'D'] as const;
const TIER_KEY = 'rugbyhub.tiers.v1';

export default function Players() {
  const { bundle, d } = useData();
  const seasons = seasonsWithPlayerStats(bundle);
  const [seasonId, setSeasonId] = useState(seasons[0]?.id ?? '');
  const [tab, setTab] = useState<Tab>('leaders');
  const [stat, setStat] = useState<PlayerStatKey>('tries');
  const [mode, setMode] = useState<'total' | 'match' | 'per80'>('total');
  const [minMin, setMinMin] = useState(240);
  const [team, setTeam] = useState('');
  const [pos, setPos] = useState('');
  const { prefs, togglePlayer } = usePrefs();
  const rows = useMemo(() => (seasonId ? playerRowsForSeason(bundle, seasonId) : []), [bundle, seasonId]);
  const table = useMemo(() => {
    return bundle.players.filter((p) => (!team || bundle.squads.find((s) => s.playerIds.includes(p.id))?.teamId === team) && (!pos || p.position === pos)).map((p) => {
      const t = aggregatePlayer(p.id, rows);
      const x = t.totals[stat];
      const value = !x ? undefined : mode === 'total' ? x.sum : mode === 'match' ? x.sum / x.matches : per80(t, stat);
      return { p, t, value, matches: t.matches, covered: x?.matches ?? 0 };
    }).filter((r) => r.matches > 0 && (r.t.minutes ?? 0) >= minMin && r.value !== undefined).sort((a, b) => b.value! - a.value!);
  }, [bundle, rows, stat, mode, minMin, team, pos]);
  const [tiers, setTiers] = useState<Record<Id, string>>(() => { try { return JSON.parse(localStorage.getItem(TIER_KEY) ?? '{}') as Record<Id, string>; } catch { return {}; } });
  const setTier = (id: Id, t: string) => { const n = { ...tiers, [id]: t }; if (!t) delete n[id]; setTiers(n); try { localStorage.setItem(TIER_KEY, JSON.stringify(n)); } catch { /* ignore */ } };
  if (!seasons.length) return <div><h1>Players</h1><Empty>No player-level statistics in this dataset. Player pages need a provider with player data; see the provider capability matrix on the About page.</Empty></div>;
  return (
    <div>
      <h1>Players</h1>
      <p className="muted">Statistics are shown only where the source recorded them. Missing values are excluded, never treated as zero. <Link to="/compare">Compare players →</Link></p>
      <Tabs<Tab> tabs={[{ id: 'leaders', label: 'Leaders' }, { id: 'rankings', label: 'Position rankings' }, { id: 'tiers', label: 'My tier list (subjective)' }]} value={tab} onChange={setTab} />
      <div className="filters">
        <label className="field">Season<select value={seasonId} onChange={(e) => setSeasonId(e.target.value)}>{seasons.map((s) => <option key={s.id} value={s.id}>{d.compById.get(s.competitionId)?.short} {s.label}</option>)}</select></label>
        <label className="field">Min. minutes<input type="number" min={0} step={40} value={minMin} onChange={(e) => setMinMin(Math.max(0, Number(e.target.value) || 0))} style={{ width: 90 }} /></label>
        {tab === 'leaders' && <>
          <label className="field">Statistic<select value={stat} onChange={(e) => setStat(e.target.value as PlayerStatKey)}>{PLAYER_STAT_KEYS.map((k) => <option key={k} value={k}>{LABEL[k]}</option>)}</select></label>
          <label className="field">Measure<select value={mode} onChange={(e) => setMode(e.target.value as typeof mode)}><option value="total">Total</option><option value="match">Per match</option><option value="per80">Per 80 min</option></select></label>
          <label className="field">Team<select value={team} onChange={(e) => setTeam(e.target.value)}><option value="">All</option>{bundle.teams.filter((t) => bundle.squads.some((s) => s.teamId === t.id)).map((t) => <option key={t.id} value={t.id}>{t.name}</option>)}</select></label>
          <label className="field">Position<select value={pos} onChange={(e) => setPos(e.target.value)}><option value="">All</option>{[...new Set(bundle.players.map((p) => p.position))].map((p) => <option key={p}>{p}</option>)}</select></label>
        </>}
      </div>
      {tab === 'leaders' && <Card title={`${LABEL[stat]} — ${mode === 'total' ? 'season total' : mode === 'match' ? 'per match' : 'per 80 minutes'}`}>
        {table.length ? <div className="table-wrap"><table><thead><tr><th>#</th><th className="l">Player</th><th>Pos</th><th>GP</th><th>Min</th><th>{LABEL[stat]}</th><th title="Matches in which this statistic was recorded">Data</th><th /></tr></thead>
          <tbody>{table.slice(0, 40).map((r, i) => <tr key={r.p.id}><td>{i + 1}</td><td className="l"><Link to={`/players/${encodeURIComponent(r.p.id)}`}>{r.p.name}</Link></td><td>{r.p.position}</td><td>{r.matches}</td><td>{r.t.minutes ?? '—'}</td><td><b>{mode === 'total' ? r.value : num(r.value, 2)}</b></td><td className="meta">{r.covered}/{r.matches}</td><td><Star on={prefs.favouritePlayers.includes(r.p.id)} onClick={() => togglePlayer(r.p.id)} label={r.p.name} /></td></tr>)}</tbody></table></div> : <Empty>No players meet the filters, or the statistic was not recorded.</Empty>}
        <p className="meta">“Data” shows in how many of a player’s matches the statistic was recorded. Totals only add matches where it was recorded; per-80 divides by the minutes of those matches only.</p>
      </Card>}
      {tab === 'rankings' && <Rankings seasonId={seasonId} minMin={minMin} />}
      {tab === 'tiers' && <Card title="My personal tier list">
        <div className="banner info">This is <b>your opinion</b>, stored only in this browser. It is deliberately separate from the statistical rankings and never feeds into them.</div>
        {TIERS.map((t) => <div key={t} className="row" style={{ borderBottom: '1px solid var(--line)', padding: '6px 0' }}><b style={{ width: 24 }}>{t}</b><div className="chips">{bundle.players.filter((p) => tiers[p.id] === t).map((p) => <button key={p.id} className="pill chip" onClick={() => setTier(p.id, '')} title="Remove from tier">{p.name} ✕</button>)}</div></div>)}
        <h3 style={{ marginTop: 12 }}>Add a player</h3>
        <div className="row"><select id="tierPlayer" aria-label="Player to tier">{bundle.players.filter((p) => !tiers[p.id]).map((p) => <option key={p.id} value={p.id}>{p.name} ({p.position})</option>)}</select>
          {TIERS.map((t) => <button key={t} onClick={() => { const el = document.getElementById('tierPlayer') as HTMLSelectElement | null; if (el?.value) setTier(el.value, t); }}>{t}</button>)}</div>
      </Card>}
    </div>
  );
}

function Rankings({ seasonId, minMin }: { seasonId: Id; minMin: number }) {
  const { bundle } = useData();
  const [role, setRole] = useState(RANKINGS[0]!.role);
  const spec = RANKINGS.find((r) => r.role === role)!;
  const rows = playerRowsForSeason(bundle, seasonId);
  const ranked = useMemo(() => rankRole(spec, bundle.players, rows, minMin), [spec, bundle.players, rows, minMin]);
  return (
    <div className="grid">
      <div className="chips">{RANKINGS.map((r) => <button key={r.role} className="pill chip" aria-pressed={r.role === role} onClick={() => setRole(r.role)}>{r.title}</button>)}</div>
      <Card title={`${spec.title}: position-relative ranking`} right={<span className="meta">min {minMin} min</span>}>
        <details open><summary>Methodology</summary>
          <p>Each metric is converted to a <b>percentile among {spec.title.toLowerCase()}</b> (players in the same role only, with at least {minMin} minutes), then combined by weight. Players need data covering ≥ 60% of the weight to be ranked.</p>
          <table><tbody>{spec.metrics.map((m) => <tr key={m.key}><td className="l">{m.label}{m.invert ? ' (lower is better)' : ''}</td><td>weight {m.weight}</td></tr>)}</tbody></table>
          <p className="banner">{spec.caveat}</p></details>
        {ranked.length ? <div className="table-wrap"><table><thead><tr><th>#</th><th className="l">Player</th><th>Score</th>{spec.metrics.map((m) => <th key={m.key} title={m.label}>{m.label.replace(' /80', '')}</th>)}<th>Data</th></tr></thead>
          <tbody>{ranked.map((r, i) => <tr key={r.playerId}><td>{r.score === undefined ? '—' : i + 1}</td><td className="l"><Link to={`/players/${encodeURIComponent(r.playerId)}`}>{bundle.players.find((p) => p.id === r.playerId)?.name}</Link></td><td><b>{r.score === undefined ? 'insufficient data' : r.score.toFixed(0)}</b></td>{r.parts.map((p, j) => <td key={j} className="meta" title={p.value === undefined ? 'not available' : `${p.value.toFixed(2)}`}>{p.percentile === undefined ? '—' : p.percentile.toFixed(0)}</td>)}<td className="meta">{(r.weightCoverage * 100).toFixed(0)}%</td></tr>)}</tbody></table></div> : <Empty>Not enough players meet the minutes filter for percentiles (need at least 5 in the role).</Empty>}
        <p className="meta">Cells show the percentile (0–100) on each metric. Rankings describe production in this dataset; they are not a judgement of ability and small samples are noisy. {ROLE_OF.prop && ''}</p>
      </Card>
    </div>
  );
}
