import { useState } from 'react';
import { Link } from 'react-router-dom';
import { useData } from '../../store/data';
import { usePrefs } from '../../store/prefs';
import { Card, Empty, Star, TeamDot } from '../components';

export default function Teams() {
  const { bundle, d } = useData();
  const { prefs, toggleTeam } = usePrefs();
  const [q, setQ] = useState('');
  const comps = bundle.competitions;
  return (
    <div>
      <h1>Teams</h1>
      <div className="filters"><label className="field">Search<input type="search" value={q} onChange={(e) => setQ(e.target.value)} placeholder="Team name" /></label></div>
      <div className="grid cols-2">
        {comps.map((c) => {
          const ids = new Set(bundle.matches.filter((m) => m.competitionId === c.id).flatMap((m) => [m.homeId, m.awayId]));
          const ts = bundle.teams.filter((t) => ids.has(t.id) && t.name.toLowerCase().includes(q.toLowerCase()));
          return <Card key={c.id} title={c.name} right={<span className="meta">{c.level}</span>}>{ts.length ? ts.map((t) => <div key={t.id} className="spread" style={{ padding: '4px 0' }}><Link to={`/teams/${encodeURIComponent(t.id)}`} className="row"><TeamDot team={d.teamById.get(t.id)} />{t.name}</Link><Star on={prefs.favouriteTeams.includes(t.id)} onClick={() => toggleTeam(t.id)} label={t.name} /></div>) : <Empty>No teams match.</Empty>}</Card>;
        })}
      </div>
    </div>
  );
}
