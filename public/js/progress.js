// Everything a player collects: titles, album, badges, the daily challenge and records. Saved on this device only.
import { cleanProf, cleanName } from './shared/config.js';

const KEY = 'progress', ALBUM_MAX = 60, BIG = 1e9;
const int = (v, max = BIG, min = 0, d = 0) => Number.isFinite(v) ? Math.min(max, Math.max(min, Math.round(v))) : d;
const obj = v => v && typeof v === 'object' && !Array.isArray(v) ? v : {};

/* ---------- titles, by lifetime points (a casual player earns about 18 in a 2 minute round against Easy bots, a beginner about 10) ---------- */
export const TITLES = [
  [0, 'Navo Khelaadi', 'નવો ખેલાડી'],
  [25, 'Patangbaaz', 'પતંગબાજ'],
  [100, 'Pech no Ladvaiyo', 'પેચનો લડવૈયો'],
  [250, 'Pol no Hero', 'પોળનો હીરો'],
  [600, 'Dhaba no Sinh', 'ધાબાનો સિંહ'],
  [1200, 'Aakash no Baadshah', 'આકાશનો બાદશાહ'],
  [2500, 'Uttarayan no Raja', 'ઉત્તરાયણનો રાજા']
];
const titleAt = pts => { let i = 0; while (i + 1 < TITLES.length && pts >= TITLES[i + 1][0]) i++; return i; };

/* ---------- badges: s = lifetime totals, r = the round just finished (or null) ---------- */
const won = r => r.rank === 1 && r.players > 1 && r.pts > 0;
const BADGES = [
  ['first', 'Kai Po Che!', 'Cut your first kite', s => s.cuts >= 1],
  ['cuts100', 'Shatak', 'Cut 100 kites in all', s => s.cuts >= 100],
  ['hattrick', 'Hat-trick', 'Cut 3 kites in a row without being cut', s => s.bestStreak >= 3],
  ['streak8', 'Unstoppable', 'Cut 8 kites in a row without being cut', s => s.bestStreak >= 8],
  ['dheel25', 'Dheel Master', 'Cut 25 kites with dheel', s => s.dheel >= 25],
  ['pull25', 'Kheench Master', 'Cut 25 kites with a tight pull', s => s.pull >= 25],
  ['revenge10', 'Badlo', 'Take revenge 10 times', s => s.revenge >= 10],
  ['loot25', 'Loot Master', 'Loot 25 kites', s => s.loot >= 25],
  ['gold1', 'Golden Catch', 'Catch a golden patang', s => s.gold >= 1],
  ['gold5', 'Golden Hands', 'Catch 5 golden patangs', s => s.gold >= 5],
  ['album6', 'Collector', 'Have 6 different kites in your album', (s, r, kites) => kites >= 6],
  ['win1', 'First Win', 'Win a round', s => s.wins >= 1],
  ['win10', 'Dhaba Champion', 'Win 10 rounds', s => s.wins >= 10],
  ['clean', 'Safe Hands', 'Win a round and be cut twice at most', (s, r) => r && won(r) && r.lost <= 2],
  ['fullsky', 'Full Sky', 'Win a round with 6 kites in the sky', (s, r) => r && won(r) && r.players >= 6],
  ['hard', 'Tough Manja', 'Win a solo round against Hard bots', (s, r) => r && won(r) && r.solo && r.lvl === 2],
  ['online', 'Good Company', 'Finish a round in an online room', (s, r) => r && !r.solo],
  ['days3', 'Regular', 'Finish the daily challenge 3 days in a row', s => s.bestDays >= 3],
  ['days7', 'Full Week', 'Finish the daily challenge 7 days in a row', s => s.bestDays >= 7]
];

