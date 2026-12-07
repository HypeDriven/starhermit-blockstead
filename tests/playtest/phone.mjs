import { createServer } from 'node:http';
import { createRequire } from 'node:module';
import { existsSync, readFileSync, readdirSync, statSync, mkdirSync, rmSync } from 'node:fs';
import { extname, join, normalize, resolve } from 'node:path';

const dir = resolve('.');
const out = resolve('out/playtest/phone');
rmSync(out, { recursive: true, force: true });
mkdirSync(out, { recursive: true });

function findPlaywright() {
  for (const r of [dir, resolve(dir, '..'), ...readdirSync(resolve(dir, '..')).map((d) => resolve(dir, '..', d))]) {
    const p = join(r, 'node_modules', 'playwright-core');
    if (existsSync(p)) return createRequire(join(r, 'package.json'))('playwright-core');
  }
  throw new Error('playwright-core not found');
}
const { chromium } = findPlaywright();

const types = {
  '.html': 'text/html', '.js': 'text/javascript', '.mjs': 'text/javascript', '.ts': 'text/plain',
  '.json': 'application/json', '.png': 'image/png', '.jpg': 'image/jpeg', '.webp': 'image/webp',
  '.svg': 'image/svg+xml', '.ogg': 'audio/ogg', '.opus': 'audio/ogg', '.wav': 'audio/wav',
  '.mp3': 'audio/mpeg', '.glb': 'model/gltf-binary', '.ttf': 'font/ttf', '.woff2': 'font/woff2',
};
const server = createServer((req, res) => {
  const path = normalize(decodeURIComponent(new URL(req.url, 'http://x').pathname)).replace(/^\/+/, '') || 'index.html';
  const parts = path.split('/');
  if (parts.some((p) => p.startsWith('.') || p === '..') || ['tests', 'tools', 'node_modules', 'out'].includes(parts[0])) {
    res.writeHead(404).end();
    return;
  }
  const f = join(dir, path);
  if (!existsSync(f) || !statSync(f).isFile()) { res.writeHead(404).end(); return; }
  res.writeHead(200, { 'content-type': types[extname(f)] ?? 'application/octet-stream' }).end(readFileSync(f));
});
await new Promise((r) => server.listen(0, '127.0.0.1', r));
const url = `http://127.0.0.1:${server.address().port}/`;

const browser = await chromium.launch({
  ...(process.env.CHROME_PATH ? { executablePath: process.env.CHROME_PATH } : { channel: 'chrome' }),
  headless: true,
  args: ['--enable-unsafe-swiftshader', '--enable-features=Vulkan', '--use-angle=swiftshader', ...JSON.parse(process.env.CHROME_EXTRA_ARGS ?? '[]')],
});
const ctx = await browser.newContext({ viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true, deviceScaleFactor: 2, locale: 'en-US' });
const page = await ctx.newPage();
const errors = [];
page.on('pageerror', (e) => { errors.push('PAGEERROR: ' + e.message); console.log('PAGEERROR', e.message); });
page.on('console', (m) => {
  if (['error', 'warning'].includes(m.type()) && !/^No available adapters\.$|GL Driver Message/.test(m.text())) {
    errors.push(`${m.type()}: ${m.text().slice(0, 200)}`);
    console.log('CONSOLE', m.type(), m.text().slice(0, 200));
  }
});
const cdp = await ctx.newCDPSession(page);
const access = page.locator('#starhermit-access');
let n = 0;

