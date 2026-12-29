// Room creation limit, the host removing people, and the name filter: node test/safety.test.js
import assert from 'node:assert/strict';
import { registerHooks } from 'node:module';
import { Room } from '../src/room.js';
import { PROTO, CLOSE, FINAL_CLOSE, MAX_KITES, BOT_NAMES, cleanName } from '../public/js/shared/config.js';
import { WORDS } from '../public/js/shared/names.js';

const sock = () => { const s = { out: [], closed: null, send: m => s.out.push(JSON.parse(m)), close: (c, r) => { s.closed = s.closed || [c, r]; } }; return s; };
const last = (s, t) => [...s.out].reverse().find(m => m.t === t);
const msg = (c, m) => c.onMessage(JSON.stringify(m));
const join = (room, name, extra = {}) => { const s = sock(), c = room.connect(s); msg(c, { t: 'hello', v: PROTO, name, ...extra }); return { s, c, w: last(s, 'welcome') }; };
const dev = i => 'device-' + String(i).padStart(9, '0');

/* ---------- names that must pass ---------- */
const fine = `Harshit Rakshit Lakshit Nishit Akshita Dikshit Dixit Ashit Kshitij Shitij Shital Sheetal Mahirpatel Mahir Chirag Gandhi Gandhari Gandharv Ganduri Gandikota
Lodha Lodhi Lodhia Lodi Laud Lal Lunia Lunkad Lundin Lakhani Chudasama Chudgar Choudhary Chodavarapu Chodankar Chopra Chokshi Choksi Chutani Chutia Chutalia Chuttani Achut Achyut Achuthan Achutiyappan Bachchu
Ranchod Ranchhod Ranchodbhai Ranchoddas Ranchhoddas Randhir Randive Randhawa Rand Anand Rana Randeep Bhosale Bhosle Bhonsle Bhadresh Bhadra Bhadwal Bhadauria Bhavsar Bhandari Bhansali
Kutty Kutti Kuttappan Kuttan Ankutty Kamini Kamna Kaminiben Haram Hari Hariram Haresh Harmeet Harminder Haramohan Anal Analben Titli Tithi Titiksha Fukuda Saxena Sexena Essex Bob Bobby Babu Boban Peacock Hitchcock Cocker
Assad Assam Asha Asharam Aashit Jassi Jasso Hassan Bassam Cumar Cummins Sukumar Dickens Dicksha Pushpa Pooja Poonam Poorna Poornima Pornima Porus Penny Peniel Wankhede Bitu Bittu Nigam Nigar Nigel Niger Nikhil Nagar
Sala Salla Saala Suar Tatti Chakka Piki Pinki Jhanvi Jhantu Jhala Jhaveri Zala Lavdeep Lavanya Lavde Laveena Lovely Bhavin Bhadreshbhai Chinmay Chintan Chhaya Chhotu Chetan Moti Mota Gotiya Ghelani Gelabhai Gando Bhikhubhai
Parmar Patel Shah Mehta Desai Trivedi Dave Bhatt Pandya Joshi Rathod Solanki Vaghela Makwana Prajapati Thakkar Thakor Vyas Raval Modi Kapadia Zaveri Kachchhi Vakharia Contractor Daruwala Sodhi Sidhu Sandhu Gill Khan Shaikh Pathan Qureshi Ansari
Iyer Iyengar Nair Menon Pillai Reddy Naidu Rao Gowda Hegde Shetty Kulkarni Deshmukh Jadhav Pawar Shinde Gaikwad Banerjee Mukherjee Chatterjee Bose Ghosh Dutta Das Sen Bora Baruah Gogoi Phukan Phuc Fuchs Kundu Kunduru Kunti Kunal Benchamin Rubencho Madan Madar Bhench Behen Sakshit Manshit Matharu`.split(/\s+/);
fine.push(...BOT_NAMES, 'Harsh 17', 'Harsh17', 'Riya 2', 'Anand1', 'Achut Iyar', 'Abit Chauhan', 'B C Patel', 'MC Stan', 'K.L. Rahul', 'A.P.J. Kalam', 'S H Shah', 'Om Ji', 'D. K. Jain', 'A S Shah', '7175', '455', 'Raj007', '🪁 Jay', '***', 'Jay!!', "O'Neil",
  ...`राम जी|हर्षित|दीक्षित|गांधी|गाँधी|गंधार|लोढ़ा|लोढा|लंडन|चूड़ासमा|चौधरी|चोपड़ा|रणछोड़|फकीर|कमल|कामिनी|कुट्टी|हरिराम|हरमीत|रणधीर|चोडणकर|भोसले|भोसलेजी|भदौरिया|झाला|चुडासमा|बहन|रांची|गांगुली`.split('|'),
  ...`મહિર પટેલ|ગાંધી|ગાંગુલી|રણછોડ|રણછોડભાઈ|ચુડાસમા|ચૌહાણ|ચૌદ|ચોકસી|લોઢા|હર્ષિત|અક્ષિતા|કામિની|ભોંસલે|ભદ્રેશ|ઝાલા|હરિ|હરામોહન|ક્ષત્રિય|દીક્ષિત|શીતલ|લાડુ|લાડો|રાણા|ગાંડીવ|છોટુ`.split('|'));
