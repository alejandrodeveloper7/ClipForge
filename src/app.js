// UI state (S) and DOM. Planning lives in plan.js, encoding in encoder.js, the platform in host.js.
import * as P from './plan.js';
import { estimateGif, render, TooBig } from './encoder.js';
import * as host from './host.js';

const $ = (id) => document.getElementById(id);
const video = $('video');
const PREFS_KEY = 'clipforge.prefs';
const LOOSE_GIF = 30; // seconds; longer GIFs get a hint

const S = {
  src: null,            // {path, w, h, fps, duration, audio, codec}
  in: 0, out: 0,        // selection, seconds
  view: { a: 0, b: 0 }, // part of the video the timeline shows
  aspect: 'full', crop: null,
  format: 'gif',
  gif: { width: 480, fps: 20, colors: 256, dither: 'smooth' },
  mp4: { width: 0, fps: 0, audio: true },
  max: '0', maxMB: 8,   // select value; custom MB
  result: null,         // {key, path, url, size, w, h, fps}
  exports: [], busy: null, tmp: '', strip: null,
  stripView: null,      // the view the thumbnails on screen were drawn for
};

// ---- small helpers ----
let toastTimer = 0;
function toast(msg, err = false) {
  const t = $('toast');
  t.textContent = msg; t.classList.toggle('err', err); t.hidden = false;
  clearTimeout(toastTimer); toastTimer = setTimeout(() => { t.hidden = true; }, err ? 7000 : 3000);
}
const message = (e) => String(e?.message || e);
const debounce = (fn, ms) => { let t; return (...a) => { clearTimeout(t); t = setTimeout(() => fn(...a), ms); }; };

function loadPrefs() {
  try {
    const p = JSON.parse(localStorage.getItem(PREFS_KEY)) || {};
    if (p.format === 'mp4') S.format = 'mp4';
    Object.assign(S.gif, p.gif); Object.assign(S.mp4, p.mp4);
    if (p.max) S.max = p.max;
    if (p.maxMB > 0) S.maxMB = p.maxMB;
  } catch { /* first run or damaged prefs: defaults */ }
}
function savePrefs() {
  const { format, gif, mp4, max, maxMB } = S;
  localStorage.setItem(PREFS_KEY, JSON.stringify({ format, gif, mp4, max, maxMB }));
}

let ioSerial = 0;
/** The encoder's view of the platform, bound to one cancel signal. */
const makeIO = (signal) => {
  const prefix = `j${++ioSerial}-`;
  return {
    run: (args, o) => host.ffmpeg(args, { ...o, signal }),
    size: host.fileSize, remove: host.removeTemp, move: host.moveFile,
    temp: (name) => tempPath(prefix + name),
  };
};
const tempPath = (name) => S.tmp + (S.tmp.includes('\\') ? '\\' : '/') + name;

// ---- what will be made ----
const maxBytes = () => (S.max === 'custom' ? S.maxMB : +S.max) * P.MB;
const settings = () => ({ format: S.format, ...S[S.format] });
/** GIFs never have more frames per second than the video. */
function effective() {
  const s = settings();
  if (s.format === 'gif') s.fps = Math.min(s.fps, S.src.fps);
  else if (s.fps >= S.src.fps) s.fps = 0;
  return s;
}
const job = () => ({ path: S.src.path, w: S.src.w, h: S.src.h, fps: S.src.fps, audio: S.src.audio, in: S.in, out: S.out, crop: S.crop });
const jobKey = () => JSON.stringify([job(), effective(), maxBytes()]);

