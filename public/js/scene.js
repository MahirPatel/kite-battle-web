// Ahmedabad rooftops, sky, kites and strings: everything that is drawn on the canvas.
import { W, VH, TAILS, PRESETS } from './shared/config.js';
import { BLOCKS, ANCHORS, rng, TAU, clamp, verlet } from './shared/sim.js';

export const TOD = {
  morning: { sky: ['#79bfe6', '#cde7ef', '#ffdcaa'], sun: '#fff3c9', sp: [.2, .42], sr: 30, far: '#a3bccb', haze: '#ffe2b8', tint: 'rgba(255,200,150,.14)', mt: 'rgba(190,210,225,.32)', lit: 0 },
  afternoon: { sky: ['#2a84d4', '#7cc0ee', '#d2ecfb'], sun: '#fffbe8', sp: [.8, .14], sr: 28, far: '#89aac6', haze: '#d2ecfb', tint: 'rgba(255,255,255,0)', mt: 'rgba(160,195,228,.26)', lit: 0 },
  sunset: { sky: ['#2c3e70', '#e0765a', '#ffc46c'], sun: '#ffd98a', sp: [.68, .67], sr: 46, far: '#7d5a6c', haze: '#ffb066', tint: 'rgba(140,50,40,.24)', mt: 'rgba(130,70,85,.38)', lit: .4 },
  night: { sky: ['#060b22', '#141d45', '#2e2b58'], sun: '#f4f1de', sp: [.2, .16], sr: 24, far: '#232a50', haze: '#2e2b58', tint: 'rgba(8,12,42,.64)', mt: 'rgba(10,14,46,.62)', lit: 1, moon: 1 }
};
const NEAR = ['#f3d7a2', '#a8d8ce', '#f0b8a4', '#c6d2ee', '#f4df8c', '#e8c1d6', '#f6c08a'];
const MIDC = ['#e6c299', '#d6a882', '#cbb7a0', '#e0b78b', '#cda27d', '#d8c2a6', '#c2ab90'];
const CLOTH = ['#e5266e', '#ffb627', '#2a7de1', '#0f8a7e', '#ff7a1a', '#7a3cc2'];

export const rgba = (h, a) => { const n = parseInt(h.slice(1), 16); return `rgba(${n >> 16},${n >> 8 & 255},${n & 255},${a})`; };
export function rr(x, X, Y, w, h, r) { x.beginPath(); x.moveTo(X + r, Y); x.arcTo(X + w, Y, X + w, Y + h, r); x.arcTo(X + w, Y + h, X, Y + h, r); x.arcTo(X, Y + h, X, Y, r); x.arcTo(X, Y, X + w, Y, r); x.closePath(); }
function arch(x, cx, y, w, h) { x.beginPath(); x.moveTo(cx - w / 2, y + h); x.lineTo(cx - w / 2, y + w / 2); x.arc(cx, y + w / 2, w / 2, Math.PI, 0); x.lineTo(cx + w / 2, y + h); x.closePath(); x.fill(); }

// View: how the fixed 1600-wide world maps onto this screen.
// lift: canvas pixels kept free at the bottom for the buttons on an upright phone. There the view is also
// closer, so it shows only part of the city; pan is how far the camera may slide sideways to follow your kite.
export const V = { k: 1, offX: 0, T0: 100, M: 70, lift: 0, pan: 0 };
export function fitView(cw, ch, lift = 0) {
  V.k = Math.min((ch - lift) / 1000, cw / (lift ? 1050 : W)); V.lift = lift / V.k;
  V.offX = (cw / V.k - W) / 2; V.pan = Math.max(0, -V.offX);
  V.T0 = ch / V.k - VH - V.lift;
  V.M = Math.max(0, V.offX) + 70;
}

