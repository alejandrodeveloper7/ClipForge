import test from 'node:test';
import assert from 'node:assert/strict';
import * as P from '../src/plan.js';
import { textIn } from '../src/common/core.js';
import { TEXTS } from '../src/i18n.js';

const say = (...a) => textIn([TEXTS], 'en', ...a);
test('times: format, parse and round trip', () => {
  assert.equal(P.formatTime(83.456), '1:23.46');
  assert.equal(P.formatTime(59.999), '1:00.00');
  assert.equal(P.formatTime(3723, 0), '1:02:03');
  assert.equal(P.parseTime('1:23.5'), 83.5);
  assert.equal(P.parseTime(' 12,25 '), 12.25);
  assert.equal(P.parseTime('1:02:03'), 3723);
  for (const bad of ['', 'abc', '1:2:3:4', '1.5:20', '-3']) assert.equal(P.parseTime(bad), null, bad);
});

test('the selection stays inside the video and never collapses', () => {
  assert.deepEqual(P.clampRange(2, 1, 0, 10), [2, 2 + P.MIN_CLIP]);
  assert.deepEqual(P.clampRange(9, 5, 0, 10, 'in'), [5 - P.MIN_CLIP, 5]);
  assert.deepEqual(P.clampRange(-4, 40, 0, 10), [0, 10]);
  assert.deepEqual(P.clampRange(0, 5, 0, 0.04), [0, 0.04]);
});

test('parts: length, room, lookup and playback order', () => {
  const parts = [[2.5, 5], [8, 9.5]];
  assert.equal(P.clipLength(parts), 4);
  assert.deepEqual([P.partBounds(parts, 0, 20), P.partBounds(parts, 1, 20)], [[0, 8], [5, 20]]);
  assert.deepEqual([P.partAt(parts, 3), P.partAt(parts, 6), P.partAt(parts, 9)], [0, -1, 1]);
  assert.deepEqual([1, 3, 5, 6, 8, 9.5, 12].map((t) => P.nextPlay(parts, t)), [2.5, null, 8, 8, null, 2.5, 2.5]);
  assert.deepEqual(P.clampRange(4, 7, ...P.partBounds(parts, 1, 20)), [5, 7]);
});
test('parts: a new one goes in the free time at the playhead, or in the next one', () => {
  const parts = [[2.5, 5], [8, 9.5]];
  assert.deepEqual(P.addPart(parts, 12, 20), { parts: [...parts, [12, 14]], index: 2 });
  assert.deepEqual(P.addPart(parts, 3, 20), { parts: [parts[0], [5, 7], parts[1]], index: 1 });
  assert.deepEqual(P.addPart(parts, 7.5, 20).parts[1], [6, 8]);
  assert.deepEqual(P.addPart(parts, 0, 20).index, 0);
  assert.deepEqual(P.addPart(parts, 19.9, 20).parts[2], [18, 20]);
  assert.equal(P.addPart([[0, 20]], 5, 20), null);
});
test('parts: which one the start and end keys change', () => {
  const parts = [[2, 4], [8, 9], [15, 16]];
  assert.equal(P.partFor(parts, 0, 6, 'in', 20), 0);
  assert.equal(P.partFor(parts, 0, 8.5, 'in', 20), 1);
  assert.equal(P.partFor(parts, 0, 12, 'in', 20), 2);
  assert.equal(P.partFor(parts, 0, 12, 'out', 20), 1);
  assert.equal(P.partFor(parts, 2, 1, 'out', 20), 0);
});
test('parts: a piece of the joined clip can cross from one to the next', () => {
  const parts = [[2, 4], [8, 9], [15, 16]];
  assert.deepEqual(P.sliceParts(parts, 1, 3.5), [[3, 4], [8, 9], [15, 15.5]]);
  assert.deepEqual(P.sliceParts(parts, 0.5, 2.001), [[2.5, 4]]);
  assert.deepEqual(P.sliceParts(parts, 2, 2.01), [[8, 8.01]]);
});

test('logo: inside the image, in its corner, and never too big', () => {
  for (const [w, h] of [[1920, 1080], [1080, 1920], [480, 270]]) for (const [lw, lh] of [[400, 100], [100, 400], [64, 64]]) for (const corner of ['tl', 'tr', 'bl', 'br']) for (const size of ['small', 'medium', 'large']) {
    const r = P.logoRect({ w: lw, h: lh, corner, size }, { w, h });
    assert.ok(r.x > 0 && r.y > 0 && r.x + r.w < w && r.y + r.h < h && r.h <= h * 0.4 + 1, JSON.stringify([w, h, lw, lh, r]));
    assert.equal(r.x < w / 2 - r.w / 2, corner.includes('l')); assert.equal(r.y < h / 2 - r.h / 2, corner.includes('t'));
  }
});

