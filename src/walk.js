// Walks the history from the first commit to the last and follows every line of code:
// which commit wrote it, and which commit removed it.
import { diff } from './diff.js';
import { whichAI } from './who.js';
import { RepoError } from './git.js';

const CODE = new Set(`py pyi pyx js mjs cjs jsx ts mts cts tsx vue svelte astro c h cc cpp cxx hh hpp hxx m mm cs java kt kts scala groovy go rs rb php pl pm lua r jl swift dart ex exs erl hrl hs lhs elm clj cljs cljc edn ml mli fs fsx fsi vb pas nim zig v sv vhd sol move cairo sh bash zsh fish ps1 bat sql graphql gql proto thrift html htm css scss sass less styl hbs ejs erb haml pug liquid twig jinja j2 tf hcl nix cmake mk gradle glsl hlsl wgsl metal cu cuh asm s lisp el scm rkt tcl awk gd coffee`.split(' '));
const NAMES = /^(makefile|dockerfile|rakefile|gemfile|justfile|cmakelists\.txt|build|workspace|jenkinsfile|procfile)$/i;
const SKIP_DIR = /^(node_modules|vendor|vendored|third_party|third-party|dist|build|out|target|\.venv|venv|site-packages|bower_components|pods|__snapshots__|\.next|coverage)$/i;
const SKIP_FILE = /\.min\.|\.bundle\.|\.generated\.|_pb2(_grpc)?\.pyi?$|\.pb\.go$|\.g\.dart$|\.lock$|-lock\./i;
export const isCode = n => !SKIP_FILE.test(n) && (NAMES.test(n) || (n.includes('.') && CODE.has(n.split('.').pop().toLowerCase())));

class Ints {
  constructor() { this.a = new Int32Array(1 << 16); this.n = 0; }
  push(v) { if (this.n === this.a.length) { const b = new Int32Array(this.n * 2); b.set(this.a); this.a = b; } this.a[this.n++] = v; }
}

