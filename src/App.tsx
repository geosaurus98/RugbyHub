import { lazy, Suspense } from 'react';
import { NavLink, Route, Routes } from 'react-router-dom';
import { TIME_ZONES } from './engine/timezone';
import { useData } from './store/data';
import { usePrefs } from './store/prefs';
import { DemoPill, SynthBanner } from './ui/components';
import Home from './ui/pages/Home';
import Scores from './ui/pages/Scores';

const MatchPage = lazy(() => import('./ui/pages/Match'));
const MyTeam = lazy(() => import('./ui/pages/MyTeam'));
const Competitions = lazy(() => import('./ui/pages/Competitions'));
const Teams = lazy(() => import('./ui/pages/Teams'));
const TeamPage = lazy(() => import('./ui/pages/Team'));
const Players = lazy(() => import('./ui/pages/Players'));
const PlayerPage = lazy(() => import('./ui/pages/Player'));
const Compare = lazy(() => import('./ui/pages/Compare'));
const Rankings = lazy(() => import('./ui/pages/Rankings'));
const Predictions = lazy(() => import('./ui/pages/Predictions'));
const History = lazy(() => import('./ui/pages/History'));
const Games = lazy(() => import('./ui/pages/Games'));
const About = lazy(() => import('./ui/pages/About'));

const NAV: [string, string][] = [['/', 'Home'], ['/my-team', 'My Team'], ['/scores', 'Scores'], ['/competitions', 'Competitions'], ['/teams', 'Teams'], ['/players', 'Players'], ['/rankings', 'Rankings'], ['/predictions', 'Predictions'], ['/history', 'History'], ['/games', 'Games']];

export default function App() {
  const { bundle } = useData();
  const { prefs, update } = usePrefs();
  return (
    <div className="app">
      <header className="top">
        <div className="top-inner">
          <div className="brand">🏉 Rugby<b>Hub</b>{bundle.synthetic && <DemoPill />}</div>
          <nav className="main" aria-label="Main">{NAV.map(([to, label]) => <NavLink key={to} to={to} end={to === '/'} className={({ isActive }) => (isActive ? 'active' : '')}>{label}</NavLink>)}</nav>
          <div className="tools">
            <label className="sr-only" htmlFor="tz">Time zone</label>
            <select id="tz" value={prefs.timeZone} onChange={(e) => update({ timeZone: e.target.value })} title="Display time zone">{TIME_ZONES.map((z) => <option key={z}>{z}</option>)}</select>
            <label className="sr-only" htmlFor="theme">Theme</label>
            <select id="theme" value={prefs.theme} onChange={(e) => update({ theme: e.target.value as 'dark' | 'light' | 'system' })}><option value="system">Auto</option><option value="dark">Dark</option><option value="light">Light</option></select>
          </div>
        </div>
      </header>
      <main>
        <SynthBanner />
        <Suspense fallback={<div className="empty" role="status">Loading…</div>}>
          <Routes>
            <Route path="/" element={<Home />} />
            <Route path="/my-team" element={<MyTeam />} />
            <Route path="/scores" element={<Scores />} />
            <Route path="/match/:id" element={<MatchPage />} />
            <Route path="/competitions" element={<Competitions />} />
            <Route path="/teams" element={<Teams />} />
            <Route path="/teams/:id" element={<TeamPage />} />
            <Route path="/players" element={<Players />} />
            <Route path="/players/:id" element={<PlayerPage />} />
            <Route path="/compare" element={<Compare />} />
            <Route path="/rankings" element={<Rankings />} />
            <Route path="/predictions" element={<Predictions />} />
            <Route path="/history" element={<History />} />
            <Route path="/games" element={<Games />} />
            <Route path="/about" element={<About />} />
            <Route path="*" element={<div className="empty">Page not found.</div>} />
          </Routes>
        </Suspense>
      </main>
      <footer>
        All times {prefs.timeZone} (24-hour) unless changed. Predictions are statistical estimates, not guarantees, and are for recreation only — no wagering. · <NavLink to="/about">Data, methods &amp; roadmap</NavLink>
      </footer>
    </div>
  );
}
