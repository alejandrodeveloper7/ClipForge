// UI state (S) and DOM. Planning lives in plan.js, encoding in encoder.js, the platform in host.js.
import * as P from './plan.js';
import { estimateGif, render, TooBig } from './encoder.js';
import * as host from './host.js';
import { base, onBaseChange, say } from './setup.js';
import { wireBase } from './common/dialog.js';

const $ = (id) => document.getElementById(id);
const video = $('video');
const PREFS_KEY = 'clipforge.prefs';
const LOOSE_GIF = 30; // seconds; longer GIFs get a hint

const S = {
  src: null,            // {path, w, h, fps, duration, audio, codec}
  parts: [], cur: 0,    // selections that make the clip, [[start, end], ...], and the one being edited
  view: { a: 0, b: 0 }, // part of the video the timeline shows
  aspect: 'full', crop: null,
  format: 'gif',
  gif: { width: 480, fps: 20, colors: 256, dither: 'smooth' },
  mp4: { width: 0, fps: 0, audio: true, enlarge: false },
  net: '',              // place in P.NETWORKS the settings are for
  logo: { on: false, path: '', corner: 'br', size: 'medium', opacity: 1 },
  logoImg: null,        // {path, w, h, url} once it loads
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
    Object.assign(S.gif, p.gif); Object.assign(S.mp4, p.mp4); Object.assign(S.logo, p.logo);
    if (P.NETWORKS[p.net]) S.net = p.net;
    if (p.max) S.max = p.max;
    if (p.maxMB > 0) S.maxMB = p.maxMB;
  } catch { /* first run or damaged prefs: defaults */ }
}
function savePrefs() {
  const { format, gif, mp4, max, maxMB, net, logo } = S;
  localStorage.setItem(PREFS_KEY, JSON.stringify({ format, gif, mp4, max, maxMB, net, logo }));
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
const logo = () => {
  if (!S.logo.on || !S.logoImg) return null;
  const { corner, size, opacity } = S.logo, { path, w, h } = S.logoImg;
  return { path, w, h, corner, size, opacity };
};
const job = () => ({ path: S.src.path, w: S.src.w, h: S.src.h, fps: S.src.fps, audio: S.src.audio, parts: S.parts, crop: S.crop, logo: logo() });
const jobKey = () => JSON.stringify([job(), effective(), maxBytes()]);

// ---- open ----
let openSerial = 0;
async function openVideo(path) {
  if (!path) return;
  if (S.busy) return toast(say('waitExport'), true);
  const mine = ++openSerial;
  loading(say('opening'));
  let replaced = false; // the <video> no longer shows the previous file
  try {
    if (!S.tmp) S.tmp = await host.tempDir();
    const info = P.parseProbe(await host.ffmpeg(P.probeArgs(path), { anyExit: true }));
    if (!info) throw new Error(say('noVideo'));
    const url = await host.mediaUrl(path);
    replaced = true;
    if (!(await playable(url))) {
      if (mine !== openSerial) return;
      loading(say('preparing'));
      const copy = tempPath(`proxy-${mine}.webm`);
      await host.ffmpeg(P.proxyArgs(path, info.h, copy), {
        duration: info.duration, onProgress: (f) => { if (mine === openSerial) loading(`${say('preparing')} ${Math.round(f * 100)} %`); },
      });
      if (mine !== openSerial) return;
      if (!(await playable(await host.mediaUrl(copy)))) throw new Error(say('noPreview'));
    }
    if (mine !== openSerial) return;
    if (!(info.duration > 0)) info.duration = video.duration;
    if (!Number.isFinite(info.duration) || info.duration <= 0) throw new Error(say('noLength'));
    setSource({ path, ...info });
  } catch (e) {
    if (mine === openSerial) { toast(say('openFailed', message(e)), true); if (S.src && replaced) closeSource(); }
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
  S.parts = [[0, src.duration]]; S.cur = 0;
  S.view = { a: 0, b: src.duration };
  S.aspect = 'full'; S.crop = P.fullCrop(src.w, src.h);
  if (S.net) useNetwork(S.net);
  dropResult(); showView('source');
  S.stripView = null; $('strip').getContext('2d').clearRect(0, 0, 1e5, 1e5);
  renderAll(); drawStrip(); changed();
}

// ---- timeline ----
const xOf = (t) => ((t - S.view.a) / (S.view.b - S.view.a)) * 100;
const timeAt = (clientX) => { const r = $('timeline').getBoundingClientRect(); return S.view.a + ((clientX - r.left) / r.width) * (S.view.b - S.view.a); };

const cur = () => S.parts[S.cur];
/** Change the part being edited. It cannot run into the ones next to it. */
function setRange(a, b, moved) {
  S.parts = S.parts.with(S.cur, P.clampRange(a, b, ...P.partBounds(S.parts, S.cur, S.src.duration), moved));
  renderRange(); changed();
}
function setParts(parts, current) { S.parts = parts; S.cur = current; renderRange(); changed(); }
function pickPart(i) { if (i >= 0 && i !== S.cur) { S.cur = i; renderRange(); } }
function addPart() {
  const t = video.currentTime;
  if (S.parts.length >= P.MAX_PARTS) return toast(say('maxParts', P.MAX_PARTS), true);
  const r = P.addPart(S.parts, t, S.src.duration);
  if (!r) return toast(say('allSelected'), true);
  showView('source');
  setParts(r.parts, r.index);
  if (P.partAt([cur()], t) < 0) seek(cur()[0]);
  if (cur()[0] < S.view.a || cur()[1] > S.view.b) setView(Math.min(S.view.a, cur()[0]), Math.max(S.view.b, cur()[1]));
}
function removePart(i = S.cur) {
  if (S.parts.length < 2) return;
  setParts(S.parts.toSpliced(i, 1), Math.max(0, Math.min(S.cur > i ? S.cur - 1 : S.cur, S.parts.length - 2)));
}
function seek(t) { video.currentTime = P.clamp(t, 0, Math.max(0, S.src.duration - 0.001)); }

function renderRange() {
  if (!S.src) return;
  const n = S.parts.length, shades = $('shades').children, sels = $('sels').children;
  if (sels.length !== n) buildParts(n);
  let from = 0;
  S.parts.forEach(([a, b], i) => {
    const l = P.clamp(xOf(a), 0, 100), r = P.clamp(xOf(b), 0, 100), sel = sels[i];
    shades[i].style.left = from + '%'; shades[i].style.width = l - from + '%'; from = r;
    sel.style.left = l + '%'; sel.style.width = r - l + '%';
    sel.querySelector('.l').hidden = a < S.view.a; sel.querySelector('.r').hidden = b > S.view.b;
    sel.hidden = b < S.view.a || a > S.view.b;
    sel.classList.toggle('on', i === S.cur);
  });
  shades[n].style.left = from + '%'; shades[n].style.width = 100 - from + '%';
  $('sels').classList.toggle('many', n > 1);
  for (const [id, t] of [['inTime', cur()[0]], ['outTime', cur()[1]]]) if (document.activeElement !== $(id)) { $(id).value = P.formatTime(t); $(id).classList.remove('bad'); }
  $('clipLen').textContent = `${n > 1 ? `${say('parts', n)} · ` : ''}${P.clipLength(S.parts).toFixed(2)} s`;
  $('viewA').textContent = P.formatTime(S.view.a, 1); $('viewB').textContent = P.formatTime(S.view.b, 1);
  renderOverview(); placeStrip(); renderPlayhead();
}
const isZoomed = () => S.view.b - S.view.a < S.src.duration - 0.001;
function renderOverview() {
  const d = S.src.duration, pct = (t) => (t / d) * 100 + '%', { a, b } = S.view, zoomed = isZoomed(), x = d / (b - a);
  $('overview').classList.toggle('idle', !zoomed);
  S.parts.forEach(([p, q], i) => { const el = $('ovParts').children[i].style; el.left = pct(p); el.width = pct(q - p); });
  $('ovView').style.left = pct(a); $('ovView').style.width = pct(b - a);
  $('zoomNote').textContent = zoomed ? say('zoomNote', x < 10 ? x.toFixed(1) : Math.round(x)) : '';
}
/** Until the thumbnails are drawn again, move and stretch the old ones to where they belong. */
function placeStrip() {
  const v = S.stripView, len = S.view.b - S.view.a;
  $('strip').style.transform = v ? `translateX(${((v.a - S.view.a) / len) * 100}%) scaleX(${(v.b - v.a) / len})` : '';
}
/** One box and one shade per part. Only when their number changes, so that a drag keeps its element. */
function buildParts(n) {
  const make = (tag, cls) => Object.assign(document.createElement(tag), { className: cls });
  $('shades').replaceChildren(...Array.from({ length: n + 1 }, () => make('div', 'shade')));
  $('ovParts').replaceChildren(...Array.from({ length: n }, () => make('i', 'ov-sel')));
  $('sels').replaceChildren(...Array.from({ length: n }, (_, i) => {
    const sel = make('div', 'sel'), l = make('i', 'grip l'), r = make('i', 'grip r'), x = make('button', 'part-x');
    x.title = say('removePart'); x.textContent = '×';
    x.onpointerdown = (e) => { if (e.button === 0) e.stopPropagation(); };
    x.onclick = () => removePart(i);
    drag(l, () => dragEdge(i, 'in')); drag(r, () => dragEdge(i, 'out'));
    sel.append(l, r, x);
    return sel;
  }));
}
function dragEdge(i, edge) {
  video.pause(); showView('source'); pickPart(i);
  return (e) => {
    const t = timeAt(e.clientX);
    if (edge === 'in') { setRange(t, cur()[1], 'out'); seek(cur()[0]); }
    else { setRange(cur()[0], t, 'in'); seek(cur()[1] - 0.5 / S.src.fps); }
  };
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
drag($('timeline'), (e) => {
  showView('source');
  const t = timeAt(e.clientX);
  if (e.shiftKey) return drawPart(t);
  pickPart(P.partAt(S.parts, t)); seek(t);
  return (m) => seek(timeAt(m.clientX));
});
/** Shift-drag draws a new part. When the whole video is selected, it replaces that selection. */
function drawPart(t0) {
  const [a, b] = cur(), whole = S.parts.length === 1 && b - a > S.src.duration - 0.001;
  let index = -1;
  if (!whole && (P.partAt(S.parts, t0) >= 0 || S.parts.length >= P.MAX_PARTS)) return null;
  video.pause();
  return (m) => {
    const t = timeAt(m.clientX);
    if (index < 0) {
      if (Math.abs(t - t0) < P.MIN_CLIP) return;
      if (whole) { index = 0; setParts([[t0, t0]], 0); }
      else { index = S.parts.filter(([, end]) => end <= t0).length; setParts(S.parts.toSpliced(index, 0, [t0, t0]), index); }
    }
    if (t < t0) { setRange(t, t0, 'out'); seek(cur()[0]); } else { setRange(t0, t, 'in'); seek(cur()[1] - 0.5 / S.src.fps); }
  };
}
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

function zoomToClip() { const a = S.parts[0][0], b = S.parts.at(-1)[1], pad = Math.max(0.25, (b - a) * 0.25); setView(a - pad, b + pad); }
function setIn() {
  const t = video.currentTime;
  pickPart(P.partFor(S.parts, S.cur, t, 'in', S.src.duration));
  const [, b] = cur(); setRange(t, b <= t ? P.partBounds(S.parts, S.cur, S.src.duration)[1] : b, 'out');
}
function setOut() {
  const t = video.currentTime;
  pickPart(P.partFor(S.parts, S.cur, t, 'out', S.src.duration));
  const [a] = cur(); setRange(a >= t ? P.partBounds(S.parts, S.cur, S.src.duration)[0] : a, t, 'in');
}
$('btnAdd').onclick = addPart;
$('btnIn').onclick = setIn; $('btnOut').onclick = setOut;
$('btnZoomSel').onclick = zoomToClip;
$('btnZoomAll').onclick = () => setView(0, S.src.duration);
$('btnSelAll').onclick = () => { setParts([[0, S.src.duration]], 0); setView(0, S.src.duration); };
for (const id of ['inTime', 'outTime']) {
  const el = $(id), edge = id === 'inTime' ? 0 : 1;
  el.oninput = () => el.classList.toggle('bad', P.parseTime(el.value) === null);
  el.onkeydown = (e) => { if (e.key === 'Enter') el.blur(); if (e.key === 'Escape') { el.value = P.formatTime(cur()[edge]); el.blur(); } };
  el.onfocus = () => el.select();
  el.onblur = () => {
    if (!S.src) return;
    const t = P.parseTime(el.value), old = cur()[edge];
    // Leaving the field untouched must not round the real value.
    if (t !== null && el.value !== P.formatTime(old)) { edge ? setRange(cur()[0], t, 'in') : setRange(t, cur()[1], 'out'); seek(cur()[edge]); }
    else renderRange();
  };
}

// ---- playback: always loops the parts, one after another ----
function togglePlay() {
  if (!S.src) return;
  if (!video.paused) return video.pause();
  showView('source');
  const to = P.nextPlay(S.parts, video.currentTime + 0.02);
  if (to !== null) seek(to);
  video.play().catch((e) => toast(message(e), true));
}
$('btnPlay').onclick = togglePlay;
function tick() {
  if (video.paused) return;
  const to = video.seeking ? null : P.nextPlay(S.parts, video.currentTime);
  if (to !== null) seek(to);
  renderPlayhead();
  requestAnimationFrame(tick);
}
video.addEventListener('play', () => { $('btnPlay').firstElementChild.className = 'ic ic-pause'; tick(); });
video.addEventListener('pause', () => { $('btnPlay').firstElementChild.className = 'ic ic-play'; });
video.addEventListener('ended', () => { if (S.src) { seek(S.parts[0][0]); video.play(); } });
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
  renderMark();
  for (const b of $('aspectSeg').children) b.classList.toggle('on', b.dataset.a === S.aspect);
}
function setCrop(c) { S.crop = c; fitNetwork(); renderCrop(); renderWidths(); changed(); }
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

// ---- logo ----
function renderLogo() {
  const { on, path, corner, size, opacity } = S.logo;
  $('logoOn').checked = on; $('logoRows').hidden = !on;
  $('logoName').textContent = path ? path.split(/[\\/]/).pop() : say('noImage'); $('logoName').title = path;
  $('logoCorner').value = corner; $('logoSize').value = size; $('logoOpacity').value = String(opacity);
  renderMark();
}
/** The logo over the video, where the export will have it. */
function renderMark() {
  const el = $('mark'), l = logo();
  el.hidden = !l || !S.crop;
  if (el.hidden) return;
  const o = P.outSize(S.crop), r = P.logoRect(l, o);
  if (el.src !== S.logoImg.url) el.src = S.logoImg.url;
  Object.assign(el.style, { left: (r.x / o.w) * 100 + '%', top: (r.y / o.h) * 100 + '%', width: (r.w / o.w) * 100 + '%', height: (r.h / o.h) * 100 + '%', opacity: l.opacity });
}
/** Load the image. `quiet` = at start, when the file of last time may be gone. */
async function loadLogo(path, quiet = false) {
  try {
    const img = new Image();
    img.src = await host.mediaUrl(path);
    await img.decode();
    S.logoImg = { path, w: img.naturalWidth, h: img.naturalHeight, url: img.src };
    S.logo.path = path; if (!quiet) S.logo.on = true;
  } catch {
    if (quiet) { S.logo.on = false; S.logo.path = ''; } else toast(say('badImage'), true);
  }
  renderLogo(); changed();
}
async function browseLogo() {
  try { const p = await host.pickImage(kinds()); if (p) await loadLogo(p); } catch (e) { toast(message(e), true); }
  renderLogo();
}
$('logoOn').onchange = (e) => {
  if (e.target.checked && !S.logoImg) { e.target.checked = false; browseLogo(); return; }
  S.logo.on = e.target.checked; renderLogo(); changed();
};
$('btnLogo').onclick = browseLogo;
$('logoCorner').onchange = (e) => { S.logo.corner = e.target.value; renderLogo(); changed(); };
$('logoSize').onchange = (e) => { S.logo.size = e.target.value; renderLogo(); changed(); };
$('logoOpacity').onchange = (e) => { S.logo.opacity = +e.target.value; renderLogo(); changed(); };

// ---- places to share ----
/** Settings for a place. '' = none in particular: keeps the values, stops enlarging. */
function useNetwork(id) {
  const n = P.NETWORKS[id];
  S.net = id;
  if (n && !n[S.format]) S.format = n.gif ? 'gif' : 'mp4';
  if (n?.aspect && S.src && S.aspect !== n.aspect) setAspect(n.aspect);
  fitNetwork(); applyMax();
}
/** Width for the place after a change of area or format. */
function fitNetwork() {
  if (!S.crop) return;
  const set = S.net && P.networkSettings(S.net, S.format, S.crop, S[S.format].width);
  S.mp4.enlarge = !!set?.enlarge;
  if (set && set.width !== undefined) S[S.format].width = set.width;
}
function applyMax() {
  const max = P.NETWORKS[S.net]?.[S.format]?.max ?? (S.net ? 0 : null);
  if (max === null) return;
  S.max = [...$('max').options].some((o) => o.value === String(max)) ? String(max) : 'custom';
  if (S.max === 'custom') S.maxMB = max;
}
const fillNetworks = () => $('net').replaceChildren(new Option(say('anywhere'), ''), ...Object.entries(P.NETWORKS).map(([id, n]) => new Option(say(n.name), id)));
$('net').onchange = (e) => { useNetwork(e.target.value); renderSettings(); changed(); };
/** A value set by hand: the settings are no longer the ones of the place. */
const leaveNetwork = () => { S.net = ''; fitNetwork(); };

// ---- settings ----
function fillSelect(el, items, value) {
  el.replaceChildren(...items.map(([v, label]) => new Option(label, v)));
  const found = items.find(([v]) => Math.abs(v - value) < 0.01);
  el.value = String(found ? found[0] : items[0][0]);
}
function renderWidths() {
  const W = S.crop ? S.crop.w : Infinity, o = S.crop ? P.outSize(S.crop) : null;
  const list = (S.format === 'gif' ? [960, 800, 640, 480, 320] : [1920, 1280, 960, 720]).filter((w) => w < W);
  const want = S[S.format].width, larger = S.format === 'mp4' && S.mp4.enlarge && want > W;
  if (want && want < W && !list.includes(want)) { list.push(want); list.sort((a, b) => b - a); }
  fillSelect($('width'), [...(larger ? [[want, say('enlarged', want)]] : []), [0, o ? `${say('original')} (${o.w})` : say('original')], ...list.map((w) => [w, `${w} px`])], larger || want < W ? want : 0);
}
function renderSettings() {
  for (const b of $('formatSeg').children) b.classList.toggle('on', b.dataset.f === S.format);
  for (const el of document.querySelectorAll('[data-only]')) el.hidden = el.dataset.only !== S.format;
  renderWidths();
  const max = S.src ? S.src.fps + 0.5 : 1000, round = (f) => String(+f.toFixed(1));
  if (S.format === 'gif') {
    const list = P.GIF_FPS.filter((f) => f <= max), use = list.length ? list : [P.GIF_FPS.at(-1)];
    fillSelect($('fps'), use.map((f) => [f, `${round(f)} fps`]), use.find((f) => f <= S.gif.fps + 0.01) ?? use.at(-1));
  } else fillSelect($('fps'), [[0, S.src ? `${say('original')} (${round(S.src.fps)})` : say('original')], ...[60, 30, 24].filter((f) => f < max - 1).map((f) => [f, `${f} fps`])], S.mp4.fps);
  $('colors').value = String(S.gif.colors); $('dither').value = S.gif.dither;
  $('audio').checked = S.mp4.audio && (!S.src || S.src.audio); $('audio').disabled = !!S.src && !S.src.audio;
  $('max').value = S.max; $('customMax').hidden = S.max !== 'custom'; $('maxMB').value = S.maxMB;
  $('net').value = S.net; $('netNote').textContent = P.networkLimits(S.net, S.format, say); $('netNote').hidden = !S.net;
}
$('formatSeg').onclick = (e) => { if (!e.target.dataset.f) return;
  S.format = e.target.dataset.f;
  if (S.net && !P.NETWORKS[S.net][S.format]) leaveNetwork(); else if (S.net) useNetwork(S.net);
  renderSettings(); changed(); };
$('width').onchange = (e) => { S[S.format].width = +e.target.value; if (P.networkSettings(S.net, S.format, S.crop, +e.target.value)?.width !== undefined) leaveNetwork(); renderSettings(); changed(); };
$('fps').onchange = (e) => { S[S.format].fps = +e.target.value; changed(); };
$('colors').onchange = (e) => { S.gif.colors = +e.target.value; changed(); };
$('dither').onchange = (e) => { S.gif.dither = e.target.value; changed(); };
$('audio').onchange = (e) => { S.mp4.audio = e.target.checked; changed(); };
$('max').onchange = (e) => { S.max = e.target.value; leaveNetwork(); renderSettings(); changed(); if (S.max === 'custom') $('maxMB').select(); };
$('maxMB').oninput = (e) => { if (+e.target.value > 0) { S.maxMB = +e.target.value; if (S.net) { leaveNetwork(); $('net').value = ''; $('netNote').hidden = true; renderWidths(); } changed(); } };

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
  const max = maxBytes(), s = effective(), o = P.outSize(S.crop, s.width, s.enlarge), dur = P.clipLength(S.parts);
  let text = '', hint = '';
  if (S.result) {
    const r = S.result;
    $('outInfo').textContent = `${r.w} × ${r.h} · ${+r.fps.toFixed(1)} fps`;
    text = P.formatSize(r.size);
    if (r.w < o.w * 0.6 || (S.format === 'gif' && r.fps < Math.min(12, s.fps))) hint = say('reduced', P.formatSize(max));
  } else {
    $('outInfo').textContent = `${o.w} × ${o.h} · ${+(s.fps || S.src.fps).toFixed(1)} fps`;
    if (S.format === 'gif') {
      const known = estimateKey === jobKey();
      text = known ? (max && estimate > max ? say('upTo', P.formatSize(max)) : say('about', P.formatSize(estimate))) : say('estimating');
      if (known && max && estimate > max * 6) hint = say('wouldBe', P.formatSize(estimate));
      else if (dur > LOOSE_GIF && !(known && estimate < 10 * P.MB)) hint = say('longGif', Math.round(dur));
    } else if (max && max < dur * 2.5 * P.MB) text = say('upTo', P.formatSize(max)); // 20 Mbit/s: a larger limit says nothing
  }
  hint = P.networkTooLong(S.net, S.format, dur, s.fps || S.src.fps, say) || hint;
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
  $('bar').style.width = '0'; $('progressText').textContent = ctl ? say('encoding') : '';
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
      onNote: (...note) => { $('progressText').textContent = say(...note); },
    });
    S.result = { key, ...r, url: await host.mediaUrl(r.path) };
    return S.result;
  } catch (e) {
    host.removeTemp(out).catch(() => {});
    if (e instanceof host.Cancelled || ctl.signal.aborted) toast(say('cancelled'));
    else if (e instanceof TooBig) toast(say('tooBig', P.formatSize(maxBytes()), Math.max(0.1, e.seconds).toFixed(1)), true);
    else toast(say('encodeFailed', message(e)), true);
    return null;
  } finally { setBusy(null); renderSummary(); if (!S.result) estimateSoon(); }
}

