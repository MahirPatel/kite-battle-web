// Scoring, warm-ups, floating kites, the golden patang and the final 30 s. node test/rules.test.js
import assert from 'node:assert/strict';
import { Room } from '../src/room.js';
import { HZ, W, WARMUP, QUICK_WARMUP, FINAL, FLOAT_S, GOLD_S, GOLD_GAP, SNAP_EVERY, PROTO, MAN } from '../public/js/shared/config.js';
import { ai, newKite, spawnKite, windSpeed, windAngle } from '../public/js/shared/sim.js';
import { cleanProf } from '../public/js/shared/config.js';

let T = 1e9;
const now = () => T;
const msg = (c, m) => c.onMessage(JSON.stringify(m));
const join = (room, name, prof = {}) => {
  const s = { out: [], send: m => s.out.push(JSON.parse(m)), close() {} }, c = room.connect(s);
  msg(c, { t: 'hello', v: PROTO, name, prof }); const w = s.out.find(m => m.t === 'welcome');
  return { s, c, id: w.you, p: room.players.get(w.you) };
};
const all = (j, t) => j.s.out.filter(m => m.t === t), last = (j, t) => all(j, t).at(-1);
const run = (room, sec) => { for (let i = 0, n = Math.round(sec * HZ); i < n; i++) room.step(); };
const make = (n = 2, profs = []) => { const r = new Room('RULE', { manual: true, now }); return [r, ...Array.from({ length: n }, (_, i) => join(r, 'P' + i, profs[i]))]; };
const battle = (r, host) => { msg(host.c, { t: 'start', quick: true }); run(r, QUICK_WARMUP); assert.equal(r.phase, 'battle'); };
const info = (r, j) => r.info().players.find(p => p.id === j.id);
const line = (x0, y0, x1, y1) => Array.from({ length: 24 }, (_, i) => ({ x: x0 + (x1 - x0) * i / 23, y: y0 + (y1 - y0) * i / 23 }));

/* ---------- warm-up lengths ---------- */
{
  const [r, A] = make(2), warm = m => { msg(A.c, { t: 'start', ...m }); return r.info().warm; };
  assert.equal(warm({ quick: true }), QUICK_WARMUP); run(r, QUICK_WARMUP - .1); assert.equal(r.phase, 'warmup'); run(r, .1); assert.equal(r.phase, 'battle');
  msg(A.c, { t: 'end' });
  assert.equal(warm({ quick: 'yes' }), WARMUP, 'a quick start does not count as practice');
  run(r, 5); msg(A.c, { t: 'end' }); assert.equal(r.phase, 'lobby');
  assert.equal(warm({}), WARMUP, 'neither does half a practice');
  run(r, WARMUP); assert.equal(r.phase, 'battle'); msg(A.c, { t: 'end' });
  assert.equal(warm({}), QUICK_WARMUP, 'everyone has practised'); msg(A.c, { t: 'end' });
  msg(A.c, { t: 'bot', add: true }); assert.equal(warm({}), QUICK_WARMUP, 'bots need no practice'); msg(A.c, { t: 'end' });
  join(r, 'New'); assert.equal(warm({}), WARMUP, 'someone new gets a full practice');
}

/* ---------- points, streaks and revenge ---------- */
{
  const [r, A, B, C] = make(3); battle(r, A);
  const cut = (v, by) => { r.cut(v.p, by.p, 12, 'pull'); const m = last(A, 'cut'); return [m.pts, m.n, m.rev]; };
  assert.deepEqual(cut(B, A), [1, 1, false]); assert.deepEqual(cut(C, A), [1, 2, false], 'the streak grows');
  assert.deepEqual(cut(A, B), [2, 1, true], 'revenge is worth one more');
  assert.deepEqual(cut(A, B), [1, 2, false], 'revenge counts once per grudge');
  assert.deepEqual(cut(C, A), [1, 1, false], 'being cut resets the streak');
  assert.deepEqual(cut(B, A), [2, 2, true]);
  const a = info(r, A); assert.deepEqual([a.pts, a.cuts, a.lost, a.loot], [5, 4, 2, 0]);
  assert.deepEqual(Object.keys(last(A, 'cut')).sort(), ['by', 'how', 'i', 'n', 'pts', 'rev', 't', 'v', 'x', 'y']);
  // Grudges do not survive a player leaving, or the round.
  assert.equal(C.p.grudge, A.id); msg(A.c, { t: 'leave' }); assert.equal(C.p.grudge, 0); assert.ok(!r.floats.some(f => f.v === A.id));
  cut2(r, B, C); msg((r.host === B.id ? B : C).c, { t: 'end' });
  assert.equal(info(r, C).pts, 1, 'points stay on the result screen'); assert.equal(B.p.grudge, 0);
  battle(r, r.host === B.id ? B : C); assert.equal(info(r, C).pts, 0); assert.equal(C.p.streak, 0);
}
function cut2(r, v, by) { r.cut(v.p, by.p, 12, 'manja'); }

