import { useState } from 'react';
import type { Id, Match } from '../../domain/types';
import { MENS_WORLD_CUP_FINALS, WOMENS_WORLD_CUP_FINALS, worldCupTitles } from '../../data/reference';
import { eloTimeline } from '../../store/derive';
import { useData } from '../../store/data';
import { Card, Empty, MatchRow, TeamLink } from '../components';
import { LineChart, colour, BarList } from '../charts';
import { headToHead, isFinished, num, pct } from '../helpers';

export default function Rankings() {
  const { bundle, d } = useData();
  const comps = bundle.competitions;
  const [compId, setCompId] = useState(comps.find((c) => c.level === 'international')?.id ?? comps[0]?.id ?? '');
  const official = bundle.rankings.filter((r) => r.kind === 'official');
  const elo = eloTimeline(bundle, compId);
  const teams = [...elo.ratings.entries()].sort((a, b) => b[1] - a[1]);
  const ms = bundle.matches.filter((m) => m.competitionId === compId && isFinished(m));
  const [a, setA] = useState(teams[0]?.[0] ?? ''), [b, setB] = useState(teams[1]?.[0] ?? '');
  const h = a && b ? headToHead(a, b, ms) : undefined;
  const ticks = (() => { const xs = elo.history.map((x) => Date.parse(x.date) / 86_400_000); return xs.length ? [Math.min(...xs), Math.max(...xs)].map((x) => ({ x, label: new Date(x * 86_400_000).toISOString().slice(0, 7) })) : []; })();
  const series = teams.slice(0, 6).map(([id], i) => ({ name: d.teamById.get(id)?.short ?? id, colour: colour(i), points: elo.history.filter((x) => x.teamId === id).map((x) => ({ x: Date.parse(x.date) / 86_400_000, y: x.elo })) }));
  const margin = (m: Match) => Math.abs(m.score!.home - m.score!.away);
  const biggest = [...ms].sort((x, y) => margin(y) - margin(x)).slice(0, 5);
  const upsets = elo.trace.filter((t) => t.margin !== 0).map((t) => ({ t, p: t.margin > 0 ? t.expected : 1 - t.expected })).sort((x, y) => x.p - y.p).slice(0, 5);
  // Longest winning streaks (any team) in this dataset.
  const streaks = teams.map(([id]) => { let best = 0, cur = 0; for (const m of ms.filter((x) => x.homeId === id || x.awayId === id).sort((x, y) => x.kickoffUtc.localeCompare(y.kickoffUtc))) { const mine = m.homeId === id ? m.score!.home - m.score!.away : m.score!.away - m.score!.home; cur = mine > 0 ? cur + 1 : 0; best = Math.max(best, cur); } return { id, best }; }).sort((x, y) => y.best - x.best).slice(0, 5);
  const titlesM = worldCupTitles(MENS_WORLD_CUP_FINALS), titlesW = worldCupTitles(WOMENS_WORLD_CUP_FINALS);
  return (
    <div>
      <h1>Rankings &amp; international history</h1>
      <Card title="Official World Rugby rankings">
        {official.length ? <p>{official.length} official snapshots ingested.</p> : <Empty>No official World Rugby rankings are ingested in this dataset. They are published by World Rugby and are kept strictly separate from RugbyHub’s internal ratings. RugbyHub does not recompute them: the official method was not verified for this build, so no “unofficial calculator” is offered.</Empty>}
      </Card>
      <div className="filters" style={{ marginTop: 14 }}><label className="field">Competition<select value={compId} onChange={(e) => setCompId(e.target.value)}>{comps.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}</select></label></div>
      <div className="grid cols-2">
        <Card title="Internal Elo ratings (unofficial)">
          {teams.length ? <table><thead><tr><th>#</th><th className="l">Team</th><th>Elo</th><th>Matches</th></tr></thead><tbody>{teams.map(([id, r], i) => <tr key={id}><td>{i + 1}</td><td className="l"><TeamLink id={id} /></td><td><b>{num(r, 0)}</b></td><td>{elo.matches.get(id)}</td></tr>)}</tbody></table> : <Empty>No completed matches.</Empty>}
          <p className="meta">RugbyHub’s own Elo for this competition (K={elo.params.k}, home advantage {elo.params.homeAdv}, tuned on this dataset’s results). Not World Rugby’s ranking points; scales are not comparable across competitions.</p>
        </Card>
        <Card title="Rating trends (top 6)"><LineChart title="Elo rating trends" series={series} xTicks={ticks} /></Card>
      </div>
      <div className="grid cols-2" style={{ marginTop: 14 }}>
        <Card title="Head-to-head" right={<span className="row"><select aria-label="Team A" value={a} onChange={(e) => setA(e.target.value)}>{teams.map(([id]) => <option key={id} value={id}>{d.teamById.get(id)?.name}</option>)}</select><select aria-label="Team B" value={b} onChange={(e) => setB(e.target.value)}>{teams.map(([id]) => <option key={id} value={id}>{d.teamById.get(id)?.name}</option>)}</select></span>}>
          {a === b ? <Empty>Pick two different teams.</Empty> : h && h.matches.length ? <><p><b>{h.aw}</b> – {h.d} – <b>{h.bw}</b> · points {h.pa}–{h.pb} ({pct(h.aw / h.matches.length)} A wins)</p>{h.matches.slice(0, 5).map((m) => <MatchRow key={m.id} m={m} showDate />)}</> : <Empty>No meetings in dataset.</Empty>}
        </Card>
        <Card title="Records in this dataset">
          <h3>Largest victories</h3>{biggest.map((m) => <MatchRow key={m.id} m={m} showDate />)}
          <h3 style={{ marginTop: 10 }}>Biggest upsets (lowest pre-match Elo win probability)</h3>
          <table><tbody>{upsets.map(({ t, p }) => { const m = d.matchById.get(t.matchId)!; return <tr key={t.matchId}><td className="l">{d.teamById.get(t.margin > 0 ? m.homeId : m.awayId)?.short} beat {d.teamById.get(t.margin > 0 ? m.awayId : m.homeId)?.short} {m.score!.home}–{m.score!.away}</td><td>{pct(p, 1)} chance</td></tr>; })}</tbody></table>
          <h3 style={{ marginTop: 10 }}>Longest winning streaks</h3>
          <BarList rows={streaks.map((s) => ({ label: d.teamById.get(s.id)?.name, value: s.best }))} format={(v) => String(v)} />
        </Card>
      </div>
      <div className="grid cols-2" style={{ marginTop: 14 }}>
        <Card title="Men’s Rugby World Cup — winners (curated, unverified)"><WC finals={MENS_WORLD_CUP_FINALS} titles={titlesM} /></Card>
        <Card title="Women’s Rugby World Cup — winners (curated, unverified)"><WC finals={WOMENS_WORLD_CUP_FINALS} titles={titlesW} /></Card>
      </div>
      <p className="meta">International player milestones, historical official-ranking changes and tournament-by-tournament rivalry records need ingested datasets (see roadmap).</p>
    </div>
  );
}

function WC({ finals, titles }: { finals: [number, string, string, string, string?][]; titles: Record<string, number> }) {
  return (<><table><thead><tr><th>Year</th><th className="l">Winner</th><th className="l">Runner-up</th><th>Score</th></tr></thead><tbody>{finals.map(([y, w, r, s]) => <tr key={y}><td>{y}</td><td className="l"><b>{w}</b></td><td className="l">{r}</td><td>{s}</td></tr>)}</tbody></table>
    <p className="meta">Titles: {Object.entries(titles).sort((x, y) => y[1] - x[1]).map(([k, v]) => `${k} ${v}`).join(' · ')}. Curated from general knowledge; verify against official records.</p></>);
}
void ({} as Id);
