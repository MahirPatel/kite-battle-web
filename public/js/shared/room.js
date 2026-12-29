// One game room: players, bots, watchers, phases, wind and the authoritative physics loop.
// Plain JavaScript with no Cloudflare APIs, so Node can test it and the browser can run it for solo play.
import { W, MAX_KITES, WARMUP, QUICK_WARMUP, FINAL, FLOAT_S, GOLD_S, GOLD_GAP, CATCH_R, CATCH_S, CUTTER_WAIT, PTS, ROUNDS, RESPAWN, SNAP_EVERY, DT, HZ, BOT_NAMES, TODS, MAN, PRESETS, PAPER, TAILS, SHOUTS, PROTO, CLOSE, MAX_WATCHERS, cleanProf, cleanName } from './config.js';
import { clamp, newKite, spawnKite, moveAnchor, spreadFx, FX_MIN, FX_MAX, stepKite, stepRope, cross, ai, applyInput, packKite, windLean, windBase, ropeDist, stepFloat, bite } from './sim.js';

export const GRACE_MS = 60000;       // a dropped player keeps their kite this long while reconnecting
export const HELLO_MS = 10000;       // a new connection must say hello within this time
export const SILENT_MS = 20000;      // a connection that sends nothing at all (not even a ping) for this long is dropped
export const IDLE_MS = 8 * 60000;    // a lobby or result screen where nobody does anything closes after this
export const HOST_IDLE_MS = 60000;   // an idle host hands the room to an active player after this
const NEUTRAL = { a: null, u: 0, f: 0 };
const r1 = v => Math.round(v * 10) / 10;
const MAX_FLOATS = 8;
const KICKED = 'The host removed you from this room.';
const MAX_KICKED = 50;               // removed browsers remembered per room; the oldest is forgotten first
const DEV = /^[\w-]{8,64}$/;         // the random id a browser keeps; anything else counts as no id
// A secret reconnect token. Browsers have no randomUUID on plain http pages, where this only runs solo play.
const newToken = () => {
  const c = globalThis.crypto;
  if (c && c.randomUUID) return c.randomUUID();
  const hex = v => (v >>> 0).toString(16).padStart(8, '0');
  return Array.from(c && c.getRandomValues ? c.getRandomValues(new Uint32Array(4)) : [0, 0, 0, 0].map(() => Math.random() * 2 ** 32), hex).join('');
};

export class Room {
  constructor(code, opts = {}) {
    this.code = code;
    this.players = new Map();
    this.watchers = new Map();     // token -> watcher; people waiting because all 6 kites are taken by people
    this.conns = new Set();
    this.kicked = new Set();       // browser ids the host removed; they stay out as long as this room lives
    this.nextId = 1;
    this.phase = 'lobby';
    this.host = 0;
    this.round = 180;
    this.tod = 'afternoon';
    this.lvl = 0;                  // bot level: 0 easy, 1 normal, 2 hard
    this.tick = 0;
    this.end = 0;
    this.wind = { v0: 68, v1: 68, a0: .6, a1: .6, t0: 0, t1: 0 };
    this.nextShift = 0;
    this.warm = WARMUP;            // seconds of the current or last warm-up
    this.final = false;            // true in the last 30 s of a battle, when everything counts double
    this.floats = [];              // cut kites drifting away, and the golden patang
    this.floatId = 0;
    this.nextGold = 0;
    this.pt = new Map();
    this.pe = [];
    this.timer = null;
    this.hk = null;
    this.roomT = null;
    this.manual = !!opts.manual;
    this.restored = !!opts.restored;   // true when Cloudflare restarted the room (an update): old tokens are gone
    this.now = opts.now || (() => Date.now());
    this.activeAt = this.now();
    this.errAt = 0;
  }

  /* ---------- connections ---------- */
  connect(sock) {
    const n = this.now();
    const conn = { sock, player: null, watcher: null, n: 0, win: 0, at: n, last: n, act: n, dead: false };
    this.conns.add(conn);
    this.startHousekeeping();
    return { onMessage: d => this.onMessage(conn, d), onClose: () => this.onClose(conn) };
  }
  send(conn, m) { try { conn.sock.send(typeof m === 'string' ? m : JSON.stringify(m)); } catch (_) { /* socket already gone */ } }
  close(conn, code, why, msg) {
    if (msg) this.send(conn, { t: 'error', m: msg });
    try { conn.sock.close(code, why); } catch (_) {}
    this.onClose(conn);
  }
  broadcast(m) { const s = JSON.stringify(m); for (const c of this.conns) if (c.player || c.watcher) this.send(c, s); }
  humans() { return [...this.players.values()].filter(p => !p.bot); }
  calm() { return this.phase === 'lobby' || this.phase === 'result'; }
  hostOk() { const h = this.players.get(this.host); return !!(h && !h.bot && h.conn); }

