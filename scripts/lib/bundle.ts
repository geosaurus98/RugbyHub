import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import type { DataBundle } from '../../src/domain/types';
import { evaluate, walkForward } from '../../src/engine/backtest';
import { MODELS } from '../../src/engine/models';

export const DEFAULT_OUT = 'public/data/ingested';

export function emptyBundle(now: string): DataBundle {
  return { schemaVersion: 1, generatedAt: now, asOf: now, synthetic: false, sources: [], competitions: [], rules: [], seasons: [], teams: [], players: [], squads: [], venues: [], matches: [], events: [], teamStats: [], playerStats: [], rankings: [], history: [], puzzles: [], evaluation: [], predictionSnapshots: [] };
}

export function loadBundle(out: string, now: string): DataBundle {
  const f = join(out, 'bundle.json');
  return existsSync(f) ? (JSON.parse(readFileSync(f, 'utf8')) as DataBundle) : emptyBundle(now);
}

/** Recompute the calculated layer (walk-forward evaluation) from the normalised matches. */
export function recompute(b: DataBundle): DataBundle {
  const { predictions } = walkForward(b.matches, { models: MODELS, minTrain: 40 });
  const evaluation = b.competitions.flatMap((c) => MODELS.map((m) => evaluate(predictions, c.id, m.id))).filter((e) => e.n > 0);
  return { ...b, evaluation };
}

export function saveBundle(b: DataBundle, out: string, raw?: { name: string; data: unknown }, activate = true) {
  mkdirSync(join(out, 'raw'), { recursive: true });
  if (raw) writeFileSync(join(out, 'raw', raw.name), typeof raw.data === 'string' ? raw.data : JSON.stringify(raw.data, null, 2));
  writeFileSync(join(out, 'bundle.json'), JSON.stringify(b));
  if (activate && out === DEFAULT_OUT) writeFileSync('public/data/manifest.json', JSON.stringify({ bundle: 'data/ingested/bundle.json' }));
}
