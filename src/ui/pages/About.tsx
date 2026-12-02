import { METRICS } from '../../engine/metrics';
import { PROVIDERS } from '../../data/providers';
import { ROADMAP } from '../../data/roadmap';
import { useData } from '../../store/data';
import { Card } from '../components';

export default function About() {
  const { bundle, d } = useData();
  const groups = ['attack', 'defence', 'set-piece', 'discipline', 'kicking'] as const;
  return (
    <div>
      <h1>Data, methods &amp; roadmap</h1>
      <Card title="This dataset">
        <p>{bundle.synthetic ? <b>Synthetic demo data</b> : 'Ingested data'} · generated {bundle.generatedAt.slice(0, 16).replace('T', ' ')} UTC · {bundle.matches.length} matches, {bundle.teams.length} teams, {bundle.players.length} players.</p>
        <table><thead><tr><th className="l">Source</th><th className="l">Kind</th><th className="l">Licence / attribution</th></tr></thead><tbody>{bundle.sources.map((s) => <tr key={s.id}><td className="l">{s.name}</td><td className="l">{s.kind}</td><td className="l" style={{ whiteSpace: 'normal' }}>{s.licence}{s.attribution ? ` — ${s.attribution}` : ''}</td></tr>)}</tbody></table>
        <h3 style={{ marginTop: 12 }}>Coverage by season</h3>
        <table><thead><tr><th className="l">Season</th><th>Matches</th><th>Deepest coverage</th><th>Complete</th></tr></thead><tbody>{bundle.seasons.map((s) => <tr key={s.id}><td className="l">{d.compById.get(s.competitionId)?.short} {s.label}</td><td>{bundle.matches.filter((m) => m.seasonId === s.id).length}</td><td>{s.coverage}</td><td>{s.complete ? 'yes' : 'in progress'}</td></tr>)}</tbody></table>
      </Card>
      <div style={{ height: 14 }} />
      <Card title="Provider capability matrix">
        <p className="banner">Findings are from public web-search summaries and were <b>not</b> confirmed against official pages or live APIs from the build environment. Treat every cell as a lead to verify, especially licence and redistribution terms.</p>
        <div className="table-wrap"><table><thead><tr><th className="l">Provider</th><th className="l">Status</th><th>Fixtures</th><th>Live</th><th>Player stats</th><th>Events</th><th>Line-ups</th><th className="l">Pricing</th><th className="l">Limits</th></tr></thead>
          <tbody>{PROVIDERS.map((p) => <tr key={p.id}><td className="l" title={`${p.coverage} History: ${p.history} Licence: ${p.licence} ${p.notes}`}><b>{p.name}</b></td><td className="l">{p.status}</td><td>{p.fixtures}</td><td>{p.live}</td><td>{p.playerStats}</td><td>{p.events}</td><td>{p.lineups}</td><td className="l" style={{ whiteSpace: 'normal', minWidth: 200 }}>{p.pricing}</td><td className="l" style={{ whiteSpace: 'normal', minWidth: 160 }}>{p.rateLimit}</td></tr>)}</tbody></table></div>
        <p className="meta">Hover a provider name for coverage, licence and notes; full text in <code>docs/DATA_SOURCES.md</code>.</p>
      </Card>
      <div style={{ height: 14 }} />
      <Card title="Metric definitions" id="metrics">
        {groups.map((g) => <div key={g}><h3 style={{ textTransform: 'capitalize' }}>{g}</h3><table><thead><tr><th className="l">Metric</th><th className="l">Definition</th><th className="l">Requires</th><th className="l">Limitations</th></tr></thead><tbody>{METRICS.filter((m) => m.group === g).map((m) => <tr key={m.id}><td className="l"><b>{m.label}</b></td><td className="l" style={{ whiteSpace: 'normal' }}>{m.definition}</td><td className="l" style={{ whiteSpace: 'normal' }}>{m.requires.join(', ')}</td><td className="l" style={{ whiteSpace: 'normal' }}>{m.limitations}</td></tr>)}</tbody></table></div>)}
        <p className="meta">A metric is shown only when every input exists for the matches counted; otherwise it is “unavailable”, never zero. Predictive methodology: <code>docs/METHODOLOGY.md</code>.</p>
      </Card>
      <div style={{ height: 14 }} />
      <Card title="Roadmap">
        <table><thead><tr><th className="l">Area</th><th className="l">Feature</th><th>Status</th><th className="l">Note</th></tr></thead><tbody>{ROADMAP.map((r, i) => <tr key={i}><td className="l">{r.area}</td><td className="l" style={{ whiteSpace: 'normal' }}>{r.feature}</td><td><span className={`pill ${r.status === 'implemented' ? 'good' : r.status === 'unavailable' ? 'bad' : ''}`}>{r.status}</span></td><td className="l" style={{ whiteSpace: 'normal' }}>{r.note}</td></tr>)}</tbody></table>
      </Card>
    </div>
  );
}