  onMessage(conn, raw) {
    if (conn.dead || typeof raw !== 'string' || raw.length > 4096) return;
    const n = this.now(), sec = Math.floor(n / 1000);
    if (sec !== conn.win) { conn.win = sec; conn.n = 0; }
    if (++conn.n > 90) {                                   // flood guard: drop, then disconnect a spammer
      if (conn.n > 150) this.close(conn, CLOSE.flood, 'flood', 'Disconnected for sending too many messages.');
      return;
    }
    conn.last = n;
    let m; try { m = JSON.parse(raw); } catch (_) { return; }
    if (!m || typeof m !== 'object' || typeof m.t !== 'string') return;
    try { this.handle(conn, m, n); } catch (e) { this.logErr('message ' + m.t, e); }
  }

  handle(conn, m, n) {
    if (m.t === 'ping') { this.send(conn, { t: 'pong', c: Number.isFinite(m.c) ? m.c : 0 }); return; }
    conn.act = n;
    if (m.t === 'hello') { if (!conn.player && !conn.watcher) this.hello(conn, m); return; }
    if (m.t === 'leave') { this.leave(conn); return; }
    const p = conn.player; if (!p) return;
    this.activeAt = n;
    const isHost = p.id === this.host, calm = this.calm();
    switch (m.t) {
      case 'in': {
        // Controls. Every field is checked here so nothing odd ever reaches the physics.
        if (calm || !Number.isFinite(m.k)) return;
        const k = clamp(Math.round(m.k), this.tick - 600, this.tick + 30);
        p.inq.push({ k, a: Number.isFinite(m.a) ? clamp(Math.round(m.a), -7000, 7000) : null, u: m.u === 1 ? 1 : m.u === -1 ? -1 : 0, f: Number.isInteger(m.f) ? m.f & 7 : 0 });
        if (p.inq.length > 40) p.inq.splice(0, p.inq.length - 40);
        break;
      }
      case 'prof': {
        // Kite, paper, manja, tail and flying style can only change between rounds.
        const pr = cleanProf(m.prof);
        if (calm) { p.prof = pr; p.kite.prof = pr; p.nextProf = null; this.queueRoom(); } else p.nextProf = pr;
        break;
      }
      case 'set':
        if (!isHost || !calm) return;
        if (ROUNDS.includes(m.round)) this.round = m.round;
        if (TODS.includes(m.tod)) this.tod = m.tod;
        if ([0, 1, 2].includes(m.lvl)) this.lvl = m.lvl;
        this.sendRoom(); break;
      case 'bot':
        if (!isHost || !calm) return;
        if (m.add === true) this.addBot(); else if (Number.isInteger(m.id)) { const b = this.players.get(m.id); if (b && b.bot) this.remove(b); }
        this.sendRoom(); break;
      case 'start':
        if (isHost && calm) this.startWarmup(m.quick === true); break;
      case 'lobby':
        if (isHost && this.phase === 'result') this.toLobby(); break;
      case 'kick':
        if (isHost && Number.isInteger(m.id) && m.id !== p.id) this.kick(p, m.id); break;
      case 'end':   // host stops the round early
        if (!isHost) return;
        if (this.phase === 'battle') this.endBattle(); else if (this.phase === 'warmup') this.toLobby();
        break;
      case 'shout': {
        const i = m.i;
        if (!Number.isInteger(i) || i < 0 || i >= SHOUTS.length || n - (p.shoutAt || 0) < 1200) return;
        p.shoutAt = n; this.broadcast({ t: 'sh', id: p.id, i }); break;
      }
    }
  }