/* ---------- why a pech was lost ---------- */
{
  const why = (win, lose, mw = 1, ml = 1) => {
    const [r, A, B] = make(2, [{ manja: mw }, { manja: ml }]); battle(r, A);
    const idle = { pull: false, let: false, ten: .5, cut: false };
    Object.assign(A.p.kite, idle, { hp: 1 }, win, { rope: line(100, 800, 900, 100) }); Object.assign(B.p.kite, idle, { hp: .02 }, lose, { rope: line(900, 800, 100, 100) });
    for (let i = 0; i < 600 && !B.p.kite.cut; i++) r.pech([A.p, B.p]);
    assert.ok(B.p.kite.cut && !A.p.kite.cut); return last(A, 'cut').how;
  };
  assert.equal(why({ pull: true, ten: .95 }, {}), 'pull');
  assert.equal(why({ let: true, ten: .06 }, {}), 'dheel');
  assert.equal(why({}, { ten: .06 }), 'loose');
  assert.equal(why({}, {}), 'manja');
  const worth = MAN.map(m => m.sh * m.st); assert.ok(Math.max(...worth) / Math.min(...worth) < 1.1, 'no manja is a bad choice: ' + worth);
  assert.equal(why({ pull: true, ten: .95 }, { pull: true, ten: .95 }), 'pull');
}

/* ---------- catching floating kites ---------- */
// Holds a floating kite still beside a string and says when it is caught.
const hold = (r, f, j, sec, set = {}, off = 10) => {
  for (let i = 0; i < Math.round(sec * HZ / SNAP_EVERY); i++) {
    for (const p of r.players.values()) p.kite.rope = [{ x: 0, y: 2000 }, { x: 1, y: 2000 }];
    j.p.kite.cut = false; j.p.kite.pull = false; Object.assign(j.p.kite, set, { rope: line(800, 700, 800, 100) });
    Object.assign(f, { x: 800 + off, y: 300, y0: 300, vx: 0, vy: 0, left: Math.max(f.left, 1) }); f.dir = 0;
    r.sky([...r.players.values()]); if (!r.floats.includes(f)) return true;
  }
  return false;
};
{
  const [r, A, B, C] = make(3); battle(r, A); r.nextGold = Infinity;
  r.cut(B.p, A.p, 12, 'pull'); const f = r.floats[0]; assert.equal(f.v, B.id);
  run(r, .05); assert.deepEqual([last(A, 's').fk[0].length, last(A, 's').fk[0][0], last(A, 's').fk[0][3], last(A, 's').fk[0][4]], [6, f.id, 0, B.id]);
  assert.equal(hold(r, f, B, 2), false, 'you cannot catch your own kite');
  const P = { pull: true }; assert.equal(hold(r, f, C, 1), false, 'a string that just hangs there catches nothing'); hold(r, f, C, .1, P, 60);
  assert.equal(hold(r, f, C, .3, P), false, 'not before 0.4 s'); assert.equal(hold(r, f, C, .1, P, 60), false); assert.equal(hold(r, f, C, .3, P), false, 'drifting away starts again');
  assert.equal(hold(r, f, C, .1, { cut: true }), false, 'a cut kite catches nothing'); assert.equal(hold(r, f, C, .4, P), true);
  const m = last(A, 'loot'); assert.deepEqual([m.id, m.by, m.v, m.gold, m.pts], [f.id, C.id, B.id, false, 1]); assert.deepEqual([info(r, C).loot, info(r, C).pts, info(r, C).cuts], [1, 1, 0]);
  // Golden patang: only a pull catches it.
  r.addGold(); let g = r.floats.at(-1); assert.equal(hold(r, g, A, 2), false, 'gold needs a pull'); assert.equal(hold(r, g, A, .1, { pull: true }), true);
  assert.deepEqual([last(B, 'loot').gold, last(B, 'loot').v, last(B, 'loot').pts], [true, 0, 3]);
  // Everything doubles in the final.
  for (const p of r.players.values()) { p.kite.cut = false; p.kite.rope = [{ x: 0, y: 2000 }, { x: 1, y: 2000 }]; }
  r.tick = r.end - FINAL * HZ - 1; r.step(); assert.ok(r.final && r.info().final);
  r.cut(A.p, B.p, 12, 'pull'); assert.deepEqual([last(A, 'cut').pts, last(A, 'cut').rev], [4, true]); r.cut(C.p, B.p, 12, 'pull'); assert.equal(last(A, 'cut').pts, 2);
  g = r.floats.find(f => f.v === C.id); assert.equal(hold(r, g, B, 1, { pull: true }), false, 'whoever cut it waits a moment'); assert.ok(hold(r, g, B, 2, { pull: true })); assert.equal(last(A, 'loot').pts, 2);
  r.addGold(); g = r.floats.at(-1); assert.ok(hold(r, g, B, 1, { pull: true })); assert.equal(last(A, 'loot').pts, 6);
}

