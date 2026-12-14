// Kite physics, wind, rooftops, strings and bots.
// The room server runs this to decide what really happens; the browser runs the
// same code to predict your own kite instantly, so both always agree.
import { W, TOP, N, DT, PAPER, TAILS, SLOTS } from './config.js';

export const TAU = Math.PI * 2;
export const LMIN = 150;
export const clamp = (v, a, b) => v < a ? a : v > b ? b : v;
export const ad = (a, b) => { let d = (a - b) % TAU; if (d > Math.PI) d -= TAU; if (d < -Math.PI) d += TAU; return d; };
export const smooth = u => u * u * (3 - 2 * u);
export const rng = seed => () => { seed = seed + 0x6D2B79F5 | 0; let t = Math.imul(seed ^ seed >>> 15, 1 | seed); t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t; return ((t ^ t >>> 14) >>> 0) / 4294967296; };
// Repeatable "random" number from an integer, so server and browser get the same wobble.
export function hrand(n) { n = (n | 0) ^ 0x9e3779b9; n = Math.imul(n ^ n >>> 16, 0x85ebca6b); n = Math.imul(n ^ n >>> 13, 0xc2b2ae35); n ^= n >>> 16; return (n >>> 0) / 4294967296; }

/* ---------- rooftops (same on every screen) ---------- */
export const BLOCKS = (() => { const R = rng(23), b = []; let x = -1400; while (x < W + 1400) { const w = 150 + R() * 120; b.push({ i: b.length, x, w, roof: 776 + R() * 36, jh: R() < .55, r: R(), r2: R(), r3: R() }); x += w; } return b; })();
export const roofAt = x => (BLOCKS.find(b => x >= b.x && x < b.x + b.w) || BLOCKS[0]).roof;
// Where a player stands: fx is 0..1 across the city.
export function anchorAt(fx) { const px = fx * W, roof = roofAt(px); return { fx, px, roof, hx: px + 9, hy: roof - 74 }; }
export const ANCHORS = SLOTS.map(anchorAt);
// Players are spread evenly across the rooftops so nobody starts tangled with a neighbour.
export const FX_MIN = .12, FX_MAX = .88;
export const spreadFx = n => n <= 1 ? [.5] : Array.from({ length: n }, (_, i) => Math.round((FX_MIN + (FX_MAX - FX_MIN) * i / (n - 1)) * 1e4) / 1e4);
// Long enough for any rooftop to reach the far top corner of the sky.
export const LMAX = Math.round(Math.max(...Array.from({ length: 81 }, (_, i) => { const a = anchorAt(.06 + i * .011); return Math.hypot(Math.max(a.hx - 30, W - 30 - a.hx), a.hy - (TOP + 30)); })) * 1.02);

/* ---------- wind ----------
   w = { v0, v1, t0, t1 }: signed speed (+ blows right, - blows left) easing from v0 to v1
   between times t0 and t1. The room changes it gently every so often. */
export function windBase(w, t) {
  const u = w.t1 > w.t0 ? smooth(clamp((t - w.t0) / (w.t1 - w.t0), 0, 1)) : 1;
  const b = w.v0 + (w.v1 - w.v0) * u;
  return b + (3 * Math.sin(t * .11) + 2 * Math.sin(t * .43 + 1.7)) * clamp(Math.abs(b) / 20, 0, 1) * Math.sign(b);
}
export const windAt = (w, t, y) => windBase(w, t) * (.55 + .75 * clamp((760 - y) / 650, 0, 1));
export const windSign = (w, t) => windBase(w, t) < 0 ? -1 : 1;