  hello(conn, m) {
    if (m.v !== PROTO) { this.close(conn, CLOSE.update, 'update', 'The game was updated. Please reload the page.'); return; }
    // A removed browser stays out, unless it still holds another place here (a second tab): the host can remove that too.
    const dev = typeof m.dev === 'string' && DEV.test(m.dev) ? m.dev : '';
    if (this.kicked.has(dev) && !this.humans().some(q => q.token === m.token) && !this.watchers.has(m.token)) { this.close(conn, CLOSE.kicked, 'kicked', KICKED); return; }
    this.activeAt = this.now();
    let note = '';
    // Reconnecting with a saved token takes back the same kite and score (or the same place in the queue).
    if (typeof m.token === 'string' && m.token) {
      const p = this.humans().find(q => q.token === m.token);
      if (p) { this.takeOver(p, conn); return; }
      const w = this.watchers.get(m.token);
      if (w) {
        if (w.conn && w.conn !== conn) { const old = w.conn; old.watcher = null; this.close(old, CLOSE.replaced, 'replaced', 'You opened this room somewhere else.'); }
        w.conn = conn; w.goneAt = 0; conn.watcher = w;
        this.send(conn, { t: 'welcome', you: 0, watch: true, token: w.token, room: this.info() });
        this.promote(); this.sendRoom(); return;
      }
      note = this.restored ? 'restarted' : 'expired';
    }
    const name = this.uniqueName(cleanName(m.name)), prof = cleanProf(m.prof), token = newToken();
    if (this.players.size >= MAX_KITES) {
      const bot = [...this.players.values()].reverse().find(q => q.bot);
      if (bot) this.drop(bot);
      else if (this.watchers.size < MAX_WATCHERS) {
        const w = { id: this.nextId++, name, prof, token, dev, conn, goneAt: 0 };
        this.watchers.set(token, w); conn.watcher = w;
        this.send(conn, { t: 'welcome', you: 0, watch: true, token, note, room: this.info() });
        this.sendRoom(); return;
      } else { this.close(conn, CLOSE.full, 'full', `This room is full (${MAX_KITES} kites and ${MAX_WATCHERS} watching).`); return; }
    }
    const p = this.addPlayer(name, prof, false);
    p.conn = conn; p.token = token; p.dev = dev; conn.player = p;
    if (!this.hostOk()) this.host = p.id;
    this.send(conn, { t: 'welcome', you: p.id, token, note, room: this.info() });
    this.sendRoom();
  }

  takeOver(p, conn) {
    if (p.conn && p.conn !== conn) { const old = p.conn; old.player = null; this.close(old, CLOSE.replaced, 'replaced', 'You opened this room somewhere else.'); }
    p.conn = conn; p.goneAt = 0; p.inq = []; p.cur = NEUTRAL; conn.player = p;   // forget controls held before the drop
    if (!this.hostOk()) this.host = p.id;
    this.send(conn, { t: 'welcome', you: p.id, token: p.token, room: this.info() });
    this.sendRoom();
  }

  leave(conn) {
    const p = conn.player, w = conn.watcher;
    conn.player = null; conn.watcher = null;
    if (w) { this.watchers.delete(w.token); this.sendRoom(); }
    if (p) this.remove(p);
    this.close(conn, CLOSE.left, 'left');
  }

  // The host removes a player or watcher. Their token dies with their place, and their browser id is kept so they
  // can't walk straight back in. This is a courtesy barrier, not security: clearing the browser's data, another
  // browser, or a restart of the room by Cloudflare gets around it.
  kick(host, id) {
    const p = this.players.get(id), w = [...this.watchers.values()].find(q => q.id === id), q = p && !p.bot ? p : w;
    if (!q) return;
    if (q.dev && q.dev !== host.dev) {                     // never shut out the host's own browser (their second tab)
      this.kicked.add(q.dev);
      if (this.kicked.size > MAX_KICKED) this.kicked.delete(this.kicked.values().next().value);
    }
    const conn = q.conn;
    if (conn) { conn.player = conn.watcher = null; this.close(conn, CLOSE.kicked, 'kicked', KICKED); }
    if (q === w) { this.watchers.delete(w.token); this.sendRoom(); } else this.remove(q);     // remove() offers the kite to a watcher
  }

