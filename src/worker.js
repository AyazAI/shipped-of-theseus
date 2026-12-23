import { Repo, RepoError } from './git.js';
import { walk } from './walk.js';
import { summarise } from './summary.js';

onmessage = async ({ data: { files, name, slots } }) => {
  const dirs = new Map();
  for (const p of files.keys()) {
    const cut = p.lastIndexOf('/'), d = cut < 0 ? '' : p.slice(0, cut);
    if (!dirs.has(d)) dirs.set(d, new Set());
    dirs.get(d).add(p.slice(cut + 1));
    if (d) { const c = d.lastIndexOf('/'), up = c < 0 ? '' : d.slice(0, c); if (!dirs.has(up)) dirs.set(up, new Set()); dirs.get(up).add(d.slice(c + 1)); }
  }
  const io = {
    read: async p => { const f = files.get(p); return f ? new Uint8Array(await f.arrayBuffer()) : null; },
    list: async d => [...(dirs.get(d) || [])],
  };
  try {
    postMessage({ step: 'Opening the history' });
    const repo = await Repo.open(io);
    const w = walk(repo, { onProgress: (p, time) => postMessage({ step: 'Following every line', p, time }) });
    postMessage({ step: 'Sorting the planks', p: 1 });
    postMessage({ done: summarise(repo, w, { slots, name }) });
  } catch (e) {
    postMessage({ error: e instanceof RepoError ? e.message : /memory|allocation/i.test(e.message) ? 'This repo is too big for one browser tab.' : 'Something in this repo could not be read: ' + e.message });
  }
};
