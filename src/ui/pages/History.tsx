import { useMemo, useState } from 'react';
import { MENS_WORLD_CUP_FINALS, WOMENS_WORLD_CUP_FINALS, worldCupTitles } from '../../data/reference';
import { useData } from '../../store/data';
import { Card, Empty, Tabs } from '../components';
import { BarList } from '../charts';

type Tab = 'timeline' | 'worldcup' | 'nz';
const KINDS: Record<string, string> = { 'world-cup-final': 'World Cup finals', ranfurly: 'Ranfurly Shield', timeline: 'Milestones', fact: 'Facts', milestone: 'Player milestones', record: 'Records' };

export default function History() {
  const { bundle } = useData();
  const [tab, setTab] = useState<Tab>('timeline');
  const [kinds, setKinds] = useState<string[]>(Object.keys(KINDS));
  const [from, setFrom] = useState(1900);
  const items = useMemo(() => bundle.history.filter((h) => kinds.includes(h.kind) && h.year >= from).sort((a, b) => b.year - a.year), [bundle.history, kinds, from]);
  const mt = worldCupTitles(MENS_WORLD_CUP_FINALS), wt = worldCupTitles(WOMENS_WORLD_CUP_FINALS);
  return (
    <div>
      <h1>Rugby history</h1>
      <div className="banner">History entries here are <b>curated from general knowledge and marked unverified</b>. They are attributed to “Curated history”, include only widely documented facts, and should be cross-checked with World Rugby, Rugby World Cup and NZ Rugby records. Deeper datasets (full test histories, provincial and Ranfurly Shield challenge records, Super Rugby seasons) are on the roadmap and need licensed or properly attributed sources.</div>
      <Tabs<Tab> tabs={[{ id: 'timeline', label: 'Interactive timeline' }, { id: 'worldcup', label: 'World Cups' }, { id: 'nz', label: 'New Zealand' }]} value={tab} onChange={setTab} />
      {tab === 'timeline' && (
        <>
          <div className="filters"><div className="chips" role="group" aria-label="Kinds">{Object.entries(KINDS).map(([k, label]) => <button key={k} className="pill chip" aria-pressed={kinds.includes(k)} onClick={() => setKinds((s) => (s.includes(k) ? s.filter((x) => x !== k) : [...s, k]))}>{label}</button>)}</div>
            <label className="field">From year: {from}<input type="range" min={1900} max={2025} value={from} onChange={(e) => setFrom(Number(e.target.value))} aria-label="From year" /></label></div>
          {items.length ? <ul className="timeline">{items.map((h) => <li key={h.id} style={{ gridTemplateColumns: '60px 1fr' }}><b>{h.year}</b><span><b>{h.title}</b><br />{h.body} <span className="pill">{KINDS[h.kind]}</span> <span className="pill synthetic" title="Curated from general knowledge; verify">unverified</span></span></li>)}</ul> : <Empty>No entries for these filters.</Empty>}
        </>
      )}
      {tab === 'worldcup' && (
        <div className="grid cols-2">
          <Card title="Men’s titles"><BarList rows={Object.entries(mt).sort((a, b) => b[1] - a[1]).map(([k, v]) => ({ label: k, value: v }))} format={(v) => String(v)} /></Card>
          <Card title="Women’s titles"><BarList rows={Object.entries(wt).sort((a, b) => b[1] - a[1]).map(([k, v]) => ({ label: k, value: v }))} format={(v) => String(v)} /></Card>
        </div>
      )}
      {tab === 'nz' && (
        <div className="grid cols-2">
          <Card title="All Blacks"><p>First Test 1903 (22–3 v Australia); the 1905–06 ‘Originals’ tour. Rugby World Cup winners in 1987, 2011 and 2015; runners-up in 1995 and 2023.</p></Card>
          <Card title="Black Ferns"><p>Women’s Rugby World Cup winners in 1998, 2002, 2006, 2010, 2017 and 2021 (played 2022), per the curated finals table.</p></Card>
          <Card title="Ranfurly Shield">{bundle.history.filter((h) => h.kind === 'ranfurly' || h.id === 'hist:ranfurly-rules').map((h) => <p key={h.id}><b>{h.title}.</b> {h.body}</p>)}<p className="meta">Shield challenge history (holders, defences, records) is not yet ingested; it is modelled as a challenge ledger, not a league table.</p></Card>
          <Card title="Super Rugby &amp; provincial rugby">{bundle.history.filter((h) => /super|aupiki|tri-nations/i.test(h.id)).map((h) => <p key={h.id}><b>{h.year} — {h.title}.</b> {h.body}</p>)}<p className="meta">NPC, Farah Palmer Cup and Super Rugby season-by-season records need an ingested historical dataset.</p></Card>
        </div>
      )}
    </div>
  );
}