/* ---------- scenery ---------- */
const S = { far: null, mid: null, near: null, skyG: null, sunS: null, lanS: null, stars: [], lan: [], birds: [], streaks: [], fw: [], fwT: 1, tod: 'afternoon' };
function glow(c) { const s = document.createElement('canvas'); s.width = s.height = 128; const x = s.getContext('2d'); const gr = x.createRadialGradient(64, 64, 0, 64, 64, 64); gr.addColorStop(0, rgba(c, .9)); gr.addColorStop(.25, rgba(c, .35)); gr.addColorStop(1, rgba(c, 0)); x.fillStyle = gr; x.fillRect(0, 0, 128, 128); return s; }
function layer(y0, y1, fn) { const M = V.M, c = document.createElement('canvas'); c.width = Math.ceil((W + 2 * M) * V.k); c.height = Math.ceil((y1 - y0) * V.k); const x = c.getContext('2d'); x.setTransform(V.k, 0, 0, V.k, M * V.k, -y0 * V.k); fn(x); return { c, y0, h: y1 - y0 }; }
function tint(x, c, y0) { x.globalCompositeOperation = 'source-atop'; x.fillStyle = c; x.fillRect(-V.M, y0, W + 2 * V.M, 940 - y0); x.globalCompositeOperation = 'source-over'; }
function minar(x, cx, base, h, w) { x.beginPath(); x.moveTo(cx - w / 2, base); x.lineTo(cx - w * .32, base - h); x.lineTo(cx + w * .32, base - h); x.lineTo(cx + w / 2, base); x.fill(); [.4, .64, .86].forEach(f => x.fillRect(cx - w * .7, base - h * f - 3, w * 1.4, 4)); x.beginPath(); x.ellipse(cx, base - h, w * .36, w * .55, 0, Math.PI, TAU); x.fill(); x.fillRect(cx - .7, base - h - w * .55 - 8, 1.4, 8); }
function far(x, P) {
  const M = V.M, R = rng(7), mon = [W * .27, W * .62]; x.fillStyle = P.far;
  let X = -M - 10; while (X < W + M) { const w = 24 + R() * 56, h = 40 + R() * 150; if (mon.every(m => Math.abs(X + w / 2 - m) > 120) || h < 60) { x.fillRect(X, 700 - h, w, h + 200); if (R() < .3) x.fillRect(X + w * .5 - 1, 700 - h - 18, 2, 18); } X += w + R() * 14 - 4; }
  let cx = mon[0]; x.fillRect(cx - 60, 640, 120, 60); x.beginPath(); x.ellipse(cx, 640, 38, 44, 0, Math.PI, TAU); x.fill(); x.fillRect(cx - 1, 578, 2, 18); minar(x, cx - 56, 640, 70, 10); minar(x, cx + 56, 640, 70, 10);
  cx = mon[1]; x.fillRect(cx - 78, 620, 156, 80); minar(x, cx - 64, 620, 150, 16); minar(x, cx + 64, 620, 150, 16);
  x.save(); x.globalAlpha = .22; x.fillStyle = '#fff'; [-36, 0, 36].forEach(o => arch(x, cx + o, 636, 22, 50)); x.restore();
  x.globalCompositeOperation = 'source-atop'; const gr = x.createLinearGradient(0, 430, 0, 720); gr.addColorStop(0, rgba(P.haze, 0)); gr.addColorStop(1, rgba(P.haze, .55)); x.fillStyle = gr; x.fillRect(-M, 300, W + 2 * M, 600);
  if (P.lit) { const R2 = rng(3); x.fillStyle = 'rgba(255,210,120,.75)'; for (let i = 0; i < (W + 2 * M) * .3; i++) x.fillRect(R2() * (W + 2 * M) - M, 520 + R2() * 180, 1.6, 1.6); }
  x.globalCompositeOperation = 'source-over';
}
function mid(x, P) {
  const M = V.M, R = rng(11), wins = []; let X = -M - 10;
  while (X < W + M) {
    const w = 34 + R() * 58, h = 70 + R() * 120, t = 770 - h; x.fillStyle = MIDC[R() * MIDC.length | 0]; x.fillRect(X, t, w + 1, 940 - t);
    x.fillStyle = 'rgba(60,30,20,.14)'; x.fillRect(X + w - 5, t, 5, 940 - t); x.fillStyle = 'rgba(255,255,255,.3)'; x.fillRect(X, t, w, 2);
    const r = R();
    if (r < .28) { x.fillStyle = '#b65a3c'; x.beginPath(); x.moveTo(X - 3, t); x.lineTo(X + w * .22, t - 15); x.lineTo(X + w * .78, t - 15); x.lineTo(X + w + 3, t); x.fill(); }
    else {
      if (r < .62) { x.fillStyle = '#202328'; rr(x, X + 6 + R() * (w - 22), t - 13, 13, 13, 2); x.fill(); }
      if (R() < .35) { x.strokeStyle = '#4b4b4b'; x.lineWidth = 1; const a = X + w * .7; x.beginPath(); x.moveTo(a, t); x.lineTo(a, t - 30); for (let i = 0; i < 3; i++) { x.moveTo(a - 8 + i * 2, t - 28 + i * 7); x.lineTo(a + 8 - i * 2, t - 28 + i * 7); } x.stroke(); }
      if (R() < .4) { x.fillStyle = CLOTH[R() * 6 | 0]; x.fillRect(X + w * .4 - 2.5, t - 7, 5, 7); x.fillStyle = '#3b2a20'; x.beginPath(); x.arc(X + w * .4, t - 10, 2.6, 0, TAU); x.fill(); }
    }
    for (let y = t + 12; y < 760; y += 19) for (let wx = X + 6; wx < X + w - 9; wx += 13) if (R() < .7) wins.push([wx, y]);
    X += w - 1;
  }
  x.fillStyle = 'rgba(50,28,20,.55)'; wins.forEach(([a, b]) => x.fillRect(a, b, 5, 8));
  tint(x, P.mt, 470);
  if (P.lit) { const R2 = rng(4); x.fillStyle = '#ffcf6e'; wins.forEach(([a, b]) => { if (R2() < P.lit * .55) x.fillRect(a, b, 5, 8); }); }
}
function tank(x, cx, b) { x.fillStyle = '#4f4036'; x.fillRect(cx - 18, b - 12, 36, 4); x.fillRect(cx - 16, b - 12, 3, 12); x.fillRect(cx + 13, b - 12, 3, 12); x.fillStyle = '#1d2024'; rr(x, cx - 17, b - 48, 34, 36, 5); x.fill(); x.fillStyle = '#30353b'; for (let i = 0; i < 4; i++) x.fillRect(cx - 17, b - 42 + i * 8, 34, 2); x.fillStyle = '#2a2e33'; x.beginPath(); x.ellipse(cx, b - 48, 17, 5, 0, 0, TAU); x.fill(); x.fillRect(cx - 5, b - 55, 10, 7); x.fillStyle = 'rgba(255,255,255,.14)'; x.fillRect(cx - 13, b - 44, 4, 30); }
function antenna(x, cx, b) { x.strokeStyle = '#4a4644'; x.lineWidth = 2; x.beginPath(); x.moveTo(cx, b); x.lineTo(cx, b - 100); [34, 28, 22, 16, 10].forEach((w, i) => { x.moveTo(cx - w / 2, b - 96 + i * 9); x.lineTo(cx + w / 2, b - 96 + i * 9); }); x.stroke(); }
function clothes(x, a, c, b, R) {
  x.strokeStyle = '#5a4a3e'; x.lineWidth = 3; x.beginPath(); x.moveTo(a, b); x.lineTo(a, b - 58); x.moveTo(c, b); x.lineTo(c, b - 58); x.stroke(); x.lineWidth = 1; x.beginPath(); x.moveTo(a, b - 54); x.quadraticCurveTo((a + c) / 2, b - 40, c, b - 54); x.stroke();
  let X = a + 8; while (X < c - 14) { const w = 12 + R() * 14, h = 18 + R() * 16, u = (X + w / 2 - (a + c) / 2) / ((c - a) / 2), y = b - 54 + (1 - u * u) * 7; x.fillStyle = CLOTH[R() * 6 | 0]; x.fillRect(X, y, w, h); X += w + 3; }
}
function jhar(x, cx, y, gl) {
  const w = 100, h = 62; x.fillStyle = '#7a4526'; x.beginPath(); x.moveTo(cx - w / 2 - 10, y + 10); x.quadraticCurveTo(cx, y - 14, cx + w / 2 + 10, y + 10); x.fill(); x.fillRect(cx - w / 2, y + 8, w, h);
  x.fillStyle = '#3a2418'; const as = [-30, 0, 30].map(o => cx + o); as.forEach(a => arch(x, a, y + 18, 20, 34)); gl.push(() => as.forEach(a => arch(x, a, y + 20, 16, 30)));
  x.fillStyle = '#5b321b'; x.fillRect(cx - w / 2 - 5, y + h, w + 10, 9); for (let i = 0; i < 9; i++) x.fillRect(cx - w / 2 + 4 + i * 11.5, y + 53, 3, 9);
  [-1, 1].forEach(s => { x.beginPath(); x.moveTo(cx + s * (w / 2 - 6), y + h + 9); x.lineTo(cx + s * (w / 2 - 22), y + h + 9); x.lineTo(cx + s * (w / 2 - 6), y + h + 28); x.fill(); });
  x.fillStyle = 'rgba(255,225,180,.35)'; x.fillRect(cx - w / 2, y + 8, 3, h);
}
function win(x, X, Y, gl) { x.fillStyle = '#3a2418'; x.fillRect(X, Y, 22, 32); x.beginPath(); x.arc(X + 11, Y, 11, Math.PI, TAU); x.fill(); gl.push(() => { x.fillRect(X + 2, Y + 2, 18, 28); x.beginPath(); x.arc(X + 11, Y + 1, 9, Math.PI, TAU); x.fill(); }); x.fillStyle = '#2a8c82'; x.fillRect(X - 8, Y - 2, 8, 34); x.fillRect(X + 22, Y - 2, 8, 34); x.fillStyle = 'rgba(70,35,20,.3)'; x.fillRect(X - 10, Y + 32, 42, 4); }
function sign(x, cx, y) {
  x.fillStyle = '#c81d4e'; rr(x, cx - 68, y, 136, 38, 6); x.fill(); x.fillStyle = '#fff3dc'; x.font = '700 21px "Baloo Bhai 2",sans-serif'; x.textAlign = 'center'; x.textBaseline = 'middle'; x.fillText('પતંગ ભંડાર', cx, y + 21);
  [-48, -16, 16, 48].forEach((o, i) => { x.save(); x.translate(cx + o, y + 66); x.rotate(.12 * (i - 1.5)); kite(x, PRESETS[i + 1], 12); x.restore(); });
}
function pole(x, ex) {
  const M = V.M; x.fillStyle = '#3d3833'; x.fillRect(ex - 4, 605, 8, 335); x.fillRect(ex - 30, 618, 60, 5); x.strokeStyle = 'rgba(30,28,26,.75)'; x.lineWidth = 1.2;
  [-26, -8, 10, 26].forEach((o, i) => { x.beginPath(); x.moveTo(ex + o, 620); x.quadraticCurveTo(ex + o - W * .25, 700 + i * 4, -M - 10, 640 + i * 6); x.stroke(); x.beginPath(); x.moveTo(ex + o, 620); x.quadraticCurveTo(ex + o + W * .3, 710, W + M + 10, 630 + i * 6); x.stroke(); });
  const kx = .49 * (ex - 26) + .42 * (ex - 26 + W * .3) + .09 * (W + M + 10), ky = .49 * 620 + .42 * 710 + .09 * 630;
  x.strokeStyle = 'rgba(30,28,26,.6)'; x.beginPath(); x.moveTo(kx, ky + 8); x.quadraticCurveTo(kx + 8, ky + 40, kx - 4, ky + 84); x.stroke();
  x.save(); x.translate(kx, ky + 6); x.rotate(.7); kite(x, { c: ['#f2b632', '#e5266e', '#e5266e'], p: 'split' }, 13, { rip: .4, ph: 2 }); x.restore();
}
function near(x, P) {
  const M = V.M, R = rng(31), gl = [], avoid = S.stands || ANCHORS.map(a => a.px), free = c => avoid.every(a => Math.abs(a - c) > 80);
  const vis = BLOCKS.filter(b => b.x + b.w > -M - 10 && b.x < W + M + 10), signAt = W * .32;
  vis.forEach(b => {
    const c1 = b.x + b.w * (.2 + b.r * .25), c2 = b.x + b.w * (.62 + b.r2 * .2);
    if (free(c1)) { if (b.r3 < .5) tank(x, c1, b.roof); else antenna(x, c1, b.roof); }
    if (b.r2 < .45 && b.w > 190 && free(c2) && free(c2 - 60)) clothes(x, c2 - 60, c2 + 30, b.roof, R); else if (b.r < .4 && free(c2)) antenna(x, c2, b.roof);
  });
  vis.forEach(b => {
    const t = b.roof - 24; x.fillStyle = NEAR[b.i % NEAR.length]; x.fillRect(b.x, t, b.w + 1, 940 - t);
    x.fillStyle = 'rgba(255,255,255,.5)'; x.fillRect(b.x, t, b.w, 2.5); x.fillStyle = 'rgba(70,35,20,.22)'; x.fillRect(b.x, t + 7, b.w, 3);
    for (let s = b.x + 4; s < b.x + b.w - 10; s += 12) { x.beginPath(); x.arc(s + 6, t + 10, 5, 0, Math.PI); x.fill(); }
    x.fillRect(b.x, b.roof + 56, b.w, 4);
    let jx = -9999; const sc = b.x + b.w * .5, isSign = signAt >= b.x && signAt < b.x + b.w;
    if (isSign) sign(x, sc, b.roof + 14); else if (b.jh) { jx = b.x + b.w * (.3 + b.r * .35); jhar(x, jx, b.roof + 12, gl); }
    for (let wx = b.x + 26; wx < b.x + b.w - 40; wx += 64) { if (Math.abs(wx + 11 - jx) < 72 || (isSign && Math.abs(wx + 11 - sc) < 80)) continue; win(x, wx, b.roof + 84, gl); }
    x.fillStyle = 'rgba(50,25,15,.16)'; x.fillRect(b.x + b.w - 12, t, 12, 940 - t);
  });
  pole(x, W * .49);
  tint(x, P.tint, 560);
  if (P.lit) { const R2 = rng(8); x.fillStyle = '#ffc75e'; gl.forEach(f => { if (R2() < P.lit * .75) f(); }); }
}

