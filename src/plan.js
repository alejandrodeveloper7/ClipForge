// Pure planning: time, crop, sizes, ffmpeg arguments and the search for a file under a size limit.
// No DOM, no Tauri, no globals. Data in, data out.

export const MB = 1_000_000; // decimal, so a file under "10 MB" also fits where MB means MiB
export const MIN_CLIP = 0.1; // seconds
export const MIN_PART = 0.3; // shortest free time worth a new part, seconds
export const MAX_PARTS = 30;
export const MIN_VIEW = 0.5; // shortest part the timeline can show, seconds
export const GIF_FPS = [50, 100 / 3, 25, 20, 50 / 3, 15, 12.5, 10]; // GIF delays are hundredths of a second
export const MIN_GIF_WIDTH = 240;
export const ASPECTS = { full: null, free: null, '16:9': 16 / 9, '1:1': 1, '9:16': 9 / 16 };

export const LOGO_SIZES = { small: 0.12, medium: 0.2, large: 0.3 };

/**
 * What each place accepts, checked in December 2026 (D-014). `max` in MB, `seconds` and `frames` = longest clip,
 * `name` and `note` are shown through `t`: names that are not a key of i18n.js stay as they are.
 * `side` = longest side worth sending, `enlarge` = fill that side even when the crop is smaller.
 */
export const NETWORKS = {
  x: { name: 'X', gif: { max: 15, side: 1280, frames: 350 }, mp4: { max: 512, side: 1280, seconds: 140, note: 'net.noPremium' } },
  discord: { name: 'Discord', gif: { max: 20 }, mp4: { max: 20, note: 'net.noNitro' } },
  bluesky: { name: 'Bluesky', mp4: { max: 300, side: 1920, seconds: 600 } },
  reddit: { name: 'Reddit', gif: { max: 20 }, mp4: { max: 1000, side: 1920, seconds: 900 } },
  shorts: { name: 'YouTube Shorts', aspect: '9:16', mp4: { side: 1920, enlarge: true, seconds: 180 } },
  tiktok: { name: 'TikTok', aspect: '9:16', mp4: { max: 1000, side: 1920, enlarge: true, seconds: 600 } },
  reels: { name: 'Instagram Reels', aspect: '9:16', mp4: { side: 1920, enlarge: true, seconds: 180 } },
  steam: { name: 'net.steam', gif: { max: 5, note: 'net.steamPage' } },
  itch: { name: 'net.itch', gif: { max: 3, width: 560 } },
};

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

// ---- parts: the selections that make the clip, [[start, end], ...] in seconds, in order and without overlaps ----
/** Keep a part between `lo` and `hi`, at least MIN_CLIP long. `moved` is the edge that gives way. */
export function clampRange(a, b, lo, hi, moved = 'out') {
  const min = Math.min(MIN_CLIP, hi - lo);
  if (moved === 'in') { b = clamp(b, lo + min, hi); a = clamp(a, lo, b - min); }
  else { a = clamp(a, lo, hi - min); b = clamp(b, a + min, hi); }
  return [a, b];
}

export const clipLength = (parts) => parts.reduce((sum, [a, b]) => sum + b - a, 0);

/** Room of part `i`: from the end of the previous one to the start of the next one. */
export const partBounds = (parts, i, duration) => [i > 0 ? parts[i - 1][1] : 0, i < parts.length - 1 ? parts[i + 1][0] : duration];

/** Index of the part at a time, or -1. */
export const partAt = (parts, t) => parts.findIndex(([a, b]) => t >= a && t <= b);

/** Which part "start here" (edge "in") or "end here" ("out") should change. */
export function partFor(parts, cur, t, edge, duration) {
  const at = partAt(parts, t), [lo, hi] = partBounds(parts, cur, duration);
  if (at >= 0) return parts[cur][0] <= t && t <= parts[cur][1] ? cur : at;
  if (t >= lo && t <= hi) return cur;
  if (edge === 'in') { const next = parts.findIndex(([a]) => a > t); return next < 0 ? parts.length - 1 : next; }
  return Math.max(0, parts.findLastIndex(([, b]) => b < t));
}

/** Put a new part in the free time at `t`, or in the next free time. null when there is no room. */
export function addPart(parts, t, duration, length = 2) {
  const gaps = [];
  for (let i = 0; i <= parts.length; i++) {
    const a = i ? parts[i - 1][1] : 0, b = i < parts.length ? parts[i][0] : duration;
    if (b - a >= MIN_PART) gaps.push({ a, b, i });
  }
  const gap = gaps.find((g) => t >= g.a && t < g.b) || gaps.find((g) => g.a >= t) || gaps.at(-1);
  if (!gap) return null;
  const len = Math.min(length, gap.b - gap.a), a = clamp(t, gap.a, gap.b - len);
  return { parts: parts.toSpliced(gap.i, 0, [a, a + len]), index: gap.i };
}

