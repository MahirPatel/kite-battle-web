// Kai Po Che! game client: screens, controls, networking and drawing.
import * as C from './shared/config.js';
import { ANCHORS, anchorAt, SMAX, near, spare, ZMAX, clamp, ad, TAU, newKite, spawnKite, stepKite, stepRope, ai, applyInput, packInput, unpackKite, windAt, windSpeed, windAngle, windLean, verlet, segLen, cross } from './shared/sim.js';
import { V, fitView, buildScene, setStands, updateScene, drawBack, drawNear, person, tag, kite, rope, ribbon, newTails, stepTails, mini, isNight, haze, rgba, rr } from './scene.js';
import { audioInit, audioTick, setSound, setMusic, sfxThup, sfxSnap, sfxPop, sfxWindTurn, sfxShout, audioPause, audioResume, speechUnlock, cheer, shout, preview } from './audio.js';
import { soloSocket } from './solo.js';
import { createProgress, encodeChallenge, decodeChallenge } from './progress.js';

const { W, N, HZ, DT, PAPER, MAN, TAILS, PATTERNS, PRESETS, PALETTE, PALETTE_NAMES, SLOT_COL, KURTA, ROUNDS, TODS, WARMUP, SHOUTS, BOT_LEVELS } = C;
const $ = s => document.querySelector(s), $$ = s => [...document.querySelectorAll(s)];
const esc = s => String(s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const fmt = s => { s = Math.max(0, Math.ceil(s)); return (s / 60 | 0) + ':' + String(s % 60).padStart(2, '0'); };
const nowS = () => performance.now() / 1000;
const NEUTRAL = { a: null, u: 0, f: 0 };
const TOD_NAMES = { morning: 'Morning', afternoon: 'Afternoon', sunset: 'Sunset', night: 'Night' };

/* ---------- saved settings and kite ---------- */
const store = {
  get(k, d) { try { const v = JSON.parse(localStorage.getItem('kpc.' + k)); return v ?? d; } catch (_) { return d; } },
  set(k, v) { try { localStorage.setItem('kpc.' + k, JSON.stringify(v)); } catch (_) {} }
};
const set = Object.assign({ sound: true, vol: .85, music: true, vib: true, full: true, style: 'easy', ctl: 'auto', card: true, cardAuto: true }, store.get('settings', {}));
// First visit: a random ready-made kite, so friends who skip the studio don't all fly the same one.
function firstKite() { const pr = PRESETS[Math.random() * PRESETS.length | 0], p = { ...C.DEFAULT_PROF, look: { c: pr.c.slice(), p: pr.p, tc: pr.c[2] } }; store.set('prof', p); return p; }
let prof = C.cleanProf(store.get('prof', null) || firstKite());
prof.style = set.style;
const saveSet = () => store.set('settings', set);
const prog = createProgress(store);      // titles, badges, collection and daily challenge, kept on this device
// A random id for this browser, so a host's "remove" sticks. It is made up here and says nothing about you.
function devId() { let d = store.get('dev', ''); if (typeof d !== 'string' || !/^[a-z0-9]{16}$/.test(d)) { d = Array.from(crypto.getRandomValues(new Uint8Array(16)), b => (b % 36).toString(36)).join(''); store.set('dev', d); } return d; }
const today = () => { const d = new Date(); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`; };
const GOLD = { c: ['#ffc21a', '#fff6c8', '#ff8a00'], p: 'star', tc: '#fff0a0' };
const session = {
  get() { try { return JSON.parse(sessionStorage.getItem('kpc.session')); } catch (_) { return null; } },
  set(v) { try { if (v) sessionStorage.setItem('kpc.session', JSON.stringify(v)); else sessionStorage.removeItem('kpc.session'); } catch (_) {} }
};

/* ---------- state ---------- */
const cv = $('#sky'), g = cv.getContext('2d');
const st = {
  scr: 'home', ws: null, code: '', you: 0, watch: false, inRoom: false, token: '', room: null, players: new Map(), views: new Map(),
  lastMsg: 0, pingAt: 0, dropAt: 0, rtts: [], visAt: 0, offW: [], jit: 0, prevK: null, alpha: 1, shoutAt: 0,
  pred: null, predReady: false, predTick: null, hist: [], eff: NEUTRAL, lastSend: 0, err: { x: 0, y: 0 },
  snaps: [], off: null, rtt: .12, rttN: 0, wind: { v0: 68, v1: 68, a0: .6, a1: .6, t0: 0, t1: 0 }, pe: [], myPe: null,
  feed: [], t: 0, guide: {}, aimRef: null, shake: 0, fa: 0, closing: false, retry: 0, reconnecting: false, lastError: '',
  count: 0, pechBuzz: 0, sparks: [], tod: '', demo: [], dTick: 0, dAcc: 0, hudT: 0, spool: 0,
  solo: false, fl: new Map(), final: false, beat: null, news: []
};
const inp = { mode: 'mouse', touchy: false, sx: null, sy: null, down: false, rdown: false, bp: false, bd: false, br: false, keys: {}, tilt: null, tiltSeen: false, tiltOn: false, tiltWait: false, wheel: 0, moved: 0, lastMove: 0, aimPt: null, gp: null, touches: new Map() };
const cam = { x: 0, y: 0 };
let ox = 0, oy = 0;

const phase = () => st.room ? st.room.phase : '';
const flying = () => st.scr === 'game' && (phase() === 'warmup' || phase() === 'battle');
const myView = () => st.views.get(st.you);
const anyDialog = () => !!document.querySelector('dialog[open]');
const closeDialogs = () => $$('dialog[open]').forEach(d => d.close());
// The flying style in force: the server keeps a change until the next round.
const curStyle = () => { const me = st.players.get(st.you); return flying() && me ? me.prof.style : set.style; };
const median = a => { const v = a.slice().sort((x, y) => x - y); return v[v.length >> 1]; };
const nameOf = id => { const p = st.players.get(id); return !p ? 'Someone' : id === st.you ? 'You' : p.name; };
// Server clock as seen from here, in seconds and in physics steps.
const simT = () => st.off == null ? st.t : nowS() - st.off + st.rtt / 2;
const windV = y => windAt(st.wind, simT(), y);

/* ---------- haptics ---------- */
function buzz(p) {
  if (!set.vib) return;
  try { if (navigator.vibrate) navigator.vibrate(p); } catch (_) {}
  const a = inp.gp && inp.gp.vibrationActuator;
  if (a && a.playEffect) { const d = Array.isArray(p) ? p.reduce((s, v) => s + v, 0) : p; a.playEffect('dual-rumble', { duration: Math.min(600, d), strongMagnitude: .7, weakMagnitude: .4 }).catch(() => {}); }
}

/* ---------- network ---------- */
const LIMIT_MSG = "The game has used up today's free allowance. Rooms open again at 5:30 AM India time. Fly now still works: it runs on your own device.";
function connect(opts) {
  if (st.ws) { const old = st.ws; st.ws = null; old.onclose = null; try { old.close(); } catch (_) {} }
  st.solo = !!opts.solo;
  const u = new URL('/ws', location.href);
  u.protocol = location.protocol === 'https:' ? 'wss:' : 'ws:';
  if (opts.create) { u.searchParams.set('create', '1'); u.searchParams.set('dev', devId()); } else u.searchParams.set('room', opts.code);
  let ws; try { ws = opts.solo ? soloSocket() : new WebSocket(u); } catch (_) { leaveToHome('Could not reach the game server.'); return; }
  st.ws = ws; st.closing = false; st.lastError = ''; st.lastMsg = nowS();
  ws.onopen = () => { st.lastMsg = nowS(); send({ t: 'hello', v: C.PROTO, name: myName(), prof, token: opts.token, dev: devId() }); };
  ws.onmessage = e => { st.lastMsg = nowS(); let m; try { m = JSON.parse(e.data); } catch (_) { return; } onMsg(m); };
  ws.onclose = e => onClose(ws, e);
}
function send(m) { const ws = st.ws; if (ws && ws.readyState === 1) ws.send(JSON.stringify(m)); }
// A connection that went quiet (Wi-Fi to mobile data, laptop waking up): drop it and reconnect straight away.
function dropConn(ws) { ws.onclose = null; try { ws.close(); } catch (_) {} onClose(ws, { code: 1006 }); }
function onClose(ws, e) {
  if (ws !== st.ws) return;
  st.ws = null;
  if (st.closing) return;
  if (st.solo) { leaveToHome('The game stopped. Tap Fly now to start again.'); return; }
  if (e.code === C.CLOSE.update) { reloadForUpdate(); return; }
  if (C.FINAL_CLOSE.includes(e.code)) { leaveToHome(st.lastError || 'You left the room.'); return; }
  if (!st.token) { diagnose(); return; }                       // never got into a room
  if (!st.dropAt) st.dropAt = nowS();
  // Keep trying for 55 s; the room keeps your kite for 60 s.
  if (nowS() - st.dropAt < 55) {
    st.reconnecting = true; toast('Connection lost. Reconnecting…', 5000);
    const d = Math.min(4000, 700 * (1 + st.retry)); st.retry++;
    setTimeout(() => { if (!st.ws && st.code && !st.closing) connect({ code: st.code, token: st.token }); }, d);
  } else leaveToHome('Lost the connection to the room.');
}
// Could not get into a room at all: find out why, so the message is useful.
function diagnose() {
  if (st.lastError) { leaveToHome(st.lastError); return; }
  fetch('/healthz', { cache: 'no-store' })
    .then(r => r.ok ? 'Could not open the room. Please try again.' : r.status === 429 || r.status === 503 ? LIMIT_MSG : 'The game server had a problem. Please try again.',
      () => 'Could not reach the game server. Check your internet and try again.')
    .then(leaveToHome);
}
// The server runs a newer version: reload once (the saved session brings you straight back).
function reloadForUpdate() {
  let t = 0; try { t = +sessionStorage.getItem('kpc.reloaded') || 0; } catch (_) {}
  if (Date.now() - t < 60000) { leaveToHome(st.lastError || 'The game was updated. Please reload the page.'); return; }
  try { sessionStorage.setItem('kpc.reloaded', Date.now()); } catch (_) {}
  st.closing = true; toast('Updating the game…'); setTimeout(() => location.reload(), 400);
}
// Every second: ping to keep the connection alive and notice when it has gone quiet.
setInterval(() => {
  const ws = st.ws; if (!ws) return;
  const t = nowS(), play = flying();
  if (ws.readyState === 0) { if (t - st.lastMsg > 8) dropConn(ws); return; }
  if (ws.readyState !== 1) return;
  if (!st.solo && !document.hidden && t - st.lastMsg > (play ? 5 : 12)) { dropConn(ws); return; }
  if (t - st.pingAt >= (play ? 2 : 4)) { st.pingAt = t; send({ t: 'ping', c: t }); }
}, 1000);
function leaveToHome(msg) {
  st.closing = true;
  if (st.ws) { const ws = st.ws; ws.onclose = null; try { ws.close(1000); } catch (_) {} st.ws = null; }
  session.set(null);
  Object.assign(st, { solo: false, final: false, beat: null, code: '', you: 0, watch: false, inRoom: false, token: '', room: null, pred: null, predReady: false, retry: 0, dropAt: 0, reconnecting: false, pe: [], myPe: null, sparks: [] });
  st.players.clear(); st.views.clear(); st.fl.clear();
  document.body.classList.remove('solo', 'final');
  closeDialogs(); keepAwake(false); setBusy(false);
  document.body.classList.remove('watch', 'pechon');
  history.replaceState(null, '', location.pathname);
  setStands(DEMO_SLOTS.map(s => ANCHORS[s].px));
  setTod('afternoon');
  show('home');
  homeError(msg || '');
}
function onMsg(m) {
  switch (m.t) {
    case 'welcome': {
      const rejoin = st.reconnecting;
      st.you = m.you; st.watch = !!m.watch; st.token = m.token; st.code = m.room.code; st.retry = 0; st.dropAt = 0;
      if (!st.solo) session.set({ code: st.code, token: st.token });
      document.body.classList.toggle('solo', st.solo);
      const query = st.solo ? '' : '?room=' + st.code;
      if (!st.inRoom) {
        // An extra history step, so the phone's back gesture asks before leaving instead of quitting.
        st.inRoom = true; history.replaceState(null, '', location.pathname + query);
        history.pushState({ kpc: 1 }, '', location.pathname + query);
      }
      setBusy(false);
      if (m.note === 'seat') { toast('A kite is free. You are flying now!', 3500); buzz(40); }
      else if (m.note === 'restarted') toast('The room restarted after an update, so you joined again.', 4500);
      else if (m.note === 'expired') toast('You were away too long, so you joined again with a new kite.', 4500);
      else if (st.watch && !rejoin) toast('All 6 kites are taken. You are watching and get the next free kite.', 4500);
      else if (rejoin) toast('Back in the room');
      st.reconnecting = false;
      keepAwake(true);
      applyRoom(m.room, true);
      if (st.solo && m.room.phase === 'lobby') soloStart();
      break;
    }
    case 'room': applyRoom(m.room, false); break;
    case 's': onSnap(m); break;
    case 'cut': onCut(m); break;
    case 'loot': onLoot(m); break;
    case 'final': onFinal(); break;
    case 'wind': onWind(m); break;
    case 'sh': onShout(m); break;
    case 'pong': {
      // Round-trip time: the middle of the last 8, ignoring pings sent before the page was last hidden.
      const r = nowS() - m.c;
      if (r >= 0 && r < 5 && m.c >= st.visAt) { st.rtts.push(r); if (st.rtts.length > 8) st.rtts.shift(); st.rtt = median(st.rtts); st.rttN++; }
      break;
    }
    case 'error': st.lastError = m.m; break;
  }
}

function applyRoom(r, fresh) {
  const prev = st.room ? st.room.phase : '', prevHost = st.room ? st.room.host : 0;
  st.room = r; st.wind = r.wind;
  st.players = new Map(r.players.map(p => [p.id, p]));
  for (const p of r.players) ensureView(p);
  for (const id of [...st.views.keys()]) if (!st.players.has(id)) st.views.delete(id);
  setStands(r.players.map(p => standOf(p).px));
  const me = st.players.get(st.you);
  if (!me && !st.watch) { leaveToHome('You left the room.'); return; }
  document.body.classList.toggle('watch', st.watch);
  if (st.pred && me) st.pred.prof = me.prof;
  if (!fresh && prevHost && prevHost !== r.host && r.host === st.you) toast('You are the host now.', 3000);
  st.final = !!r.final; document.body.classList.toggle('final', st.final);
  if (r.tod !== st.tod) setTod(r.tod);
  if (r.phase !== prev || fresh) onPhase(r.phase, prev, fresh);
  if (st.scr === 'lobby') renderLobby();
  if (st.scr === 'result') renderResult();
  if (st.scr === 'game') hud();
}
function onPhase(ph, prev, fresh) {
  if (ph !== prev && $('#leaveDlg').open) $('#leaveDlg').close();      // its buttons belong to the old phase
  if (ph === 'result' && prev === 'battle' && !fresh) roundDone();
  if (ph === 'lobby' || ph === 'result') {
    st.fl.clear();
    st.pe = []; st.myPe = null; st.sparks = []; document.body.classList.remove('pechon');
    show(ph); return;
  }
  const wasFlying = prev === 'warmup' || prev === 'battle';
  if (!wasFlying || fresh) startPlay();
  show('game');
  if (ph === 'warmup' && prev !== 'warmup') {
    st.guide = { aim: 0, pull: 0, let: 0, reel: 0 }; st.aimRef = null; st.count = 0;
    if (!st.watch && longWarm()) banner('અભ્યાસ', 'Practice time', `${st.room.warm} seconds to try the controls. Strings can't cut yet.`);
  }
  if (ph === 'battle' && prev === 'warmup') {
    if (longWarm()) store.set('practised', true);
    banner('પેચ!', 'Pech on!', st.beat ? `Beat ${st.beat.name}: ${points(st.beat.pts)}` : 'Cut kites, catch loose ones, score points.');
    feed('The battle is on. Cross a string and pull!'); buzz(90); cheer(.5);
    // Once you have tried every control, the card steps aside for the battle (the ? button brings help back).
    if (set.cardAuto && set.card && ['aim', 'pull', 'let', 'reel'].every(k => st.guide[k])) { set.card = false; saveSet(); applySettings(); toast('Controls card hidden. Tap ? for help any time.', 3200); }
  }
}
const longWarm = () => (st.room.warm ?? WARMUP) > 5;
function startPlay() {
  const me = st.players.get(st.you);
  st.snaps = []; st.off = null; st.offW = []; st.jit = 0; st.predTick = null; st.predReady = false; st.prevK = null; st.hist = [{ k: -Infinity, m: NEUTRAL }];
  st.eff = { a: null, u: 0, f: -1 };   // forces the first controls to be sent, so the server never keeps old ones
  st.err = { x: 0, y: 0 }; st.pe = []; st.myPe = null; st.sparks = []; st.feed = []; st.fl.clear(); $('#feed').innerHTML = '';
  st.pred = me ? newKite(me.id, me.slot, me.prof, me.fx) : null;
  for (const v of st.views.values()) Object.assign(v, { ready: false, free: null, cut: false, cutLife: null, lastLife: null });
}
const standOf = p => anchorAt(p.fx ?? C.SLOTS[p.slot]);
function ensureView(p) {
  let v = st.views.get(p.id);
  if (!v) {
    const a = standOf(p);
    v = { id: p.id, a, x: a.hx, y: a.hy - 300, vx: 0, vy: 0, nose: -Math.PI / 2, om: 0, ten: .5, L: 500, z: 0, pull: false, let: false, reel: false, inP: false, cut: false,
      hp: 1, life: 0, lastLife: null, cutLife: null, rope: [], tails: [], free: null, sc: 1, df: 0, pulse: 0, wasPull: false, hy: a.hy, ready: false };
    st.views.set(p.id, v);
  }
  if (v.a.fx !== standOf(p).fx) { v.a = standOf(p); v.hy = v.a.hy; }
  Object.assign(v, { name: p.name, prof: p.prof, bot: p.bot, me: p.id === st.you, slot: p.slot, paper: p.prof.paper, hm: MAN[p.prof.manja].hm, col: SLOT_COL[p.slot] });
  return v;
}

