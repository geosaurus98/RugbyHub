import { useMemo, useState, type ReactNode } from 'react';
import { Link } from 'react-router-dom';
import type { Id, Match } from '../../domain/types';
import { dailyIndex } from '../../data/reference';
import { aggregatePlayer, per80 } from '../../engine/metrics';
import { simulate } from '../../engine/simulate';
import { isRegularMatch } from '../../engine/standings';
import { localDate } from '../../engine/timezone';
import { currentSeason, eloTimeline, fittedModel, headlineModelId, playerRowsForSeason, scoreFit, seasonTeams, standingsFor } from '../../store/derive';
import { useData } from '../../store/data';
import { DASHBOARD_CARDS, usePrefs } from '../../store/prefs';
import { Card, Empty, FormBadges, MatchRow, ProbBar, TeamLink } from '../components';
import { BarList } from '../charts';
import { isFinished, num, pct } from '../helpers';
import { loadGames } from '../../store/games';

export default function Home() {
  const { prefs, moveCard, setCard, reset } = usePrefs();
  const [editing, setEditing] = useState(false);
  const labels = Object.fromEntries(DASHBOARD_CARDS.map((c) => [c.id, c.label]));
  return (
    <div>
      <div className="spread"><h1>Home</h1><button onClick={() => setEditing((e) => !e)} aria-expanded={editing}>⚙ Customise</button></div>
      <p className="muted">Showing {prefs.competitionIds.length ? 'your preferred competitions' : 'all competitions'}. Follow teams with ☆ to personalise this page.</p>
      {editing && (
        <Card title="Customise dashboard" right={<button onClick={reset}>Reset</button>}>
          <p className="meta">Show, hide and reorder cards. Saved in this browser.</p>
          {prefs.dashboardCards.map((c, i) => (
            <div key={c.id} className="spread" style={{ borderBottom: '1px solid var(--line)', padding: '4px 0' }}>
              <label className="row"><input type="checkbox" checked={c.enabled} onChange={(e) => setCard(c.id, e.target.checked)} />{labels[c.id]}</label>
              <span className="row"><button className="icon" aria-label={`Move ${labels[c.id]} up`} disabled={i === 0} onClick={() => moveCard(c.id, -1)}>↑</button><button className="icon" aria-label={`Move ${labels[c.id]} down`} disabled={i === prefs.dashboardCards.length - 1} onClick={() => moveCard(c.id, 1)}>↓</button></span>
            </div>))}
        </Card>
      )}
      <div className="grid cols-2" style={{ marginTop: 14 }}>
        {prefs.dashboardCards.filter((c) => c.enabled).map((c) => <DashCard key={c.id} id={c.id} />)}
      </div>
    </div>
  );
}

function useScope() {
  const { bundle, d } = useData();
  const { prefs } = usePrefs();
  const comps = bundle.competitions.filter((c) => !prefs.competitionIds.length || prefs.competitionIds.includes(c.id));
  const ids = new Set(comps.map((c) => c.id));
  const ms = bundle.matches.filter((m) => ids.has(m.competitionId));
  return { bundle, d, prefs, comps, ms, primary: comps[0] };
}

