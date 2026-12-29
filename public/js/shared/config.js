// Game constants shared by the browser and the Cloudflare room server.
import { isRude } from './names.js';

// Fixed world, the same for every player whatever their screen size.
// x runs 0..W, the sky top is TOP, rooftops sit around y = 780..810.
export const W = 1600;
export const TOP = -100;
export const VH = 900;
export const N = 24;                 // points per string
export const HZ = 60;                // physics steps per second
export const DT = 1 / HZ;
export const SNAP_EVERY = 3;         // server sends a snapshot every 3 steps (20 per second)
export const MAX_KITES = 6;
export const WARMUP = 25;            // practice seconds before the battle
export const QUICK_WARMUP = 3;        // when everyone has practised already, or the host picks a quick start
export const FINAL = 30;             // last seconds of a battle: points double and the wind gets stronger
export const FLOAT_S = 10;           // a cut kite drifts this long before it is lost
export const GOLD_S = 14;            // the golden patang takes this long to cross the sky
export const GOLD_GAP = [35, 50];    // seconds from one golden patang to the next
export const CATCH_R = 30;           // a string this close to a floating kite ...
export const CATCH_S = .4;           // ... for this long catches it
export const CUTTER_WAIT = 1.5;       // seconds before whoever cut a kite may also catch it
export const PTS = { cut: 1, revenge: 1, loot: 1, gold: 3 };
export const ROUNDS = [120, 180, 300];
export const RESPAWN = 3.5;
export const SLOTS = [.08, .24, .40, .58, .74, .90];   // rooftop spots across the city
export const SLOT_COL = ['#ff3d7f', '#ffd23f', '#3fb6ff', '#7dde5a', '#ff9a3c', '#c08bff'];
export const KURTA = ['#2a7de1', '#e5266e', '#0f8a7e', '#6a4cc2', '#ffb627', '#d7263d'];
export const BOT_NAMES = ['Riya', 'Kabir', 'Dhruv', 'Meera', 'Jay', 'Isha', 'Arjun', 'Tanvi', 'Nirav', 'Pooja'];
export const TODS = ['morning', 'afternoon', 'sunset', 'night'];

// Bumped whenever browser and server messages change. An older page is asked to reload.
export const PROTO = 3;
// WebSocket close codes the room uses. The page goes home on the "final" ones.
export const CLOSE = { replaced: 4000, full: 4001, noHello: 4002, noRoom: 4004, idle: 4005, update: 4006, silent: 4008, left: 4009, kicked: 4010, tooMany: 4011, flood: 1008 };
export const FINAL_CLOSE = [4000, 4001, 4004, 4005, 4009, 4010, 4011, 1008];
export const MAX_WATCHERS = 10;
// Quick shouts players can send from their rooftop: [English, Gujarati].
export const SHOUTS = [['Kai po che!', 'કાઈ પો છે!'], ['Lapet!', 'લપેટ!'], ['Dheel de!', 'ઢીલ દે!'], ['Kheench!', 'ખેંચ!'], ['Wah!', 'વાહ!'], ['Aavi ja!', 'આવી જા!']];
export const BOT_LEVELS = ['Easy', 'Normal', 'Hard'];

export const PAPER = [
  { n: 'Tissue paper', d: 'Light and twitchy, wobbles in the wind. Crisp, bright crackle.', tv: .92, sv: .4, turn: 1.25, thr: 1.1, gust: 1.45, grav: .9, f: 3400, q: 1.3, lfo: 'sawtooth', sr: 1.3, sl: .8, look: 'tissue' },
  { n: 'Kite paper', d: 'The all-rounder. Warm, soft rustle.', tv: .7, sv: .7, turn: 1, thr: 1, gust: 1, grav: 1, f: 1900, q: 1, lfo: 'triangle', sr: 1, sl: 1, look: 'paper' },
  { n: 'Plastic', d: 'Heavy and steady, slow to turn. Loud, low rattle.', tv: .45, sv: .95, turn: .8, thr: .92, gust: .55, grav: 1.08, f: 950, q: 1.6, lfo: 'square', sr: .75, sl: 1.25, look: 'plastic' }
];

export const MAN = [
  { n: 'Surti manja', d: 'Glass-coated thread from Surat. Sharp, cuts fast, sings high.', sh: .86, st: .68, hm: 1.2 },
  { n: 'Bareilly manja', d: 'Thicker coat. Balanced, tough in a long pech.', sh: .74, st: .84, hm: 1 },
  { n: 'Saada dori', d: 'Plain cotton. The hardest to cut, but slow to cut others. Hums low.', sh: .45, st: 1.4, hm: .8 }
];