for (const n of fine) assert.equal(cleanName(n), n.replace(/[<>]/g, '').slice(0, 14).trim(), 'must pass: ' + n);

/* ---------- names that must not ---------- */
const rude = (n, why) => assert.equal(cleanName(n), 'Player', `${why}: ${n}`);
const plain = WORDS.map(w => w.replace(/\*/g, '')), latin = plain.filter(w => /^[a-z]+$/.test(w)), indic = plain.filter(w => !/[a-z]/.test(w));
assert.ok(latin.length > 80 && indic.length > 40);
const LEET = { a: '4', e: '3', i: '1', o: '0', s: '5', t: '7' };
for (const w of latin) {
  const c = [...w];
  rude(w, 'plain'); rude(w.toUpperCase(), 'capitals'); rude(c[0] + '\u200b' + w.slice(1), 'invisible character');
  if (w.length <= 11) { rude(w + '123', 'digits after'); rude(w + '!!', 'signs after'); rude(w[0] + w[1].repeat(3) + w.slice(2), 'repeated letter'); }
  if (w.length <= 7) { rude(c.join(' '), 'spaces'); rude(c.join('.'), 'dots'); rude(c.join('-'), 'dashes'); rude('Hi ' + w, 'second word'); }
  const l = c.map(x => LEET[x] || x).join(''); if (/[a-z]/.test(l)) rude(l, 'digits for letters');      // plain numbers always pass
}
const toGuj = w => w.replace(/[\u0900-\u097f]/g, c => String.fromCharCode(c.charCodeAt(0) + 0x180));
for (const w of indic) { rude(w, 'Hindi'); rude(toGuj(w), 'Gujarati'); rude(w + ' 1', 'with a number'); if (w.length < 11) rude(w.replace(/\u093f/g, '\u0940').replace(/\u0941/g, '\u0942'), 'long vowels'); }
for (const n of [undefined, null, 5, {}, '', '   ', '<>', '\u0000']) assert.equal(cleanName(n), 'Player');
{ const t = performance.now(); for (let i = 0; i < 20000; i++) cleanName(fine[i % fine.length]); const us = (performance.now() - t) / 20; console.log(`${fine.length} real names pass, ${WORDS.length} words caught; ${us.toFixed(1)} µs a name`); }
{ const t = performance.now(); for (const x of ['a', 'f', '1', '*', 'f*', 'a ', 'गा']) cleanName(x.repeat(4096)); assert.ok(performance.now() - t < 200, 'long odd input stays quick'); }