// Where people stand (world x). Rebuilds the rooftop layer only when it changes.
export function setStands(xs) {
  const key = xs.map(Math.round).join(',');
  if (key === S.standKey) return;
  S.standKey = key; S.stands = xs;
  if (S.tod) S.near = layer(560, 940, x => near(x, TOD[S.tod] || TOD.afternoon));
}
export function buildScene(g, tod) {
  const P = TOD[tod] || TOD.afternoon; S.tod = tod; S.moonlit = !!P.moon;
  document.body.style.background = P.sky[1];
  S.far = layer(300, 900, x => far(x, P)); S.mid = layer(470, 940, x => mid(x, P)); S.near = layer(560, 940, x => near(x, P));
  S.skyG = g.createLinearGradient(0, 0, 0, g.canvas.height); P.sky.forEach((c, i) => S.skyG.addColorStop(i / (P.sky.length - 1), c));
  S.sunS = glow(P.sun); S.lanS = S.lanS || glow('#ffae42');
  const R = rng(9), M = V.M, T0 = V.T0, RW = () => R() * (W + 2 * M) - M;
  S.stars = P.moon ? Array.from({ length: 160 }, () => ({ x: RW(), y: -T0 - 30 + R() * (510 + T0), r: .6 + R() * 1.3, ph: R() * 7 })) : [];
  S.lan = P.moon ? Array.from({ length: 12 }, () => ({ x: RW(), y: -T0 + R() * (700 + T0), v: 7 + R() * 9, s: .8 + R() * .5, ph: R() * 7 })) : [];
  S.birds = P.moon ? [] : Array.from({ length: 7 }, () => ({ x: RW(), y: 170 + R() * 150 - T0 * .3, v: 22 + R() * 16, ph: R() * 7 }));
  S.streaks = Array.from({ length: 38 }, () => ({ x: RW(), y: -T0 + R() * (640 + T0), ph: R() * 7 }));
  S.fw = [];
}
export const isNight = () => !!TOD[S.tod].moon;
export const haze = () => TOD[S.tod].haze;

