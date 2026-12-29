// Sound made live in the browser from what each kite is doing. Recorded files in
// /sounds (if present) replace the generated cheer, shouts, music and crowd.
import { PAPER, MAN, W } from './shared/config.js';
import { clamp } from './shared/sim.js';

// Recordings that are really in /sounds, for example ['cheer', 'music']. Only these are fetched: asking for a missing
// file would wake the Cloudflare Worker and use up part of the free daily requests.
const RECORDED = [];
const FILES = { kaipoche: 'sounds/kai-po-che.mp3', lapet: 'sounds/lapet.mp3', cheer: 'sounds/cheer.mp3', music: 'sounds/music-loop.mp3', crowd: 'sounds/crowd-loop.mp3' };
export const AU = { ctx: null, on: true, vol: .85, musOn: true, buf: {}, beat: 0, step: 0, voices: new Map(), spoke: false };

const aG = (v, to) => { const n = AU.ctx.createGain(); n.gain.value = v; if (to) n.connect(to); return n; };
const aF = (t, f, q) => { const n = AU.ctx.createBiquadFilter(); n.type = t; n.frequency.value = f; n.Q.value = q || .7; return n; };
const aN = loop => { const s = AU.ctx.createBufferSource(); s.buffer = AU.noise; s.loop = !!loop; return s; };
const aO = (type, f) => { const o = AU.ctx.createOscillator(); o.type = type; o.frequency.value = f; o.start(); return o; };
const aSet = (p, v, tc) => p.setTargetAtTime(v, AU.ctx.currentTime, tc || .05);
const aPan = (v, to) => { if (AU.ctx.createStereoPanner) { const p = AU.ctx.createStereoPanner(); p.pan.value = clamp(v, -1, 1); p.connect(to); return p; } return to; };
const env = (n, t, a, peak, dec) => { n.gain.setValueAtTime(.0001, t); n.gain.exponentialRampToValueAtTime(peak, t + a); n.gain.exponentialRampToValueAtTime(.0001, t + a + dec); };
const live = () => AU.ctx && AU.ctx.state === 'running';
const panX = x => clamp((x - W / 2) / (W * .55), -1, 1) * .85;

export function audioInit() {
  // iPhones can also report "interrupted" (after a call or the screen locking), so resume anything that isn't running.
  if (AU.ctx) { if (AU.ctx.state !== 'running' && !document.hidden) AU.ctx.resume().catch(() => {}); return; }
  const C = window.AudioContext || window.webkitAudioContext; if (!C) return;
  try { if (navigator.audioSession) navigator.audioSession.type = 'playback'; } catch (_) {}   // iOS 17+: play even with the silent switch on
  let c; try { c = new C(); } catch (_) { return; } AU.ctx = c;
  const len = c.sampleRate * 2, b = c.createBuffer(1, len, c.sampleRate), d = b.getChannelData(0); for (let i = 0; i < len; i++) d[i] = Math.random() * 2 - 1; AU.noise = b;
  const comp = c.createDynamicsCompressor(); comp.connect(c.destination);
  AU.master = aG(AU.on ? AU.vol : 0, comp); AU.kites = aG(.9, AU.master); AU.sfx = aG(.9, AU.master); AU.amb = aG(.55, AU.master);
  const wn = aN(true); AU.windF = aF('lowpass', 500, .6); AU.windG = aG(.08, AU.amb); wn.connect(AU.windF).connect(AU.windG); wn.start(0, Math.random());
  const wn2 = aN(true); AU.whF = aF('bandpass', 1400, 6); AU.whG = aG(0, AU.amb); wn2.connect(AU.whF).connect(AU.whG); wn2.start(0, Math.random());
  const co = aO('sine', 4300), am = aG(.5), gate = aG(.5); AU.crG = aG(0, AU.amb); aO('square', 28).connect(aG(.5)).connect(am.gain); aO('square', 1.3).connect(aG(.5)).connect(gate.gain); co.connect(am).connect(gate).connect(AU.crG);
  const pn = aN(true), pm = aG(.5); AU.pF = aF('bandpass', 1100, 2.5); AU.pL = aO('sawtooth', 11); AU.pL.connect(aG(.5)).connect(pm.gain); AU.pG = aG(0, AU.sfx); pn.connect(AU.pF).connect(pm).connect(AU.pG); pn.start(0, Math.random());
  AU.mus = aG(AU.musOn ? .3 : 0, AU.amb); AU.musIn = aF('lowpass', 2000, .7); AU.musIn.connect(aPan(.45, AU.mus));
  AU.beat = c.currentTime + .3;
  loadFiles();
}

