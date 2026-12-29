// How the kite feels, measured: string slack, dheel, cross wind and pulling. node test/flight.test.js
import assert from 'node:assert/strict';
import * as S from '../public/js/shared/sim.js';
import { cleanProf, W, TOP, DT } from '../public/js/shared/config.js';

const wind = (v, a) => ({ v0: v, v1: v, a0: a, a1: a, t0: 0, t1: 0 });
const mk = (prof = {}, fx = .5) => { const k = S.newKite(1, 2, cleanProf({ paper: 1, tail: 1, ...prof }), fx); S.spawnKite(k, .5); return k; };
const dist = k => Math.hypot(k.x - k.hx, k.y - k.hy);
const fly = (k, sec, w, from = 0, f) => { let t = from; for (let i = 0; i < sec * 60; i++) { if (f) f(k, i / 60); S.stepKite(k, t++, w); } return t; };
const ropeLen = k => k.rope.slice(1).reduce((s, p, i) => s + Math.hypot(p.x - k.rope[i].x, p.y - k.rope[i].y), 0);

/* ---------- dheel: string follows the kite, and the nose matters ---------- */
const ends = {};
for (const [name, aim] of [['up', -Math.PI / 2], ['left', Math.PI], ['right', 0], ['free', null]]) {
  const k = mk(), w = wind(68, .4); let t = fly(k, 5, w), dip = 0, slack = 0, turn = 0, prev = k.nose;
  const y0 = k.y, d0 = dist(k); S.initRope(k);
  for (let i = 0; i < 180; i++) { k.let = true; k.aim = aim; S.stepKite(k, t++, w); S.stepRope(k, DT, .5); dip = Math.max(dip, k.y - y0); slack = Math.max(slack, ropeLen(k) / dist(k) - 1); turn += Math.abs(S.ad(k.nose, prev)); prev = k.nose; }
  ends[name] = k; const d1 = dist(k), yEnd = k.y; k.let = false; k.aim = null; fly(k, 1.5, w, t);
  console.log(`dheel 3 s, nose ${name}: distance ${d0 | 0} -> ${d1 | 0}, dipped ${dip.toFixed(0)}, loosest ${(slack * 100).toFixed(0)}%, turned ${(turn * 57).toFixed(0)} deg, climb after letting go ${(yEnd - k.y).toFixed(0)}, ended x ${ends[name].x | 0}`);
  assert.ok(slack < .12, 'string never piles up loose'); assert.ok(name === 'left' || d1 - d0 > 150, 'dheel carries the kite away');
}
assert.ok(ends.right.x - ends.left.x > 60, 'the nose steers the slide');

/* ---------- dheel sends the kite far away, reel brings it back ---------- */
{ const k = mk(), w = wind(68, .4), log = []; let t = fly(k, 4, w); const x0 = k.x;
  for (let s = 0; s < 12; s++) { t = fly(k, 1, w, t, k => { k.let = true; }); log.push(`${Math.round((k.L + k.z) * .9)} m at ${S.near(k.z).toFixed(2)}x`); }
  console.log('dheel each second:', log.join(', ')); assert.ok(S.near(k.z) < .4, 'far away it looks about a third as big'); assert.ok(k.L + k.z <= S.SMAX + 1); assert.ok(Math.abs(k.x - x0) < 700);
  console.log(`far kite rests ${Math.round(k.y - TOP)} below the top`); assert.ok(k.y > 60 && k.y < 450, 'a far kite stays in clear sky');
  assert.ok(S.bite(k) < 1, 'an empty firki cannot saw'); k.let = false; let back = 0; while (k.z > 0 && back < 20) { t = fly(k, .1, w, t, k => { k.reel = true; }); back += .1; }
  console.log(`reeled back in ${back.toFixed(1)} s`); assert.ok(back < 7); }
