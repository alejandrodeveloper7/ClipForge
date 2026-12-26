// Pure planning: time, crop, sizes, ffmpeg arguments and the search for a file under a size limit.
// No DOM, no Tauri, no globals. Data in, data out.

export const MB = 1_000_000; // decimal, so a file under "10 MB" also fits where MB means MiB
export const MIN_CLIP = 0.1; // seconds
export const MIN_VIEW = 0.5; // shortest part the timeline can show, seconds
export const GIF_FPS = [50, 100 / 3, 25, 20, 50 / 3, 15, 12.5, 10]; // GIF delays are hundredths of a second
export const MIN_GIF_WIDTH = 240;
export const ASPECTS = { full: null, free: null, '16:9': 16 / 9, '1:1': 1, '9:16': 9 / 16 };

export const clamp = (v, lo, hi) => Math.min(hi, Math.max(lo, v));
export const even = (v) => Math.max(2, Math.round(v / 2) * 2);
const evenDown = (v) => Math.max(2, Math.floor(v / 2) * 2);
const num = (v) => String(+v.toFixed(4));

// ---- time ----
export function formatTime(t, decimals = 2) {
  const unit = 10 ** decimals;
  const total = Math.round(Math.max(0, t) * unit);
  const sec = Math.floor(total / unit);
  const h = Math.floor(sec / 3600), m = Math.floor(sec / 60) % 60, s = sec % 60;
  const p = (n) => String(n).padStart(2, '0');
  const frac = decimals ? '.' + String(total % unit).padStart(decimals, '0') : '';
  return (h ? `${h}:${p(m)}` : String(m)) + `:${p(s)}${frac}`;
}

/** "83.5", "1:23.5" or "1:02:03" to seconds. null when it is not a time. */
export function parseTime(text) {
  const parts = String(text).trim().replace(',', '.').split(':');
  if (parts.length > 3 || !parts.every((p, i) => (i === parts.length - 1 ? /^\d+(\.\d*)?$|^\.\d+$/ : /^\d+$/).test(p))) return null;
  return parts.reduce((acc, p) => acc * 60 + Number(p), 0);
}

/** Keep a selection inside the video, at least MIN_CLIP long. `moved` is the edge that gives way. */
export function clampRange(a, b, duration, moved = 'out') {
  const min = Math.min(MIN_CLIP, duration);
  if (moved === 'in') { b = clamp(b, min, duration); a = clamp(a, 0, b - min); }
  else { a = clamp(a, 0, duration - min); b = clamp(b, a + min, duration); }
  return [a, b];
}

/** Keep the part of the video that the timeline shows inside the video, without changing its length when it only moves. */
export function clampView(a, b, duration) {
  const len = clamp(b - a, Math.min(MIN_VIEW, duration), duration);
  a = clamp(a, 0, duration - len);
  return { a, b: a + len };
}

