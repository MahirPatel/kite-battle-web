// Kite physics, wind, rooftops, strings and bots.
// The room server runs this to decide what really happens; the browser runs the
// same code to predict your own kite instantly, so both always agree.
import { W, TOP, N, DT, PAPER, TAILS, SLOTS, GOLD_S } from './config.js';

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

// Depth. z is string that has gone away from you rather than across the screen: dheel adds it, reel
// and pull bring it back. SMAX is everything on the firki (screen length + z).
export const SMAX = 3400, ZMAX = 2300;
export const near = z => 1 / (1 + z / 1150);                       // how big things look at depth z: 1 close, about a third far away
export const spare = k => SMAX - k.L - k.z;                          // string left on the firki

/* ---------- wind ----------
   w = { v0, v1, a0, a1, t0, t1 }: speed and lean, easing from the first to the second value
   between times t0 and t1. Lean is the angle from straight up on screen: + toward the top
   right, - toward the top left. When the wind changes sides it swings through "up", so it
   never dies away. The room changes it gently every so often. */
const windU = (w, t) => w.t1 > w.t0 ? smooth(clamp((t - w.t0) / (w.t1 - w.t0), 0, 1)) : 1;
export const windSpeed = (w, t) => w.v0 + (w.v1 - w.v0) * windU(w, t) + 3 * Math.sin(t * .11) + 2 * Math.sin(t * .43 + 1.7);
export const windAngle = (w, t) => w.a0 + (w.a1 - w.a0) * windU(w, t) + .05 * Math.sin(t * .17 + .6);
// Speed and lean right now without the small sway, so a new change can start from here with no jump.
export const windBase = (w, t) => { const u = windU(w, t); return { v: w.v0 + (w.v1 - w.v0) * u, a: w.a0 + (w.a1 - w.a0) * u }; };
// Stronger higher up. x blows right, up blows toward the top of the screen.
export function windAt(w, t, y) {
  const v = windSpeed(w, t) * (.55 + .75 * clamp((760 - y) / 650, 0, 1)), a = windAngle(w, t);
  return { x: v * Math.sin(a), up: v * Math.cos(a), v };
}
// Sideways lean from -1 (left) to 1 (right), for strings and tails.
export const windLean = (w, t) => clamp(Math.sin(windAngle(w, t)) / .7, -1, 1);

/* ---------- kites ---------- */
export function newKite(id, slot, prof, fx) {
  const a = anchorAt(fx ?? SLOTS[slot]);
  return { id, slot, prof, fx: a.fx, px: a.px, roof: a.roof, hx: a.hx, hy: a.hy, seed: slot * 1.7 + .4, Lmax: LMAX, L: 500, R: 500, z: 0, lo: 0,
    x: a.hx, y: a.hy - 400, vx: 0, vy: 0, nose: -Math.PI / 2, phi: 0, om: 0, ten: .5, was: false,
    pull: false, let: false, reel: false, aim: null, turn: 0, inP: false, cut: false, respawn: 0, hp: 1, life: 0, rope: [] };
}
export function moveAnchor(k, fx) { const a = anchorAt(fx); Object.assign(k, { fx, px: a.px, roof: a.roof, hx: a.hx, hy: a.hy }); }
export function spawnKite(k, lean = 0) {
  k.R = 500 + k.slot * 12; k.L = k.R * .92; k.z = 0; k.lo = 0;
  const a = -Math.PI / 2 + .4 * lean;
  k.x = clamp(k.hx + Math.cos(a) * k.L, 130, W - 130); k.y = k.hy + Math.sin(a) * k.L;
  Object.assign(k, { vx: 0, vy: 0, phi: 0, om: 0, nose: a, ten: .5, was: false, pull: false, let: false, reel: false, aim: null, turn: 0, inP: false, cut: false, respawn: 0, hp: 1 });
  k.life++;
  initRope(k);
}
export function initRope(k) {
  k.rope = Array.from({ length: N }, (_, i) => { const f = i / (N - 1), x = k.hx + (k.x - k.hx) * f, y = k.hy + (k.y - k.hy) * f; return { x, y, px: x, py: y }; });
}

