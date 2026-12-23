// Turns the walked history into what the page shows: totals, a survival curve, and a ship's worth of planks.
const DAY = 86400;

export function summarise(repo, w, { slots, name }) {
  const { commits, birth, death, real, chunk, row, chunks } = w;
  const ids = [];
  for (let i = 0; i < w.n; i++) if (real[i]) ids.push(i);
  const isAI = i => commits[birth[i]].ai !== null;
  const born = i => commits[birth[i]].time, died = i => (death[i] < 0 ? Infinity : commits[death[i]].time);
  const now = commits[commits.length - 1].time;

  const tot = { ai: 0, aiAlive: 0, other: 0, otherAlive: 0, aiByAI: 0 }, tools = {};
  for (const i of ids) {
    const alive = death[i] < 0, tool = commits[birth[i]].ai;
    if (tool) {
      tot.ai++; if (alive) tot.aiAlive++; else if (commits[death[i]].ai) tot.aiByAI++;
      const t = tools[tool] ||= [0, 0]; t[0]++; if (alive) t[1]++;
    } else { tot.other++; if (alive) tot.otherAlive++; }
  }

  // Events in commit order: +1 when a line is written, -1 when it is removed.
  const perCommit = commits.map(() => [0, 0, 0, 0]);
  for (const i of ids) {
    const a = isAI(i) ? 0 : 2;
    perCommit[birth[i]][a]++;
    if (death[i] >= 0) perCommit[death[i]][a + 1]++;
  }
  let run = [0, 0, 0, 0], peak = 0;
  const series = [];
  const total = ids.length + ids.filter(i => death[i] >= 0).length;
  let seen = 0, next = 0;
  perCommit.forEach((p, c) => {
    run = run.map((v, j) => v + p[j]);
    seen += p[0] + p[1] + p[2] + p[3];
    peak = Math.max(peak, run[0] - run[1] + run[2] - run[3]);
    if (seen >= next || c === commits.length - 1) { series.push([+(seen / total).toFixed(5), commits[c].time, run[0], run[0] - run[1], run[2], run[2] - run[3]]); next = seen + total / 400; }
  });

  // One plank is every k-th line, so the ship is a fair sample. k grows until the ship is big enough to hold it.
  let k = Math.max(1, Math.floor(peak / slots)), sample;
  for (; ; k = Math.max(k + 1, Math.floor(k * 1.02))) {
    sample = ids.filter((_, j) => j % k === (k >> 1));
    if (crew(sample) <= slots) break;
  }
  function crew(s) {
    const d = new Int32Array(commits.length);
    for (const i of s) { d[birth[i]]++; if (death[i] >= 0) d[death[i]]--; }
    let n = 0, m = 0; for (const x of d) { n += x; m = Math.max(m, n); }
    return m;
  }

  const td = new TextDecoder(), texts = new Map(), paths = [], pathAt = new Map(), used = [], usedAt = new Map();
  const wanted = new Map();
  for (const i of sample) { const s = chunks[chunk[i]].sha; if (!wanted.has(s)) wanted.set(s, []); wanted.get(s).push(i); }
  for (const [sha, list] of wanted) {
    const rows = td.decode(repo.get(sha).data).split('\n');
    for (const i of list) texts.set(i, rows[row[i]].trim().slice(0, 110));
  }
  const note = c => {
    if (c < 0) return -1;
    if (!usedAt.has(c)) { usedAt.set(c, used.length); used.push([commits[c].sha.slice(0, 8), commits[c].time, commits[c].ai || 0, commits[c].message.trim().split('\n')[0].slice(0, 90), c]); }
    return usedAt.get(c);
  };
  const planks = sample.map(i => {
    const p = chunks[chunk[i]].path;
    if (!pathAt.has(p)) { pathAt.set(p, paths.length); paths.push(p); }
    return [note(birth[i]), note(death[i]), pathAt.get(p), texts.get(i)];
  });
  const prog = new Map();
  seen = 0;
  perCommit.forEach((p, c) => { seen += p[0] + p[1] + p[2] + p[3]; prog.set(c, +(seen / total).toFixed(5)); });
  for (const u of used) u[4] = prog.get(u[4]);

  const curve = { ai: survive(ids.filter(isAI)), other: survive(ids.filter(i => !isAI(i))) };
  // Share of lines still there after d days (Kaplan-Meier, so young lines count for as long as they have been watched).
  function survive(list) {
    if (list.length < 200) return null;
    const end = new Map();
    for (const i of list) {
      const d = Math.floor((Math.min(died(i), now) - born(i)) / DAY), e = end.get(d) || [0, 0];
      e[death[i] < 0 ? 1 : 0]++; end.set(d, e);
    }
    let risk = list.length, s = 1;
    const pts = [[0, 1]];
    for (const d of [...end.keys()].sort((a, b) => a - b)) {
      if (risk < Math.max(200, list.length * 0.05)) break;
      const [x, c] = end.get(d);
      s *= 1 - x / risk; risk -= x + c;
      pts.push([d + 1, +s.toFixed(4)]);
    }
    return pts;
  }

  return {
    name: name || repo.name || 'your repo', branch: repo.branch, shallow: repo.shallow.size > 0,
    commits: commits.length, aiCommits: commits.filter(c => c.ai).length, from: commits[0].time, to: now,
    tot, tools, series, k, planks, used, paths, curve,
  };
}
export const at = (pts, d) => { let v = null; if (pts && pts[pts.length - 1][0] >= d) for (const [x, s] of pts) if (x <= d) v = s; return v; };