/* ---------- snapshots, prediction and smoothing ---------- */
function onSnap(m) {
  const K = m.k, t = nowS(), sample = t - K / HZ;
  if (st.off == null || Math.abs(sample - st.off) > 1) { st.off = sample; st.offW = []; st.snaps = []; st.predTick = null; st.jit = 0; }
  // Clock offset = the earliest arrival over the last 2 s, so it recovers quickly after a slow patch.
  st.offW.push([t, sample]); while (st.offW.length && st.offW[0][0] < t - 2) st.offW.shift();
  let lo = Infinity; for (const w of st.offW) lo = Math.min(lo, w[1]);
  st.off = lo < st.off ? lo : st.off + (lo - st.off) * .2;
  st.jit = st.jit * .9 + Math.max(0, sample - st.off) * .1;      // how late snapshots usually are
  const map = new Map(); for (const a of m.ks) { const s = unpackKite(a); map.set(s.id, s); }
  st.snaps.push({ k: K, map }); if (st.snaps.length > 40) st.snaps.shift();
  st.pe = m.pe || []; onFloat(m.fk || []);
  const mine = map.get(st.you);
  if (mine && st.pred) reconcile(K, mine);
}
// Your kite: take the server's word for where it was, then replay your newer controls on top.
function reconcile(K, s) {
  const k = st.pred, bx = k.x, by = k.y, had = st.predReady && !k.cut, respawn = k.life !== s.life, pt = st.predTick;
  Object.assign(k, { x: s.x, y: s.y, vx: s.vx, vy: s.vy, nose: s.nose, phi: s.phi, om: s.om, L: s.L, R: s.R, z: s.z, lo: s.lo, ten: s.ten, was: s.was, inP: s.inP, cut: s.cut, hp: s.hp, life: s.life });
  let i = st.hist.length - 1; while (i > 0 && st.hist[i].k > K) i--;
  if (i > 0) st.hist.splice(0, i);
  const ahead = clamp(Math.round((st.rtt + .25) * HZ) + 12, 45, 150);   // slow links run further ahead
  if (st.predTick == null || st.predTick < K || st.predTick - K > ahead) st.predTick = K;
  else for (let t = K + 1; t <= st.predTick; t++) { applyInput(k, inputAt(t)); stepKite(k, t, st.wind); }
  if (had && !respawn && !s.cut && pt === st.predTick) { const c = Math.hypot(bx - k.x, by - k.y); st.corr = Math.max(st.corr || 0, c); st.corrN = (st.corrN || 0) + 1; st.corrSum = (st.corrSum || 0) + c; }
  if (had && !respawn && !s.cut) { st.err.x += bx - k.x; st.err.y += by - k.y; if (Math.hypot(st.err.x, st.err.y) > 90) st.err = { x: 0, y: 0 }; }
  else st.err = { x: 0, y: 0 };
  st.predReady = true; st.prevK = null;
}
function inputAt(t) { let m = st.hist[0].m; for (const h of st.hist) { if (h.k <= t) m = h.m; else break; } return m; }
function predict() {
  const k = st.pred; if (!k || !st.predReady || st.off == null) return;
  const tc = (nowS() - st.off + st.rtt) * HZ + 2, target = Math.floor(tc);
  if (target - st.predTick > 30) { st.predTick = target - 1; st.prevK = null; }
  let n = 0;
  while (st.predTick < target && n++ < 6) {
    st.predTick++;
    const m = sampleInput(st.predTick);
    st.prevK = { x: k.x, y: k.y, nose: k.nose };
    applyInput(k, m);
    if (stepKite(k, st.predTick, st.wind)) onMyPull();
  }
  st.alpha = st.prevK ? clamp(tc - st.predTick, 0, 1) : 1;   // how far between the last two steps this frame is
}
// Read the controls; send them to the server only when they change (saves free-plan requests).
function sampleInput(tick) {
  const raw = readControls(), m = packInput(raw), e = st.eff, t = nowS();
  if (inp.wheel > 0) inp.wheel = Math.max(0, inp.wheel - 160 * DT / .35); else if (inp.wheel < 0) inp.wheel = Math.min(0, inp.wheel + 240 * DT / .35);
  const changed = m.f !== e.f || m.u !== e.u || (m.a == null) !== (e.a == null);
  const aimMoved = m.a != null && e.a != null && Math.abs(ad(m.a / 1000, e.a / 1000)) > .03;
  if (changed || (aimMoved && t - st.lastSend > 1 / 15)) {
    st.eff = m; st.lastSend = t; st.hist.push({ k: tick, m });
    if (st.hist.length > 400) { const cut = st.hist.length - 400; st.hist[0] = { k: -Infinity, m: st.hist[cut].m }; st.hist.splice(1, cut); }
    send({ t: 'in', k: tick, a: m.a, u: m.u, f: m.f });
  }
  // Warm-up checklist
  const gd = st.guide;
  if (raw.pull) gd.pull = 1; if (raw.let) gd.let = 1; if (raw.reel) gd.reel = 1;
  if (raw.turn) gd.aim = 1;
  if (raw.aim != null) { if (st.aimRef == null) st.aimRef = raw.aim; else if (Math.abs(ad(raw.aim, st.aimRef)) > .6) gd.aim = 1; }
  if (curStyle() === 'classic' && raw.pull) gd.aim = 1;
  return st.eff;
}
function onMyPull() { const v = myView(); if (v) sfxThup(v, v.a); buzz(10); }

// Other kites are drawn a few steps in the past, sliding smoothly between snapshots.
function interpolate() {
  const sn = st.snaps; if (st.off == null || !sn.length) return;
  const rt = (nowS() - st.off) * HZ - (5 + clamp(st.jit * HZ * 1.5, 0, 10));   // wait longer on jittery links
  let j = sn.findIndex(s => s.k > rt), s0, s1, u = 0, ex = 0;
  if (j === -1) { s0 = s1 = sn[sn.length - 1]; ex = clamp(rt - s0.k, 0, 6) / HZ; }
  else if (j === 0) s0 = s1 = sn[0];
  else { s0 = sn[j - 1]; s1 = sn[j]; u = (rt - s0.k) / (s1.k - s0.k); }
  for (const v of st.views.values()) {
    if (v.me && st.pred && st.predReady) continue;
    const a = s0.map.get(v.id); if (!a) continue;
    let b = s1.map.get(v.id) || a; if (b.life !== a.life) b = a;
    const f = u < .5 ? a : b;
    v.x = a.x + (b.x - a.x) * u + a.vx * ex; v.y = a.y + (b.y - a.y) * u + a.vy * ex;
    v.vx = a.vx + (b.vx - a.vx) * u; v.vy = a.vy + (b.vy - a.vy) * u;
    v.nose = a.nose + ad(b.nose, a.nose) * u; v.om = a.om + (b.om - a.om) * u;
    v.z = a.z + (b.z - a.z) * u; v.L = a.L + (b.L - a.L) * u; v.ten = a.ten + (b.ten - a.ten) * u;
    v.pull = f.pull; v.let = f.let; v.reel = f.reel; v.inP = f.inP; v.hp = f.hp; v.life = f.life; v.cut = f.cut;
    v.ready = true;
  }
  // Newest data for hit points and cuts of every kite, including yours.
  const latest = sn[sn.length - 1].map;
  for (const v of st.views.values()) { const s = latest.get(v.id); if (s) v.hpNow = s.hp; }
}
function ownToView(dt) {
  const v = myView(), k = st.pred; if (!v || !k || !st.predReady) return;
  const d = Math.exp(-dt * 9); st.err.x *= d; st.err.y *= d;
  // Blend between the last two physics steps so the kite glides on 90/120/144 Hz screens too.
  const p = st.prevK, a = st.alpha, x = p ? p.x + (k.x - p.x) * a : k.x, y = p ? p.y + (k.y - p.y) * a : k.y, nose = p ? p.nose + ad(k.nose, p.nose) * a : k.nose;
  Object.assign(v, { x: x + st.err.x, y: y + st.err.y, vx: k.vx, vy: k.vy, nose, om: k.om, L: k.L, z: k.z, ten: k.ten, pull: k.pull, let: k.let, reel: k.reel, inP: k.inP, hp: k.hp, life: k.life, cut: k.cut, ready: true });
}

