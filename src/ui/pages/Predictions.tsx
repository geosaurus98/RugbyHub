import { useMemo, useState } from 'react';
import { MODELS } from '../../engine/models';
import { verdicts } from '../../engine/backtest';
import { fittedModel, headlineModelId } from '../../store/derive';
import { useData } from '../../store/data';
import { usePrefs } from '../../store/prefs';
import { formatDateTime } from '../../engine/timezone';
import { Card, Empty, Estimate, MatchRow, ProbBar, Tabs } from '../components';
import { Calibration } from '../charts';
import { num, pct } from '../helpers';
import { Link } from 'react-router-dom';

type Tab = 'upcoming' | 'performance' | 'models';

export default function Predictions() {
  const [tab, setTab] = useState<Tab>('upcoming');
  return <div><h1>Predictions</h1><Estimate /><Tabs<Tab> tabs={[{ id: 'upcoming', label: 'Upcoming' }, { id: 'performance', label: 'Model performance' }, { id: 'models', label: 'The models' }]} value={tab} onChange={setTab} />{tab === 'upcoming' ? <Upcoming /> : tab === 'performance' ? <Performance /> : <Models />}</div>;
}

function Upcoming() {
  const { bundle, d } = useData();
  const { prefs } = usePrefs();
  const rows = useMemo(() => bundle.matches.filter((m) => m.status === 'scheduled' && m.kickoffUtc > d.now).sort((a, b) => a.kickoffUtc.localeCompare(b.kickoffUtc)).slice(0, 12).map((m) => {
    const hid = headlineModelId(bundle, m.competitionId);
    const p = fittedModel(bundle, m.competitionId, hid, d.now).predict({ matchId: m.id, homeId: m.homeId, awayId: m.awayId, competitionId: m.competitionId, kickoffUtc: m.kickoffUtc, neutral: m.neutral }, d.now);
    return { m, p, hid };
  }), [bundle, d.now]);
  if (!rows.length) return <Empty>No upcoming fixtures in this dataset.</Empty>;
  return <div className="grid">{rows.map(({ m, p, hid }) => <Card key={m.id} title={formatDateTime(m.kickoffUtc, prefs.timeZone)} right={<span className="pill">{hid}</span>}><MatchRow m={m} showComp /><ProbBar h={p.pHome} d={p.pDraw} a={p.pAway} hl={d.teamById.get(m.homeId)?.short ?? ''} al={d.teamById.get(m.awayId)?.short ?? ''} /><p className="meta">Expected {num(p.expHome)}–{num(p.expAway)} · margin {p.expMargin > 0 ? '+' : ''}{num(p.expMargin)} (80% interval {num(p.marginLo, 0)} to {num(p.marginHi, 0)}) · <Link to={`/match/${encodeURIComponent(m.id)}`}>full preview</Link></p></Card>)}</div>;
}

function Performance() {
  const { bundle, d } = useData();
  const comps = [...new Set(bundle.evaluation.map((e) => e.competitionId))];
  const [compId, setCompId] = useState(comps[0] ?? '');
  const ev = bundle.evaluation.filter((e) => e.competitionId === compId);
  const [modelId, setModelId] = useState(headlineModelId(bundle, compId));
  if (!comps.length) return <Empty>No backtest results stored. Run <code>npm run backtest</code> or regenerate the data bundle.</Empty>;
  const best = ev.find((e) => e.modelId === modelId) ?? ev[0];
  const v = verdicts(ev, MODELS.map((m) => m.id));
  const snaps = bundle.predictionSnapshots.length;
  return (
    <div className="grid">
      <div className="banner info">Walk-forward backtest: for each match day the models are refitted using only results that were complete before that day’s first kick-off, then predict that day’s matches. No future results, post-match statistics or later data revisions are used. Pre-match snapshots are preserved ({snaps} stored).</div>
      <div className="filters"><label className="field">Competition<select value={compId} onChange={(e) => { setCompId(e.target.value); setModelId(headlineModelId(bundle, e.target.value)); }}>{comps.map((c) => <option key={c} value={c}>{d.compById.get(c)?.name}</option>)}</select></label></div>
      <Card title="Model comparison (out-of-sample)">
        <div className="table-wrap"><table><thead><tr><th className="l">Model</th><th>n</th><th>Accuracy</th><th title="Lower is better">Brier</th><th title="Lower is better">Log loss</th><th>Score MAE</th><th>Margin MAE</th><th className="l">Verdict</th></tr></thead>
          <tbody>{ev.map((e) => { const vd = v.find((x) => x.modelId === e.modelId)!; return <tr key={e.modelId} className={e.modelId === modelId ? 'hl' : ''} onClick={() => setModelId(e.modelId)} style={{ cursor: 'pointer' }}><td className="l">{MODELS.find((m) => m.id === e.modelId)?.name}</td><td>{e.n}</td><td>{pct(e.accuracy, 1)}</td><td>{e.brier.toFixed(3)}</td><td>{e.logLoss.toFixed(3)}</td><td>{Number.isFinite(e.scoreMae) ? e.scoreMae.toFixed(1) : '—'}</td><td>{e.marginMae.toFixed(1)}</td><td className="l meta" style={{ whiteSpace: 'normal' }}>{vd.message}</td></tr>; })}</tbody></table></div>
        <p className="meta">Accuracy excludes drawn matches. Brier is the 3-outcome sum of squares; a uniform guess scores 0.667. Log loss of a uniform 3-way guess is 1.099. Where a more complex model does not beat a simpler one, it says so above. Click a row to inspect it.</p>
      </Card>
      {best && <div className="grid cols-2">
        <Card title={`Calibration — ${MODELS.find((m) => m.id === best.modelId)?.name}`}><Calibration title="Calibration" bins={best.calibration} /><p className="meta">Points on the dashed diagonal are perfectly calibrated. Dot size = number of matches in the bin. Bins with few matches are noisy.</p></Card>
        <Card title="By favourite strength"><table><thead><tr><th className="l">Favourite probability</th><th>n</th><th>Accuracy</th><th>Log loss</th></tr></thead><tbody>{Object.entries(best.byFavourite).sort().map(([k, x]) => <tr key={k}><td className="l">{k}</td><td>{x.n}</td><td>{pct(x.accuracy, 1)}</td><td>{x.logLoss.toFixed(3)}</td></tr>)}</tbody></table>
          <h3 style={{ marginTop: 12 }}>By season</h3><table><tbody>{Object.entries(best.bySeason).sort().map(([k, x]) => <tr key={k}><td className="l">{d.seasonById.get(k)?.label ?? k}</td><td>{x.n}</td><td>{pct(x.accuracy, 1)}</td><td>{x.logLoss.toFixed(3)}</td></tr>)}</tbody></table></Card>
      </div>}
    </div>
  );
}

function Models() {
  return (
    <div className="grid">
      {MODELS.map((m) => <Card key={m.id} title={m.name}><p>{m.description}</p></Card>)}
      <Card title="Not modelled"><p>Weather, travel distance/time-zone effects, and squad availability are <b>not</b> in any model: no verified data source is ingested. Each is a candidate feature for Model D and must pass the walk-forward backtest before use. See the <Link to="/about">methodology</Link> for full definitions, parameters and limitations.</p></Card>
    </div>
  );
}