// One physics step (1/60 s) for a flying kite. Returns 1 on the step a pull starts.
// R is the string the flyer allows (dheel adds, pull and reel take away). L is what is really in
// the air: it follows the kite, because the firki takes up anything loose. ten (0..1) is the
// string tension, and it decides lift, steadiness and how hard a pull bites.
export function stepKite(k, tick, w) {
  if (k.cut) return 0;
  const dt = DT, t = tick * DT, q = PAPER[k.prof.paper], tl = TAILS[k.prof.tail];
  const gu = q.gust * (1 - .5 * tl.stab), tk = q.turn * tl.turn, cl = k.prof.style === 'classic', slip = k.pull && k.let;
  // Close to a side of the sky the wind stops pushing outward, so an end roof is never pinned to the edge.
  const wd = windAt(w, t, k.y), room = wd.x > 0 ? W - 30 - k.x : k.x - 30, wx = wd.x * clamp(room / 260, 0, 1) * (1 + .07 * gu * Math.sin(t * 1.9 + k.seed * 3));
  const wy = (6 * Math.sin(t * .9 + k.x * .004) + 4 * Math.sin(t * 2.7 + k.seed)) * gu - wd.up * .55;
  const rx = k.x - k.hx, ry = k.y - k.hy, d = Math.hypot(rx, ry) || 1, th = Math.atan2(ry, rx), full = d > k.R * .96;
  k.ten += ((slip ? .4 : k.let ? .06 : k.pull ? 1 : full ? .6 : .42) - k.ten) * Math.min(1, dt * (k.let ? 5 : 7));
  k.lo = k.let ? Math.min(3, k.lo + dt) : Math.max(0, k.lo - 4 * dt);       // how long the string has been running out
  // Nose. A loose kite rocks first, then starts to spin; a tight one holds its line.
  const loose = (1 - k.ten) * gu * (1 - .6 * tl.stab), rock = Math.sin(t * 6.5 + k.seed * 5) * 2.6 * loose * Math.min(1, k.lo * 2.5);
  if (k.aim != null) { const lim = (k.pull ? 2.8 : 4.4) * tk * (.45 + .55 * Math.min(1, k.ten / .42)); k.om += (clamp(ad(k.aim, k.nose) * 5, -lim, lim) + rock - k.om) * Math.min(1, dt * 10); }
  else if (k.turn) k.om += (k.turn * 3.4 * tk + rock - k.om) * Math.min(1, dt * 8);
  else if (k.pull) k.om *= Math.pow(.02, dt);
  else {
    const spin = clamp((k.lo - .9) / .8, 0, 1) * 4.6 * tk * (1 - .5 * tl.stab) * (k.slot & 1 ? -1 : 1);
    const idle = cl ? Math.sin(t * .9 + k.seed) * 2.4 * tk * (1 - .4 * tl.stab) : k.let ? 0 : clamp(-k.phi * 1.6, -2, 2) + Math.sin(t * .9 + k.seed) * .5 * gu;
    k.om += (idle * (1 - Math.min(1, k.lo)) + rock + spin - k.om) * (k.let ? 5 : 2) * dt + (hrand(tick * 7 + k.slot * 7919) - .5) * 4 * gu * (1 - tl.stab) * dt;
  }
  k.phi = ad(k.phi + k.om * dt, 0); k.nose = th + k.phi;
  const nx = Math.cos(k.nose), ny = Math.sin(k.nose), low = clamp((k.y - (k.roof - 260)) / 120, 0, 1), down = ny > 0;
  let ev = 0;
  if (k.pull && !k.was) { const j = 70 * (.4 + .6 * Math.min(1, k.ten / .42)); k.vx += nx * j; k.vy += ny * j; ev = 1; }
  k.was = k.pull;
  k.vx += (wx - k.vx) * 1.15 * dt;
  k.vy += (wy - k.vy) * 1.15 * dt + 60 * q.grav * tl.grav * dt;
  if (!k.pull && room < 130) k.vx -= Math.sign(wd.x) * (130 - room) * 2.2 * dt;
  // Tension holds the kite up to the wind and gives lift; near the roofs there is always some.
  k.vy -= ((.5 + 1.7 * Math.min(k.ten, .6)) * (k.pull ? .55 : 1) * Math.max(wd.v, 30) + low * 90) * dt;
  // The farther a kite goes, the lower it sits, nearer the horizon.
  const top = TOP + 60 + 420 * (1 - near(k.z)); if (k.z > 0 && k.y < top) k.vy += (Math.min(260, top - k.y) * 3.2 + (k.vy < 0 ? -k.vy * 1.5 : 0)) * dt;
  if (k.pull) {
    // Pulling against the wind bites harder, so both sides of the sky are playable.
    const into = Math.max(0, -(nx * wd.x - ny * wd.up) / (wd.v || 1)), thr = 430 * q.thr * (cl ? 1.12 : 1) * (.3 + .7 * k.ten) * (1 + .4 * into);
    k.vx += nx * thr * dt; k.vy += ny * thr * (down ? 1 - .55 * low : 1) * dt;
  } else if (!k.let) { const g = 80 * q.thr * (full ? 1 : .5); k.vx += nx * g * dt; k.vy += ny * g * (down ? .35 : 1) * dt; }
  if (k.let && !slip) {
    // Dheel: the kite lies flat, dips as the tension goes, then slides away, partly where its nose points.
    const go = clamp((k.lo - .15) * 2, 0, 1), dip = clamp(1 - k.lo / .6, 0, 1), ux = rx / d, uy = ry / d;
    k.vx += (ux * 120 + nx * 95) * go * dt; k.vy += (uy * 120 + ny * 95 * (down ? 1 - low : 1)) * go * dt + 420 * dip * (1 - low) * dt;
  }
  if (k.inP) { const s = Math.pow(.4, dt); k.vx *= s; k.vy *= s; }
  if (k.let) k.R = Math.min(k.Lmax, Math.max(k.R, Math.min(k.R + 200 * dt, d * 1.05 + 10)));
  else if (k.pull && k.z <= 0) k.R = Math.max(LMIN, k.R - 30 * dt);
  // Dheel mostly sends the kite away from you, faster in a stronger wind. Reel and pull bring it back first,
  // and only then shorten the string across the screen.
  if (k.let) k.z = Math.min(ZMAX, k.z + Math.max(0, Math.min((slip ? 130 : 330 * clamp((k.lo - .15) * 2, .25, 1)) * wd.v / 78 * dt, SMAX - k.L - k.z)));
  else if (k.pull) k.z = Math.max(0, k.z - 90 * dt);
  if (k.reel) { if (k.z > 0) k.z = Math.max(0, k.z - 520 * dt); else k.R = Math.max(LMIN, Math.min(k.R, d) - 240 * dt); }
  const slow = .5 + .5 * near(k.z);                                  // far away, the same speed covers less of the sky
  k.x += k.vx * slow * dt; k.y += k.vy * slow * dt;
  const ex = k.x - k.hx, ey = k.y - k.hy, e = Math.hypot(ex, ey);
  if (e > k.R) { const ux = ex / e, uy = ey / e; k.x = k.hx + ux * k.R; k.y = k.hy + uy * k.R; const vr = k.vx * ux + k.vy * uy; if (vr > 0) { k.vx -= vr * ux; k.vy -= vr * uy; } }
  if (k.x > W - 30) { k.x = W - 30; if (k.vx > 0) k.vx = 0; }
  if (k.x < 30) { k.x = 30; if (k.vx < 0) k.vx = 0; }
  if (k.y < TOP + 30) { k.y = TOP + 30; if (k.vy < 0) k.vy = 0; }
  if (k.y > k.roof - 130) { k.y = k.roof - 130; if (k.vy > 0) k.vy = 0; }
  k.L = clamp(Math.hypot(k.x - k.hx, k.y - k.hy) * (1 + .045 * (1 - Math.min(1, k.ten / .6))), LMIN, k.Lmax);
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
export const segLen = L => (L * 1.001 + 1) / (N - 1);
export function stepRope(k, dt, lean, hy) {
  verlet(k.rope, segLen(k.L), { x: k.hx, y: hy == null ? k.hy : hy }, k.cut ? null : { x: k.x, y: k.y }, dt, 120, 20 * lean);
}
// How well a string cuts. Moving string saws. Dheel is strong for as long as there is string left on the firki;
// a tight pull is quick and best close in, weaker far away; a string held still hardly cuts.
export function bite(k) {
  const run = spare(k) > 20 && k.z < ZMAX;
  if (k.let && !k.pull) return run ? 2.1 : .45;
  if (k.pull) return .5 + (.7 + 1.5 * near(k.z)) * k.ten;
  return k.ten < .25 ? .35 : .5;
}
// Where two strings cross on screen (a "pech"), or null. sin: 0 nearly side by side, 1 a square crossing.
export function cross(ra, rb) {
  for (let i = 2; i < ra.length - 1; i++) {
    const a = ra[i], b = ra[i + 1];
    for (let j = 2; j < rb.length - 1; j++) {
      const c = rb[j], d = rb[j + 1], r1x = b.x - a.x, r1y = b.y - a.y, r2x = d.x - c.x, r2y = d.y - c.y, den = r1x * r2y - r1y * r2x; if (!den) continue;
      const qx = c.x - a.x, qy = c.y - a.y, t = (qx * r2y - qy * r2x) / den, u = (qx * r1y - qy * r1x) / den;
      if (t >= 0 && t <= 1 && u >= 0 && u <= 1) return { x: a.x + r1x * t, y: a.y + r1y * t, i, j, sin: Math.abs(den) / (Math.hypot(r1x, r1y) * Math.hypot(r2x, r2y) || 1) };
    }
  }
  return null;
}

// Shortest distance from a point to a string.
export function ropeDist(r, x, y) {
  let m = Infinity;
  for (let i = 0; i < r.length - 1; i++) {
    const a = r[i], dx = r[i + 1].x - a.x, dy = r[i + 1].y - a.y, u = clamp(((x - a.x) * dx + (y - a.y) * dy) / (dx * dx + dy * dy || 1), 0, 1);
    const ex = a.x + dx * u - x, ey = a.y + dy * u - y; m = Math.min(m, ex * ex + ey * ey);
  }
  return Math.sqrt(m);
}

/* ---------- floating kites ---------- */
// A cut kite drifts with the wind and sinks slowly; the golden patang glides from side to side.
// left is the time it has. Returns false once it is lost.
export function stepFloat(f, dt, t, w) {
  f.left -= dt;
  if (f.gold) { f.vx = f.dir * (W + 80) / GOLD_S; f.x += f.vx * dt; f.y = f.y0 + 45 * Math.sin(t * .9 + f.id); return f.left > 0; }
  const wd = windAt(w, t, f.y), room = wd.x > 0 ? W - 30 - f.x : f.x - 30, e = Math.min(1, dt * 1.6);
  f.vx += (wd.x * .8 * clamp(room / 200, .1, 1) + 14 * Math.sin(t * 2.1 + f.id) - f.vx) * e;
  f.vy += (30 + 12 * Math.sin(t * 2.9 + f.id * 2) - f.vy) * e;
  f.x = clamp(f.x + f.vx * dt, 10, W - 10); f.y = Math.max(TOP + 20, f.y + f.vy * dt);
  return f.left > 0 && f.y < roofAt(f.x) - 40;
}

/* ---------- bots ---------- */
// peaceful: during the warm-up bots just practise and never chase other kites.
// lvl: 0 easy (rarely hunts, mostly leaves people alone), 1 normal, 2 hard.
// doze: how often a bot is slow to notice a pech and just holds its string still, so it is easy to cut.
// loot and gold: how often a bot goes after a floating kite or the golden patang (decided once for each one).
const AI = [{ hunt: .14, human: .35, agg: .25, think: 3.4, loot: .15, gold: .15, doze: .5 }, { hunt: .32, human: .75, agg: .45, think: 2.6, loot: .35, gold: .4, doze: .25 }, { hunt: .6, human: 1, agg: .75, think: 1.8, loot: .6, gold: .75 }];
export function ai(k, dt, all, peaceful, lvl = 1, sky = []) {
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
  if (k.prey && (peaceful || !sky.includes(k.prey))) k.prey = null;
  if (!peaceful) for (const f of sky) if (f.id > (k.seen || 0)) { k.seen = f.id; if (!k.prey && f.v !== k.id && Math.random() < (f.gold ? L.gold : L.loot)) k.prey = f; }
  let tx = k.gx, ty = k.gy;
  if (k.tgt && !k.tgt.cut && k.tgt.rope.length) { const r = k.tgt.rope, q = r[r.length - 5] || r[r.length - 1]; tx = q.x; ty = q.y - 20; }
  if (k.prey) {
    // Fly to a spot beyond it, seen from the roof, so the string sweeps across it. Out of reach: carry on as usual.
    const f = k.prey, dx = f.x + f.vx * .5 - k.hx, dy = f.y - k.hy, s = Math.max(1 + 50 / (Math.hypot(dx, dy) || 1), dy < -40 ? (440 - k.hy) / dy : 99), x = k.hx + dx * s, y = k.hy + dy * s;
    if (x > 40 && x < W - 40) { tx = x; ty = Math.max(TOP + 40, y); }
  }
  const want = Math.atan2(ty - k.y, tx - k.x), dist = Math.hypot(tx - k.x, ty - k.y);
  k.turn = 0; k.reel = false; k.aim = k.drift > 0 ? null : want;
  k.pull = k.drift <= 0 && dist > 60 && Math.abs(ad(want, k.nose)) < .4 && k.cyc < .6;
  if (k.y > 500) { k.aim = -Math.PI / 2; k.pull = Math.abs(ad(-Math.PI / 2, k.nose)) < .5; }
  if (!k.inP) k.dozing = null;
  else if (k.dozing == null) k.dozing = !!L.doze && Math.random() < L.doze;      // decided once for each pech
  if (k.dozing) { k.pull = k.let = false; return; }
  if (k.inP) { k.pull = k.agg || spare(k) < 80 || k.z > ZMAX - 60; k.let = !k.pull; return; }   // no string left: dheel is useless, so pull
  const need = Math.hypot(tx - k.hx, ty - k.hy);
  k.far = k.wl ? 1500 : 500;
  k.reel = (k.R > need + 260 || k.z > k.far + 250) && k.cyc < .3;
  k.let = !k.pull && !k.reel && ((k.wl && k.z < k.far) || k.R < need * .95 || k.R < 300) && k.R < k.Lmax;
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
  (k.pull ? 1 : 0) | (k.let ? 2 : 0) | (k.reel ? 4 : 0) | (k.cut ? 8 : 0) | (k.inP ? 16 : 0) | (k.was ? 32 : 0), Math.round(k.hp * 100) / 100, k.life, r1(k.R), r3(k.lo), r1(k.z)];
export const unpackKite = a => ({ id: a[0], x: a[1], y: a[2], vx: a[3], vy: a[4], nose: a[5], phi: a[6], om: a[7], L: a[8], ten: a[9],
  pull: !!(a[10] & 1), let: !!(a[10] & 2), reel: !!(a[10] & 4), cut: !!(a[10] & 8), inP: !!(a[10] & 16), was: !!(a[10] & 32), hp: a[11], life: a[12], R: a[13], lo: a[14], z: a[15] });
