// Runs the real room logic in Node with fake players and a fake clock: node test/room.test.js
import assert from 'node:assert/strict';
import { Room, GRACE_MS, HELLO_MS, SILENT_MS, IDLE_MS, HOST_IDLE_MS } from '../src/room.js';
import { HZ, WARMUP, PROTO, CLOSE, MAX_KITES, MAX_WATCHERS } from '../public/js/shared/config.js';
import { LMAX, windSpeed } from '../public/js/shared/sim.js';

let T = 1e9;                                    // fake clock in ms, moved by hand
const now = () => T;
const sock = () => { const s = { out: [], closed: null, send: m => s.out.push(JSON.parse(m)), close: (c, r) => { s.closed = [c, r]; } }; return s; };
const last = (s, t) => [...s.out].reverse().find(m => m.t === t);
const count = (s, t) => s.out.filter(m => m.t === t).length;
const msg = (c, m) => c.onMessage(JSON.stringify(m));
const join = (room, name, extra = {}) => { const s = sock(), c = room.connect(s); msg(c, { t: 'hello', v: PROTO, name, ...extra }); return { s, c, w: last(s, 'welcome') }; };
const gaps = xs => { const v = xs.slice().sort((p, q) => p - q); return v.slice(1).map((x, i) => x - v[i]); };
const run = (room, sec) => { for (let i = 0; i < sec * HZ; i++) room.step(); };

/* ---------- joining, cleaning and versions ---------- */
const room = new Room('TEST', { manual: true, now });
const A = join(room, '  Chirag <b> ', { prof: { look: { c: ['#ff0000', '#00ff00', 'bad'], p: 'star' }, paper: 2, tail: 3, manja: 9 } });
const wa = A.w, ca = A.c, a = A.s;
assert.ok(wa, 'host gets a welcome');
const me = wa.room.players[0];
assert.equal(me.name, 'Chirag b', 'name is cleaned');
assert.deepEqual(me.prof.look.c, ['#e5266e', '#fff4e0', '#ffb627'], 'bad colours fall back to defaults');
assert.equal(me.prof.look.p, 'star'); assert.equal(me.prof.paper, 2); assert.equal(me.prof.manja, 0); assert.equal(me.prof.tail, 3);
assert.equal(wa.room.host, wa.you, 'creator is host');

{ const s = sock(), c = room.connect(s); msg(c, { t: 'hello', name: 'Old page' });
  assert.equal(s.closed && s.closed[0], CLOSE.update, 'a page from an older version is asked to reload'); assert.match(last(s, 'error').m, /reload/); }
{ const s = sock(), c = room.connect(s); msg(c, { t: 'hello', v: PROTO, name: { toString: 1 }, prof: { look: { c: [['#fff'], 1, null], tc: [] }, paper: '2' } });
  assert.equal(last(s, 'welcome').room.players.at(-1).name, 'Player', 'odd names and profiles do not break anything'); msg(c, { t: 'leave' }); }

const B = join(room, 'Riya'), cb = B.c, b = B.s, wb = B.w;
assert.equal(wb.room.players.length, 2);
msg(cb, { t: 'start' });
assert.equal(room.phase, 'lobby', 'only the host can start');

msg(ca, { t: 'bot', add: true }); msg(ca, { t: 'bot', add: true });
msg(ca, { t: 'set', round: 120, tod: 'night', lvl: 2 });
assert.equal(room.players.size, 4); assert.equal(room.round, 120); assert.equal(room.tod, 'night'); assert.equal(room.lvl, 2);
const bots = [...room.players.values()].filter(p => p.bot);
assert.notEqual(bots[0].name.toLowerCase(), 'riya', 'bots never take a player\'s name');
assert.notEqual(bots[0].prof.look.p + bots[0].prof.look.c[0], bots[1].prof.look.p + bots[1].prof.look.c[0], 'bots fly different kites');

