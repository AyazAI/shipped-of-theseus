// Draws the ship, the sea and everything that went overboard.
import { slots, ends, line, PL, PH } from './hull.js';

export const C = {
  sky: '#A7CCC8', skyLow: '#D3E2D8', sea: '#176068', deep: '#0b2a33', ink: '#12292f',
  ai: ['#EF5B45', '#E94F39', '#F36A52', '#E2482F'], other: ['#CDBB8E', '#C4B083', '#D6C69C', '#BCA97E'],
  sail: '#F6F1E1', sailShade: '#DDD5BF', wood: '#4A3527', woodDark: '#2C211B',
};
export const KEEL = 58, BED = 330; // depth of the keel and of the sea floor below the waterline
const rng = s => () => ((s = Math.imul(s ^ (s >>> 15), 2246822519) + 0x9e3779b9 | 0), ((s ^ (s >>> 13)) >>> 0) / 4294967296);
const ease = t => 1 - (1 - t) ** 3;

// Give every plank a place on the ship and, if it was lost, a place on the sea floor.
export function plan(s) {
  const ev = [];
  s.planks.forEach(([b, d], i) => {
    ev.push([s.used[b][4], 1, i]);
    if (d >= 0) ev.push([s.used[d][4], 0, i]);
  });
  ev.sort((a, b) => a[0] - b[0] || a[1] - b[1] || a[2] - b[2]);
  const rand = rng(77), free = slots.map((_, i) => i), P = s.planks.map(([b, d], i) => ({ i, ai: s.used[b][2] !== 0, tint: (rand() * 4) | 0, in: 0, out: Infinity }));
  const put = x => { let lo = 0, hi = free.length; while (lo < hi) { const m = (lo + hi) >> 1; if (free[m] < x) lo = m + 1; else hi = m; } free.splice(lo, 0, x); };
  const lostN = ev.filter(e => !e[1]).length;
  const spread = Math.min(425, Math.max(170, lostN * 1.25)), w = PL + 2, cols = Math.floor(spread * 2 / w), h = new Float64Array(cols * 2 + 2);
  ev.forEach(([, up, i], n) => {
    const p = P[i], t = (n + 0.5) / ev.length;
    if (up) { p.in = t; p.slot = free.length ? free.shift() : 0; return; }
    if (p.slot === undefined) return;
    p.out = t; put(p.slot);
    let best = 0, low = 1e9;
    for (let k = 0; k < 7; k++) {
      const g = (rand() + rand() + rand()) / 1.5 - 1, c = Math.max(0, Math.min(cols * 2 - 1, Math.round((g * 0.98 + 1) * cols)));
      const top = Math.max(h[c], h[c + 1]);
      if (top < low) { low = top; best = c; }
    }
    h[best] = h[best + 1] = low + PH + 0.4;
    p.low = low;
    p.bx = (best - cols) * w / 2 + (rand() - 0.5) * 6; p.rot = (rand() - 0.5) * 0.22; p.spin = (rand() - 0.5) * 9; p.sway = rand() * 6;
  });
  // A very tall pile is pressed flatter so that it stays under the keel.
  const squash = Math.min(1, 215 / Math.max(...h));
  for (const p of P) if (p.out < Infinity) p.by = BED - p.low * squash - PH / 2;
  return { P, byOut: P.filter(p => p.out < Infinity).sort((a, b) => a.out - b.out) };
}

export function mid(slot) { const q = slots[slot]; return [(q.a + q.b) / 2, KEEL + (q.ya + q.yb) / 2]; }

function board(g, x, y, rot, len, p, hot) {
  g.save(); g.translate(x, y); g.rotate(rot);
  g.fillStyle = (p.ai ? C.ai : C.other)[p.tint];
  g.fillRect(-len / 2, -PH / 2, len, PH);
  g.fillStyle = 'rgba(30,15,5,.22)'; g.fillRect(-len / 2, PH / 2 - 1.5, len, 1.5);
  g.fillStyle = 'rgba(20,10,5,.5)'; g.fillRect(-len / 2 + 2, -0.7, 1.3, 1.3); g.fillRect(len / 2 - 3.3, -0.7, 1.3, 1.3);
  if (hot) { g.strokeStyle = '#fff'; g.lineWidth = 2; g.strokeRect(-len / 2 - 1.5, -PH / 2 - 1.5, len + 3, PH + 3); }
  g.restore();
}

