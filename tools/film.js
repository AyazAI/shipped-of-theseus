// node tools/film.js <out folder> <worker> <of> : saves the frames of the demo video as JPEGs. Needs Playwright and Chrome.
import { createRequire } from 'node:module';
const { chromium } = createRequire(import.meta.url)(process.env.PLAYWRIGHT || 'playwright');
const [out, n, of] = [process.argv[2], +process.argv[3], +process.argv[4]];
const b = await chromium.launch({ executablePath: process.env.CHROME || undefined });
const p = await b.newPage({ viewport: { width: 1280, height: 720 }, deviceScaleFactor: 1.5 });
await p.goto(new URL('../index.html', import.meta.url).href);
await p.waitForTimeout(600);
const FPS = 30, INTRO = 1.2, RUN = 22, CARD = 4.2, total = Math.round((INTRO + RUN + CARD) * FPS);
for (let f = 0; f < total; f++) if (f % of === n) {
  const t = f / FPS;
  await p.evaluate(([t, INTRO, RUN]) => {
    const F = window.__film, run = t - INTRO;
    F.seek(run < 0 ? F.END : Math.min(F.END, run / 20), t);
    document.getElementById('card').hidden = true;
    if (run >= RUN + 0.3) {
      const pl = F.pl.P[window.__pick ??= F.find('def cmd_add_clipboard_image')];
      F.open(pl.i, F.view.ox + pl.bx * F.view.k, F.view.oy + pl.by * F.view.k); F.seek(F.END, t);
    }
  }, [t, INTRO, RUN]);
  await p.screenshot({ path: `${out}/${String(f).padStart(4, '0')}.jpg`, type: 'jpeg', quality: 93 });
}
await b.close();
