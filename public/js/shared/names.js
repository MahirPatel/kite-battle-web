// Bad-name check, used by the browser and the room server through cleanName in config.js.
// It is a light filter for a family game: letting a bad name through is better than refusing somebody's real one,
// so short words must be the whole word (Harshit, Gandhi, Chudasama and Ranchod are fine).

// The words, base64 of UTF-8 so they are not on show in the page source. Space between words; a * at an end means
// more letters may follow (or come before) there. Hindi words are written folded the way fold() leaves them, and cover
// Gujarati script too. To read or edit the list in Node: Buffer.from(LIST, 'base64').toString(), and .toString('base64') back.
const LIST =
  'KmZ1Y2sqIHBodWNrKiBmdWsgZnVrZXIgZmNrIGZja2VyICpuaWdnZXIqIG5pZ2dhIG5pZ2dhcyAqZmFnZ290KiBiaXRjaCogc29ub2ZhYml0Y2ggYmFzdGFyZCogYXNzaG9sZSogc2hpdCBzaGl0dHkgc2hpdGhl' +
  'YWQgYnVsbHNoaXQgZGljayBkaWNraGVhZCBjb2NrIGNvY2tzdWNrZXIgcHVzc3kgY3VudCogc2x1dCBzbHV0cyB3aG9yZSogcG9ybiBwb3JubyBzZXggYm9vYiBib29icyB0aXRzIHBlbmlzIHZhZ2luYSBkaWxk' +
  'byB3YW5rZXIgcmFwaXN0IHJldGFyZCAqbWFkYXJjaG9kKiAqbWFkZXJjaG9kKiAqbWFkYXJjaG90KiAqbWFkaGFyY2hvZCogKm1hdGhlcmNob2QqICptYWRyY2hvZCogKmJoZW5jaG9kKiAqYmVoZW5jaG9kKiAq' +
  'YmVobmNob2QqICpiYWhlbmNob2QqICpiYWhhbmNob2QqICpiZW5jaG9kKiAqYmhhbmNob2QqICpiaGFpbmNob2QqICpiYW5jaG9kKiAqYmFrY2hvZCogKmdoZWxjaG9kKiAqaGFyYW1raG9yKiAqaGFyYW16YWQq' +
  'ICpoYXJhbWphZCogKmJob3NkKiAqYmhvc2FkKiBjaHV0aXkqIGNob290aXkqIGNodXR5YSBjaHV0IGNob290IGNob2QgY2hvZHUgY2hvZHlvIGNob2R5YSBjaHVkYWkgbHVuZCBsb2RhIGxhdWRhIGxhdmRhIGxv' +
  'd2RhIGxhdmRvIGxvZG8gbG9kdSBsYXVkdSBnYW5kIGdhbmR1IGdhbmRvbyBnYW5kbWFyYSBnYW5kbWFyaSByYW5kaSByYW5kdmEgaGFyYW1pIGt1dHRhIGt1dHRlIGt1dGl5YSBrYW1pbmEga2FtZWVuYSBrYW1p' +
  'bmV5IGJoYWR2YSBiaGFkdm8gamhhbnQgamhhdHUgY2hpbmFsIGNoaGluYWwgYnNkayB0bWtjICrgpK7gpL7gpKbgpLDgpJrgpYvgpKYqICrgpK7gpL7gpKbgpLDgpJrgpYvgpKQqICrgpKzgpLngpKjgpJrgpYvg' +
  'pKYqICrgpKzgpLngpYfgpKjgpJrgpYvgpKYqICrgpK3gpYfgpKjgpJrgpYvgpKYqICrgpK3gpYjgpKjgpJrgpYvgpKYqICrgpKzgpYfgpKjgpJrgpYvgpKYqICrgpJjgpYfgpLLgpJrgpYvgpKYqICrgpLngpLDg' +
  'pL7gpK7gpJbgpYvgpLAqICrgpLngpLDgpL7gpK7gpJzgpL7gpKYqICrgpLngpLDgpL7gpK7gpJ3gpL7gpKYqICrgpK3gpYvgpLjgpKEqICrgpK3gpYvgpLjgpY3gpKEqIOCkmuClgeCkpOCkv+Ckryog4KSa4KWL' +
  '4KSmIOCkmuCli+CkpuClgSDgpJrgpYvgpKbgpY3gpK/gpYsg4KSa4KWB4KSkIOCkmuClgeCkpuCkvuCkhyDgpJfgpL7gpILgpKEg4KSX4KS+4KSC4KSh4KWBIOCksuCkguCkoSDgpLLgpYvgpKHgpL4g4KSy4KWM' +
  '4KSh4KS+IOCksuCli+CkoeCliyDgpLLgpYvgpKHgpYEg4KSy4KWM4KSh4KWBIOCksuCkteCkoeCkviDgpLLgpLXgpKHgpYsg4KSw4KSC4KSh4KS/IOCksOCkvuCkguCkoSDgpLngpLDgpL7gpK7gpL8g4KSV4KWB' +
  '4KSk4KWN4KSk4KS+IOCkleClgeCkpOCljeCkpOClhyDgpJXgpYHgpKTgpY3gpKTgpYsg4KSV4KSu4KS/4KSo4KS+IOCkleCkruCkv+CkqOCliyDgpK3gpKHgpLXgpL4g4KSt4KSh4KS14KWLIOCkneCkvuCkguCk' +
  'nyDgpJvgpL/gpKjgpL7gpLIg4KSr4KSVIOCkq+CkleCksA==';