  onClose(conn) {
    if (conn.dead) return;
    conn.dead = true; this.conns.delete(conn);
    const w = conn.watcher;
    if (w && w.conn === conn) { w.conn = null; w.goneAt = this.now(); this.sendRoom(); return; }
    const p = conn.player; if (!p || p.conn !== conn) return;
    p.conn = null; p.goneAt = this.now(); p.inq = []; p.cur = NEUTRAL;
    // The host role moves straight away to someone still connected, so nobody waits.
    if (this.host === p.id) { const h = this.humans().find(q => q.conn); if (h) this.host = h.id; }
    this.sendRoom();
  }

  /* ---------- housekeeping: timeouts that keep the free plan safe ---------- */
  startHousekeeping() { if (!this.hk && !this.manual) this.hk = setInterval(() => this.housekeep(), 1000); }
  stopHousekeeping() { if (this.hk) clearInterval(this.hk); this.hk = null; }
  housekeep() {
    try {
      const n = this.now();
      for (const c of [...this.conns]) {
        if (!c.player && !c.watcher) { if (n - c.at > HELLO_MS) this.close(c, CLOSE.noHello, 'no hello'); }
        else if (n - c.last > SILENT_MS) this.close(c, CLOSE.silent, 'silent');
      }
      for (const p of this.humans()) if (!p.conn && p.goneAt && n - p.goneAt >= GRACE_MS) this.remove(p);
      for (const w of [...this.watchers.values()]) if (!w.conn && n - w.goneAt >= GRACE_MS) { this.watchers.delete(w.token); this.sendRoom(); }
      if (this.calm() && this.humans().length) {
        if (n - this.activeAt > IDLE_MS) { this.closeIdle(); return; }
        const h = this.players.get(this.host);
        if (h && h.conn && n - h.conn.act > HOST_IDLE_MS) {
          const a = this.humans().find(q => q !== h && q.conn && n - q.conn.act < HOST_IDLE_MS);
          if (a) { this.host = a.id; this.sendRoom(); }
        }
      }
      if (this.watchers.size) this.promote();
      if (!this.conns.size && !this.players.size && !this.watchers.size) this.stopHousekeeping();
    } catch (e) { this.logErr('housekeeping', e); }
  }
  // Nobody did anything for IDLE_MS between rounds: close everything so the room stops costing time.
  closeIdle() {
    for (const c of [...this.conns]) this.close(c, CLOSE.idle, 'idle', 'The room closed after 8 minutes without a game. Make a new room to play again.');
    this.players.clear(); this.watchers.clear(); this.pt.clear(); this.pe = []; this.clearSky();
    this.host = 0; this.phase = 'lobby'; this.end = 0; this.stopLoop();
  }
  queueRoom() {
    if (this.manual) { this.sendRoom(); return; }
    if (!this.roomT) this.roomT = setTimeout(() => { this.roomT = null; this.sendRoom(); }, 200);
  }
  logErr(where, e) { const n = this.now(); if (n - this.errAt > 10000) { this.errAt = n; console.error(`room ${this.code}: ${where} failed`, e && e.stack || e); } }

  /* ---------- players, bots and watchers ---------- */
  uniqueName(n) {
    const taken = new Set([...this.players.values(), ...this.watchers.values()].map(p => p.name.toLowerCase()));
    if (!taken.has(n.toLowerCase())) return n;
    for (let i = 2; i < 100; i++) { const s = ' ' + i, c = n.slice(0, 14 - s.length) + s; if (!taken.has(c.toLowerCase())) return c; }
    return n;
  }

  addPlayer(name, prof, bot) {
    const used = new Set([...this.players.values()].map(p => p.slot));
    const slot = [2, 3, 1, 4, 0, 5].find(s => !used.has(s));
    const id = this.nextId++;
    const p = { id, name, bot, slot, fx: 2, prof, kite: newKite(id, slot, prof), conn: null, token: '', dev: '', goneAt: 0, inq: [], cur: NEUTRAL, cuts: 0, lost: 0, pts: 0, loot: 0, best: 0, out: 0, streak: 0, grudge: 0, prac: false, w0: false, nextProf: null };
    p.kite.human = !bot;
    this.players.set(id, p);
    if (this.phase === 'warmup' || this.phase === 'battle') {
      // Joining mid-round: stand in the middle of the widest free stretch of rooftops.
      const xs = [FX_MIN - .06, ...[...this.players.values()].filter(q => q !== p).map(q => q.fx).sort((a, b) => a - b), FX_MAX + .06];
      let best = 0; for (let i = 1; i < xs.length; i++) if (xs[i] - xs[i - 1] > xs[best + 1] - xs[best]) best = i - 1;
      p.fx = Math.round((xs[best] + xs[best + 1]) / 2 * 1e4) / 1e4; moveAnchor(p.kite, p.fx);
      spawnKite(p.kite, windLean(this.wind, this.tick * DT));
    } else this.layout();
    return p;
  }