/* ---------- kites ---------- */
export function newKite(id, slot, prof, fx) {
  const a = anchorAt(fx ?? SLOTS[slot]);
  return { id, slot, prof, fx: a.fx, px: a.px, roof: a.roof, hx: a.hx, hy: a.hy, seed: slot * 1.7 + .4, Lmax: LMAX, L: 500,
    x: a.hx, y: a.hy - 400, vx: 0, vy: 0, nose: -Math.PI / 2, phi: 0, om: 0, ten: .5, was: false,
    pull: false, let: false, reel: false, aim: null, turn: 0, inP: false, cut: false, respawn: 0, hp: 1, life: 0, rope: [] };
}
export function moveAnchor(k, fx) { const a = anchorAt(fx); Object.assign(k, { fx, px: a.px, roof: a.roof, hx: a.hx, hy: a.hy }); }
export function spawnKite(k, sgn) {
  k.L = 500 + k.slot * 12;
  const a = -Math.PI / 2 + .55 * (sgn || 1);
  k.x = clamp(k.hx + Math.cos(a) * k.L * .92, 30, W - 30); k.y = k.hy + Math.sin(a) * k.L * .92;
  Object.assign(k, { vx: 0, vy: 0, phi: 0, om: 0, nose: a, ten: .5, was: false, pull: false, let: false, reel: false, aim: null, turn: 0, inP: false, cut: false, respawn: 0, hp: 1 });
  k.life++;
  initRope(k);
}
export function initRope(k) {
  k.rope = Array.from({ length: N }, (_, i) => { const f = i / (N - 1), x = k.hx + (k.x - k.hx) * f, y = k.hy + (k.y - k.hy) * f; return { x, y, px: x, py: y }; });
}

// One physics step (1/60 s) for a flying kite. Returns 1 on the step a pull starts.
export function stepKite(k, tick, w) {
  if (k.cut) return 0;
  const dt = DT, t = tick * DT, q = PAPER[k.prof.paper], tl = TAILS[k.prof.tail];
  const gu = q.gust * (1 - .5 * tl.stab), tk = q.turn * tl.turn, cl = k.prof.style === 'classic';
  const wx = windAt(w, t, k.y) * (1 + .07 * gu * Math.sin(t * 1.9 + k.seed * 3));
  const wy = (6 * Math.sin(t * .9 + k.x * .004) + 4 * Math.sin(t * 2.7 + k.seed)) * gu;
  const th = Math.atan2(k.y - k.hy, k.x - k.hx);
  if (k.aim != null) { const lim = (k.pull ? 2.8 : 4.4) * tk; k.om += (clamp(ad(k.aim, k.nose) * 5, -lim, lim) - k.om) * Math.min(1, dt * 10); }
  else if (k.turn) k.om += (k.turn * 3.4 * tk - k.om) * Math.min(1, dt * 8);
  else if (k.pull) k.om *= Math.pow(.02, dt);
  else k.om += (Math.sin(t * .9 + k.seed) * 2.4 * tk * (1 - .4 * tl.stab) - k.om) * 1.4 * dt + (hrand(tick * 7 + k.slot * 7919) - .5) * 4 * gu * (1 - tl.stab) * dt;
  k.phi = ad(k.phi + k.om * dt, 0); k.nose = th + k.phi;
  let ev = 0;
  if (k.pull && !k.was) { k.vx += Math.cos(k.nose) * 70; k.vy += Math.sin(k.nose) * 70; ev = 1; }
  k.was = k.pull;
  k.vx += (wx - k.vx) * 1.15 * dt;
  k.vy += (wy - k.vy) * 1.15 * dt + 60 * q.grav * tl.grav * dt;
  const d = Math.hypot(k.x - k.hx, k.y - k.hy), taut = d > k.L * .96, low = clamp((k.y - (k.roof - 260)) / 120, 0, 1), down = Math.sin(k.nose) > 0;
  // Lift never drops below a floor, so a calm spell while the wind turns doesn't drop kites.
  k.vy -= ((taut ? 2.6 : 1.3) * Math.max(Math.abs(wx), 30) + low * 90) * dt;
  const thr = 400 * q.thr * (cl ? 1.12 : 1);
  if (k.pull) { k.vx += Math.cos(k.nose) * thr * dt; k.vy += Math.sin(k.nose) * thr * (down ? 1 - .55 * low : 1) * dt; k.L = Math.max(LMIN, k.L - 30 * dt); }
  else if (taut && !k.let) { k.vx += Math.cos(k.nose) * 80 * q.thr * dt; k.vy += Math.sin(k.nose) * 80 * q.thr * (down ? .35 : 1) * dt; }
  if (k.let) k.L = Math.min(k.Lmax, k.L + 160 * dt);
  if (k.reel) k.L = Math.max(LMIN, k.L - 240 * dt);
  k.ten += ((k.pull ? 1 : k.let ? 0 : taut ? .6 : .15) - k.ten) * Math.min(1, dt * 6);
  if (k.inP) { const s = Math.pow(.4, dt); k.vx *= s; k.vy *= s; }
  k.x += k.vx * dt; k.y += k.vy * dt;
  const ex = k.x - k.hx, ey = k.y - k.hy, e = Math.hypot(ex, ey);
  if (e > k.L) { const ux = ex / e, uy = ey / e; k.x = k.hx + ux * k.L; k.y = k.hy + uy * k.L; const vr = k.vx * ux + k.vy * uy; if (vr > 0) { k.vx -= vr * ux; k.vy -= vr * uy; } }
  if (k.x > W - 30) { k.x = W - 30; if (k.vx > 0) k.vx = 0; }
  if (k.x < 30) { k.x = 30; if (k.vx < 0) k.vx = 0; }
  if (k.y < TOP + 30) { k.y = TOP + 30; if (k.vy < 0) k.vy = 0; }
  if (k.y > k.roof - 130) { k.y = k.roof - 130; if (k.vy > 0) k.vy = 0; }
  return ev;
}

