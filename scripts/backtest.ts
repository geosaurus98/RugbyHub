import { readFileSync, writeFileSync } from 'node:fs';
import type { DataBundle } from '../src/domain/types';
import { evaluate, verdicts, walkForward } from '../src/engine/backtest';
import { MODELS } from '../src/engine/models';

const manifest = JSON.parse(readFileSync('public/data/manifest.json', 'utf8')) as { bundle: string };
const file = `public/${manifest.bundle}`;
const b = JSON.parse(readFileSync(file, 'utf8')) as DataBundle;
const { predictions } = walkForward(b.matches, { models: MODELS, minTrain: 40 });
for (const c of b.competitions) {
  const ev = MODELS.map((m) => evaluate(predictions, c.id, m.id)).filter((e) => e.n > 0);
  if (!ev.length) continue;
  console.log(`\n${c.name}${b.synthetic ? '  [SYNTHETIC DATA]' : ''}`);
  const v = verdicts(ev, MODELS.map((m) => m.id));
  for (const e of ev) console.log(`  ${e.modelId.padEnd(11)} n=${String(e.n).padStart(4)}  acc=${(e.accuracy * 100).toFixed(1)}%  brier=${e.brier.toFixed(3)}  logloss=${e.logLoss.toFixed(3)}  marginMAE=${e.marginMae.toFixed(1)}  ${v.find((x) => x.modelId === e.modelId)!.message}`);
}
b.evaluation = b.competitions.flatMap((c) => MODELS.map((m) => evaluate(predictions, c.id, m.id))).filter((e) => e.n > 0);
writeFileSync(file, JSON.stringify(b));
console.log(`\nwrote evaluation to ${file}`);
