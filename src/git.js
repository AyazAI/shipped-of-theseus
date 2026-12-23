// Reads a .git folder with no git installed. Read only.
// `io` is { read(path) -> Uint8Array | null, list(dir) -> [names] }, paths relative to .git
import { unzlibSync, inflateSync } from 'fflate';

const td = new TextDecoder();
const hex = (b, o = 0) => { let s = ''; for (let i = 0; i < 20; i++) s += (b[o + i] < 16 ? '0' : '') + b[o + i].toString(16); return s; };
const TYPES = [, 'commit', 'tree', 'blob', 'tag'];
export class RepoError extends Error {}

export class Repo {
  static async open(io, onProgress = () => {}) {
    const r = new Repo();
    r.io = io;
    const text = async p => { const b = await io.read(p); return b && td.decode(b).trim(); };

    const config = (await text('config')) || '';
    if (/objectformat\s*=\s*sha256/i.test(config)) throw new RepoError('This repo uses SHA-256 object names, which this page cannot read yet.');
    if (/refstorage\s*=\s*reftable/i.test(config)) throw new RepoError('This repo stores its branches as a reftable, which this page cannot read yet.');
    if (await io.read('objects/info/alternates')) throw new RepoError('This repo borrows its history from another folder on your computer. Make a full copy with "git clone --no-local" and open that.');
    r.partial = /promisor\s*=\s*true/i.test(config);

    const head = await text('HEAD');
    if (!head) throw new RepoError('There is no git history in that folder.');
    r.branch = head.startsWith('ref: ') ? head.slice(5) : null;
    r.head = r.branch ? await text(r.branch) : head;
    if (!r.head) {
      const packed = (await text('packed-refs')) || '';
      const line = packed.split('\n').find(l => l.endsWith(' ' + r.branch));
      r.head = line && line.slice(0, 40);
    }
    if (!/^[0-9a-f]{40}$/.test(r.head || '')) throw new RepoError('This repo has no commits on its current branch yet.');
    r.branch = r.branch && r.branch.replace('refs/heads/', '');

    const url = config.match(/\[remote "origin"\][^[]*?url\s*=\s*(\S+)/);
    r.name = url ? url[1].replace(/\/+$/, '').replace(/\.git$/, '').split(/[/:]/).pop() : null;
    r.shallow = new Set(((await text('shallow')) || '').split('\n').filter(Boolean));

    r.packs = [];
    const files = (await io.list('objects/pack')).filter(f => f.endsWith('.idx'));
    for (const [i, f] of files.entries()) {
      onProgress(i / files.length);
      const idx = await io.read('objects/pack/' + f);
      const data = await io.read('objects/pack/' + f.replace(/idx$/, 'pack'));
      if (data) r.packs.push(new Pack(idx, data, r));
    }
    // Loose objects are read up front, so that everything after this can be synchronous.
    r.loose = new Map();
    const dirs = (await io.list('objects')).filter(d => /^[0-9a-f]{2}$/.test(d));
    await Promise.all(dirs.map(async d => {
      for (const f of await io.list('objects/' + d)) if (/^[0-9a-f]{38}$/.test(f)) r.loose.set(d + f, await io.read(`objects/${d}/${f}`));
    }));
    onProgress(1);
    return r;
  }

  find(sha) {
    const l = this.loose.get(sha);
    if (l) {
      const raw = unzlibSync(l), z = raw.indexOf(0);
      return { type: td.decode(raw.subarray(0, z)).split(' ')[0], data: raw.subarray(z + 1) };
    }
    for (const p of this.packs) { const o = p.offsetOf(sha); if (o >= 0) return p.read(o); }
    return null;
  }

  get(sha) {
    const o = this.find(sha);
    if (o) return o;
    throw new RepoError(this.partial
      ? 'This is a partial clone, so some of the old code is not on your computer. Make a full clone and open that.'
      : `Part of this repo's history is missing (object ${sha.slice(0, 10)}).`);
  }

  commit(sha) {
    const s = td.decode(this.get(sha).data), cut = s.indexOf('\n\n');
    const head = s.slice(0, cut), c = { sha, parents: [], message: s.slice(cut + 2) };
    for (const l of head.split('\n')) {
      if (l.startsWith('tree ')) c.tree = l.slice(5);
      else if (l.startsWith('parent ')) c.parents.push(l.slice(7));
      else if (l.startsWith('author ')) c.author = l.slice(7).replace(/ \d+ [+-]\d+$/, '');
      else if (l.startsWith('committer ')) c.time = +(l.match(/ (\d+) [+-]\d+$/) || [0, 0])[1];
    }
    if (this.shallow.has(sha)) c.parents = [];
    return c;
  }

  // [name, sha, isDir]; submodules and symlinks are left out
  tree(sha) {
    const b = this.get(sha).data, out = [];
    for (let i = 0; i < b.length;) {
      const sp = b.indexOf(32, i), z = b.indexOf(0, sp), mode = td.decode(b.subarray(i, sp));
      if (mode === '40000' || mode.startsWith('100')) out.push([td.decode(b.subarray(sp + 1, z)), hex(b, z + 1), mode === '40000']);
      i = z + 21;
    }
    return out;
  }
}

class Pack {
  constructor(idx, data, repo) {
    const v = new DataView(idx.buffer, idx.byteOffset, idx.byteLength);
    if (v.getUint32(0) !== 0xff744f63 || v.getUint32(4) !== 2) throw new RepoError('This repo uses a very old pack format. Run "git repack -ad" and try again.');
    Object.assign(this, { idx, v, data, repo, n: v.getUint32(8 + 255 * 4), cache: new Map(), held: 0 });
    const n = this.n;
    this.names = 8 + 1024; this.offs = this.names + n * 24; this.big = this.offs + n * 4;
    this.sorted = new Float64Array(n + 1);
    for (let i = 0; i < n; i++) this.sorted[i] = this.offAt(i);
    this.sorted[n] = data.length - 20;
    this.sorted.sort();
  }
  offAt(i) {
    const o = this.v.getUint32(this.offs + i * 4);
    if (o < 0x80000000) return o;
    const p = this.big + (o - 0x80000000) * 8;
    return this.v.getUint32(p) * 2 ** 32 + this.v.getUint32(p + 4);
  }
  offsetOf(sha) {
    const first = parseInt(sha.slice(0, 2), 16), want = parseInt(sha.slice(0, 8), 16);
    let lo = first ? this.v.getUint32(8 + (first - 1) * 4) : 0, hi = this.v.getUint32(8 + first * 4);
    while (lo < hi) {
      const m = (lo + hi) >> 1, p = this.names + m * 20, a = this.v.getUint32(p);
      const c = a !== want ? a - want : (h => h < sha ? -1 : h > sha ? 1 : 0)(hex(this.idx, p));
      if (!c) return this.offAt(m);
      if (c < 0) lo = m + 1; else hi = m;
    }
    return -1;
  }
  endOf(off) {
    let lo = 0, hi = this.n;
    while (lo < hi) { const m = (lo + hi) >> 1; if (this.sorted[m] <= off) lo = m + 1; else hi = m; }
    return this.sorted[lo];
  }
  read(off) {
    const chain = [];
    let base;
    for (let at = off; ;) {
      const hit = this.cache.get(at);
      if (hit) { this.cache.delete(at); this.cache.set(at, hit); base = hit; break; }
      const d = this.data;
      let p = at, c = d[p++], type = (c >> 4) & 7, size = c & 15, mul = 16;
      while (c & 128) { c = d[p++]; size += (c & 127) * mul; mul *= 128; }
      let next = -1;
      if (type === 6) {
        c = d[p++]; let o = c & 127;
        while (c & 128) { c = d[p++]; o = (o + 1) * 128 + (c & 127); }
        next = at - o;
      } else if (type === 7) {
        const sha = hex(d, p); p += 20;
        next = this.offsetOf(sha);
        if (next < 0) { base = this.repo.get(sha); }
      }
      const raw = inflateSync(d.subarray(p + 2, this.endOf(at)), { out: new Uint8Array(size) });
      if (type < 5) { base = { type: TYPES[type], data: raw }; this.keep(at, base); break; }
      chain.push([at, raw]);
      if (base) break;
      at = next;
    }
    while (chain.length) {
      const [at, delta] = chain.pop();
      base = { type: base.type, data: applyDelta(base.data, delta) };
      this.keep(at, base);
    }
    return base;
  }
  keep(at, o) {
    this.cache.set(at, o); this.held += o.data.length;
    for (const [k, v] of this.cache) { if (this.held < 96e6) break; this.cache.delete(k); this.held -= v.data.length; }
  }
}

function applyDelta(base, d) {
  let p = 0;
  const num = () => { let r = 0, m = 1, c; do { c = d[p++]; r += (c & 127) * m; m *= 128; } while (c & 128); return r; };
  num();
  const out = new Uint8Array(num());
  let w = 0;
  while (p < d.length) {
    const c = d[p++];
    if (c & 128) {
      let o = 0, s = 0;
      if (c & 1) o = d[p++]; if (c & 2) o |= d[p++] << 8; if (c & 4) o |= d[p++] << 16; if (c & 8) o += d[p++] * 0x1000000;
      if (c & 16) s = d[p++]; if (c & 32) s |= d[p++] << 8; if (c & 64) s |= d[p++] << 16;
      if (!s) s = 0x10000;
      out.set(base.subarray(o, o + s), w); w += s;
    } else { out.set(d.subarray(p, p + c), w); w += c; p += c; }
  }
  return out;
}