// Tails change handling: more tail = steadier in the wind but slower to turn.
export const TAILS = [
  { n: 'No tail', d: 'Fastest turns, but twitchy and wobbly in the wind.', fudi: false, rib: 0, len: 0, stab: 0, turn: 1.15, grav: .97, tv: 1, sv: .2 },
  { n: 'Fudi', d: 'The classic small paper tail. Balanced.', fudi: true, rib: 0, len: 0, stab: .25, turn: 1.04, grav: 1, tv: .85, sv: .45 },
  { n: 'Two ribbons', d: 'Short twin ribbons. A little steadier, a little slower.', fudi: true, rib: 2, len: 7, stab: .45, turn: .94, grav: 1.03, tv: .7, sv: .65 },
  { n: 'Long tail', d: 'One long tail. Very steady, slow to turn, a bit heavier.', fudi: true, rib: 1, len: 15, stab: .75, turn: .8, grav: 1.07, tv: .5, sv: .95 }
];

export const PATTERNS = [
  ['moon', 'Chand'], ['split', 'Be-rangi'], ['band', 'Patta'], ['eye', 'Aankh'], ['check', 'Chokdi'],
  ['dots', 'Bandhani'], ['star', 'Tara'], ['diamond', 'Heera'], ['plain', 'Sada']
];

export const PRESETS = [
  { n: 'Chand', c: ['#e5266e', '#fff4e0', '#ffb627'], p: 'moon' },
  { n: 'Be-rangi', c: ['#ffd23f', '#1f9e74', '#e5266e'], p: 'split' },
  { n: 'Patta', c: ['#ff7a1a', '#fffaf0', '#1d6fd1'], p: 'band' },
  { n: 'Aankh', c: ['#1d6fd1', '#ffffff', '#111111'], p: 'eye' },
  { n: 'Chokdi', c: ['#d7263d', '#ffd23f', '#111111'], p: 'check' },
  { n: 'Bandhani', c: ['#c2185b', '#fff4e0', '#ffb627'], p: 'dots' }
];

export const PALETTE = ['#e5266e', '#ff3d7f', '#d7263d', '#ff7a1a', '#ffb627', '#ffd23f', '#7dde5a', '#1f9e74',
  '#0f8a7e', '#3fb6ff', '#1d6fd1', '#7a3cc2', '#6b3f22', '#111111', '#fff4e0', '#ffffff'];
export const PALETTE_NAMES = ['Rani pink', 'Pink', 'Red', 'Orange', 'Marigold', 'Yellow', 'Leaf green', 'Peacock green',
  'Teal', 'Sky blue', 'Blue', 'Purple', 'Brown', 'Black', 'Cream', 'White'];

export const DEFAULT_PROF = { look: { c: ['#e5266e', '#fff4e0', '#ffb627'], p: 'moon', tc: '#ffb627' }, paper: 1, manja: 0, tail: 2, style: 'easy' };

const HEX = /^#[0-9a-f]{6}$/i;
const isHex = x => typeof x === 'string' && HEX.test(x);
const PATS = PATTERNS.map(p => p[0]);
const idx = (v, n, d) => Number.isInteger(v) && v >= 0 && v < n ? v : d;

// Server-side check of a profile sent by a player. Anything odd falls back to defaults.
export function cleanProf(p) {
  const d = DEFAULT_PROF, l = (p && typeof p.look === 'object' && p.look) || {};
  const c = Array.isArray(l.c) && l.c.length === 3 && l.c.every(isHex) ? l.c.map(x => x.toLowerCase()) : d.look.c.slice();
  return {
    look: { c, p: PATS.includes(l.p) ? l.p : d.look.p, tc: isHex(l.tc) ? l.tc.toLowerCase() : c[2] },
    paper: idx(p && p.paper, PAPER.length, d.paper),
    manja: idx(p && p.manja, MAN.length, d.manja),
    tail: idx(p && p.tail, TAILS.length, d.tail),
    style: p && p.style === 'classic' ? 'classic' : 'easy'
  };
}

export function cleanName(s) {
  const t = (typeof s === 'string' ? s : '').replace(/[\u0000-\u001f\u007f<>]/g, '').replace(/\s+/g, ' ').trim().slice(0, 14);
  return !t || isRude(t) ? 'Player' : t;
}