// ---- open ----
let openSerial = 0;
async function openVideo(path) {
  if (!path) return;
  if (S.busy) return toast('Wait for the export to finish, or cancel it.', true);
  const mine = ++openSerial;
  loading('Opening…');
  let replaced = false; // the <video> no longer shows the previous file
  try {
    if (!S.tmp) S.tmp = await host.tempDir();
    const info = P.parseProbe(await host.ffmpeg(P.probeArgs(path), { anyExit: true }));
    if (!info) throw new Error('There is no video in that file.');
    const url = await host.mediaUrl(path);
    replaced = true;
    if (!(await playable(url))) {
      if (mine !== openSerial) return;
      loading('Preparing a preview of this format…');
      const copy = tempPath(`proxy-${mine}.webm`);
      await host.ffmpeg(P.proxyArgs(path, info.h, copy), {
        duration: info.duration, onProgress: (f) => { if (mine === openSerial) loading(`Preparing a preview of this format… ${Math.round(f * 100)} %`); },
      });
      if (mine !== openSerial) return;
      if (!(await playable(await host.mediaUrl(copy)))) throw new Error('The preview could not be made.');
    }
    if (mine !== openSerial) return;
    if (!(info.duration > 0)) info.duration = video.duration;
    if (!Number.isFinite(info.duration) || info.duration <= 0) throw new Error('The length of the video is unknown.');
    setSource({ path, ...info });
  } catch (e) {
    if (mine === openSerial) { toast('Could not open the video. ' + message(e), true); if (S.src && replaced) closeSource(); }
  } finally { if (mine === openSerial) loading(''); }
}
function loading(text) { $('loadingNote').hidden = !text; $('loadingText').textContent = text; }

function playable(url) {
  return new Promise((resolve) => {
    const done = (ok) => { video.onloadeddata = video.onerror = null; resolve(ok); };
    video.onloadeddata = () => done(video.videoWidth > 0);
    video.onerror = () => done(false);
    video.src = url;
  });
}

function closeSource() { S.src = null; video.removeAttribute('src'); video.load(); renderAll(); }

function setSource(src) {
  S.src = src;
  S.in = 0; S.out = src.duration;
  S.view = { a: 0, b: src.duration };
  S.aspect = 'full'; S.crop = P.fullCrop(src.w, src.h);
  dropResult(); showView('source');
  S.stripView = null; $('strip').getContext('2d').clearRect(0, 0, 1e5, 1e5);
  renderAll(); drawStrip(); changed();
}

// ---- timeline ----
const xOf = (t) => ((t - S.view.a) / (S.view.b - S.view.a)) * 100;
const timeAt = (clientX) => { const r = $('timeline').getBoundingClientRect(); return S.view.a + ((clientX - r.left) / r.width) * (S.view.b - S.view.a); };

function setRange(a, b, moved) {
  [S.in, S.out] = P.clampRange(a, b, S.src.duration, moved);
  renderRange(); changed();
}
function seek(t) { video.currentTime = P.clamp(t, 0, Math.max(0, S.src.duration - 0.001)); }

function renderRange() {
  if (!S.src) return;
  const l = P.clamp(xOf(S.in), 0, 100), r = P.clamp(xOf(S.out), 0, 100);
  $('shadeL').style.width = l + '%'; $('shadeR').style.width = 100 - r + '%';
  const sel = $('sel');
  sel.style.left = l + '%'; sel.style.width = r - l + '%';
  sel.querySelector('.l').hidden = S.in < S.view.a; sel.querySelector('.r').hidden = S.out > S.view.b;
  sel.hidden = S.out < S.view.a || S.in > S.view.b;
  for (const [id, t] of [['inTime', S.in], ['outTime', S.out]]) if (document.activeElement !== $(id)) { $(id).value = P.formatTime(t); $(id).classList.remove('bad'); }
  $('clipLen').textContent = `${(S.out - S.in).toFixed(2)} s`;
  $('viewA').textContent = P.formatTime(S.view.a, 1); $('viewB').textContent = P.formatTime(S.view.b, 1);
  renderOverview(); placeStrip(); renderPlayhead();
}
const isZoomed = () => S.view.b - S.view.a < S.src.duration - 0.001;
function renderOverview() {
  const d = S.src.duration, pct = (t) => (t / d) * 100 + '%', { a, b } = S.view, zoomed = isZoomed(), x = d / (b - a);
  $('overview').classList.toggle('idle', !zoomed);
  $('ovSel').style.left = pct(S.in); $('ovSel').style.width = pct(S.out - S.in);
  $('ovView').style.left = pct(a); $('ovView').style.width = pct(b - a);
  $('zoomNote').textContent = zoomed ? `Zoom ${x < 10 ? x.toFixed(1) : Math.round(x)}× · right-drag to move` : '';
}
/** Until the thumbnails are drawn again, move and stretch the old ones to where they belong. */
function placeStrip() {
  const v = S.stripView, len = S.view.b - S.view.a;
  $('strip').style.transform = v ? `translateX(${((v.a - S.view.a) / len) * 100}%) scaleX(${(v.b - v.a) / len})` : '';
}
function renderPlayhead() {
  const x = xOf(video.currentTime);
  $('playhead').hidden = x < 0 || x > 100;
  $('playhead').style.left = x + '%';
  $('ovHead').style.left = (video.currentTime / S.src.duration) * 100 + '%';
  $('now').textContent = P.formatTime(video.currentTime);
}