  addBot() {
    if (this.players.size >= MAX_KITES) return;
    const taken = new Set([...this.players.values(), ...this.watchers.values()].map(p => p.name.toLowerCase()));
    const name = BOT_NAMES.find(n => !taken.has(n.toLowerCase())) || 'Bot';
    // Pick a ready-made kite nobody is flying, so every kite looks different.
    const used = new Set([...this.players.values()].map(p => p.prof.look.p + p.prof.look.c[0]));
    const free = PRESETS.filter(pr => !used.has(pr.p + pr.c[0])), list = free.length ? free : PRESETS;
    const pr = list[Math.random() * list.length | 0];
    const prof = cleanProf({ look: { c: pr.c, p: pr.p, tc: pr.c[2] }, paper: Math.random() * PAPER.length | 0, manja: Math.random() * MAN.length | 0, tail: Math.random() * TAILS.length | 0 });
    this.addPlayer(name, prof, true);
  }

  // Spread everyone evenly across the city, keeping their left-to-right order.
  layout() {
    const ps = [...this.players.values()].sort((a, b) => a.fx - b.fx || a.id - b.id), xs = spreadFx(ps.length);
    ps.forEach((p, i) => { p.fx = xs[i]; moveAnchor(p.kite, p.fx); });
  }

  // Take a kite out of the room without any follow-up.
  drop(p) {
    this.players.delete(p.id);
    for (const key of [...this.pt.keys()]) if (Math.floor(key / 4096) === p.id || key % 4096 === p.id) this.pt.delete(key);
    // Their floating kites go with them (nobody could draw those any more), and so do grudges against them.
    this.floats = this.floats.filter(f => f.v !== p.id);
    for (const f of this.floats) f.hold.delete(p.id);
    for (const q of this.players.values()) if (q.grudge === p.id) q.grudge = 0;
    if (p.conn) p.conn.player = null;
  }
  remove(p) {
    this.drop(p);
    if (this.host === p.id) { const h = this.humans().find(q => q.conn) || this.humans()[0]; this.host = h ? h.id : 0; }
    this.promote();
    if (!this.humans().length) { this.reset(); return; }
    if (this.calm()) this.layout();
    this.sendRoom();
  }
  reset() {
    for (const b of [...this.players.values()]) this.players.delete(b.id);
    this.watchers.clear(); this.pt.clear(); this.pe = []; this.clearSky();
    this.stopLoop(); this.phase = 'lobby'; this.end = 0; this.host = 0;
  }
  // Watchers get a kite as soon as one is free (a bot steps aside for them too).
  promote() {
    for (const w of [...this.watchers.values()]) {
      if (!w.conn) continue;
      if (this.players.size >= MAX_KITES) { const bot = [...this.players.values()].reverse().find(q => q.bot); if (!bot) break; this.drop(bot); }
      this.watchers.delete(w.token);
      const conn = w.conn, p = this.addPlayer(w.name, w.prof, false);
      p.token = w.token; p.dev = w.dev; p.conn = conn; conn.watcher = null; conn.player = p;
      if (!this.hostOk()) this.host = p.id;
      this.send(conn, { t: 'welcome', you: p.id, token: p.token, note: 'seat', room: this.info() });
      this.sendRoom();
    }
  }
  applyNextProf() { for (const p of this.players.values()) if (p.nextProf) { p.prof = p.nextProf; p.kite.prof = p.prof; p.nextProf = null; } }

  /* ---------- phases ---------- */
  // Every phase starts with an empty sky, no streaks and no grudges.
  clearSky() { this.floats = []; this.final = false; for (const p of this.players.values()) { p.streak = 0; p.grudge = 0; } }
  zero(p) { Object.assign(p, { cuts: 0, lost: 0, pts: 0, loot: 0, best: 0, out: 0 }); }