const waitFrames = async (ms = 2200) => { await page.waitForTimeout(ms); };
const shot = async (tag) => {
  const name = `${String(n++).padStart(2, '0')}-${tag}.png`;
  try {
    await page.screenshot({ path: join(out, name), timeout: 60000 });
    const txt = (await access.innerText().catch(() => '')).replace(/\s+/g, ' ').slice(0, 260);
    console.log(`SHOT ${name} | ${txt}`);
  } catch (e) {
    console.log(`SHOTFAIL ${name}:`, e.message.slice(0, 120));
  }
};
const tap = async (x, y) => {
  await cdp.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [{ x, y }] });
  await page.waitForTimeout(250);
  await cdp.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
  await waitFrames(1800);
};
const buttons = async () => access.locator('[role="button"]').evaluateAll((els) =>
  els.map((e) => ({ l: e.getAttribute('aria-label') || e.textContent?.trim() || '', r: e.getBoundingClientRect().toJSON() }))
).catch(() => []);
const waitForBtn = async (match, timeout = 30000) => {
  const t0 = Date.now();
  while (Date.now() - t0 < timeout) {
    const bs = await buttons();
    const b = bs.find((x) => x.l === match) ?? bs.find((x) => x.l.includes(match));
    if (b) return b;
    await page.waitForTimeout(400);
  }
  const bs = await buttons();
  console.log('TIMEOUT BTN', match, 'have:', bs.map((x) => x.l).join(' | '));
  return null;
};
const tapBtn = async (match, expectNext = null) => {
  const b = await waitForBtn(match);
  if (!b) return false;
  console.log('TAP BTN', b.l);
  if (b.r.width > 0 && b.r.height > 0 && b.r.y >= 0 && b.r.y < 844) {
    await tap(b.r.x + b.r.width / 2, b.r.y + b.r.height / 2);
  } else {
    const el = access.locator(`[role="button"][aria-label=${JSON.stringify(b.l)}]`).first();
    await el.evaluate((node) => node.click());
    await waitFrames(1800);
  }
  if (expectNext) await waitForBtn(expectNext);
  await waitFrames(1200);
  return true;
};

await page.goto(url, { waitUntil: 'load' });
await page.waitForFunction(() => ['running', 'error'].includes(document.documentElement.dataset.starhermit), null, { timeout: 120000 });
await waitForBtn('Play');
await waitFrames(2500);
await shot('title');

// 1. Title -> Journey -> Stage 1 (First Foundation)
await tapBtn('Journey', 'Stage 1:');
await shot('journey');

await tapBtn('Stage 1:', 'Gather');
await shot('stage1-start');

// Place 3 Timber blocks on the visible plot to win Stage 1!
await tap(195, 460);
await shot('stage1-place1');
await tap(195, 460);
await tap(195, 460);
await waitFrames(1500);
// If any tap landed off-center, tap Hint + center until Results appear
for (let i = 0; i < 4; i++) {
  if ((await buttons()).some((b) => b.l.includes('Next:') || b.l === 'Retry')) break;
  await tap(195, 430);
}
await waitForBtn('Retry', 15000);
await waitFrames(1500);
await shot('stage1-win-results');

// 2. Next stage (Stage 2: Timber Frame) - test running out of Timber (Gather CTA glow!), Gather, Hint, Top
if (await tapBtn('Next:', 'Gather')) {
  await shot('stage2-start');
  await tap(195, 430);
  await tap(160, 450);
  await waitFrames(1200);
  await shot('stage2-zero-stock-gather-cta');
  await tapBtn('Gather');
  await shot('stage2-gathered');
  await tapBtn('Hint');
  await shot('stage2-hint');
  await tapBtn('Top');
  await waitFrames(1200);
  await shot('stage2-top');
  await tapBtn('Pause', 'Leave round');
  await tapBtn('Leave round', 'Settlement');
} else {
  await tapBtn('Menu', 'Settlement');
}

// 3. Settlement: First Waterway on phone portrait
await tapBtn('Settlement', 'First Waterway');
await shot('settlement-list');
await tapBtn('First Waterway', 'Start');
await shot('settlement-setup');
await tapBtn('Start', 'Tools');
await shot('settlement-play');
await tapBtn('Tools', 'Dig channel');
await shot('settlement-tools');

console.log('PHONE PLAYTEST DONE, errors:', errors.length);
await ctx.close();
await browser.close();
server.close();
process.exit(0);