function setView(a, b) {
  S.view = P.clampView(a, b, S.src.duration);
  renderRange(); drawStripSoon();
}

// Thumbnails come from a second, hidden <video>, so the preview is not disturbed.
const thumbs = document.createElement('video');
thumbs.muted = true; thumbs.preload = 'auto';
async function drawStrip() {
  if (!S.src) return;
  const token = {}; S.strip = token;
  const c = $('strip'), dpr = devicePixelRatio || 1, H = Math.round(c.clientHeight * dpr), W = Math.round(c.clientWidth * dpr);
  if (!W || !H) return;
  if (thumbs.src !== video.src) { thumbs.src = video.src; await new Promise((r) => { thumbs.onloadeddata = thumbs.onerror = r; }); }
  if (S.strip !== token) return;
  const old = S.stripView && c.width && new OffscreenCanvas(c.width, c.height), from = S.stripView;
  old?.getContext('2d').drawImage(c, 0, 0);
  c.width = W; c.height = H;
  const g = c.getContext('2d'), { a, b } = S.view, n = Math.max(1, Math.min(24, Math.ceil(W / (H * (S.src.w / S.src.h))))), w = W / n;
  if (old) g.drawImage(old, ((from.a - a) / (b - a)) * W, 0, ((from.b - from.a) / (b - a)) * W, H);
  S.stripView = { a, b }; placeStrip();
  for (let i = 0; i < n; i++) {
    const t = a + ((i + 0.5) / n) * (b - a);
    await new Promise((r) => { const id = setTimeout(r, 3000); thumbs.onseeked = () => { clearTimeout(id); r(); }; thumbs.currentTime = t; });
    if (S.strip !== token) return;
    const vw = thumbs.videoWidth, vh = thumbs.videoHeight, k = Math.max(w / vw, H / vh);
    g.drawImage(thumbs, (vw - w / k) / 2, (vh - H / k) / 2, w / k, H / k, i * w, 0, w + 1, H);
  }
}
const drawStripSoon = debounce(drawStrip, 200);