export const WORDS = new TextDecoder().decode(Uint8Array.from(atob(LIST), c => c.charCodeAt(0))).split(' ');

// Digits and signs people type in place of a letter. v and w are the same sound in Hindi and Gujarati spelling.
const ALSO = { a: '4@*', b: '8', e: '3*', g: '9', i: '1!|*', l: '1|', o: '0*', s: '5$', t: '7', u: 'v*', v: 'w' };
// Each letter may be repeated ("gaaand"), but a double letter in the word stays double, so Bob is not mistaken for something else.
const spell = w => w.replace(/(.)\1*/gu, (run, c) => `[${c}${ALSO[c] || ''}]{${[...run].length},}`);
const EDGE = '[\\d!*@$|]*';          // "word123" and "word!!" are still the word
const BAD = new RegExp(WORDS.map(w => (w[0] === '*' ? '' : '^' + EDGE) + spell(w.replace(/\*/g, '')) + (w.at(-1) === '*' ? '' : EDGE + '$')).join('|'), 'u');

// One plain form for matching: no accents, no invisible characters, Gujarati letters moved onto the matching Hindi ones
// (Unicode lays both scripts out in the same order), and long i/u, dots and nasal signs written one way.
const fold = s => s.normalize('NFKD').toLowerCase().replace(/[\u0300-\u036f\ufe00-\ufe0f\p{Cf}]/gu, '')
  .replace(/[\u0a80-\u0aff]/g, c => String.fromCharCode(c.charCodeAt(0) - 0x180))
  .replace(/\u093c/g, '').replace(/\u0940/g, '\u093f').replace(/\u0942/g, '\u0941').replace(/\u0908/g, '\u0907').replace(/\u0933/g, '\u0932')
  .replace(/\u0901|[\u0923\u0928]\u094d(?=\u0921)/g, '\u0902');

export function isRude(name) {
  const parts = fold(name).split(/[^\p{L}\p{M}\p{N}!*@$|]+/u).filter(Boolean);
  // Very short pieces in a row ("b.a.d", "ba d") are also read as one word. Longer ones are not: joining real names makes false alarms.
  let run = '';
  const runs = [];
  for (const p of [...parts, 'end']) if (p.replace(/\p{M}/gu, '').length <= 2) run += p; else { if (run) runs.push(run); run = ''; }
  return [...parts, ...runs].some(p => /\p{L}/u.test(p) && BAD.test(p));      // plain numbers are never a word
}