  // Anyone who has not had a full practice in this room gets the long warm-up, unless the host picks a quick start.
  startWarmup(quick) {
    this.warm = !quick && this.humans().some(p => !p.prac) ? WARMUP : QUICK_WARMUP;
    this.phase = 'warmup'; this.restored = false; this.activeAt = this.now();
    this.applyNextProf();
    const v = 62 + Math.random() * 10, a = (Math.random() < .5 ? -1 : 1) * (.35 + Math.random() * .4);
    this.wind = { v0: v, v1: v, a0: a, a1: a, t0: 0, t1: 0 };
    const sgn = windLean(this.wind, this.tick * DT);
    this.end = this.tick + this.warm * HZ;
    this.nextShift = this.tick + Math.round((this.warm + 25 + Math.random() * 20) * HZ);
    this.pt.clear(); this.pe = []; this.clearSky();
    this.layout();
    for (const p of this.players.values()) { this.zero(p); p.inq = []; p.cur = NEUTRAL; p.w0 = true; spawnKite(p.kite, sgn); }
    this.startLoop();
    this.sendRoom();
  }
  startBattle() {
    this.phase = 'battle';
    this.end = this.tick + this.round * HZ;
    // Everyone starts the battle back over their own roof, well apart.
    const sgn = windLean(this.wind, this.tick * DT);
    this.pt.clear(); this.pe = []; this.clearSky(); this.goldLater();
    for (const p of this.players.values()) { if (this.warm === WARMUP && p.w0 && p.conn) p.prac = true; this.zero(p); spawnKite(p.kite, sgn); }
    this.sendRoom();
  }
  endBattle() { this.phase = 'result'; this.end = 0; this.stopLoop(); this.pe = []; this.clearSky(); this.activeAt = this.now(); this.applyNextProf(); this.layout(); this.sendRoom(); }
  toLobby() { this.phase = 'lobby'; this.end = 0; this.stopLoop(); this.pe = []; this.clearSky(); this.activeAt = this.now(); this.applyNextProf(); this.layout(); this.sendRoom(); }

  shiftWind() {
    const t = this.tick * DT, s = Math.sign(this.wind.a1) || 1, flip = Math.random() < .6;
    const t0 = t + 4, t1 = t0 + (flip ? 16 : 10);
    this.wind = { v0: this.wind.v1, v1: 60 + Math.random() * 22, a0: this.wind.a1, a1: (flip ? -s : s) * (.12 + Math.random() * .75), t0, t1 };
    this.nextShift = Math.round((t1 + 30 + Math.random() * 25) * HZ);
    this.broadcast({ t: 'wind', w: this.wind, flip });
  }

  // The last 30 s: points double and the wind picks up from wherever it is now. A change of side already
  // on its way keeps its own pace, so it still swings through "up".
  startFinal() {
    this.final = true;
    const t = this.tick * DT, w = this.wind, b = windBase(w, t), flip = t < w.t1 && b.a * w.a1 < 0;
    this.wind = { v0: b.v, v1: Math.min(85, Math.max(b.v, w.v1) + 14), a0: b.a, a1: w.a1, t0: t, t1: Math.max(w.t1, t + 8) };
    this.nextShift = Infinity;     // no more changes this round
    this.broadcast({ t: 'final' });
    this.broadcast({ t: 'wind', w: this.wind, flip });
    this.sendRoom();
  }

  /* ---------- floating kites and the golden patang ---------- */
  goldLater() { this.nextGold = this.tick + Math.round((GOLD_GAP[0] + Math.random() * (GOLD_GAP[1] - GOLD_GAP[0])) * HZ); }
  addGold() {
    const dir = (windBase(this.wind, this.tick * DT).a || 1) < 0 ? -1 : 1, y0 = 110 + Math.random() * 240;
    this.floats.push({ id: ++this.floatId, gold: true, v: 0, dir, x: dir > 0 ? -40 : W + 40, y: y0, y0, vx: 0, vy: 0, left: GOLD_S, hold: new Map() });
    this.goldLater();
  }
  // Runs 20 times a second, just before each snapshot. dt covers the steps in between.
  sky(all) {
    if (this.phase !== 'battle') return;
    if (this.tick >= this.nextGold && !this.floats.some(f => f.gold) && this.end - this.tick > GOLD_S / 2 * HZ) this.addGold();
    if (!this.floats.length) return;
    const dt = SNAP_EVERY * DT, need = Math.round(CATCH_S / dt);
    this.floats = this.floats.filter(f => {
      if (!stepFloat(f, dt, this.tick * DT, this.wind)) return false;
      let by = null, near = Infinity;
      for (const p of all) {
        const k = p.kite; if (p.id === f.v) continue;           // your own cut kite is gone for you
        const d = k.cut ? Infinity : ropeDist(k.rope, f.x, f.y), n = d <= CATCH_R ? (f.hold.get(p.id) || 0) + 1 : 0;
        f.hold.set(p.id, n);
        // Catching takes effort: you must be pulling (or reeling, for a cut kite), and whoever cut it gives the others a moment.
        if (n >= need && d < near && (k.pull || (k.reel && !f.gold)) && !(f.by === p.id && f.left > FLOAT_S - CUTTER_WAIT)) { by = p; near = d; }
      }
      if (!by) return true;
      const pts = (f.gold ? PTS.gold : PTS.loot) * (this.final ? 2 : 1);
      by.loot++; by.pts += pts;
      this.broadcast({ t: 'loot', id: f.id, by: by.id, v: f.v, gold: f.gold, pts, x: Math.round(f.x), y: Math.round(f.y) });
      this.sendRoom();
      return false;
    });
  }

