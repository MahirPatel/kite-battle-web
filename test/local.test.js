// Solo play against the real room rules, and everything saved on the device: node test/local.test.js
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { soloSocket } from '../public/js/solo.js';
import { createProgress, encodeChallenge, decodeChallenge, TITLES } from '../public/js/progress.js';
import { PROTO, cleanName } from '../public/js/shared/config.js';

const wait = ms => new Promise(r => setTimeout(r, ms));
const until = async (f, what, ms = 8000) => { const t = Date.now(); while (!f()) { if (Date.now() - t > ms) assert.fail('timed out: ' + what); await wait(10); } };

// Child run: a solo round closed in the middle must let Node exit by itself.
if (process.argv[2] === 'exit') {
  const ws = soloSocket(); let n = 0;
  ws.onopen = () => { ws.send(JSON.stringify({ t: 'hello', v: PROTO, name: 'Me' })); ws.send(JSON.stringify({ t: 'start', quick: true })); };
  ws.onmessage = e => { if (JSON.parse(e.data).t === 's' && ++n === 3) { ws.send(JSON.stringify({ t: 'prof', prof: {} })); ws.close(); console.log('closed'); } };
} else await main();

async function main() {
  /* ---------- solo: a page that can hide, and a clock that can jump ---------- */
  const doc = new EventTarget(); doc.hidden = false; globalThis.document = doc;
  let listeners = 0; for (const [k, d] of [['addEventListener', 1], ['removeEventListener', -1]]) { const f = doc[k].bind(doc); doc[k] = (...a) => { listeners += d; f(...a); }; }
  const hide = h => { doc.hidden = h; doc.dispatchEvent(new Event('visibilitychange')); };
  let skip = 0; const perf = performance.now.bind(performance); performance.now = () => perf() + skip;
  const open = () => {
    const ws = soloSocket(), o = { ws, out: [], closed: null, say: m => ws.send(JSON.stringify(m)) };
    o.last = t => o.out.findLast(m => m.t === t); o.count = t => o.out.filter(m => m.t === t).length;
    ws.onopen = () => { o.opened = true; o.say({ t: 'hello', v: PROTO, name: 'Me' }); };
    ws.onmessage = e => { assert.equal(typeof e.data, 'string'); o.out.push(JSON.parse(e.data)); };
    ws.onclose = e => { o.closed = e.code; };
    return o;
  };

  // http page without crypto.randomUUID
  const uuid = Object.getOwnPropertyDescriptor(Object.getPrototypeOf(crypto), 'randomUUID');
  Object.defineProperty(crypto, 'randomUUID', { value: undefined, configurable: true });
  const a = open();
  assert.equal(a.ws.readyState, 0); assert.ok(!a.opened, 'events never fire inside the call');
  assert.throws(() => a.ws.send('{}'), 'like a real socket before it opens');
  await until(() => a.last('welcome'), 'welcome');
  assert.ok(uuid && a.last('welcome').token, 'gets a token without crypto.randomUUID'); delete crypto.randomUUID;
  assert.equal(a.last('welcome').room.code, 'SOLO');
  assert.equal(a.last('welcome').room.host, a.last('welcome').you);

  a.say({ t: 'bot', add: true }); await wait(0);
  assert.equal(a.last('room').room.players.length, 2, 'bot joined');
  a.say({ t: 'ping', c: 7 }); await wait(0); assert.equal(a.last('pong').c, 7);
  a.say({ t: 'start', quick: true });
  await until(() => a.count('s') >= 5, 'snapshots');
  assert.equal(a.last('room').room.phase, 'warmup'); assert.equal(a.last('s').ks.length, 2);

  // Hidden for an hour, with the page still pinging now and then.
  hide(true); await wait(60);
  const k0 = a.last('s').k, s0 = a.count('s');
  for (let i = 0; i < 400; i++) { skip += 9000; a.say({ t: 'ping', c: i }); }
  await wait(1200);
  assert.equal(a.last('pong').c, 399, 'pings are answered while hidden');
  assert.equal(a.count('s'), s0, 'the game stands still while hidden');
  const p0 = a.count('pong'); hide(false); await Promise.resolve();
  assert.equal(a.count('pong'), p0 + 1, 'the page hears something the moment it wakes');
  await until(() => a.count('s') > s0 + 2, 'snapshots after the pause');
  assert.ok(a.last('s').k - k0 < 60, `no jump after hiding (${a.last('s').k - k0} steps)`);
  // Asleep for an hour without the page being told (laptop lid).
  const k1 = a.last('s').k; skip += 3600e3; await wait(1200);
  assert.ok(a.last('s').k > k1 && a.last('s').k - k1 < 120, `no jump after sleep (${a.last('s').k - k1} steps)`);
  assert.equal(a.closed, null); assert.equal(a.ws.readyState, 1, 'still connected after both');

  // Close in the middle of a round.
  const n = a.out.length; a.ws.close(1000); a.ws.close(); a.say({ t: 'start' });
  assert.equal(a.ws.readyState, 2); assert.equal(a.closed, null, 'onclose is asynchronous');
  await wait(300);
  assert.equal(a.closed, 1000); assert.equal(a.ws.readyState, 3); assert.equal(a.out.length, n, 'nothing arrives after close');
  assert.equal(listeners, 0, 'no listener left behind');

  // Closed before opening; the room hanging up; leaving.
  const b = open(); b.ws.close(); await wait(5); assert.ok(!b.opened); assert.equal(b.ws.readyState, 3);
  const c = open(); c.ws.onopen = () => c.say({ t: 'hello', v: -1 }); await wait(5);
  assert.equal(c.last('error').t, 'error', 'the reason arrives before the close'); assert.equal(c.closed, 4006); c.say({ t: 'ping', c: 1 });
  const d = open(); await wait(5); d.say({ t: 'leave' }); d.ws.close(); await wait(5); assert.equal(d.closed, 4009); assert.equal(listeners, 0);
  performance.now = perf; delete globalThis.document;
  const child = spawnSync(process.execPath, [new URL(import.meta.url).pathname, 'exit'], { timeout: 8000, encoding: 'utf8' });
  assert.equal(child.status, 0, 'no timer keeps the process alive: ' + child.stderr); assert.match(child.stdout, /closed/);

  /* ---------- progress ---------- */
  const mem = (o = {}) => ({ o, get: (k, v) => k in o ? JSON.parse(o[k]) : v, set: (k, v) => { o[k] = JSON.stringify(v); } });
  let date = new Date(2026, 11, 29, 12); const clock = () => new Date(date);
  const at = (y, m, dd) => { date = new Date(y, m - 1, dd, 12); };
  const ymd = () => `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}-${String(date.getDate()).padStart(2, '0')}`;
  const RD = { pts: 12, cuts: 8, lost: 1, loot: 1, rank: 1, players: 4, solo: true, secs: 180, lvl: 1, kites: 6 };

  { // Empty, then saved and loaded again
    const m = mem(), p = createProgress(m, clock);
    assert.deepEqual(p.title(), { name: 'Navo Khelaadi', gu: 'નવો ખેલાડી', next: 'Patangbaaz', need: 25, have: 0 });
    assert.deepEqual(p.album(), []); assert.ok(p.badges().every(x => x.got === false && x.name && x.text)); assert.equal(p.stats().cuts, 0);
    assert.ok(p.cut({ how: 'dheel', n: 1, rev: false }).some(x => x.kind === 'badge'), 'first cut badge');
    assert.ok(!p.round(RD).some(x => x.kind === 'best'), 'the very first round is not a record');
    const news = p.round({ ...RD, pts: 14 });
    assert.equal(news.find(x => x.kind === 'title').gu, 'પતંગબાજ'); assert.match(news.find(x => x.kind === 'best').text, /14 points/);
    const q = createProgress(m, clock); assert.deepEqual(q.stats(), p.stats()); assert.equal(q.title().have, 26);
    q.cut({ n: 1 }); p.cut({ n: 1 }); assert.equal(p.stats().cuts, 3, 'two tabs add up');
    p.round({ ...RD, pts: 9999 }); assert.equal(p.title().name, TITLES.at(-1)[1]); assert.equal(p.title().next, null); assert.ok(p.title().have >= p.title().need);
  }
  { // Streak record is announced once per streak
    const p = createProgress(mem(), clock); const best = k => p.cut({ n: k }).filter(x => x.kind === 'best').length;
    assert.deepEqual([1, 2, 3, 4].map(best), [0, 0, 1, 0]); p.lost(); assert.deepEqual([1, 2, 3, 4, 5, 6].map(best), [0, 0, 0, 0, 1, 0]); assert.equal(p.stats().bestStreak, 6);
  }
  { // Album
    const p = createProgress(mem(), clock), look = i => ({ c: ['#' + String(i).padStart(6, '0'), '#ffffff', '#000000'], p: 'moon', tc: '#ffffff' });
    assert.equal(p.loot({ look: look(1), owner: '<b>Riya' })[0].kind, 'new'); assert.equal(p.album()[0].from, 'bRiya');
    p.loot({ look: look(2), owner: 'Jay' }); assert.ok(!p.loot({ look: look(1), owner: 'Meera' }).some(x => x.kind === 'new'));
    assert.equal(p.album().length, 2); assert.equal(p.album()[0].n, 2); assert.equal(p.album()[0].from, 'Meera');
    p.loot({ gold: true }); p.loot({ gold: true, look: null, owner: 0 }); assert.equal(p.album()[0].n, 2); assert.ok(p.album()[0].gold);
    for (let i = 10; i < 100; i++) p.loot({ look: look(i), owner: 'X' }); assert.equal(p.album().length, 60); assert.equal(p.album()[0].look.c[0], '#000099');
    p.album()[0].look.c[0] = 'x'; assert.equal(p.album()[0].look.c[0], '#000099', 'callers cannot change the saved album');
  }
  { // Corrupt data and broken or full storage never throw
    const use = p => { p.cut(); p.cut(null); p.cut({ n: NaN, how: {} }); p.lost(); p.loot(); p.loot({ look: 5 }); p.loot({ look: { c: 1 }, owner: {} }); p.round(); p.round({ pts: 'x', rank: -1, secs: Infinity });
      p.title(); p.album(); p.daily(); p.daily('2026-02-31'); p.daily({}); p.badges(); return p.stats(); };
    const junk = [null, 5, 'x', [], [1], true, { tot: null, album: 5, badges: [], day: 'x', days: 7 }, { rev: 1e300, tot: { cuts: -4, points: 'NaN', rounds: 1.5 }, album: [null, 1, {}, { look: 3, at: 'x', n: -1, from: {} }], day: { d: '2026-99-99', have: {} }, days: { last: '2026-13-01', n: 'z' } }];
    for (const j of junk) { const t = use(createProgress(mem({ progress: JSON.stringify(j) }), clock)); assert.equal(t.cuts, 3, JSON.stringify(j)); assert.ok(Object.values(t).every(Number.isFinite)); }
    const boom = () => { throw new Error('QuotaExceededError'); };
    for (const x of [{ get: boom, set: boom }, { get: (k, v) => v, set: boom }, { get: (k, v) => v, set() {} }, undefined]) assert.equal(use(createProgress(x, clock)).cuts, 3, 'keeps counting in memory');
  }
  { // Daily: same for everyone, varied, reachable
    const p = createProgress(mem(), clock), q = createProgress(mem({ progress: '{"tot":{"points":99}}' }), clock); const ids = [];
    at(2026, 2, 1); for (let i = 0; i < 30; i++) { ids.push(p.daily(ymd()).id); assert.equal(q.daily(ymd()).id, ids[i]); at(2026, 2, i + 2); }
    assert.equal(new Set(ids.slice(0, 15)).size, 15, 'all 15 before any repeat'); assert.deepEqual(ids.slice(15), ids.slice(0, 15));
    at(2027, 1, 14); assert.equal(p.daily().id, 'uttarayan');
  }
  { // Five good rounds finish every challenge
    const play = p => { const news = []; for (let r = 0; r < 5; r++) { for (let i = 1; i <= 4; i++) news.push(...p.cut({ how: i % 2 ? 'dheel' : 'pull', n: i, rev: i === 1, final: i > 2 })); news.push(...p.loot({ look: { c: [] }, owner: 'Jay' }), ...p.loot({ gold: true }), ...p.round(RD)); } return news.filter(x => x.kind === 'daily').length; };
    const p = createProgress(mem(), clock); at(2026, 12, 20);   // crosses the year end and both festival days
    for (let i = 0; i < 40; i++) {
      at(2026, 12, 20 + i); assert.equal(p.daily().streak, i, 'yesterday keeps the run alive'); assert.equal(p.daily().done, false);
      assert.equal(play(p), 1, `${ymd()} ${p.daily().id} finishes exactly once`); assert.deepEqual([p.daily().done, p.daily().streak, p.daily().have], [true, i + 1, p.daily().goal]);
    }
    at(2027, 1, 30); assert.equal(p.daily().streak, 0, 'a missed day ends the run'); play(p); assert.equal(p.daily().streak, 1); assert.equal(p.stats().bestDays, 40);
    at(2028, 2, 28); play(p); at(2028, 2, 29); play(p); at(2028, 3, 1); play(p); assert.equal(p.daily().streak, 3, 'leap year');
    at(2028, 2, 29); play(p); at(2028, 3, 2); play(p); assert.equal(p.daily().streak, 4, 'flying west does not break the run');
    at(2040, 1, 1); play(p); at(2028, 3, 3); play(p); assert.equal(p.daily().streak, 1, 'a wrong clock does not block later days');
  }
  { // Goals fit the default game (2 minutes, 3 Easy bots): typical rounds of a casual and a weak player, measured with a simulated one
    const loot = (p, n) => { for (let i = 0; i < n; i++) p.loot({ look: { c: [] }, owner: 'Jay' }); };
    const casual = p => { ['dheel', 'pull', 'dheel', 'manja'].forEach((how, i) => p.cut({ how, n: i + 1, rev: !i })); p.lost(); ['pull', 'dheel', 'manja'].forEach((how, i) => p.cut({ how, n: i + 1, rev: !i, final: i > 0 })); p.lost(); p.lost();
      loot(p, 4); p.round({ ...RD, pts: 18, cuts: 7, lost: 3, loot: 4, rank: 2, secs: 120, lvl: 0 }); };
    const weak = p => { p.cut({ how: 'dheel', n: 1 }); p.lost(); p.cut({ how: 'pull', n: 1, rev: true }); p.lost(); loot(p, 1); p.round({ ...RD, pts: 6, cuts: 2, lost: 2, loot: 1, rank: 4, secs: 120, lvl: 0 }); };
    for (let i = 1; i <= 17; i++) {
      if (i > 15) at(2027, 1, i - 2); else at(2027, 2, i);
      const p = createProgress(mem(), clock), id = p.daily().id; weak(p); assert.ok(!p.daily().done, id + ' is not automatic');
      const q = createProgress(mem(), clock); for (let r = 0; r < 4; r++) casual(q); assert.equal(q.daily().done, !['gold1', 'win1'].includes(id), id + ' after 4 casual rounds');
    }
    const t = createProgress(mem(), clock); casual(t); assert.equal(t.title().name, TITLES[0][1]); casual(t); assert.equal(t.title().name, TITLES[1][1], 'first new title after two casual rounds');
    assert.ok(TITLES.at(-1)[0] / 18 > 100, 'the top title takes a season');
  }

  /* ---------- challenge links ---------- */
  const ch = { name: 'Mahir P', pts: 12, cuts: 5, secs: 180, lvl: 1, kites: 6 };
  assert.equal(encodeChallenge(ch), 'Mahir.P-12-5-180-1k6'); assert.equal(decodeChallenge('Mahir.P-12-5-180-1').kites, 4, 'older links');
  assert.equal(decodeChallenge('a-1-2-3-120-0k2').name, 'a-1');
  for (const name of ['Mahir P', 'A-B-3-1', 'મહિર પટેલ', 'O\'Neil & "x"', 'a.b_c', '.x', '🪁🪁🪁', 'éé', '- -', 'ક્ષત્રિય ક્ષત્રિય']) {
    const e = encodeChallenge({ ...ch, name }); assert.match(e, /^[\w.-]{1,75}$/); assert.equal(encodeURIComponent(e), e);
    assert.deepEqual(decodeChallenge(e), { ...ch, name: cleanName(name) }, name);
  }
  const b64 = v => '.' + Buffer.from(v).toString('base64url') + '-1-1-60-1';
  assert.deepEqual(decodeChallenge('x-999999-999999-999999-2'), { name: 'x', pts: 9999, cuts: 999, secs: 999, lvl: 2, kites: 4 }, 'clamped');
  assert.ok(!/[<>]/.test(decodeChallenge(b64('<img src=x>')).name)); assert.equal(decodeChallenge(b64('a\u202eb\u0000\u200bc')).name, 'abc');
  assert.equal(decodeChallenge(b64('\u202e\u200b')).name, 'Player'); assert.ok(decodeChallenge(b64('z'.repeat(50))).name.length <= 14);
  for (const x of [undefined, null, 5, {}, [], '', '-', 'a', 'a-1-1-1', 'a-1-1-1-3', 'a--1-1-1-x', 'a-1e9-1-1-1', '<b>-1-1-60-1', 'a b-1-1-60-1', '.-1-1-60-1', '.A-1-1-60-1', b64(Buffer.from([0xff, 0xfe])), 'a-1-1-60-1\n', 'z'.repeat(1e6), 'a' + '-1'.repeat(49) + 'x', '%00-1-1-60-1', '__proto__'])
    assert.equal(decodeChallenge(x), null, String(x).slice(0, 40));
  for (const x of [undefined, null, 5, {}, { name: {}, pts: NaN, secs: -5, lvl: 9 }, { name: '\ud83e' }]) assert.ok(decodeChallenge(encodeChallenge(x)));
  console.log('local tests passed');
}