function DashCard({ id }: { id: string }): ReactNode {
  const s = useScope();
  const { bundle, d, prefs, ms, primary } = s;
  const today = localDate(d.now, prefs.timeZone);
  switch (id) {
    case 'live': { const l = ms.filter((m) => m.status === 'live'); return <Card title="Live scores">{l.length ? l.map((m) => <MatchRow key={m.id} m={m} showComp />) : <Empty>No matches in progress.</Empty>}</Card>; }
    case 'today': { const t = ms.filter((m) => localDate(m.kickoffUtc, prefs.timeZone) === today && m.status !== 'live').sort((a, b) => a.kickoffUtc.localeCompare(b.kickoffUtc)); return <Card title="Today’s matches" right={<Link to="/scores">All scores</Link>}>{t.length ? t.map((m) => <MatchRow key={m.id} m={m} showComp />) : <Empty>No other matches today.</Empty>}</Card>; }
    case 'next-fav': return <NextFav />;
    case 'upcoming': { const u = ms.filter((m) => m.status === 'scheduled' && m.kickoffUtc > d.now).sort((a, b) => a.kickoffUtc.localeCompare(b.kickoffUtc)).slice(0, 5); return <Card title="Upcoming matches">{u.length ? u.map((m) => <MatchRow key={m.id} m={m} showDate showComp />) : <Empty>No upcoming matches.</Empty>}</Card>; }
    case 'results': { const r = ms.filter(isFinished).sort((a, b) => b.kickoffUtc.localeCompare(a.kickoffUtc)).slice(0, 5); return <Card title="Recent results">{r.length ? r.map((m) => <MatchRow key={m.id} m={m} showDate showComp />) : <Empty>No results yet.</Empty>}</Card>; }
    case 'standings': return primary ? <StandingsCard compId={primary.id} /> : <Card title="Standings"><Empty>No competition.</Empty></Card>;
    case 'championship': return primary ? <TitleOdds compId={primary.id} /> : null;
    case 'predictions': return <PredictedWinners />;
    case 'leaders': return <Leaders />;
    case 'standouts': return <Standouts />;
    case 'rankings': {
      const intl = bundle.competitions.find((c) => c.level === 'international');
      const elo = intl ? [...eloTimeline(bundle, intl.id).ratings.entries()].sort((a, b) => b[1] - a[1]).slice(0, 5) : [];
      return <Card title="World rankings" right={<Link to="/rankings">Rankings</Link>}><p className="meta">Official World Rugby rankings: {bundle.rankings.some((r) => r.kind === 'official') ? 'ingested' : 'not ingested in this dataset'}. Internal Elo (unofficial) shown:</p>{elo.length ? <table><tbody>{elo.map(([t, r], i) => <tr key={t}><td>{i + 1}</td><td className="l"><TeamLink id={t} /></td><td>{num(r, 0)}</td></tr>)}</tbody></table> : <Empty>No international matches.</Empty>}</Card>;
    }
    case 'intl': { const u = bundle.matches.filter((m) => d.compById.get(m.competitionId)?.level === 'international' && m.status === 'scheduled').sort((a, b) => a.kickoffUtc.localeCompare(b.kickoffUtc)).slice(0, 4); return <Card title="Upcoming international fixtures">{u.length ? u.map((m) => <MatchRow key={m.id} m={m} showDate showComp />) : <Empty>No upcoming international fixtures in this dataset.</Empty>}</Card>; }
    case 'history': { const h = bundle.history[dailyIndex(today, 'fact', bundle.history.length)]; return <Card title="This day in rugby history" right={<Link to="/history">History</Link>}>{h ? <><b>{h.year} — {h.title}</b><p>{h.body}</p><p className="meta">Curated, unverified.</p></> : <Empty>No history loaded.</Empty>}</Card>; }
    case 'puzzle': { const g = loadGames(); const n = ['trivia', 'team', 'order', 'higher'].filter((k) => g.results[today]?.[k]).length; return <Card title="Daily puzzles" right={<Link to="/games">Play</Link>}><p>{n} of 4 completed today.</p><p className="meta">Trivia, team guess, chronology and higher/lower — new every day.</p></Card>; }
    case 'news': return <Card title="Rugby news links"><p className="meta">External links to official sources. RugbyHub has no news feed and does not cache or republish articles.</p><ul style={{ margin: 0, paddingLeft: 18 }}>{[['World Rugby', 'https://www.world.rugby'], ['All Blacks / NZ Rugby', 'https://www.allblacks.com'], ['Super Rugby Pacific', 'https://super.rugby']].map(([n, u]) => <li key={u}><a href={u} target="_blank" rel="noreferrer noopener">{n} ↗</a></li>)}</ul></Card>;
    default: return null;
  }
}