function drag(el, start, button = 0) {
  el.addEventListener('pointerdown', (e) => {
    if (e.button !== button || !S.src) return;
    const move = start(e);
    if (!move) return;
    e.preventDefault(); e.stopPropagation(); document.activeElement?.blur();
    el.setPointerCapture(e.pointerId);
    const stop = () => { el.removeEventListener('pointermove', move); el.removeEventListener('pointerup', stop); el.removeEventListener('pointercancel', stop); };
    el.addEventListener('pointermove', move); el.addEventListener('pointerup', stop); el.addEventListener('pointercancel', stop);
  });
}
for (const grip of document.querySelectorAll('.grip')) {
  drag(grip, () => {
    video.pause(); showView('source');
    return (e) => {
      const t = timeAt(e.clientX);
      if (grip.dataset.g === 'in') { setRange(t, S.out, 'out'); seek(S.in); }
      else { setRange(S.in, t, 'in'); seek(S.out - 0.5 / S.src.fps); }
    };
  });
}
drag($('timeline'), (e) => { showView('source'); seek(timeAt(e.clientX)); return (m) => seek(timeAt(m.clientX)); });
// Right-drag moves along a zoomed timeline; so does the box in the overview.
drag($('timeline'), (e) => {
  if (!isZoomed()) return null;
  const { a, b } = S.view, perPx = (b - a) / $('timeline').clientWidth;
  document.body.classList.add('panning');
  return (m) => { const d = (e.clientX - m.clientX) * perPx; setView(a + d, b + d); };
}, 2);
drag($('overview'), (e) => {
  const box = $('overview').getBoundingClientRect(), perPx = S.src.duration / box.width, len = S.view.b - S.view.a;
  if (e.target !== $('ovView')) { const t = (e.clientX - box.left) * perPx; setView(t - len / 2, t + len / 2); }
  const { a } = S.view;
  document.body.classList.add('panning');
  return (m) => { const d = (m.clientX - e.clientX) * perPx; setView(a + d, a + d + len); };
});
for (const type of ['pointerup', 'pointercancel']) addEventListener(type, () => document.body.classList.remove('panning'), true);
$('timeline').addEventListener('contextmenu', (e) => e.preventDefault());
$('timeline').addEventListener('wheel', (e) => {
  if (!S.src) return;
  e.preventDefault();
  const { a, b } = S.view, len = b - a;
  if (e.shiftKey || Math.abs(e.deltaX) > Math.abs(e.deltaY)) { const d = Math.sign(e.deltaX || e.deltaY) * len * 0.1; return setView(a + d, b + d); }
  const t = timeAt(e.clientX), k = e.deltaY > 0 ? 1.25 : 0.8;
  setView(t - (t - a) * k, t + (b - t) * k);
}, { passive: false });

function zoomToClip() { const pad = Math.max(0.25, (S.out - S.in) * 0.25); setView(S.in - pad, S.out + pad); }
function setIn() { const t = video.currentTime; setRange(t, S.out <= t ? S.src.duration : S.out, 'out'); }
function setOut() { const t = video.currentTime; setRange(S.in >= t ? 0 : S.in, t, 'in'); }
$('btnIn').onclick = setIn; $('btnOut').onclick = setOut;
$('btnZoomSel').onclick = zoomToClip;
$('btnZoomAll').onclick = () => setView(0, S.src.duration);
$('btnSelAll').onclick = () => { setRange(0, S.src.duration); setView(0, S.src.duration); };
for (const id of ['inTime', 'outTime']) {
  const el = $(id);
  el.oninput = () => el.classList.toggle('bad', P.parseTime(el.value) === null);
  el.onkeydown = (e) => { if (e.key === 'Enter') el.blur(); if (e.key === 'Escape') { el.value = P.formatTime(id === 'inTime' ? S.in : S.out); el.blur(); } };
  el.onfocus = () => el.select();
  el.onblur = () => {
    const t = P.parseTime(el.value), old = id === 'inTime' ? S.in : S.out;
    // Leaving the field untouched must not round the real value.
    if (S.src && t !== null && el.value !== P.formatTime(old)) { id === 'inTime' ? setRange(t, S.out, 'out') : setRange(S.in, t, 'in'); seek(id === 'inTime' ? S.in : S.out); }
    else renderRange();
  };
}

// ---- playback: always loops the selection ----
function togglePlay() {
  if (!S.src) return;
  if (!video.paused) return video.pause();
  showView('source');
  if (video.currentTime < S.in || video.currentTime >= S.out - 0.02) seek(S.in);
  video.play().catch((e) => toast(message(e), true));
}
$('btnPlay').onclick = togglePlay;
function tick() {
  if (video.paused) return;
  if (video.currentTime >= S.out || video.currentTime < S.in - 0.3) seek(S.in);
  renderPlayhead();
  requestAnimationFrame(tick);
}
video.addEventListener('play', () => { $('btnPlay').firstElementChild.className = 'ic ic-pause'; tick(); });
video.addEventListener('pause', () => { $('btnPlay').firstElementChild.className = 'ic ic-play'; });
video.addEventListener('ended', () => { if (S.src) { seek(S.in); video.play(); } });
video.addEventListener('seeked', () => { if (S.src) renderPlayhead(); });

