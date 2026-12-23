// Finds the .git folder in whatever was picked or dropped and lists its files. Nothing is uploaded.
const NEED = /^(HEAD|config|shallow|packed-refs|refs\/heads\/.+|objects\/info\/alternates|objects\/pack\/.+\.(idx|pack)|objects\/[0-9a-f]{2}\/[0-9a-f]{38})$/;
const SKIP = /^(hooks|logs|lfs|modules|worktrees|refs\/(remotes|tags))$/;
const NONE = 'There is no .git folder in there. Pick the top folder of your repo.';
const TREE = 'This is a linked worktree. Open the main copy of the repo instead.';

export async function pick() {
  if (window.showDirectoryPicker) return fromHandle(await showDirectoryPicker({ id: 'repo' }));
  return new Promise((ok, no) => {
    const i = Object.assign(document.createElement('input'), { type: 'file', webkitdirectory: true });
    i.onchange = () => { try { ok(fromList([...i.files])); } catch (e) { no(e); } };
    i.oncancel = () => no(new DOMException('', 'AbortError'));
    i.click();
  });
}

export async function dropped(dt) {
  const item = [...dt.items].find(i => i.kind === 'file');
  if (!item) throw new Error('Drop a folder here.');
  if (item.getAsFileSystemHandle) {
    const h = await item.getAsFileSystemHandle();
    if (h && h.kind === 'directory') return fromHandle(h);
    throw new Error('That is a file. Drop the whole repo folder.');
  }
  const e = item.webkitGetAsEntry();
  if (!e || !e.isDirectory) throw new Error('That is a file. Drop the whole repo folder.');
  const kids = d => new Promise((ok, no) => { const r = d.createReader(), all = []; const go = () => r.readEntries(x => (x.length ? (all.push(...x), go()) : ok(all)), no); go(); });
  const git = e.name === '.git' ? e : (await kids(e)).find(k => k.name === '.git');
  if (!git) throw new Error(NONE);
  if (git.isFile) throw new Error(TREE);
  const files = new Map();
  await (async function go(d, at) {
    for (const k of await kids(d)) {
      if (k.isDirectory) { if (!SKIP.test(at + k.name)) await go(k, at + k.name + '/'); }
      else if (NEED.test(at + k.name)) files.set(at + k.name, await new Promise((ok, no) => k.file(ok, no)));
    }
  })(git, '');
  return { files, name: e.name === '.git' ? null : e.name };
}

async function fromHandle(root) {
  let git = root;
  if (root.name !== '.git') {
    try { git = await root.getDirectoryHandle('.git'); } catch (e) { throw new Error(e.name === 'TypeMismatchError' ? TREE : NONE); }
  }
  const files = new Map();
  await (async function go(d, at) {
    for await (const k of d.values()) {
      if (k.kind === 'directory') { if (!SKIP.test(at + k.name)) await go(k, at + k.name + '/'); }
      else if (NEED.test(at + k.name)) files.set(at + k.name, await k.getFile());
    }
  })(git, '');
  return { files, name: root.name === '.git' ? null : root.name };
}

function fromList(list) {
  const files = new Map();
  for (const f of list) {
    const m = f.webkitRelativePath.match(/^([^/]+)\/(?:\.git\/)?(.+)$/), inside = f.webkitRelativePath.includes('/.git/') || m[1] === '.git';
    if (inside && NEED.test(m[2])) files.set(m[2], f);
  }
  if (!files.size) throw new Error('There is no .git folder in there, or your browser hid it. Pick the top folder of your repo, or drop it onto the page.');
  const top = list[0].webkitRelativePath.split('/')[0];
  return { files, name: top === '.git' ? null : top };
}