// Goals are set for 'Fly now' (2 minutes, 3 Easy bots), so that a casual player needs about 1 to 4 rounds.
/* ---------- daily challenges: [id, text, goal, what one event adds, 'max' = best single try instead of a running total] ---------- */
const DAILY = [
  ['cut10', 'Cut 10 kites', 10, (e, x) => e === 'cut'],
  ['loot5', 'Loot 5 kites', 5, (e, x) => e === 'loot'],
  ['win1', 'Win a round', 1, (e, x) => e === 'round' && won(x)],
  ['dheel4', 'Cut 4 kites with dheel (letting string out)', 4, (e, x) => e === 'cut' && x.how === 'dheel'],
  ['rounds3', 'Finish 3 rounds', 3, (e, x) => e === 'round'],
  ['gold1', 'Catch a golden patang', 1, (e, x) => e === 'loot' && x.gold],
  ['pull3', 'Cut 3 kites with a tight pull', 3, (e, x) => e === 'cut' && x.how === 'pull'],
  ['points35', 'Score 35 points in all', 35, (e, x) => e === 'round' ? x.pts : 0],
  ['streak4', 'Cut 4 kites in a row without being cut', 4, (e, x) => e === 'cut' ? x.n : 0, 'max'],
  ['loot8', 'Loot 8 kites', 8, (e, x) => e === 'loot'],
  ['revenge3', 'Take revenge 3 times: cut the player who last cut you', 3, (e, x) => e === 'cut' && x.rev],
  ['round7', 'Cut 7 kites in one round', 7, (e, x) => e === 'round' ? x.cuts : 0, 'max'],
  ['final3', 'Cut 3 kites in the last 30 seconds', 3, (e, x) => e === 'cut' && x.final],
  ['top2x2', 'Finish 1st or 2nd in 2 rounds with 4 or more kites flying', 2, (e, x) => e === 'round' && x.rank >= 1 && x.rank <= 2 && x.players >= 4 && x.pts > 0],
  ['ahead4', 'Finish a round with at least 4 more cuts than kites lost', 1, (e, x) => e === 'round' && x.cuts - x.lost >= 4]
];
// The festival itself gets its own challenges.
const SPECIAL = {
  '01-14': ['uttarayan', 'Happy Uttarayan! Cut 15 kites today', 15, e => e === 'cut'],
  '01-15': ['vasi', 'Vasi Uttarayan! Loot 8 kites today', 8, e => e === 'loot']
};

// Calendar days as plain counting numbers, so month ends, leap years and clock changes need no special care.
const dateOf = d => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
function dayNo(s) {
  const m = typeof s === 'string' && /^(\d{4})-(\d\d)-(\d\d)$/.exec(s); if (!m) return null;
  const t = Date.UTC(+m[1], m[2] - 1, +m[3]);
  return new Date(t).toISOString().slice(0, 10) === s ? t / 864e5 : null;
}
// Steps of 4 through 15 challenges visit every one before any repeats.
const challenge = s => SPECIAL[s.slice(5)] || DAILY[((dayNo(s) * 4) % DAILY.length + DAILY.length) % DAILY.length];

/* ---------- saved data: every field is checked, anything odd starts again from zero ---------- */
const TOTALS = ['points', 'rounds', 'wins', 'cuts', 'lost', 'loot', 'gold', 'revenge', 'dheel', 'pull', 'secs', 'bestPts', 'bestCuts', 'bestStreak', 'dailies', 'bestDays'];
const GOLD_LOOK = { c: ['#ffd23f', '#fff4e0', '#ffb627'], p: 'star', tc: '#ffb627' };
const keyOf = e => e.gold ? 'gold' : e.look.p + e.look.c + e.look.tc;
function clean(raw) {
  const r = obj(raw), t = obj(r.tot), b = obj(r.badges), d = obj(r.day), k = obj(r.days), seen = new Set();
  return {
    v: 1, rev: int(r.rev),
    tot: Object.fromEntries(TOTALS.map(n => [n, int(t[n])])),
    badges: Object.fromEntries(BADGES.filter(([id]) => Object.hasOwn(b, id) && b[id]).map(([id]) => [id, 1])),
    day: dayNo(d.d) == null ? { d: '', have: 0 } : { d: d.d, have: int(d.have) },
    days: dayNo(k.last) == null ? { last: '', n: 0 } : { last: k.last, n: int(k.n) },
    album: (Array.isArray(r.album) ? r.album : []).slice(0, 500).filter(e => e && typeof e === 'object')
      .map(e => ({ look: cleanProf(e).look, from: e.from ? cleanName(e.from) : '', at: int(e.at, 1e14), n: int(e.n, BIG, 1, 1), gold: !!e.gold }))
      .filter(e => { const id = keyOf(e); return !seen.has(id) && seen.add(id); }).slice(0, ALBUM_MAX)
  };
}

