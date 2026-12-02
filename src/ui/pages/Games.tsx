import { useMemo, useState } from 'react';
import { MENS_WORLD_CUP_FINALS, dailyIndex, hash, worldCupTitles } from '../../data/reference';
import type { Pick } from '../../store/games';
import { bestStreak, currentStreak, loadGames, pickAccuracy, recordResult, saveGames } from '../../store/games';
import { localDate } from '../../engine/timezone';
import { useData } from '../../store/data';
import { usePrefs } from '../../store/prefs';
import { Card, Empty, MatchRow, Tabs } from '../components';

type Tab = 'trivia' | 'team' | 'order' | 'higher' | 'pickem';
type Diff = 'easy' | 'medium' | 'hard' | 'any';

export default function Games() {
  const { d } = useData();
  const { prefs } = usePrefs();
  const today = localDate(d.now, prefs.timeZone);
  const [state, setState] = useState(loadGames);
  const [tab, setTab] = useState<Tab>('trivia');
  const update = (next: typeof state) => { setState(next); saveGames(next); };
  const stat = (g: string) => <span className="meta">Streak {currentStreak(state, g, today)} · best {bestStreak(state, g)}</span>;
  return (
    <div>
      <h1>Games</h1>
      <p className="muted">Daily puzzles reset at midnight {prefs.timeZone}. Everything is stored only in this browser. Predictions are recreational — no wagering of any kind.</p>
      <Tabs<Tab> tabs={[{ id: 'trivia', label: 'Daily trivia' }, { id: 'team', label: 'Guess the team' }, { id: 'order', label: 'Order the winners' }, { id: 'higher', label: 'Higher or lower' }, { id: 'pickem', label: 'Pick’em' }]} value={tab} onChange={setTab} />
      {tab === 'trivia' && <Choice game="trivia" kinds={['trivia']} today={today} state={state} update={update} statLine={stat('trivia')} />}
      {tab === 'team' && <Choice game="team" kinds={['guess-team']} today={today} state={state} update={update} statLine={stat('team')} />}
      {tab === 'order' && <Order today={today} state={state} update={update} statLine={stat('order')} />}
      {tab === 'higher' && <Higher today={today} state={state} update={update} statLine={stat('higher')} />}
      {tab === 'pickem' && <PickEm state={state} update={update} />}
    </div>
  );
}

interface GP { today: string; state: ReturnType<typeof loadGames>; update: (s: ReturnType<typeof loadGames>) => void; statLine: React.ReactNode }

function ShareButton({ text }: { text: string }) {
  const [m, setM] = useState('');
  return <span><button onClick={() => navigator.clipboard?.writeText(text).then(() => setM('Copied'), () => setM('Copy not available'))}>Share result</button> <span className="meta" role="status">{m}</span></span>;
}

function Choice({ game, kinds, today, state, update, statLine }: GP & { game: string; kinds: string[] }) {
  const { bundle } = useData();
  const [diff, setDiff] = useState<Diff>('any');
  const pool = bundle.puzzles.filter((p) => kinds.includes(p.kind) && (diff === 'any' || p.difficulty === diff));
  const puzzle = pool[dailyIndex(today, game + diff, pool.length)];
  const done = state.results[today]?.[game + (diff === 'any' ? '' : '')];
  const [picked, setPicked] = useState<string>();
  if (!puzzle) return <Empty>No puzzles at this difficulty.</Empty>;
  const answer = puzzle.answer as string;
  const choose = (o: string) => { if (picked || done) return; setPicked(o); update(recordResult(state, today, game, o === answer)); };
  const shown = picked ?? undefined;
  return (
    <Card title={puzzle.prompt} right={<span className="row"><select value={diff} onChange={(e) => { setDiff(e.target.value as Diff); setPicked(undefined); }} aria-label="Difficulty"><option value="any">Any difficulty</option><option value="easy">Easy</option><option value="medium">Medium</option><option value="hard">Hard</option></select>{statLine}</span>}>
      {(puzzle.options ?? []).map((o) => <button key={o} className={`option ${shown || done ? (o === answer ? 'right' : o === shown ? 'wrong' : '') : ''}`} disabled={!!(shown || done)} onClick={() => choose(o)}>{o}</button>)}
      {(shown || done) && <p>{(shown ? shown === answer : done?.correct) ? '✅ Correct.' : `❌ Not quite — the answer is ${answer}.`} {puzzle.explanation} <ShareButton text={`RugbyHub ${game} ${today}: ${(shown ? shown === answer : done?.correct) ? '🏉✅' : '🏉❌'}`} /></p>}
      <p className="meta">Source: {puzzle.sourceId === 'src:curated' ? 'curated from general knowledge (unverified)' : puzzle.sourceId}.</p>
    </Card>
  );
}