/* ---------- visual update of kites, strings and tails ---------- */
function initRope(v) { v.rope = Array.from({ length: N }, (_, i) => { const f = i / (N - 1), x = v.a.hx + (v.x - v.a.hx) * f, y = v.hy + (v.y - v.hy) * f; return { x, y, px: x, py: y }; }); }
// Size and haze of a kite: string gone into the distance matters most, height a little. Returns the size.
function depth(v) {
  const hf = clamp(((v.a ? v.a.roof : v.roof) - 110 - v.y) / 600, 0, 1), p = near(v.z || 0);
  v.df = clamp((1 - p) * 1.35 + .1 * hf, 0, 1); return (1.25 - .14 * hf) * p;
}
function updView(v, dt, sgn, ref) {
  if (!v.ready) return;
  if (v.lastLife !== v.life) { v.lastLife = v.life; initRope(v); v.tails = newTails(v.prof.tail, v.x, v.y); v.sc = depth(v); }
  const cut = v.cut || v.cutLife === v.life;
  v.hy += ((v.a.hy + (v.pull && !cut ? 8 : 0)) - v.hy) * Math.min(1, dt * 12);
  v.sc += (depth(v) - v.sc) * Math.min(1, dt * 5);
  if (v.pull && !v.wasPull && !cut) { v.pulse = 1; if (!v.me) sfxThup(v, ref); }
  v.wasPull = v.pull; v.pulse = Math.max(0, v.pulse - dt * 3.5);
  verlet(v.rope, segLen(v.L), { x: v.a.hx, y: v.hy }, cut ? null : { x: v.x, y: v.y }, dt, 120, 20 * sgn);
  if (!cut) stepTails(v.tails, v.x, v.y, v.nose, v.sc, dt, sgn);
}
// Kites floating free: the server says where they are, so everyone races for the same one.
function onFloat(list) {
  const seen = new Set();
  for (const [id, x, y, gold, owner, left] of list) {
    seen.add(id); let f = st.fl.get(id);
    if (!f) {
      const v = !gold && st.views.get(owner), old = v && v.free, pr = v ? v.prof : C.DEFAULT_PROF;
      if (old) { f = old; v.free = null; }
      else f = { x, y, vx: 0, vy: 0, rot: 0, spin: gold ? .5 : 1.5, prof: gold ? { ...C.DEFAULT_PROF, paper: 1, tail: 3, look: GOLD } : pr, sc: 1, seg: 8, tails: newTails(gold ? 3 : pr.tail, x, y), trail: Array.from({ length: 12 }, (_, i) => ({ x, y: y + (11 - i) * 8, px: x, py: y + (11 - i) * 8 })) };
      Object.assign(f, { id, gold: !!gold, owner, tx: x, ty: y }); st.fl.set(id, f);
      if (gold) { banner('સોનેરી પતંગ!', 'Golden patang!', 'Touch it with your string and pull: 3 points', true); sfxShout(true); buzz([30, 40, 30]); }
    }
    f.tx = x; f.ty = y; f.left = left;
  }
  for (const [id] of st.fl) if (!seen.has(id)) st.fl.delete(id);
}
function stepFloat(f, dt, sgn) {
  const e = 1 - Math.exp(-dt * 9); f.x += (f.tx - f.x) * e; f.y += (f.ty - f.y) * e;
  f.rot = f.gold ? Math.sin(st.t * 1.6) * .35 : f.rot + f.spin * dt * .6;
  verlet(f.trail, f.seg, null, { x: f.x, y: f.y }, dt, 120, 20 * sgn);
  stepTails(f.tails, f.x, f.y, f.rot - Math.PI / 2, f.sc, dt, sgn);
}
function stepFree(v, dt, sgn) {
  const f = v.free; if (!f) return;
  f.vx += (windV(f.y).x * .85 - f.vx) * .7 * dt; f.vy += (22 + Math.sin(st.t * 2.3 + f.spin) * 18 - f.vy) * .9 * dt;
  f.x += f.vx * dt; f.y += f.vy * dt; f.rot += f.spin * dt * .6;
  verlet(f.trail, f.seg, null, { x: f.x, y: f.y }, dt, 120, 20 * sgn);
  stepTails(f.tails, f.x, f.y, f.rot - Math.PI / 2, f.sc, dt, sgn);
  if (f.x > W + V.M + 100 || f.x < -V.M - 100 || f.y > 930) v.free = null;
}

/* ---------- server events ---------- */
function onCut(m) {
  const v = st.views.get(m.v); if (!v) return;
  const r = v.rope, idx = clamp(m.i | 0, 1, Math.max(1, r.length - 2));
  v.free = { x: v.x, y: v.y, vx: v.vx * .4, vy: v.vy * .4, rot: v.nose + Math.PI / 2, spin: Math.random() < .5 ? -1.5 : 1.5, prof: v.prof, sc: v.sc, seg: segLen(v.L), tails: v.tails, trail: r.slice(idx + 1).map(q => ({ ...q })) };
  v.rope = r.slice(0, idx + 1); v.tails = []; v.cutLife = v.life; v.cut = true;
  if (m.v === st.you && st.pred) st.pred.cut = true;
  const me = myView(); sfxSnap(v, me ? me.a : v.a);
  st.shake = m.by === st.you || m.v === st.you ? 9 : 3;
  const by = st.views.get(m.by);
  if (m.by === st.you) {
    const big = m.n >= 4 ? `${m.n} in a row!` : m.n === 3 ? 'Triple Kai Po Che!' : m.n === 2 ? 'Double Kai Po Che!' : 'Kai Po Che!';
    banner('કાઈ પો છે!', big, `You cut ${nameOf(m.v)}: +${m.pts}${m.rev ? ', revenge!' : ''}`, true); feed(`You cut ${nameOf(m.v)}. ${HOW_WON[m.how] || ''}`);
    news(prog.cut({ how: m.how, n: m.n, rev: m.rev, gold: false, final: st.final })); shout('kaipoche'); cheer(1, v.x); buzz([60, 40, 60, 40, 140]); }
  else if (m.v === st.you) { banner('લપેટ!', 'Lapet!', `${nameOf(m.by)} cut you. ${HOW_LOST[m.how] || ''}`); feed(`${nameOf(m.by)} cut your kite`); news(prog.lost()); shout('lapet'); cheer(.6, by ? by.x : v.x); buzz(350); }
  else { feed(`${nameOf(m.by)} cut ${nameOf(m.v)}${m.n > 1 ? `, ${m.n} in a row` : ''}`); cheer(.35, v.x); }
}
// Why a string gave way, so every cut teaches something.
const HOW_WON = { pull: 'Your tight pull did it.', dheel: 'Your fast dheel did it.', loose: 'Their string was loose.', manja: 'Your string held out longer.' };
const HOW_LOST = { pull: 'They pulled harder.', dheel: 'Their dheel was faster.', loose: 'Your string was loose: pull or let out in a pech.', manja: 'Their string held out longer.' };
function onLoot(m) {
  const f = st.fl.get(m.id), mine = m.by === st.you, what = m.gold ? 'the golden patang' : m.v === st.you ? 'your old kite' : `${nameOf(m.v)}'s kite`;
  st.fl.delete(m.id);
  for (let i = 0; i < (m.gold ? 40 : 18); i++) st.sparks.push({ x: m.x, y: m.y, vx: (Math.random() - .5) * 220, vy: -60 - Math.random() * 120, l: .6 });
  feed(`${nameOf(m.by)} caught ${what}`);
  if (!mine) return;
  banner(m.gold ? 'સોનેરી પતંગ!' : 'લૂંટ!', m.gold ? 'Golden catch!' : 'Looted!', `You caught ${what}: +${m.pts}`, true); cheer(m.gold ? 1 : .5, m.x); buzz([40, 30, 80]);
  const p = st.players.get(m.v); news(prog.loot({ gold: m.gold, look: m.gold ? GOLD : f ? f.prof.look : p ? p.prof.look : GOLD, owner: m.gold ? '' : nameOf(m.v) }));
}
function onFinal() {
  st.final = true; document.body.classList.add('final');
  banner('છેલ્લી ૩૦ સેકન્ડ!', 'Last 30 seconds!', 'Everything counts double', true); feed('Last 30 seconds: double points!'); buzz([80, 50, 80]); cheer(.9);
}
// Titles, badges and daily progress pop up one after another.
let newsT = 0;
function news(items) { if (!items || !items.length) return; st.news.push(...items); if (!newsT) nextNews(); }
function nextNews() { const n = st.news.shift(); if (!n) { newsT = 0; return; } toast((n.gu ? n.gu + '  ' : '') + n.text, 2600); newsT = setTimeout(nextNews, 2800); }
function roundDone() {
  const me = st.players.get(st.you); st.rnews = []; st.beatMsg = '';
  if (!me || st.watch) return;
  const mine = rankList().find(x => x.p.id === st.you);
  st.rnews = prog.round({ pts: me.pts, cuts: me.cuts, lost: me.lost, loot: me.loot, rank: mine ? mine.rank : 9, players: st.players.size, solo: st.solo, secs: st.room.round, lvl: st.room.lvl }) || [];
  if (st.beat) st.beatMsg = me.pts > st.beat.pts ? `You beat ${st.beat.name}'s ${points(st.beat.pts)}!` : me.pts === st.beat.pts ? `Level with ${st.beat.name} on ${points(st.beat.pts)}.` : `${st.beat.pts - me.pts + 1} more to beat ${st.beat.name}'s ${points(st.beat.pts)}.`;
}
function onWind(m) {
  st.wind = m.w;
  if (m.flip) { feed('The wind is turning. Kites will swing to the other side.'); toast('The wind is turning', 2600); buzz([30, 60, 30]); sfxWindTurn(); }
  else feed(m.w.v1 > m.w.v0 ? 'The breeze is picking up.' : 'The breeze is easing off.');
}

/* ---------- controls ---------- */
function toWorld(sx, sy) { const r = cv.width / (cv.clientWidth || 1); return { x: sx * r / V.k - V.offX + ox, y: sy * r / V.k - V.T0 + oy }; }
function readPad() { try { const ps = navigator.getGamepads ? navigator.getGamepads() : []; for (const p of ps) if (p && p.connected) return p; } catch (_) {} return null; }
function readControls() {
  if (anyDialog()) { inp.aimPt = null; return { aim: null, turn: 0, pull: false, let: false, reel: false }; }   // nothing while a window is open
  const K = inp.keys, gp = inp.gp, k = st.pred;
  let aim = null, pull = inp.down || inp.bp || K.Space || K.ArrowUp || K.KeyW,
    lt = inp.rdown || inp.bd || K.ArrowDown || K.KeyS || K.ShiftLeft || K.ShiftRight || K.KeyL,
    reel = inp.br || K.KeyR, turn = (K.ArrowRight || K.KeyD ? 1 : 0) - (K.ArrowLeft || K.KeyA ? 1 : 0);
  inp.aimPt = null;
  if (inp.mode === 'mouse' && inp.sx != null && (!inp.touchy || inp.down) && k) { const w = toWorld(inp.sx, inp.sy); inp.aimPt = w; const dx = w.x - k.x, dy = w.y - k.y; if (dx * dx + dy * dy > 900) aim = Math.atan2(dy, dx); }
  if (inp.mode === 'tilt' && inp.tilt != null) aim = -Math.PI / 2 + clamp(inp.tilt / 35, -1, 1) * 1.5;
  if (gp) {
    const B = i => !!(gp.buttons[i] && gp.buttons[i].pressed);
    pull = pull || B(7) || B(0); lt = lt || B(6) || B(1); reel = reel || B(5);
    if (inp.mode === 'pad') { const ax = gp.axes[0] || 0, ay = gp.axes[1] || 0; if (Math.hypot(ax, ay) > .35) aim = Math.atan2(ay, ax); }
  }
  if (turn) aim = null;
  if (curStyle() === 'classic') { aim = null; turn = 0; inp.aimPt = null; }
  if (inp.wheel > 0) lt = true; else if (inp.wheel < 0) reel = true;
  return { aim, turn, pull: !!pull, let: !!lt, reel: !!reel };
}
function setMode(m, user) {
  if (m === 'auto') { set.ctl = 'auto'; saveSet(); return; }
  if (user) { set.ctl = m; saveSet(); }
  if (m === 'tilt') { enableTilt(); return; }
  inp.mode = m; inp.moved = 0;
  if (m === 'pad' && user && !readPad()) toast('Connect a gamepad and press any button.');
}
const autoSwitch = m => { if (set.ctl === 'auto' && inp.mode !== m) setMode(m); };
async function enableTilt() {
  try { const D = window.DeviceOrientationEvent; if (!D) throw 0; if (typeof D.requestPermission === 'function' && (await D.requestPermission()) !== 'granted') throw 0; }
  catch (_) { toast('Tilt needs a phone and a secure (https) page.'); tiltFailed(); return; }
  inp.tiltSeen = false; inp.mode = 'tilt';
  if (!inp.tiltOn) { addEventListener('deviceorientation', onTilt); inp.tiltOn = true; }
  setTimeout(() => { if (inp.mode === 'tilt' && !inp.tiltSeen) { toast('No tilt sensor found on this device.'); tiltFailed(); } }, 1500);
}
function tiltFailed() { inp.mode = 'mouse'; set.ctl = 'auto'; saveSet(); applySettings(); }
function onTilt(e) {
  if (e.gamma == null) return; inp.tiltSeen = true;
  // Older iPhones have no screen.orientation, only window.orientation (90 or -90).
  const a = screen.orientation ? screen.orientation.angle : typeof window.orientation === 'number' ? (window.orientation + 360) % 360 : 0;
  inp.tilt = a === 90 ? e.beta : a === 270 ? -e.beta : e.gamma;
}
function resetInput() { Object.assign(inp, { down: false, rdown: false, bp: false, bd: false, br: false, keys: {}, wheel: 0 }); inp.touches.clear(); $$('.ctrls button').forEach(b => b.classList.remove('on')); }
// Let go of everything and tell the server at once: a hidden page stops sending, so a held Dheel would keep feeding string.
function letGo() {
  resetInput();
  if (!flying() || !st.pred || st.predTick == null) return;
  const e = st.eff; if (e.f === 0 && e.u === 0 && e.a == null) return;
  const k = st.predTick + 1; st.eff = NEUTRAL; st.hist.push({ k, m: NEUTRAL }); send({ t: 'in', k, a: null, u: 0, f: 0 });
}

