// Runs the real jobs with a real ffmpeg (FFMPEG=path, or the one in PATH). CI uses the exe that ships.
import test, { after, before } from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { join } from 'node:path';
import { createHost, FFMPEG } from '../scripts/node-host.mjs';
import { estimateGif, render, TooBig } from '../src/encoder.js';
import { fullCrop, logoRect, parseProbe, probeArgs, proxyArgs } from '../src/plan.js';

const missing = spawnSync(FFMPEG, ['-version']).error;
if (missing && process.env.FFMPEG) throw new Error(`FFMPEG is set but does not run: ${FFMPEG}`);
const opts = { skip: missing ? 'ffmpeg not found' : false };

let host, io, job, n = 0;
const run = async (args) => { const r = await host.ffmpeg({ id: String(++n), args }); if (!r.ok) throw new Error(r.log.slice(-1500)); return r.log; };
const probe = async (path) => parseProbe((await host.ffmpeg({ id: String(++n), args: probeArgs(path) })).log);
const GIF = { format: 'gif', width: 480, fps: 20, colors: 256, dither: 'smooth' };
const MP4 = { format: 'mp4', width: 0, fps: 0, audio: true };

before(async () => {
  if (missing) return;
  host = await createHost();
  io = {
    run, temp: (name) => join(host.dir, name),
    size: (path) => host.file_size({ path }), remove: (path) => host.remove_temp({ path }), move: (from, to) => host.move_temp({ from, to }),
  };
  const path = join(host.dir, "it's a [test], 100%.mkv"); // characters that filters treat as special
  await run(['-y', '-f', 'lavfi', '-i', 'testsrc2=size=1280x720:rate=60', '-f', 'lavfi', '-i', 'sine=440', '-t', '6',
    '-c:v', 'libx264', '-preset', 'ultrafast', '-pix_fmt', 'yuv420p', '-c:a', 'aac', path]);
  const p = await probe(path);
  assert.deepEqual([p.w, p.h, p.fps, p.audio, Math.round(p.duration)], [1280, 720, 60, true, 6]);
  job = { path, ...p, parts: [[1, 3]], crop: fullCrop(p.w, p.h) };
});
after(() => host?.close());

test('GIF: time, area and size are the ones asked for', opts, async () => {
  const out = io.temp('a.gif');
  const r = await render(io, { ...job, crop: { x: 101, y: 33, w: 405, h: 607 } }, { ...GIF, width: 200 }, 0, out);
  const p = await probe(out);
  assert.deepEqual([p.w, p.h], [r.w, r.h]);
  assert.equal(p.w, 200);
  assert.ok(Math.abs(p.duration - 2) < 0.1, String(p.duration));
});

test('GIF: stays under the limit without wasting it', opts, async () => {
  const free = await render(io, job, GIF, 0, io.temp('b.gif'));
  const max = Math.round(free.size * 0.4);
  const r = await render(io, job, GIF, max, io.temp('c.gif'));
  assert.ok(r.size <= max && r.size > max * 0.6, `${r.size} of ${max}`);
  assert.equal(await io.size(r.path), r.size);
});

test('GIF: says when it cannot fit, and how long would', opts, async () => {
  await assert.rejects(render(io, job, GIF, 30_000, io.temp('d.gif')), (e) => e instanceof TooBig && e.seconds > 0 && e.seconds < 2);
});

test('GIF estimate is close to the real size', opts, async () => {
  const long = { ...job, parts: [[0, 6]] };
  const guess = await estimateGif(io, long, GIF), real = (await render(io, long, GIF, 0, io.temp('e.gif'))).size;
  assert.ok(guess > real * 0.6 && guess < real * 1.6, `${guess} for ${real}`);
});

test('MP4: vertical, with audio, and under a limit', opts, async () => {
  const vertical = { ...job, crop: { x: 437, y: 0, w: 405, h: 720 } };
  const a = await render(io, vertical, MP4, 0, io.temp('f.mp4')), p = await probe(a.path);
  assert.deepEqual([p.w, p.h, p.audio, p.fps], [404, 720, true, 60]);
  assert.ok(Math.abs(p.duration - 2) < 0.1, String(p.duration));
  const max = Math.round(a.size * 0.4), b = await render(io, vertical, MP4, max, io.temp('g.mp4'));
  assert.ok(b.size <= max, `${b.size} of ${max}`);
  assert.equal((await probe((await render(io, vertical, { ...MP4, audio: false }, 0, io.temp('h.mp4'))).path)).audio, false);
});

/** Average color of a w × h area at a time, as [r, g, b]. */
const color = (path, t, crop) => {
  const r = spawnSync(FFMPEG, ['-loglevel', 'error', '-ss', String(t), '-i', path, '-frames:v', '1', '-vf', `crop=${crop},scale=1:1:flags=area,format=rgb24`, '-f', 'rawvideo', '-']);
  return [...r.stdout];
};
const near = (a, b, d = 40) => assert.ok(a.length === 3 && a.every((v, i) => Math.abs(v - b[i]) <= d), `${a} is not ${b}`);

