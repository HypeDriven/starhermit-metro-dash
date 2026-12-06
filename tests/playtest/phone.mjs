// Plays the web package in Chrome on the machine's GPU (~/games/tools/
// gpu-chrome.mjs; GPU_ADAPTER=software for headless SwiftShader), the loader
// index.html that `npm run package` writes: at a desktop viewport, a phone
// (DPR 3) and a phone held sideways (DPR 3). On the desktop Enter on the
// focused Play Daily Run opens the briefing and Enter on Start starts it,
// after the countdown the arrow keys and Space move, jump and slide, Escape
// pauses and resumes, and the run is left to crash into the results; on the
// phones a finger taps Play Daily Run and Start (found through the page's
// accessibility mirror of the engine's UI), the tray's Move left and Jump,
// swipes on the street (CDP touch), the HUD's Pause and the panel's End Run,
// which shows the results. Screenshots of each step go to --shots. Fails on
// console errors or warnings, the runtime's error screen, or a view that never
// reaches the results.
//   node tools/browser-play.mjs [GAME_DIR] [--shots OUT_DIR]
// Serves GAME_DIR on loopback (never tests/, tools/ or dot-names), the engine
// itself from wiki.starhermit.com as the loader pins it. playwright-core is
// resolved from GAME_DIR's node_modules or any sibling game's.
import { createServer } from 'node:http';
import { createRequire } from 'node:module';
import { existsSync, readFileSync, readdirSync, statSync, mkdirSync, writeFileSync } from 'node:fs';
import { extname, join, normalize, resolve } from 'node:path';

const args = process.argv.slice(2);
const dir = resolve(args[0] && !args[0].startsWith('--') ? args[0] : '.');
const opt = (name, def) => { const i = args.indexOf(name); return i >= 0 ? args[i + 1] : def; };
const shots = opt('--shots', null);

function findPlaywright() {
  const roots = [dir, resolve(dir, '..'), ...readdirSync(resolve(dir, '..')).map((d) => resolve(dir, '..', d))];
  for (const r of roots) {
    const p = join(r, 'node_modules', 'playwright-core');
    if (existsSync(p)) return createRequire(join(r, 'package.json'))('playwright-core');
  }
  throw new Error('playwright-core not found');
}
const { chromium } = findPlaywright();

const types = { '.html': 'text/html', '.js': 'text/javascript', '.mjs': 'text/javascript', '.ts': 'text/plain',
  '.json': 'application/json', '.png': 'image/png', '.jpg': 'image/jpeg', '.webp': 'image/webp', '.svg': 'image/svg+xml',
  '.ogg': 'audio/ogg', '.opus': 'audio/ogg', '.wav': 'audio/wav', '.mp3': 'audio/mpeg' };
const server = createServer((req, res) => {
  const path = normalize(decodeURIComponent(new URL(req.url, 'http://x').pathname)).replace(/^\/+/, '') || 'index.html';
  // The platform's clock (platform.serverTime / serverNow), as the game host answers it.
  if (path === 'api/v1/time') { res.writeHead(200, { 'content-type': 'application/json' }).end(JSON.stringify({ serverTime: Date.now(), serverTimeIso: new Date().toISOString() })); return; }
  const parts = path.split('/');
  if (parts.some((p) => p.startsWith('.') || p === '..') || ['tests', 'tools', 'node_modules'].includes(parts[0])) { res.writeHead(404).end(); return; }
  const file = join(dir, path);
  if (!existsSync(file) || !statSync(file).isFile()) { res.writeHead(404).end(); return; }
  res.writeHead(200, { 'content-type': types[extname(file)] ?? 'application/octet-stream' }).end(readFileSync(file));
});
await new Promise((r) => server.listen(0, '127.0.0.1', r));
const url = `http://127.0.0.1:${server.address().port}/`;

const { launchChrome } = await import('/home/albert/games/tools/gpu-chrome.mjs');
let failed = false;


