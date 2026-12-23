// Bundles everything into one index.html that needs no server and no network.
import { build } from 'esbuild';
import fs from 'node:fs';
const root = new URL('../', import.meta.url).pathname, read = f => fs.readFileSync(root + f, 'utf8');
const js = async f => (await build({ entryPoints: [root + f], bundle: true, minify: true, write: false, format: 'iife', charset: 'utf8' })).outputFiles[0].text;
const safe = s => s.replace(/<\/script/gi, '<\\/script').replace(/<!--/g, '<\\!--');
const font = (n, f) => `@font-face{font-family:"${n}";font-weight:100 900;src:url(data:font/woff2;base64,${fs.readFileSync(root + 'font/' + f).toString('base64')})}`;
const parts = {
  '/*CSS*/': font('Big Shoulders Stencil', 'big-shoulders-stencil.woff2') + font('Schibsted Grotesk', 'schibsted-grotesk.woff2') + read('src/style.css'),
  '/*DEMOS*/': read('demos.json').replace(/</g, '\\u003c'),
  '/*JS*/': safe(`window.__worker=${JSON.stringify(await js('src/worker.js'))};\n${await js('src/main.js')}`),
};
let html = read('src/index.html');
for (const [k, v] of Object.entries(parts)) html = html.replace(k, () => v);
fs.writeFileSync(root + 'index.html', html);
console.log('index.html', (html.length / 1024).toFixed(0) + ' KB');