/* ---------- kites are lost in time, and the sky is cleared between phases ---------- */
{
  const [r, A, B, C] = make(3); battle(r, A); r.nextGold = Infinity;
  r.cut(B.p, A.p, 12, 'pull'); const f = r.floats[0]; Object.assign(f, { x: 800, y: 100 }); const y0 = f.y; let secs = 0;
  while (r.floats.length && secs < 20) { for (const p of r.players.values()) p.kite.cut = true, p.kite.respawn = 9; r.step(); secs += 1 / HZ; }
  assert.ok(Math.abs(secs - FLOAT_S) < .2, 'lost after ' + secs); assert.ok(f.y > y0 + 150 && f.x > 0 && f.x < W); assert.equal(all(A, 'loot').length, 0);
  while (r.tick % SNAP_EVERY) r.step(); run(r, .1); assert.ok(!('fk' in last(A, 's')), 'no fk while the sky is empty');
  r.cut(B.p, A.p, 12, 'pull'); r.cut(C.p, A.p, 12, 'pull'); r.addGold(); msg(B.c, { t: 'leave' });
  assert.deepEqual(r.floats.map(f => f.v), [C.id, 0], 'the floating kite of someone who left goes too'); run(r, 1);
  msg(A.c, { t: 'end' }); assert.equal(r.floats.length, 0); assert.equal(r.final, false); assert.equal(C.p.grudge, 0);
  msg(A.c, { t: 'start' }); run(r, 5); assert.ok(r.phase === 'warmup' && !r.floats.length); assert.ok(!('fk' in last(A, 's')));
}

/* ---------- the final: told once, wind grows smoothly even in the middle of a change ---------- */
for (const at of [3, 12, 40]) {
  const [r, A] = make(1); r.round = 120; battle(r, A); r.nextShift = r.end - (FINAL + at) * HZ;
  let ps = windSpeed(r.wind, r.tick / HZ), pa = windAngle(r.wind, r.tick / HZ), top = 0;
  while (r.phase === 'battle') { r.step(); const t = r.tick / HZ, s = windSpeed(r.wind, t), a = windAngle(r.wind, t); assert.ok(Math.abs(s - ps) < .1 && Math.abs(a - pa) < .01, 'no jump in the wind'); assert.ok(s > 50); ps = s; pa = a; if (r.final) top = Math.max(top, s); }
  assert.equal(all(A, 'final').length, 1); assert.ok(top > 72 && top <= 90.01, 'final wind ' + top); assert.equal(r.final, false);
}

/* ---------- bots leave floating kites alone in the warm-up ---------- */
{
  const k = newKite(1, 2, cleanProf({}), .5), f = { id: 1, gold: true, v: 0, x: 900, y: 200, vx: 0, vy: 0 }; spawnKite(k);
  ai(k, 1 / HZ, [k], true, 2, [f]); assert.ok(!k.prey && !k.seen);
  const rate = lvl => { let n = 0; for (let i = 1; i <= 2000; i++) { k.prey = null; k.seen = 0; ai(k, 1 / HZ, [k], false, lvl, [f]); if (k.prey) n++; } return n / 2000; };
  const v = [0, 1, 2].map(rate); assert.ok(v[0] > 0 && v[0] < v[1] && v[1] < v[2] && v[2] < 1, 'harder bots chase more: ' + v);
}

