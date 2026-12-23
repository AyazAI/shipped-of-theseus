// Builds small repos with real git and checks what the page would say about them.
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import assert from 'node:assert/strict';
import { Repo } from '../src/git.js';
import { walk } from '../src/walk.js';
import { diff } from '../src/diff.js';
import { whichAI } from '../src/who.js';
import { summarise } from '../src/summary.js';
import { SLOTS } from '../src/hull.js';
import { folder } from './io.js';

let passed = 0;
const test = async (name, f) => { await f(); passed++; console.log('ok  ' + name); };
const made = [];
function repo() {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'sot-')); made.push(dir);
  let t = 1.7e9;
  const git = (...a) => execFileSync('git', ['-C', dir, ...a], { env: { ...process.env, GIT_AUTHOR_NAME: 'A', GIT_AUTHOR_EMAIL: 'a@x', GIT_COMMITTER_NAME: 'A', GIT_COMMITTER_EMAIL: 'a@x', GIT_AUTHOR_DATE: `${t} +0000`, GIT_COMMITTER_DATE: `${t} +0000`, GIT_CONFIG_GLOBAL: '/dev/null' }, maxBuffer: 1e9 }).toString();
  git('init', '-q', '-b', 'main'); git('config', 'commit.gpgsign', 'false');
  return {
    dir, git,
    put: (f, rows) => { fs.mkdirSync(path.dirname(path.join(dir, f)), { recursive: true }); fs.writeFileSync(path.join(dir, f), rows.join('\n') + '\n'); },
    commit: (m, days = 1) => { t += days * 86400; git('add', '-A'); git('commit', '-q', '--allow-empty', '-m', m); },
    pass: days => { t += days * 86400; },
    read: async o => { const r = await Repo.open(folder(path.join(dir, '.git'))); return [r, walk(r, o)]; },
  };
}
const AI = '\n\nCo-Authored-By: Claude <noreply@anthropic.com>';
const rows = (tag, n) => Array.from({ length: n }, (_, i) => `const ${tag}${i} = make_${tag}(${i}, "${tag}");`);
const count = w => { const c = { ai: 0, aiAlive: 0, other: 0, otherAlive: 0 }; for (let i = 0; i < w.n; i++) if (w.real[i]) { const k = w.commits[w.birth[i]].ai ? 'ai' : 'other'; c[k]++; if (w.death[i] < 0) c[k + 'Alive']++; } return c; };

await test('diff finds a longest common part on random input', () => {
  for (let n = 0; n < 400; n++) {
    const r = () => Int32Array.from({ length: Math.random() * 30 }, () => Math.random() * 6), a = r(), b = r(), m = diff(a, b);
    let last = -1, hit = 0;
    m.forEach((i, j) => { if (i >= 0) { assert.equal(a[i], b[j]); assert.ok(i > last); last = i; hit++; } });
    const L = Array.from({ length: a.length + 1 }, () => new Int32Array(b.length + 1));
    for (let i = 1; i <= a.length; i++) for (let j = 1; j <= b.length; j++) L[i][j] = a[i - 1] === b[j - 1] ? L[i - 1][j - 1] + 1 : Math.max(L[i - 1][j], L[i][j - 1]);
    assert.equal(hit, L[a.length][b.length]);
  }
});

await test('AI labels are recognised, and people called Claude are not', () => {
  const m = (message, author) => whichAI({ message, author });
  assert.equal(m('x\n\nCo-Authored-By: Claude Opus 4.5 <noreply@anthropic.com>'), 'Claude');
  assert.equal(m('x\n\n🤖 Generated with [Claude Code](https://claude.com/claude-code)'), 'Claude');
  assert.equal(m('x\n\nCo-authored-by: Copilot <175728472+Copilot@users.noreply.github.com>'), 'Copilot');
  assert.equal(m('x\n\nCo-authored-by: Cursor <cursoragent@cursor.com>'), 'Cursor');
  assert.equal(m('x\n\nAssisted-by: OpenAI Codex'), 'Codex' );
  assert.equal(m('x', 'Someone (aider) <s@x.com>'), 'Aider');
  assert.equal(m('x', 'devin-ai-integration[bot] <1+devin-ai-integration[bot]@users.noreply.github.com>'), 'Devin');
  assert.equal(m('x\n\nCo-authored-by: Claude Dupont <claude.dupont@example.fr>'), null);
  assert.equal(m('x\n\nCo-authored-by: Devin Smith <devin@example.com>'), null);
  assert.equal(m('Remove the text "Generated with Claude Code" from docs'), null);
  assert.equal(m('Fix the cursor position'), null);
});