// `now` is only for tests.
export function createProgress(storage, now = () => new Date()) {
  const read = () => { try { return clean(storage.get(KEY, null)); } catch (_) { return clean(null); } };
  let s = read(), told = false;          // told = this streak was already announced as a record
  // Memory is the truth (storage may be full), unless another tab has saved something newer.
  const sync = () => { const o = read(); if (o.rev > s.rev) s = o; };
  const save = () => { s.rev = int(s.rev + 1); try { storage.set(KEY, s); } catch (_) {} };
  const add = (k, v = 1) => { s.tot[k] = int(s.tot[k] + v); };
  const today = () => dateOf(now());
  const daysUpTo = d => { const gap = dayNo(d) - dayNo(s.days.last); return s.days.last && (gap === 0 || gap === 1) ? s.days.n : 0; };

  function dailyEvent(e, x, news) {
    const d = today(), [, text, goal, f, mode] = challenge(d);
    if (s.day.d !== d) s.day = { d, have: 0 };
    if (s.day.have >= goal) return;
    const v = int(Number(f(e, x))); if (!v) return;
    s.day.have = Math.min(goal, mode === 'max' ? Math.max(s.day.have, v) : s.day.have + v);
    if (s.day.have < goal || s.days.last === d) return;
    // Flying west can repeat a date: that keeps the run as it is. A date far in the future was a wrong clock.
    if (dayNo(s.days.last) - dayNo(d) !== 1) s.days = { last: d, n: daysUpTo(d) + 1 };
    add('dailies'); s.tot.bestDays = Math.max(s.tot.bestDays, s.days.n);
    news.push({ kind: 'daily', text: `Daily challenge done: ${text}` + (s.days.n > 1 ? ` (${s.days.n} days in a row)` : '') });
  }
  function badgeNews(r, news) {
    for (const [id, name, text, f] of BADGES) if (!s.badges[id] && f(s.tot, r, s.album.length)) { s.badges[id] = 1; news.push({ kind: 'badge', text: `Badge: ${name}. ${text}` }); }
  }
  const event = f => x => { sync(); const news = []; f(obj(x), news); save(); return news; };

  return {
    cut: event((x, news) => {
      const c = { how: x.how, n: int(x.n, 9999, 1, 1), rev: !!x.rev, final: !!x.final };
      add('cuts'); if (c.rev) add('revenge');
      if (c.how === 'dheel' || c.how === 'pull') add(c.how);
      if (c.n === 1) told = false;
      if (c.n > s.tot.bestStreak) {
        s.tot.bestStreak = c.n;
        if (c.n >= 3 && !told) { told = true; news.push({ kind: 'best', text: `Your best streak: ${c.n} cuts in a row` }); }
      }
      dailyEvent('cut', c, news); badgeNews(null, news);
    }),
    lost: event(() => { add('lost'); told = false; }),
    loot: event((x, news) => {
      const gold = !!x.gold;
      add('loot'); if (gold) add('gold');
      if (gold || (x.look && typeof x.look === 'object')) {
        const e = { look: cleanProf({ look: x.look || GOLD_LOOK }).look, from: gold || !x.owner ? '' : cleanName(x.owner), at: int(now().getTime(), 1e14), n: 1, gold };
        const i = s.album.findIndex(o => keyOf(o) === keyOf(e));
        if (i >= 0) e.n = int(s.album.splice(i, 1)[0].n + 1);
        else news.push({ kind: 'new', text: gold ? 'New in your album: the golden patang' : 'New in your album: ' + (e.from ? `a kite from ${e.from}` : 'a looted kite') });
        s.album.unshift(e); s.album.length = Math.min(s.album.length, ALBUM_MAX);
      }
      dailyEvent('loot', { gold }, news); badgeNews(null, news);
    }),
    round: event((x, news) => {
      const r = { solo: !!x.solo, lvl: x.lvl }; for (const k of ['pts', 'cuts', 'lost', 'loot', 'rank', 'players', 'secs']) r[k] = int(x[k], 9999);
      const before = titleAt(s.tot.points), played = s.tot.rounds > 0;
      add('points', r.pts); add('rounds'); add('secs', r.secs); if (won(r)) add('wins');
      if (r.pts > s.tot.bestPts) { if (played) news.push({ kind: 'best', text: `Your best round: ${r.pts} ${r.pts === 1 ? 'point' : 'points'}` }); s.tot.bestPts = r.pts; }
      s.tot.bestCuts = Math.max(s.tot.bestCuts, r.cuts);
      const i = titleAt(s.tot.points);
      if (i > before) news.unshift({ kind: 'title', text: `New title: ${TITLES[i][1]}`, gu: TITLES[i][2] });
      dailyEvent('round', r, news); badgeNews(r, news);
    }),
    // need = lifetime points at which the next title comes, have = points so far. At the top, next is null and have >= need.
    title() {
      sync();
      const i = titleAt(s.tot.points), up = TITLES[i + 1];
      return { name: TITLES[i][1], gu: TITLES[i][2], next: up ? up[1] : null, need: up ? up[0] : TITLES[i][0], have: s.tot.points };
    },
    album() { sync(); return s.album.map(e => ({ ...e, look: { ...e.look, c: e.look.c.slice() } })); },
    daily(dateStr) {
      sync();
      const d = dayNo(dateStr) == null ? today() : dateStr, [id, text, goal] = challenge(d), done = s.days.last === d || (s.day.d === d && s.day.have >= goal);
      return { id, text, goal, have: done ? goal : s.day.d === d ? Math.min(goal, s.day.have) : 0, done, streak: daysUpTo(d) };
    },
    badges() { sync(); return BADGES.map(([id, name, text]) => ({ id, name, text, got: !!s.badges[id] })); },
    stats() { sync(); return { ...s.tot }; }
  };
}