// Players are spread across the rooftops, not bunched together.
const fxs = [...room.players.values()].map(p => p.fx);
assert.ok(Math.min(...gaps(fxs)) * 1600 > 400, 'four players stand at least 400 apart, got ' + fxs);

/* ---------- warm-up: controls, bad input, locked kites ---------- */
msg(ca, { t: 'start' });
assert.equal(room.phase, 'warmup');
const t0 = room.tick;
msg(ca, { t: 'in', k: t0 + 1, a: -1571, u: 0, f: 1 });
run(room, 1);
const k = room.players.get(wa.you).kite;
assert.ok(k.pull, 'server applied the pull input');
assert.ok(last(a, 's').ks.length === 4, 'snapshots carry every kite');

// Crafted controls used to freeze the whole room. Now every field is checked.
const snaps0 = count(b, 's');
for (const bad of [{ u: { valueOf: 0, toString: 0 } }, { f: { valueOf: 0 } }, { a: '1e999' }, { a: 1e300 }, { k: 1e12 }, { k: -1e12 }, { f: 'x', u: [] }])
  msg(cb, { t: 'in', k: room.tick + 1, a: null, u: 0, f: 0, ...bad });
run(room, 1);
assert.ok(count(b, 's') - snaps0 >= 19, 'the room keeps running after odd inputs');
for (const p of room.players.values()) assert.ok(Number.isFinite(p.kite.x) && Number.isFinite(p.kite.L), 'kites stay valid');

// Kite and style changes wait for the next round (no switching to Classic mid-pech).
msg(cb, { t: 'prof', prof: { ...wb.room.players[1].prof, style: 'classic', manja: 0 } });
assert.equal(room.players.get(wb.you).prof.style, 'easy', 'style is locked during a round');
msg(ca, { t: 'bot', add: true }); msg(ca, { t: 'set', round: 300 });
assert.equal(room.players.size, 4, 'no bots added mid-round'); assert.equal(room.round, 120, 'no settings changed mid-round');

run(room, WARMUP);
assert.equal(room.phase, 'battle', 'warm-up turns into the battle');
for (const p of room.players.values()) assert.ok(Math.abs(p.kite.x - p.kite.hx) < 400, 'kite starts near its own roof');
console.log('kite gaps at battle start:', gaps([...room.players.values()].map(p => p.kite.x)).map(Math.round).join(', '));

/* ---------- a full battle ---------- */
let lowest = -1e9, flips = 0, minWind = 1e9, firstPech = null;
const sign0 = Math.sign(room.wind.a1);
for (let i = 0; i < 120 * HZ + 5; i++) {
  room.step();
  if (firstPech == null && room.pt.size) firstPech = (room.tick - (room.end - room.round * HZ)) / HZ;
  for (const p of room.players.values()) if (!p.kite.cut) lowest = Math.max(lowest, p.kite.y - p.kite.roof);
  if (Math.sign(room.wind.a1) !== sign0) flips = 1;
  minWind = Math.min(minWind, windSpeed(room.wind, room.tick / HZ));
}
const cuts = [...room.players.values()].reduce((s, p) => s + p.cuts, 0);
assert.equal(room.phase, 'result', 'round ends');
console.log(`first pech ${firstPech == null ? 'never' : firstPech.toFixed(1) + ' s'} into the battle; string max ${LMAX}, lowest kite ${Math.round(-lowest)} above its roof, cuts ${cuts}, wind flipped ${!!flips}, calmest wind ${minWind.toFixed(1)}`);
assert.ok(firstPech == null || firstPech > 1, 'nobody is tangled the moment the battle starts');
assert.ok(-lowest >= 129, 'kites stay above the roofs');
assert.ok(minWind > 50, 'the wind never dies away, even while it changes sides');
assert.equal(room.players.get(wb.you).prof.style, 'classic', 'the saved style change applies once the round is over');