/* ---------- Easy bots are often slow in a pech, Normal ones sometimes, Hard ones never ---------- */
{
  const k = newKite(1, 2, cleanProf({}), .5); spawnKite(k);
  const still = lvl => { let n = 0; for (let i = 0; i < 1000; i++) { k.inP = false; ai(k, 1 / HZ, [k], false, lvl); k.inP = true; ai(k, 1 / HZ, [k], false, lvl); const a = k.pull || k.let; for (let j = 0; j < 5; j++) { ai(k, 1 / HZ, [k], false, lvl); assert.equal(k.pull || k.let, a, 'decided once for each pech'); } if (!a) n++; } return n / 1000; };
  assert.ok(Math.abs(still(0) - .5) < .1); assert.ok(Math.abs(still(1) - .25) < .1); assert.equal(still(2), 0);
}

/* ---------- a node without crypto.randomUUID (plain http page) ---------- */
{
  const d = Object.getOwnPropertyDescriptor(globalThis, 'crypto');
  for (const c of [undefined, { getRandomValues: a => a.map((_, i) => i * 7 + 1) }]) { Object.defineProperty(globalThis, 'crypto', { value: c, configurable: true, writable: true }); const [r, A] = make(1); assert.match(last(A, 'welcome').token, /^[0-9a-f]{32}$/); }
  Object.defineProperty(globalThis, 'crypto', d);
}

/* ---------- full bot battles at every level ---------- */
for (const lvl of [0, 1, 2]) {
  const [r, A] = make(1); r.lvl = lvl; r.round = 180; for (let i = 0; i < 5; i++) r.addBot(); battle(r, A);
  const gold = []; let most = 0; const ids = new Set(), t0 = performance.now();
  for (let i = 0; i < 180 * HZ + 5; i++) {
    r.step(); most = Math.max(most, r.floats.length);
    for (const f of r.floats) { assert.ok(Number.isFinite(f.x + f.y + f.left) && f.x >= -41 && f.x <= W + 41 && f.y > -100 && f.y < 800); if (f.gold && !ids.has(f.id)) { ids.add(f.id); gold.push(i / HZ); } }
    assert.ok(r.floats.filter(f => f.gold).length <= 1);
  }
  const ms = performance.now() - t0; assert.equal(r.phase, 'result');
  const cuts = all(A, 'cut'), loots = all(A, 'loot'), ps = r.info().players, sum = f => ps.reduce((s, p) => s + p[f], 0), how = {};
  for (const c of cuts) { how[c.how] = (how[c.how] || 0) + 1; assert.ok(['pull', 'dheel', 'loose', 'manja'].includes(c.how) && c.n >= 1); }
  assert.equal(sum('pts'), [...cuts, ...loots].reduce((s, m) => s + m.pts, 0), 'points add up'); assert.equal(sum('cuts'), cuts.length); assert.equal(sum('lost'), cuts.length); assert.equal(sum('loot'), loots.length);
  for (const p of r.players.values()) assert.ok(Number.isFinite(p.kite.x + p.kite.y + p.kite.L + p.kite.R + p.pts + p.best + p.out));
  assert.ok(gold.length >= 2 && gold.length <= 5, 'golden patangs: ' + gold); gold.slice(1).forEach((g, i) => assert.ok(g - gold[i] >= GOLD_GAP[0] - .1 && g - gold[i] <= GOLD_GAP[1] + .1));
  for (const l of loots) assert.notEqual(l.by, l.v);
  console.log(`level ${lvl}: ${cuts.length} cuts ${JSON.stringify(how)}, caught ${loots.filter(l => !l.gold).length} of ${cuts.length} cut kites and ${loots.filter(l => l.gold).length} of ${gold.length} golden, points ${ps.map(p => p.pts).join('/')}, most floating ${most}, ${(ms / (180 * HZ) * 1000).toFixed(0)} us a step`);
}
console.log('rules tests passed');
