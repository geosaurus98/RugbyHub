import { describe, expect, it } from 'vitest';
import { DASHBOARD_CARDS, defaultPrefs, readPrefs } from './prefs';

describe('preferences', () => {
  const def = defaultPrefs(['comp:x']);
  it('defaults to Pacific/Auckland with every card enabled', () => {
    expect(def.timeZone).toBe('Pacific/Auckland');
    expect(def.dashboardCards.map((c) => c.id)).toEqual(DASHBOARD_CARDS.map((c) => c.id));
    expect(def.dashboardCards.every((c) => c.enabled)).toBe(true);
  });
  it('falls back to defaults on corrupt or invalid storage', () => {
    expect(readPrefs('{not json', def)).toBe(def);
    expect(readPrefs(JSON.stringify({ version: 2 }), def)).toBe(def);
    expect(readPrefs(null, def)).toBe(def);
  });
  it('keeps saved order, drops unknown cards, appends new cards, repairs bad time zones', () => {
    const saved = { ...def, timeZone: 'Mars/Base', dashboardCards: [{ id: 'puzzle', enabled: false }, { id: 'ghost', enabled: true }, { id: 'live', enabled: true }] };
    const r = readPrefs(JSON.stringify(saved), def);
    expect(r.dashboardCards.slice(0, 2)).toEqual([{ id: 'puzzle', enabled: false }, { id: 'live', enabled: true }]);
    expect(r.dashboardCards.some((c) => c.id === 'ghost')).toBe(false);
    expect(r.dashboardCards).toHaveLength(DASHBOARD_CARDS.length);
    expect(r.timeZone).toBe('Pacific/Auckland');
  });
});