/* ---------- reconnecting ---------- */
msg(ca, { t: 'start' }); run(room, 1);
msg(ca, { t: 'in', k: room.tick + 1, a: null, u: 0, f: 2 }); run(room, .2);
ca.onClose();
assert.equal(room.host, wb.you, 'the host role moves at once to someone still connected');
assert.equal(room.players.get(wa.you).cur.f, 0, 'a dropped player lets go of the controls');
const A2 = join(room, 'x', { token: wa.token });
assert.equal(A2.w.you, wa.you, 'reconnect gets the same kite back');
assert.equal(room.players.get(wa.you).cur.f, 0, 'old controls are not replayed after reconnecting');
assert.equal(room.host, wb.you, 'the new host keeps the role');
const A3 = join(room, 'x', { token: wa.token });
assert.equal(A2.s.closed && A2.s.closed[0], CLOSE.replaced, 'opening the room in a second tab closes the first one');
const ca2 = A3.c;
msg(cb, { t: 'end' });
assert.equal(room.phase, 'lobby', 'host ends practice');

/* ---------- shouts and the flood guard ---------- */
msg(ca2, { t: 'shout', i: 0 }); msg(ca2, { t: 'shout', i: 1 }); msg(ca2, { t: 'shout', i: 99 });
assert.equal(count(b, 'sh'), 1, 'shouts are limited to one every 1.2 s');
T += 1300; msg(ca2, { t: 'shout', i: 2 });
assert.equal(last(b, 'sh').i, 2);
{ const F = join(new Room('FLOOD', { manual: true, now }), 'Spammer'); for (let i = 0; i < 160; i++) msg(F.c, { t: 'ping', c: 1 });
  assert.equal(F.s.closed && F.s.closed[0], CLOSE.flood, 'a flooding connection is closed'); }

/* ---------- full room: bots step aside, then people watch and take free kites ---------- */
msg(cb, { t: 'bot', add: true }); msg(cb, { t: 'bot', add: true });
const people = []; for (let i = 0; i < 4; i++) people.push(join(room, 'P' + i));
assert.equal([...room.players.values()].filter(p => p.bot).length, 0, 'bots make way for people');
assert.equal(room.players.size, MAX_KITES);
const W1 = join(room, 'Watcher');
assert.ok(W1.w.watch, 'the seventh person watches');
assert.equal(last(b, 'room').room.watchers[0].name, 'Watcher', 'everyone sees who is watching');
const dupe = join(room, 'riya');
assert.equal(last(dupe.s, 'room').room.watchers.at(-1).name, 'riya 2', 'duplicate names get a number');
const more = []; for (let i = 0; i < MAX_WATCHERS - 2; i++) more.push(join(room, 'W' + i));
const extra = join(room, 'Too many');
assert.equal(extra.s.closed && extra.s.closed[0], CLOSE.full, 'beyond 10 watchers the room is full');
msg(people[0].c, { t: 'leave' });
assert.equal(people[0].s.closed && people[0].s.closed[0], CLOSE.left, 'leaving closes the connection');
msg(people[0].c, { t: 'hello', v: PROTO, name: 'Ghost' });
assert.ok(![...room.players.values()].some(p => p.name === 'Ghost'), 'a closed connection cannot join again');
const seat = last(W1.s, 'welcome');
assert.ok(seat.you && seat.note === 'seat', 'the first watcher gets the free kite');