/* ---------- strings ---------- */
export function verlet(r, seg, A, B, dt, gy = 120, gx = 20) {
  const n = r.length; if (!n) return;
  for (let i = 0; i < n; i++) {
    const q = r[i]; if ((i === 0 && A) || (i === n - 1 && B)) continue;
    const vx = (q.x - q.px) * .985, vy = (q.y - q.py) * .985; q.px = q.x; q.py = q.y; q.x += vx + gx * dt * dt; q.y += vy + gy * dt * dt; if (q.y > 898) q.y = 898;
  }
  for (let it = 0; it < 12; it++) {
    if (A) { r[0].x = A.x; r[0].y = A.y; } if (B) { r[n - 1].x = B.x; r[n - 1].y = B.y; }
    for (let i = 0; i < n - 1; i++) {
      const a = r[i], b = r[i + 1], dx = b.x - a.x, dy = b.y - a.y, d = Math.hypot(dx, dy); if (d <= seg || !d) continue;
      const df = (d - seg) / d; let fa = .5, fb = .5;
      if (i === 0 && A) { fa = 0; fb = 1; } if (i + 1 === n - 1 && B) { fb = 0; fa = (i === 0 && A) ? 0 : 1; } if (!fa && !fb) continue;
      a.x += dx * df * fa; a.y += dy * df * fa; b.x -= dx * df * fb; b.y -= dy * df * fb;
    }
  }
  if (A) { r[0].x = A.x; r[0].y = A.y; } if (B) { r[n - 1].x = B.x; r[n - 1].y = B.y; }
}
export const segLen = L => (L * 1.012 + 8) / (N - 1);
export function stepRope(k, dt, sgn, hy) {
  verlet(k.rope, segLen(k.L), { x: k.hx, y: hy == null ? k.hy : hy }, k.cut ? null : { x: k.x, y: k.y }, dt, 120, 20 * sgn);
}
// Where two strings cross on screen (a "pech"), or null.
export function cross(ra, rb) {
  for (let i = 2; i < ra.length - 1; i++) {
    const a = ra[i], b = ra[i + 1];
    for (let j = 2; j < rb.length - 1; j++) {
      const c = rb[j], d = rb[j + 1], r1x = b.x - a.x, r1y = b.y - a.y, r2x = d.x - c.x, r2y = d.y - c.y, den = r1x * r2y - r1y * r2x; if (!den) continue;
      const qx = c.x - a.x, qy = c.y - a.y, t = (qx * r2y - qy * r2x) / den, u = (qx * r1y - qy * r1x) / den;
      if (t >= 0 && t <= 1 && u >= 0 && u <= 1) return { x: a.x + r1x * t, y: a.y + r1y * t, i, j };
    }
  }
  return null;
}

