// Runs the real jobs with a real ffmpeg (FFMPEG=path, or the one in PATH). CI uses the exe that ships.
import test, { after, before } from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { join } from 'node:path';
import { createHost, FFMPEG } from '../scripts/node-host.mjs';
import { estimateGif, render, TooBig } from '../src/encoder.js';
import { fullCrop, parseProbe, probeArgs, proxyArgs } from '../src/plan.js';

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
  job = { path, ...p, in: 1, out: 3, crop: fullCrop(p.w, p.h) };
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
  const long = { ...job, in: 0, out: 6 };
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