export function walk(repo, { moves = true, onProgress = () => {} } = {}) {
  // 1. Every commit that HEAD can reach, parents before children.
  const commits = new Map(), order = [];
  const stack = [repo.head];
  while (stack.length) {
    const sha = stack[stack.length - 1];
    let c = commits.get(sha);
    if (!c) commits.set(sha, c = repo.commit(sha));
    if (c.done) { stack.pop(); continue; }
    const todo = c.parents.filter(p => !commits.has(p));
    if (todo.length) stack.push(...todo.reverse());
    else { c.done = true; c.i = order.length; order.push(c); stack.pop(); }
  }
  for (const c of order) {
    c.up = c.parents.map(p => commits.get(p));
    c.kids = 0;
    for (const p of c.up) p.kids++;
    c.time = Math.max(c.time, ...c.up.map(p => p.time));
    c.ai = whichAI(c);
  }

  // 2. Lines. Line number L was written by commit birth[L], at row row[L] of chunk chunk[L].
  const birth = new Ints(), death = new Ints(), row = new Ints(), chunk = new Ints(), key = new Ints();
  const chunks = [], keys = new Map(), counts = [];
  const keyOf = s => {
    const k = s.replace(/\s+/g, '');
    let n = keys.get(k);
    if (n === undefined) { keys.set(k, n = keys.size); counts.push(/[\p{L}\p{N}]/u.test(k) ? k.length : 0); }
    return n;
  };
  const td = new TextDecoder();
  const load = sha => {
    const { data } = repo.get(sha);
    if (data.length > 1e6 || data.subarray(0, 8000).includes(0)) return null;
    const s = td.decode(data);
    if (!s) return { sha, keys: new Int32Array(0) };
    const rows = s.split('\n');
    if (rows[rows.length - 1] === '') rows.pop();
    if (s.length / rows.length > 400) return null; // minified or data
    return { sha, keys: Int32Array.from(rows, keyOf) };
  };
  const write = (f, j, c, path) => {
    if (f.chunk === undefined) { f.chunk = chunks.length; chunks.push({ path, sha: f.sha }); }
    const id = birth.n;
    birth.push(c.i); death.push(-1); row.push(j); chunk.push(f.chunk); key.push(f.keys[j]);
    return id;
  };

  // Files that differ between two trees: path -> [oldSha, newSha]
  const treeDiff = (a, b, at, out) => {
    if (a === b) return out;
    const A = new Map(a ? repo.tree(a).map(e => [e[0] + (e[2] ? '/' : ''), e[1]]) : []);
    const B = b ? repo.tree(b).map(e => [e[0] + (e[2] ? '/' : ''), e[1]]) : [];
    const one = (n, x, y) => {
      if (x === y) return;
      if (n.endsWith('/')) { if (!SKIP_DIR.test(n.slice(0, -1))) treeDiff(x, y, at + n, out); }
      else if (isCode(n)) out.set(at + n, [x, y]);
    };
    for (const [n, y] of B) { one(n, A.get(n), y); A.delete(n); }
    for (const [n, x] of A) one(n, x, undefined);
    return out;
  };

  let last = 0;
  for (const c of order) {
    const now = Date.now();
    if (now - last > 80) { onProgress(c.i / order.length, c.time); last = now; }
    const p1 = c.up[0];
    const state = !p1 ? new Map() : p1.kids === 1 ? p1.files : new Map(p1.files);
    const changed = treeDiff(p1 && p1.tree, c.tree, '', new Map());
    const others = c.up.slice(1);
    const gone = [], fresh = []; // for renames and moved blocks
    const work = [];
    for (const [path, [, sha]] of changed) {
      const old = state.get(path);
      if (!sha) { if (old) { gone.push([path, old]); state.delete(path); } continue; }
      const twin = others.map(p => p.files.get(path)).find(f => f && f.sha === sha);
      if (twin) { state.set(path, twin); if (old) lost(old, twin, c, true); continue; }
      const f = load(sha);
      if (!f) { state.delete(path); if (old) gone.push([path, old]); continue; }
      f.ids = new Int32Array(f.keys.length).fill(-1);
      work.push({ path, f, from: [old, ...others.map(p => p.files.get(path))].filter(Boolean) });
    }
    // A new file that is mostly an old one under a new name.
    const homeless = work.filter(w => !w.from.length);
    if (homeless.length && gone.length) pairRenames(homeless, gone);
    const removed = [];
    for (const { path, f, from } of work) {
      for (const g of from) {
        const m = diff(g.keys, f.keys);
        for (let j = 0; j < m.length; j++) if (f.ids[j] < 0 && m[j] >= 0) f.ids[j] = g.ids[m[j]];
      }
      state.set(path, f);
      fresh.push({ path, f });
      for (const g of from) removed.push([g, f]);
    }
    for (const [, g] of gone) if (!g.renamed) removed.push([g, null]);
    if (moves && removed.length && fresh.length) carryMoves(removed, fresh);
    const kept = new Set();
    for (const { path, f } of fresh) for (let j = 0; j < f.ids.length; j++) {
      if (f.ids[j] < 0) f.ids[j] = write(f, j, c, path); else kept.add(f.ids[j]);
    }
    for (const [g] of removed) for (const id of g.ids) if (!kept.has(id) && (others.length === 0 || death.a[id] < 0)) death.a[id] = c.i;

    c.files = state;
    for (const p of c.up) if (--p.kids === 0) p.files = null;
  }

  function lost(old, now, c) {
    const s = new Set(now.ids);
    for (const id of old.ids) if (!s.has(id) && death.a[id] < 0) death.a[id] = c.i;
  }

  function pairRenames(homeless, gone) {
    for (const w of homeless) {
      let best = 0.5, pick = null;
      const mine = new Map();
      for (const k of w.f.keys) mine.set(k, (mine.get(k) || 0) + 1);
      for (const g of gone) {
        const old = g[1];
        if (old.renamed) continue;
        const big = Math.max(old.keys.length, w.f.keys.length);
        if (Math.min(old.keys.length, w.f.keys.length) < big * best) continue;
        const left = new Map(mine);
        let same = 0;
        for (const k of old.keys) { const n = left.get(k); if (n) { same++; left.set(k, n - 1); } }
        const score = old.sha === w.f.sha ? 2 : same / big;
        if (score > best) { best = score; pick = old; }
      }
      if (pick) { pick.renamed = true; w.from.push(pick); }
    }
    for (const g of gone) if (g[1].renamed) { const o = g[1]; g[1] = { ...o, renamed: true }; delete o.renamed; }
  }

  // A block of 3 or more real lines cut from one place and pasted in another, in the same commit, is the same code.
  function carryMoves(removed, fresh) {
    const where = new Map();
    for (const [g, f] of removed) {
      const still = f && new Set(f.ids);
      g.left = g.ids.map((id, i) => (still && still.has(id) ? 0 : 1));
      for (let i = 0; i < g.keys.length; i++) if (g.left[i] && counts[g.keys[i]]) {
        const l = where.get(g.keys[i]);
        if (!l) where.set(g.keys[i], [[g, i]]); else if (l.length < 20) l.push([g, i]);
      }
    }
    for (const { f } of fresh) for (let j = 0; j < f.keys.length; j++) {
      if (f.ids[j] >= 0) continue;
      const spots = where.get(f.keys[j]);
      if (!spots) continue;
      let best = null, len = 0;
      for (const [g, i] of spots) {
        let n = 0, real = 0, chars = 0;
        while (j + n < f.keys.length && i + n < g.keys.length && f.ids[j + n] < 0 && g.left[i + n] && f.keys[j + n] === g.keys[i + n]) {
          const k = counts[f.keys[j + n]]; if (k) { real++; chars += k; } n++;
        }
        if (real >= 3 && chars >= 40 && n > len) { len = n; best = [g, i]; }
      }
      if (!best) continue;
      for (let n = 0; n < len; n++) { f.ids[j + n] = best[0].ids[best[1] + n]; best[0].left[best[1] + n] = 0; }
      j += len - 1;
    }
  }

  // 3. What is alive at HEAD.
  const tip = order[order.length - 1];
  const alive = new Uint8Array(birth.n);
  for (const f of tip.files.values()) for (const id of f.ids) alive[id] = 1;
  // Lines dropped inside a merge have no removing commit of their own: charge the mainline commit that merged them.
  const main = [];
  for (let c = tip; c; c = c.up[0]) main.push(c);
  const landed = new Int32Array(order.length).fill(-1);
  for (const m of main.reverse()) {
    const q = [m];
    while (q.length) { const c = q.pop(); if (landed[c.i] < 0) { landed[c.i] = m.i; q.push(...c.up); } }
  }
  const n = birth.n;
  for (let i = 0; i < n; i++) {
    if (alive[i]) death.a[i] = -1;
    else if (death.a[i] < 0) death.a[i] = landed[birth.a[i]];
  }
  if (!n) throw new RepoError('There is no code in this repo that this page knows how to read.');
  const real = new Uint8Array(n);
  for (let i = 0; i < n; i++) real[i] = counts[key.a[i]] ? 1 : 0;
  return { commits: order, n, birth: birth.a.subarray(0, n), death: death.a.subarray(0, n), row: row.a, chunk: chunk.a, chunks, real, files: tip.files };
}