/** The piece of the joined clip from `from` to `to`, as parts of the video. */
export function sliceParts(parts, from, to) {
  const out = [];
  let at = 0;
  for (const [a, b] of parts) {
    const x = Math.max(from, at), y = Math.min(to, at + b - a);
    if (y - x > 0) out.push([a + x - at, a + y - at]);
    at += b - a;
  }
  const long = out.filter(([a, b]) => b - a >= 0.02); // less than a frame is not worth a cut
  return long.length ? long : out.slice(0, 1);
}

/** Playback: where to jump from `t`, or null to go on. After the last part it starts again. */
export function nextPlay(parts, t) {
  if (parts.some(([a, b]) => t >= a - 0.05 && t < b)) return null;
  return (parts.find(([a]) => a > t) || parts[0])[0];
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
/**
 * Output size for a crop at a width (0 = original). Both sides are even. Only `enlarge` makes it bigger than the crop.
 * A crop with a known ratio gets that exact ratio: 607 × 1080 becomes 1080 × 1920, not 1922.
 */
export function outSize(crop, width = 0, enlarge = false) {
  if (!width || (width >= crop.w && !(enlarge && width > crop.w))) return { w: evenDown(crop.w), h: evenDown(crop.h) };
  const w = even(width), h = (w * crop.h) / crop.w;
  const ratio = Object.values(ASPECTS).find((r) => r && Math.abs(crop.w - crop.h * r) <= 1);
  return { w, h: even(ratio ? w / ratio : h) };
}

/** Where the logo goes in a w × h image: `size` is its width compared with the average side. */
export function logoRect(logo, { w, h }) {
  const side = (w + h) / 2, margin = Math.round(side * 0.03);
  let lw = side * LOGO_SIZES[logo.size], lh = (lw * logo.h) / logo.w;
  const k = Math.min(1, (w - margin * 2) / lw, (h * 0.4) / lh);
  lw = Math.max(1, Math.round(lw * k)); lh = Math.max(1, Math.round(lh * k));
  return { x: logo.corner.includes('l') ? margin : w - margin - lw, y: logo.corner.includes('t') ? margin : h - margin - lh, w: lw, h: lh };
}

/**
 * Inputs and filters that join the parts, crop, scale and add the logo. The image ends in [v].
 * `next` is the index of the next input; `sound` is what to -map for the audio.
 */
function picture(job, s, audio = false) {
  const n = job.parts.length, inputs = job.parts.flatMap(([a, b]) => ['-ss', num(a), '-t', num(b - a), '-i', job.path]);
  const o = outSize(job.crop, s.width, s.enlarge), f = [], graph = [];
  if (n > 1) graph.push(job.parts.map((_, i) => `[${i}:v:0]${audio ? `[${i}:a:0]` : ''}`).join('') + `concat=n=${n}:v=1:a=${audio ? 1 : 0}[joined]${audio ? '[sound]' : ''}`);
  // At original size an odd crop loses one pixel instead of being resampled.
  const same = Math.abs(o.w - job.crop.w) < 2 && Math.abs(o.h - job.crop.h) < 2, c = same ? { ...job.crop, ...o } : job.crop;
  if (c.x || c.y || c.w !== job.w || c.h !== job.h) f.push(`crop=${c.w}:${c.h}:${c.x}:${c.y}:exact=1`);
  if (s.fps) f.push(`fps=${num(s.fps)}`);
  if (o.w !== c.w || o.h !== c.h) f.push(`scale=${o.w}:${o.h}:flags=lanczos`);
  f.push('setsar=1');
  graph.push(`${n > 1 ? '[joined]' : '[0:v:0]'}${f.join(',')}${job.logo ? '[image]' : '[v]'}`);
  let next = n;
  if (job.logo) {
    const r = logoRect(job.logo, o);
    inputs.push('-i', job.logo.path);
    graph.push(`[${next}:v:0]format=rgba,scale=${r.w}:${r.h}:flags=lanczos,colorchannelmixer=aa=${num(job.logo.opacity)}[logo]`,
      `[image][logo]overlay=${r.x}:${r.y}:format=auto[v]`);
    next++;
  }
  return { inputs, graph: graph.join(';'), next, sound: n > 1 ? '[sound]' : '0:a:0' };
}

export const probeArgs = (path) => ['-hide_banner', '-nostdin', '-i', path];
const HEAD = ['-hide_banner', '-nostdin', '-y'];
export const DITHER = { smooth: 'sierra2_4a', pattern: 'bayer:bayer_scale=3', off: 'none' };

export function paletteArgs(job, s, palette) {
  const p = picture(job, s);
  return [...HEAD, ...p.inputs, '-an', '-filter_complex', `${p.graph};[v]palettegen=max_colors=${s.colors}[p]`,
    '-map', '[p]', '-frames:v', '1', '-update', '1', palette];
}

export function gifArgs(job, s, palette, out) {
  const p = picture(job, s);
  return [...HEAD, ...p.inputs, '-i', palette, '-an', '-filter_complex',
    `${p.graph};[v][${p.next}:v]paletteuse=dither=${DITHER[s.dither]}:diff_mode=rectangle[g]`,
    '-map', '[g]', '-loop', '0', '-f', 'gif', out];
}

/** `kbps` = 0 leaves the sound out. */
function mp4(job, s, kbps, quality, output) {
  const audio = kbps > 0 && s.audio && job.audio, p = picture(job, s, audio);
  return [...HEAD, ...p.inputs, '-filter_complex', p.graph, '-map', '[v]', '-c:v', 'libx264', '-preset', 'medium', '-pix_fmt', 'yuv420p',
    '-fps_mode', 'vfr', ...quality, // both passes must count the same frames (M-003)
    ...(audio ? ['-map', p.sound, '-c:a', 'aac', '-ac', '2', '-b:a', `${kbps}k`] : ['-an']), ...output];
}
const toMp4 = (out) => ['-movflags', '+faststart', '-f', 'mp4', out];

/** One pass at constant quality: used when there is no limit, or to see if the clip already fits. */
export const mp4Args = (job, s, out) => mp4(job, s, 160, ['-crf', '18'], toMp4(out));

/** Two passes at a bitrate, to land just under a size. */
export const mp4PassArgs = (job, s, rate, pass, log, out) => mp4(job, s, pass === 1 ? 0 : rate.audio,
  ['-b:v', `${rate.video}k`, '-pass', String(pass), '-passlogfile', log], pass === 1 ? ['-f', 'null', '-'] : toMp4(out));

/** Light copy for the preview when the webview cannot play the original. */
export function proxyArgs(path, h, out) {
  return [...HEAD, '-i', path, '-map', '0:v:0', '-map', '0:a:0?', '-vf', `scale=-2:${even(Math.min(h, 720))}`,
    '-c:v', 'libvpx', '-deadline', 'realtime', '-cpu-used', '8', '-b:v', '4M', '-g', '15', '-pix_fmt', 'yuv420p',
    '-c:a', 'libvorbis', '-f', 'webm', out];
}

// ---- places to share ----
/** Settings for a place: {max, enlarge, width?}. No `width` = keep the chosen one. null when it does not take that format. */
export function networkSettings(id, format, crop, width = 0) {
  const p = NETWORKS[id]?.[format];
  if (!p) return null;
  const long = Math.max(crop.w, crop.h), cap = p.side ? even((p.side * crop.w) / long) : Infinity;
  const enlarge = !!p.enlarge && long < p.side && Math.abs(crop.w - (crop.h * 9) / 16) <= 1;
  const set = { max: p.max || 0, enlarge };
  if (p.width) set.width = p.width < crop.w ? p.width : 0;
  else if (enlarge) set.width = cap;
  else if (format === 'mp4') set.width = cap < crop.w ? cap : 0;
  else if (Math.min(width || Infinity, crop.w) > cap) set.width = cap;
  return set;
}

/** "Up to 512 MB and 2:20, without Premium." `t` gives the texts, here and below. */
export function networkLimits(id, format, t) {
  const p = NETWORKS[id]?.[format];
  if (!p) return '';
  const limits = [p.max && (p.max >= 1000 ? `${p.max / 1000} GB` : `${p.max} MB`), p.seconds && formatTime(p.seconds, 0), p.frames && t('frames', p.frames)].filter(Boolean);
  return t('limits', limits, p.note && t(p.note));
}

/** Warning when the clip is too long for the place, or ''. */
export function networkTooLong(id, format, seconds, fps, t) {
  const p = NETWORKS[id]?.[format], name = p && t(NETWORKS[id].name);
  if (p?.seconds && seconds > p.seconds + 0.05) return t('tooLong', name, formatTime(p.seconds, 0), formatTime(seconds, 0));
  if (p?.frames && seconds * fps > p.frames + 1) return t('tooManyFrames', name, p.frames, (p.frames / fps).toFixed(1));
  return '';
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
  const dur = clipLength(job.parts), total = (max * 8 * safety) / dur / 1000;
  const audio = s.audio && job.audio ? (total > 1000 ? 128 : 64) : 0;
  const video = Math.floor(total - audio);
  const size = outSize(job.crop, s.width, s.enlarge), fps = s.fps || job.fps;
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
