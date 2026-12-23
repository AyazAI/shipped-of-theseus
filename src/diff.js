// Line diff. a and b are Int32Arrays of line keys.
// Returns an Int32Array m with m[j] = the line of a that line j of b came from, or -1.
const MAX_D = 1200;

export function diff(a, b) {
  const m = new Int32Array(b.length).fill(-1);
  solve(a, b, 0, a.length, 0, b.length, m, 0);
  return m;
}

function solve(a, b, a0, a1, b0, b1, m, depth) {
  while (a0 < a1 && b0 < b1 && a[a0] === b[b0]) m[b0++] = a0++;
  while (a0 < a1 && b0 < b1 && a[a1 - 1] === b[b1 - 1]) m[--b1] = --a1;
  if (a0 === a1 || b0 === b1) return;
  if (myers(a, b, a0, a1, b0, b1, m)) return;
  // Too different for the exact method: pin the lines that appear once on each side, solve between them.
  const pins = depth < 8 ? anchors(a, b, a0, a1, b0, b1) : [];
  if (!pins.length) return;
  let pa = a0, pb = b0;
  for (const [i, j] of pins) { solve(a, b, pa, i, pb, j, m, depth + 1); m[j] = i; pa = i + 1; pb = j + 1; }
  solve(a, b, pa, a1, pb, b1, m, depth + 1);
}

function myers(a, b, a0, a1, b0, b1, m) {
  const N = a1 - a0, M = b1 - b0, max = Math.min(N + M, MAX_D), off = max + 1;
  const v = new Int32Array(2 * max + 3), trace = [];
  for (let d = 0; d <= max; d++) {
    trace.push(v.slice(off - d - 1, off + d + 2));
    for (let k = -d; k <= d; k += 2) {
      let x = k === -d || (k !== d && v[off + k - 1] < v[off + k + 1]) ? v[off + k + 1] : v[off + k - 1] + 1;
      let y = x - k;
      while (x < N && y < M && a[a0 + x] === b[b0 + y]) { x++; y++; }
      v[off + k] = x;
      if (x >= N && y >= M) { back(d, N, M); return true; }
    }
  }
  return false;
  function back(D, x, y) {
    for (let d = D; d >= 0; d--) {
      const t = trace[d], at = k => t[k + d + 1], k = x - y;
      const pk = k === -d || (k !== d && at(k - 1) < at(k + 1)) ? k + 1 : k - 1;
      const px = d ? at(pk) : 0, py = d ? px - pk : 0;
      while (x > px && y > py) { x--; y--; m[b0 + y] = a0 + x; }
      x = px; y = py;
    }
  }
}

function anchors(a, b, a0, a1, b0, b1) {
  const seen = new Map();
  for (let i = a0; i < a1; i++) seen.set(a[i], seen.has(a[i]) ? -1 : i);
  const inB = new Map();
  for (let j = b0; j < b1; j++) inB.set(b[j], inB.has(b[j]) ? -1 : j);
  const pairs = [];
  for (const [k, j] of inB) { const i = seen.get(k); if (j >= 0 && i >= 0) pairs.push([i, j]); }
  pairs.sort((p, q) => p[1] - q[1]);
  // Longest increasing run of a-positions.
  const tails = [], prev = new Int32Array(pairs.length).fill(-1);
  pairs.forEach(([i], n) => {
    let lo = 0, hi = tails.length;
    while (lo < hi) { const mid = (lo + hi) >> 1; if (pairs[tails[mid]][0] < i) lo = mid + 1; else hi = mid; }
    if (lo) prev[n] = tails[lo - 1];
    tails[lo] = n;
  });
  const out = [];
  for (let n = tails.length ? tails[tails.length - 1] : -1; n >= 0; n = prev[n]) out.push(pairs[n]);
  return out.reverse();
}