// g is already scaled to world units with (0,0) on the waterline under the middle of the ship.
// u = place in history 0..1, dur = seconds the whole replay takes, clock = seconds, for the waves.
export function draw(g, pl, { u, dur, clock, box, hot = -1, sail, bob = 1 }) {
  const [x0, y0, x1, y1] = box, W = x1 - x0;
  const lift = Math.sin(clock * 0.9) * 2.2 * bob, roll = Math.sin(clock * 0.65) * 0.006 * bob;
  let gr = g.createLinearGradient(0, y0, 0, 0);
  gr.addColorStop(0, C.sky); gr.addColorStop(1, C.skyLow);
  g.fillStyle = gr; g.fillRect(x0, y0, W, -y0 + 1);
  gr = g.createLinearGradient(0, -6, 0, BED);
  gr.addColorStop(0, C.sea); gr.addColorStop(1, C.deep);
  g.fillStyle = gr; g.fillRect(x0, -6, W, y1 + 7);

  g.save(); g.translate(0, lift); g.rotate(roll);
  rig(g, sail);
  hull(g);
  const T = 0.45 / dur;
  const falling = [];
  for (const p of pl.P) {
    if (u < p.in || p.slot === undefined) continue;
    if (u >= p.out) { falling.push(p); continue; }
    const q = slots[p.slot], t = Math.min(1, (u - p.in) / T), y = KEEL + (q.ya + q.yb) / 2;
    g.globalAlpha = Math.min(1, t * 3);
    board(g, (q.a + q.b) / 2, y - (1 - ease(t)) * 46, Math.atan2(q.yb - q.ya, q.b - q.a), q.b - q.a, p, p.i === hot);
  }
  g.globalAlpha = 1;
  g.restore();

  // Water in front of the hull.
  g.fillStyle = 'rgba(16,78,88,.3)';
  g.beginPath(); g.moveTo(x0, y1);
  for (let x = x0; x <= x1 + 8; x += 8) g.lineTo(x, wave(x, clock));
  g.lineTo(x1 + 8, y1); g.fill();
  g.strokeStyle = 'rgba(240,250,245,.75)'; g.lineWidth = 1.6; g.beginPath();
  for (let x = x0; x <= x1 + 8; x += 8) g.lineTo(x, wave(x, clock));
  g.stroke();

  // Sea floor, a pale line of sand under the pile.
  g.fillStyle = '#28464a'; g.beginPath(); g.moveTo(x0, y1 + 1);
  for (let x = x0; x <= x1 + 20; x += 20) g.lineTo(x, BED + 1 + Math.sin(x * 0.013) * 2.5);
  g.lineTo(x1 + 20, y1 + 1); g.fill();

  const F = 1.9 / dur;
  for (const p of pl.byOut) {
    if (p.out > u) break;
    const t = (u - p.out) / F;
    if (t >= 1) { board(g, p.bx, p.by, p.rot, PL, p, p.i === hot); continue; }
    const [sx, sy] = mid(p.slot), dir = p.bx >= sx ? 1 : -1, a = Math.min(1, t / 0.28), b = Math.max(0, (t - 0.28) / 0.72);
    const ox = sx + dir * 34 * a, oy = a < 1 ? sy + (6 - sy) * a * a - 60 * a * (1 - a) : 6;
    const e = b * (2 - b), x = ox + (p.bx - ox) * e + Math.sin(b * 9 + p.sway) * 10 * (1 - b), y = oy + (p.by - oy) * b;
    board(g, x, y, p.rot + p.spin * (1 - t) * (1 - t) * 0.6, PL, p, p.i === hot);
    if (a === 1 && b < 0.22 && sy < 0) {
      g.strokeStyle = `rgba(240,250,245,${0.8 - b * 3.6})`; g.lineWidth = 1.5;
      g.beginPath(); g.ellipse(ox, 2, 8 + b * 110, 1.5 + b * 9, 0, 0, 7); g.stroke();
    }
  }
}
const wave = (x, t) => Math.sin(x * 0.021 + t * 1.1) * 2.2 + Math.sin(x * 0.047 - t * 0.8) * 1.3;