function mkVoice(paper, me) {
  const c = AU.ctx, q = PAPER[paper], v = { src: [], paper };
  v.out = aG(0); v.lp = aF('lowpass', 12000, .7); v.out.connect(v.lp); v.pan = c.createStereoPanner ? c.createStereoPanner() : null; if (v.pan) { v.lp.connect(v.pan); v.pan.connect(AU.kites); } else v.lp.connect(AU.kites);
  const n1 = aN(true), mod = aG(.5); v.bp = aF('bandpass', q.f, q.q); v.lfo = aO(q.lfo, 12); v.lfo.connect(aG(.5)).connect(mod.gain); v.fl = aG(0, v.out); n1.connect(v.bp).connect(mod).connect(v.fl); n1.start(0, Math.random() * 1.5);
  v.hum = aO('sine', 600); v.hg = aG(0, v.out); v.hum.connect(v.hg);
  const n2 = aN(true); v.sw = aF('bandpass', 500, .8); v.sg = aG(0, v.out); n2.connect(v.sw).connect(v.sg); n2.start(0, Math.random() * 1.5);
  v.src.push(n1, v.lfo, v.hum, n2);
  if (me) {
    // Your own kite also gets the manja rasp while pulling and the firki clicking.
    const n3 = aN(true); v.rb = aF('bandpass', 4200, 2.2); v.rg = aG(0, AU.sfx); n3.connect(aF('highpass', 2200, .7)).connect(v.rb).connect(v.rg); n3.start(0, Math.random());
    v.fo = aO('square', 20); v.fg = aG(0, AU.sfx); v.fo.connect(aF('highpass', 2800, .7)).connect(v.fg);
    v.src.push(n3, v.fo);
  }
  return v;
}
function dropVoice(v) { v.src.forEach(s => { try { s.stop(); } catch (_) {} }); try { v.out.disconnect(); if (v.rg) { v.rg.disconnect(); v.fg.disconnect(); } } catch (_) {} }