function hold(el, key) {
  el.addEventListener('pointerdown', e => { e.preventDefault(); try { el.setPointerCapture(e.pointerId); } catch (_) {} inp[key] = true; el.classList.add('on'); });
  const up = () => { inp[key] = false; el.classList.remove('on'); };
  ['pointerup', 'pointercancel', 'lostpointercapture'].forEach(ev => el.addEventListener(ev, up));
}
hold($('#bpull'), 'bp'); hold($('#bdheel'), 'bd'); hold($('#breel'), 'br');
// Mouse buttons come from e.buttons: pressing a second button while one is held only sends a move event.
function mouseBtns(e) { inp.down = !!(e.buttons & 1); inp.rdown = !!(e.buttons & 2); }
// Fingers on the sky: any finger pulls, the first one aims (a thumb that misses a button doesn't steal the aim).
function primaryTouch() { const f = inp.touches.values().next().value; if (f) { inp.sx = f.x; inp.sy = f.y; } inp.down = inp.touches.size > 0; }
cv.addEventListener('pointermove', e => {
  if (e.pointerType === 'mouse') {
    const t = nowS(); if (t - inp.lastMove > .3) inp.moved = 0; inp.lastMove = t;      // only deliberate movement switches to mouse
    if (inp.sx != null && !inp.touchy) inp.moved += Math.abs(e.clientX - inp.sx) + Math.abs(e.clientY - inp.sy);
    inp.touchy = false; inp.sx = e.clientX; inp.sy = e.clientY;
    if (inp.moved > 12) autoSwitch('mouse');
    if (flying()) mouseBtns(e);
    return;
  }
  const f = inp.touches.get(e.pointerId); if (f) { f.x = e.clientX; f.y = e.clientY; primaryTouch(); }
});
cv.addEventListener('pointerdown', e => {
  if (!flying() || st.watch) return; e.preventDefault();
  try { cv.setPointerCapture(e.pointerId); } catch (_) {}
  if (inp.tiltWait) { inp.tiltWait = false; enableTilt(); }
  if (e.pointerType === 'mouse') { inp.touchy = false; inp.sx = e.clientX; inp.sy = e.clientY; mouseBtns(e); return; }
  inp.touchy = true; inp.touches.set(e.pointerId, { x: e.clientX, y: e.clientY }); primaryTouch();
  if (inp.mode !== 'tilt') autoSwitch('mouse');
});
const pointerUp = e => { if (e.pointerType === 'mouse') { mouseBtns(e); return; } inp.touches.delete(e.pointerId); primaryTouch(); };
cv.addEventListener('pointerup', pointerUp);
cv.addEventListener('pointercancel', e => { if (e.pointerType === 'mouse') inp.down = inp.rdown = false; else pointerUp(e); });
cv.addEventListener('contextmenu', e => { if (flying()) e.preventDefault(); });
cv.addEventListener('wheel', e => {
  if (!flying()) return; e.preventDefault();
  let d = e.deltaY * (e.deltaMode === 1 ? 16 : e.deltaMode === 2 ? 400 : 1); if (!d) return;
  d = Math.sign(d) * Math.max(Math.abs(d), 110);                   // one notch is always a short, noticeable feed
  if (Math.sign(d) !== Math.sign(inp.wheel)) inp.wheel = 0;          // changing direction cancels the rest
  inp.wheel = clamp(inp.wheel + d, -150, 150);                       // a long trackpad flick can't queue seconds of let-out
}, { passive: false });
const STEER = ['ArrowLeft', 'ArrowRight', 'KeyA', 'KeyD'], GAME = ['Space', 'ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight'];
// Leave confirmation. Esc or the back gesture opens it; the host can also end the round for everyone.
function openLeave() {
  const r = st.room; if (!r || anyDialog()) return;
  letGo();
  const host = r.host === st.you, ph = r.phase, play = (ph === 'warmup' || ph === 'battle') && !st.watch;
  $('#leaveH').textContent = play ? 'Leave the game?' : 'Leave the room?';
  $('#stay').textContent = play ? 'Keep flying' : 'Stay';
  $('#endround').hidden = !host || !(ph === 'warmup' || ph === 'battle');
  $('#endround').textContent = ph === 'battle' ? 'End the round for everyone' : 'Stop practice, back to lobby';
  $('#leaveMsg').textContent = st.watch ? 'You will lose your place in the queue for a kite.' : ph === 'battle' && !st.solo ? 'Your kite comes down and the round goes on without you.' : st.solo ? 'You can start again any time with Fly now.' : 'You can join again with the room code ' + st.code + '.';
  $('#leaveDlg').showModal();
}
// Phone back gesture: closes an open window first, otherwise asks before leaving.
addEventListener('popstate', () => { if (!st.room) return; history.pushState({ kpc: 1 }, '', location.pathname + (st.solo ? '' : '?room=' + st.code)); if (anyDialog()) closeDialogs(); else openLeave(); });
$('#rotate').addEventListener('click', () => $('#rotate').classList.add('gone'));
addEventListener('keydown', e => {
  if (e.code === 'Escape' && st.room && !anyDialog() && st.scr === 'game') { e.preventDefault(); openLeave(); return; }
  if (!flying() || e.target.closest('input,dialog,textarea') || anyDialog()) return;
  const n = /^Digit([1-6])$/.exec(e.code); if (n) { sendShout(+n[1] - 1); return; }
  if (GAME.includes(e.code)) e.preventDefault();
  inp.keys[e.code] = true;
  if (STEER.includes(e.code)) autoSwitch('keys');
});
addEventListener('keyup', e => { inp.keys[e.code] = false; });
addEventListener('blur', letGo);
addEventListener('pagehide', letGo);
document.addEventListener('visibilitychange', () => {
  if (document.hidden) { letGo(); audioPause(); }
  else { st.visAt = nowS(); if (set.sound) audioResume(); if (st.room) keepAwake(true); }
});
// Sound may only start inside a tap or key press (iPhones also need it after a call or lock).
['pointerdown', 'pointerup', 'click', 'touchend', 'keydown'].forEach(ev => addEventListener(ev, () => { if (set.sound) audioInit(); }, true));

/* ---------- quick shouts ---------- */
function sendShout(i) {
  if (st.watch || !flying() || nowS() - st.shoutAt < 1.25) return;
  st.shoutAt = nowS(); send({ t: 'shout', i }); toggleShouts(false);
}
function onShout(m) {
  const v = st.views.get(m.id); if (!v || !SHOUTS[m.i]) return;
  v.shout = { i: m.i, until: st.t + 2.8 }; sfxShout(m.id === st.you);
}
function toggleShouts(on) {
  const tray = $('#shouts'); on = on ?? tray.hidden;
  if (on && !tray.innerHTML) tray.innerHTML = SHOUTS.map(([en, gu], i) => `<button data-shout="${i}">${esc(en)}<small>${gu}</small><kbd>${i + 1}</kbd></button>`).join('');
  tray.hidden = !on; $('#qshout').setAttribute('aria-expanded', on);
}

/* ---------- full screen and keeping the screen awake ---------- */
const canFull = () => !!(document.fullscreenEnabled || document.webkitFullscreenEnabled);
const isFull = () => !!(document.fullscreenElement || document.webkitFullscreenElement);
const phoneish = () => matchMedia('(pointer: coarse)').matches;
function goFull(on) {
  const d = document, el = d.documentElement;
  try {
    if (on && !isFull() && canFull()) {
      const r = (el.requestFullscreen || el.webkitRequestFullscreen).call(el, { navigationUI: 'hide' });
      const lock = () => { try { screen.orientation.lock('landscape').catch(() => {}); } catch (_) {} };
      if (r && r.then) r.then(lock, () => {}); else lock();
    } else if (!on && isFull()) (d.exitFullscreen || d.webkitExitFullscreen).call(d);
  } catch (_) {}
}
['fullscreenchange', 'webkitfullscreenchange'].forEach(ev => document.addEventListener(ev, () => $('#qfull').setAttribute('aria-pressed', isFull())));
let wake = null;
async function keepAwake(on) {
  try {
    if (on && !wake && navigator.wakeLock && !document.hidden) { wake = await navigator.wakeLock.request('screen'); wake.addEventListener('release', () => { wake = null; }); }
    else if (!on && wake) { const w = wake; wake = null; await w.release(); }
  } catch (_) { wake = null; }
}
// Taps that start playing: unlock speech and, on phones, go full screen.
function playTap() { speechUnlock(); if (phoneish() && set.full) goFull(true); }

/* ---------- drawing ---------- */
function drawKite(v, sgn, boost) {
  const q = PAPER[v.prof.paper], s = 26 * v.sc * boost * (1 + .08 * v.pulse), sp = Math.hypot(v.vx, v.vy), yaw = clamp(v.om * .28, -1.15, 1.15), rip = clamp((1 - v.ten) * .9 + (v.let ? .35 : 0), 0, 1);
  if (sp > 140) { const a = Math.min(.55, (sp - 140) / 260), ux = -v.vx / sp, uy = -v.vy / sp; g.strokeStyle = `rgba(255,255,255,${a.toFixed(2)})`; g.lineWidth = 1.4; g.beginPath(); for (let o = -1; o <= 1; o++) { const bx = v.x + ux * s * 1.2 - uy * o * s * .45, by = v.y + uy * s * 1.2 + ux * o * s * .45, l = s * .6 + sp * .08 * (o ? .7 : 1); g.moveTo(bx, by); g.lineTo(bx + ux * l, by + uy * l); } g.stroke(); }
  const j = v.inP ? 2.4 : 0; g.save(); g.translate(v.x + (Math.random() - .5) * j, v.y + (Math.random() - .5) * j); g.rotate(v.nose + Math.PI / 2);
  kite(g, v.prof.look, s, { sx: Math.cos(yaw) * (1 - rip * .12 * Math.abs(Math.sin(st.t * 13 + v.slot))), sy: (.8 + .2 * v.ten) * (1 + Math.min(.1, sp / 3000)), bow: v.ten, rip, ph: st.t * 9 * q.sr + v.slot, shade: Math.sin(yaw), haze: v.df > .05 ? rgba(haze(), +(v.df * .3).toFixed(3)) : null, look: q.look, fudi: TAILS[v.prof.tail].fudi });
  g.restore();
  if (v.name) { const nm = v.me ? 'You' : v.name, ly = v.y + s * 1.7 + 10 * boost; g.font = `600 ${Math.round(14 * boost)}px "Hind Vadodara",sans-serif`; g.textAlign = 'center'; g.textBaseline = 'middle'; g.lineWidth = 3; g.strokeStyle = 'rgba(20,10,10,.5)'; g.strokeText(nm, v.x, ly); g.fillStyle = '#fff'; g.fillText(nm, v.x, ly); }
}
function drawFree(f, boost) {
  const c = Math.cos(st.t * 2.6 + f.spin * 3), sx = (c < 0 ? -1 : 1) * Math.max(.14, Math.abs(c));
  g.save(); g.translate(f.x, f.y); g.rotate(f.rot); kite(g, f.prof.look, 26 * f.sc * boost, { sx, sy: .88, bow: .1, rip: .9, ph: st.t * 9, back: c < 0, look: PAPER[f.prof.paper].look, fudi: TAILS[f.prof.tail].fudi }); g.restore();
}
// A kite anyone may catch, with a ring that empties as it drifts off. No ring on your own: you can't catch it.
function drawFloat(f, boost) {
  rope(g, f.trail, f.gold ? '#ffd23f' : SLOT_COL[(st.players.get(f.owner) || { slot: 0 }).slot], 1, .8);
  f.tails.forEach(r => ribbon(g, r, f.prof.look.tc, f.sc * boost));
  const s = 26 * f.sc * boost;
  if (f.gold) { const a = g.createRadialGradient(f.x, f.y, s * .3, f.x, f.y, s * 3); a.addColorStop(0, 'rgba(255,214,70,.75)'); a.addColorStop(1, 'rgba(255,214,70,0)'); g.fillStyle = a; g.beginPath(); g.arc(f.x, f.y, s * 3, 0, TAU); g.fill(); }
  drawFree(f, boost * (f.gold ? 1.15 : 1));
  if (f.owner === st.you || st.watch) return;
  const life = clamp((f.left || 0) / (f.gold ? 14 : 10), 0, 1);
  g.lineWidth = 3; g.strokeStyle = 'rgba(20,10,10,.25)'; g.beginPath(); g.arc(f.x, f.y, s * 1.75, 0, TAU); g.stroke();
  g.strokeStyle = f.gold ? '#ffe27a' : '#fff'; g.beginPath(); g.arc(f.x, f.y, s * 1.75, -Math.PI / 2, -Math.PI / 2 + TAU * life); g.stroke();
}
function draw(list, sgn) {
  // Small screens draw kites and labels bigger so they stay readable (boost is 1 on a laptop).
  const t = st.t, boost = clamp(.8 / (V.k * (cv.clientWidth || 1) / cv.width), 1, 1.8);
  drawBack(g, t, ox, oy, windV);
  const inRoom = st.room && st.scr !== 'home';
  if (inRoom) for (const v of st.views.values()) person(g, v.a, v.hy, KURTA[v.slot], v.col, v.me ? st.fa : null);
  else for (const k of st.demo) person(g, k.a, k.hy, KURTA[k.slot], SLOT_COL[k.slot], null);
  drawNear(g);
  if (inRoom && st.scr === 'game') for (const v of st.views.values()) { const z = Math.min(boost, 1.5); tag(g, v.a, v.me ? 'You' : v.name, v.me, z); if (v.shout && st.t < v.shout.until) bubble(v, z); }
  for (const v of list) { rope(g, v.rope, v.col, 1.9, .3 + .6 * v.sc); if (v.free) rope(g, v.free.trail, v.col, 1, .6); }
  for (const v of list) { const tc = v.prof.look.tc; if (!v.isCut) v.tails.forEach(r => ribbon(g, r, tc, v.sc * boost)); if (v.free) v.free.tails.forEach(r => ribbon(g, r, tc, v.free.sc * boost)); }
  for (const f of st.fl.values()) drawFloat(f, boost);
  for (const v of list) { if (v.free) drawFree(v.free, boost); if (!v.isCut) drawKite(v, sgn, boost); }
  g.fillStyle = '#fff3b0'; st.sparks.forEach(s => { g.globalAlpha = s.l / .6; g.fillRect(s.x - 1, s.y - 1, 2.4, 2.4); }); g.globalAlpha = 1;
  if (st.myPe && flying()) { g.strokeStyle = 'rgba(255,255,255,.9)'; g.lineWidth = 2; g.beginPath(); g.arc(st.myPe.x, st.myPe.y, 10 + Math.sin(t * 12) * 3, 0, TAU); g.stroke(); }
  if (V.pan && flying()) {
    const half = W / 2 + V.offX;
    for (const o of [...list.filter(v => !v.isCut && !v.me).map(v => [v.x, v.y, v.col]), ...[...st.fl.values()].filter(f => f.owner !== st.you).map(f => [f.x, f.y, f.gold ? '#ffd23f' : '#fff'])]) edgeArrow(o, W / 2 + ox - half, W / 2 + ox + half);
  }
  const me = myView();
  if (flying() && me && me.ready && !me.isCut) {
    const s = 26 * me.sc * boost, dd = Math.max(26, s * 2.1);
    // A far kite is tiny, so your own keeps a ring around it.
    if (me.sc < .75) { g.globalAlpha = clamp((.75 - me.sc) * 4, 0, .8); g.strokeStyle = me.col; g.lineWidth = 2; g.beginPath(); g.arc(me.x, me.y, Math.max(20, s * 1.6), 0, TAU); g.stroke(); g.globalAlpha = 1; }
    g.save(); g.translate(me.x + Math.cos(me.nose) * dd, me.y + Math.sin(me.nose) * dd); g.rotate(me.nose); g.globalAlpha = .95; g.fillStyle = me.col; g.strokeStyle = '#fff'; g.lineWidth = 1.5; g.beginPath(); g.moveTo(8, 0); g.lineTo(-5, -7); g.lineTo(-1, 0); g.lineTo(-5, 7); g.closePath(); g.fill(); g.stroke(); g.restore();
    const a = inp.aimPt;
    if (a) { g.save(); g.strokeStyle = 'rgba(255,255,255,.9)'; g.lineWidth = 2; g.beginPath(); g.arc(a.x, a.y, 11, 0, TAU); g.stroke(); g.fillStyle = '#fff'; g.beginPath(); g.arc(a.x, a.y, 2.5, 0, TAU); g.fill(); g.setLineDash([5, 7]); g.strokeStyle = 'rgba(255,255,255,.45)'; g.lineWidth = 1.2; g.beginPath(); g.moveTo(me.x, me.y); g.lineTo(a.x, a.y); g.stroke(); g.restore(); }
  }
}