/* ---------- the host removes people ---------- */
assert.equal(CLOSE.kicked, 4010); assert.ok(FINAL_CLOSE.includes(CLOSE.kicked) && FINAL_CLOSE.includes(CLOSE.tooMany));
{
  let T = 1e9;
  const r = new Room('KICK', { manual: true, now: () => T }), H = join(r, 'Host', { dev: dev(0) }), G = join(r, 'Guest', { dev: dev(1) });
  const more = [2, 3, 4, 5].map(i => join(r, 'P' + i, { dev: dev(i) })), W1 = join(r, 'Watch', { dev: dev(6) }), W2 = join(r, 'Watch b', { dev: dev(7) });
  assert.equal(r.players.size, MAX_KITES); assert.equal(r.watchers.size, 2);
  const who = id => r.players.has(id) || [...r.watchers.values()].some(w => w.id === id);
  msg(G.c, { t: 'kick', id: more[0].w.you }); assert.ok(who(more[0].w.you), 'a guest cannot remove anyone');
  for (const id of [H.w.you, 999, -1, 1.5, '2', null, {}, [G.w.you], undefined]) msg(H.c, { t: 'kick', id });
  assert.equal(r.players.size, 6, 'odd ids, and removing yourself, do nothing'); assert.equal(H.s.closed, null);
  // A watcher
  const wid = [...r.watchers.values()][1].id;
  msg(H.c, { t: 'kick', id: wid });
  assert.equal(W2.s.closed[0], CLOSE.kicked); assert.match(last(W2.s, 'error').m, /host removed you/); assert.equal(last(H.s, 'room').room.watchers.length, 1);
  assert.equal(join(r, 'x', { token: W2.w.token, dev: dev(7) }).s.closed[0], CLOSE.kicked, 'a removed watcher stays out');
  // A player, in the middle of a battle
  msg(H.c, { t: 'start', quick: true }); for (let i = 0; i < 60 * 5; i++) r.step(); assert.equal(r.phase, 'battle');
  msg(H.c, { t: 'kick', id: G.w.you });
  assert.equal(last(G.s, 'error').m, 'The host removed you from this room.'); assert.equal(G.s.closed[0], 4010);
  assert.ok(!r.players.has(G.w.you), 'the kite leaves at once');
  const seat = last(W1.s, 'welcome'); assert.ok(seat.you && seat.note === 'seat', 'the watcher gets the kite'); assert.equal(r.players.size, 6);
  for (let i = 0; i < 60; i++) r.step();
  const out = G.s.out.length; msg(G.c, { t: 'shout', i: 0 }); r.sendRoom(); assert.equal(G.s.out.length, out, 'nothing more goes to or from them');
  const back = join(r, 'Guest', { token: G.w.token, dev: dev(1) });
  assert.equal(back.w, undefined); assert.equal(back.s.closed[0], CLOSE.kicked, 'same browser cannot come back'); assert.match(last(back.s, 'error').m, /host removed you/);
  const old = join(r, 'Guest', { token: G.w.token }); assert.notEqual(old.w.you, G.w.you); assert.equal(old.w.note, 'expired', 'the old token is dead even without a browser id');
  // Someone who was seated from the queue keeps their browser id, and people who are offline can be removed too
  W1.c.onClose(); msg(H.c, { t: 'kick', id: seat.you });
  assert.equal(join(r, 'Watch', { token: W1.w.token, dev: dev(6) }).s.closed[0], CLOSE.kicked);
  assert.ok(!JSON.stringify(H.s.out).includes('device-'), 'browser ids are never sent to other players');
  // Everyone leaves: the room still remembers
  for (const p of [H, old, ...more]) msg(p.c, { t: 'leave' });
  assert.equal(r.players.size, 0); assert.equal(join(r, 'Guest', { dev: dev(1) }).s.closed[0], CLOSE.kicked);
  assert.ok(join(r, 'New', { dev: dev(50) }).w, 'others can still join');
}
{
  let T = 1e9;
  const r = new Room('MORE', { manual: true, now: () => T += 100 }), H = join(r, 'Host', { dev: dev(0) });
  const tab = join(r, 'Tab', { dev: dev(0) }); msg(H.c, { t: 'kick', id: tab.w.you }); assert.equal(tab.s.closed[0], CLOSE.kicked);
  assert.ok(join(r, 'Tab', { dev: dev(0) }).w, 'the host cannot shut out their own browser');
  for (const bad of [5, {}, [], '', 'short', 'x'.repeat(65), 'has space 123', null, true]) { const p = join(r, 'Odd', { dev: bad }); assert.ok(p.w); msg(H.c, { t: 'kick', id: p.w.you }); assert.equal(p.s.closed[0], CLOSE.kicked); }
  assert.equal(r.kicked.size, 0, 'odd browser ids are not remembered');
  for (let i = 1; i <= 80; i++) { const p = join(r, 'P', { dev: dev(i) }); msg(H.c, { t: 'kick', id: p.w.you }); }
  assert.equal(r.kicked.size, 50, 'the list is capped'); assert.ok(r.kicked.has(dev(80)) && !r.kicked.has(dev(1)));
  msg(H.c, { t: 'bot', add: true }); const bot = [...r.players.values()].find(p => p.bot); msg(H.c, { t: 'kick', id: bot.id }); assert.ok(r.players.has(bot.id), 'bots use the bot message');
}