/* ---------- pech: pull close in, dheel far out ---------- */
{ const b = (z, o) => S.bite({ L: 700, z, ten: 1, pull: false, let: false, ...o }), P = { pull: true }, D = { let: true, ten: .06 };
  console.log(`bite close: pull ${b(0, P).toFixed(2)}, dheel ${b(0, D).toFixed(2)}; far: pull ${b(1600, P).toFixed(2)}, dheel ${b(1600, D).toFixed(2)}; still ${b(0, { ten: .6 })}`);
  assert.ok(b(0, P) > b(0, D)); assert.ok(b(1600, D) > b(1600, P)); assert.ok(b(0, { ten: .6 }) < 1); }

/* ---------- cross wind: both sides of the sky are playable ---------- */
const trip = (a, dir, dheel) => { const w = wind(68, a), k = mk(); k.R = 1000; k.x = k.hx; k.y = k.hy - 450; for (let i = 0; i < 1200; i++) { const gx = k.hx + dir * 500, gy = k.hy - 450; k.aim = Math.atan2(gy - k.y, gx - k.x); k.pull = true; S.stepKite(k, i, w); if ((k.x - k.hx) * dir > 450) return i / 60; } return Infinity; };
for (const a of [.15, .4, .85]) {
  const dn = trip(a, 1), up = trip(a, -1); console.log(`wind lean ${(a * 57.3).toFixed(0)} deg: 500 across with the wind ${dn.toFixed(1)} s, against ${up.toFixed(1)} s`);
  assert.ok(up < 3 && up / dn < 1.8, 'against the wind is slower, not a struggle');
}
{ const w = { v0: 68, v1: 68, a0: .7, a1: -.7, t0: 1, t1: 17 }; let min = 1e9; for (let t = 0; t < 20; t += .1) min = Math.min(min, S.windAt(w, t, 300).v); assert.ok(min > 50, 'no dead calm while turning'); }

/* ---------- a loose string gives a weak pull ---------- */
const tug = ten => { const k = mk(), w = wind(68, .4); fly(k, 4, w); k.ten = ten; k.aim = Math.PI; k.nose = Math.PI; k.phi = S.ad(Math.PI, Math.atan2(k.y - k.hy, k.x - k.hx)); const x = k.x; k.pull = true; fly(k, .3, w, 240); return x - k.x; };
console.log(`first 0.3 s of a pull: tight ${tug(.6).toFixed(0)}, loose ${tug(.05).toFixed(0)}`); assert.ok(tug(.6) > tug(.05) * 1.1);

/* ---------- every paper, tail and style rests in the sky ---------- */
for (const paper of [0, 1, 2]) for (const tail of [0, 3]) for (const style of ['easy', 'classic']) for (const a of [-.85, 0, .85]) {
  const k = mk({ paper, tail, style }); let t = fly(k, 20, wind(62, a)); assert.ok(k.roof - k.y > 250, `rests high: ${paper} ${tail} ${style} ${a} ${k.roof - k.y | 0}`);
}
/* ---------- end roofs are not pinned to the side ---------- */
for (const [fx, a] of [[.12, -.7], [.88, .7], [.12, -.35]]) for (const let_ of [false, true]) { const k = mk({}, fx); fly(k, 6, wind(70, a), 0, k => { k.let = let_; }); const gap = Math.min(k.x, W - k.x); console.log(`end roof ${fx}, wind ${a}${let_ ? ', dheel' : ''}: ${gap | 0} from the side`); assert.ok(gap > 60, 'not stuck at the edge'); }
/* ---------- bots spread over the sky ---------- */
{ const ks = [0, 1, 2, 3].map(i => { const k = S.newKite(i, i, cleanProf({ paper: 1, tail: 1 }), .12 + .25 * i); S.spawnKite(k, .5); return k; }), w = wind(68, .4); let n = 0, top = 0, side = 0, ys = 0;
  for (let t = 0; t < 180 * 60; t++) for (const k of ks) { S.ai(k, DT, ks); S.stepKite(k, t, w); S.stepRope(k, DT, .5); n++; ys += k.y; if (k.y <= TOP + 31) top++; if (k.x <= 31 || k.x >= W - 31) side++; }
  console.log(`bots: at the ceiling ${(100 * top / n).toFixed(0)}%, at a side ${(100 * side / n).toFixed(0)}%, average height ${(ys / n) | 0}`); assert.ok(top / n < .15); }
console.log('flight tests passed');
