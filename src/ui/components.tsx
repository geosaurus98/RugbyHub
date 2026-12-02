import { Link } from 'react-router-dom';
import type { ReactNode } from 'react';
import type { Coverage, Id, Match, Team } from '../domain/types';
import { relativeAge, formatTime, zoneLabel, localDate } from '../engine/timezone';
import { useData } from '../store/data';
import { usePrefs } from '../store/prefs';

export function TeamDot({ team }: { team?: Team }) { return <span className="dot" style={{ background: team?.colour ?? 'var(--line)' }} aria-hidden />; }

export function TeamLink({ id, short }: { id: Id; short?: boolean }) {
  const { d } = useData();
  const t = d.teamById.get(id);
  return <Link to={`/teams/${encodeURIComponent(id)}`} className="row" style={{ gap: 6, flexWrap: 'nowrap' }}><TeamDot team={t} />{short ? t?.short : t?.name ?? id}</Link>;
}

export function Star({ on, onClick, label }: { on: boolean; onClick: () => void; label: string }) {
  return <button className="star" aria-pressed={on} aria-label={on ? `Remove ${label} from favourites` : `Add ${label} to favourites`} title={on ? 'Unfollow' : 'Follow'} onClick={onClick}>{on ? '★' : '☆'}</button>;
}

export function Card({ title, right, children, id }: { title: ReactNode; right?: ReactNode; children: ReactNode; id?: string }) {
  return <section className="card" id={id}><header><h2>{title}</h2>{right}</header>{children}</section>;
}

export function Empty({ children }: { children: ReactNode }) { return <div className="empty">{children}</div>; }

export const COVERAGE_LABEL: Record<Coverage, string> = { results: 'Results only', scoring: 'Scoring breakdown', events: 'Match events', 'team-stats': 'Team statistics', 'player-stats': 'Player statistics' };
export function CoveragePill({ coverage }: { coverage: Coverage }) { return <span className="pill" title="Deepest data available for this match or season">{COVERAGE_LABEL[coverage]}</span>; }

export function DemoPill() { return <span className="pill synthetic" title="This data is invented for demonstration and testing">SYNTHETIC</span>; }

export function ProbBar({ h, d, a, hl, al }: { h: number; d: number; a: number; hl: string; al: string }) {
  const show = (v: number) => (v >= 0.08 ? `${(v * 100).toFixed(0)}%` : '');
  return (
    <div role="img" aria-label={`${hl} ${(h * 100).toFixed(1)}%, draw ${(d * 100).toFixed(1)}%, ${al} ${(a * 100).toFixed(1)}%`}>
      <div className="probbar"><div style={{ width: `${h * 100}%`, background: 'var(--c1)' }}>{show(h)}</div><div style={{ width: `${d * 100}%`, background: 'var(--muted)' }}>{show(d)}</div><div style={{ width: `${a * 100}%`, background: 'var(--c2)' }}>{show(a)}</div></div>
      <div className="spread meta"><span>{hl} {(h * 100).toFixed(0)}%</span><span>draw {(d * 100).toFixed(1)}%</span><span>{al} {(a * 100).toFixed(0)}%</span></div>
    </div>
  );
}

export function FormBadges({ results }: { results: ('W' | 'D' | 'L')[] }) {
  if (!results.length) return <span className="muted">—</span>;
  return <span className="form" aria-label={`Form: ${results.join(' ')}`}>{results.map((r, i) => <span key={i} className={r}>{r}</span>)}</span>;
}

/** Status of a match: live (with last-updated and delay), full-time, postponed, cancelled or kick-off time. */
export function StatusBlock({ m }: { m: Match }) {
  const { d } = useData();
  const { prefs } = usePrefs();
  const tz = prefs.timeZone;
  if (m.status === 'live') {
    return (
      <div>
        <span className="pill live">LIVE {m.live ? `${m.live.minute}'` : ''}</span>
        {m.live && <div className="meta" title={m.live.updatedAt}>Updated {relativeAge(m.live.updatedAt, d.now)}{m.live.delayedBySeconds ? ` · delayed ${m.live.delayedBySeconds}s` : ''}</div>}
      </div>
    );
  }
  if (m.status === 'finished') return <span className="pill">FT{m.score?.extraTime ? ' (ET)' : ''}</span>;
  if (m.status === 'postponed') return <span className="pill bad">Postponed</span>;
  if (m.status === 'cancelled') return <span className="pill bad">Cancelled</span>;
  if (m.status === 'abandoned') return <span className="pill bad">Abandoned</span>;
  return <div><b>{formatTime(m.kickoffUtc, tz)}</b><div className="meta">{zoneLabel(m.kickoffUtc, tz)}</div></div>;
}