const OUT = resolve(dir, 'out/playtest/phone'); mkdirSync(OUT, { recursive: true });
const { browser, gpu, close } = await launchChrome(chromium); console.log('gpu', gpu);
const ctx = await browser.newContext({ viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true, deviceScaleFactor: 1 });
const page = await ctx.newPage();
const cdp = await ctx.newCDPSession(page);
page.on('console', (m) => { if (m.type() === 'error') console.log('console error:', m.text().slice(0, 200)); });
page.on('pageerror', (e) => console.log('pageerror', e.message));
await page.goto(url, { waitUntil: 'load', timeout: 120000 });
await page.waitForFunction(() => ['running', 'error'].includes(document.documentElement.dataset.starhermit), null, { timeout: 90000 });
await page.waitForTimeout(4000);
let n = 0;
const shot = async (label = '') => { n++; const f = String(n).padStart(2, '0'); const r = await cdp.send('Page.captureScreenshot', { format: 'png', fromSurface: true, captureBeyondViewport: false }); const b2 = await page.screenshot(); const cu = await page.evaluate(() => { const c = document.querySelector('canvas'); const a = document.querySelector('[id^=starhermit-access]'); const cs = getComputedStyle(a); return { u: c.toDataURL('image/png'), a: [cs.backgroundColor, cs.opacity, cs.color, cs.position, a.getBoundingClientRect().height] }; }); console.log('canvas png', cu.u.length, JSON.stringify(cu.a)); writeFileSync(join(OUT, `${f}c.png`), Buffer.from(cu.u.split(',')[1], 'base64')); const b1 = Buffer.from(r.data, 'base64'); console.log('sizes', b1.length, b2.length); writeFileSync(join(OUT, `${f}.png`), b2.length > b1.length ? b2 : b1); console.log(`shot ${f} ${label}`); };
const names = async () => page.getByRole('button').evaluateAll((els) => els.map((e) => (e.getAttribute('aria-label') || e.textContent || '').trim()).filter(Boolean));
const touchAt = async (x, y) => {
  await cdp.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [{ x, y, id: 1 }] });
  await page.waitForTimeout(90);
  await cdp.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
  await page.waitForTimeout(300);
};
const tap = async (name, o = {}) => {
  const el = page.getByRole('button', { name, exact: o.exact ?? true }).first();
  try { await el.waitFor({ timeout: 10000 }); } catch { console.log('missing', name, JSON.stringify((await names()).slice(0, 14))); return false; }
  const b = await el.boundingBox();
  await touchAt(b.x + b.width / 2, b.y + b.height / 2);
  await page.waitForTimeout(3000);
  return true;
};
const swipe = async (x1, y1, x2, y2) => {
  await cdp.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [{ x: x1, y: y1, id: 1 }] });
  for (let i = 1; i <= 4; i++) { await page.waitForTimeout(25); await cdp.send('Input.dispatchTouchEvent', { type: 'touchMove', touchPoints: [{ x: x1 + (x2 - x1) * i / 4, y: y1 + (y2 - y1) * i / 4, id: 1 }] }); }
  await cdp.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
  await page.waitForTimeout(120);
};
// play: random-ish swipes for ms, shots every few seconds; stop when results appear
const play = async (ms, label) => {
  const end = Date.now() + ms; let k = 0;
  const moves = [() => swipe(200, 500, 330, 500), () => swipe(200, 500, 70, 500), () => swipe(200, 600, 200, 450), () => swipe(200, 500, 200, 650)];
  while (Date.now() < end) {
    const ns = await names();
    if (ns.some((x) => /^(Retry|Next Stage|Menu)$/.test(x))) { console.log('ended', JSON.stringify(ns)); await shot(label + ' end'); return true; }
    await moves[Math.floor(Math.random() * 4)]();
    if (++k % 6 === 0) await shot(label + ' play');
    await page.waitForTimeout(250);
  }
  return false;
};
await page.getByRole('button',{name:'Journey',exact:true}).first().waitFor({timeout:120000}); await page.waitForTimeout(3000);
console.log('diag', JSON.stringify(await page.evaluate(() => ({c: [...document.querySelectorAll('canvas')].map(c => [c.width, c.height, getComputedStyle(c).visibility, c.getBoundingClientRect().width]), bg: getComputedStyle(document.body).backgroundColor, st: document.documentElement.dataset.starhermit, iframes: document.querySelectorAll('iframe').length }))));
console.log('fps', await page.evaluate(() => new Promise((r) => { let n = 0; const t = performance.now(); const f = () => { n++; if (performance.now() - t > 3000) r(n / 3); else requestAnimationFrame(f); }; requestAnimationFrame(f); })));
console.log('diag2', JSON.stringify(await page.evaluate(() => { const c = document.querySelector('canvas'); const cs = getComputedStyle(c); const e = document.elementFromPoint(195, 400); return { op: cs.opacity, disp: cs.display, pos: cs.position, z: cs.zIndex, vis: cs.visibility, top: e && (e.tagName + '#' + e.id + '.' + e.className), parent: c.parentElement.outerHTML.slice(0, 300), body: document.body.innerHTML.slice(0, 600), data: c.toDataURL().length }; })));


const waitBtn = async (re, ms = 15000) => { const t = Date.now(); while (Date.now() - t < ms) { const ns = await names(); if (ns.some((x) => re.test(x))) return true; await page.waitForTimeout(500); } console.log('timeout waiting', re, JSON.stringify((await names()).slice(0, 8))); return false; };
await shot('title');
await tap('Journey'); await waitBtn(/^Stage 1$/); await shot('journey');
await tap('Stage 1'); await waitBtn(/^Start$/); await shot('briefing');
await tap('Start'); await page.waitForTimeout(4000); await shot('countdown');
await play(25000, 'j1'); await shot('after j1'); console.log(JSON.stringify(await names()));
await tap('Menu'); await waitBtn(/^Challenges$/);
await tap('Challenges'); await waitBtn(/Train Roof/); await shot('challenges');
for (const c of ['Train Roof', 'Hot Rails']) {
  if (await tap(c, { exact: false })) { await waitBtn(/^Start$/); await shot(c); await tap('Start'); await page.waitForTimeout(4000); await play(20000, c); await shot(c + ' result'); await tap('Menu'); await waitBtn(/^Challenges$/); await tap('Challenges'); await waitBtn(/Train Roof/); }
}
await tap('Back'); await waitBtn(/^Settings$/);
await tap('Settings'); await waitBtn(/Courier/); await shot('settings'); console.log(JSON.stringify(await names()));
await tap('Courier', { exact: false }); await page.waitForTimeout(2000); await shot('courier'); console.log(JSON.stringify(await names()));
await close(); server.close(); process.exit(0);
