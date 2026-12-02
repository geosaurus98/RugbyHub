import { writeFileSync } from 'node:fs';
import { ROADMAP } from '../src/data/roadmap';

const rows = ROADMAP.map((r) => `| ${r.area} | ${r.feature} | ${r.status} | ${r.note} |`).join('\n');
writeFileSync('docs/ROADMAP.md', `# Roadmap\n\n_Generated from \`src/data/roadmap.ts\` by \`npm run docs\`. Do not edit by hand._\n\nStatus: **implemented** (working, tested), **partial** (works within stated limits), **unavailable** (blocked on data/licensing, not on code), **planned**.\n\n| Area | Feature | Status | Note |\n| --- | --- | --- | --- |\n${rows}\n`);
console.log('docs/ROADMAP.md written');
