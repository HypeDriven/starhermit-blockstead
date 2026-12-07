// Plays the web package in headless Chrome (the loader index.html that
// `npm run package` writes), past ~/games/tools/engine-web-smoke.mjs's start:
// at a desktop viewport with the keyboard (Enter on the focused Play, Learn
// and lesson 1, G gathers and finishes it, Tab and Enter into lesson 2, the
// 1 key and Enter place a block, Escape pauses), at a phone viewport (the
// same into lesson 2 by keys, then a tap on the plot places a block and
// Escape pauses) and at a phone held sideways (the scrolling menus by taps
// into lesson 2, then a tap on the plot), failing on console errors or
// warnings or the runtime's error screen. The Settlement run checks finished
// objectives after Chromium touch presses on the rendered plot.
//   node tools/browser-play.mjs [GAME_DIR] [--shots OUT_DIR] [--only desktop|phone|landscape|settlement] [--plot NAME] [--webgpu]
// Serves GAME_DIR on loopback (never tests/, tools/ or dot-names), the engine
// itself from engine.starhermit.com as the loader pins it. playwright-core is
// resolved from GAME_DIR's node_modules or any sibling game's.
import assert from 'node:assert/strict';
import { createServer } from 'node:http';
import { createRequire } from 'node:module';
import { existsSync, readFileSync, readdirSync, statSync, mkdirSync } from 'node:fs';
import { extname, join, normalize, resolve } from 'node:path';

const args = process.argv.slice(2);
const dir = resolve(args[0] ?? '.');
const opt = (name, def) => { const i = args.indexOf(name); return i >= 0 ? args[i + 1] : def; };
const shots = opt('--shots', null);
const stepMs = Number(opt('--step', '5000'));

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
  '.ogg': 'audio/ogg', '.wav': 'audio/wav', '.mp3': 'audio/mpeg', '.glb': 'model/gltf-binary', '.ttf': 'font/ttf', '.woff2': 'font/woff2' };
const server = createServer((req, res) => {
  const path = normalize(decodeURIComponent(new URL(req.url, 'http://x').pathname)).replace(/^\/+/, '') || 'index.html';
  const parts = path.split('/');
  if (parts.some((p) => p.startsWith('.') || p === '..') || ['tests', 'tools', 'node_modules'].includes(parts[0])) { res.writeHead(404).end(); return; }
  const file = join(dir, path);
  if (!existsSync(file) || !statSync(file).isFile()) { res.writeHead(404).end(); return; }
  res.writeHead(200, { 'content-type': types[extname(file)] ?? 'application/octet-stream' }).end(readFileSync(file));
});
await new Promise((r) => server.listen(0, '127.0.0.1', r));
const url = `http://127.0.0.1:${server.address().port}/`;

