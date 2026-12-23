// node tools/demos.js <folder of clones> : rebuilds demos.json from real public repos
import fs from 'node:fs';
import { Repo } from '../src/git.js';
import { walk } from '../src/walk.js';
import { summarise } from '../src/summary.js';
import { SLOTS } from '../src/hull.js';
import { folder } from '../test/io.js';
const out = [];
for (const [dir, slug] of [['aider', 'Aider-AI/aider'], ['datasette', 'simonw/datasette'], ['sdk', 'anthropics/claude-agent-sdk-python']]) {
  const repo = await Repo.open(folder(`${process.argv[2]}/${dir}/.git`));
  const s = summarise(repo, walk(repo), { slots: SLOTS });
  s.slug = slug; s.sha = repo.head;
  out.push(s);
  const { ai, aiAlive, other, otherAlive, aiByAI } = s.tot;
  console.log(slug, s.k, s.planks.length, 'ai', (aiAlive / ai).toFixed(3), 'other', (otherAlive / other).toFixed(3), 'byAI', (aiByAI / (ai - aiAlive)).toFixed(2), s.tot, s.tools);
  for (const [n, c] of Object.entries(s.curve)) console.log(n, c && [30, 90, 180, 365].map(d => [d, c.filter(p => p[0] <= d).pop()[1], c.at(-1)[0]].join(':')).join('  '));
}
fs.writeFileSync(new URL('../demos.json', import.meta.url), JSON.stringify(out));
