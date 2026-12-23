import { plan, draw, mid, KEEL, BED, C } from './ship.js';
import { slots, SLOTS, PL, PH } from './hull.js';
import { at } from './summary.js';
import { pick, dropped } from './open.js';

const $ = id => document.getElementById(id), DUR = 20;
const cv = $('sea'), g = cv.getContext('2d'), calm = matchMedia('(prefers-reduced-motion: reduce)').matches;
const demos = JSON.parse($('demo-data').textContent);
const pct = (a, b) => (b ? a / b * 100 : 0), show = p => (p > 0 && p < 1 ? '<1%' : p > 99 && p < 100 ? '>99%' : Math.round(p) + '%');
const num = n => n.toLocaleString('en');
const day = t => new Date(t * 1000).toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric' });
const esc = s => String(s).replace(/[&<>"]/g, c => `&#${c.charCodeAt(0)};`);
const span = d => { const x = Math.round(d / 86400); return x < 1 ? 'less than a day' : x === 1 ? '1 day' : x < 60 ? x + ' days' : x < 730 ? Math.round(x / 30.4) + ' months' : Math.round(x / 365) + ' years'; };

let data, pl, u = 0, playing = false, clock = 0, hot = -1, view, raf = 0, last = 0, busy = false;

function load(s, start = 0) {
  data = s; pl = plan(s); hot = -1; $('card').hidden = true;
  $('scale').textContent = s.k === 1 ? 'One plank is one line of code' : `One plank is about ${num(s.k)} lines of code`;
  $('fish').hidden = !pl.byOut.some(p => p.ai);
  document.querySelectorAll('#demos button').forEach((b, i) => b.setAttribute('aria-pressed', demos[i] === s));
  report();
  u = start; playing = start < 1;
  kick();
}

// ---- drawing
function layout(w, h, mobile) {
  const k = mobile ? w / 960 : Math.min(h / 790, w / 1250);
  return { k, ox: mobile ? w * 0.455 : w * 0.62, oy: h - (BED + 14) * k, w, h };
}
function moment() {
  const s = data.series;
  let i = s.findIndex(r => r[0] >= u); if (i < 0) i = s.length - 1;
  return s[i];
}
function sail() {
  const [, , ai, alive] = moment();
  const name = data.name.toUpperCase();
  return ai ? [show(pct(alive, ai)), 'OF AI CODE STILL ABOARD', name] : ['0', 'LINES LABELLED AI', name];
}
function paint(ctx, v, dpr) {
  ctx.setTransform(v.k * dpr, 0, 0, v.k * dpr, v.ox * dpr, v.oy * dpr);
  draw(ctx, pl, { u, dur: DUR, clock, hot, sail: sail(), bob: calm ? 0 : 1, box: [-v.ox / v.k, -v.oy / v.k, (v.w - v.ox) / v.k, (v.h - v.oy) / v.k] });
}
function frame() {
  const w = cv.clientWidth, h = cv.clientHeight, dpr = Math.min(devicePixelRatio || 1, 2);
  if (cv.width !== Math.round(w * dpr) || cv.height !== Math.round(h * dpr)) { cv.width = Math.round(w * dpr); cv.height = Math.round(h * dpr); }
  view = layout(w, h, innerWidth <= 820);
  paint(g, view, dpr);
  $('time').value = Math.min(1, u) * 1000;
  $('date').textContent = new Date(moment()[1] * 1000).toLocaleDateString('en-GB', { month: 'short', year: 'numeric' });
  $('play').textContent = playing ? 'Pause' : u >= 1 ? 'Replay' : 'Play';
}
const END = 1 + 2 / DUR; // let the last planks reach the floor
function tick(now) {
  raf = 0;
  if (!data) return;
  const dt = Math.min(0.05, (now - last) / 1000 || 0); last = now; clock += dt;
  if (playing) { u += dt / DUR; if (u >= END) { u = END; playing = false; } }
  frame();
  if (visible && !document.hidden && !window.__hold && (playing || !calm)) raf = requestAnimationFrame(tick);
}
const kick = () => { if (!raf) raf = requestAnimationFrame(tick); };
let visible = true;
new IntersectionObserver(e => { visible = e[0].isIntersecting; if (visible) kick(); }).observe(cv);
document.addEventListener('visibilitychange', kick);
let wide = innerWidth;
addEventListener('resize', () => { if (innerWidth !== wide) { wide = innerWidth; if (data) report(); } kick(); });

$('play').onclick = () => { if (!playing && u >= 1) u = 0; playing = !playing; release(); kick(); };
$('time').oninput = e => { playing = false; u = e.target.value / 1000; if (u >= 1) u = END; release(); kick(); };

// ---- reading a plank
const release = () => { hot = -1; $('card').hidden = true; };
function find(px, py, touch) {
  const x = (px - view.ox) / view.k, y = (py - view.oy) / view.k, slack = touch ? 12 / view.k : 3;
  let best = -1, d = slack;
  for (const p of pl.P) {
    if (u < p.in || p.slot === undefined) continue;
    let cx, cy, hw = PL / 2;
    if (u < p.out) { [cx, cy] = mid(p.slot); hw = (slots[p.slot].b - slots[p.slot].a) / 2; } else if (u - p.out > 1.9 / DUR) { cx = p.bx; cy = p.by; } else continue;
    const q = Math.max(Math.abs(x - cx) - hw, Math.abs(y - cy) - PH / 2, 0);
    if (q < d) { d = q; best = p.i; }
  }
  return best;
}
function open(i, px, py) {
  hot = i;
  const [b, d, path, text] = data.planks[i], B = data.used[b], D = data.used[d], lost = d >= 0 && u >= pl.P[i].out;
  const by = c => (c[2] ? `a commit labelled ${esc(c[2])}` : 'a commit with no AI label');
  $('card').innerHTML = `<code>${esc(text)}</code>Written ${day(B[1])} in ${by(B)}.<br>` +
    (lost ? `<b>Overboard after ${span(D[1] - B[1])}</b>, in ${by(D)}: "${esc(D[3])}"` : u >= 1 ? `<b>Still aboard</b> after ${span(data.to - B[1])}.` : '<b>Aboard</b> at this point.') +
    `<div class="path">${esc(data.paths[path])}</div>`;
  const c = $('card'); c.hidden = false;
  const w = c.offsetWidth, h = c.offsetHeight, top = cv.offsetTop;
  c.style.left = Math.max(12, Math.min(cv.clientWidth - w - 12, px - w / 2)) + 'px';
  const above = top + py - h - 16;
  c.style.top = (above > 8 ? above : Math.min(top + py + 18, top + cv.clientHeight - h - 8)) + 'px';
  kick();
}
cv.onpointermove = e => { if (e.pointerType === 'touch' || !view) return; const i = find(e.offsetX, e.offsetY); $('stage').classList.toggle('hot', i >= 0); if (i >= 0) open(i, e.offsetX, e.offsetY); else if (hot >= 0) { release(); kick(); } };
cv.onpointerleave = e => { if (e.pointerType !== 'touch') { release(); kick(); } };
cv.onclick = e => { const i = find(e.offsetX, e.offsetY, true); if (i >= 0) open(i, e.offsetX, e.offsetY); else { release(); kick(); } };
$('fish').onclick = () => {
  playing = false; if (u < 1) u = END;
  const lost = pl.byOut.filter(p => p.ai && p.i !== hot && data.planks[p.i][3].length > 14), all = lost.length ? lost : pl.byOut.filter(p => p.ai);
  const p = all[Math.floor(Math.random() * all.length)];
  frame(); open(p.i, view.ox + p.bx * view.k, view.oy + p.by * view.k);
  cv.scrollIntoView({ block: 'nearest', behavior: calm ? 'auto' : 'smooth' });
};

// ---- the report
function report() {
  const t = data.tot, { ai, other } = data.curve, name = esc(data.name);
  const lostAI = t.ai - t.aiAlive;
  let h = '';
  if (t.ai) {
    h += `<h2>${show(pct(t.aiAlive, t.ai))} of the AI's code in ${name} is still there</h2>
    <p class="sub">${num(t.aiAlive)} of ${num(t.ai)} lines from ${num(data.aiCommits)} commits labelled as AI. ${lostAI ? `Of the lines that went overboard, ${show(pct(t.aiByAI, lostAI))} were removed in a commit that was also labelled AI.` : ''}</p>`;
  } else h += `<h2>No commit in ${name} says an AI helped</h2><p class="sub">That may be true, or the labels were never added. The ship still shows how all ${num(t.other)} lines have fared.</p>`;
  if (data.shallow) h += '<p class="warn">This is a shallow clone, so its older history is missing and the numbers are off. Run "git fetch --unshallow" and open it again.</p>';
  const far = ai && other ? Math.min(ai.at(-1)[0], other.at(-1)[0]) : 0, d = [365, 180, 90, 30, 7].find(x => x <= far);
  h += '<div class="two"><div>';
  if (d) {
    const a = at(ai, d) * 100, o = at(other, d) * 100, gap = Math.round(a) - Math.round(o);
    h += `<h3>${Math.abs(gap) < 5 ? 'At the same age, there is little between them' : `At the same age, AI code ${gap > 0 ? 'lasted longer' : 'was replaced sooner'}`}</h3>
    <p>After ${d} days, ${show(a)} of AI lines were still there, and ${show(o)} of everything else. That is a fairer comparison than the totals, because newer code has had less time to be replaced.</p>`;
  } else if (ai || other) h += `<h3>How long code stays aboard</h3><p>There is too little ${ai && other ? 'history' : ai ? 'unlabelled code' : 'AI code'} here for a fair comparison.</p>`;
  h += '<div class="chart" id="chart"></div></div><div>';
  h += `<h3>By label</h3><table><tr><th scope="col">Label</th><th scope="col">Written</th><th scope="col">Still there</th></tr>${
    [...Object.entries(data.tools).sort((a, b) => b[1][0] - a[1][0]), ['Everything else', [t.other, t.otherAlive]]].map(([n, [a, b]]) => `<tr><td>${esc(n)}</td><td>${num(a)}</td><td>${a ? show(pct(b, a)) : '-'}</td></tr>`).join('')}</table>
  <p class="small">Lines of code, over ${num(data.commits)} commits from ${day(data.from)} to ${day(data.to)}.</p><button id="save">Save a picture</button></div></div>`;
  $('report').innerHTML = h;
  $('save').onclick = save;
  if (ai || other) chart(ai, other);
}
function chart(ai, other) {
  const both = [ai, other].filter(Boolean), W = $('chart').clientWidth, H = 250, R = 104;
  const maxD = Math.max(30, ai && other ? Math.min(Math.max(ai.at(-1)[0] * 1.25, 60), Math.max(ai.at(-1)[0], other.at(-1)[0])) : both[0].at(-1)[0]);
  const X = d => 38 + d / maxD * (W - 38 - R), Y = s => 10 + (1 - s) * (H - 40);
  const step = [7, 30, 90, 180, 365, 730, 1825].find(s => maxD / s <= (W < 480 ? 3 : 5)) || 3650;
  const lab = d => (step >= 365 ? d / 365 + (d === 365 ? ' year' : ' years') : d + ' days');
  let s = `<svg viewBox="0 0 ${W} ${H}" role="img" aria-label="Share of lines still in the code by age">`;
  for (const v of [0, 0.5, 1]) s += `<line x1="38" x2="${W - R}" y1="${Y(v)}" y2="${Y(v)}" stroke="#28525a"/><text x="30" y="${Y(v) + 4}" text-anchor="end">${v * 100}%</text>`;
  for (let d = step; d <= maxD; d += step) s += `<text x="${X(d)}" y="${H - 8}" text-anchor="middle">${lab(d)}</text>`;
  const ends = [];
  for (const [p, col, n] of [[other, '#cdbb8e', 'Everything else'], [ai, '#ef5b45', 'AI']]) if (p) {
    const q = p.filter(x => x[0] <= maxD);
    s += `<path fill="none" stroke="${col}" stroke-width="2.5" stroke-linejoin="round" d="M${q.map(([d, v], i) => (i ? `H${X(d).toFixed(1)}V${Y(v).toFixed(1)}` : `${X(d)} ${Y(v)}`)).join('')}"/>`;
    ends.push({ x: X(q.at(-1)[0]), y: Y(q.at(-1)[1]), n });
  }
  if (ends.length === 2 && Math.abs(ends[0].y - ends[1].y) < 18 && Math.abs(ends[0].x - ends[1].x) < 100) { const m = (ends[0].y + ends[1].y) / 2, up = ends[0].y <= ends[1].y ? 0 : 1; ends[up].y = m - 9; ends[1 - up].y = m + 9; }
  for (const e of ends) s += `<text class="end" x="${e.x + 8}" y="${e.y + 5}">${e.n}</text>`;
  s += `<line id="hair" y1="10" y2="${H - 30}" stroke="#e8f1ea" visibility="hidden"/></svg><div class="tip" hidden></div>`;
  const box = $('chart'); box.innerHTML = s;
  const tip = box.querySelector('.tip'), hair = $('hair');
  box.onpointermove = e => {
    const r = box.getBoundingClientRect(), d = Math.round((((e.clientX - r.left) / r.width * W) - 38) / (W - 38 - R) * maxD);
    if (d < 0 || d > maxD) return box.onpointerleave();
    const v = p => { const y = at(p, d); return y === null ? 'too few lines' : show(y * 100); };
    hair.setAttribute('x1', X(d)); hair.setAttribute('x2', X(d)); hair.setAttribute('visibility', 'visible');
    tip.hidden = false; tip.innerHTML = `After ${d} days` + (ai ? `<br>AI: <b>${v(ai)}</b>` : '') + (other ? `<br>Everything else: <b>${v(other)}</b>` : '');
    tip.style.left = Math.min(r.width - tip.offsetWidth, X(d) / W * r.width + 10) + 'px';
  };
  box.onpointerleave = () => { tip.hidden = true; hair.setAttribute('visibility', 'hidden'); };
}

function save() {
  const c = document.createElement('canvas'); c.width = 1600; c.height = 900;
  const x = c.getContext('2d'), was = [u, hot];
  u = END; hot = -1;
  paint(x, { k: 1.06, ox: 960, oy: 535, w: 1600, h: 900 }, 1);
  [u, hot] = was;
  x.setTransform(1, 0, 0, 1, 0, 0); x.textAlign = 'left'; x.fillStyle = C.ink;
  let size = 84; do { x.font = `800 ${size}px "Big Shoulders Stencil"`; size -= 4; } while (x.measureText(data.name).width > 430 && size > 26);
  x.fillText(data.name, 56, 118);
  x.font = '500 25px "Schibsted Grotesk"';
  const t = data.tot;
  [`${num(t.aiAlive)} of ${num(t.ai)} lines`, 'labelled as AI are still there.'].forEach((l, i) => x.fillText(l, 58, 166 + i * 34));
  x.fillStyle = C.ai[0]; x.fillRect(58, 236, 34, 11); x.fillStyle = C.other[0]; x.fillRect(58, 270, 34, 11);
  x.fillStyle = C.ink; x.font = '500 21px "Schibsted Grotesk"'; x.fillText('Labelled as AI', 104, 249); x.fillText('Everything else', 104, 283);
  x.fillStyle = '#e8f1ea'; x.font = '700 27px "Big Shoulders Stencil"'; x.fillText('SHIPPED OF THESEUS', 58, 850);
  c.toBlob(b => { const a = document.createElement('a'); a.href = URL.createObjectURL(b); a.download = `${data.name}-ship.png`; a.click(); setTimeout(() => URL.revokeObjectURL(a.href), 5000); });
}

// ---- opening a repo
const say = (t, bad) => { $('status').textContent = t; $('status').classList.toggle('bad', !!bad); };
async function start(get) {
  if (busy) return;
  busy = true; $('open').disabled = true;
  try {
    say('Looking for the history');
    const { files, name } = await get();
    const url = URL.createObjectURL(new Blob([window.__worker], { type: 'text/javascript' }));
    const w = new Worker(url);
    const s = await new Promise((ok, no) => {
      w.onmessage = ({ data: m }) => {
        if (m.error) no(new Error(m.error));
        else if (m.done) ok(m.done);
        else say(m.step + (m.p > 0 && m.p < 1 ? ` ${Math.round(m.p * 100)}%, ${day(m.time)}` : ''));
      };
      w.onerror = e => { e.preventDefault(); no(new Error('This repo is too big for one browser tab, or something in it could not be read.')); };
      w.postMessage({ files, name, slots: SLOTS });
    }).finally(() => { w.terminate(); URL.revokeObjectURL(url); });
    say(''); load(s);
    scrollTo({ top: innerWidth <= 820 ? cv.offsetTop : 0, behavior: 'smooth' });
  } catch (e) {
    say(e.name === 'AbortError' ? '' : e.name === 'NotAllowedError' || e.name === 'SecurityError' ? 'The browser was not allowed to read that folder.' : e.message, e.name !== 'AbortError');
  } finally { busy = false; $('open').disabled = false; }
}
$('open').onclick = () => start(pick);
let depth = 0;
addEventListener('dragenter', e => { e.preventDefault(); depth++; $('drop').hidden = false; });
addEventListener('dragleave', () => { if (--depth <= 0) { depth = 0; $('drop').hidden = true; } });
addEventListener('dragover', e => e.preventDefault());
addEventListener('drop', e => { e.preventDefault(); depth = 0; $('drop').hidden = true; start(() => dropped(e.dataTransfer)); });

for (const d of demos) {
  const b = document.createElement('button');
  b.textContent = d.slug; b.onclick = () => { if (busy) return; say(''); load(d); cv.scrollIntoView({ behavior: calm ? 'auto' : 'smooth', block: 'end' }); };
  $('demos').append(b);
}
window.__film = { seek(v, c) { window.__hold = true; u = v; clock = c; playing = v < 1; frame(); }, open, find: t => data.planks.findIndex(p => p[3].startsWith(t)), get pl() { return pl; }, get view() { return view; }, start, END };
document.fonts.load('800 40px "Big Shoulders Stencil"').then(() => load(demos[0], calm ? END : 0));
document.fonts.load('500 20px "Schibsted Grotesk"');