test('places to share: size, limit and warnings', () => {
  const full = P.fullCrop(2560, 1440), tall = P.aspectCrop(9 / 16, 1920, 1080);
  assert.deepEqual(P.networkSettings('x', 'mp4', full), { max: 512, enlarge: false, width: 1280 });
  assert.deepEqual(P.networkSettings('shorts', 'mp4', tall), { max: 0, enlarge: true, width: 1080 });
  assert.deepEqual(P.outSize(tall, 1080, true), { w: 1080, h: 1920 });
  assert.deepEqual(P.networkSettings('shorts', 'mp4', P.aspectCrop(9 / 16, 3840, 2160)), { max: 0, enlarge: false, width: 1080 });
  assert.deepEqual(P.networkSettings('shorts', 'mp4', P.fullCrop(1280, 720)), { max: 0, enlarge: false, width: 0 });
  assert.deepEqual(P.networkSettings('discord', 'gif', full, 480), { max: 20, enlarge: false });
  assert.deepEqual(P.networkSettings('x', 'gif', full, 0), { max: 15, enlarge: false, width: 1280 });
  assert.equal(P.networkSettings('itch', 'gif', full, 480).width, 560);
  assert.equal(P.networkSettings('bluesky', 'gif', full), null);
  assert.equal(P.networkLimits('x', 'mp4', say), 'Up to 512 MB and 2:20, without Premium.');
  assert.match(P.networkTooLong('x', 'mp4', 185, 60, say), /2:20.*3:05/);
  assert.match(P.networkTooLong('x', 'gif', 20, 20, say), /350 frames: 17\.5 s/);
  assert.equal(P.networkTooLong('x', 'mp4', 100, 60, say) + P.networkTooLong('', 'gif', 1e4, 50, say), '');
  for (const [id, n] of Object.entries(P.NETWORKS)) for (const f of ['gif', 'mp4']) if (n[f]) assert.match(P.networkLimits(id, f, say), /^Up to (?!.*net\.)\S/, id);
});

test('timeline view: stays inside the video and keeps its length when it moves', () => {
  assert.deepEqual(P.clampView(2, 6, 60), { a: 2, b: 6 });
  assert.deepEqual(P.clampView(-3, 1, 60), { a: 0, b: 4 });
  assert.deepEqual(P.clampView(58, 62, 60), { a: 56, b: 60 });
  assert.deepEqual(P.clampView(-10, 90, 60), { a: 0, b: 60 });
  assert.deepEqual(P.clampView(5, 5, 60), { a: 5, b: 5 + P.MIN_VIEW });
  assert.deepEqual(P.clampView(0, 9, 0.2), { a: 0, b: 0.2 });
});

const OBS = `Input #0, matroska,webm, from 'a 1920x1080 fps.mkv':
  Duration: 00:03:12.50, start: 0.000000, bitrate: 12000 kb/s
  Stream #0:0: Video: h264 (High), yuv420p(tv, bt709, progressive), 2560x1440 [SAR 1:1 DAR 16:9], 60 fps, 60 tbr, 1k tbn (default)
  Stream #0:1: Audio: aac (LC), 48000 Hz, stereo, fltp (default)
At least one output file must be specified`;
test('probe: OBS recording', () => {
  assert.deepEqual(P.parseProbe(OBS), { duration: 192.5, w: 2560, h: 1440, fps: 60, codec: 'h264', audio: true });
});
test('probe: rotated phone video, and a file without video', () => {
  const phone = `  Duration: 00:00:10.00, start: 0
  Stream #0:0[0x1](und): Video: hevc (Main) (hvc1 / 0x31637668), yuv420p(tv), 1920x1080, 9000 kb/s, 29.97 fps, 30 tbr
    Side data:
      displaymatrix: rotation of -90.00 degrees`;
  const p = P.parseProbe(phone);
  assert.deepEqual([p.w, p.h, p.fps, p.audio], [1080, 1920, 29.97, false]);
  assert.equal(P.parseProbe('Stream #0:0: Audio: mp3, 44100 Hz\nStream #0:1: Video: mjpeg, 600x600, 90k tbr (attached pic)'), null);
});

