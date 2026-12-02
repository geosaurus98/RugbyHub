import { existsSync, mkdirSync, writeFileSync } from 'node:fs';
import { buildDemoBundle } from '../src/data/demo';

const t0 = Date.now();
const bundle = buildDemoBundle();
mkdirSync('public/data', { recursive: true });
writeFileSync('public/data/demo.json', JSON.stringify(bundle));
if (!existsSync('public/data/ingested/bundle.json')) writeFileSync('public/data/manifest.json', JSON.stringify({ bundle: 'data/demo.json' }));
console.log(`demo bundle: ${bundle.matches.length} matches, ${bundle.players.length} players, ${bundle.playerStats.length} player rows, ${bundle.evaluation.length} evaluations (${Date.now() - t0} ms)`);