/* ---------- the creation limit in worker.js, with the few Cloudflare pieces it needs faked ---------- */
registerHooks({ resolve: (s, c, next) => s === 'cloudflare:workers' ? { url: 'data:text/javascript,export class DurableObject{}', shortCircuit: true } : next(s, c) });
globalThis.WebSocketPair = class { constructor() { this[0] = {}; this[1] = Object.assign(sock(), { accept() {} }); this[0].peer = this[1]; } };
globalThis.Response = class { constructor(b, i = {}) { this.status = i.status || 200; this.ok = this.status < 300; this.webSocket = i.webSocket; } };
const worker = (await import('../src/worker.js')).default;
{
  let claims = 0, joins = 0;
  const ROOMS = { idFromName: c => c, get: () => ({ fetch: async r => (String(r.url || r).endsWith('/claim') ? claims++ : joins++, new Response('ok')) }) };
  const go = async (env, ip, q = 'create=1', ua = 'phone') => {
    const h = { Upgrade: 'websocket', 'CF-Connecting-IP': ip, 'User-Agent': ua }, res = await worker.fetch({ url: 'https://kite.test/ws?' + q, headers: { get: k => h[k] || null } }, { ROOMS, ...env });
    if (res.webSocket) { const s = res.webSocket.peer; assert.equal(res.status, 101); assert.equal(s.closed[0], CLOSE.tooMany); assert.match(last(s, 'error').m, /Wait a minute/); }
    return !res.webSocket;
  };
  const many = async (n, f) => { let ok = 0; for (let i = 0; i < n; i++) if (await f(i)) ok++; return ok; };
  globalThis.Request = class { constructor(u) { this.url = String(u); } };
  assert.equal(await many(12, () => go({}, '1.1.1.1')), 5, 'without the limiter the Worker counts by itself');
  assert.equal(claims, 5, 'a refused visitor never reaches a room object');
  assert.equal(await many(30, () => go({}, '1.1.1.1', 'room=ABCD')), 30, 'joining is not limited');
  assert.equal(await many(5, () => go({}, '1.1.1.1', 'create=1', 'other phone')), 5, 'another phone on the same address has its own limit');
  assert.equal(await many(40, i => go({}, '1.1.1.1', 'create=1&dev=' + dev(i))), 10, 'one address stops at 20 in all; the 7 refused before did not count');
  assert.equal(await many(9, i => go({}, '2401:4900:1:2::' + i)), 5, 'one IPv6 network is one visitor'); assert.ok(await go({}, '2401:4900:1:3::1'));
  const keys = [], lim = ok => ({ limit: async ({ key }) => (keys.push(key), { success: ok }) }), bad = { limit: async () => { throw new Error('down'); } };
  assert.ok(await go({ CREATE_VISITOR: lim(true), CREATE_IP: lim(true) }, '3.3.3.3')); assert.deepEqual(keys, ['v 3.3.3.3 phone', 'ip 3.3.3.3']);
  assert.ok(!await go({ CREATE_VISITOR: lim(false), CREATE_IP: lim(true) }, '3.3.3.3')); assert.equal(keys.length, 3);
  assert.ok(!await go({ CREATE_VISITOR: lim(true), CREATE_IP: lim(false) }, '3.3.3.3'));
  assert.equal(await many(8, () => go({ CREATE_VISITOR: bad, CREATE_IP: bad }, '4.4.4.4')), 5, 'a failing limiter falls back to the Worker\'s own count');
  const real = Date.now; Date.now = () => real() + 61000; assert.ok(await go({}, '1.1.1.1'), 'a minute later it works again'); Date.now = real;
}
console.log('safety tests passed');