// Called every frame. list: kites on screen; me: your kite (or null); e: wind, pech and spool state.
export function audioTick(list, me, e) {
  if (!live()) return;
  const c = AU.ctx, seen = new Set(), ref = me || { hx: W / 2, hy: 700 };
  for (const p of list) {
    seen.add(p.id);
    let v = AU.voices.get(p.id);
    if (v && !!v.rg !== !!p.me) { dropVoice(v); v = null; }
    if (!v) { v = mkVoice(p.paper, p.me); AU.voices.set(p.id, v); }
    const q = PAPER[p.paper];
    if (v.paper !== p.paper) { v.paper = p.paper; v.bp.frequency.value = q.f; v.bp.Q.value = q.q; v.lfo.type = q.lfo; }
    if (p.cut) { aSet(v.out.gain, 0, .08); if (v.rg) { aSet(v.rg.gain, 0); aSet(v.fg.gain, 0); } continue; }
    const wf = Math.abs(e.wind(p.y)) / 75, sp = Math.hypot(p.vx, p.vy), sl = 1 - p.ten, dist = Math.hypot(p.x - ref.hx, p.y - ref.hy) / (p.me ? 1500 : 900) + p.df * .3;
    aSet(v.out.gain, (p.me ? 1 : .6) / (1 + dist * dist * 2.4) * (e.play ? 1 : .45));
    aSet(v.lp.frequency, Math.max(600, 15000 / (1 + dist * dist * 5)), .1);
    if (v.pan) aSet(v.pan.pan, panX(p.x), .1);
    aSet(v.lfo.frequency, (5 + wf * 8 + sl * 12 + (p.let ? 7 : 0)) * q.sr, .08);
    aSet(v.fl.gain, (.05 + sl * .55 + (p.let ? .25 : 0)) * Math.min(1.4, .35 + wf) * q.sl, .06);
    aSet(v.hum.frequency, (360 + p.ten * 560 + wf * 160) * p.hm, .1);
    aSet(v.hg.gain, p.ten > .45 ? (p.ten - .45) * .05 * Math.min(1.4, wf + .2) : 0, .1);
    aSet(v.sw.frequency, 280 + sp * 4.5, .05); aSet(v.sg.gain, clamp((sp - 110) / 320, 0, 1) * .7, .05);
    if (v.rg) {
      const mj = MAN[e.manja], spool = p.let ? 1 : Math.abs(e.spool);
      aSet(v.rg.gain, p.pull ? .06 + mj.sh * .05 : 0, .03); aSet(v.rb.frequency, 2600 + mj.sh * 2600, .1);
      aSet(v.fg.gain, spool > .05 ? .045 : p.pull ? .02 : 0, .04); aSet(v.fo.frequency, spool > .05 ? 14 + spool * 22 : 7, .05);
    }
  }
  for (const [id, v] of AU.voices) if (!seen.has(id)) { dropVoice(v); AU.voices.delete(id); }
  const wb = e.wb;
  aSet(AU.windG.gain, (.04 + wb / 90 * .12) * (e.night ? .7 : 1), .3); aSet(AU.windF.frequency, 260 + wb * 6, .3); aSet(AU.whG.gain, e.turning ? .03 : wb > 60 ? (wb - 60) / 5 * .02 : 0, .4);
  aSet(AU.amb.gain, e.pech ? .22 : .55, .25);
  const pe = e.pech; aSet(AU.pG.gain, pe ? .14 + (1 - Math.min(pe.hp, pe.ohp)) * .22 : 0, .05);
  if (pe) { aSet(AU.pF.frequency, 900 + (1 - pe.hp) * 900, .1); aSet(AU.pL.frequency, pe.pull ? 15 : 9, .1); }
  aSet(AU.crG.gain, e.night ? .018 : 0, .5);
  if (!AU.buf.music && AU.musOn) { if (AU.beat < c.currentTime) AU.beat = c.currentTime + .05; const stp = 60 / 96 / 2; while (AU.beat < c.currentTime + .25) { const h = [1, 0, 2, 0, 1, 1, 2, 0][AU.step % 8]; if (h) dhol(h, AU.beat); AU.beat += stp; AU.step++; } }
}
function dhol(h, t) {
  const c = AU.ctx;
  if (h === 1) { const o = c.createOscillator(), e = aG(0, AU.musIn); o.frequency.setValueAtTime(120, t); o.frequency.exponentialRampToValueAtTime(55, t + .25); o.connect(e); env(e, t, .008, .5, .33); o.start(t); o.stop(t + .4); }
  else { const s = aN(false), e = aG(0, AU.musIn); s.connect(aF('bandpass', 1000, 1.5)).connect(e); env(e, t, .004, .45, .11); s.start(t, Math.random()); s.stop(t + .15); }
}
function shotDest(p, ref, vol) {
  const dist = Math.hypot(p.x - ref.hx, p.y - ref.hy) / (p.me ? 1500 : 900) + (p.df || 0) * .3, o = aG(vol * (p.me ? 1 : .6) / (1 + dist * dist * 2.4)), lp = aF('lowpass', Math.max(700, 15000 / (1 + dist * dist * 5)), .7);
  o.connect(lp); lp.connect(aPan(panX(p.x), AU.sfx)); return o;
}
export function sfxThup(p, ref) {
  if (!live()) return; const c = AU.ctx, t = c.currentTime, q = PAPER[p.paper], d = shotDest(p, ref || p, 1);
  const s = aN(false), e = aG(0); s.connect(aF('lowpass', q.f * .45, .8)).connect(e).connect(d); env(e, t, .005, .6, .12); s.start(t, Math.random()); s.stop(t + .2);
  const o = c.createOscillator(), e2 = aG(0); o.frequency.setValueAtTime(140, t); o.frequency.exponentialRampToValueAtTime(70, t + .1); o.connect(e2).connect(d); env(e2, t, .004, .35, .1); o.start(t); o.stop(t + .15);
}
export function sfxSnap(p, ref) {
  if (!live()) return; const c = AU.ctx, t = c.currentTime, d = shotDest(p, ref || p, 1.2);
  const s = aN(false), e = aG(0); s.connect(aF('highpass', 3000, .7)).connect(e).connect(d); env(e, t, .002, .8, .05); s.start(t, Math.random()); s.stop(t + .08);
  const o = c.createOscillator(), e2 = aG(0); o.type = 'triangle'; o.frequency.setValueAtTime(1500, t); o.frequency.exponentialRampToValueAtTime(220, t + .3); o.connect(e2).connect(d); env(e2, t, .003, .25, .3); o.start(t); o.stop(t + .36);
  const s2 = aN(false), f2 = aF('bandpass', 1400, 1.2), e3 = aG(0); f2.frequency.setValueAtTime(1400, t + .1); f2.frequency.exponentialRampToValueAtTime(260, t + 1.3); s2.connect(f2).connect(e3).connect(d); env(e3, t + .1, .15, .22, 1.1); s2.start(t + .1, Math.random()); s2.stop(t + 1.5);
}
export function sfxPop(x) {
  if (!live()) return; const c = AU.ctx, t = c.currentTime + .35 + Math.random() * .5, dest = aPan(panX(x), AU.amb);
  const s = aN(false), e = aG(0); s.connect(aF('lowpass', 900, .7)).connect(e).connect(dest); env(e, t, .004, .5, .5); s.start(t, Math.random()); s.stop(t + .6);
  for (let i = 0; i < 10; i++) { const tt = t + .2 + Math.random() * .9, s2 = aN(false), e2 = aG(0); s2.connect(aF('highpass', 2500, .7)).connect(e2).connect(dest); env(e2, tt, .002, .12, .03); s2.start(tt, Math.random()); s2.stop(tt + .05); }
}
// A rising gust when the wind starts to turn.
export function sfxWindTurn() {
  if (!live()) return; const c = AU.ctx, t = c.currentTime, s = aN(false), f = aF('bandpass', 300, 1.4), e = aG(0, AU.amb);
  f.frequency.setValueAtTime(300, t); f.frequency.exponentialRampToValueAtTime(1600, t + 2.2); s.connect(f).connect(e);
  e.gain.setValueAtTime(.0001, t); e.gain.exponentialRampToValueAtTime(.5, t + 1.6); e.gain.exponentialRampToValueAtTime(.0001, t + 3); s.start(t, Math.random()); s.stop(t + 3.1);
}
function play(b, vol, x) { const s = AU.ctx.createBufferSource(); s.buffer = b; s.connect(aG(vol, aPan(x == null ? 0 : panX(x), AU.sfx))); s.start(); }
export function cheer(lv, x) {
  if (!live()) return; if (AU.buf.cheer) { play(AU.buf.cheer, lv * .8, x); return; }
  const c = AU.ctx, t = c.currentTime, dest = aPan(x == null ? 0 : panX(x) * .8, AU.sfx);
  [600, 1150, 2100].forEach((f, i) => { const s = aN(false), m = aG(.75), e = aG(0), tr = aO('sine', 5 + i * 1.7); tr.connect(aG(.25)).connect(m.gain); s.connect(aF('bandpass', f, .9)).connect(m).connect(e).connect(dest); env(e, t, .35, .16 * lv, 1.8); s.start(t, Math.random()); s.stop(t + 2.4); tr.stop(t + 2.4); });
}
export function shout(kind) {
  if (!AU.on) return; if (live() && AU.buf[kind]) { play(AU.buf[kind], 1); return; }
  const S = window.speechSynthesis; if (!S || !window.SpeechSynthesisUtterance) return;
  const T = { kaipoche: { gu: 'કાઈ પો છે!', hi: 'काई पो छे!', en: 'Kai po che!' }, lapet: { gu: 'લપેટ!', hi: 'लपेट!', en: 'Lapet!' } }[kind];
  try { const vs = S.getVoices(), v = vs.find(v => /^gu/i.test(v.lang)) || vs.find(v => /^hi/i.test(v.lang)), u = new SpeechSynthesisUtterance(v ? (/^gu/i.test(v.lang) ? T.gu : T.hi) : T.en); if (v) { u.voice = v; u.lang = v.lang; } u.rate = 1.1; u.pitch = 1.3; u.volume = AU.vol; S.cancel(); S.speak(u); } catch (_) {}
}
// Short sample of how a paper type sounds, for the kite picker.
export function preview(i) {
  audioInit(); const c = AU.ctx; if (!c) return;
  const go = () => { const q = PAPER[i], t = c.currentTime, s = aN(false), m = aG(.5), l = aO(q.lfo, 8 * q.sr), e = aG(0, AU.sfx); l.frequency.setValueAtTime(8 * q.sr, t); l.frequency.linearRampToValueAtTime(20 * q.sr, t + 1.2); l.connect(aG(.5)).connect(m.gain); s.connect(aF('bandpass', q.f, q.q)).connect(m).connect(e);
    e.gain.setValueAtTime(.0001, t); e.gain.exponentialRampToValueAtTime(.7 * q.sl, t + .15); e.gain.setValueAtTime(.7 * q.sl, t + 1.2); e.gain.exponentialRampToValueAtTime(.0001, t + 1.6); s.start(t, Math.random()); s.stop(t + 1.7); l.stop(t + 1.7); };
  if (c.state === 'suspended') c.resume().then(go); else go();
}
function loadFiles() {
  if (location.protocol === 'file:') return;
  RECORDED.forEach(key => fetch(FILES[key]).then(r => r.ok ? r.arrayBuffer() : Promise.reject()).then(a => AU.ctx.decodeAudioData(a)).then(b => {
    AU.buf[key] = b;
    if (key === 'music' || key === 'crowd') { const s = AU.ctx.createBufferSource(); s.buffer = b; s.loop = true; s.connect(key === 'music' ? aG(1.15, AU.mus) : aG(.5, AU.amb)); s.start(); }
  }).catch(() => {}));
}
// A short two-note call when someone shouts from their roof.
export function sfxShout(mine) {
  if (!live()) return; const c = AU.ctx, t = c.currentTime;
  [[mine ? 660 : 520, 0], [mine ? 880 : 700, .09]].forEach(([f, d]) => { const o = c.createOscillator(), e = aG(0, AU.sfx); o.type = 'triangle'; o.frequency.value = f; o.connect(e); env(e, t + d, .01, .12, .12); o.start(t + d); o.stop(t + d + .2); });
}
// Pause everything while the page is hidden, carry on when it comes back.
export function audioPause() { if (AU.ctx && AU.ctx.state === 'running') AU.ctx.suspend().catch(() => {}); if (window.speechSynthesis) speechSynthesis.cancel(); }
export function audioResume() { if (AU.ctx && AU.on && AU.ctx.state !== 'running') AU.ctx.resume().catch(() => {}); }
// Phones only allow speech that first starts inside a tap, so say nothing once during the Create/Join/Start tap.
export function speechUnlock() {
  const S = window.speechSynthesis; if (!S || AU.spoke || !window.SpeechSynthesisUtterance) return; AU.spoke = true;
  try { S.getVoices(); const u = new SpeechSynthesisUtterance(' '); u.volume = 0; S.speak(u); } catch (_) {}
}
if (typeof window !== 'undefined' && window.speechSynthesis) { try { speechSynthesis.getVoices(); speechSynthesis.addEventListener && speechSynthesis.addEventListener('voiceschanged', () => speechSynthesis.getVoices()); } catch (_) {} }
export function setMusic(on) { AU.musOn = on; if (AU.ctx) aSet(AU.mus.gain, on ? .3 : 0, .2); }
export function setSound(on, vol) {
  AU.on = on; if (vol != null) AU.vol = vol;
  if (AU.ctx) aSet(AU.master.gain, on ? AU.vol : 0, .05);
  if (!on && window.speechSynthesis) speechSynthesis.cancel();
  if (on) audioInit();
}
