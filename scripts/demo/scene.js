// Original side-scroller drawn on a canvas, only to make the README images. scene(g, t) paints second t at 1280 x 720.
const W = 1280, H = 720, GROUND = 566, SPEED = 300, HERO = 560;
const rnd = (n) => { const x = Math.sin(n * 127.1 + 11.7) * 43758.5453; return x - Math.floor(x); };
const mix = (a, b, k) => a.map((v, i) => Math.round(v + (b[i] - v) * k));
const css = (c, a = 1) => `rgba(${c[0]},${c[1]},${c[2]},${a})`;

// sky top, sky bottom, far hills, near hills, trees, grass, soil
const MOODS = [
  [[73, 156, 214], [205, 236, 226], [126, 184, 196], [84, 154, 146], [38, 104, 96], [104, 190, 98], [92, 66, 74]],
  [[92, 70, 146], [255, 170, 108], [176, 104, 142], [118, 70, 120], [66, 42, 88], [206, 124, 82], [74, 46, 72]],
  [[17, 22, 58], [72, 78, 150], [50, 58, 118], [34, 42, 92], [20, 26, 62], [58, 112, 134], [32, 32, 66]],
];
function mood(t) {
  const p = Math.min(1.999, Math.max(0, t / 12)), i = Math.floor(p), k = Math.min(1, Math.max(0, (p - i - 0.25) / 0.5));
  return MOODS[i].map((c, j) => mix(c, MOODS[i + 1][j], k));
}
const JUMP = 0.86, EVERY = 2.2; // the hero jumps a slime every EVERY seconds
const jumpAt = (t) => { const p = (((t - 0.6) % EVERY) + EVERY) % EVERY; return p < JUMP ? p / JUMP : -1; };
const height = (t) => { const k = jumpAt(t); return k < 0 ? 0 : 4 * k * (1 - k) * 190; };

function hills(g, t, speed, base, amp, color, seed) {
  g.fillStyle = color; g.beginPath(); g.moveTo(0, H);
  for (let x = 0; x <= W; x += 8) {
    const u = (x + t * speed) / 260 + seed;
    g.lineTo(x, base - amp * (0.5 + 0.3 * Math.sin(u) + 0.2 * Math.sin(u * 2.3 + seed)));
  }
  g.lineTo(W, H); g.fill();
}
function trees(g, t, color) {
  g.fillStyle = color;
  const gap = 150, off = t * 150, first = Math.floor(off / gap) - 1;
  for (let i = first; i < first + W / gap + 3; i++) {
    const x = i * gap - off + rnd(i) * 80, s = 0.7 + rnd(i + 50) * 0.7, y = GROUND + 6;
    g.fillRect(x - 6 * s, y - 60 * s, 12 * s, 60 * s);
    for (let k = 0; k < 3; k++) { const yy = y - (40 + k * 44) * s, w = (62 - k * 15) * s; g.beginPath(); g.moveTo(x - w, yy); g.lineTo(x, yy - 74 * s); g.lineTo(x + w, yy); g.fill(); }
  }
}
function coin(g, x, y, t) {
  const w = Math.abs(Math.cos(t * 4 + x * 0.004)) * 15 + 3;
  g.fillStyle = '#e8932c'; g.beginPath(); g.ellipse(x, y, w + 2, 18, 0, 0, 7); g.fill();
  g.fillStyle = '#ffd75e'; g.beginPath(); g.ellipse(x, y, w, 15, 0, 0, 7); g.fill();
}
function slime(g, x, t) {
  const s = Math.sin(t * 7) * 0.12, w = 38 * (1 + s), h = 44 * (1 - s);
  g.fillStyle = '#d65cbe'; g.beginPath(); g.moveTo(x - w, GROUND); g.bezierCurveTo(x - w, GROUND - h * 1.35, x + w, GROUND - h * 1.35, x + w, GROUND); g.fill();
  g.fillStyle = 'rgba(255,255,255,.35)'; g.beginPath(); g.ellipse(x - w * 0.4, GROUND - h * 0.72, 8, 5, -0.6, 0, 7); g.fill();
  g.fillStyle = '#2a1333'; for (const d of [-13, 7]) { g.beginPath(); g.ellipse(x + d, GROUND - h * 0.45, 4, 6, 0, 0, 7); g.fill(); }
}
function hero(g, t) {
  const air = jumpAt(t) >= 0, y = GROUND - height(t), run = t * 15;
  g.save(); g.translate(HERO, y);
  g.fillStyle = 'rgba(0,0,0,.22)'; g.beginPath(); g.ellipse(0, height(t) + 5, 38 * (1 - height(t) / 420), 7, 0, 0, 7); g.fill();
  g.strokeStyle = '#ff5d5d'; g.lineWidth = 13; g.lineCap = 'round'; g.beginPath(); g.moveTo(-14, -64);
  for (let i = 1; i <= 7; i++) g.lineTo(-14 - i * 11, -64 + Math.sin(t * 13 - i * 0.8) * i * 1.7 + (air ? i * 2.2 : 0)); g.stroke();
  g.strokeStyle = '#2b3158'; g.lineWidth = 13;
  for (const p of [0, Math.PI]) {
    const a = air ? (p ? 0.9 : -0.5) : Math.sin(run + p) * 0.85;
    g.beginPath(); g.moveTo(p ? -9 : 9, -26); g.lineTo((p ? -9 : 9) + Math.sin(a) * 21, -26 + Math.cos(a) * 21); g.stroke();
  }
  g.translate(0, air ? 0 : -Math.abs(Math.sin(run)) * 5); g.rotate(air ? -0.1 : 0.05);
  g.fillStyle = '#5a6bf0'; g.beginPath(); g.roundRect(-27, -68, 54, 50, 17); g.fill();
  g.fillStyle = '#f4f5fb'; g.beginPath(); g.roundRect(-35, -124, 72, 62, 24); g.fill();
  g.fillStyle = '#1b2040'; g.beginPath(); g.roundRect(-13, -110, 46, 34, 14); g.fill();
  g.fillStyle = '#7df0e0'; for (const x of [2, 19]) { g.beginPath(); g.roundRect(x, -101, 7, 15, 3.5); g.fill(); }
  g.restore();
}