// Ambient motion: birds, sky lanterns, wind streaks and night fireworks.
export function updateScene(dt, t, windV, onPop) {
  const M = V.M, T0 = V.T0, P = TOD[S.tod];
  S.birds.forEach(b => { b.x += b.v * dt; if (b.x > W + M + 30) b.x = -M - 30; });
  S.lan.forEach(l => { l.y -= l.v * dt; l.x += windV(l.y).x * .12 * dt; if (l.y < -T0 - 40) { l.y = 720; l.x = Math.random() * (W + 2 * M) - M; } if (l.x > W + M + 40) l.x = -M - 30; if (l.x < -M - 40) l.x = W + M + 30; });
  S.streaks.forEach(s => { const w = windV(s.y); s.x += w.x * 2.4 * dt; s.y += (Math.sin(t + s.ph) * 6 - w.up * 2.4) * dt; if (s.y < -T0 - 20) { s.y = 640; s.x = Math.random() * (W + 2 * M) - M; } if (s.x > W + M) { s.x = -M; s.y = -T0 + Math.random() * (640 + T0); } if (s.x < -M) { s.x = W + M; s.y = -T0 + Math.random() * (640 + T0); } });
  if (P.moon) { S.fwT -= dt; if (S.fwT <= 0) { S.fwT = 2 + Math.random() * 3.5; const x = W * (.1 + Math.random() * .8), y = -T0 * .3 + 170 + Math.random() * 200, c = ['#ffd36b', '#ff5d8f', '#7df0c8', '#ffffff', '#ff9a3c'][Math.random() * 5 | 0]; for (let i = 0; i < 46; i++) { const a = i / 46 * TAU, s = 60 + Math.random() * 50; S.fw.push({ x, y, vx: Math.cos(a) * s, vy: Math.sin(a) * s, l: 1.4 + Math.random() * .6, c }); } onPop && onPop(x); } }
  S.fw = S.fw.filter(f => (f.l -= dt) > 0); S.fw.forEach(f => { f.x += f.vx * dt; f.y += f.vy * dt; f.vx *= .985; f.vy = f.vy * .985 + 28 * dt; });
}

