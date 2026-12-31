// Runs the ffmpeg jobs that plan.js describes. No DOM and no Tauri: `io` does the work.
// io = { run(args, {duration, onProgress}) , size(path), temp(name), remove(path) }
import {
  clipLength, gifArgs, gifEstimate, mp4Args, mp4PassArgs, mp4Plan, nextShare, outSize, paletteArgs, shrinkGif, sliceParts,
} from './plan.js';

/** The clip cannot get under the limit. `seconds` = a length that should fit. */
export class TooBig extends Error {
  constructor(seconds) { super('The clip does not fit in the size limit'); this.name = 'TooBig'; this.seconds = seconds; }
}

let serial = 0;
const part = (onProgress, from, to) => (f) => onProgress && onProgress(from + (to - from) * f);
const clip = (job) => clipLength(job.parts);

async function encodeGif(io, job, s, out, onProgress) {
  const palette = io.temp(`palette-${++serial}.png`);
  try {
    await io.run(paletteArgs(job, s, palette), { duration: clip(job), onProgress: part(onProgress, 0, 0.3) });
    await io.run(gifArgs(job, s, palette, out), { duration: clip(job), onProgress: part(onProgress, 0.3, 1) });
  } finally { await io.remove(palette); }
  return io.size(out);
}

/** GIF size without encoding all of it: one frame plus up to three short samples. */
export async function estimateGif(io, job, s) {
  const dur = clip(job), frames = Math.max(1, Math.round(dur * s.fps));
  const len = Math.max(0.5, 5 / s.fps);
  const palette = io.temp(`palette-${++serial}.png`), out = io.temp(`sample-${serial}.gif`);
  try {
    // Times inside the joined clip, whatever part of the video they come from.
    const spots = dur <= len * 4 ? [[0, dur]] : [0.15, 0.5, 0.85].map((f) => [(dur - len) * f, (dur - len) * f + len]);
    const piece = (a, b) => ({ ...job, parts: sliceParts(job.parts, a, b) });
    await io.run(paletteArgs(piece(...spots[0]), s, palette));
    const measure = async (a, b) => { await io.run(gifArgs(piece(a, b), s, palette, out)); return io.size(out); };
    if (spots.length === 1) return await measure(...spots[0]);
    const mid = spots[1][0];
    const first = await measure(mid, mid + 0.9 / s.fps);
    const samples = [];
    for (const [a, b] of spots) samples.push({ size: await measure(a, b), frames: Math.max(2, Math.round((b - a) * s.fps)) });
    return gifEstimate(first, samples, frames);
  } finally { await io.remove(palette); await io.remove(out); }
}

async function renderGif(io, job, s, max, out, onProgress, onNote) {
  const tries = [];
  let share = 1, best = null;
  if (max) {
    const guess = await estimateGif(io, job, s);
    if (guess > max * 1.15) share = Math.min(1, (max / guess) * 1.05);
  }
  for (let i = 0; i < 6; i++) {
    const used = shrinkGif(s, job.crop, share);
    const file = io.temp(`try-${++serial}.gif`);
    if (max && onNote) onNote(...(i ? ['adjustingTry', i + 1] : ['encoding']));
    let size;
    try { size = await encodeGif(io, job, used, file, onProgress); } catch (e) { await io.remove(file); if (best) await io.remove(best.file); throw e; }
    const fits = !max || size <= max;
    if (fits && (!best || size > best.size)) { if (best) await io.remove(best.file); best = { file, size, used }; }
    else await io.remove(file);
    if (!max) break;
    if (!fits && used.floor) { if (best) break; throw new TooBig((clip(job) * max * 0.95) / size); }
    tries.push({ share, size });
    share = nextShare(tries, max);
    if (share === null) break;
  }
  if (!best) throw new TooBig(clip(job) * 0.5);
  await io.move(best.file, out);
  return { path: out, size: best.size, ...outSize(job.crop, best.used.width), fps: best.used.fps, colors: best.used.colors };
}

async function renderMp4(io, job, s, max, out, onProgress, onNote) {
  const done = async (used) => ({ path: out, size: await io.size(out), ...outSize(job.crop, used.width, used.enlarge), fps: used.fps || job.fps });
  await io.run(mp4Args(job, s, out), { duration: clip(job), onProgress: part(onProgress, 0, max ? 0.34 : 1) });
  if (!max || (await io.size(out)) <= max) return done(s);
  if (onNote) onNote('adjusting');
  for (const safety of [0.97, 0.9, 0.8]) {
    const plan = mp4Plan(job, s, max, safety);
    if (!plan.possible) throw new TooBig((max * 8 * 0.9) / 1000 / (80 + plan.audio));
    const used = { ...s, width: plan.width }, log = io.temp(`pass-${++serial}`);
    try {
      await io.run(mp4PassArgs(job, used, plan, 1, log, out), { duration: clip(job), onProgress: part(onProgress, 0.34, 0.6) });
      await io.run(mp4PassArgs(job, used, plan, 2, log, out), { duration: clip(job), onProgress: part(onProgress, 0.6, 1) });
    } finally { await io.remove(`${log}-0.log`); await io.remove(`${log}-0.log.mbtree`); }
    if ((await io.size(out)) <= max) return done(used);
  }
  throw new TooBig(clip(job) * 0.7);
}

/**
 * job = {path, w, h, fps, audio, parts, crop, logo?}; settings = {format, width, enlarge, fps, colors, dither, audio}.
 * parts = [[start, end], ...]; logo = {path, w, h, corner, size, opacity}.
 * onNote(key, ...values) = a text of i18n.js. max = bytes, 0 = no limit. Resolves to {path, size, w, h, fps}; throws TooBig when nothing fits.
 */
export function render(io, job, settings, max, out, { onProgress, onNote } = {}) {
  return (settings.format === 'gif' ? renderGif : renderMp4)(io, job, settings, max, out, onProgress, onNote);
}