export function scene(g, t) {
  const [top, low, far, near, wood, grass, soil] = mood(t), sky = g.createLinearGradient(0, 0, 0, GROUND);
  sky.addColorStop(0, css(top)); sky.addColorStop(1, css(low)); g.fillStyle = sky; g.fillRect(0, 0, W, H);
  const night = Math.min(1, Math.max(0, (t - 13) / 6));
  for (let i = 0; i < 70 && night; i++) { g.fillStyle = `rgba(255,255,255,${night * (0.3 + 0.7 * rnd(i + 9))})`; g.fillRect(rnd(i) * W, rnd(i + 99) * 330, 2.5, 2.5); }
  const sy = 130 + (t < 14 ? t * 16 : 0);
  g.fillStyle = 'rgba(255,240,205,.25)'; g.beginPath(); g.arc(930, sy, 92, 0, 7); g.fill();
  g.fillStyle = css(mix([255, 238, 176], [232, 236, 255], night)); g.beginPath(); g.arc(930, sy, 62, 0, 7); g.fill();
  for (let i = 0; i < 6; i++) {
    const x = ((i * 290 - t * 24) % 1740 + 1740) % 1740 - 200, y = 70 + rnd(i + 3) * 170;
    g.fillStyle = `rgba(255,255,255,${0.55 - night * 0.42})`; g.beginPath(); for (const [dx, dy, r] of [[0, 0, 26], [34, -14, 36], [72, 0, 28]]) { g.moveTo(x + dx, y + dy); g.arc(x + dx, y + dy, r, 0, 7); } g.roundRect(x - 26, y, 126, 27, 13); g.fill();
  }
  hills(g, t, 35, 500, 260, css(far), 1); hills(g, t, 80, 560, 190, css(near), 4); trees(g, t, css(wood));
  g.fillStyle = css(soil); g.fillRect(0, GROUND, W, H - GROUND);
  g.fillStyle = css(grass); g.fillRect(0, GROUND, W, 24);
  const off = t * SPEED, tile = 64, f = Math.floor(off / tile);
  for (let i = f; i < f + W / tile + 2; i++) {
    const x = i * tile - off;
    g.fillStyle = css(grass); g.beginPath(); g.arc(x + 32, GROUND + 22, 17, 0, Math.PI); g.fill();
    g.fillStyle = 'rgba(255,255,255,.07)'; g.beginPath(); g.roundRect(x + rnd(i) * 30, GROUND + 62 + rnd(i + 7) * 56, 20 + rnd(i + 2) * 22, 12, 6); g.fill();
  }
  for (let n = Math.floor((t - 3) / EVERY); n < (t + 4) / EVERY; n++) {
    const hit = 0.6 + JUMP / 2 + n * EVERY; // the hero is above the slime at this second
    slime(g, HERO + (hit - t) * SPEED, t);
    for (let k = -2; k <= 2; k++) {
      const at = hit + k * 0.15, y = GROUND - 62 - height(at), age = t - at;
      if (age < 0) coin(g, HERO + (at - t) * SPEED, y, t);
      else if (age < 0.3) { g.strokeStyle = `rgba(255,225,130,${1 - age / 0.3})`; g.lineWidth = 4; for (let a = 0; a < 6; a++) { const r = 16 + age * 120, x = HERO - age * 60; g.beginPath(); g.moveTo(x + Math.cos(a) * r, y + Math.sin(a) * r); g.lineTo(x + Math.cos(a) * (r + 10), y + Math.sin(a) * (r + 10)); g.stroke(); } }
    }
  }
  hero(g, t);
}