// An upright phone shows part of the sky: a small arrow at the edge points to kites outside it.
function edgeArrow([x, y, col], l, r) {
  const d = x < l ? -1 : x > r ? 1 : 0; if (!d) return;
  const e = d < 0 ? l + 10 : r - 10;
  g.fillStyle = col; g.strokeStyle = 'rgba(20,10,10,.55)'; g.lineWidth = 2; g.beginPath(); g.moveTo(e + d * 6, y); g.lineTo(e - d * 14, y - 13); g.lineTo(e - d * 14, y + 13); g.closePath(); g.stroke(); g.fill();
}
// A speech bubble over someone's roof for a quick shout.
function bubble(v, z) {
  const [en, gu] = SHOUTS[v.shout.i], left = v.shout.until - st.t, a = clamp(left / .4, 0, 1) * clamp((2.8 - left) / .15, 0, 1);
  g.save(); g.globalAlpha = a;
  g.font = `700 ${Math.round(16 * z)}px "Baloo Bhai 2",sans-serif`;
  const w = Math.max(g.measureText(en).width, g.measureText(gu).width) + 22 * z, h = 46 * z, x = v.a.px - w / 2, y = v.a.roof - 82 - 22 * z - 14 * z - h;
  g.fillStyle = v.me ? '#e5266e' : '#fff8ec'; g.strokeStyle = 'rgba(20,10,5,.25)'; g.lineWidth = 1.5;
  rr(g, x, y, w, h, 12 * z); g.fill(); g.stroke();
  g.beginPath(); g.moveTo(v.a.px - 7 * z, y + h - 1); g.lineTo(v.a.px, y + h + 9 * z); g.lineTo(v.a.px + 7 * z, y + h - 1); g.fill();
  g.fillStyle = v.me ? '#fff' : '#2b1a12'; g.textAlign = 'center'; g.textBaseline = 'middle';
  g.fillText(en, v.a.px, y + h * .36); g.font = `600 ${Math.round(12 * z)}px "Baloo Bhai 2",sans-serif`; g.fillStyle = v.me ? '#ffe2ee' : '#e5266e'; g.fillText(gu, v.a.px, y + h * .74);
  g.restore();
}

/* ---------- home-screen demo kites (local only) ---------- */
const DEMO_WIND = { v0: 68, v1: 68, a0: .6, a1: .6, t0: 0, t1: 0 }, DEMO_SLOTS = [1, 3, 5];
function demoInit() {
  setStands(DEMO_SLOTS.map(s => ANCHORS[s].px));
  st.demo = DEMO_SLOTS.map((slot, i) => {
    const pr = PRESETS[(i * 2 + 1) % PRESETS.length], k = newKite(-1 - i, slot, C.cleanProf({ look: { c: pr.c, p: pr.p }, paper: i % 3, tail: [2, 3, 1][i] }));
    spawnKite(k, 1); Object.assign(k, { a: ANCHORS[slot], tails: newTails(k.prof.tail, k.x, k.y), sc: 1, df: 0, pulse: 0, wasPull: false, name: '', col: SLOT_COL[slot], ready: true, isCut: false, free: null });
    return k;
  });
}
function demoStep(dt) {
  st.dAcc += dt;
  while (st.dAcc >= DT) { st.dAcc -= DT; st.dTick++; for (const k of st.demo) { ai(k, DT, st.demo); stepKite(k, st.dTick, DEMO_WIND); stepRope(k, DT, 1); } }
  for (const k of st.demo) {
    k.sc += (depth(k) - k.sc) * Math.min(1, dt * 5);
    if (k.pull && !k.wasPull) k.pulse = 1; k.wasPull = k.pull; k.pulse = Math.max(0, k.pulse - dt * 3.5);
    stepTails(k.tails, k.x, k.y, k.nose, k.sc, dt, 1);
  }
}

/* ---------- main loop ---------- */
// Slow phones: when frames take too long, draw with fewer pixels, one step at a time. If a step doesn't help
// (a battery saver limits the frame rate, say), go back and stop trying. The next visit starts one step sharper.
const QUALITY = [1, .75, .55], qual = { q: clamp((store.get('quality', 0) | 0) - 1, 0, 2), t: 0, n: 0, was: 0, done: false };
function watchSpeed(ms) {
  if (qual.done || ms > 250 || !flying() || document.hidden) return;
  qual.t += ms; if (++qual.n < 90) return;
  const avg = qual.t / qual.n; qual.t = qual.n = 0;
  if (qual.was && avg > qual.was * .92) { qual.q--; qual.done = true; }
  else if (avg > 24 && qual.q < QUALITY.length - 1) { qual.was = avg; qual.q++; }
  else { qual.was = 0; return; }
  store.set('quality', qual.q); resize();
}
let last = 0;
function frame(now) {
  if (last) watchSpeed(now - last);
  const dt = Math.min(.05, (now - (last || now)) / 1000); last = now; st.t += dt;
  inp.gp = readPad();
  if (inp.gp && flying() && (Math.hypot(inp.gp.axes[0] || 0, inp.gp.axes[1] || 0) > .5 || inp.gp.buttons.some(b => b.pressed))) autoSwitch('pad');
  const play = flying(), sgn = windLean(st.room ? st.wind : DEMO_WIND, simT());
  let list = [];
  if (play) {
    predict(); interpolate(); ownToView(dt);
    const me = myView(), ref = me ? me.a : ANCHORS[0];
    for (const v of st.views.values()) { updView(v, dt, sgn, ref); stepFree(v, dt, sgn); v.isCut = v.cut || v.cutLife === v.life; if (v.ready || v.free) list.push(v); }
    for (const f of st.fl.values()) stepFloat(f, dt, sgn);
    pechFx(dt);
    st.fa += (me && me.let ? 7 : me && me.pull ? -3 : me && me.reel ? -9 : 0) * dt;
    st.spool = me && me.reel ? -1 : me && me.let ? 1 : st.spool * .8;
  } else if (st.scr === 'home') { demoStep(dt); list = st.demo; }
  updateScene(dt, st.t, windV, sfxPop);
  const me = play ? myView() : null;
  const tx = !me || !me.ready ? 0 : V.pan ? clamp(me.x - W * .5, -V.pan, V.pan) : clamp((me.x - W * .5) * .03, -20, 20), ty = me && me.ready ? clamp((me.y - 480) * .06, -24, 0) : 0;
  cam.x += (tx - cam.x) * Math.min(1, dt * 2); cam.y += (ty - cam.y) * Math.min(1, dt * 2);
  st.shake = Math.max(0, st.shake - dt * 14); ox = cam.x + (Math.random() - .5) * st.shake; oy = Math.min(20, cam.y + (Math.random() - .5) * st.shake);
  st.sparks = st.sparks.filter(s => (s.l -= dt) > 0); st.sparks.forEach(s => { s.x += s.vx * dt; s.y += s.vy * dt; s.vy += 120 * dt; });
  draw(list, sgn);
  const pe = st.myPe, mv = myView();
  audioTick(list.filter(v => !v.isCut).map(v => ({ id: v.id, me: !!v.me && play, x: v.x, y: v.y, vx: v.vx, vy: v.vy, ten: v.ten, pull: v.pull, let: v.let, cut: v.isCut, df: v.df, paper: v.prof.paper, hm: MAN[v.prof.manja].hm })),
    me ? me.a : null,
    { wind: y => windV(y).v, wb: windSpeed(st.room ? st.wind : DEMO_WIND, simT()), night: isNight(), play, spool: st.spool, manja: prof.manja, turning: windTurning() === 2,
      pech: play && pe && mv ? { hp: mv.hpNow ?? mv.hp, ohp: (st.views.get(pe.o) || {}).hpNow ?? 1, pull: mv.pull } : null });
  st.hudT -= dt; if (st.hudT <= 0 && st.scr === 'game') { st.hudT = .12; hud(); checkView(); }
  if (st.scr === 'lobby') drawPreview(dt);
  requestAnimationFrame(frame);
}
function pechFx(dt) {
  st.myPe = null;
  for (const [a, b, x, y, d] of st.pe) {
    const A = st.views.get(a), B = st.views.get(b); if (!A || !B) continue;
    const h = cross(A.rope, B.rope) || { x, y };
    if (Math.random() < dt * 40) st.sparks.push({ x: h.x, y: h.y, vx: (Math.random() - .5) * 80, vy: -20 - Math.random() * 50, l: .6 });
    if (a === st.you || b === st.you) st.myPe = { o: a === st.you ? b : a, d, x: h.x, y: h.y };
  }
  if (st.myPe) { const me = myView(); st.pechBuzz -= dt; if (st.pechBuzz <= 0) { buzz(14); st.pechBuzz = .1 + .25 * clamp(me && me.hpNow != null ? me.hpNow : 1, 0, 1); } }
  else st.pechBuzz = 0;
}
// 0 steady, 1 about to turn, 2 turning
function windTurning() { const w = st.wind, t = simT(); if (w.t1 <= w.t0 || t > w.t1) return 0; return t < w.t0 ? 1 : 2; }

