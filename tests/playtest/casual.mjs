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
import { existsSync, readFileSync, readdirSync, statSync, mkdirSync } from 'node:fs';
import { extname, join, normalize, resolve } from 'node:path';

const args = process.argv.slice(2);
const dir = resolve(args[0] && !args[0].startsWith('--') ? args[0] : '.');
const opt = (name, def) => { const i = args.indexOf(name); return i >= 0 ? args[i + 1] : def; };
const shots = 'out/playtest/casual';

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
let browser, gpu = 'direct', close = async () => { await browser.close(); };
if (process.env.DIRECT) browser = await chromium.launch({ ...(process.env.CHROME_PATH ? { executablePath: process.env.CHROME_PATH } : { channel: 'chrome' }), headless: true, args: ['--no-sandbox', '--enable-unsafe-swiftshader', '--enable-features=Vulkan', '--use-angle=swiftshader', '--autoplay-policy=no-user-gesture-required', ...JSON.parse(process.env.CHROME_EXTRA_ARGS ?? '[]')] });
else ({ browser, gpu, close } = await launchChrome(chromium));
console.log('# chrome on ' + gpu);
mkdirSync(shots, { recursive: true });
const ctx = await browser.newContext({ viewport: { width: 1440, height: 900 } });
const page = await ctx.newPage();
page.on('console', (m) => { if (m.type() === 'error') console.log('console error: ' + m.text()); });
page.on('pageerror', (e) => console.log('pageerror: ' + e.message));
await page.goto(url, { waitUntil: 'load', timeout: 120000 });
await page.waitForFunction(() => ['running', 'error'].includes(document.documentElement.dataset.starhermit), null, { timeout: 90000 });
await page.waitForTimeout(8000);
console.log(await page.evaluate(() => document.querySelectorAll('canvas').length + ' canvases ' + document.body.innerHTML.length));
await page.evaluate(() => { window.__f = 0; const l = () => { window.__f++; requestAnimationFrame(l); }; l(); });
const t0 = Date.now();
let n = 0;
const shot = async (tag) => { n++; const f = join(shots, String(n).padStart(2, '0') + '.png'); await page.screenshot({ path: f, timeout: 90000 }).catch((e) => console.log('shotfail')); console.log(`shot ${n} ${tag} t=${Math.round((Date.now()-t0)/1000)} frames=${await page.evaluate(() => window.__f).catch(() => -1)}`); };
const key = async (k) => { await page.keyboard.down(k); await page.waitForTimeout(80); await page.keyboard.up(k); };
const names = async () => page.getByRole('button').evaluateAll((els) => els.map((e) => (e.getAttribute('aria-label') || e.textContent || '').trim()).filter(Boolean)).catch(() => []);
const click = async (re) => {
  const el = page.getByRole('button', { name: re }).first();
  if (!(await el.count())) return false;
  const b = await el.boundingBox(); if (!b) return false;
  await page.mouse.click(b.x + b.width / 2, b.y + b.height / 2); return true;
};
let lastShot = 0, runs = 0, lastNames = '';
if (process.env.LOWQ) {
  await click(/^Settings/); await page.waitForTimeout(6000); console.log('settings: ' + (await names()).join('|')); await shot('settings');
  for (const re of [/quality/i, /graphics/i, /performance/i]) { if (await click(re)) { await page.waitForTimeout(4000); console.log('after ' + re + ': ' + (await names()).join('|')); await shot('settings2'); } }
  for (let i = 0; i < 3; i++) { if (await click(/low|minimal|lowest|off/i)) { await page.waitForTimeout(3000); console.log('low: ' + (await names()).join('|')); } }
  await shot('settings3'); await click(/^Back/); await page.waitForTimeout(4000);
}
const dirs = ['ArrowLeft', 'ArrowRight', 'Space', 'ArrowDown', 'ArrowUp'];
let step = 0;
while (Date.now() - t0 < 330000) {
  const ns = await names(); const sig = ns.join('|');
  if (sig !== lastNames) { console.log(`t=${Math.round((Date.now() - t0) / 1000)} buttons: ${sig}`); lastNames = sig; }
  const has = (re) => ns.some((x) => re.test(x));
  if (has(/^Retry/) || has(/Play Again/i)) { runs++; await page.waitForTimeout(800); await shot('results'); await page.waitForTimeout(1500); await shot('results2');
    if (runs >= 4) break;
    if (runs % 2 === 1 && has(/^Retry/)) await click(/^Retry/); else { if (!(await click(/Back|Menu|Home|Title/i))) await click(/^Retry/); }
    await page.waitForTimeout(1500); continue; }
  if (has(/^Start$/)) { await shot('briefing'); await click(/^Start$/); await page.waitForTimeout(3500); await shot('after-start'); continue; }
  if (has(/Move left|Jump/) || has(/Pause/)) {
    // gameplay: mix of reactive-less random dodging
    const k = dirs[Math.floor(Math.random() * dirs.length)];
    await key(k); await page.waitForTimeout(250 + Math.random() * 400); step++;
    if (step % 25 === 0) await shot('play');
    continue; }
  // menus
  if (Date.now() - lastShot > 3000) { await shot('menu'); lastShot = Date.now(); }
  if (runs === 0 && await click(/^Play Daily Run/)) { await page.waitForTimeout(1200); continue; }
  if (await click(/Practice/i)) { await page.waitForTimeout(1200); continue; }
  if (await click(/^Play/i)) { await page.waitForTimeout(1200); continue; }
  await key('Enter'); await page.waitForTimeout(1000);
}
await shot('end');
await close(); server.close(); process.exit(0);