function hull(g) {
  // The dark inside of the hull and its ribs show wherever a plank is missing.
  const edge = (rows, pick) => rows.map(r => { const x = ends(r)[pick]; return [x, KEEL + line(r, x)]; });
  const up = [...Array(21).keys()];
  g.fillStyle = C.woodDark;
  g.beginPath();
  g.moveTo(-275, KEEL + 2);
  for (const [x, y] of edge(up, 0)) g.lineTo(x - 1, y);
  g.lineTo(-235, KEEL + line(20, -235) - 5); g.lineTo(-235, KEEL + line(18, -235) - 5);
  g.lineTo(-150, KEEL + line(18, -150) - 5); g.lineTo(-150, KEEL + line(15, -150) - 5);
  for (let x = -140; x <= 290; x += 20) g.lineTo(x, KEEL + line(15, x) - 5);
  g.lineTo(290, KEEL + line(18, 290) - 5);
  for (const [x, y] of edge(up.slice(0, 19).reverse(), 1)) g.lineTo(x + 1, y);
  g.lineTo(215, KEEL + 2); g.closePath(); g.fill();
  g.save(); g.clip(); g.strokeStyle = '#5b4433'; g.lineWidth = 4;
  for (let x = -380; x < 430; x += 26) { g.beginPath(); g.moveTo(x, KEEL + 4); g.quadraticCurveTo(x + (x > 0 ? 6 : -6), -40, x + (x > 0 ? 10 : -10), -230); g.stroke(); }
  g.restore();
  // Keel, stem and rudder.
  g.strokeStyle = C.wood; g.lineCap = 'round'; g.lineJoin = 'round'; g.lineWidth = 7;
  g.beginPath(); g.moveTo(-285, KEEL + 3); g.lineTo(212, KEEL + 3);
  for (const [x, y] of edge(up.slice(0, 19), 1)) g.lineTo(x + 5, y);
  g.stroke();
  g.fillStyle = C.wood; g.beginPath(); g.moveTo(-290, KEEL + 6); g.lineTo(-338, KEEL + 2); g.lineTo(-404, -52); g.lineTo(-388, -56); g.closePath(); g.fill();
}

function rig(g, sail) {
  const masts = [[-245, -345, 0.8], [15, -415, 1], [255, -330, 0.8]];
  g.strokeStyle = 'rgba(44,33,27,.65)'; g.lineWidth = 1.1;
  const rope = (a, b, c, d) => { g.beginPath(); g.moveTo(a, b); g.lineTo(c, d); g.stroke(); };
  for (const [x, top] of masts) for (const s of [-1, 1]) for (let k = 1; k < 4; k++) rope(x, top + 30, x + s * (18 + k * 17), -70);
  rope(255, -325, 505, -165); rope(255, -230, 505, -165); rope(15, -410, 255, -300); rope(-245, -340, 15, -400);
  g.strokeStyle = C.wood; g.lineCap = 'round'; g.lineWidth = 8; g.beginPath(); g.moveTo(385, -112); g.lineTo(508, -166); g.stroke();
  // Jib
  g.fillStyle = C.sailShade; g.beginPath(); g.moveTo(268, -300); g.quadraticCurveTo(400, -240, 490, -166); g.quadraticCurveTo(390, -178, 340, -140); g.quadraticCurveTo(320, -220, 268, -300); g.fill();
  for (const [x, top, s] of masts) {
    g.lineWidth = 9 * s; g.strokeStyle = C.wood; g.beginPath(); g.moveTo(x, -60); g.lineTo(x, top); g.stroke();
  }
  cloth(g, -245, -315, 62, 74, 52); cloth(g, -245, -232, 78, 92, 84);
  cloth(g, 255, -300, 60, 74, 50); cloth(g, 255, -220, 74, 88, 78);
  cloth(g, 15, -392, 84, 104, 62);
  cloth(g, 15, -314, 124, 142, 176);
  g.fillStyle = C.ai[0]; g.beginPath(); g.moveTo(15, -416); g.quadraticCurveTo(45, -424, 62, -412); g.quadraticCurveTo(78, -402, 98, -409); g.lineTo(98, -396); g.quadraticCurveTo(74, -390, 58, -398); g.quadraticCurveTo(42, -406, 15, -400); g.fill();
  if (sail) {
    g.fillStyle = C.ink; g.textAlign = 'center'; g.textBaseline = 'alphabetic';
    g.font = '800 128px "Big Shoulders Stencil"'; g.fillText(sail[0], 17, -194);
    g.font = '700 27px "Big Shoulders Stencil"'; g.fillText(sail[1], 17, -162);
    let size = 38; do g.font = `700 ${size--}px "Big Shoulders Stencil"`; while (g.measureText(sail[2]).width > 158 && size > 9);
    g.fillText(sail[2], 16, -362 + size * 0.36);
  }
}
function cloth(g, x, y, a, b, h) {
  g.strokeStyle = C.wood; g.lineWidth = 5; g.lineCap = 'round'; g.beginPath(); g.moveTo(x - a - 8, y); g.lineTo(x + a + 8, y); g.stroke();
  g.fillStyle = C.sail; g.beginPath(); g.moveTo(x - a, y);
  g.quadraticCurveTo(x - b - 6, y + h * 0.55, x - b, y + h);
  g.quadraticCurveTo(x, y + h - 20, x + b, y + h);
  g.quadraticCurveTo(x + b + 6, y + h * 0.55, x + a, y); g.closePath(); g.fill();
  g.strokeStyle = C.sailShade; g.lineWidth = 1.4;
  for (const t of [-0.5, 0.5]) { g.beginPath(); g.moveTo(x + a * t, y + 3); g.quadraticCurveTo(x + b * t * 1.1, y + h * 0.5, x + b * t, y + h - 14); g.stroke(); }
}