/* ---------- HUD ---------- */
const STEPS = {
  mouse: [['Aim', 'Move the mouse'], ['Pull', 'Hold <kbd>Left click</kbd>'], ['Let out', '<kbd>Right click</kbd> or scroll down'], ['Reel in', 'Scroll up']],
  touch: [['Aim', 'Touch the sky'], ['Pull', 'Keep touching'], ['Let out', 'Hold <kbd>Dheel</kbd>'], ['Reel in', 'Hold <kbd>Reel</kbd>']],
  keys: [['Aim', '<kbd>←</kbd> <kbd>→</kbd> or <kbd>A</kbd> <kbd>D</kbd>'], ['Pull', '<kbd>Space</kbd> or <kbd>↑</kbd>'], ['Let out', '<kbd>↓</kbd> or <kbd>S</kbd>'], ['Reel in', '<kbd>R</kbd>']],
  tilt: [['Aim', 'Tilt the phone'], ['Pull', 'Touch the sky'], ['Let out', 'Hold <kbd>Dheel</kbd>'], ['Reel in', 'Hold <kbd>Reel</kbd>']],
  pad: [['Aim', 'Left stick'], ['Pull', '<kbd>RT</kbd> or <kbd>A</kbd>'], ['Let out', '<kbd>LT</kbd> or <kbd>B</kbd>'], ['Reel in', '<kbd>RB</kbd>']]
};
const TIPS = ['Hold dheel to send your kite far away. Reel or pull brings it back.', 'Close pech: pull. Far pech: dheel, while you still have string.', 'The higher kite has a small edge in a pech.', 'Cross a rival string, then pull hard: a tight string cuts.', 'A tight string sings. Higher pitch means more tension.', 'Sharper manja cuts faster but snaps sooner.', 'A cut kite floats away: touch it with your string and pull to loot it.', 'Golden patang: touch it with your string and pull.', 'Cut whoever cut you last for a revenge point.'];
const devKey = () => inp.mode === 'mouse' && inp.touchy ? 'touch' : inp.mode;
function hud() {
  const r = st.room, me = myView(); if (!r || (!me && !st.watch)) return;
  const warm = r.phase === 'warmup', left = (r.end - simT() * HZ) / HZ;
  $('#groom').textContent = st.solo ? 'Solo' : 'Room ' + st.code;
  $('#gphase').textContent = st.watch ? 'Watching' : warm ? 'Practice' : `Battle, ${st.players.size} kites`;
  $('#clock').textContent = fmt(left);
  $('#clockLbl').textContent = warm ? (longWarm() ? (viewUp ? 'practice' : 'practice, no cutting yet') : 'get ready') : r.final ? 'double points!' : st.beat ? `beat ${points(st.beat.pts)}` : 'left in round';
  $('.clock').classList.toggle('warm', warm);
  if (warm && left <= 3.2 && left > 0) { const n = Math.ceil(left); if (n !== st.count) { st.count = n; const c = $('#count'); c.textContent = n; c.classList.remove('tick'); void c.offsetWidth; c.classList.add('tick'); buzz(20); } }
  const wb = windSpeed(st.wind, simT()), wa = windAngle(st.wind, simT()), turn = windTurning();
  $('#wkmh').textContent = Math.round(wb * .24) + ' km/h';
  $('#wlbl').textContent = turn === 1 ? 'Changing soon' : turn === 2 ? (Math.sign(st.wind.a0) !== Math.sign(st.wind.a1) ? 'Turning round' : 'Changing') : wb > 75 ? 'Fresh breeze' : wb < 64 ? 'Light breeze' : 'Steady breeze';
  $('#warrow').style.transform = `rotate(${Math.round(wa * 57.3 - 90)}deg)`;
  $('.wind').classList.toggle('turn', turn > 0);
  const list = [...st.players.values()].sort((a, b) => (a.fx ?? 0) - (b.fx ?? 0));
  setHTML($('#roster'), list.map(p => { const v = st.views.get(p.id) || {}, cut = v.isCut, hp = v.hpNow ?? v.hp ?? 1; return `<li class="${p.id === st.you ? 'me ' : ''}${cut ? 'cut ' : ''}${p.on ? '' : 'off'}"><i class="dot" style="background:${SLOT_COL[p.slot]}"></i><b>${esc(p.id === st.you ? 'You' : p.name)}</b><span>${!p.on ? 'away' : cut ? 'cut' : (p.pts || 0) + (p.pts === 1 ? ' point' : ' points')}</span><i class="hp${hp < .4 ? ' low' : ''}"><b style="width:${cut ? 0 : Math.round(Math.max(0, hp) * 100)}%"></b></i></li>`; }).join(''));
  ghostHud();
  const pe = st.myPe; $('#pech').hidden = !pe; document.body.classList.toggle('pechon', !!pe);
  if (!me) { $('#guide').hidden = true; return; }
  $('#lout').textContent = Math.round((me.L + me.z) * .9) + ' m';
  $('#lmax').textContent = 'string out of ' + Math.round(SMAX * .9) + ' m';
  $('#ring').style.strokeDashoffset = ((1 - (me.L + me.z) / SMAX) * 138.2).toFixed(1);
  if (pe) { const o = st.views.get(pe.o) || {}; $('#pwho').textContent = `Pech with ${nameOf(pe.o)}`; $('#ptime').textContent = pe.d.toFixed(1) + ' s'; $('#pbn').textContent = nameOf(pe.o); $('#pa').style.width = Math.max(0, me.hpNow ?? 1) * 100 + '%'; $('#pb').style.width = Math.max(0, o.hpNow ?? 1) * 100 + '%'; }
  // Controls guide: a checklist during warm-up, a small reminder during the battle.
  const showCard = warm ? longWarm() || (set.card && !viewUp) : set.card && !viewUp;      // an upright phone has no room for it in a battle
  $('#guide').hidden = !showCard;
  if (showCard) {
    const steps = stepsFor(), gd = st.guide, keys = ['aim', 'pull', 'let', 'reel'], all = warm && keys.every(k => gd[k]);
    $('#gtitle').textContent = !warm ? '' : all ? 'Nice, you know every control. The battle starts soon!' : 'Practice: try each control';
    $('#gtitle').hidden = !warm;
    setHTML($('#steps'), steps.map(([t, d], i) => `<li class="${warm && gd[keys[i]] ? 'done' : ''}"><b>${t}</b><span>${d}</span></li>`).join(''));
  }
  $('#hint').textContent = inp.tiltWait ? 'Tap the sky once to turn on tilt steering.' : me.isCut ? 'Lapet! A new patang goes up in a moment.' : pe ? pechTip(me) : warm ? "Strings pass through each other until the battle starts." : TIPS[(st.t / 7 | 0) % TIPS.length];
}
// What works right now in a pech, from how far the kite is and how much string is left.
function pechTip(me) {
  if (spare(me) < 60 || me.z > ZMAX - 60) return 'No string left to give: pull hard!';
  return near(me.z) > .7 ? 'Close pech: kheench! Hold Pull for a quick cut.' : 'Far pech: dheel! Let string run to saw through.';
}
// The controls for the device you're using (a copy, so the Classic note never sticks).
function stepsFor() { const s = [...(STEPS[devKey()] || STEPS.mouse)]; if (curStyle() === 'classic') s[0] = ['Aim', 'Wait for the spin, then pull']; return s; }
const points = n => `${n} ${n === 1 ? 'point' : 'points'}`;
const setHTML = (el, h) => { if (el.innerHTML !== h) el.innerHTML = h; };
// HUD panels fade out while a kite (or your own rooftop) is behind them, so nothing is ever hidden.
function ghostHud() {
  const r = cv.width / (cv.clientWidth || 1), toS = (x, y) => [(x + V.offX - ox) * V.k / r, (y + V.T0 - oy) * V.k / r], pts = [];
  for (const v of st.views.values()) if (v.ready && !v.isCut) pts.push([...toS(v.x, v.y), 22]);   // kites: a little margin for wings and tail
  const me = myView(); if (me) pts.push([...toS(me.a.px, me.a.roof - 95), 0]);                   // your own rooftop label: only when it's underneath
  for (const el of $$('#roster, #feed, .firki, .ht .room, .ht .wind, #guide')) {
    const b = el.getBoundingClientRect(); if (!b.width) { el.classList.remove('hud-dim'); continue; }
    el.classList.toggle('hud-dim', pts.some(([x, y, m]) => x > b.left - m && x < b.right + m && y > b.top - m && y < b.bottom + m));
  }
}
// Newest line on top; each line fades on its own timer (older lines aren't redrawn, so they still fade).
function feed(m) { const ul = $('#feed'), li = document.createElement('li'); li.textContent = m; ul.prepend(li); while (ul.children.length > 4) ul.lastChild.remove(); }
// small: a compact version near the top, for good news while you're still flying.
function banner(gu, t, sub, small) { const b = $('#banner'); b.classList.toggle('small', !!small); b.innerHTML = `<p class="guj">${gu}</p><h2>${t}</h2><p class="sub">${esc(sub)}</p>`; b.classList.remove('show'); void b.offsetWidth; b.classList.add('show'); }
let toastT = 0;
function toast(m, ms) { const t = $('#toast'); t.textContent = m; t.classList.add('on'); clearTimeout(toastT); toastT = setTimeout(() => t.classList.remove('on'), ms || 2400); }

/* ---------- screens ---------- */
function show(n) {
  const changed = st.scr !== n;
  st.scr = n;
  $$('.screen').forEach(s => s.classList.toggle('on', s.id === n));
  document.body.classList.toggle('play', n === 'game');
  if (n === 'lobby') { buildStudio(); renderLobby(); }
  if (n === 'result') renderResult();
  if (n === 'game' && document.activeElement && document.activeElement !== document.body) document.activeElement.blur();
  if (n === 'home') { renderHome(); if (!st.demo.length) demoInit(); }
  if (n !== 'game') toggleShouts(false);
  if (changed) {
    checkView(); resetInput();      // only on a real screen change, so a held button survives "Pech on!"
    if (n === 'game') { const r = $('#rotate'); r.classList.remove('gone'); clearTimeout(rotT); rotT = setTimeout(() => r.classList.add('gone'), 12000); }
  }
}
let rotT = 0;
function setTod(t) { if (!TODS.includes(t)) t = 'afternoon'; st.tod = t; buildScene(g, t); }
function myName() { return C.cleanName($('#nick').value || store.get('name', '')); }
function homeError(m) { $('#homeErr').textContent = m || ''; }

const CODE_RE = /^[A-HJ-NP-Z]{4}$/;
function setBusy(on, which) {
  for (const b of [$('#create'), $('#join')]) { b.disabled = on; b.textContent = on && b.id === which ? 'Connecting…' : b.dataset.label; }
}
// Fly now: a battle against bots that runs in this browser. No room, no waiting, no server.
function startSolo(beat) {
  if (st.ws) return;
  const n = $('#nick').value.trim(); if (n) store.set('name', n);
  homeError(''); audioInit(); playTap(); connect({ solo: true }); st.beat = beat || null;
}
function soloStart() {
  const b = st.beat, lvl = b ? b.lvl : store.get('soloLvl', 0);
  send({ t: 'set', lvl, round: b ? b.secs : 120, tod: TODS[Math.random() * TODS.length | 0] });
  for (let i = 1; i < (b ? b.kites : 4); i++) send({ t: 'bot', add: true });
  send({ t: 'start', quick: !!store.get('practised', false) });
}
function renderHome() {
  const t = prog.title(), d = prog.daily(today()), al = prog.album();
  $('#ptitle').innerHTML = `<b class="guj">${esc(t.gu)}</b><b>${esc(t.name)}</b><span class="muted">${t.next ? `${Math.max(0, t.need - t.have)} more ${t.need - t.have === 1 ? 'point' : 'points'} to ${esc(t.next)}` : 'The highest title'}</span>`;
  $('#pdaily').innerHTML = `<b>${d.done ? 'Done for today!' : "Today's challenge"}</b><span>${esc(d.text)}</span><i class="pbar"><b style="width:${Math.min(100, d.have / d.goal * 100)}%"></b></i><span class="muted">${Math.min(d.have, d.goal)} of ${d.goal}${d.streak > 1 ? `, ${d.streak} days in a row` : ''}</span>`;
  $('#albumBtn').textContent = al.length ? `My patang collection (${al.length})` : 'My patang collection';
}
function openAlbum() {
  const al = prog.album(), bs = prog.badges();
  $('#albumH').textContent = 'My patang collection';
  $('#albumList').innerHTML = al.length ? al.map((a, i) => `<li${a.gold ? ' class="gold"' : ''}><canvas data-al="${i}" width="88" height="104"></canvas><b>${a.gold ? 'Golden' : esc(a.from || 'Kite')}</b>${a.n > 1 ? `<span class="muted">x${a.n}</span>` : ''}</li>`).join('') : '<li class="none muted">Nothing here yet. When a kite is cut, touch it with your string and pull, before it drifts away.</li>';
  $$('#albumList canvas').forEach(c => mini(c, al[+c.dataset.al].look, 1));
  $('#badgeList').innerHTML = bs.map(b => `<li class="${b.got ? 'got' : ''}"><b>${esc(b.name)}</b><span>${esc(b.text)}</span></li>`).join('');
  $('#albumDlg').showModal();
}
function startHome(create) {
  if (st.ws) return;                                            // already connecting: a double tap does nothing
  const n = $('#nick').value.trim(), c = $('#code').value.trim().toUpperCase();
  if (!n) { homeError('Type your name first.'); $('#nick').focus(); return; }
  if (!create && !CODE_RE.test(c)) { homeError(/[IO]/.test(c) ? 'Room codes never use the letters I or O. Check the code.' : 'Room codes are 4 letters, like KPCH.'); $('#code').focus(); return; }
  store.set('name', n); homeError(''); audioInit(); playTap();
  setBusy(true, create ? 'create' : 'join');
  connect(create ? { create: true } : { code: c });
}
$('#create').addEventListener('click', () => startHome(true));
// Join (button, or Enter in the code box) always joins. Enter in the name box joins if a code is typed, otherwise creates a room.
$('#homeForm').addEventListener('submit', e => { e.preventDefault(); startHome(false); });
$('#nick').addEventListener('keydown', e => { if (e.key === 'Enter') { e.preventDefault(); startHome(!$('#code').value.trim()); } });
$('#code').addEventListener('input', e => { e.target.value = e.target.value.toUpperCase().replace(/[^A-Z]/g, ''); });
let installEvt = null;
addEventListener('beforeinstallprompt', e => { e.preventDefault(); installEvt = e; $('#install').hidden = false; });
$('#install').addEventListener('click', () => { if (!installEvt) return; installEvt.prompt(); installEvt = null; $('#install').hidden = true; });
{
  const ios = /iP(hone|ad|od)/.test(navigator.userAgent) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);
  const app = navigator.standalone || matchMedia('(display-mode: standalone), (display-mode: fullscreen)').matches;
  $('#iosTip').hidden = !(ios && !app);
}

