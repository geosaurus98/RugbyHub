import { useMemo } from 'react';
import { Link } from 'react-router-dom';
import { aggregatePlayer } from '../../engine/metrics';
import { simulate } from '../../engine/simulate';
import { isRegularMatch } from '../../engine/standings';
import { currentSeason, eloTimeline, fittedModel, headlineModelId, playerRowsForSeason, scoreFit, seasonTeams, standingsFor } from '../../store/derive';
import { useData } from '../../store/data';
import { usePrefs } from '../../store/prefs';
import { Card, Empty, FormBadges, MatchRow, ProbBar, TeamLink } from '../components';
import { formOf, isFinished, num, pct, teamMatches } from '../helpers';

export default function MyTeam() {
  const { bundle, d } = useData();
  const { prefs, toggleTeam } = usePrefs();
  const fav = prefs.favouriteTeams[0];
  const ms = useMemo(() => (fav ? teamMatches(fav, bundle.matches) : []), [bundle, fav]);
  const next = ms.find((m) => m.status === 'scheduled' || m.status === 'live');
  const compId = (next ?? ms.at(-1))?.competitionId ?? '';
  const season = compId ? currentSeason(bundle, compId) : undefined;
  const sim = useMemo(() => {
    if (!season || season.complete || !fav) return undefined;
    const fit = scoreFit(bundle, compId, d.now), rules = bundle.rules.find((r) => r.id === season.rulesId);
    const matches = bundle.matches.filter((m) => m.seasonId === season.id);
    if (!fit || !rules || !matches.some((m) => isRegularMatch(m) && m.status === 'scheduled')) return undefined;
    return simulate({ seasonId: season.id, matches, teamIds: seasonTeams(bundle, season.id), rules, fit, runs: 3000, seed: 7, ratingSigma: 0.06, asOf: d.now });
  }, [bundle, season, compId, fav, d.now]);
  if (!fav) {
    return (
      <div><h1>My Team</h1><Empty>Choose a team to follow and this page combines its fixtures, standings, form, probabilities and player milestones.</Empty>
        <Card title="Pick a team"><div className="chips">{bundle.teams.filter((t) => t.kind !== 'national' || true).map((t) => <button key={t.id} className="pill chip" onClick={() => toggleTeam(t.id)}>{t.name}</button>)}</div></Card></div>
    );
  }
  const team = d.teamById.get(fav)!;
  const table = season ? standingsFor(bundle, season) : [];
  const row = table.find((r) => r.teamId === fav);
  const pred = next ? fittedModel(bundle, next.competitionId, headlineModelId(bundle, next.competitionId), d.now).predict({ matchId: next.id, homeId: next.homeId, awayId: next.awayId, competitionId: next.competitionId, kickoffUtc: next.kickoffUtc, neutral: next.neutral }, d.now) : undefined;
  const st = sim?.teams[fav];
  const squad = bundle.squads.find((s) => s.teamId === fav);
  const rows = season ? playerRowsForSeason(bundle, season.id) : [];
  const MILE: Record<string, number[]> = { tries: [5, 10, 25, 50], points: [50, 100, 250, 500], tackles: [100, 250, 500] };
  const miles = (squad?.playerIds ?? []).flatMap((pid) => Object.entries(MILE).flatMap(([k, list]) => { const cur = aggregatePlayer(pid, rows).totals[k as 'tries']?.sum; if (cur === undefined) return []; const n = list.find((x) => x > cur); return n && n - cur <= (k === 'tackles' ? 25 : k === 'points' ? 15 : 2) ? [{ pid, k, cur, n }] : []; })).slice(0, 8);
  const f10 = formOf(fav, bundle.matches, 10);
  return (
    <div>
      <div className="spread"><h1>{team.name}</h1><button onClick={() => toggleTeam(fav)}>Unfollow</button></div>
      <p className="muted">Your followed team{prefs.favouriteTeams.length > 1 ? ` (1 of ${prefs.favouriteTeams.length}; the first is used here)` : ''}. <Link to={`/teams/${encodeURIComponent(fav)}`}>Full team page →</Link></p>
      <div className="grid cols-2">
        <Card title="Next match">{next ? <><MatchRow m={next} showDate showComp />{pred && <ProbBar h={pred.pHome} d={pred.pDraw} a={pred.pAway} hl={d.teamById.get(next.homeId)?.short ?? ''} al={d.teamById.get(next.awayId)?.short ?? ''} />}<p className="meta">Statistical estimate, not a guarantee.</p></> : <Empty>No upcoming fixtures.</Empty>}</Card>
        <Card title="Standing & form">{row ? <p><b>{row.rank}</b> in {d.compById.get(season!.competitionId)?.short} {season!.label} · {row.points} pts · {row.won}-{row.drawn}-{row.lost} · +/− {row.pointsDiff} <span className="meta">(calculated)</span></p> : <Empty>No standing.</Empty>}<FormBadges results={f10.slice(-10).map((x) => x.r)} /><p className="meta">Elo (internal): {num(eloTimeline(bundle, compId).ratings.get(fav), 0)}</p></Card>
        <Card title="Season outlook">{st ? <table><tbody><tr><td className="l">Expected finish</td><td>{num(st.expectedPosition)} (5–95%: {st.bestPosition}–{st.worstPosition})</td></tr><tr><td className="l">Expected points</td><td>{num(st.expectedPoints)}</td></tr><tr><td className="l">Playoffs</td><td>{pct(st.pPlayoffs)} <span className="meta">±{(st.sePlayoffs * 100).toFixed(1)}</span></td></tr><tr><td className="l">Home playoff</td><td>{pct(st.pHomePlayoff)}</td></tr><tr><td className="l">Championship</td><td>{pct(st.pChampion, 1)}</td></tr></tbody></table> : <Empty>No simulation (season finished, no playoffs or too little data).</Empty>}<p className="meta">3,000 simulations; <Link to={`/competitions?comp=${encodeURIComponent(compId)}`}>run your own</Link>.</p></Card>
        <Card title="Player milestones coming up">{miles.length ? <ul style={{ margin: 0, paddingLeft: 18 }}>{miles.map((m) => <li key={m.pid + m.k}><Link to={`/players/${encodeURIComponent(m.pid)}`}>{bundle.players.find((p) => p.id === m.pid)?.name}</Link>: {m.n - m.cur} {m.k} from {m.n} (has {m.cur})</li>)}</ul> : <Empty>No milestones within reach in the recorded data.</Empty>}<p className="meta">Counts only seasons with player statistics.</p></Card>
        <Card title="News &amp; injuries"><p>Injuries: <span className="muted">no verified injury source is ingested, so none is shown.</span></p><p className="meta">News: see official links on the Home dashboard; RugbyHub has no news feed.</p></Card>
        <Card title="Fixtures & results" ><div>{ms.slice(-6).map((m) => <MatchRow key={m.id} m={m} showDate />)}{ms.filter((m) => !isFinished(m) && m.status !== 'live').slice(0, 4).map((m) => <MatchRow key={m.id} m={m} showDate />)}</div></Card>
      </div>
      <p className="meta">Other followed teams: {prefs.favouriteTeams.slice(1).map((id) => <span key={id}><TeamLink id={id} />{' '}</span>)}</p>
    </div>
  );
}