/* ---------- timeouts that protect the free plan ---------- */
{
  const r = new Room('TIME', { manual: true, now });
  const quiet = sock(); r.connect(quiet);
  const H = join(r, 'Host'), G = join(r, 'Guest');
  T += HELLO_MS + 1000; msg(H.c, { t: 'ping', c: 1 }); msg(G.c, { t: 'set', tod: 'night' }); r.housekeep();
  assert.equal(quiet.closed && quiet.closed[0], CLOSE.noHello, 'a connection that never says hello is closed');
  // The host stops doing anything (only pings): an active player takes over.
  for (let i = 0; i < 7; i++) { T += 10000; msg(H.c, { t: 'ping', c: 1 }); msg(G.c, { t: 'prof', prof: {} }); r.housekeep(); }
  assert.equal(r.host, G.w.you, 'an idle host hands over to an active player');
  // A connection that goes completely silent is dropped, and the kite is freed after the grace period.
  T += SILENT_MS + 1000; msg(G.c, { t: 'ping', c: 1 }); r.housekeep();
  assert.equal(H.s.closed && H.s.closed[0], CLOSE.silent, 'a silent connection is dropped');
  assert.equal(r.players.size, 2, 'the dropped player keeps their kite for a while');
  for (let i = 0; i < GRACE_MS / 10000 + 1; i++) { T += 10000; msg(G.c, { t: 'ping', c: 1 }); r.housekeep(); }
  assert.equal(r.players.size, 1, 'after the grace period the kite is freed');
  // Nobody plays for 8 minutes: the room closes so it stops using the daily allowance.
  for (let i = 0; i < IDLE_MS / 10000 + 2; i++) { T += 10000; msg(G.c, { t: 'ping', c: 1 }); r.housekeep(); }
  assert.equal(G.s.closed && G.s.closed[0], CLOSE.idle, 'an idle room closes');
  assert.equal(r.players.size, 0); assert.ok(HOST_IDLE_MS < IDLE_MS);
}

/* ---------- restarted rooms and the pech tie ---------- */
{
  const r = new Room('BACK', { manual: true, now, restored: true });
  assert.equal(join(r, 'Me', { token: 'old-token' }).w.note, 'restarted', 'after a restart old players are told why they are new');
  assert.equal(join(new Room('GONE', { manual: true, now }), 'Me', { token: 'old-token' }).w.note, 'expired');
}
{
  const r = new Room('TIES', { manual: true, now }), P = join(r, 'One'), Q = join(r, 'Two');
  msg(P.c, { t: 'start' }); run(r, WARMUP + .1); assert.equal(r.phase, 'battle');
  const pa = r.players.get(P.w.you), pb = r.players.get(Q.w.you), line = (x0, y0, x1, y1) => Array.from({ length: 24 }, (_, i) => ({ x: x0 + (x1 - x0) * i / 23, y: y0 + (y1 - y0) * i / 23 }));
  const lose = { a: 0, b: 0 };
  for (let i = 0; i < 400; i++) {
    for (const p of [pa, pb]) Object.assign(p.kite, { cut: false, hp: .0001, pull: true, let: false, x: 500, y: 300, z: 0, ten: 1 });
    if (i >= 200) pa.kite.hp = .00005;   // second half: the first joiner is weaker and must always be the one cut
    pa.kite.rope = line(100, 800, 900, 100); pb.kite.rope = line(900, 800, 100, 100); r.pt.clear();
    r.pech([pa, pb]);
    if (i < 200) { if (pa.kite.cut) lose.a++; if (pb.kite.cut) lose.b++; } else assert.ok(pa.kite.cut && !pb.kite.cut, 'the weaker string is cut');
  }
  assert.ok(lose.a > 50 && lose.b > 50, `an exact tie is a coin toss (first joiner cut ${lose.a}, second ${lose.b})`);
}

/* ---------- ending early and joining mid-round ---------- */
{
  const r2 = new Room('ENDS', { manual: true, now }), H = join(r2, 'Host'), G = join(r2, 'Guest');
  msg(H.c, { t: 'start' }); run(r2, WARMUP + .1);
  assert.equal(r2.phase, 'battle');
  msg(G.c, { t: 'end' }); assert.equal(r2.phase, 'battle', 'a guest cannot end the round');
  msg(H.c, { t: 'end' }); assert.equal(r2.phase, 'result', 'the host ends the round');
  msg(G.c, { t: 'leave' }); assert.equal(r2.players.size, 1, 'leaving removes the player');
  msg(H.c, { t: 'start' });
  join(r2, 'Late');
  const xs = [...r2.players.values()].map(p => p.fx);
  assert.ok(Math.min(...gaps(xs)) * 1600 > 300, 'late joiner keeps their distance, got ' + xs);
}
console.log('room tests passed');