/* ---------- lobby ---------- */
const bar = (l, v) => `<span class="bar">${l}<i><b style="width:${v * 100}%"></b></i></span>`;
const inviteUrl = () => location.origin + location.pathname + '?room=' + st.code;
// Which control has keyboard focus, so a room update can put it back after redrawing.
const FOCUS_KEYS = ['round', 'tod', 'lvl', 'rmbot', 'kick'];
function focusKey() { const a = document.activeElement; if (!a || !a.dataset) return null; const k = FOCUS_KEYS.find(k => a.dataset[k] != null); return k ? [k, a.dataset[k]] : null; }
function renderLobby() {
  const r = st.room; if (!r) return;
  const fk = focusKey();
  const host = r.host === st.you, list = [...st.players.values()].sort((a, b) => (a.fx ?? 0) - (b.fx ?? 0)), hostP = st.players.get(r.host);
  $('#lcode').textContent = st.code;
  $('#wa').href = 'https://wa.me/?text=' + encodeURIComponent(`Join my kite battle! Room ${st.code}: ${inviteUrl()}`);
  $('#slotsH').textContent = `On the terrace, ${list.length} of ${C.MAX_KITES}`;
  const open = C.MAX_KITES - list.length;
  setHTML($('#slots'), list.map(p => `<li><canvas data-pid="${p.id}" width="80" height="96"></canvas><div><b>${esc(p.name)}${p.id === st.you ? ' (you)' : ''}</b><span class="muted">${PAPER[p.prof.paper].n}, ${MAN[p.prof.manja].n.toLowerCase()}, ${TAILS[p.prof.tail].n.toLowerCase()}</span></div>${p.bot && host ? `<button class="x" data-rmbot="${p.id}" aria-label="Remove ${esc(p.name)}">Remove</button>` : host && !p.bot && p.id !== st.you ? `<button class="x" data-kick="${p.id}" aria-label="Remove ${esc(p.name)} from the room">Remove</button>` : `<span class="badge ${p.on ? '' : 'gone'}">${!p.on ? 'Reconnecting' : p.id === r.host ? 'Host' : p.bot ? 'Bot' : ''}</span>`}</li>`).join('')
    + (open ? `<li class="empty"><span class="muted">${open} open ${open === 1 ? 'spot' : 'spots'}. ${st.solo ? 'Add more bots.' : `Share the code to invite friends${host ? ', or add bots' : ''}.`}</span></li>` : ''));
  $$('#slots canvas').forEach(c => { const p = st.players.get(+c.dataset.pid); if (p) mini(c, p.prof.look, p.prof.tail, SLOT_COL[p.slot]); });
  $('#addbot').hidden = !host || open <= 0;
  $('#hostNote').textContent = host ? 'You are the host. Pick the round and the sky, then start.' : `${hostP ? hostP.name : 'The host'} picks the round and starts the battle.`;
  setHTML($('#rounds'), ROUNDS.map(s => `<button data-round="${s}" aria-pressed="${r.round === s}" ${host ? '' : 'disabled'}>${s / 60} min</button>`).join(''));
  setHTML($('#lvls'), BOT_LEVELS.map((n, i) => `<button data-lvl="${i}" aria-pressed="${(r.lvl ?? 1) === i}" ${host ? '' : 'disabled'}>${n}</button>`).join(''));
  setHTML($('#tods'), TODS.map(t => `<button data-tod="${t}" aria-pressed="${r.tod === t}" ${host ? '' : 'disabled'}>${TOD_NAMES[t]}</button>`).join(''));
  const ws = r.watchers || [];
  $('#watchers').hidden = !ws.length;
  setHTML($('#watchers'), ws.length ? 'Watching, waiting for a kite: ' + ws.map(w => esc(w.name) + (host ? ` <button class="x" data-kick="${w.id}" aria-label="Remove ${esc(w.name)} from the room">Remove</button>` : '')).join(', ') : '');
  $('#lstatus').textContent = st.watch ? "You're watching. You get the next free kite." : host ? `A ${r.round / 60} minute battle. New players get ${WARMUP} seconds of practice first.` : `Waiting for ${hostP ? hostP.name : 'the host'} to start.`;
  $('#start').hidden = !host; $('#lcodeH').textContent = st.solo ? 'Playing solo' : 'Room code'; if (st.solo) $('#lcode').textContent = 'Fly now';
  const canShare = !!(navigator.share && window.isSecureContext);
  $('#share').hidden = !canShare; $('#copy').hidden = canShare;
  if (fk && document.activeElement === document.body) { const el = $(`[data-${fk[0]}="${fk[1]}"]`); if (el) el.focus(); }
}
// Kite studio: built once, then only pressed states and pictures are refreshed.
let studioBuilt = false, profT = 0;
function swatchRow(ci) { return PALETTE.map((c, i) => `<button data-c="${ci}" data-col="${c}" style="background:${c}" aria-label="${PALETTE_NAMES[i]}" title="${PALETTE_NAMES[i]}"></button>`).join('') + `<input type="color" data-cc="${ci}" aria-label="Any colour">`; }
function buildStudio() {
  if (studioBuilt) { refreshStudio(); return; }
  studioBuilt = true;
  $('#presets').innerHTML = PRESETS.map((d, i) => `<button data-preset="${i}"><canvas width="88" height="104"></canvas>${d.n}</button>`).join('');
  $('#pats').innerHTML = PATTERNS.map(([p, n]) => `<button data-pat="${p}"><canvas width="88" height="104"></canvas>${n}</button>`).join('');
  $$('.sw').forEach(el => { el.innerHTML = swatchRow(+el.dataset.ci); });
  $('#tails').innerHTML = TAILS.map((t, i) => `<button class="o" data-tail="${i}"><b>${t.n}</b><span class="muted">${t.d}</span>${bar('Turning', t.tv)}${bar('Steadiness', t.sv)}</button>`).join('');
  $('#papers').innerHTML = PAPER.map((q, i) => `<div class="pc"><button class="o" data-paper="${i}"><b>${q.n}</b><span class="muted">${q.d}</span>${bar('Turning', q.tv)}${bar('Steadiness', q.sv)}</button><button class="ls" data-listen="${i}" aria-label="Listen to ${q.n}">Listen</button></div>`).join('');
  $('#manjas').innerHTML = MAN.map((m, i) => `<button class="o" data-manja="${i}"><b>${m.n}</b><span class="muted">${m.d}</span>${bar('Sharpness', m.sh)}${bar('Strength', m.st / 1.4)}</button>`).join('');
  refreshStudio();
}
function refreshStudio() {
  const L = prof.look, cols = [L.c[0], L.c[1], L.c[2], L.tc];
  $$('#presets button').forEach((b, i) => { const d = PRESETS[i]; b.setAttribute('aria-pressed', d.p === L.p && d.c.every((c, j) => c === L.c[j])); mini(b.querySelector('canvas'), { c: d.c, p: d.p, tc: d.c[2] }, prof.tail); });
  $$('#pats button').forEach(b => { b.setAttribute('aria-pressed', b.dataset.pat === L.p); mini(b.querySelector('canvas'), { c: L.c, p: b.dataset.pat, tc: L.tc }, prof.tail); });
  $$('.sw button').forEach(b => b.setAttribute('aria-pressed', cols[+b.dataset.c] === b.dataset.col));
  $$('.sw input').forEach(i => { i.value = cols[+i.dataset.cc]; });
  $$('[data-tail]').forEach(b => b.setAttribute('aria-pressed', +b.dataset.tail === prof.tail));
  $$('[data-paper]').forEach(b => b.setAttribute('aria-pressed', +b.dataset.paper === prof.paper));
  $$('[data-manja]').forEach(b => b.setAttribute('aria-pressed', +b.dataset.manja === prof.manja));
}
function profChanged(rebuildTails) {
  prof = C.cleanProf(prof); prof.style = set.style;
  store.set('prof', prof); refreshStudio();
  if (rebuildTails) pv.tails = null;
  clearTimeout(profT); profT = setTimeout(() => send({ t: 'prof', prof }), 150);
}
function setColour(ci, col) { if (ci === 3) prof.look.tc = col; else { if (ci === 2 && prof.look.tc === prof.look.c[2]) prof.look.tc = col; prof.look.c[ci] = col; } }
document.addEventListener('input', e => { const i = e.target.closest('.sw input'); if (i) { setColour(+i.dataset.cc, i.value.toLowerCase()); profChanged(); } });

// Animated preview of your kite in the lobby.
const pv = { tails: null, tail: -1 };
function drawPreview(dt) {
  const c = $('#preview'); if (!c || !c.offsetParent) return;
  const x = c.getContext('2d'), w = c.width, h = c.height, t = st.t;
  if (!pv.tails || pv.tail !== prof.tail) { pv.tail = prof.tail; pv.tails = newTails(prof.tail, w / 2, h * .32); }
  const kx = w / 2 + Math.sin(t * .8) * 10, ky = h * .32 + Math.sin(t * 1.1) * 6, nose = -Math.PI / 2 + Math.sin(t * 1.3) * .12, sc = 2.1;
  x.setTransform(1, 0, 0, 1, 0, 0); x.clearRect(0, 0, w, h);
  stepTails(pv.tails, kx, ky, nose, sc, dt, 1);
  x.strokeStyle = 'rgba(255,255,255,.75)'; x.lineWidth = 1.4; x.beginPath(); x.moveTo(kx, ky); x.quadraticCurveTo(w * .25, h * .75, w * .1, h); x.stroke();
  pv.tails.forEach(r => { x.strokeStyle = prof.look.tc; x.lineCap = 'round'; for (let i = 0; i < r.length - 1; i++) { x.lineWidth = Math.max(1, (3.4 - i * (2.8 / r.length)) * sc); x.beginPath(); x.moveTo(r[i].x, r[i].y); x.lineTo(r[i + 1].x, r[i + 1].y); x.stroke(); } });
  const q = PAPER[prof.paper], yaw = Math.sin(t * 1.7) * .3;
  x.save(); x.translate(kx, ky); x.rotate(nose + Math.PI / 2);
  kite(x, prof.look, 26 * sc, { sx: Math.cos(yaw), sy: .95, bow: .55, rip: .25, ph: t * 9 * q.sr, shade: Math.sin(yaw), look: q.look, fudi: TAILS[prof.tail].fudi });
  x.restore();
}

/* ---------- results ---------- */
// Ranks are shared on equal cuts and equal losses.
const ptsOf = p => p.pts ?? p.cuts;
const better = (p, q) => ptsOf(q) > ptsOf(p) || (ptsOf(q) === ptsOf(p) && q.lost < p.lost);
function rankList() {
  const list = [...st.players.values()].sort((a, b) => ptsOf(b) - ptsOf(a) || a.lost - b.lost);
  return list.map(p => ({ p, rank: 1 + list.filter(q => better(p, q)).length }));
}
function resultTitle() {
  const ranked = rankList(), top = ranked.filter(x => x.rank === 1).map(x => x.p), first = top[0], second = ranked[1] && ranked[1].p;
  if (!first || !ptsOf(first)) return ['Nobody scored this round', ''];
  if (top.length > 1) return [`It's a tie: ${top.map(p => p.id === st.you ? 'you' : p.name).join(' and ')}`, 'Same points and cut the same number of times.'];
  const why = second && ptsOf(second) === ptsOf(first) ? `Same points as ${second.id === st.you ? 'you' : second.name}, but cut fewer times.` : '';
  return [first.id === st.you ? 'You win the round!' : `${first.name} wins the round`, why];
}
function renderResult() {
  const r = st.room; if (!r) return;
  const host = r.host === st.you, ranked = rankList(), me = st.players.get(st.you);
  const max = Math.max(1, ...ranked.map(x => ptsOf(x.p))), [title, why] = resultTitle();
  $('#rsub').textContent = st.solo ? 'Round over' : 'Round over, room ' + st.code;
  $('#rnews').hidden = !(st.beatMsg || (st.rnews || []).length); $('#rnews').innerHTML = (st.beatMsg ? `<li class="hi">${esc(st.beatMsg)}</li>` : '') + (st.rnews || []).map(n => `<li>${n.gu ? `<b class="guj">${esc(n.gu)}</b> ` : ''}${esc(n.text)}</li>`).join('');
  $('#challenge').hidden = !me || !ptsOf(me); $('#challenge').href = me ? 'https://wa.me/?text=' + encodeURIComponent(challengeText(me)) : '';
  $('#rtitle').textContent = title; $('#rwhy').textContent = why;
  setHTML($('#podium'), ranked.map(({ p, rank }) => `<li><b>${rank}</b><canvas data-pid="${p.id}" width="80" height="96"></canvas><div><b>${esc(p.id === st.you ? 'You' : p.name)}</b><i class="pbar"><b style="width:${ptsOf(p) / max * 100}%;background:${p.id === st.you ? 'var(--rani)' : 'var(--gold)'}"></b></i></div><span>${ptsOf(p)} ${ptsOf(p) === 1 ? 'point' : 'points'}<small>${p.cuts} cut, ${p.loot || 0} looted, lost ${p.lost}</small></span></li>`).join(''));
  $$('#podium canvas').forEach(c => { const p = st.players.get(+c.dataset.pid); if (p) mini(c, p.prof.look, p.prof.tail, SLOT_COL[p.slot]); });
  $('#stats').innerHTML = me ? [['Your points', ptsOf(me), 1], ['Kites you looted', me.loot || 0], ['Longest pech', me.best.toFixed(1) + ' s'], ['Most string out', me.out + ' m']].map(([l, v, h]) => `<div class="${h ? 'hi' : ''}"><b>${v}</b>${l}</div>`).join('') : '';
  $('#again').hidden = !host; $('#tolobby').hidden = !host;
  const hp = st.players.get(r.host);
  $('#rwait').textContent = host ? '' : `Waiting for ${hp ? hp.name : 'the host'} to start the next round.`;
}
// "I scored 9, beat me": the score travels inside the link, so nothing is stored on a server.
function challengeText(me) { const r = st.room; return `I scored ${points(ptsOf(me))} in a ${r.round / 60} minute kite battle. Beat me! ${location.origin}${location.pathname}?beat=${encodeChallenge({ name: me.name, pts: ptsOf(me), cuts: me.cuts, secs: r.round, lvl: r.lvl, kites: st.players.size })}`; }
// A picture of the results to share on WhatsApp (or save, where sharing files isn't possible).
async function shareResult() {
  if (!st.room) return;
  const c = document.createElement('canvas'), x = c.getContext('2d'), Wd = 1080, Ht = 1350; c.width = Wd; c.height = Ht;
  const sky = x.createLinearGradient(0, 0, 0, Ht); sky.addColorStop(0, '#2f86d9'); sky.addColorStop(.62, '#9ad2f3'); sky.addColorStop(1, '#ffd7a3'); x.fillStyle = sky; x.fillRect(0, 0, Wd, Ht);
  const R = (a => () => (a = (a * 16807) % 2147483647) / 2147483647)(7);
  for (let i = 0, bx = -20; bx < Wd; i++) { const w = 70 + R() * 110, h = 110 + R() * 170; x.fillStyle = ['#f6c79b', '#a9dacd', '#f2a7a0', '#c9c4ef', '#f8dc8c'][i % 5]; x.fillRect(bx, Ht - h, w + 2, h); x.fillStyle = 'rgba(80,40,20,.25)'; x.fillRect(bx, Ht - h, w + 2, 8); bx += w; }
  x.fillStyle = '#fff8ec'; rr(x, 64, 100, Wd - 128, 1100, 44); x.fill();
  const [title, why] = resultTitle(), ranked = rankList().slice(0, 6), max = Math.max(1, ...ranked.map(r => ptsOf(r.p)));
  x.textBaseline = 'alphabetic'; x.textAlign = 'left';
  x.fillStyle = '#e5266e'; x.font = '700 46px "Baloo Bhai 2", sans-serif'; x.fillText('કાઈ પો છે!', 120, 190);
  x.fillStyle = '#76584a'; x.font = '500 32px "Hind Vadodara", sans-serif'; x.fillText('Rooftop kite battle', 120, 240);
  x.fillStyle = '#2b1a12'; let fs = 74; do { x.font = `800 ${fs}px "Baloo Bhai 2", sans-serif`; fs -= 4; } while (x.measureText(title).width > Wd - 240 && fs > 36); x.fillText(title, 120, 322);
  if (why) { x.fillStyle = '#76584a'; x.font = '500 30px "Hind Vadodara", sans-serif'; x.fillText(why, 120, 370); }
  ranked.forEach(({ p, rank }, i) => {
    const y = (why ? 440 : 400) + i * 110, k = document.createElement('canvas'); k.width = 80; k.height = 96; mini(k, p.prof.look, p.prof.tail, SLOT_COL[p.slot]);
    x.fillStyle = '#2b1a12'; x.font = '800 44px "Baloo Bhai 2", sans-serif'; x.fillText(rank, 120, y + 62);
    x.drawImage(k, 170, y, 80, 96);
    x.font = '700 36px "Hind Vadodara", sans-serif'; x.fillText(p.id === st.you ? `${p.name} (me)` : p.name, 270, y + 40);
    x.fillStyle = '#efdcc4'; rr(x, 270, y + 58, 540, 18, 9); x.fill();
    x.fillStyle = p.id === st.you ? '#e5266e' : '#ffb627'; if (ptsOf(p)) { rr(x, 270, y + 58, Math.max(18, 540 * ptsOf(p) / max), 18, 9); x.fill(); }
    x.fillStyle = '#2b1a12'; x.textAlign = 'right'; x.font = '700 36px "Hind Vadodara", sans-serif'; x.fillText(`${ptsOf(p)} ${ptsOf(p) === 1 ? 'point' : 'points'}`, Wd - 120, y + 50); x.textAlign = 'left';
  });
  x.fillStyle = '#76584a'; x.font = '500 28px "Hind Vadodara", sans-serif'; x.fillText(`Play at ${location.host}`, 120, 1160);
  const blob = await new Promise(res => c.toBlob(res, 'image/png'));
  if (!blob) { toast('Could not make the picture.'); return; }
  const file = new File([blob], `kai-po-che-${st.code}.png`, { type: 'image/png' });
  try { if (navigator.canShare && navigator.canShare({ files: [file] })) { await navigator.share({ files: [file], title: 'Kai Po Che!', text: title }); return; } }
  catch (e) { if (e && e.name === 'AbortError') return; }
  const a = document.createElement('a'); a.href = URL.createObjectURL(blob); a.download = file.name; document.body.append(a); a.click(); a.remove();
  setTimeout(() => URL.revokeObjectURL(a.href), 5000); toast('Result picture saved');
}

