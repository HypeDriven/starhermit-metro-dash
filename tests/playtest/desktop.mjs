import { createServer } from 'node:http';
import { createRequire } from 'node:module';
import { writeFileSync, existsSync, readFileSync, readdirSync, statSync, mkdirSync } from 'node:fs';
import { extname, join, normalize, resolve } from 'node:path';
const dir = resolve('.');
const OUT = resolve('out/playtest/desktop'); mkdirSync(OUT, { recursive: true });
function findPW() { const roots = [dir, resolve(dir, '..'), ...readdirSync(resolve(dir, '..')).map((d) => resolve(dir, '..', d))];
  for (const r of roots) { const p = join(r, 'node_modules', 'playwright-core'); if (existsSync(p)) return createRequire(join(r, 'package.json'))('playwright-core'); } throw new Error('no pw'); }
const { chromium } = findPW();
const types = { '.html': 'text/html', '.js': 'text/javascript', '.mjs': 'text/javascript', '.json': 'application/json', '.png': 'image/png', '.webp': 'image/webp', '.svg': 'image/svg+xml', '.ogg': 'audio/ogg', '.wav': 'audio/wav', '.mp3': 'audio/mpeg' };
const server = createServer((req, res) => {
  const path = normalize(decodeURIComponent(new URL(req.url, 'http://x').pathname)).replace(/^\/+/, '') || 'index.html';
  if (path === 'api/v1/time') { res.writeHead(200, { 'content-type': 'application/json' }).end(JSON.stringify({ serverTime: Date.now(), serverTimeIso: new Date().toISOString() })); return; }
  const parts = path.split('/');
  if (parts.some((p) => p.startsWith('.') || p === '..') || ['tests', 'tools', 'node_modules', 'out'].includes(parts[0])) { res.writeHead(404).end(); return; }
  const file = join(dir, path);
  if (!existsSync(file) || !statSync(file).isFile()) { res.writeHead(404).end(); return; }
  res.writeHead(200, { 'content-type': types[extname(file)] ?? 'application/octet-stream' }).end(readFileSync(file));
});
await new Promise((r) => server.listen(0, '127.0.0.1', r));
const url = `http://127.0.0.1:${server.address().port}/`;


const browser = await chromium.launch({ executablePath: process.env.CHROME_PATH, args: ['--no-sandbox', '--enable-unsafe-swiftshader', '--use-angle=swiftshader', '--disable-dev-shm-usage', '--autoplay-policy=no-user-gesture-required'] });
const close = () => browser.close();
const ctx = await browser.newContext({ viewport: { width: 1440, height: 900 } });
const page = await ctx.newPage();
page.on('console', (m) => { if (m.type() === 'error') console.log('console error:', m.text().slice(0, 200)); });
page.on('pageerror', (e) => console.log('pageerror', e.message));
await page.goto(url, { waitUntil: 'load', timeout: 120000 });
await page.waitForFunction(() => ['running', 'error'].includes(document.documentElement.dataset.starhermit), null, { timeout: 90000 }).catch(() => {});
await page.waitForTimeout(4000);
console.log('state', await page.evaluate(() => document.documentElement.dataset.starhermit), await page.evaluate(() => document.body.innerText.slice(0, 200)));
console.log('diag', JSON.stringify(await page.evaluate(async () => ({ canvases: [...document.querySelectorAll('canvas')].map((c) => [c.width, c.height, c.style.cssText, c.getBoundingClientRect().toJSON()]), gpu: !!navigator.gpu, adapter: navigator.gpu ? !!(await navigator.gpu.requestAdapter()) : null, body: document.body.children.length, bg: getComputedStyle(document.body).backgroundColor }))));

await page.waitForTimeout(5000);
let n = 0;
const shot = async (tag = '') => { n++; const f = `${String(n).padStart(2, '0')}.png`;
  try { await page.screenshot({ path: join(OUT, f), timeout: 90000 }); console.log('shot', f, tag); } catch (e) { console.log('shot failed', f, tag); } };
const key = async (k, hold = 80) => { await page.keyboard.down(k); await page.waitForTimeout(hold); await page.keyboard.up(k); await page.waitForTimeout(120); };
const names = async () => page.evaluate(() => [...document.querySelectorAll('button,[role=button]')].map((e) => (e.getAttribute('aria-label') || e.textContent || '').trim()).filter(Boolean));
const click = async (re, t = 8000) => { const el = page.getByRole('button', { name: re }).first();
  try { await el.waitFor({ timeout: t }); const b = await el.boundingBox(); await page.mouse.click(b.x + b.width / 2, b.y + b.height / 2); await page.waitForTimeout(700); console.log('clicked', String(re)); return true; }
  catch { console.log('no button', String(re), JSON.stringify((await names()).slice(0, 40))); return false; } };
const keys = ['ArrowLeft', 'ArrowRight', 'Space', 'ArrowDown', 'ArrowUp'];
async function play(label, ms) {
  const end = Date.now() + ms; let i = 0, last = 0;
  while (Date.now() < end) {
    await key(keys[Math.floor(Math.random() * keys.length)]);
    await page.waitForTimeout(250 + Math.random() * 300);
    if (++i % 4 === 0) await shot(label);
    if (await page.getByRole('button', { name: /^(Retry|Continue|Next|Back to menu|Menu)/ }).count()) { await shot(label + ' ended'); return true; }
  }
  return false;
}
async function toMenu() { for (let i = 0; i < 5; i++) { if (await page.getByRole('button', { name: /^Journey$/ }).count()) return; if (!(await click(/^(Back|Menu|Home|Close|Quit|Exit)/, 1500))) await key('Escape'); } }
const T0 = Date.now(); const left = () => 400000 - (Date.now() - T0);
const dump = async () => console.log('buttons', JSON.stringify((await names()).slice(0, 30)));
await shot('title'); await dump();
await key('Enter'); await page.waitForTimeout(1500); await shot('after enter'); await dump();
await key('Enter'); await page.waitForTimeout(8000); await shot('daily countdown'); await page.waitForTimeout(8000);
await play('daily', 60000); await shot('daily end'); await dump();
await toMenu();
if (left() > 0) { await click(/^Journey$/); await shot('journey'); await click(/^Stage 1$/); await shot('journey brief'); await dump();
  await key('Enter'); await page.waitForTimeout(12000); await play('journey', 35000); await dump(); await toMenu(); }
if (left() > 0) { await click(/^Challenges$/); await shot('challenges'); await dump(); await toMenu(); }
if (left() > 0) { await click(/^Practice$/); await shot('practice'); await dump(); await toMenu(); }
if (left() > 0) { await click(/^Scores$/); await shot('scores'); await toMenu(); }
console.log('done'); await close(); server.close(); process.exit(0);
