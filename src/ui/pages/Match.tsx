import { useMemo, useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import type { Id, Match, MatchEvent, Prediction } from '../../domain/types';
import { keyMoments, liveWinProbability, recentScoring, scoreProgression } from '../../engine/live';
import { MODELS } from '../../engine/models';
import { METRICS, allMetrics, computeMetric, teamSamples } from '../../engine/metrics';
import { predictFromScoreFit } from '../../engine/scoreModel';
import { formatDateTime, localDate, zoneLabel } from '../../engine/timezone';
import { eloTimeline, fittedModel, headlineModelId, scoreFit, standingsFor, competitionSeasons } from '../../store/derive';
import { useData } from '../../store/data';
import { usePrefs } from '../../store/prefs';
import { Card, CoveragePill, Empty, Estimate, FormBadges, MatchRow, ProbBar, StatusBlock, Tabs, TeamLink } from '../components';
import { BarList, Histogram, LineChart } from '../charts';
import { formOf, headToHead, isFinished, num, pct, teamMatches } from '../helpers';

type Tab = 'preview' | 'live' | 'report' | 'timeline' | 'recap';

export default function MatchPage() {
  const { id = '' } = useParams();
  const { bundle, d } = useData();
  const m = d.matchById.get(decodeURIComponent(id));
  const [tab, setTab] = useState<Tab | undefined>();
  if (!m) return <Empty>Match not found.</Empty>;
  const finished = isFinished(m), live = m.status === 'live';
  const tabs: { id: Tab; label: string }[] = [
    ...(!finished ? [{ id: 'preview' as Tab, label: 'Preview' }] : []),
    ...(live ? [{ id: 'live' as Tab, label: 'Live centre' }] : []),
    ...(finished ? [{ id: 'report' as Tab, label: 'Match report' }, { id: 'recap' as Tab, label: 'Recap card' }, { id: 'preview' as Tab, label: 'Pre-match view' }] : []),
    { id: 'timeline', label: 'Timeline' },
  ];
  const cur = tab ?? (live ? 'live' : finished ? 'report' : 'preview');
  const comp = d.compById.get(m.competitionId);
  const { prefs } = usePrefs();
  return (
    <div>
      <p className="meta"><Link to="/scores">Scores</Link> › {comp?.name} · {d.seasonById.get(m.seasonId)?.label} · Round {m.round}</p>
      <Card title={<span className="row"><TeamLink id={m.homeId} /> <span className="muted">v</span> <TeamLink id={m.awayId} /></span>} right={<CoveragePill coverage={m.coverage} />}>
        <div className="spread" style={{ alignItems: 'flex-start' }}>
          <div>
            {m.score && (finished || live) ? <div className="big">{m.score.home} – {m.score.away}</div> : <div className="big" style={{ fontSize: '1.5rem' }}>{formatDateTime(m.kickoffUtc, prefs.timeZone)} <span className="meta">{zoneLabel(m.kickoffUtc, prefs.timeZone)}</span></div>}
            <div className="meta">{m.score?.halfTimeHome !== undefined && `Half-time ${m.score.halfTimeHome}–${m.score.halfTimeAway} · `}{m.referee ? `Referee ${m.referee} · ` : 'Referee not yet available · '}{m.venueId ? d.matchById && bundle.venues.find((v) => v.id === m.venueId)?.name : 'Venue unknown'}{m.neutral ? ' (neutral)' : ''}</div>
            <div className="meta">{m.broadcast ? `Broadcast: ${m.broadcast.text}${m.broadcast.verified ? '' : ' (unverified)'}` : 'Broadcast information: not available from the data source.'}</div>
          </div>
          <StatusBlock m={m} />
        </div>
      </Card>
      <div style={{ height: 12 }} />
      <Tabs tabs={tabs} value={cur} onChange={setTab} />
      {cur === 'preview' && <Preview m={m} />}
      {cur === 'live' && <Live m={m} />}
      {cur === 'report' && <Report m={m} />}
      {cur === 'timeline' && <Timeline m={m} />}
      {cur === 'recap' && <Recap m={m} />}
    </div>
  );
}

function useMatchEvents(m: Match): MatchEvent[] {
  const { bundle } = useData();
  return useMemo(() => bundle.events.filter((e) => e.matchId === m.id).sort((a, b) => a.minute - b.minute), [bundle, m.id]);
}

function LineupBlock({ m }: { m: Match }) {
  const { bundle, d } = useData();
  const lineup = (teamId: Id, side: 'home' | 'away') => {
    const conf = m.lineups?.[side];
    if (conf) return { confirmed: conf.confirmed, ids: conf.players.map((p) => p.playerId) };
    // Projected: starters from this team's most recent finished match with player stats. Clearly labelled as projection.
    const last = teamMatches(teamId, bundle.matches).filter((x) => isFinished(x) && x.kickoffUtc < m.kickoffUtc).at(-1);
    const rows = last ? bundle.playerStats.filter((r) => r.matchId === last.id && r.teamId === teamId).sort((a, b) => a.shirt - b.shirt) : [];
    return { confirmed: false, ids: rows.map((r) => r.playerId) };
  };
  const pn = (id: Id) => bundle.players.find((p) => p.id === id);
  return (
    <div className="grid cols-2">
      {(['home', 'away'] as const).map((side) => {
        const teamId = side === 'home' ? m.homeId : m.awayId, l = lineup(teamId, side);
        return (
          <div key={side}>
            <h3>{d.teamById.get(teamId)?.name} <span className={`pill ${l.confirmed ? 'good' : ''}`}>{l.confirmed ? 'Confirmed selection' : l.ids.length ? 'Projected (last match’s XV)' : 'No selection data'}</span></h3>
            {l.ids.length ? <ol style={{ margin: 0, paddingLeft: 22, columns: 2, fontSize: '.88rem' }}>{l.ids.map((id) => <li key={id}><Link to={`/players/${encodeURIComponent(id)}`}>{pn(id)?.name ?? id}</Link> <span className="meta">{pn(id)?.position}</span></li>)}</ol> : <Empty>Team not yet announced and no previous line-up with player data.</Empty>}
          </div>
        );
      })}
    </div>
  );
}

function Preview({ m }: { m: Match }) {
  const { bundle, d } = useData();
  const { prefs } = usePrefs();
  const seasonMs = bundle.matches.filter((x) => x.seasonId === m.seasonId);
  const compMs = bundle.matches.filter((x) => x.competitionId === m.competitionId);
  const asOf = m.status === 'finished' ? m.kickoffUtc : d.now;
  const h = formOf(m.homeId, compMs, 10, m.kickoffUtc), a = formOf(m.awayId, compMs, 10, m.kickoffUtc);
  const h2h = headToHead(m.homeId, m.awayId, bundle.matches, m.kickoffUtc);
  const season = d.seasonById.get(m.seasonId)!;
  const table = standingsFor(bundle, season);
  const rowOf = (id: Id) => table.find((r) => r.teamId === id);
  const hr = rowOf(m.homeId), ar = rowOf(m.awayId);
  const elo = eloTimeline(bundle, m.competitionId);
  const hid = headlineModelId(bundle, m.competitionId);
  const ctx = { matchId: m.id, homeId: m.homeId, awayId: m.awayId, competitionId: m.competitionId, kickoffUtc: m.kickoffUtc, neutral: m.neutral };
  // Finished matches: show the PRESERVED pre-match snapshot only. Upcoming: compute now from results known now.
  const snaps = bundle.predictionSnapshots.filter((s) => s.matchId === m.id);
  const preds: Prediction[] = m.status === 'finished' ? snaps : MODELS.map((mo) => fittedModel(bundle, m.competitionId, mo.id, d.now).predict(ctx, d.now));
  const head = preds.find((p) => p.modelId === hid) ?? preds.find((p) => p.modelId === 'elo') ?? preds[0];
  const fit = scoreFit(bundle, m.competitionId, d.now);
  const dist = useMemo(() => (fit && m.status !== 'finished' ? predictFromScoreFit(fit, ctx, d.now, 'score', 4000).margins : []), [fit, m.id]); // eslint-disable-line react-hooks/exhaustive-deps
  const restDays = (id: Id) => { const last = teamMatches(id, bundle.matches).filter((x) => isFinished(x) && x.kickoffUtc < m.kickoffUtc).at(-1); return last ? (Date.parse(m.kickoffUtc) - Date.parse(last.kickoffUtc)) / 86_400_000 : undefined; };
  const homeRec = (id: Id) => { const x = compMs.filter((y) => isFinished(y) && y.homeId === id && y.kickoffUtc < m.kickoffUtc); return `${x.filter((y) => y.score!.home > y.score!.away).length}-${x.filter((y) => y.score!.home === y.score!.away).length}-${x.filter((y) => y.score!.home < y.score!.away).length}`; };
  const awayRec = (id: Id) => { const x = compMs.filter((y) => isFinished(y) && y.awayId === id && y.kickoffUtc < m.kickoffUtc); return `${x.filter((y) => y.score!.away > y.score!.home).length}-${x.filter((y) => y.score!.home === y.score!.away).length}-${x.filter((y) => y.score!.away < y.score!.home).length}`; };
  const metricRow = (id: Id) => allMetrics(id, seasonMs.filter((x) => x.kickoffUtc < m.kickoffUtc), bundle.teamStats);
  const hm = metricRow(m.homeId), am = metricRow(m.awayId);
  const keyMetrics = ['pointsPerMatch', 'pointsConcededPerMatch', 'triesPerMatch', 'triesConcededPerMatch', 'tackleCompletion', 'scrumSuccess', 'lineoutSuccess', 'penaltiesConcededPerMatch'];
  void asOf; void prefs;
  return (
    <div className="grid">
      <div className="grid cols-2">
        <Card title="Predicted outcome" right={head && <span className="pill">{MODELS.find((x) => x.id === head.modelId)?.name.split(' — ')[1] ?? head.modelId}</span>}>
          {head ? (
            <>
              <ProbBar h={head.pHome} d={head.pDraw} a={head.pAway} hl={d.teamById.get(m.homeId)?.short ?? 'H'} al={d.teamById.get(m.awayId)?.short ?? 'A'} />
              <p>Expected score <b>{num(head.expHome)}–{num(head.expAway)}</b> · expected home margin <b>{head.expMargin > 0 ? '+' : ''}{num(head.expMargin)}</b> · 80% interval {num(head.marginLo, 0)} to {num(head.marginHi, 0)}.</p>
              <Estimate />
              {m.status === 'finished' && <p className="meta">Preserved pre-match snapshot made {formatDateTime(head.madeAt, prefs.timeZone)}.</p>}
            </>
          ) : <Empty>{m.status === 'finished' ? 'No pre-match prediction snapshot was preserved for this match. RugbyHub does not back-fill predictions after the result is known.' : 'Not enough completed matches to fit a model.'}</Empty>}
        </Card>
        <Card title="Model comparison">
          {preds.length ? <table><thead><tr><th>Model</th><th>Home</th><th>Draw</th><th>Away</th><th>Margin</th></tr></thead><tbody>{preds.map((p) => <tr key={p.modelId} className={p.modelId === hid ? 'hl' : ''}><td>{MODELS.find((x) => x.id === p.modelId)?.name ?? p.modelId}</td><td>{pct(p.pHome)}</td><td>{pct(p.pDraw, 1)}</td><td>{pct(p.pAway)}</td><td>{p.expMargin > 0 ? '+' : ''}{num(p.expMargin)}</td></tr>)}</tbody></table> : <Empty>No predictions.</Empty>}
          <p className="meta">Highlighted = model with the best out-of-sample log loss for this competition. If models disagree, treat all as uncertain.</p>
        </Card>
      </div>
      {head && <Card title="What drives this prediction"><table><tbody>{head.factors.map((f) => <tr key={f.label}><td className="l">{f.label}</td><td>{f.value}</td><td className="muted">{f.effect > 0 ? '+' : ''}{num(f.effect, 2)} {head.modelId === 'baseline' ? '' : head.modelId === 'score' ? '' : 'pts'}</td></tr>)}</tbody></table><p className="meta">Effects are in the model’s own units; positive favours the home side. Factors not modelled: weather, travel, squad availability (no verified source ingested).</p></Card>}
      {dist.length > 0 && <Card title="Margin distribution (component score model)"><Histogram values={dist} title="Simulated home margin distribution" markers={[{ x: 0, label: 'draw' }]} xLabel="home margin (pts)" /><p className="meta">4,000 draws from tries, conversions, penalties and drop goals with shared tempo; seed fixed per match so it does not change on reload.</p></Card>}
      <div className="grid cols-2">
        <Card title="Form (last 10)">
          {[m.homeId, m.awayId].map((id) => { const f = formOf(id, compMs, 10, m.kickoffUtc); return <div key={id} className="spread"><TeamLink id={id} /><span><FormBadges results={f.slice(-5).map((x) => x.r)} /> <span className="meta">last 10: {f.filter((x) => x.r === 'W').length}W {f.filter((x) => x.r === 'D').length}D {f.filter((x) => x.r === 'L').length}L</span></span></div>; })}
          <p className="meta">Home {restDays(m.homeId) !== undefined ? `rest ${num(restDays(m.homeId), 0)} d` : 'rest n/a'} · Away {restDays(m.awayId) !== undefined ? `rest ${num(restDays(m.awayId), 0)} d` : 'rest n/a'} · Travel: not modelled (no verified travel data).</p>
          <table><thead><tr><th></th><th>Home team</th><th>Away team</th></tr></thead><tbody>
            <tr><td className="l">Home record (W-D-L)</td><td>{homeRec(m.homeId)}</td><td>{homeRec(m.awayId)}</td></tr>
            <tr><td className="l">Away record (W-D-L)</td><td>{awayRec(m.homeId)}</td><td>{awayRec(m.awayId)}</td></tr>
            <tr><td className="l">Standing (calculated)</td><td>{hr ? `${hr.rank}. ${hr.points} pts` : '—'}</td><td>{ar ? `${ar.rank}. ${ar.points} pts` : '—'}</td></tr>
            <tr><td className="l">Elo rating (internal)</td><td>{num(elo.ratings.get(m.homeId), 0)}</td><td>{num(elo.ratings.get(m.awayId), 0)}</td></tr>
            <tr><td className="l">Last-5 form</td><td><FormBadges results={h.slice(-5).map((x) => x.r)} /></td><td><FormBadges results={a.slice(-5).map((x) => x.r)} /></td></tr>
          </tbody></table>
        </Card>
        <Card title="Head-to-head" right={<span className="meta">{h2h.matches.length} meetings in dataset</span>}>
          {h2h.matches.length ? <><p><b>{d.teamById.get(m.homeId)?.short}</b> {h2h.aw}W · {h2h.d}D · <b>{d.teamById.get(m.awayId)?.short}</b> {h2h.bw}W · points {h2h.pa}–{h2h.pb}</p>{h2h.matches.slice(0, 5).map((x) => <MatchRow key={x.id} m={x} showDate />)}</> : <Empty>No previous meetings in this dataset.</Empty>}
        </Card>
      </div>
      <Card title="Key statistical differences (season to date)">
        <table><thead><tr><th className="l">Metric</th><th>{d.teamById.get(m.homeId)?.short}</th><th>{d.teamById.get(m.awayId)?.short}</th><th>Coverage</th></tr></thead><tbody>
          {keyMetrics.map((k) => { const def = METRICS.find((x) => x.id === k)!; const x = hm[k]!, y = am[k]!; return <tr key={k}><td className="l" title={def.definition}>{def.label}</td><td>{num(x.value)}</td><td>{num(y.value)}</td><td className="meta">{x.used}/{x.total} · {y.used}/{y.total}</td></tr>; })}
        </tbody></table>
        <p className="meta">“—” means the statistic was not supplied for any completed match, not zero. Coverage = matches with data / matches played.</p>
      </Card>
      <Card title="Line-ups"><LineupBlock m={m} /><p className="meta">Player availability and injuries: no verified source is ingested, so none is shown.</p></Card>
    </div>
  );
}

function Live({ m }: { m: Match }) {
  const { bundle, d } = useData();
  const events = useMatchEvents(m);
  const fit = scoreFit(bundle, m.competitionId, d.now);
  const prog = scoreProgression(events, m.homeId);
  const minute = m.live?.minute ?? 0;
  const wp = fit && m.score ? liveWinProbability(fit, { homeId: m.homeId, awayId: m.awayId, neutral: m.neutral, minute, home: m.score.home, away: m.score.away }) : undefined;
  const rec = recentScoring(events, m.homeId, minute);
  const scoring = events.filter((e) => ['try', 'conversion', 'penalty-goal', 'drop-goal', 'yellow-card', 'red-card'].includes(e.type));
  return (
    <div className="grid">
      <div className="banner info">Live data from the provider, last updated {m.live ? m.live.updatedAt.slice(11, 19) + ' UTC' : 'unknown'}{m.live?.delayedBySeconds ? `, delayed ${m.live.delayedBySeconds}s` : ''}. This match’s data coverage is “{m.coverage}”: score, clock and scoring/card events. <b>Possession, territory, live team and player statistics are not supplied</b> and are not shown.</div>
      <div className="grid cols-2">
        <Card title="Win probability (model estimate)">{wp ? <><ProbBar h={wp.pHome} d={wp.pDraw} a={wp.pAway} hl={d.teamById.get(m.homeId)?.short ?? ''} al={d.teamById.get(m.awayId)?.short ?? ''} /><p className="meta">Pre-match scoring model scaled to the {80 - minute} minutes remaining, added to the current score. Ignores cards, injuries and momentum.</p></> : <Empty>Not enough data for a model.</Empty>}</Card>
        <Card title="Recent scoring">Last 10 minutes: <b>{d.teamById.get(m.homeId)?.short} {rec.home}</b> – <b>{rec.away} {d.teamById.get(m.awayId)?.short}</b><p className="meta">A scoring-recency indicator from events, not a tracked momentum measure.</p></Card>
      </div>
      <Card title="Score progression"><LineChart title="Score progression" series={[{ name: d.teamById.get(m.homeId)?.short ?? 'Home', points: prog.map((p) => ({ x: p.minute, y: p.home })) }, { name: d.teamById.get(m.awayId)?.short ?? 'Away', points: prog.map((p) => ({ x: p.minute, y: p.away })) }]} xTicks={[0, 20, 40, 60, 80].map((x) => ({ x, label: `${x}'` }))} /></Card>
      <Card title="Events"><EventList events={scoring} m={m} /></Card>
    </div>
  );
}

function EventList({ events, m }: { events: MatchEvent[]; m: Match }) {
  const { bundle, d } = useData();
  const label: Record<string, string> = { try: 'Try', conversion: 'Conversion', 'penalty-goal': 'Penalty goal', 'drop-goal': 'Drop goal', 'yellow-card': 'Yellow card', 'red-card': 'Red card', 'missed-kick': 'Kick missed', 'penalty-try': 'Penalty try', substitution: 'Substitution' };
  if (!events.length) return <Empty>No event-level data for this match. The data source supplied {m.coverage === 'results' || m.coverage === 'scoring' ? 'only results' : 'no events'}.</Empty>;
  return <ul className="timeline">{events.map((e) => <li key={e.id}><b>{e.minute}'</b><span>{label[e.type] ?? e.type} — {d.teamById.get(e.teamId)?.short}{e.playerId ? ` · ${bundle.players.find((p) => p.id === e.playerId)?.name ?? ''}` : ''}</span></li>)}</ul>;
}

function Timeline({ m }: { m: Match }) {
  const events = useMatchEvents(m);
  return <Card title="Match timeline"><EventList events={events.filter((e) => e.type !== 'missed-kick')} m={m} /></Card>;
}

function StatBar({ label, h, a, fmt = (v: number) => v.toFixed(0), lowerBetter }: { label: string; h?: number; a?: number; fmt?: (v: number) => string; lowerBetter?: boolean }) {
  if (h === undefined || a === undefined) return <div className="stat-bar"><span /><span className="name">{label}</span><span className="meta">not supplied</span></div>;
  const tot = h + a || 1, hw = (h / tot) * 100, aw = (a / tot) * 100;
  const hBetter = lowerBetter ? h < a : h > a;
  return (
    <div className="stat-bar"><span className="right">{fmt(h)}</span><span className="name">{label}<span className="bar" style={{ display: 'flex', marginTop: 2 }}><span className="fill l" style={{ width: `${hw / 2}%`, right: '50%', background: hBetter ? 'var(--c1)' : 'var(--muted)' }} /><span className="fill r" style={{ width: `${aw / 2}%`, left: '50%', background: !hBetter && h !== a ? 'var(--c2)' : 'var(--muted)' }} /></span></span><span>{fmt(a)}</span></div>
  );
}

function Report({ m }: { m: Match }) {
  const { bundle, d } = useData();
  const events = useMatchEvents(m);
  const hs = bundle.teamStats.find((s) => s.matchId === m.id && s.teamId === m.homeId), as = bundle.teamStats.find((s) => s.matchId === m.id && s.teamId === m.awayId);
  const rows = bundle.playerStats.filter((r) => r.matchId === m.id);
  const names = (id: Id) => d.teamById.get(id)?.short ?? id;
  const moments = keyMoments(events, m.homeId, names);
  const prog = scoreProgression(events, m.homeId);
  const stand = [...rows].sort((a, b) => (b.points ?? 0) + (b.tries ?? 0) * 2 + (b.metresGained ?? 0) / 20 + (b.tackles ?? 0) / 4 - ((a.points ?? 0) + (a.tries ?? 0) * 2 + (a.metresGained ?? 0) / 20 + (a.tackles ?? 0) / 4)).slice(0, 5);
  const snap = bundle.predictionSnapshots.filter((s) => s.matchId === m.id);
  const hid = headlineModelId(bundle, m.competitionId);
  const ps = snap.find((s) => s.modelId === hid) ?? snap.find((s) => s.modelId === 'elo');
  const mt = (id: Id, k: string) => { const x = METRICS.find((q) => q.id === k)!; return computeMetric(x, teamSamples(id, [m], bundle.teamStats)).value; };
  const sc = m.scoring;
  const actualMargin = m.score!.home - m.score!.away;
  return (
    <div className="grid">
      <div className="grid cols-2">
        <Card title="Score summary">
          <p>{d.teamById.get(m.homeId)?.name} <b>{m.score!.home}</b> – <b>{m.score!.away}</b> {d.teamById.get(m.awayId)?.name}{m.score!.halfTimeHome !== undefined && <span className="muted"> (half-time {m.score!.halfTimeHome}–{m.score!.halfTimeAway})</span>}</p>
          {sc?.home.tries !== undefined ? <table><thead><tr><th></th><th>Tries</th><th>Con</th><th>Pen</th><th>Drop</th></tr></thead><tbody>{(['home', 'away'] as const).map((s) => <tr key={s}><td className="l">{names(s === 'home' ? m.homeId : m.awayId)}</td><td>{sc[s].tries ?? '—'}</td><td>{sc[s].conversions ?? '—'}</td><td>{sc[s].penaltyGoals ?? '—'}</td><td>{sc[s].dropGoals ?? '—'}</td></tr>)}</tbody></table> : <p className="meta">No scoring breakdown (tries/kicks) supplied for this match.</p>}
        </Card>
        <Card title="Pre-match prediction vs result">
          {ps ? <><ProbBar h={ps.pHome} d={ps.pDraw} a={ps.pAway} hl={names(m.homeId)} al={names(m.awayId)} /><p>Predicted margin <b>{ps.expMargin > 0 ? '+' : ''}{num(ps.expMargin)}</b>, actual <b>{actualMargin > 0 ? '+' : ''}{actualMargin}</b> ({Math.abs(actualMargin - ps.expMargin) <= (ps.marginHi - ps.marginLo) / 2 ? 'inside' : 'outside'} the 80% interval). Result probability was {pct(actualMargin > 0 ? ps.pHome : actualMargin < 0 ? ps.pAway : ps.pDraw, 1)}.</p><p className="meta">Snapshot preserved before kick-off ({ps.madeAt.slice(0, 16).replace('T', ' ')} UTC).</p></> : <Empty>No preserved pre-match snapshot for this match; none is reconstructed afterwards.</Empty>}
        </Card>
      </div>
      <div className="grid cols-2">
        <Card title="Scoring timeline">{events.length ? <LineChart title="Score progression" series={[{ name: names(m.homeId), points: prog.map((p) => ({ x: p.minute, y: p.home })) }, { name: names(m.awayId), points: prog.map((p) => ({ x: p.minute, y: p.away })) }]} xTicks={[0, 20, 40, 60, 80].map((x) => ({ x, label: `${x}'` }))} /> : <Empty>No event-level data for this match.</Empty>}</Card>
        <Card title="Turning points (from event data)">{events.length ? (moments.length ? <ul className="timeline">{moments.map((k, i) => <li key={i}><b>{k.minute}'</b><span>{k.text}</span></li>)}</ul> : <p className="muted">No lead changes, 14-point unanswered runs or red cards recorded.</p>) : <Empty>Turning points need event data, which this match lacks.</Empty>}<p className="meta">Only moments directly visible in the events are listed; no causal claims are made.</p></Card>
      </div>
      <Card title="Team statistics">
        {hs && as ? <>
          <StatBar label="Possession %" h={hs.possessionPct} a={as.possessionPct} />
          <StatBar label="Territory %" h={hs.territoryPct} a={as.territoryPct} />
          <StatBar label="Carries" h={hs.carries} a={as.carries} />
          <StatBar label="Metres gained" h={hs.metresGained} a={as.metresGained} />
          <StatBar label="Line breaks" h={hs.lineBreaks} a={as.lineBreaks} />
          <StatBar label="Tackles made" h={hs.tacklesMade} a={as.tacklesMade} />
          <StatBar label="Turnovers won" h={hs.turnoversWon} a={as.turnoversWon} />
          <StatBar label="Penalties conceded" h={hs.penaltiesConceded} a={as.penaltiesConceded} lowerBetter />
          <StatBar label="Scrums won / put in" h={hs.scrumsWon !== undefined && hs.scrumsPut ? (hs.scrumsWon / hs.scrumsPut) * 100 : undefined} a={as.scrumsWon !== undefined && as.scrumsPut ? (as.scrumsWon / as.scrumsPut) * 100 : undefined} fmt={(v) => `${v.toFixed(0)}%`} />
          <StatBar label="Lineouts won / thrown" h={hs.lineoutsWon !== undefined && hs.lineoutsThrown ? (hs.lineoutsWon / hs.lineoutsThrown) * 100 : undefined} a={as.lineoutsWon !== undefined && as.lineoutsThrown ? (as.lineoutsWon / as.lineoutsThrown) * 100 : undefined} fmt={(v) => `${v.toFixed(0)}%`} />
          <StatBar label="Lineout steals" h={hs.lineoutSteals} a={as.lineoutSteals} />
          <StatBar label="Points per 22 entry" h={mt(m.homeId, 'pointsPer22Entry')} a={mt(m.awayId, 'pointsPer22Entry')} fmt={(v) => v.toFixed(2)} />
          <StatBar label="Goal-kicking %" h={mt(m.homeId, 'goalKicking')} a={mt(m.awayId, 'goalKicking')} fmt={(v) => `${v.toFixed(0)}%`} />
          <p className="meta">Observed provider statistics only. A bar reads “not supplied” when the source did not record that statistic.</p>
        </> : <Empty>No team statistics for this match (coverage: {m.coverage}).</Empty>}
      </Card>
      <Card title="Standout performances">{stand.length ? <table><thead><tr><th>Player</th><th>Min</th><th>Tries</th><th>Pts</th><th>Tackles</th><th>Metres</th></tr></thead><tbody>{stand.map((r) => <tr key={r.playerId}><td className="l"><Link to={`/players/${encodeURIComponent(r.playerId)}`}>{bundle.players.find((p) => p.id === r.playerId)?.name}</Link> <span className="meta">{names(r.teamId)}</span></td><td>{r.minutes ?? '—'}</td><td>{r.tries ?? '—'}</td><td>{r.points ?? '—'}</td><td>{r.tackles ?? '—'}</td><td>{r.metresGained ?? '—'}</td></tr>)}</tbody></table> : <Empty>No player statistics for this match.</Empty>}<p className="meta">Ordered by a simple contribution score (points, tries, metres, tackles). It is descriptive, not a rating.</p></Card>
      <Card title="Discipline">{hs && as ? <p>Penalties conceded {names(m.homeId)} {hs.penaltiesConceded ?? '—'} · {names(m.awayId)} {as.penaltiesConceded ?? '—'}. Cards (from events): {events.filter((e) => e.type === 'yellow-card').length} yellow, {events.filter((e) => e.type === 'red-card').length} red.</p> : <p className="muted">Discipline data not supplied for this match.</p>}</Card>
    </div>
  );
}

function Recap({ m }: { m: Match }) {
  const { bundle, d } = useData();
  const rows = bundle.playerStats.filter((r) => r.matchId === m.id);
  const top = [...rows].sort((a, b) => (b.points ?? 0) - (a.points ?? 0))[0];
  const hn = d.teamById.get(m.homeId)?.name ?? '', an = d.teamById.get(m.awayId)?.name ?? '';
  const text = `${hn} ${m.score!.home}–${m.score!.away} ${an} · ${d.compById.get(m.competitionId)?.short} R${m.round} · ${localDate(m.kickoffUtc)}${bundle.synthetic ? ' · SYNTHETIC DEMO DATA' : ''}`;
  const [msg, setMsg] = useState('');
  const download = () => {
    const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="1080" height="540" viewBox="0 0 1080 540"><defs><linearGradient id="g" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="#0b1d16"/><stop offset="1" stop-color="#1b4a36"/></linearGradient></defs><rect width="1080" height="540" rx="32" fill="url(#g)"/><text x="60" y="90" fill="#d9a441" font-family="sans-serif" font-size="34" font-weight="700">RugbyHub</text><text x="60" y="140" fill="#cfe3d6" font-family="sans-serif" font-size="26">${esc(d.compById.get(m.competitionId)?.short ?? '')} · Round ${m.round}</text><text x="60" y="270" fill="#fff" font-family="sans-serif" font-size="44" font-weight="700">${esc(hn)}</text><text x="60" y="340" fill="#fff" font-family="sans-serif" font-size="44" font-weight="700">${esc(an)}</text><text x="900" y="270" fill="#fff" font-family="sans-serif" font-size="64" font-weight="800" text-anchor="end">${m.score!.home}</text><text x="900" y="340" fill="#fff" font-family="sans-serif" font-size="64" font-weight="800" text-anchor="end">${m.score!.away}</text>${top ? `<text x="60" y="430" fill="#cfe3d6" font-family="sans-serif" font-size="24">Top points: ${esc(bundle.players.find((p) => p.id === top.playerId)?.name ?? '')} (${top.points})</text>` : ''}<text x="60" y="500" fill="#e9c46a" font-family="sans-serif" font-size="20">${bundle.synthetic ? 'SYNTHETIC DEMO DATA — not a real match' : 'rugbyhub'}</text></svg>`;
    const img = new Image();
    img.onload = () => { try { const c = document.createElement('canvas'); c.width = 1080; c.height = 540; c.getContext('2d')!.drawImage(img, 0, 0); const a = document.createElement('a'); a.download = 'rugbyhub-recap.png'; a.href = c.toDataURL('image/png'); a.click(); setMsg('Saved.'); } catch { setMsg('Could not render the image in this browser.'); } };
    img.onerror = () => setMsg('Could not render the image in this browser.');
    img.src = `data:image/svg+xml;charset=utf-8,${encodeURIComponent(svg)}`;
  };
  return (
    <Card title="Shareable recap card">
      <div className="recap" data-testid="recap-card">
        <div className="meta" style={{ color: '#cfe3d6' }}>{d.compById.get(m.competitionId)?.short} · Round {m.round} · {localDate(m.kickoffUtc)}</div>
        <div className="spread"><b>{hn}</b><span className="score">{m.score!.home}</span></div>
        <div className="spread"><b>{an}</b><span className="score">{m.score!.away}</span></div>
        {top && <div className="meta" style={{ color: '#cfe3d6' }}>Top points: {bundle.players.find((p) => p.id === top.playerId)?.name} ({top.points})</div>}
        {bundle.synthetic && <div className="meta" style={{ color: '#e9c46a' }}>SYNTHETIC DEMO DATA</div>}
      </div>
      <div className="row" style={{ marginTop: 10 }}>
        <button onClick={() => navigator.clipboard?.writeText(text).then(() => setMsg('Copied.'), () => setMsg('Copy not available.'))}>Copy text</button>
        <button onClick={download}>Download PNG</button><span className="meta" role="status">{msg}</span>
      </div>
    </Card>
  );
}
const esc = (s: string) => s.replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`);
void BarList;
void competitionSeasons;