function mountResult() {
  const box = $('result'), r = S.result;
  if (!box.firstChild) {
    const el = document.createElement(r.path.endsWith('.gif') ? 'img' : 'video');
    if (el.tagName === 'VIDEO') { el.loop = true; el.controls = true; el.onerror = () => toast(say('notHere'), true); }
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
  try { to = await host.pickSave(P.dirName(path) + sep + P.exportName(path, S.parts[0][0], ext), ext); } catch (e) { return toast(message(e), true); }
  if (!to) return;
  if (samePath(to, path)) return toast(say('isOriginal'), true);
  const r = await makeResult();
  if (!r) return;
  try { await host.copyFile(r.path, to); } catch (e) { return toast(say('saveFailed', message(e)), true); }
  S.exports = [{ path: to, size: r.size }, ...S.exports.filter((x) => !samePath(x.path, to))].slice(0, 12);
  renderExports();
  mountResult();
  toast(say('saved', P.formatSize(r.size)));
}
function renderExports() {
  $('exportsCard').hidden = !S.exports.length;
  $('exports').replaceChildren(...S.exports.map((x) => {
    const row = document.createElement('div'), txt = document.createElement('div'), nm = document.createElement('div'), sz = document.createElement('div'), b = document.createElement('button');
    row.className = 'export'; txt.className = 'txt'; nm.className = 'nm'; sz.className = 'sz';
    nm.textContent = x.path.split(/[\\/]/).pop(); nm.title = x.path; sz.textContent = P.formatSize(x.size);
    b.textContent = say('show'); b.title = say('showTip');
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
  renderSettings(); renderLogo(); renderSummary();
}
const kinds = () => ({ videos: say('videos'), images: say('images'), allFiles: say('allFiles') });
const browse = async () => { try { openVideo(await host.pickVideo(kinds())); } catch (e) { toast(message(e), true); } };
$('btnOpen').onclick = browse;
$('dropCard').onclick = (e) => { e.preventDefault(); browse(); };
host.onDrop((show) => $('dropOverlay').classList.toggle('show', show), (path) => (host.IMAGE_EXTS.includes(path.split('.').pop().toLowerCase()) ? loadLogo(path) : openVideo(path)));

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
  const act = { ' ': togglePlay, i: setIn, o: setOut, n: addPart, delete: () => removePart(), z: zoomToClip,
    arrowleft: () => { video.pause(); seek(video.currentTime - step); }, arrowright: () => { video.pause(); seek(video.currentTime + step); },
    home: () => seek(S.parts[0][0]), end: () => seek(S.parts.at(-1)[1] - 0.5 / S.src.fps) }[key];
  if (act) { e.preventDefault(); act(); }
});
addEventListener('contextmenu', (e) => { if (host.IS_TAURI && e.target.tagName !== 'INPUT') e.preventDefault(); });

/** Every text on screen, at start and after changing the language. */
function renderTexts() {
  base.localize(); fillNetworks(); renderAll(); renderExports();
  for (const x of document.querySelectorAll('.part-x')) x.title = say('removePart');
}
const refreshBase = wireBase(base, { settings: $('btnSettings'), update: $('btnUpdate'), failed: (msg) => toast(msg, true) });
onBaseChange((name) => { if (name === 'lang') renderTexts(); refreshBase(); });

loadPrefs(); renderTexts();
if (S.logo.path) loadLogo(S.logo.path, true);
if (!host.IS_TAURI) {
  window.__clipforge = { S, openVideo, loadLogo };
  const open = new URLSearchParams(location.search).get('open');
  if (open) openVideo(open);
}