const par = (g, ox, oy, f, fn) => { g.save(); g.translate(ox * (1 - f), oy * (1 - f)); fn(); g.restore(); };
// Sky, sun or moon, far city, lanterns, wind streaks, middle city, birds.
export function drawBack(g, t, ox, oy, windV) {
  const P = TOD[S.tod], k = V.k;
  g.setTransform(1, 0, 0, 1, 0, 0); g.fillStyle = S.skyG; g.fillRect(0, 0, g.canvas.width, g.canvas.height);
  g.setTransform(k, 0, 0, k, (V.offX - ox) * k, (V.T0 - oy) * k);
  par(g, ox, oy, .05, () => {
    if (S.stars.length) { g.fillStyle = '#fff'; S.stars.forEach(s => { g.globalAlpha = .4 + .35 * Math.sin(t * 1.5 + s.ph); g.fillRect(s.x, s.y, s.r, s.r); }); g.globalAlpha = 1; }
    const sx = P.sp[0] * W, sy = P.sp[1] * VH; g.drawImage(S.sunS, sx - P.sr * 4, sy - P.sr * 4, P.sr * 8, P.sr * 8); g.fillStyle = P.sun; g.beginPath(); g.arc(sx, sy, P.sr, 0, TAU); g.fill();
    if (P.moon) { g.fillStyle = 'rgba(170,170,150,.35)'; [[-8, -6, 6], [7, 4, 4], [-2, 10, 3]].forEach(([a, b, r]) => { g.beginPath(); g.arc(sx + a, sy + b, r, 0, TAU); g.fill(); }); }
  });
  par(g, ox, oy, .35, () => { g.drawImage(S.far.c, -V.M, S.far.y0, W + 2 * V.M, S.far.h); S.fw.forEach(f => { g.globalAlpha = Math.min(1, f.l); g.fillStyle = f.c; g.fillRect(f.x, f.y, 2.2, 2.2); }); g.globalAlpha = 1; });
  par(g, ox, oy, .5, () => { S.lan.forEach(l => { const x = l.x + Math.sin(t * .7 + l.ph) * 6, y = l.y, s = l.s; g.globalAlpha = .65 * (.8 + .2 * Math.sin(t * 7 + l.ph)); g.drawImage(S.lanS, x - 30 * s, y - 30 * s, 60 * s, 60 * s); g.globalAlpha = 1; g.fillStyle = '#ff9d2e'; rr(g, x - 5 * s, y - 7 * s, 10 * s, 14 * s, 3 * s); g.fill(); g.fillStyle = '#ffe9a8'; g.fillRect(x - 1.8 * s, y - 4 * s, 3.6 * s, 8 * s); }); });
  par(g, ox, oy, .8, () => { g.strokeStyle = P.moon ? 'rgba(255,255,255,.07)' : 'rgba(255,255,255,.26)'; g.lineWidth = 1; g.beginPath(); S.streaks.forEach(s => { const w = windV(s.y), l = .4 + 8 / w.v; g.moveTo(s.x, s.y); g.lineTo(s.x - w.x * l, s.y + w.up * l); }); g.stroke(); });
  par(g, ox, oy, .65, () => g.drawImage(S.mid.c, -V.M, S.mid.y0, W + 2 * V.M, S.mid.h));
  par(g, ox, oy, .55, () => { g.strokeStyle = S.tod === 'sunset' ? '#3a2430' : '#2b2a33'; g.lineWidth = 1.6; S.birds.forEach(b => { const f = Math.sin(t * 8 + b.ph) * 4; g.beginPath(); g.moveTo(b.x - 7, b.y - f); g.quadraticCurveTo(b.x - 3, b.y - 4, b.x, b.y); g.quadraticCurveTo(b.x + 3, b.y - 4, b.x + 7, b.y - f); g.stroke(); }); });
}
export function drawNear(g) {
  g.drawImage(S.near.c, -V.M, S.near.y0, W + 2 * V.M, S.near.h);
  if (V.lift) { g.fillStyle = S.moonlit ? '#1b1c38' : '#6b4a3c'; g.fillRect(-V.M - 60, 936, W + 2 * V.M + 120, V.lift + 80); }   // the street, behind the buttons
}