test('crop by ratio is the largest one and stays inside', () => {
  assert.deepEqual(P.aspectCrop(9 / 16, 1920, 1080), { x: 656, y: 0, w: 608, h: 1080 });
  const right = P.aspectCrop(1, 1920, 1080, { x: 1800, y: 0, w: 100, h: 100 });
  assert.deepEqual(right, { x: 840, y: 0, w: 1080, h: 1080 });
});
test('resizing keeps the opposite corner, the ratio and the bounds', () => {
  const c = { x: 100, y: 100, w: 400, h: 400 };
  assert.deepEqual(P.resizeCrop(c, 'nw', 200, 150, 1920, 1080), { x: 200, y: 150, w: 300, h: 350 });
  for (const h of ['n', 's', 'e', 'w', 'ne', 'nw', 'se', 'sw']) for (const [px, py] of [[-500, -500], [5000, 5000], [300, 300]]) {
    for (const ratio of [null, 1, 16 / 9, 9 / 16]) {
      const r = P.resizeCrop(c, h, px, py, 1920, 1080, ratio);
      assert.ok(r.x >= 0 && r.y >= 0 && r.w > 0 && r.h > 0 && r.x + r.w <= 1920 && r.y + r.h <= 1080, `${h} ${px} ${ratio} ${JSON.stringify(r)}`);
      if (ratio) assert.ok(Math.abs(r.w - r.h * ratio) <= 1.5, `${h} ${ratio} ${JSON.stringify(r)}`);
    }
  }
});

test('output sizes are even and never larger than the crop', () => {
  assert.deepEqual(P.outSize({ w: 1921, h: 1081 }, 640), { w: 640, h: 360 });
  assert.deepEqual(P.outSize({ w: 300, h: 500 }, 640), { w: 300, h: 500 });
  const o = P.outSize({ w: 333, h: 777 });
  assert.ok(o.w % 2 === 0 && o.h % 2 === 0);
});

test('enlarging needs to be asked for', () => {
  const crop = { w: 607, h: 1080 };
  assert.deepEqual(P.outSize(crop, 1080), { w: 606, h: 1080 });
  assert.deepEqual(P.outSize(crop, 1080, true), { w: 1080, h: 1920 });
});

test('shrinking a GIF gives up frame rate and width together, down to a floor', () => {
  const s = { width: 640, fps: 25, colors: 256, dither: 'smooth' }, crop = { w: 1920, h: 1080 };
  let last = Infinity;
  for (const share of [1, 0.8, 0.6, 0.4, 0.2, 0.1, 0.01]) {
    const r = P.shrinkGif(s, crop, share), rate = r.width ** 2 * r.fps;
    assert.ok(rate <= last && r.width <= 640 && r.width >= P.MIN_GIF_WIDTH && r.fps <= 25 && r.fps >= 10, JSON.stringify(r));
    last = rate;
  }
  assert.equal(P.shrinkGif(s, crop, 1).floor, false);
  assert.equal(P.shrinkGif(s, crop, 0.01).floor, true);
});

test('the size search ends close under the limit', () => {
  for (const [full, exp, max] of [[40e6, 0.8, 10e6], [11e6, 1, 10e6], [90e6, 0.6, 5e6], [12e6, 1.3, 3e6]]) {
    const tries = [];
    let share = 1;
    while (share !== null && tries.length < 8) { tries.push({ share, size: full * share ** exp }); share = P.nextShare(tries, max); }
    const best = Math.max(...tries.filter((t) => t.size <= max).map((t) => t.size));
    assert.ok(best > max * 0.8 && tries.length <= 6, `${full} ${exp}: ${best} in ${tries.length}`);
  }
  assert.equal(P.nextShare([{ share: 1, size: 2e6 }], 10e6), null);
});

test('MP4 plan: smaller frame when the bitrate is low, impossible when it is absurd', () => {
  const job = { parts: [[0, 60]], fps: 60, audio: true, crop: { x: 0, y: 0, w: 1920, h: 1080 } }, s = { width: 0, fps: 0, audio: true };
  assert.equal(P.mp4Plan({ ...job, parts: [[0, 2], [10, 13]] }, s, 20e6).width, 1920);
  const low = P.mp4Plan(job, s, 10e6);
  assert.ok(low.possible && low.width < 1000 && low.width % 2 === 0);
  assert.equal(P.mp4Plan({ ...job, parts: [[0, 600]] }, s, 1e6).possible, false);
});

test('file names', () => {
  assert.equal(P.baseName('C:\\Videos\\my.game 1.mkv'), 'my.game 1');
  assert.equal(P.dirName('C:\\Videos\\a.mkv'), 'C:\\Videos');
  assert.equal(P.exportName('C:\\v\\a.mkv', 83.46, 'gif'), 'a_1-23-5.gif');
});