/* ---------- "beat my score" links: name-points-cuts-seconds-level and k with the number of kites, only for fun, so anyone can read or change it ---------- */
// Also drops invisible characters that can flip or hide text around the name, and halves of cut-off emoji.
const showName = v => cleanName(cleanName(v).replace(/[\u0080-\u009f\u200b\u200e\u200f\u2028-\u202e\u2060-\u206f\ufeff\ufffd]|\p{Cs}/gu, ''));
const fields = c => ({ name: showName(c.name), pts: int(c.pts, 9999), cuts: int(c.cuts, 999), secs: int(c.secs, 999), lvl: int(c.lvl, 2, 0, 1), kites: int(c.kites, 6, 2, 4) });
export function encodeChallenge(c) {
  const { name, pts, cuts, secs, lvl, kites } = fields(obj(c));
  // Simple names stay readable with a dot for each space. Others (Gujarati, emoji) start with a dot and are base64.
  const n = /^[a-z0-9 -]+$/i.test(name) ? name.replace(/ /g, '.')
    : '.' + btoa(String.fromCharCode(...new TextEncoder().encode(name))).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
  return [n, pts, cuts, secs, lvl].join('-') + 'k' + kites;         // ends in a digit, so chat apps never trim the link
}
export function decodeChallenge(str) {
  if (typeof str !== 'string' || str.length > 100) return null;
  const m = /^(?:\.([\w-]+)|([a-z0-9-][a-z0-9.-]*))-(\d{1,6})-(\d{1,6})-(\d{1,6})-([0-2])(?:k([2-6]))?$/i.exec(str); if (!m) return null;
  try {
    const name = m[1] ? new TextDecoder('utf-8', { fatal: true }).decode(Uint8Array.from(atob(m[1].replace(/-/g, '+').replace(/_/g, '/')), ch => ch.charCodeAt(0))) : m[2].replace(/\./g, ' ');
    return fields({ name, pts: +m[3], cuts: +m[4], secs: +m[5], lvl: +m[6], kites: m[7] ? +m[7] : 4 });
  } catch (_) { return null; }
}