function NextFav() {
  const { bundle, d } = useData();
  const { prefs } = usePrefs();
  const fav = prefs.favouriteTeams[0];
  if (!fav) return <Card title="Your team’s next match"><Empty>Follow a team (☆) on the Teams or Competitions page to see its next match here.</Empty></Card>;
  const next = bundle.matches.filter((m) => (m.homeId === fav || m.awayId === fav) && (m.status === 'scheduled' || m.status === 'live')).sort((a, b) => a.kickoffUtc.localeCompare(b.kickoffUtc))[0];
  return <Card title={`${d.teamById.get(fav)?.name}: next match`} right={<Link to="/my-team">My Team</Link>}>{next ? <MatchRow m={next} showDate showComp /> : <Empty>No upcoming fixtures for this team.</Empty>}</Card>;
}

function StandingsCard({ compId }: { compId: Id }) {
  const { bundle, d } = useData();
  const season = currentSeason(bundle, compId);
  if (!season) return null;
  const rows = standingsFor(bundle, season).slice(0, 8);
  return <Card title={`${d.compById.get(compId)?.short} ${season.label} standings`} right={<Link to={`/competitions?comp=${encodeURIComponent(compId)}`}>Full table</Link>}><table><thead><tr><th>#</th><th className="l">Team</th><th>P</th><th>+/−</th><th>Pts</th><th>Form</th></tr></thead><tbody>{rows.map((r) => <tr key={r.teamId}><td>{r.rank}</td><td className="l"><TeamLink id={r.teamId} short /></td><td>{r.played}</td><td>{r.pointsDiff}</td><td><b>{r.points}</b></td><td><FormBadges results={r.form.slice(-5)} /></td></tr>)}</tbody></table><p className="meta">Calculated by RugbyHub from results.</p></Card>;
}

function TitleOdds({ compId }: { compId: Id }) {
  const { bundle, d } = useData();
  const season = currentSeason(bundle, compId);
  const res = useMemo(() => {
    if (!season || season.complete) return undefined;
    const fit = scoreFit(bundle, compId, d.now), rules = bundle.rules.find((r) => r.id === season.rulesId);
    if (!fit || !rules || rules.playoffs.format === 'none') return undefined;
    const matches = bundle.matches.filter((m) => m.seasonId === season.id);
    if (!matches.some((m) => isRegularMatch(m) && m.status === 'scheduled')) return undefined;
    return simulate({ seasonId: season.id, matches, teamIds: seasonTeams(bundle, season.id), rules, fit, runs: 2000, seed: 1, ratingSigma: 0.06, asOf: d.now });
  }, [bundle, compId, season, d.now]);
  if (!res) return <Card title="Championship probabilities"><Empty>No simulation available (season complete, no playoffs, or too little data).</Empty></Card>;
  const top = Object.entries(res.teams).sort((a, b) => b[1].pChampion - a[1].pChampion).slice(0, 6);
  return <Card title="Championship probabilities" right={<Link to={`/competitions?comp=${encodeURIComponent(compId)}`}>Simulate</Link>}><BarList rows={top.map(([id, t]) => ({ label: d.teamById.get(id)?.name, value: t.pChampion }))} format={(v) => pct(v, 1)} /><p className="meta">{res.runs.toLocaleString('en-NZ')} simulations (±1–2 pts sampling error). Statistical estimate, not a guarantee.</p></Card>;
}

function PredictedWinners() {
  const { bundle, d } = useData();
  const rows = bundle.matches.filter((m) => m.status === 'scheduled' && m.kickoffUtc > d.now).sort((a, b) => a.kickoffUtc.localeCompare(b.kickoffUtc)).slice(0, 4).map((m) => ({ m, p: fittedModel(bundle, m.competitionId, headlineModelId(bundle, m.competitionId), d.now).predict({ matchId: m.id, homeId: m.homeId, awayId: m.awayId, competitionId: m.competitionId, kickoffUtc: m.kickoffUtc, neutral: m.neutral }, d.now) }));
  return <Card title="Predicted winners" right={<Link to="/predictions">Predictions</Link>}>{rows.length ? rows.map(({ m, p }) => <div key={m.id} style={{ margin: '6px 0' }}><Link to={`/match/${encodeURIComponent(m.id)}`}>{d.teamById.get(m.homeId)?.short} v {d.teamById.get(m.awayId)?.short}</Link><ProbBar h={p.pHome} d={p.pDraw} a={p.pAway} hl={d.teamById.get(m.homeId)?.short ?? ''} al={d.teamById.get(m.awayId)?.short ?? ''} /></div>) : <Empty>No upcoming matches.</Empty>}<p className="meta">Statistical estimates, not guarantees.</p></Card>;
}

