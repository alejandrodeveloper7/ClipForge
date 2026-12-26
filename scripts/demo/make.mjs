// Makes docs/images from an original demo video and the real app: node scripts/demo/make.mjs
// Needs Playwright (any install that `require` can find) and ffmpeg. Run it again when the UI changes.
import { spawn, spawnSync } from 'node:child_process';
import { mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { createRequire } from 'node:module';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';

const { chromium } = createRequire(import.meta.url)('playwright');
const root = fileURLToPath(new URL('../..', import.meta.url)), images = join(root, 'docs/images');
const dir = mkdtempSync(join(tmpdir(), 'clipforge-demo-'));
const FPS = 30, SECONDS = 24, CLIP = [7.2, 11.6]; // the part that becomes the clip
const run = (args) => { const r = spawnSync('ffmpeg', ['-y', '-loglevel', 'error', ...args], { stdio: 'inherit' }); if (r.status) throw new Error('ffmpeg failed'); };
const moduleUrl = 'data:text/javascript;base64,' + readFileSync(new URL('./scene.js', import.meta.url)).toString('base64');
const browser = await chromium.launch();

/** Paint frames in a page and pipe them to ffmpeg. */
async function film(paint, w, h, seconds, fps, args) {
  const page = await browser.newPage();
  await page.setContent(`<canvas width=${w} height=${h}></canvas>`);
  await page.evaluate(async ([url, code]) => {
    window.scene = (await import(url)).scene; window.g = document.querySelector('canvas').getContext('2d');
    window.paint = eval(code);
  }, [moduleUrl, `(${paint})`]);
  const ff = spawn('ffmpeg', ['-y', '-loglevel', 'error', '-f', 'image2pipe', '-c:v', 'mjpeg', '-r', String(fps), '-i', '-', ...args], { stdio: ['pipe', 'inherit', 'inherit'] });
  for (let i = 0; i < seconds * fps; i++) {
    const data = await page.evaluate((t) => { window.paint(window.g, t); return document.querySelector('canvas').toDataURL('image/jpeg', 0.95); }, i / fps);
    if (!ff.stdin.write(Buffer.from(data.split(',')[1], 'base64'))) await new Promise((r) => ff.stdin.once('drain', r));
  }
  ff.stdin.end();
  await new Promise((r) => ff.on('close', r));
  await page.close();
}

const HERO = `(g, k) => {
  const t = 7.2 + k, W = 1200, H = 480, a = 7.2, b = 11.6, all = 24;
  const small = window.small ||= Object.assign(document.createElement('canvas'), { width: 1280, height: 720 });
  if (!window.strip) {
    window.strip = [...Array(9)].map((_, i) => { const c = Object.assign(document.createElement('canvas'), { width: 1280, height: 720 }); scene(c.getContext('2d'), (i + .5) / 9 * all); return c; });
  }
  scene(small.getContext('2d'), t);
  g.fillStyle = '#121318'; g.fillRect(0, 0, W, H);
  const text = (s, x, y, size, color, weight = 600) => { g.fillStyle = color; g.font = weight + ' ' + size + 'px "Inter", "Segoe UI", sans-serif'; g.fillText(s, x, y); };
  const shot = (x, y, w, h, sx, sw) => { g.save(); g.beginPath(); g.roundRect(x, y, w, h, 12); g.clip(); g.imageSmoothingQuality = 'high'; g.drawImage(small, sx, 0, sw, 720, x, y, w, h); g.restore(); };
  text('Your recording', 40, 46, 19, '#9a9eab');
  shot(40, 64, 560, 315, 0, 1280);
  const cx = 40 + 358 * .4375, cw = 405 * .4375;
  g.fillStyle = 'rgba(10,11,15,.55)'; g.fillRect(40, 64, cx - 40, 315); g.fillRect(cx + cw, 64, 600 - cx - cw, 315);
  g.strokeStyle = '#fff'; g.lineWidth = 3; g.strokeRect(cx, 65, cw, 313);
  const tw = 560 / 9, X = (s) => 40 + s / all * 560;
  strip.forEach((c, i) => g.drawImage(c, 190, 200, 720, 509, 40 + i * tw, 396, tw + 1, 44));
  g.fillStyle = 'rgba(10,11,15,.62)'; g.fillRect(40, 396, X(a) - 40, 44); g.fillRect(X(b), 396, 600 - X(b), 44);
  g.strokeStyle = '#7d8cff'; g.lineWidth = 4; g.strokeRect(X(a), 396, X(b) - X(a), 44);
  g.fillStyle = '#fff'; g.fillRect(X(t) - 1.5, 391, 3, 54);
  g.fillStyle = '#7d8cff'; g.beginPath(); g.moveTo(624, 211); g.lineTo(648, 211); g.lineTo(648, 196); g.lineTo(674, 221); g.lineTo(648, 246); g.lineTo(648, 231); g.lineTo(624, 231); g.fill();
  text('Vertical short', 698, 46, 19, '#9a9eab'); shot(698, 64, 212, 376, 358, 405);
  text('GIF', 934, 46, 19, '#9a9eab'); shot(934, 64, 226, 226, 200, 720);
}`;

const video = join(dir, 'gameplay.mp4');
const server = spawn('node', [join(root, 'scripts/dev-server.mjs')], { env: { ...process.env, PORT: '5179' }, stdio: 'ignore' });
try {
  await Promise.all([
    film('(g, t) => scene(g, t)', 1280, 720, SECONDS, FPS, ['-f', 'lavfi', '-i', `sine=330:d=${SECONDS}`, '-shortest', '-c:v', 'libx264', '-preset', 'veryfast', '-crf', '17', '-pix_fmt', 'yuv420p', '-c:a', 'aac', video]),
    film(HERO, 1200, 480, CLIP[1] - CLIP[0], 12.5, ['-c:v', 'ffv1', join(dir, 'hero.mkv')]),
  ]);
  run(['-i', join(dir, 'hero.mkv'), '-vf', 'split[a][b];[a]palettegen=max_colors=160[p];[b][p]paletteuse=dither=bayer:bayer_scale=4:diff_mode=rectangle', join(images, 'hero.gif')]);

  const page = await browser.newPage({ viewport: { width: 1320, height: 800 }, deviceScaleFactor: 1.5 });
  await page.goto(`http://localhost:5179/?open=${encodeURIComponent(video)}`);
  await page.waitForFunction(() => __clipforge.S.src, null, { timeout: 60000 });
  const range = async (a, b) => { for (const [id, v] of [['#inTime', a], ['#outTime', b]]) { await page.fill(id, String(v)); await page.press(id, 'Enter'); } };
  const exported = (n) => page.waitForFunction((k) => __clipforge.S.exports.length === k && !__clipforge.S.busy, n, { timeout: 60000 });
  await page.click('[data-f=mp4]'); await range(2, 6); await page.click('#btnExport'); await exported(1);
  await page.click('[data-f=gif]'); await range(...CLIP); await page.click('[data-a="9:16"]');
  await page.evaluate(() => { document.getElementById('video').currentTime = 15; });
  await page.waitForTimeout(300); await page.click('#btnAdd'); await range(14.4, 16.6);
  await page.evaluate(() => { document.getElementById('viewSeg').hidden = true; });
  await page.waitForFunction(() => /about/.test(document.getElementById('estimate').textContent), null, { timeout: 60000 });
  await page.evaluate(() => { document.getElementById('video').currentTime = 9.55; });
  const line = await page.locator('#timeline').boundingBox();
  await page.mouse.click(line.x + (line.width * 9.55) / SECONDS, line.y + 30);
  await page.waitForTimeout(4500); // thumbnails, and the "Saved" message leaves
  await page.screenshot({ path: join(images, 'screenshot.png') });
} finally { server.kill('SIGTERM'); await browser.close(); rmSync(dir, { recursive: true, force: true }); }