function Order({ today, state, update, statLine }: GP) {
  const { bundle } = useData();
  const puzzle = bundle.puzzles.find((p) => p.kind === 'order-winners');
  const answer = useMemo(() => (puzzle?.answer as string[]) ?? [], [puzzle]);
  const shuffled = useMemo(() => [...answer].sort((a, b) => hash(a + today) - hash(b + today)), [answer, today]);
  const [order, setOrder] = useState(shuffled);
  const [result, setResult] = useState<boolean>();
  const done = state.results[today]?.order;
  if (!puzzle) return <Empty>No puzzle.</Empty>;
  const move = (i: number, dir: -1 | 1) => { const j = i + dir; if (j < 0 || j >= order.length) return; const n = [...order]; [n[i], n[j]] = [n[j]!, n[i]!]; setOrder(n); };
  const check = () => { const ok = order.every((x, i) => x === answer[i]); setResult(ok); update(recordResult(state, today, 'order', ok)); };
  return (
    <Card title={puzzle.prompt} right={statLine}>
      <ol>{order.map((o, i) => <li key={o} className="row" style={{ margin: '4px 0' }}><span style={{ minWidth: 150 }}>{o.split(': ')[1]}</span><button className="icon" onClick={() => move(i, -1)} aria-label={`Move ${o} up`}>↑</button><button className="icon" onClick={() => move(i, 1)} aria-label={`Move ${o} down`}>↓</button>{(result !== undefined || done) && <span className="muted">{o.split(': ')[0]}</span>}</li>)}</ol>
      <button className="primary" onClick={check} disabled={!!done || result !== undefined}>Check order</button>
      {(result !== undefined || done) && <p>{(result ?? done?.correct) ? '✅ Correct chronological order.' : '❌ Not quite — years are shown beside each winner.'} <ShareButton text={`RugbyHub order ${today}: ${(result ?? done?.correct) ? '🏉✅' : '🏉❌'}`} /></p>}
    </Card>
  );
}

function Higher({ today, state, update, statLine }: GP) {
  const titles = Object.entries(worldCupTitles(MENS_WORLD_CUP_FINALS));
  const pairs = titles.flatMap(([a, x], i) => titles.slice(i + 1).filter(([, y]) => x !== y).map(([b, y]) => ({ a, b, x, y })));
  const q = pairs[dailyIndex(today, 'higher', pairs.length)]!;
  const done = state.results[today]?.higher;
  const [pick, setPick] = useState<string>();
  const right = q.x > q.y ? q.a : q.b;
  return (
    <Card title={`Men’s Rugby World Cup titles (through 2023): who has won more, ${q.a} or ${q.b}?`} right={statLine}>
      {[q.a, q.b].map((o) => <button key={o} className={`option ${pick || done ? (o === right ? 'right' : o === pick ? 'wrong' : '') : ''}`} disabled={!!(pick || done)} onClick={() => { setPick(o); update(recordResult(state, today, 'higher', o === right)); }}>{o}</button>)}
      {(pick || done) && <p>{q.a}: {q.x} · {q.b}: {q.y}. <ShareButton text={`RugbyHub higher/lower ${today}: ${(pick ? pick === right : done?.correct) ? '🏉✅' : '🏉❌'}`} /></p>}
    </Card>
  );
}

function PickEm({ state, update }: { state: ReturnType<typeof loadGames>; update: (s: ReturnType<typeof loadGames>) => void }) {
  const { bundle, d } = useData();
  const upcoming = bundle.matches.filter((m) => m.status === 'scheduled').sort((a, b) => a.kickoffUtc.localeCompare(b.kickoffUtc)).slice(0, 8);
  const acc = pickAccuracy(state.picks, bundle.matches);
  const set = (id: string, p: Pick) => update({ ...state, picks: { ...state.picks, [id]: p } });
  return (
    <div className="grid">
      <Card title="Your prediction record">
        <p><b>{acc.correct}</b> correct of <b>{acc.settled}</b> settled · {acc.made} picks made{acc.settled ? ` · ${((acc.correct / acc.settled) * 100).toFixed(0)}%` : ''}</p>
        <p className="meta">Picks are for fun and are locked in only by you — there is no cash, prize or wagering. Picks settle when the data source reports a final score.</p>
      </Card>
      <Card title="Pick the winners">
        {upcoming.length ? upcoming.map((m) => (
          <div key={m.id}><MatchRow m={m} showComp /><div className="row" role="group" aria-label="Your pick">{(['H', 'D', 'A'] as const).map((p) => <button key={p} className="pill chip" aria-pressed={state.picks[m.id] === p} onClick={() => set(m.id, p)}>{p === 'H' ? d.teamById.get(m.homeId)?.short : p === 'A' ? d.teamById.get(m.awayId)?.short : 'Draw'}</button>)}</div></div>
        )) : <Empty>No upcoming matches.</Empty>}
      </Card>
    </div>
  );
}