/* ---------- settings ---------- */
const SDESC = { easy: 'Point where you want to go and the nose turns there.', classic: 'The real technique: the nose spins by itself when the string is slack, and you time each pull. Harder, so pulls are 12% stronger and your manja cuts 15% faster.' };
function applySettings() {
  setSound(set.sound, set.vol); setMusic(set.music);
  $('#sMusic').setAttribute('aria-checked', set.music); $('#sFull').setAttribute('aria-checked', set.full); $('#sCard2').setAttribute('aria-checked', set.card);
  $('#fullRow').hidden = !canFull(); $('#qfull').hidden = !canFull();
  $('#sSound').setAttribute('aria-checked', set.sound); $('#qsound').setAttribute('aria-pressed', set.sound);
  $('#sVol').value = Math.round(set.vol * 100);
  $('#sVib').setAttribute('aria-checked', set.vib); $('#qvib').setAttribute('aria-pressed', set.vib);
  $('#sCard').setAttribute('aria-checked', set.card);
  $$('[data-sty]').forEach(b => b.setAttribute('aria-pressed', b.dataset.sty === set.style));
  $$('[data-ctl]').forEach(b => b.setAttribute('aria-pressed', b.dataset.ctl === set.ctl));
  $('#sdesc').textContent = SDESC[set.style];
  if (!('vibrate' in navigator)) $('#vibNote').textContent = "This browser can't vibrate (iPhones don't allow it). Gamepads still rumble.";
  saveSet();
}

document.addEventListener('click', e => {
  const b = e.target.closest('button,[data-open]'); if (!b) return;
  const d = b.dataset;
  if (d.open === 'settings' && !anyDialog()) { letGo(); applySettings(); $('#settings').showModal(); }
  if (d.open === 'how' && !anyDialog()) { letGo(); fillHow(); $('#howDlg').showModal(); }
  if (b.id === 'qleave') openLeave();
  if (b.id === 'qshout') toggleShouts();
  if (d.shout != null) sendShout(+d.shout);
  if (b.id === 'qfull') goFull(!isFull());
  if (b.id === 'sMusic') { set.music = !set.music; applySettings(); }
  if (b.id === 'sFull') { set.full = !set.full; applySettings(); }
  if (b.id === 'share') navigator.share({ title: 'Kai Po Che!', text: `Join my kite battle! Room ${st.code}`, url: inviteUrl() }).catch(() => {});
  if (b.id === 'shareRes') shareResult();
  if (d.lvl != null) { send({ t: 'set', lvl: +d.lvl }); if (st.solo) store.set('soloLvl', +d.lvl); }
  if (b.id === 'solo') startSolo();
  if (b.id === 'takeBeat') startSolo(urlBeat);
  if (b.id === 'albumBtn' && !anyDialog()) openAlbum();
  if (b.id === 'endround') { send({ t: 'end' }); $('#leaveDlg').close(); }
  if (b.id === 'sSound' || b.id === 'qsound') { set.sound = !set.sound; applySettings(); }
  if (b.id === 'sVib' || b.id === 'qvib') { set.vib = !set.vib; applySettings(); if (set.vib) buzz(30); }
  if (b.id === 'sCard' || b.id === 'sCard2') { set.card = !set.card; set.cardAuto = false; applySettings(); if (st.scr === 'game') hud(); }
  if (d.sty) { set.style = d.sty; prof.style = d.sty; applySettings(); profChanged(); if (flying() && !st.watch) toast('Your flying style changes from the next round.', 2800); }
  if (d.ctl) { setMode(d.ctl, true); applySettings(); }
  if (d.tab) { $$('[data-tab]').forEach(t => { t.setAttribute('aria-selected', t === b); t.tabIndex = t === b ? 0 : -1; }); $$('.tabp').forEach(p => { p.hidden = p.id !== 'tab-' + d.tab; }); }
  if (d.preset != null) { const p = PRESETS[+d.preset]; prof.look = { c: p.c.slice(), p: p.p, tc: p.c[2] }; profChanged(); }
  if (d.pat) { prof.look.p = d.pat; profChanged(); }
  if (d.c != null && d.col) { setColour(+d.c, d.col); profChanged(); }
  if (d.tail != null) { prof.tail = +d.tail; profChanged(true); }
  if (d.paper != null) { prof.paper = +d.paper; profChanged(); preview(prof.paper); }
  if (d.listen != null) preview(+d.listen);
  if (d.manja != null) { prof.manja = +d.manja; profChanged(); }
  if (d.round) send({ t: 'set', round: +d.round });
  if (d.tod && st.room) send({ t: 'set', tod: d.tod });
  // Removing a person takes a second tap, so nobody goes by accident.
  if (d.kick) { if (b.dataset.sure) send({ t: 'kick', id: +d.kick }); else { b.dataset.sure = 1; b.textContent = 'Sure?'; setTimeout(() => { if (b.isConnected) { delete b.dataset.sure; b.textContent = 'Remove'; } }, 3000); } }
  if (d.rmbot) send({ t: 'bot', add: false, id: +d.rmbot });
  if (b.id === 'addbot') send({ t: 'bot', add: true });
  if (b.id === 'start' || b.id === 'again') { audioInit(); playTap(); send({ t: 'start', quick: st.solo && !!store.get('practised', false) }); }
  if (b.id === 'tolobby') send({ t: 'lobby' });
  if (b.id === 'leave' || b.id === 'leave2' || b.id === 'leave3') { if ($('#leaveDlg').open) $('#leaveDlg').close(); send({ t: 'leave' }); leaveToHome(''); }
  if (b.id === 'copy') {
    // The clipboard only works on https or localhost; on a Wi-Fi address show the link instead.
    if (navigator.clipboard && window.isSecureContext) navigator.clipboard.writeText(inviteUrl()).then(() => toast('Invite link copied'), () => toast(inviteUrl(), 8000));
    else toast('Invite link: ' + inviteUrl(), 8000);
  }
});
$('#sVol').addEventListener('input', e => { set.vol = +e.target.value / 100; applySettings(); });
// The kite tabs move with the arrow keys, like any tab list.
$('.tabs').addEventListener('keydown', e => {
  if (e.key !== 'ArrowLeft' && e.key !== 'ArrowRight') return;
  const t = $$('.tabs [role=tab]'), i = t.indexOf(document.activeElement); if (i < 0) return;
  const n = t[(i + (e.key === 'ArrowRight' ? 1 : t.length - 1)) % t.length]; n.focus(); n.click(); e.preventDefault();
});
// Tapping outside a window closes it.
$$('dialog').forEach(d => d.addEventListener('click', e => { if (e.target === d) d.close(); }));
function fillHow() {
  $('#howSteps').innerHTML = stepsFor().map(([t, d]) => `<li><b>${t}</b><span>${d}</span></li>`).join('');
  $('#sCard2').setAttribute('aria-checked', set.card);
}

/* ---------- start ---------- */
function resize() {
  const d = Math.min(2, devicePixelRatio || 1) * QUALITY[qual.q];
  cv.width = Math.max(1, Math.round(cv.clientWidth * d)); cv.height = Math.max(1, Math.round(cv.clientHeight * d));
  const up = upright() && st.scr === 'game'; viewUp = up; viewLift = up ? $('.hb').offsetHeight + 16 : 0;
  fitView(cv.width, cv.height, viewLift * d); buildScene(g, st.tod || 'afternoon');
}
// A phone held upright during play: the scene moves up, clear of the buttons.
const upright = () => innerWidth < innerHeight && innerWidth <= 700;
let viewUp = false, viewLift = 0;
function checkView() { const up = upright() && st.scr === 'game'; if (up !== viewUp || (up && Math.abs($('.hb').offsetHeight + 16 - viewLift) > 10)) resize(); }
let rzT = 0; new ResizeObserver(() => { clearTimeout(rzT); rzT = setTimeout(resize, 120); }).observe(cv);
$('#nick').value = store.get('name', '');
if (['mouse', 'keys', 'pad'].includes(set.ctl)) inp.mode = set.ctl;
if (set.ctl === 'tilt') inp.tiltWait = true;   // phones only allow tilt after a tap, so the first tap on the sky turns it on
inp.touchy = matchMedia('(pointer: coarse)').matches;   // phones show touch instructions from the start
applySettings();
resize(); setTod('afternoon');
if (document.fonts) document.fonts.ready.then(() => buildScene(g, st.tod));
if (new URLSearchParams(location.search).has('debug')) window.kpcDebug = st;   // ?debug exposes state for testing
const urlRoom = (new URLSearchParams(location.search).get('room') || '').toUpperCase().replace(/[^A-Z]/g, '').slice(0, 4);
const urlBeat = decodeChallenge(new URLSearchParams(location.search).get('beat') || '');
if (urlBeat) { $('#beat').hidden = false; $('#beatText').textContent = `${urlBeat.name} scored ${points(urlBeat.pts)} in ${Math.round(urlBeat.secs / 6) / 10} minutes with ${urlBeat.kites} kites in the sky. Can you beat that?`; }
const saved = session.get();
show('home');
if (saved && saved.code && (!urlRoom || urlRoom === saved.code)) { st.code = saved.code; st.token = saved.token; st.reconnecting = true; toast('Rejoining room ' + saved.code + '…'); connect({ code: saved.code, token: saved.token }); }
else if (urlRoom.length === 4) {
  // Invited: Join becomes the main button and "create" steps back.
  $('#code').value = urlRoom; const inv = $('#invite'); inv.hidden = false; inv.textContent = `You're invited to room ${urlRoom}. Type your name and press Join.`;
  $('#homeCard').classList.add('invited'); $('#create').dataset.label = $('#create').textContent = 'Or make your own room';
}
if ('serviceWorker' in navigator && window.isSecureContext) navigator.serviceWorker.register('sw.js').catch(() => {});
requestAnimationFrame(frame);