// ---- area ----
function layoutFrame() {
  if (!S.src) return;
  const st = $('stage'), pad = 18, k = Math.min((st.clientWidth - pad * 2) / S.src.w, (st.clientHeight - pad * 2) / S.src.h);
  const f = $('frame').style, w = S.src.w * k, h = S.src.h * k;
  f.width = w + 'px'; f.height = h + 'px'; f.left = (st.clientWidth - w) / 2 + 'px'; f.top = (st.clientHeight - h) / 2 + 'px';
}
new ResizeObserver(() => { layoutFrame(); drawStripSoon(); }).observe($('stage'));

function renderCrop() {
  const { crop: c, src } = S, el = $('crop');
  el.style.left = (c.x / src.w) * 100 + '%'; el.style.top = (c.y / src.h) * 100 + '%';
  el.style.width = (c.w / src.w) * 100 + '%'; el.style.height = (c.h / src.h) * 100 + '%';
  el.classList.toggle('full', S.aspect === 'full');
  $('frame').classList.toggle('free', S.aspect === 'free');
  $('cropSize').textContent = `${c.w} × ${c.h}`;
  for (const b of $('aspectSeg').children) b.classList.toggle('on', b.dataset.a === S.aspect);
}
function setCrop(c) { S.crop = c; renderCrop(); renderWidths(); changed(); }
function setAspect(a) {
  const { w, h } = S.src, ratio = P.ASPECTS[a];
  showView('source');
  if (a === 'free' && S.aspect === 'full') S.crop = { x: Math.round(w * 0.15), y: Math.round(h * 0.15), w: Math.round(w * 0.7), h: Math.round(h * 0.7) };
  S.aspect = a;
  setCrop(a === 'full' ? P.fullCrop(w, h) : ratio ? P.aspectCrop(ratio, w, h, S.crop) : S.crop);
}
$('aspectSeg').onclick = (e) => { if (e.target.dataset.a) setAspect(e.target.dataset.a); };

const videoPoint = (e) => { const r = $('frame').getBoundingClientRect(); return [((e.clientX - r.left) / r.width) * S.src.w, ((e.clientY - r.top) / r.height) * S.src.h]; };
drag($('crop'), (e) => {
  const from = S.crop, [x0, y0] = videoPoint(e), handle = e.target.dataset.h;
  return (m) => {
    const [x, y] = videoPoint(m);
    setCrop(handle ? P.resizeCrop(from, handle, x, y, S.src.w, S.src.h, P.ASPECTS[S.aspect]) : P.moveCrop(from, x - x0, y - y0, S.src.w, S.src.h));
  };
});
drag($('frame'), (e) => { // free: draw a new rectangle; whole image: click plays
  if (S.aspect === 'full') { togglePlay(); return null; }
  if (S.aspect !== 'free') return null;
  const [x0, y0] = videoPoint(e);
  return (m) => {
    const [x, y] = videoPoint(m), px = P.clamp(x0, 0, S.src.w - 1), py = P.clamp(y0, 0, S.src.h - 1);
    if (Math.abs(x - x0) < 8 && Math.abs(y - y0) < 8) return;
    setCrop(P.resizeCrop({ x: Math.round(px), y: Math.round(py), w: 0, h: 0 }, (y < y0 ? 'n' : 's') + (x < x0 ? 'w' : 'e'), x, y, S.src.w, S.src.h));
  };
});