// ---- probe ----
/** Read what `ffmpeg -i file` prints. Returns null when there is no video stream. */
export function parseProbe(log) {
  const lines = String(log).split(/\r?\n/);
  const start = lines.findIndex((l) => /Stream #0:\d+.*: Video:/.test(l) && !/attached pic/.test(l));
  if (start < 0) return null;
  const line = lines[start];
  const size = line.match(/[ ,](\d{2,5})x(\d{2,5})[ ,\[]/) || line.match(/[ ,](\d{2,5})x(\d{2,5})$/);
  if (!size) return null;
  let w = +size[1], h = +size[2];
  for (let i = start + 1; i < lines.length && !/Stream #/.test(lines[i]); i++) {
    const rot = lines[i].match(/rotation of (-?[\d.]+)/);
    if (rot && Math.abs(Math.round(+rot[1] / 90)) % 2 === 1) [w, h] = [h, w];
  }
  const dur = String(log).match(/Duration: (\d+):(\d+):(\d+(?:\.\d+)?)/);
  const fps = line.match(/([\d.]+) fps/) || line.match(/([\d.]+) tbr/);
  return {
    duration: dur ? +dur[1] * 3600 + +dur[2] * 60 + +dur[3] : 0,
    w, h,
    fps: fps ? +fps[1] : 30,
    codec: (line.match(/Video: (\w+)/) || [])[1] || '?',
    audio: lines.some((l) => /Stream #0:\d+.*: Audio:/.test(l)),
  };
}

// ---- crop (source pixels) ----
export const fullCrop = (w, h) => ({ x: 0, y: 0, w, h });

/** Largest rectangle with this ratio, around the centre of `from` and inside the video. */
export function aspectCrop(ratio, vw, vh, from = fullCrop(vw, vh)) {
  let w = vw, h = Math.round(vw / ratio);
  if (h > vh) { h = vh; w = Math.round(vh * ratio); }
  return {
    x: Math.round(clamp(from.x + from.w / 2 - w / 2, 0, vw - w)),
    y: Math.round(clamp(from.y + from.h / 2 - h / 2, 0, vh - h)),
    w, h,
  };
}

export function moveCrop(c, dx, dy, vw, vh) {
  return { ...c, x: Math.round(clamp(c.x + dx, 0, vw - c.w)), y: Math.round(clamp(c.y + dy, 0, vh - c.h)) };
}

/** Drag a handle ("n", "se", ...) to a point. The opposite side stays; `ratio` keeps the shape. */
export function resizeCrop(c, handle, px, py, vw, vh, ratio = null, min = 32) {
  const west = handle.includes('w'), north = handle.includes('n');
  const horiz = west || handle.includes('e'), vert = north || handle.includes('s');
  const ax = west ? c.x + c.w : c.x, ay = north ? c.y + c.h : c.y; // anchored corner
  const maxW = west ? ax : vw - ax, maxH = north ? ay : vh - ay;
  let w = horiz ? clamp(west ? ax - px : px - ax, Math.min(min, maxW), maxW) : c.w;
  let h = vert ? clamp(north ? ay - py : py - ay, Math.min(min, maxH), maxH) : c.h;
  if (ratio) {
    if (horiz && vert) w = Math.max(w, h * ratio); else if (vert) w = h * ratio;
    w = Math.min(w, maxW, maxH * ratio);
    h = w / ratio;
  }
  w = Math.round(w); h = Math.round(h);
  return { x: west ? ax - w : ax, y: north ? ay - h : ay, w, h };
}

// ---- output ----
/** Output size for a crop at a width (0 = original). Never enlarges. Both sides are even. */
export function outSize(crop, width = 0) {
  if (!width || width >= crop.w) return { w: evenDown(crop.w), h: evenDown(crop.h) };
  const w = even(width);
  return { w, h: even((w * crop.h) / crop.w) };
}

const cutArgs = (job) => ['-ss', num(job.in), '-t', num(job.out - job.in), '-i', job.path];

function videoFilter(job, { width, fps }) {
  const o = outSize(job.crop, width), f = [];
  // At original size an odd crop loses one pixel instead of being resampled.
  const c = !width || width >= job.crop.w ? { ...job.crop, ...o } : job.crop;
  if (c.x || c.y || c.w !== job.w || c.h !== job.h) f.push(`crop=${c.w}:${c.h}:${c.x}:${c.y}:exact=1`);
  if (fps) f.push(`fps=${num(fps)}`);
  if (o.w !== c.w || o.h !== c.h) f.push(`scale=${o.w}:${o.h}:flags=lanczos`);
  return [...f, 'setsar=1'].join(',');
}

export const probeArgs = (path) => ['-hide_banner', '-nostdin', '-i', path];
const HEAD = ['-hide_banner', '-nostdin', '-y'];
export const DITHER = { smooth: 'sierra2_4a', pattern: 'bayer:bayer_scale=3', off: 'none' };

export function paletteArgs(job, s, palette) {
  return [...HEAD, ...cutArgs(job), '-an', '-vf', `${videoFilter(job, s)},palettegen=max_colors=${s.colors}`,
    '-frames:v', '1', '-update', '1', palette];
}

export function gifArgs(job, s, palette, out) {
  return [...HEAD, ...cutArgs(job), '-i', palette, '-an', '-lavfi',
    `[0:v:0]${videoFilter(job, s)}[v];[v][1:v]paletteuse=dither=${DITHER[s.dither]}:diff_mode=rectangle`,
    '-loop', '0', '-f', 'gif', out];
}

const mp4Video = (job, s) => ['-map', '0:v:0', '-vf', videoFilter(job, s), '-c:v', 'libx264', '-preset', 'medium', '-pix_fmt', 'yuv420p'];
const mp4Audio = (job, s, kbps) => (s.audio && job.audio ? ['-map', '0:a:0', '-c:a', 'aac', '-ac', '2', '-b:a', `${kbps}k`] : ['-an']);

/** One pass at constant quality: used when there is no limit, or to see if the clip already fits. */
export function mp4Args(job, s, out) {
  return [...HEAD, ...cutArgs(job), ...mp4Video(job, s), '-crf', '18', ...mp4Audio(job, s, 160),
    '-movflags', '+faststart', '-f', 'mp4', out];
}

/** Two passes at a bitrate, to land just under a size. */
export function mp4PassArgs(job, s, rate, pass, log, out) {
  const video = [...HEAD, ...cutArgs(job), ...mp4Video(job, s), '-b:v', `${rate.video}k`, '-pass', String(pass), '-passlogfile', log];
  return pass === 1 ? [...video, '-an', '-f', 'null', '-']
    : [...video, ...mp4Audio(job, s, rate.audio), '-movflags', '+faststart', '-f', 'mp4', out];
}

/** Light copy for the preview when the webview cannot play the original. */
export function proxyArgs(path, h, out) {
  return [...HEAD, '-i', path, '-map', '0:v:0', '-map', '0:a:0?', '-vf', `scale=-2:${even(Math.min(h, 720))}`,
    '-c:v', 'libvpx', '-deadline', 'realtime', '-cpu-used', '8', '-b:v', '4M', '-g', '15', '-pix_fmt', 'yuv420p',
    '-c:a', 'libvorbis', '-f', 'webm', out];
}

// ---- size limit ----
/**
 * GIF settings that keep `share` (0-1) of the pixels per second of `s`.
 * Frame rate and width go down together; at the lowest frame rate the width takes the rest.
 */
export function shrinkGif(s, crop, share) {
  const base = outSize(crop, s.width).w;
  if (share >= 1) return { ...s, floor: false };
  const fps = GIF_FPS.find((f) => f <= s.fps * share ** 0.35 + 1e-6) || Math.min(s.fps, GIF_FPS.at(-1));
  const minW = Math.min(MIN_GIF_WIDTH, base);
  const width = clamp(even(base * Math.sqrt((share * s.fps) / fps)), minW, base);
  const colors = Math.min(s.colors, share > 0.5 ? 256 : share > 0.2 ? 128 : 64);
  return { ...s, fps, width, colors, floor: width === minW && fps <= GIF_FPS.at(-1) };
}

/** Next `share` to try from the tries so far ([{share, size}]). null = the best one is good enough. */
export function nextShare(tries, max) {
  const over = tries.filter((t) => t.size > max).sort((a, b) => a.share - b.share)[0];
  const under = tries.filter((t) => t.size <= max).sort((a, b) => b.share - a.share)[0];
  if (under && (under.share >= 1 || under.size > max * 0.88)) return null;
  const from = under || over;
  let share = from.share * (max / from.size) * 0.96;
  if (over && under) {
    if (over.share / under.share < 1.04) return null;
    if (share >= over.share || share <= under.share) share = Math.sqrt(over.share * under.share);
  }
  return Math.min(1, share);
}

/** Bitrates in kbit/s for a size, and a smaller frame when the bitrate cannot carry the full one. */
export function mp4Plan(job, s, max, safety = 0.97) {
  const dur = job.out - job.in, total = (max * 8 * safety) / dur / 1000;
  const audio = s.audio && job.audio ? (total > 1000 ? 128 : 64) : 0;
  const video = Math.floor(total - audio);
  const size = outSize(job.crop, s.width), fps = s.fps || job.fps;
  const pixels = (Math.max(video, 1) * 1000) / (fps * 0.045); // about 0.045 bits per pixel still looks fine
  const k = Math.min(1, Math.sqrt(pixels / (size.w * size.h)));
  const minW = Math.min(size.w, 320);
  return { video, audio, width: Math.max(minW, even(size.w * k)), possible: video >= 80 };
}

/** Whole GIF size from a one-frame GIF and a few short samples ([{size, frames}]). */
export function gifEstimate(first, samples, frames) {
  const n = samples.reduce((a, x) => a + x.frames - 1, 0);
  const bytes = samples.reduce((a, x) => a + Math.max(0, x.size - first), 0);
  return Math.round(first + (n > 0 ? (bytes / n) * Math.max(0, frames - 1) : 0));
}

export const formatSize = (b) => (b >= 100 * MB ? `${Math.round(b / MB)} MB` : b >= MB ? `${(b / MB).toFixed(1)} MB` : `${Math.max(1, Math.round(b / 1000))} KB`);

// ---- files ----
export const baseName = (path) => path.split(/[\\/]/).pop().replace(/\.[^.]+$/, '');
export const dirName = (path) => path.slice(0, Math.max(0, path.search(/[\\/][^\\/]*$/)));
/** Default export name: the video, the start of the clip and the format. */
export const exportName = (path, start, ext) => `${baseName(path)}_${formatTime(start, 1).replace(/[:.]/g, '-')}.${ext}`;