test('several parts are joined in order, with nothing between them, in GIF and MP4', opts, async () => {
  const path = io.temp('colors.mp4'); // red 0-2, green 2-4, blue 4-6; the sound only while blue
  await run(['-y', '-f', 'lavfi', '-i', 'color=red:s=320x180:r=30:d=2', '-f', 'lavfi', '-i', 'color=0x00ff00:s=320x180:r=30:d=2', '-f', 'lavfi', '-i', 'color=blue:s=320x180:r=30:d=2',
    '-f', 'lavfi', '-i', "aevalsrc='if(gt(t,4),0.5*sin(2764*t),0)':s=48000:d=6", '-filter_complex', '[0:v][1:v][2:v]concat=n=3[v]', '-map', '[v]', '-map', '3:a', '-c:v', 'libx264', '-pix_fmt', 'yuv420p', path]);
  const j = { path, ...(await probe(path)), parts: [[0.5, 1.5], [4.5, 5]], crop: fullCrop(320, 180) };
  for (const [settings, name] of [[MP4, 'parts.mp4'], [{ ...GIF, width: 0 }, 'parts.gif']]) {
    const { path: out } = await render(io, j, settings, 0, io.temp(name)), p = await probe(out);
    assert.ok(Math.abs(p.duration - 1.5) < 0.08, `${name} ${p.duration}`);
    near(color(out, 0.1, '100:100'), [255, 0, 0]); near(color(out, 0.9, '100:100'), [255, 0, 0]);
    near(color(out, 1.1, '100:100'), [0, 0, 255]); near(color(out, 1.4, '100:100'), [0, 0, 255]);
  }
  const level = async (ss, t) => +/mean_volume: (\S+)/.exec(await run(['-ss', String(ss), '-t', String(t), '-i', io.temp('parts.mp4'), '-af', 'volumedetect', '-vn', '-f', 'null', '-']))[1];
  assert.ok((await level(0, 0.9)) < -60 && (await level(1.1, 0.35)) > -20);
  assert.equal((await probe(io.temp('parts.mp4'))).fps, 30);
  const limited = await render(io, { ...job, parts: [[0, 1], [2, 3], [4, 5]] }, MP4, 400_000, io.temp('parts2.mp4'));
  assert.ok(limited.size <= 400_000 && Math.abs((await probe(limited.path)).duration - 3) < 0.1);
});

test('the logo is in its corner, see-through where it is', opts, async () => {
  const logo = io.temp("my 'logo'.png"); // left half white, right half transparent
  await run(['-y', '-f', 'lavfi', '-i', 'color=white:s=200x100,format=rgba,geq=r=255:g=255:b=255:a=if(lt(X\\,100)\\,255\\,0)', '-frames:v', '1', logo]);
  const path = io.temp('blue.mp4');
  await run(['-y', '-f', 'lavfi', '-i', 'color=blue:s=400x400:r=30:d=1', '-c:v', 'libx264', '-pix_fmt', 'yuv420p', path]);
  const mark = { path: logo, w: 200, h: 100, corner: 'br', size: 'large', opacity: 1 };
  const j = { path, ...(await probe(path)), parts: [[0, 0.4], [0.5, 0.9]], crop: fullCrop(400, 400), logo: mark };
  const r = logoRect(mark, { w: 400, h: 400 }), half = Math.floor(r.w / 2) - 8;
  for (const [settings, name] of [[MP4, 'logo.mp4'], [{ ...GIF, width: 0 }, 'logo.gif']]) {
    const { path: out } = await render(io, j, settings, 0, io.temp(name));
    near(color(out, 0.6, `${half}:${r.h - 8}:${r.x + 4}:${r.y + 4}`), [255, 255, 255]);
    near(color(out, 0.6, `${half}:${r.h - 8}:${r.x + r.w - half - 4}:${r.y + 4}`), [0, 0, 255]);
    near(color(out, 0.6, '100:100:0:0'), [0, 0, 255]);
  }
});

test('a vertical area is enlarged to 1080 x 1920 when asked', opts, async () => {
  const r = await render(io, { ...job, parts: [[1, 1.5]], crop: { x: 437, y: 0, w: 405, h: 720 } }, { ...MP4, width: 1080, enlarge: true }, 0, io.temp('tall.mp4'));
  const p = await probe(r.path);
  assert.deepEqual([p.w, p.h, r.w, r.h], [1080, 1920, 1080, 1920]);
});

test('preview copy for formats the webview cannot play', opts, async () => {
  const out = io.temp('p.webm');
  await run(proxyArgs(job.path, job.h, out));
  const p = await probe(out);
  assert.deepEqual([p.codec, p.h, p.audio], ['vp8', 720, true]);
});

test('no temporary files are left behind', opts, async () => {
  const { readdir } = await import('node:fs/promises');
  assert.deepEqual((await readdir(host.dir)).filter((f) => /palette|sample|try|pass/.test(f)), []);
});