// ---- settings ----
function fillSelect(el, items, value) {
  el.replaceChildren(...items.map(([v, label]) => new Option(label, v)));
  const found = items.find(([v]) => Math.abs(v - value) < 0.01);
  el.value = String(found ? found[0] : items[0][0]);
}
function renderWidths() {
  const W = S.crop ? S.crop.w : Infinity, o = S.crop ? P.outSize(S.crop) : null;
  const list = (S.format === 'gif' ? [960, 800, 640, 480, 320] : [1920, 1280, 960, 720]).filter((w) => w < W);
  const want = S[S.format].width;
  fillSelect($('width'), [[0, o ? `Original (${o.w})` : 'Original'], ...list.map((w) => [w, `${w} px`])], want < W ? want : 0);
}
function renderSettings() {
  for (const b of $('formatSeg').children) b.classList.toggle('on', b.dataset.f === S.format);
  for (const el of document.querySelectorAll('[data-only]')) el.hidden = el.dataset.only !== S.format;
  renderWidths();
  const max = S.src ? S.src.fps + 0.5 : 1000, round = (f) => String(+f.toFixed(1));
  if (S.format === 'gif') {
    const list = P.GIF_FPS.filter((f) => f <= max), use = list.length ? list : [P.GIF_FPS.at(-1)];
    fillSelect($('fps'), use.map((f) => [f, `${round(f)} fps`]), use.find((f) => f <= S.gif.fps + 0.01) ?? use.at(-1));
  } else fillSelect($('fps'), [[0, S.src ? `Original (${round(S.src.fps)})` : 'Original'], ...[60, 30, 24].filter((f) => f < max - 1).map((f) => [f, `${f} fps`])], S.mp4.fps);
  $('colors').value = String(S.gif.colors); $('dither').value = S.gif.dither;
  $('audio').checked = S.mp4.audio && (!S.src || S.src.audio); $('audio').disabled = !!S.src && !S.src.audio;
  $('max').value = S.max; $('customMax').hidden = S.max !== 'custom'; $('maxMB').value = S.maxMB;
}
$('formatSeg').onclick = (e) => { if (e.target.dataset.f) { S.format = e.target.dataset.f; renderSettings(); changed(); } };
$('width').onchange = (e) => { S[S.format].width = +e.target.value; changed(); };
$('fps').onchange = (e) => { S[S.format].fps = +e.target.value; changed(); };
$('colors').onchange = (e) => { S.gif.colors = +e.target.value; changed(); };
$('dither').onchange = (e) => { S.gif.dither = e.target.value; changed(); };
$('audio').onchange = (e) => { S.mp4.audio = e.target.checked; changed(); };
$('max').onchange = (e) => { S.max = e.target.value; renderSettings(); changed(); if (S.max === 'custom') $('maxMB').select(); };
$('maxMB').oninput = (e) => { if (+e.target.value > 0) { S.maxMB = +e.target.value; changed(); } };

/** Call after anything that alters the output. */
function changed() {
  savePrefs();
  if (S.result && S.src && S.result.key !== jobKey()) dropResult();
  renderSummary();
  estimator?.abort(); estimator = null;
  estimateSoon();
}

// ---- estimate ----
let estimator = null, estimate = 0, estimateKey = '';
const estimateSoon = debounce(async () => {
  if (!S.src || S.busy || S.format !== 'gif') return;
  const key = jobKey(), ctl = new AbortController();
  estimator = ctl;
  try {
    const size = await estimateGif(makeIO(ctl.signal), job(), effective());
    if (ctl.signal.aborted) return;
    estimate = size; estimateKey = key;
  } catch { /* cancelled, or the export will show the real error */ }
  if (estimator === ctl) { estimator = null; renderSummary(); }
}, 450);

function renderSummary() {
  const est = $('estimate'), note = $('note');
  if (!S.src) { $('outInfo').textContent = est.textContent = ''; note.hidden = true; return; }
  const max = maxBytes(), s = effective(), o = P.outSize(S.crop, s.width), dur = S.out - S.in;
  let text = '', hint = '';
  if (S.result) {
    const r = S.result;
    $('outInfo').textContent = `${r.w} × ${r.h} · ${+r.fps.toFixed(1)} fps`;
    text = P.formatSize(r.size);
    if (r.w < o.w * 0.6 || (S.format === 'gif' && r.fps < Math.min(12, s.fps))) hint = `Reduced a lot to fit in ${P.formatSize(max)}. A shorter clip or a smaller area will look better.`;
  } else {
    $('outInfo').textContent = `${o.w} × ${o.h} · ${+(s.fps || S.src.fps).toFixed(1)} fps`;
    if (S.format === 'gif') {
      const known = estimateKey === jobKey();
      text = known ? (max && estimate > max ? `up to ${P.formatSize(max)}` : `about ${P.formatSize(estimate)}`) : 'estimating…';
      if (known && max && estimate > max * 6) hint = `At this quality it would be about ${P.formatSize(estimate)}. Shorten the clip or use MP4 for a good result.`;
      else if (dur > LOOSE_GIF && !(known && estimate < 10 * P.MB)) hint = `A ${Math.round(dur)} s GIF gets very big. Select a shorter part, or use MP4.`;
    } else if (max) text = `up to ${P.formatSize(max)}`;
  }
  est.textContent = text; note.textContent = hint; note.hidden = !hint;
}