  /* ---------- simulation loop ---------- */
  startLoop() {
    if (this.timer || this.manual) return;
    this.last = this.now(); this.acc = 0;
    this.timer = setInterval(() => this.loop(), 25);
  }
  stopLoop() { if (this.timer) clearInterval(this.timer); this.timer = null; }
  loop() {
    const n = this.now();
    this.acc = Math.min(.25, this.acc + Math.max(0, n - this.last) / 1000); this.last = n;
    try {
      while (this.acc >= DT && (this.phase === 'warmup' || this.phase === 'battle')) { this.acc -= DT; this.step(); }
    } catch (e) { this.acc = 0; this.logErr('step', e); }
  }

  step() {
    this.tick++;
    if (this.phase === 'battle' && !this.final && this.end - this.tick <= FINAL * HZ) this.startFinal();
    if (this.tick >= this.nextShift) this.shiftWind();
    const sgn = windLean(this.wind, this.tick * DT), all = [...this.players.values()], kites = all.map(p => p.kite);
    // Bots practise in the warm-up and leave everyone alone for the first 5 s of the battle.
    const peaceful = this.phase === 'warmup' || this.tick < this.end - (this.round - 5) * HZ;
    for (const p of all) {
      const k = p.kite;
      if (p.bot) { if (!k.cut) ai(k, DT, kites, peaceful, this.lvl, this.floats); }
      else { while (p.inq.length && p.inq[0].k <= this.tick) p.cur = p.inq.shift(); applyInput(k, p.cur); }
      if (k.cut) { k.respawn -= DT; if (k.respawn <= 0) spawnKite(k, sgn); }
      else {
        stepKite(k, this.tick, this.wind);
        k.hp = Math.min(1, k.hp + .025 * DT);
        if (this.phase === 'battle') p.out = Math.max(p.out, k.L + k.z);
      }
      stepRope(k, DT, sgn);
    }
    this.pech(all);
    if (this.tick % SNAP_EVERY === 0) {
      this.sky(all);
      const s = { t: 's', k: this.tick, ks: all.map(p => packKite(p.kite)), pe: this.pe };
      if (this.floats.length) s.fk = this.floats.map(f => [f.id, r1(f.x), r1(f.y), f.gold ? 1 : 0, f.v, r1(f.left)]);
      this.broadcast(s);
    }
    if (this.end && this.tick >= this.end) { if (this.phase === 'warmup') this.startBattle(); else if (this.phase === 'battle') this.endBattle(); }
  }