/* ---------- bots ---------- */
// peaceful: during the warm-up bots just practise and never chase other kites.
// lvl: 0 easy (rarely hunts, mostly leaves people alone), 1 normal, 2 hard.
const AI = [{ hunt: .14, human: .35, agg: .25, think: 3.4 }, { hunt: .32, human: .75, agg: .45, think: 2.6 }, { hunt: .6, human: 1, agg: .75, think: 1.8 }];
export function ai(k, dt, all, peaceful, lvl = 1) {
  const L = AI[lvl] || AI[1];
  k.aiT = (k.aiT || 0) - dt; k.drift = (k.drift || 0) - dt; k.cyc = ((k.cyc ?? Math.random()) + dt / 1.25) % 1;
  if (k.aiT <= 0) {
    k.aiT = L.think * (.7 + Math.random() * .9);
    const o = all.filter(q => q !== k && !q.cut);
    k.tgt = !peaceful && o.length && Math.random() < L.hunt ? o[Math.random() * o.length | 0] : null;
    if (k.tgt && k.tgt.human && Math.random() > L.human) k.tgt = null;
    k.gx = peaceful ? clamp(k.hx + (Math.random() - .5) * 500, 60, W - 60) : W * (.06 + Math.random() * .88); k.gy = TOP + 60 + Math.random() * 560;
    k.wl = Math.random() < .3; k.agg = Math.random() < L.agg; if (Math.random() < .25) k.drift = .8 + Math.random() * .8;
  }
  let tx = k.gx, ty = k.gy;
  if (k.tgt && !k.tgt.cut && k.tgt.rope.length) { const r = k.tgt.rope, q = r[r.length - 5] || r[r.length - 1]; tx = q.x; ty = q.y - 20; }
  const want = Math.atan2(ty - k.y, tx - k.x), dist = Math.hypot(tx - k.x, ty - k.y);
  k.turn = 0; k.reel = false; k.aim = k.drift > 0 ? null : want;
  k.pull = k.drift <= 0 && dist > 60 && Math.abs(ad(want, k.nose)) < .4 && k.cyc < .6;
  if (k.y > 500) { k.aim = -Math.PI / 2; k.pull = Math.abs(ad(-Math.PI / 2, k.nose)) < .5; }
  if (k.inP) { k.pull = k.agg; k.let = !k.agg && k.L < k.Lmax; return; }
  const need = Math.hypot(tx - k.hx, ty - k.hy);
  k.reel = k.L > need + 260 && k.cyc < .3;
  k.let = !k.pull && !k.reel && (k.wl || k.L < need * .95 || k.L < 300) && k.L < k.Lmax;
}

/* ---------- network packing ---------- */
const r1 = v => Math.round(v * 10) / 10, r3 = v => Math.round(v * 1000) / 1000;
// Controls: a = aim in milliradians or null, u = turn -1..1, f = bits (1 pull, 2 let out, 4 reel in)
export const packInput = i => ({ a: i.aim == null ? null : Math.round(i.aim * 1000), u: i.turn | 0, f: (i.pull ? 1 : 0) | (i.let ? 2 : 0) | (i.reel ? 4 : 0) });
export function applyInput(k, m) {
  const classic = k.prof.style === 'classic';
  k.aim = classic || m.a == null || !Number.isFinite(m.a) ? null : m.a / 1000;
  k.turn = classic ? 0 : clamp(m.u | 0, -1, 1);
  k.pull = !!(m.f & 1); k.let = !!(m.f & 2); k.reel = !!(m.f & 4);
}
export const packKite = k => [k.id, r1(k.x), r1(k.y), r1(k.vx), r1(k.vy), r3(k.nose), r3(k.phi), r3(k.om), r1(k.L), r3(k.ten),
  (k.pull ? 1 : 0) | (k.let ? 2 : 0) | (k.reel ? 4 : 0) | (k.cut ? 8 : 0) | (k.inP ? 16 : 0) | (k.was ? 32 : 0), Math.round(k.hp * 100) / 100, k.life];
export const unpackKite = a => ({ id: a[0], x: a[1], y: a[2], vx: a[3], vy: a[4], nose: a[5], phi: a[6], om: a[7], L: a[8], ten: a[9],
  pull: !!(a[10] & 1), let: !!(a[10] & 2), reel: !!(a[10] & 4), cut: !!(a[10] & 8), inP: !!(a[10] & 16), was: !!(a[10] & 32), hp: a[11], life: a[12] });
