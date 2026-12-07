import { createServer } from 'node:http';
import { createRequire } from 'node:module';
import { existsSync, readFileSync, readdirSync, statSync, mkdirSync, rmSync } from 'node:fs';
import { extname, join, normalize, resolve } from 'node:path';

const dir = resolve('.');
const out = resolve('out/playtest/casual');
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
const ctx = await browser.newContext({ viewport: { width: 1440, height: 900 }, locale: 'en-US' });
const page = await ctx.newPage();
const errors = [];
page.on('pageerror', (e) => { errors.push('PAGEERROR: ' + e.message); console.log('PAGEERROR', e.message); });
page.on('console', (m) => {
  if (['error', 'warning'].includes(m.type()) && !/^No available adapters\.$|GL Driver Message/.test(m.text())) {
    errors.push(`${m.type()}: ${m.text().slice(0, 200)}`);
    console.log('CONSOLE', m.type(), m.text().slice(0, 200));
  }
});
const access = page.locator('#starhermit-access');
let n = 0;

const waitFrames = async (ms = 2000) => { await page.waitForTimeout(ms); };
const shot = async (tag) => {
  const name = `${String(n++).padStart(2, '0')}-${tag}.png`;
  try {
    await page.screenshot({ path: join(out, name), timeout: 60000 });
    const txt = (await access.innerText().catch(() => '')).replace(/\s+/g, ' ').slice(0, 280);
    console.log(`SHOT ${name} | ${txt}`);
  } catch (e) {
    console.log(`SHOTFAIL ${name}:`, e.message.slice(0, 120));
  }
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
const clickBtn = async (match, expectNext = null) => {
  const b = await waitForBtn(match);
  if (!b) return false;
  console.log('CLICK BTN', b.l);
  await page.mouse.move(b.r.x + b.r.width / 2, b.r.y + b.r.height / 2);
  await page.waitForTimeout(200);
  await page.mouse.click(b.r.x + b.r.width / 2, b.r.y + b.r.height / 2);
  if (expectNext) await waitForBtn(expectNext);
  await waitFrames(1500);
  return true;
};

await page.goto(url, { waitUntil: 'load' });
await page.waitForFunction(() => ['running', 'error'].includes(document.documentElement.dataset.starhermit), null, { timeout: 120000 });
await waitForBtn('Play');
await waitFrames(2500);
await shot('title');

// 1. Casual player starts directly with Settlement: First Waterway (inline tools + irrigation + bridge + win!)
await clickBtn('Settlement', 'First Waterway');
await shot('settlement-list');
await clickBtn('First Waterway', 'Start');
await shot('waterway-setup');
await clickBtn('Start', 'Tools');
await shot('waterway-start');

// Follow Hints + Enter to build dam, dig channel, irrigate bed, and build bridge to WIN First Waterway!
for (let step = 1; step <= 5; step++) {
  if ((await buttons()).some((b) => b.l === 'Menu' || b.l === 'Retry')) break;
  await clickBtn('Hint');
  if (step === 1) await shot('waterway-hint1');
  await page.keyboard.press('Enter');
  await waitFrames(1800);
  if (step === 1) await shot('waterway-dam-built');
  if (step === 3) await shot('waterway-irrigated');
}
await waitForBtn('Menu', 15000);
await waitFrames(1500);
await shot('waterway-win-results');

// 2. Return to menu and verify Learn -> Lesson 1 (no 0/99 dummy goal, clean top bar, gold Gather CTA!)
await clickBtn('Menu', 'Play');
await clickBtn('Play', 'Learn');
await clickBtn('Learn', 'Gather supplies');
await shot('learn-menu');
await clickBtn('Gather supplies', 'Gather');
await shot('lesson1-start');
await clickBtn('Gather', 'Place a block');
await shot('lesson1-done');

console.log('CASUAL PLAYTEST DONE, errors:', errors.length);
await ctx.close();
await browser.close();
server.close();
process.exit(0);