  // Crossed strings saw at each other. What counts: moving string (dheel or a tight pull), a square
  // crossing, being a little higher than the other kite, a string that isn't loose, and the manja.
  pech(all) {
    for (const p of all) p.kite.inP = false;
    this.pe = [];
    if (this.phase !== 'battle') return;
    const f = bite, slack = k => !k.let && k.ten < .25 ? 1.3 : 1;
    const sh = k => MAN[k.prof.manja].sh * (k.prof.style === 'classic' ? 1.15 : 1), st = k => MAN[k.prof.manja].st;
    for (let a = 0; a < all.length; a++) for (let b = a + 1; b < all.length; b++) {
      const PA = all[a], PB = all[b], A = PA.kite, B = PB.kite, key = A.id * 4096 + B.id;
      const h = !A.cut && !B.cut && cross(A.rope, B.rope);
      if (!h) { this.pt.delete(key); continue; }
      // Besides the time, remember how each side flew this pech, to explain the cut afterwards.
      let q = this.pt.get(key); if (!q) this.pt.set(key, q = { d: 0, a: { f: 0, ten: 0, pull: 0, let: 0 }, b: { f: 0, ten: 0, pull: 0, let: 0 } });
      const d = q.d += DT;
      for (const [k, s] of [[A, q.a], [B, q.b]]) { s.f += f(k); s.ten += k.ten; if (k.pull) s.pull++; else if (k.let) s.let++; }
      A.inP = B.inP = true;
      const ang = .65 + .5 * h.sin, up = clamp((B.y - A.y) / 400, -1, 1) * .12;      // up > 0: A is the higher kite
      A.hp -= .16 * sh(B) / st(A) * f(B) * slack(A) * ang * (1 - up) * DT;
      B.hp -= .16 * sh(A) / st(B) * f(A) * slack(B) * ang * (1 + up) * DT;
      PA.best = Math.max(PA.best, d); PB.best = Math.max(PB.best, d);
      this.pe.push([A.id, B.id, Math.round(h.x), Math.round(h.y), r1(d)]);
      if (A.hp <= 0 || B.hp <= 0) {
        // Whoever has less string strength left is cut. An exact tie is a coin toss, not join order.
        const aLoses = A.hp < B.hp || (A.hp === B.hp && Math.random() < .5);
        if (aLoses) this.cut(PA, PB, h.i, this.why(A, B, q.a, q.b, d)); else this.cut(PB, PA, h.j, this.why(B, A, q.b, q.a, d));
      }
    }
  }

  // The main reason a pech was lost, over the whole pech: L and W are the kites, l and w how they flew.
  why(L, W, l, w, d) {
    const n = Math.max(1, d / DT), ml = MAN[L.prof.manja], mw = MAN[W.prof.manja];
    const flying = w.f / (l.f || 1), thread = (mw.sh * mw.st) / (ml.sh * ml.st);
    if (thread > 1.1 && thread > flying) return 'manja';
    if (w.pull > n / 2 && w.ten / n >= .5) return 'pull';
    if (w.let > n / 2) return 'dheel';
    return l.ten / n < .3 ? 'loose' : 'manja';
  }

  cut(v, by, idx, how) {
    const k = v.kite, rev = by.grudge === v.id, pts = (PTS.cut + (rev ? PTS.revenge : 0)) * (this.final ? 2 : 1);
    if (rev) by.grudge = 0;
    v.grudge = by.id; v.streak = 0; by.streak++; by.pts += pts;
    this.broadcast({ t: 'cut', v: v.id, by: by.id, i: idx, x: Math.round(k.x), y: Math.round(k.y), pts, n: by.streak, rev, how });
    if (this.floats.length >= MAX_FLOATS) { const i = this.floats.findIndex(f => !f.gold); this.floats.splice(i, 1); }
    this.floats.push({ id: ++this.floatId, gold: false, v: v.id, x: k.x, y: k.y, vx: k.vx * .5, vy: k.vy * .5, by: by.id, left: FLOAT_S, hold: new Map() });
    k.cut = true; k.respawn = RESPAWN; k.pull = k.let = k.reel = false;
    k.rope = k.rope.slice(0, idx + 1);
    by.cuts++; v.lost++;
    this.sendRoom();
  }

  /* ---------- room info ---------- */
  info() {
    return {
      code: this.code, phase: this.phase, tick: this.tick, end: this.end, host: this.host, round: this.round, tod: this.tod, lvl: this.lvl, wind: this.wind, warm: this.warm, final: this.final,
      players: [...this.players.values()].map(p => ({ id: p.id, name: p.name, bot: p.bot, slot: p.slot, fx: p.fx, prof: p.prof, cuts: p.cuts, lost: p.lost, pts: p.pts, loot: p.loot, best: r1(p.best), out: Math.round(p.out * .9), on: p.bot || !!p.conn })),
      watchers: [...this.watchers.values()].map(w => ({ id: w.id, name: w.name, on: !!w.conn }))
    };
  }
  sendRoom() { this.broadcast({ t: 'room', room: this.info() }); }
}