// ---- result, preview, export ----
function dropResult() {
  if (!S.result) return;
  host.removeTemp(S.result.path).catch(() => {});
  S.result = null; $('result').replaceChildren(); $('viewSeg').hidden = true;
  showView('source');
}
function showView(v) {
  if (v === 'result' && !S.result) v = 'source';
  const res = v === 'result';
  $('result').hidden = !res; $('frame').hidden = res || !S.src;
  for (const b of $('viewSeg').children) b.classList.toggle('on', b.dataset.v === v);
  const clip = $('result').querySelector('video');
  if (res) { video.pause(); clip?.play().catch(() => {}); } else clip?.pause();
}
$('viewSeg').onclick = (e) => { if (e.target.dataset.v) showView(e.target.dataset.v); };

function setBusy(ctl) {
  S.busy = ctl;
  $('progress').hidden = $('btnCancel').hidden = !ctl;
  $('btnPreview').hidden = $('btnExport').hidden = !!ctl;
  $('bar').style.width = '0'; $('progressText').textContent = ctl ? 'Encoding' : '';
  for (const el of document.querySelectorAll('.panel .scroll, .editor, .crop')) el.inert = !!ctl;
}
$('btnCancel').onclick = () => S.busy?.abort();

/** Make the file with the current settings, or reuse it when nothing changed. null = cancelled or failed. */
async function makeResult() {
  const key = jobKey();
  if (S.result?.key === key) return S.result;
  dropResult(); estimator?.abort(); estimator = null;
  const ctl = new AbortController();
  setBusy(ctl);
  const out = tempPath(`result-${Date.now()}.${S.format}`);
  try {
    const r = await render(makeIO(ctl.signal), job(), effective(), maxBytes(), out, {
      onProgress: (f) => { $('bar').style.width = `${Math.round(f * 100)}%`; },
      onNote: (t) => { $('progressText').textContent = t; },
    });
    S.result = { key, ...r, url: await host.mediaUrl(r.path) };
    return S.result;
  } catch (e) {
    host.removeTemp(out).catch(() => {});
    if (e instanceof host.Cancelled || ctl.signal.aborted) toast('Cancelled.');
    else if (e instanceof TooBig) toast(`It does not fit in ${P.formatSize(maxBytes())} even at the lowest quality. Shorten it to about ${Math.max(0.1, e.seconds).toFixed(1)} s, or raise the limit.`, true);
    else toast('Encoding failed. ' + message(e), true);
    return null;
  } finally { setBusy(null); renderSummary(); if (!S.result) estimateSoon(); }
}

function mountResult() {
  const box = $('result'), r = S.result;
  if (!box.firstChild) {
    const el = document.createElement(r.path.endsWith('.gif') ? 'img' : 'video');
    if (el.tagName === 'VIDEO') { el.loop = true; el.controls = true; el.onerror = () => toast('This preview cannot be played here, but the file is fine.', true); }
    el.src = r.url;
    box.append(el);
  }
  $('viewSeg').hidden = false;
}
async function preview() {
  if (!S.src || S.busy) return;
  video.pause();
  if (await makeResult()) { mountResult(); showView('result'); }
}