/* ---------- people on the roofs ---------- */
export function fig(g, x, y, kurta, hand) {
  const sk = '#8a5a3c'; g.fillStyle = kurta; rr(g, x - 10, y - 54, 20, 44, 6); g.fill(); g.fillStyle = sk; g.beginPath(); g.arc(x, y - 63, 8.5, 0, TAU); g.fill(); g.fillStyle = '#1d120d'; g.beginPath(); g.arc(x, y - 65, 8.8, Math.PI * 1.05, TAU * .99); g.fill();
  g.strokeStyle = sk; g.lineWidth = 4.5; g.lineCap = 'round'; g.beginPath();
  if (hand) { g.moveTo(x + 6, y - 50); g.lineTo(hand.x, hand.y); g.moveTo(x - 6, y - 50); g.lineTo(x - 14, y - 34); } else { g.moveTo(x + 6, y - 50); g.lineTo(x + 12, y - 42); g.moveTo(x - 6, y - 50); g.lineTo(x + 6, y - 40); }
  g.stroke(); g.lineCap = 'butt';
}
// The flyer, plus a friend holding the firki (spool) for your own kite.
export function person(g, a, hy, kurta, col, firki) {
  const x = a.px, y = a.roof;
  if (firki != null) {
    const hx = x - 34; fig(g, hx, y + 4, '#2a7de1', null); const fx = hx + 12, fy = y - 40;
    g.strokeStyle = col; g.lineWidth = 1; g.beginPath(); g.moveTo(fx, fy); g.quadraticCurveTo((fx + a.hx) / 2, fy + 6, a.hx, hy); g.stroke();
    g.strokeStyle = '#d3b07a'; g.lineWidth = 3; g.beginPath(); g.arc(fx, fy, 10, 0, TAU); g.stroke(); g.fillStyle = col; g.beginPath(); g.arc(fx, fy, 7, 0, TAU); g.fill();
    g.strokeStyle = '#8a6a3e'; g.lineWidth = 1.4; g.beginPath(); for (let i = 0; i < 4; i++) { const an = firki + i * Math.PI / 2; g.moveTo(fx, fy); g.lineTo(fx + Math.cos(an) * 10, fy + Math.sin(an) * 10); } g.stroke();
  }
  fig(g, x, y, kurta, { x: a.hx, y: hy });
}
export function tag(g, a, name, me, z = 1) {
  g.font = `600 ${14 * z}px "Hind Vadodara",sans-serif`; const w = g.measureText(name).width + 16 * z, h = 22 * z, x = a.px - w - 2, y = a.roof - 82 - h;
  g.fillStyle = me ? '#e5266e' : 'rgba(255,248,236,.94)'; rr(g, x, y, w, h, h / 2); g.fill(); g.fillStyle = me ? '#fff' : '#2b1a12'; g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillText(name, x + w / 2, y + h / 2 + .5);
}