export function MatchRow({ m, showDate, showComp }: { m: Match; showDate?: boolean; showComp?: boolean }) {
  const { d } = useData();
  const { prefs, toggleMatch } = usePrefs();
  const h = d.teamById.get(m.homeId), a = d.teamById.get(m.awayId);
  const played = m.score && (m.status === 'finished' || m.status === 'live');
  const hw = played && m.score!.home > m.score!.away, aw = played && m.score!.away > m.score!.home;
  return (
    <div className="match">
      <div className={`team ${m.status === 'finished' && aw ? 'loser' : ''}`}><TeamDot team={h} /><Link to={`/teams/${encodeURIComponent(m.homeId)}`}>{h?.name}</Link></div>
      <div className="mid">
        <Link to={`/match/${encodeURIComponent(m.id)}`} style={{ textDecoration: 'none' }}>
          {played ? <div className="score" aria-label={`${m.score!.home} to ${m.score!.away}`}><span className={hw ? 'winner' : ''}>{m.score!.home}</span>–<span className={aw ? 'winner' : ''}>{m.score!.away}</span></div> : null}
          <StatusBlock m={m} />
        </Link>
        <div className="meta">{showDate && `${localDate(m.kickoffUtc, prefs.timeZone)} · `}{showComp && `${d.compById.get(m.competitionId)?.short} · `}R{m.round}</div>
      </div>
      <div className={`team away ${m.status === 'finished' && hw ? 'loser' : ''}`}><Link to={`/teams/${encodeURIComponent(m.awayId)}`}>{a?.name}</Link><TeamDot team={a} /></div>
      <div style={{ gridColumn: '1 / -1' }} className="row meta">
        <button className="star" style={{ fontSize: '.9rem' }} aria-pressed={prefs.favouriteMatches.includes(m.id)} aria-label="Save match" onClick={() => toggleMatch(m.id)}>{prefs.favouriteMatches.includes(m.id) ? '★' : '☆'}</button>
        {m.status === 'live' && m.score?.halfTimeHome === undefined && <span>Live score from provider</span>}
        {m.score?.halfTimeHome !== undefined && m.status === 'finished' && <span>HT {m.score.halfTimeHome}–{m.score.halfTimeAway}</span>}
        {m.referee && <span>Ref: {m.referee}</span>}
        {m.venueId && <span>{m.venueId.replace('venue:', '').replace(/-/g, ' ')}</span>}
        {m.broadcast && <span>{m.broadcast.text}{m.broadcast.verified ? '' : ' (unverified)'}</span>}
        {m.postponedTo && <span>Rescheduled to {localDate(m.postponedTo, prefs.timeZone)}</span>}
      </div>
    </div>
  );
}

export function Tabs<T extends string>({ tabs, value, onChange }: { tabs: { id: T; label: string }[]; value: T; onChange: (t: T) => void }) {
  return <div className="tabs" role="tablist">{tabs.map((t) => <button key={t.id} role="tab" aria-selected={value === t.id} onClick={() => onChange(t.id)}>{t.label}</button>)}</div>;
}

export function Estimate() { return <p className="meta">Statistical estimates, not guarantees. Models are described on the <Link to="/predictions">Predictions</Link> page.</p>; }

export function SynthBanner() {
  const { bundle } = useData();
  if (!bundle.synthetic) return null;
  return <div className="banner" role="note"><b>Synthetic demo data.</b> Every team, player, score and statistic you see here is invented by a seeded generator for demonstration and testing. It describes no real rugby. To use real results, ingest data (see <code>docs/SETUP.md</code>). The demo clock is frozen at {bundle.asOf.slice(0, 16).replace('T', ' ')} UTC.</div>;
}

export function CompetitionSeasonPicker({ compId, seasonId, onComp, onSeason, comps, seasons }: { compId: Id; seasonId: Id; onComp: (id: Id) => void; onSeason: (id: Id) => void; comps: { id: Id; name: string }[]; seasons: { id: Id; label: string }[] }) {
  return (
    <>
      <label className="field">Competition<select value={compId} onChange={(e) => onComp(e.target.value)}>{comps.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}</select></label>
      <label className="field">Season<select value={seasonId} onChange={(e) => onSeason(e.target.value)}>{seasons.map((s) => <option key={s.id} value={s.id}>{s.label}</option>)}</select></label>
    </>
  );
}