const samePath = (a, b) => a.replace(/\//g, '\\').toLowerCase() === b.replace(/\//g, '\\').toLowerCase();
async function exportClip() {
  if (!S.src || S.busy) return;
  video.pause();
  const { path } = S.src, sep = path.includes('\\') ? '\\' : '/', ext = S.format;
  let to;
  try { to = await host.pickSave(P.dirName(path) + sep + P.exportName(path, S.in, ext), ext); } catch (e) { return toast(message(e), true); }
  if (!to) return;
  if (samePath(to, path)) return toast('Choose another name: that is the original video.', true);
  const r = await makeResult();
  if (!r) return;
  try { await host.copyFile(r.path, to); } catch (e) { return toast('Could not save. ' + message(e), true); }
  S.exports = [{ path: to, size: r.size }, ...S.exports.filter((x) => !samePath(x.path, to))].slice(0, 12);
  renderExports();
  mountResult();
  toast(`Saved · ${P.formatSize(r.size)}`);
}
function renderExports() {
  $('exportsCard').hidden = !S.exports.length;
  $('exports').replaceChildren(...S.exports.map((x) => {
    const row = document.createElement('div'), txt = document.createElement('div'), nm = document.createElement('div'), sz = document.createElement('div'), b = document.createElement('button');
    row.className = 'export'; txt.className = 'txt'; nm.className = 'nm'; sz.className = 'sz';
    nm.textContent = x.path.split(/[\\/]/).pop(); nm.title = x.path; sz.textContent = P.formatSize(x.size);
    b.textContent = 'Show'; b.title = 'Show in its folder';
    b.onclick = () => host.reveal(x.path).catch((e) => toast(message(e), true));
    txt.append(nm, sz); row.append(txt, b);
    return row;
  }));
}
$('btnPreview').onclick = preview; $('btnExport').onclick = exportClip;

// ---- whole page ----
function renderAll() {
  const on = !!S.src;
  $('empty').hidden = on; $('frame').hidden = !on;
  $('editor').classList.toggle('off', !on); $('panel').classList.toggle('off', !on);
  $('editor').inert = $('panel').inert = !on;
  $('fileName').textContent = on ? S.src.path.split(/[\\/]/).pop() : '';
  $('fileMeta').textContent = on ? `${S.src.w} × ${S.src.h} · ${+S.src.fps.toFixed(2)} fps · ${P.formatTime(S.src.duration, 0)}` : '';
  if (on) { layoutFrame(); renderCrop(); renderRange(); }
  renderSettings(); renderSummary();
}
const browse = async () => { try { openVideo(await host.pickVideo()); } catch (e) { toast(message(e), true); } };
$('btnOpen').onclick = browse;
$('dropCard').onclick = (e) => { e.preventDefault(); browse(); };
host.onDrop((show) => $('dropOverlay').classList.toggle('show', show), openVideo);

addEventListener('keydown', (e) => {
  const key = e.key.toLowerCase();
  if (e.ctrlKey && 'oepa'.includes(key) && key.length === 1) {
    if (key === 'a' && e.target.tagName === 'INPUT') return;
    e.preventDefault();
    if (key === 'o') browse(); else if (!S.src || S.busy) return;
    else if (key === 'e') exportClip(); else if (key === 'p') preview(); else $('btnSelAll').click();
    return;
  }
  if (!S.src || S.busy || e.ctrlKey || e.altKey || /INPUT|SELECT/.test(e.target.tagName) && e.target.type !== 'checkbox') return;
  const step = e.shiftKey ? 1 : 1 / S.src.fps;
  const act = { ' ': togglePlay, i: setIn, o: setOut, z: zoomToClip,
    arrowleft: () => { video.pause(); seek(video.currentTime - step); }, arrowright: () => { video.pause(); seek(video.currentTime + step); },
    home: () => seek(S.in), end: () => seek(S.out - 0.5 / S.src.fps) }[key];
  if (act) { e.preventDefault(); act(); }
});
addEventListener('contextmenu', (e) => { if (host.IS_TAURI && e.target.tagName !== 'INPUT') e.preventDefault(); });

loadPrefs(); renderAll();
if (!host.IS_TAURI) {
  window.__clipforge = { S, openVideo };
  const open = new URLSearchParams(location.search).get('open');
  if (open) openVideo(open);
}
