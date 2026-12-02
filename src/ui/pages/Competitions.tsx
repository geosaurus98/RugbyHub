import { useEffect, useMemo, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import type { Id, Match, SimulationResult, StandingRow } from '../../domain/types';
import { simulateAsync } from '../../engine/simulate';
import { isRegularMatch } from '../../engine/standings';
import { currentSeason, scoreFit, seasonTeams, standingsFor } from '../../store/derive';
import { useData } from '../../store/data';
import { usePrefs } from '../../store/prefs';
import { Card, CompetitionSeasonPicker, Empty, FormBadges, MatchRow, Star, Tabs, TeamLink } from '../components';
import { BarList } from '../charts';
import { useCompSeason } from '../hooks';
import { num, pct } from '../helpers';

type Tab = 'standings' | 'fixtures' | 'simulation' | 'rules';

export default function Competitions() {
  const { bundle, d } = useData();
  const { prefs, toggleTeam } = usePrefs();
  const { compId, season, seasons, setComp, setSeason } = useCompSeason();
  const [tab, setTab] = useState<Tab>('standings');
  const [sort, setSort] = useState<{ key: keyof StandingRow; dir: 1 | -1 } | undefined>();
  const comp = d.compById.get(compId);
  if (!comp || !season) return <Empty>No competitions in this dataset.</Empty>;
  const rules = bundle.rules.find((r) => r.id === season.rulesId);
  const rows = standingsFor(bundle, season);
  const shown = sort ? [...rows].sort((a, b) => ((a[sort.key] as number) - (b[sort.key] as number)) * sort.dir) : rows;
  const qual = rules ? ({ none: 0, top2: 2, top4: 4, top6: 6, top8: 8 } as const)[rules.playoffs.format] : 0;
  const th = (key: keyof StandingRow, label: string, title?: string) => <th className="sortable" title={title} onClick={() => setSort((s) => (s?.key === key ? { key, dir: (s.dir * -1) as 1 | -1 } : { key, dir: key === 'rank' ? 1 : -1 }))} aria-sort={sort?.key === key ? (sort.dir === 1 ? 'ascending' : 'descending') : undefined}>{label}</th>;
  const pools = new Set(rows.map((r) => r.pool ?? ''));
  return (
    <div>
      <h1>Competitions</h1>
      <div className="filters"><CompetitionSeasonPicker compId={compId} seasonId={season.id} onComp={setComp} onSeason={setSeason} comps={bundle.competitions} seasons={seasons} /></div>
      <Tabs<Tab> tabs={[{ id: 'standings', label: 'Standings' }, { id: 'fixtures', label: 'Fixtures & results' }, { id: 'simulation', label: 'Season simulation' }, { id: 'rules', label: 'Rules' }]} value={tab} onChange={setTab} />
      {tab === 'standings' && (
        <>
          <div className="banner info"><b>Calculated standings</b> — derived by RugbyHub from match results using the stored competition rules for this season{season.officialStandings ? '' : '; no official table has been ingested for comparison'}. {rows.some((r) => !r.bonusComplete) && <b>Try counts are missing for some matches, so bonus points may be understated.</b>}</div>
          <Card title={`${comp.name} ${season.label}`} right={<span className="meta">{season.complete ? 'Completed season' : 'In progress'}{pools.size > 1 ? ' · pools' : ''}</span>}>
            <div className="table-wrap">
              <table>
                <thead><tr>{th('rank', '#')}<th className="l">Team</th>{th('played', 'P')}{th('won', 'W')}{th('drawn', 'D')}{th('lost', 'L')}{th('pointsFor', 'PF')}{th('pointsAgainst', 'PA')}{th('pointsDiff', '+/−')}{th('triesFor', 'TF')}{th('triesAgainst', 'TA')}{th('bonusPoints', 'BP', 'Bonus points: try + losing')}{th('points', 'Pts')}<th>Form</th></tr></thead>
                <tbody>{shown.map((r) => (
                  <tr key={r.teamId} className={`${prefs.favouriteTeams.includes(r.teamId) ? 'hl' : ''} ${!sort && qual && r.rank === qual && pools.size === 1 ? 'cut' : ''}`}>
                    <td>{r.rank}</td><td className="l"><span className="row" style={{ flexWrap: 'nowrap' }}><Star on={prefs.favouriteTeams.includes(r.teamId)} onClick={() => toggleTeam(r.teamId)} label={d.teamById.get(r.teamId)?.name ?? ''} /><TeamLink id={r.teamId} /></span></td>
                    <td>{r.played}</td><td>{r.won}</td><td>{r.drawn}</td><td>{r.lost}</td><td>{r.pointsFor}</td><td>{r.pointsAgainst}</td><td>{r.pointsDiff > 0 ? '+' : ''}{r.pointsDiff}</td>
                    <td>{r.bonusComplete || r.triesFor ? r.triesFor : '—'}</td><td>{r.bonusComplete || r.triesAgainst ? r.triesAgainst : '—'}</td><td>{r.bonusComplete ? r.bonusPoints : `${r.bonusPoints}*`}</td><td><b>{r.points}</b></td><td><FormBadges results={r.form.slice(-5)} /></td>
                  </tr>))}</tbody>
              </table>
            </div>
            {qual > 0 && <p className="meta">Dashed line: playoff cut-off ({rules!.playoffs.format}). Click a column to sort. * bonus points incomplete.</p>}
          </Card>
        </>
      )}
      {tab === 'fixtures' && <Fixtures seasonId={season.id} />}
      {tab === 'simulation' && <Simulation key={season.id} seasonId={season.id} />}
      {tab === 'rules' && (rules ? (
        <Card title="Competition rules for this season">
          <p>{rules.description}</p>
          <table><tbody>
            <tr><td className="l">Win / draw / loss</td><td>{rules.points.win} / {rules.points.draw} / {rules.points.loss}</td></tr>
            <tr><td className="l">Try bonus</td><td>{rules.bonus.tryBonusAt !== undefined ? `${rules.bonus.tryBonusAt}+ tries` : 'none'}</td></tr>
            <tr><td className="l">Losing bonus</td><td>{rules.bonus.losingBonusMargin !== undefined ? `lose by ${rules.bonus.losingBonusMargin} or fewer` : 'none'}</td></tr>
            <tr><td className="l">Tiebreakers (in order)</td><td className="l">{rules.tiebreakers.join(' → ')}</td></tr>
            <tr><td className="l">Playoffs</td><td>{rules.playoffs.format}{rules.playoffs.homeAdvantage ? ', higher seeds host' : ''}</td></tr>
          </tbody></table>
          {rules.citation && <p className="meta">Source: {rules.citation}</p>}
          <p className="meta">Rules are stored per season, so format changes never rewrite history. Verify against the competition’s published regulations before relying on them.</p>
        </Card>) : <Empty>No rules stored for this season.</Empty>)}
    </div>
  );
}

function Fixtures({ seasonId }: { seasonId: Id }) {
  const { bundle } = useData();
  const [round, setRound] = useState('');
  const ms = bundle.matches.filter((m) => m.seasonId === seasonId && (!round || String(m.round) === round)).sort((a, b) => a.kickoffUtc.localeCompare(b.kickoffUtc));
  const rounds = [...new Set(bundle.matches.filter((m) => m.seasonId === seasonId).map((m) => String(m.round)))].sort((a, b) => Number(a) - Number(b));
  return (
    <Card title="Fixtures & results" right={<label className="field">Round<select value={round} onChange={(e) => setRound(e.target.value)}><option value="">All</option>{rounds.map((r) => <option key={r}>{r}</option>)}</select></label>}>
      {ms.length ? ms.map((m) => <MatchRow key={m.id} m={m} showDate />) : <Empty>No fixtures.</Empty>}
    </Card>
  );
}

type WhatIf = 'model' | 'home' | 'away' | 'draw';
const WHATIF: Record<Exclude<WhatIf, 'model'>, { home: number; away: number; homeTries: number; awayTries: number }> = {
  home: { home: 27, away: 17, homeTries: 3, awayTries: 2 }, away: { home: 17, away: 27, homeTries: 2, awayTries: 3 }, draw: { home: 20, away: 20, homeTries: 2, awayTries: 2 },
};

function Simulation({ seasonId }: { seasonId: Id }) {
  const { bundle, d } = useData();
  const season = d.seasonById.get(seasonId)!;
  const rules = bundle.rules.find((r) => r.id === season.rulesId)!;
  const fit = scoreFit(bundle, season.competitionId, d.now);
  const teamIds = seasonTeams(bundle, seasonId);
  const remaining = useMemo(() => bundle.matches.filter((m) => m.seasonId === seasonId && isRegularMatch(m) && m.status !== 'finished' && m.status !== 'cancelled'), [bundle, seasonId]);
  const [runs, setRuns] = useState(5000);
  const [seed, setSeed] = useState(2026);
  const [sigma, setSigma] = useState(0.06);
  const [progress, setProgress] = useState(0);
  const [res, setRes] = useState<SimulationResult>();
  const [base, setBase] = useState<SimulationResult>();
  const [busy, setBusy] = useState(false);
  const [picks, setPicks] = useState<Record<Id, WhatIf>>({});
  const token = useRef(0);
  const overrides = Object.fromEntries(Object.entries(picks).filter(([, v]) => v !== 'model').map(([k, v]) => [k, WHATIF[v as Exclude<WhatIf, 'model'>]]));
  useEffect(() => { token.current++; }, [seasonId]);
  if (!fit) return <Empty>Not enough completed matches to fit the scoring model used for simulation.</Empty>;
  if (!remaining.length) return <Empty>This season has no remaining fixtures; see the final standings.</Empty>;
  const run = async () => {
    const my = ++token.current;
    setBusy(true); setProgress(0);
    const common = { seasonId, matches: bundle.matches.filter((m) => m.seasonId === seasonId), teamIds, rules, fit, runs, seed, ratingSigma: sigma, asOf: d.now };
    const hasOv = Object.keys(overrides).length > 0;
    const r = await simulateAsync({ ...common, overrides }, (n) => my === token.current && setProgress(n));
    if (my !== token.current) return;
    setRes(r);
    setBase(hasOv ? await simulateAsync(common) : r);
    setBusy(false);
  };
  const sorted = res ? [...teamIds].sort((a, b) => res.teams[a]!.expectedPosition - res.teams[b]!.expectedPosition) : [];
  const upcoming = [...remaining].sort((a, b) => a.kickoffUtc.localeCompare(b.kickoffUtc)).slice(0, 12);
  const delta = (id: Id, k: 'pPlayoffs' | 'pChampion') => (res && base ? res.teams[id]![k] - base.teams[id]![k] : 0);
  return (
    <div className="grid">
      <Card title="Monte Carlo season simulation">
        <p className="muted">Simulates every remaining fixture with the component score model, applies this season’s competition rules and tiebreakers, then plays the playoffs. {remaining.length} fixtures remain.</p>
        <div className="filters">
          <label className="field">Simulations<select value={runs} onChange={(e) => setRuns(Number(e.target.value))}>{[1000, 5000, 10000, 50000].map((n) => <option key={n} value={n}>{n.toLocaleString('en-NZ')}</option>)}</select></label>
          <label className="field">Seed<input type="number" value={seed} onChange={(e) => setSeed(Number(e.target.value) || 0)} style={{ width: 90 }} /></label>
          <label className="field">Team-strength uncertainty (σ, log scale)<input type="number" step={0.01} min={0} max={0.3} value={sigma} onChange={(e) => setSigma(Math.max(0, Number(e.target.value) || 0))} style={{ width: 90 }} /></label>
          <button className="primary" onClick={run} disabled={busy}>{busy ? `Running… ${Math.round((progress / runs) * 100)}%` : 'Run simulation'}</button>
        </div>
        <p className="meta">Sampling error (Monte Carlo noise) shrinks as runs increase and is shown as ±. Model uncertainty — how wrong the team strengths might be — is represented by σ: a shared random perturbation of each team’s attack/defence per run. Set σ = 0 to see results with strengths treated as exact. Same seed ⇒ identical results.</p>
      </Card>
      {res && (
        <>
          <Card title="Outcome probabilities" right={<span className="meta">{res.runs.toLocaleString('en-NZ')} runs · seed {res.seed} · σ {res.ratingSigma}{!res.bonusModelled ? ' · bonus points not modelled (no try counts)' : ''}</span>}>
            <div className="table-wrap"><table>
              <thead><tr><th className="l">Team</th><th title="Mean final position">Exp. pos</th><th title="5th–95th percentile final position">Range (5–95%)</th><th>Exp. pts</th><th>Playoffs</th><th title="Hosts a first-round playoff match">Home playoff</th><th>Champion</th>{Object.keys(overrides).length > 0 && <><th>Δ playoffs</th><th>Δ title</th></>}</tr></thead>
              <tbody>{sorted.map((id) => { const t = res.teams[id]!; return (
                <tr key={id}><td className="l"><TeamLink id={id} /></td><td>{num(t.expectedPosition)}</td><td>{t.bestPosition}–{t.worstPosition}</td><td>{num(t.expectedPoints)}</td>
                  <td>{pct(t.pPlayoffs)} <span className="meta">±{(t.sePlayoffs * 100).toFixed(1)}</span></td><td>{pct(t.pHomePlayoff)}</td><td>{pct(t.pChampion, 1)} <span className="meta">±{(t.seChampion * 100).toFixed(1)}</span></td>
                  {Object.keys(overrides).length > 0 && <><td className={delta(id, 'pPlayoffs') >= 0 ? 'pill good' : 'pill bad'}>{delta(id, 'pPlayoffs') >= 0 ? '+' : ''}{(delta(id, 'pPlayoffs') * 100).toFixed(1)}</td><td>{delta(id, 'pChampion') >= 0 ? '+' : ''}{(delta(id, 'pChampion') * 100).toFixed(1)}</td></>}</tr>); })}</tbody>
            </table></div>
            <p className="meta">± is one Monte Carlo standard error (sampling noise only). Best/worst case = 5th/95th percentile finishing position.</p>
          </Card>
          <div className="grid cols-2">
            <Card title="Championship probability"><BarList rows={sorted.filter((id) => res.teams[id]!.pChampion > 0).map((id) => ({ label: d.teamById.get(id)?.name, value: res.teams[id]!.pChampion }))} format={(v) => pct(v, 1)} /></Card>
            <Card title="Most likely finals">{res.finalMatchups.length ? <table><tbody>{res.finalMatchups.slice(0, 6).map((f) => <tr key={f.a + f.b}><td className="l">{d.teamById.get(f.a)?.short} v {d.teamById.get(f.b)?.short}</td><td>{pct(f.p, 1)}</td></tr>)}</tbody></table> : <Empty>This competition has no playoffs.</Empty>}</Card>
          </div>
          <Card title="Probability of finishing in each position">
            <div className="table-wrap"><table><thead><tr><th className="l">Team</th>{teamIds.map((_, i) => <th key={i}>{i + 1}</th>)}</tr></thead><tbody>{sorted.map((id) => <tr key={id}><td className="l">{d.teamById.get(id)?.short}</td>{res.teams[id]!.positionProbs.map((p, i) => <td key={i} style={{ background: `color-mix(in srgb, var(--pitch) ${Math.round(p * 100)}%, transparent)`, fontSize: '.78rem' }}>{p >= 0.005 ? (p * 100).toFixed(0) : ''}</td>)}</tr>)}</tbody></table></div>
          </Card>
        </>
      )}
      <Card title="What If" right={Object.keys(picks).length > 0 ? <button onClick={() => setPicks({})}>Clear</button> : undefined}>
        <p className="muted">Force the result of upcoming fixtures, then press “Run simulation”. The comparison reuses the same seed, so differences reflect your changes, not noise. Forced results use a typical scoreline (27–17 / 20–20) with 3–2 tries.</p>
        {upcoming.map((m: Match) => (
          <div key={m.id} className="spread" style={{ borderBottom: '1px solid var(--line)', padding: '4px 0' }}>
            <span>R{m.round} · {d.teamById.get(m.homeId)?.short} v {d.teamById.get(m.awayId)?.short}</span>
            <select aria-label={`Result for ${d.teamById.get(m.homeId)?.short} v ${d.teamById.get(m.awayId)?.short}`} value={picks[m.id] ?? 'model'} onChange={(e) => setPicks({ ...picks, [m.id]: e.target.value as WhatIf })}><option value="model">Model decides</option><option value="home">Home win</option><option value="draw">Draw</option><option value="away">Away win</option></select>
          </div>))}
      </Card>
    </div>
  );
}
void currentSeason; void Link;