function Leaders() {
  const { bundle, d } = useData();
  const season = currentSeason(bundle, bundle.competitions.find((c) => bundle.seasons.some((s) => s.competitionId === c.id && bundle.matches.some((m) => m.seasonId === s.id && bundle.playerStats.some((r) => r.matchId === m.id))))?.id ?? '');
  if (!season) return <Card title="Player leaders"><Empty>No player statistics in this dataset.</Empty></Card>;
  const rows = playerRowsForSeason(bundle, season.id);
  const top = (k: 'tries' | 'points') => bundle.players.map((p) => ({ p, v: aggregatePlayer(p.id, rows).totals[k]?.sum })).filter((x): x is { p: typeof x.p; v: number } => x.v !== undefined).sort((a, b) => b.v - a.v).slice(0, 5);
  const t80 = bundle.players.map((p) => { const t = aggregatePlayer(p.id, rows); return { p, v: (t.minutes ?? 0) >= 240 ? per80(t, 'tackles') : undefined }; }).filter((x): x is { p: typeof x.p; v: number } => x.v !== undefined).sort((a, b) => b.v - a.v).slice(0, 5);
  return <Card title={`Leaders — ${d.compById.get(season.competitionId)?.short} ${season.label}`} right={<Link to="/players">All</Link>}>{([['Tries', top('tries')], ['Points', top('points')], ['Tackles /80 (240+ min)', t80]] as const).map(([label, list]) => <div key={label}><h3>{label}</h3><BarList rows={list.map((x) => ({ label: <Link to={`/players/${encodeURIComponent(x.p.id)}`}>{x.p.name}</Link>, value: x.v }))} format={(v) => (Number.isInteger(v) ? String(v) : v.toFixed(1))} /></div>)}</Card>;
}

function Standouts() {
  const { bundle, d } = useData();
  const last = [...bundle.matches].filter((m) => isFinished(m) && m.coverage === 'player-stats').sort((a, b) => b.kickoffUtc.localeCompare(a.kickoffUtc));
  const round = last[0]?.round;
  const ids = new Set(last.filter((m) => m.round === round && m.seasonId === last[0]!.seasonId).map((m) => m.id));
  const rows = bundle.playerStats.filter((r) => ids.has(r.matchId)).map((r) => ({ r, score: (r.points ?? 0) + (r.tries ?? 0) * 2 + (r.metresGained ?? 0) / 20 + (r.tackles ?? 0) / 4 })).sort((a, b) => b.score - a.score).slice(0, 5);
  if (!rows.length) return <Card title="Recent standout performances"><Empty>No player statistics yet.</Empty></Card>;
  return <Card title={`Standout performances — round ${round}`}><table><tbody>{rows.map(({ r }) => <tr key={r.matchId + r.playerId}><td className="l"><Link to={`/players/${encodeURIComponent(r.playerId)}`}>{bundle.players.find((p) => p.id === r.playerId)?.name}</Link> <span className="meta">{d.teamById.get(r.teamId)?.short}</span></td><td>{r.tries ? `${r.tries} try` : ''}</td><td>{r.points ?? '—'} pts</td><td>{r.metresGained ?? '—'} m</td></tr>)}</tbody></table><p className="meta">Descriptive contribution ordering (points, tries, metres, tackles), not a rating.</p></Card>;
}
void ({} as Match);