/* ---------- kites ---------- */
function sail(x, P, s, rip, ph) {
  x.beginPath(); x.moveTo(P[0][0], P[0][1]);
  for (let e = 0; e < 4; e++) {
    const A = P[e], B = P[(e + 1) % 4], amp = rip * s * (e === 1 || e === 2 ? .08 : .035);
    if (amp < .05) { x.lineTo(B[0], B[1]); continue; }
    const dx = B[0] - A[0], dy = B[1] - A[1], l = Math.hypot(dx, dy) || 1, nx = dy / l, ny = -dx / l;
    for (let i = 1; i <= 5; i++) { const f = i / 5, w = Math.sin(ph + i * 2.2 + e * 1.3) * amp * Math.sin(f * Math.PI); x.lineTo(A[0] + dx * f + nx * w, A[1] + dy * f + ny * w); }
  }
  x.closePath();
}
// look = { c: [sail, pattern, edge], p: pattern }. Options bend, flutter and shade the paper.
export function kite(x, look, s, o) {
  o = o || {};
  const sx = o.sx ?? 1, sy = o.sy ?? 1, bow = o.bow ?? .35, rip = o.rip || 0, ph = o.ph || 0, a = look.c[0], b = look.c[1], c = look.c[2],
    wx = s * (1.05 - bow * .07), wy = -s * .04 + bow * s * .15, P = [[0, -s], [wx, wy], [0, s], [-wx, wy]], E = s * 1.25, sh = o.shade || 0;
  x.save(); x.scale(sx, sy);
  const tf = rip * Math.sin(ph * 1.3) * s * .14;
  if (o.fudi !== false) { x.fillStyle = c; x.beginPath(); x.moveTo(0, s * .82); x.lineTo(s * .32 + tf, s * 1.3); x.lineTo(-s * .32 + tf, s * 1.3); x.closePath(); x.fill(); }
  x.save(); sail(x, P, s, rip, ph); x.globalAlpha = o.look === 'tissue' ? .86 : 1; x.fillStyle = a; x.fill(); x.clip(); x.fillStyle = b; x.beginPath();
  switch (look.p) {
    case 'moon': x.arc(0, s * .1, s * .38, 0, TAU); x.fill(); break;
    case 'split': x.moveTo(0, -s); x.lineTo(E, wy); x.lineTo(0, s); x.fill(); break;
    case 'band': x.fillRect(-E, -s * .34, 2 * E, s * .3); x.fillStyle = c; x.fillRect(-E, s * .22, 2 * E, s * .16); break;
    case 'eye': x.ellipse(0, s * .06, s * .6, s * .3, 0, 0, TAU); x.fill(); x.fillStyle = c; x.beginPath(); x.arc(0, s * .06, s * .17, 0, TAU); x.fill(); break;
    case 'check': x.moveTo(0, -s); x.lineTo(-E, wy); x.lineTo(0, wy); x.moveTo(0, wy); x.lineTo(E, wy); x.lineTo(0, s); x.fill(); break;
    case 'dots': { const st = s * .25; for (let j = -4; j <= 4; j++) for (let i = -5; i <= 5; i++) { const px = i * st + (j & 1 ? st / 2 : 0), py = j * st; x.moveTo(px + s * .06, py); x.arc(px, py, s * .06, 0, TAU); } x.fill(); break; }
    case 'star': { const R = s * .44, r = R * .45, cy = s * .06; for (let i = 0; i < 10; i++) { const an = -Math.PI / 2 + i * Math.PI / 5, d = i & 1 ? r : R; if (i) x.lineTo(Math.cos(an) * d, cy + Math.sin(an) * d); else x.moveTo(Math.cos(an) * d, cy + Math.sin(an) * d); } x.closePath(); x.fill(); break; }
    case 'diamond': x.moveTo(0, -s * .6); x.lineTo(wx * .6, wy); x.lineTo(0, s * .6); x.lineTo(-wx * .6, wy); x.closePath(); x.fill(); x.fillStyle = c; x.beginPath(); x.moveTo(0, -s * .24); x.lineTo(wx * .24, wy); x.lineTo(0, s * .24); x.lineTo(-wx * .24, wy); x.closePath(); x.fill(); break;
    default: x.lineWidth = s * .16; x.strokeStyle = b; sail(x, P.map(q => [q[0] * .92, q[1] * .92]), s, 0, 0); x.stroke();
  }
  x.globalAlpha = 1;
  x.fillStyle = `rgba(0,0,0,${(.1 + Math.max(0, sh) * .3).toFixed(3)})`; x.fillRect(0, -E, E, 2 * E);
  if (sh < 0) { x.fillStyle = `rgba(0,0,0,${(-sh * .3).toFixed(3)})`; x.fillRect(-E, -E, E, 2 * E); }
  if (o.look === 'plastic') { x.fillStyle = 'rgba(255,255,255,.34)'; x.beginPath(); x.moveTo(-s * .66, -s * .18); x.lineTo(-s * .18, -s * .66); x.lineTo(-s * .06, -s * .52); x.lineTo(-s * .52, -s * .06); x.fill(); }
  if (o.back) { x.fillStyle = 'rgba(30,15,10,.38)'; x.fillRect(-E, -E, 2 * E, 2 * E); }
  if (o.haze) { x.fillStyle = o.haze; x.fillRect(-E, -E, 2 * E, 2 * E); }
  x.restore();
  sail(x, P, s, rip, ph); x.strokeStyle = 'rgba(40,20,10,.5)'; x.lineWidth = Math.max(.6, s * .035); x.stroke();
  x.strokeStyle = '#caa46c'; x.lineWidth = Math.max(.8, s * .06); x.beginPath(); x.moveTo(0, -s); x.lineTo(0, s * .95); x.moveTo(-wx, wy); x.quadraticCurveTo(0, -s * .8 - bow * s * .08, wx, wy); x.stroke();
  x.restore();
}