await test('written, replaced and surviving lines add up', async () => {
  const r = repo();
  r.put('a.js', rows('one', 10)); r.commit('start');
  r.put('a.js', [...rows('one', 10), ...rows('two', 20)]); r.commit('add' + AI);
  r.put('a.js', [...rows('one', 10), ...rows('two', 20).slice(0, 15), ...rows('new', 5)]); r.commit('rework', 10);
  const [g, w] = await r.read();
  assert.deepEqual(count(w), { ai: 20, aiAlive: 15, other: 15, otherAlive: 15 });
  const s = summarise(g, w, { slots: SLOTS });
  assert.equal(s.k, 1); assert.equal(s.planks.length, 35);
  const lost = s.planks.filter(p => p[1] >= 0);
  assert.equal(lost.length, 5); assert.match(lost[0][3], /^const two1[5-9]/); assert.equal(s.used[lost[0][1]][3], 'rework');
});

await test('a rename, a new indent and a moved block are not losses', async () => {
  const r = repo();
  r.put('a.js', rows('one', 30)); r.commit('start' + AI);
  r.git('mv', 'a.js', 'b.js'); r.put('b.js', rows('one', 30).map((l, i) => (i < 25 ? '    ' + l : l))); r.commit('rename and indent');
  r.put('b.js', rows('one', 30).slice(0, 15)); r.put('lib/c.js', [...rows('new', 30), ...rows('one', 30).slice(15)]); r.commit('split');
  assert.deepEqual(count((await r.read())[1]), { ai: 30, aiAlive: 30, other: 30, otherAlive: 30 });
});

await test('lines keep their author through a merge, and a removal on a branch is dated there', async () => {
  const r = repo();
  r.put('a.js', rows('one', 20)); r.commit('start');
  r.git('checkout', '-q', '-b', 'side'); r.put('a.js', rows('one', 20).slice(5)); r.put('b.js', rows('side', 8)); r.commit('side' + AI);
  r.git('checkout', '-q', 'main'); r.put('a.js', [...rows('one', 20), ...rows('main', 3)]); r.commit('main');
  r.pass(3); r.git('merge', '-q', '--no-ff', '-m', 'merge', 'side');
  const [, w] = await r.read();
  assert.deepEqual(count(w), { ai: 8, aiAlive: 8, other: 23, otherAlive: 18 });
  for (let i = 0; i < w.n; i++) if (w.death[i] >= 0) assert.match(w.commits[w.death[i]].message, /^side/);
});

await test('docs, lock files, binaries, vendored code and brackets are left out', async () => {
  const r = repo();
  r.put('README.md', rows('doc', 9)); r.put('package-lock.json', rows('lock', 9)); r.put('node_modules/x/i.js', rows('dep', 9)); r.put('x.min.js', rows('min', 9));
  fs.writeFileSync(path.join(r.dir, 'odd.js'), Buffer.from([0, 1, 2, 10, 0]));
  r.put('a.js', ['if (x) {', '}', '', 'go();']); r.commit('start');
  assert.deepEqual(count((await r.read())[1]), { ai: 0, aiAlive: 0, other: 2, otherAlive: 2 });
});

await test('agrees with git blame -w on a long random history, loose and packed', async () => {
  const r = repo(), files = { 'a.py': rows('a', 60), 'b.py': rows('b', 60) };
  let id = 0;
  for (let n = 0; n < 120; n++) {
    for (const f in files) if (Math.random() < 0.7) {
      const l = files[f], at = (Math.random() * l.length) | 0;
      l.splice(at, (Math.random() * 6) | 0, ...rows('v' + id++ + '_', (Math.random() * 7) | 0));
      r.put(f, l);
    }
    r.commit(`step ${n}${n % 3 ? AI : ''}`);
  }
  const check = async () => {
    const [, w] = await r.read({ moves: false });
    for (const f in files) {
      const b = r.git('blame', '-w', '--porcelain', 'HEAD', '--', f).split('\n').filter(l => /^[0-9a-f]{40} \d+ \d+/.test(l)).map(l => l.slice(0, 40));
      assert.deepEqual(Array.from(w.files.get(f).ids, i => w.commits[w.birth[i]].sha), b);
    }
    return count(w);
  };
  const loose = await check();
  r.git('gc', '-q', '--aggressive', '--prune=now');
  assert.ok(!fs.readdirSync(path.join(r.dir, '.git/objects')).some(d => /^[0-9a-f]{2}$/.test(d)));
  assert.deepEqual(await check(), loose);
});

await test('shallow, empty and non-git folders are explained', async () => {
  const r = repo();
  await assert.rejects(r.read(), /no commits/);
  r.put('a.js', rows('one', 5)); r.commit('1'); r.put('a.js', rows('two', 5)); r.commit('2');
  const dir = path.join(r.dir, 'cut'); execFileSync('git', ['clone', '-q', '--depth', '1', 'file://' + r.dir, dir]);
  const s = await Repo.open(folder(dir + '/.git'));
  assert.equal(s.shallow.size, 1); assert.equal(walk(s).commits.length, 1);
  await assert.rejects(Repo.open(folder(os.tmpdir() + '/nothing')), /no git history/);
});

for (const d of made) fs.rmSync(d, { recursive: true, force: true });
console.log(`${passed} tests passed`);
