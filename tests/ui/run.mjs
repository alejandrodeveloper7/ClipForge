// UI scenarios in headless Chromium with the dev server and a real ffmpeg, under the same content policy as the app.
// NODE_PATH=$(npm root -g) node tests/ui/run.mjs [screenshot folder] · ONLY=<part of a name> runs one scenario.
import { createRequire } from 'node:module';
import { spawn, spawnSync } from 'node:child_process';
import { existsSync, mkdtempSync, rmSync, statSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import assert from 'node:assert/strict';

const { chromium } = createRequire(import.meta.url)('playwright');
const shots = process.argv[2], port = '5188', url = `http://localhost:${port}/`, dir = mkdtempSync(join(tmpdir(), 'clipforge-ui-'));
const video = join(dir, 'game.webm');
const made = spawnSync('ffmpeg', ['-y', '-loglevel', 'error', '-f', 'lavfi', '-i', 'testsrc2=s=640x360:r=30:d=12', '-f', 'lavfi', '-i', 'sine=330:d=12', '-c:v', 'libvpx', '-b:v', '1M', '-g', '15', '-c:a', 'libvorbis', '-shortest', video], { stdio: 'inherit' });
if (made.status) throw new Error('ffmpeg is needed');
const server = spawn('node', [fileURLToPath(new URL('../../scripts/dev-server.mjs', import.meta.url))], { env: { ...process.env, PORT: port }, stdio: ['ignore', 'pipe', 'inherit'] });
await new Promise((r) => server.stdout.once('data', r));

/** Runs in the page: Tauri on top of the dev server. window.fake = { open and save: answers of the next dialogs, asked: the last dialog, opened: the last page }. */
function fakeTauri() {
  const fake = window.fake = { open: null, save: null, asked: null, opened: '' }, real = window.fetch;
  window.fetch = async (u, o) => (String(u).startsWith('https://api.github.com/') ? new Response(JSON.stringify({ tag_name: 'v9.1.0' })) : real(u, o));
  const own = { allow_media: () => null, open_url: ({ url: u }) => { fake.opened = u; } };
  const server = async (name, body) => { const r = await real(`/api/${name}`, { method: 'POST', body: JSON.stringify(body ?? {}) }); if (!r.ok) throw await r.text(); return r.json(); };
  window.__TAURI__ = {
    core: { invoke: async (c, a) => (own[c] ? own[c](a) : server(c, a)), convertFileSrc: (path) => `/media?path=${encodeURIComponent(path)}` },
    app: { getVersion: async () => '0.3.0' }, event: { listen: () => {} }, webview: { getCurrentWebview: () => ({ onDragDropEvent: () => {} }) },
    dialog: { open: async (o) => { fake.asked = o; return fake.open; }, save: async () => fake.save },
  };
}

const helpers = (p) => ({
  p, shot: (n) => shots && p.screenshot({ path: join(shots, `${n}.png`) }),
  async open() { await p.evaluate((x) => { window.fake.open = x; }, video); await p.click('#btnOpen'); await p.waitForSelector('#frame:not([hidden])'); },
  async range(a, b) { for (const [id, v] of [['#inTime', a], ['#outTime', b]]) { await p.fill(id, String(v)); await p.press(id, 'Enter'); } },
  estimate: (re) => p.waitForFunction((x) => new RegExp(x).test(document.getElementById('estimate').textContent), re),
});
const scenarios = {
  async 'two parts become a GIF: preview and export'({ p, open, range, estimate, shot }) {
    const out = join(dir, 'clip.gif');
    await open(); assert.match(await p.textContent('#fileMeta'), /640 × 360 · 30 fps · 0:12/); await range(2, 3);
    await p.evaluate(() => { document.getElementById('video').currentTime = 6; }); await p.waitForTimeout(300); await p.click('#btnAdd'); await range(6, 7);
    assert.match(await p.textContent('#clipLen'), /^2 parts · 2\.00 s$/); await p.click('[data-a="1:1"]'); await estimate('^about '); await shot('edit');
    await p.click('#btnPreview'); await p.waitForSelector('#result img'); await p.evaluate((x) => { window.fake.save = x; }, out); await p.click('#btnExport'); await p.waitForSelector('.export');
    assert.ok(statSync(out).size > 1000); assert.equal(await p.textContent('.export button'), 'Show');
  },
  async 'a limit that cannot be met says so, and an MP4 is exported'({ p, open, shot }) {
    const out = join(dir, 'clip.mp4');
    await open(); await p.selectOption('#net', 'discord'); assert.equal(await p.textContent('#netNote'), 'Up to 20 MB.');
    await p.selectOption('#max', 'custom'); await p.fill('#maxMB', '0.01'); await p.click('#btnPreview'); await p.waitForSelector('.toast.err:not([hidden])'); assert.match(await p.textContent('#toast'), /^It does not fit in 10 KB/);
    await p.selectOption('#max', '0'); await p.click('[data-f=mp4]'); await p.evaluate((x) => { window.fake.save = x; }, out); await p.click('#btnExport'); await p.waitForSelector('.export'); assert.ok(existsSync(out)); await shot('mp4');
  },
  async 'settings: language, color, new version'({ p, open, range, estimate, shot }) {
    await p.waitForSelector('#btnUpdate:not([hidden])'); await shot('empty'); await open(); await range(1, 2);
    await p.click('#btnSettings'); await p.click('.base-color[title=teal]'); const plain = await p.evaluate(() => getComputedStyle(document.body).backgroundColor);
    await p.click('[data-kind=back] [title=plum]'); assert.notEqual(await p.evaluate(() => getComputedStyle(document.body).backgroundColor), plain, 'the background follows its color'); await shot('settings'); await p.selectOption('.base select', 'es'); await p.keyboard.press('Escape');
    assert.equal(await p.textContent('#btnOpen'), 'Abrir vídeo'); await estimate('^unos '); assert.equal(await p.textContent('#width option:first-child'), 'Original (640)');
    await p.selectOption('#net', 'steam'); assert.equal(await p.textContent('#netNote'), 'Hasta 5 MB, todas las imágenes de la página juntas: 15 MB.');
    await p.evaluate(() => { document.getElementById('logoRows').hidden = false; }); await shot('spanish');
    for (const width of [1320, 980]) { await p.setViewportSize({ width, height: 700 }); assert.ok(await p.evaluate(() => [...document.querySelectorAll('.toolbar, .panel .card, .actions, .transport')].every((e) => e.scrollWidth <= e.clientWidth + 1)), `everything fits at ${width}`); } await shot('narrow');
    await p.click('#btnOpen'); assert.equal(await p.evaluate(() => window.fake.asked.filters[0].name), 'Vídeos');
    await p.click('#btnUpdate'); await p.click('.base-main'); await p.waitForFunction(() => window.fake.opened === 'https://github.com/alejandrodeveloper7/ClipForge/releases/latest');
    await p.reload(); assert.equal(await p.textContent('#empty h2'), 'Suelta aquí un vídeo');
  },
};

const browser = await chromium.launch();
let failed = 0;
for (const [name, run] of Object.entries(scenarios).filter(([n]) => n.includes(process.env.ONLY ?? ''))) {
  const ctx = await browser.newContext({ viewport: { width: 1320, height: 900 }, locale: 'en-US' }), p = await ctx.newPage(), errors = [];
  p.setDefaultTimeout(30000); p.on('pageerror', (e) => errors.push(e.message)); p.on('console', (m) => { if (m.type() === 'error') errors.push(m.text()); });
  try {
    await p.addInitScript(fakeTauri); await p.goto(url); await p.waitForSelector('#empty h2');
    await run(helpers(p)); assert.deepEqual(errors, []);
    console.log('ok   ', name);
  } catch (e) { failed++; console.log('FAIL ', name, '\n', e.message, errors); if (shots) await p.screenshot({ path: join(shots, `FAIL-${failed}.png`) }); }
  await ctx.close();
}
await browser.close(); server.kill('SIGTERM'); rmSync(dir, { recursive: true, force: true });
process.exit(failed ? 1 : 0);