// Ribbon tails hang from the bottom tip and blow downwind.
export function newTails(tail, x, y) { const t = TAILS[tail]; return Array.from({ length: t.rib }, () => Array.from({ length: t.len }, () => ({ x, y: y + 20, px: x, py: y + 20 }))); }
export function stepTails(T, x, y, nose, sc, dt, sgn) {
  const Y = 26 * sc * 1.2, ax = x - Math.cos(nose) * Y, ay = y - Math.sin(nose) * Y, px = -Math.sin(nose) * 4 * sc, py = Math.cos(nose) * 4 * sc;
  T.forEach((r, i) => { const sg = T.length === 1 ? 0 : i ? 1 : -1; verlet(r, (T.length === 1 ? 7 : 6.5) * sc, { x: ax + px * sg, y: ay + py * sg }, null, dt, 70, 45 * sgn); });
}
export function ribbon(g, r, c, sc) {
  g.strokeStyle = c; g.lineCap = 'round'; const n = r.length;
  for (let i = 0; i < n - 1; i++) { g.lineWidth = Math.max(.6, (3.4 - i * (2.8 / n)) * sc); g.beginPath(); g.moveTo(r[i].x, r[i].y); g.lineTo(r[i + 1].x, r[i + 1].y); g.stroke(); }
  g.lineCap = 'butt';
}
export function rope(g, r, c, w0, w1) {
  const n = r.length; if (n < 2) return; g.lineCap = 'round';
  for (let pass = 0; pass < 2; pass++) {
    g.strokeStyle = pass ? c : 'rgba(20,10,10,.26)'; let sx = r[0].x, sy = r[0].y;
    for (let i = 1; i < n; i++) { const last = i === n - 1, ex = last ? r[i].x : (r[i].x + r[i + 1].x) / 2, ey = last ? r[i].y : (r[i].y + r[i + 1].y) / 2, w = w0 + (w1 - w0) * i / (n - 1); g.lineWidth = pass ? w : w + 1.2; g.beginPath(); g.moveTo(sx, sy); if (last) g.lineTo(ex, ey); else g.quadraticCurveTo(r[i].x, r[i].y, ex, ey); g.stroke(); sx = ex; sy = ey; }
  }
  g.lineCap = 'butt';
}

// Small kite picture for lists and buttons.
export function mini(c, look, tail, col) {
  const x = c.getContext('2d'), w = c.width, h = c.height; x.clearRect(0, 0, w, h);
  x.strokeStyle = col || '#e5266e'; x.lineWidth = 1.5; x.beginPath(); x.moveTo(w / 2, h * .42); x.quadraticCurveTo(w * .3, h * .8, w * .42, h); x.stroke();
  const t = TAILS[tail ?? 1];
  if (t.rib) { x.strokeStyle = look.tc || look.c[2]; x.lineCap = 'round'; for (let i = 0; i < t.rib; i++) { const o = t.rib === 1 ? 0 : (i ? 1 : -1) * w * .04; x.lineWidth = w * .03; x.beginPath(); x.moveTo(w / 2 + o, h * .4 + w * .38); x.quadraticCurveTo(w / 2 + o + w * .12, h * .4 + w * (.38 + t.len * .03), w / 2 + o - w * .02, Math.min(h - 2, h * .4 + w * (.4 + t.len * .055))); x.stroke(); } }
  x.save(); x.translate(w / 2, h * .4); x.rotate(-.12); kite(x, look, w * .3, { fudi: t.fudi }); x.restore();
}