const executablePath = process.env.CHROME_PATH;
const webgpu = args.includes('--webgpu');
const useGpu = process.env.GPU_ADAPTER && process.env.GPU_ADAPTER !== 'software';
const gpuBrowser = useGpu ? await (await import('../../tools/gpu-chrome.mjs')).launchChrome(chromium) : null;
const browser = gpuBrowser?.browser ?? await chromium.launch({
  ...(executablePath ? { executablePath } : { channel: 'chrome' }),
  headless: true,
  args: ['--enable-unsafe-swiftshader', '--enable-features=Vulkan',
    ...(webgpu ? ['--enable-unsafe-webgpu', '--use-webgpu-adapter=swiftshader', '--use-angle=vulkan'] : ['--use-angle=swiftshader']),
    ...JSON.parse(process.env.CHROME_EXTRA_ARGS ?? '[]')],
});
let failed = false;
const intoLesson2 = [['click', 4, 4], ['shot', 'title'], ['key', 'Enter'], ['shot', 'modes'], ['key', 'Enter'], ['shot', 'learn'], ['key', 'Enter'], ['wait', 3000], ['shot', 'lesson1'], ['key', 'KeyG'], ['wait', 2000], ['shot', 'lesson1-done'], ['key', 'Tab'], ['key', 'Enter'], ['wait', 3000]];
const views = [
  { name: 'desktop', viewport: { width: 1366, height: 768 }, steps: [...intoLesson2, ['shot', 'lesson2'], ['key', 'Digit1'], ['key', 'Enter'], ['wait', 1500], ['shot', 'placed'], ['key', 'Escape'], ['shot', 'pause']] },
  { name: 'phone', viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true, deviceScaleFactor: 3, steps: [...intoLesson2, ['shot', 'lesson2'], ['tap', 0.5, 0.5], ['wait', 1500], ['shot', 'tapped'], ['key', 'Escape'], ['shot', 'pause']] },
  { name: 'landscape', viewport: { width: 844, height: 390 }, isMobile: true, hasTouch: true, deviceScaleFactor: 3, steps: [['click', 4, 4], ['shot', 'title'], ['key', 'Enter'], ['shot', 'modes'], ['key', 'Tab'], ['key', 'Enter'], ['shot', 'learn'], ['key', 'Tab'], ['key', 'Enter'], ['wait', 3000], ['shot', 'play'], ['tap', 0.45, 0.55], ['wait', 1500], ['shot', 'tapped'], ['key', 'KeyG'], ['shot', 'gathered']] },
];
const selectedPlot = opt('--plot', null);
const only = opt('--only', selectedPlot ? 'settlement' : null);
for (const v of views.filter((x) => !only || x.name === only)) {
  const ctx = await browser.newContext({ viewport: v.viewport, isMobile: v.isMobile, hasTouch: v.hasTouch, deviceScaleFactor: v.deviceScaleFactor });
  const page = await ctx.newPage();
  const problems = [];
  const environment = /^No available adapters\.$|GL Driver Message/;
  page.on('console', (m) => {
    if ((m.type() === 'error' || m.type() === 'warning') && !environment.test(m.text())) problems.push(`${m.type()}: ${m.text()}`);
  });
  page.on('pageerror', (e) => problems.push(`pageerror: ${e.message}`));
  await page.goto(url, { waitUntil: 'load' });
  const started = await page.waitForFunction(() => {
    const s = document.getElementById('starhermit-status');
    return document.documentElement.dataset.starhermit === 'error' || (s && s.hidden);
  }, null, { timeout: 60000 }).then(() => true, () => false);
  await page.waitForTimeout(6000);
  for (const [op, a, b] of v.steps) {
    if (op === 'key') { await page.keyboard.down(a); await page.waitForTimeout(120); await page.keyboard.up(a); }
    if (op === 'tap') await page.touchscreen.tap(v.viewport.width * a, v.viewport.height * b);
    if (op === 'click') await page.mouse.click(a, b);
    if (op === 'wait') { await page.waitForTimeout(a); continue; }
    if (op === 'shot' && shots) { mkdirSync(shots, { recursive: true }); await page.screenshot({ path: join(shots, `${v.name}-${a}.png`) }); }
    await page.waitForTimeout(stepMs);
  }
  const state = await page.evaluate(() => document.documentElement.dataset.starhermit ?? '');
  const ok = started && state !== 'error' && problems.length === 0;
  failed ||= !ok;
  console.log(`${ok ? 'ok' : 'not ok'} - ${v.name} played: started=${started} state=${state || '-'}`);
  for (const p of problems) console.log(`  ${p}`);
  await ctx.close();
}
if (only === 'settlement') {
  const plots = [
    ['First Waterway', [
      ['tile', 163, 430], ['check', '✓ Build dams — 1/1'],
      ['button', 'Tools'], ['button', 'Dig channel'], ['check', 'Tool: Dig channel'],
      ['tile', 225, 420], ['check', 'Moves 2/12'],
      ['tile', 262, 447], ['check', '✓ Water beds — 1/1'],
      ['button', 'Tools'], ['button', 'Build bridge'], ['check', 'Tool: Build bridge'],
      ['tile', 225, 420], ['check', 'First Waterway — every goal met in 4 moves.'],
    ]],
    ['Workshop Row', [
      ['check', 'Tool: Stamp Hut'],
      ['tile', 181, 348], ['check', 'Moves 1/16'],
      ['button', 'Mark room'], ['check', 'Tool: Mark Hut'], ['tile', 181, 348], ['check', '✓ Mark Hut — 1/1'],
      ['button', 'Tools'], ['button', 'Stamp Storehouse'], ['check', 'Tool: Stamp Storehouse'],
      ['tile', 216, 414], ['check', 'Moves 3/16'],
      ['button', 'Mark room'], ['check', 'Tool: Mark Storehouse'], ['tile', 216, 414], ['check', '✓ Mark Storehouse — 1/1'],
      ['button', 'Tools'], ['button', 'Stamp Stair'], ['check', 'Tool: Stamp Stair'],
      ['tile', 118, 427], ['check', 'Moves 5/16'],
      ['button', 'Mark room'], ['check', 'Tool: Mark Stair'], ['key', 'Enter'], ['check', 'Workshop Row — every goal met in 6 moves.'],
    ]],
  ];
  assert(!selectedPlot || plots.some(([plot]) => plot === selectedPlot), `Unknown Settlement plot: ${selectedPlot}`);
  for (const [plot, actions] of plots.filter(([plot]) => !selectedPlot || plot === selectedPlot)) {
    const ctx = await browser.newContext({ viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true, locale: 'en-US' });
    const mirror = process.env.STARHERMIT_ENGINE_MIRROR;
    if (mirror) {
      await ctx.route(/^https:\/\/engine\.starhermit\.com\/engine\/[\d.]+\//, async (route) => {
        const path = join(mirror, ...new URL(route.request().url()).pathname.split('/').slice(3));
        await route.fulfill({ path, headers: { 'access-control-allow-origin': '*' } });
      });
    }
    const page = await ctx.newPage();
    const access = page.locator('#starhermit-access');
    const problems = [];
    page.on('pageerror', (error) => problems.push(error.message));
    page.on('console', (msg) => {
      if (['error', 'warning'].includes(msg.type()) && !/^No available adapters\.$|GL Driver Message/.test(msg.text())) {
        problems.push(msg.text());
      }
    });
    const check = async (name) => {
      await access.getByText(name).first().waitFor({ state: 'attached', timeout: 60000 });
    };
    const findButton = async (name) => {
      const element = access.locator(`[role="button"][aria-label=${JSON.stringify(name)}]`).first();
      await element.waitFor({ state: 'attached', timeout: 90000 });
      return element;
    };
    // Keep a touch down across frames on software renderers. The plot still
    // receives Chromium's normal touch input and resolves the coordinates.
    const input = await ctx.newCDPSession(page);
    const touchTile = async (x, y) => {
      await input.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [{ x, y }] });
      await page.waitForTimeout(200);
      await input.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
    };
    let step = 'launch';
    async function shot(suffix) {
      if (!shots) return;
      mkdirSync(shots, { recursive: true });
      await page.screenshot({ path: join(shots, `settlement-${plot.toLowerCase().replaceAll(' ', '-')}-${suffix}.png`) });
    }
    try {
      await page.goto(url + (webgpu ? '?quality=quantum&webgpu' : '?quality=quantum'), { waitUntil: 'load' });
      await page.waitForFunction(() => ['running', 'error'].includes(document.documentElement.dataset.starhermit), null, { timeout: 60000 });
      assert.equal(await page.evaluate(() => document.documentElement.dataset.starhermit), 'running');
      for (const [op, a, b] of [
        ['button', 'Settlement'], ['button', plot], ['button', 'Start'], ['button', 'Top'], ...actions,
      ]) {
        step = `${op} ${a}${b === undefined ? '' : `,${b}`}`;
        if (op === 'check') await check(a);
        if (op === 'button') await (await findButton(a)).evaluate((node) => node.click());
        if (op === 'key') await page.keyboard.press(a, { delay: 150 });
        if (op === 'tile') await touchTile(a, b);
        await page.waitForTimeout(op === 'button' && a === 'Top' ? 4000 : 500);
      }
      await shot('clear');
      assert.deepEqual(problems, []);
      console.log(`ok - portrait touch completed ${plot}`);
    } catch (error) {
      failed = true;
      await shot('failure').catch(() => {});
      console.error(`not ok - ${plot} at ${step}: ${error.message}`);
      console.error((await access.ariaSnapshot({ timeout: 5000 }).catch(() => '')).slice(0, 6000));
      for (const problem of problems) console.error(problem);
    } finally {
      await ctx.close();
    }
  }
}
if (gpuBrowser) await gpuBrowser.close();
else await browser.close();
server.close();
process.exit(failed ? 1 : 0);
