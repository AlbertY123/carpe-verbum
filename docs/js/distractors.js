/**
 * Choosing wrong answers for multiple choice.
 *
 * Weak distractors make a quiz feel like a formality: if the other three
 * options are obviously unrelated, the player is pattern matching rather than
 * recalling. So options are drawn in priority order, hardest first:
 *
 *   1. Confusably similar spelling, by edit distance over normalised lemmas.
 *      This is what surfaces the real traps a Latin learner falls into, the
 *      caedo/cedo and liber/liber pairs.
 *   2. Same part of speech, so the grammar of the options gives nothing away.
 *   3. Same semantic group, so the meanings sit in the same field.
 *   4. Nearby frequency, so an obscure word never sits beside a common one.
 *
 * A word is never offered against itself, and no two options ever carry the
 * same displayed text, which would make the question unanswerable.
 */

import { normalizeLa, normalizeEn, editDistance } from './checker.js';

/** Precompute what the picker needs. Run once at load, not per question. */
export function buildIndex(words) {
  const byPos = new Map();
  const bySem = new Map();
  const norm = new Map();

  for (const word of words) {
    norm.set(word.id, normalizeLa(word.lemma));
    if (!byPos.has(word.pos)) byPos.set(word.pos, []);
    byPos.get(word.pos).push(word);
    if (!bySem.has(word.sem)) bySem.set(word.sem, []);
    bySem.get(word.sem).push(word);
  }
  const byRank = [...words].sort((a, b) => a.rank - b.rank);
  return { byPos, bySem, byRank, norm, words };
}

/**
 * Words whose spelling is close enough to be a genuine trap.
 *
 * Only computed against the same part of speech, which keeps it cheap and
 * stops a verb being offered as a distractor for a noun.
 */
function confusable(word, index, limit) {
  const target = index.norm.get(word.id) || normalizeLa(word.lemma);
  if (target.length < 4) return [];

  const pool = index.byPos.get(word.pos) || [];
  const scored = [];
  for (const other of pool) {
    if (other.id === word.id) continue;
    const cand = index.norm.get(other.id);
    if (!cand || Math.abs(cand.length - target.length) > 3) continue;
    const d = editDistance(target, cand, 3);
    // Distance 1 or 2 is a near-twin. Distance 0 means different words that
    // normalise alike, which is the most confusable case of all.
    if (d <= 2) scored.push({ other, d });
  }
  scored.sort((a, b) => a.d - b.d || a.other.rank - b.other.rank);
  return scored.slice(0, limit).map((s) => s.other);
}

function sample(pool, count, taken, rng) {
  const out = [];
  const seen = new Set();
  let guard = 0;
  while (out.length < count && guard < pool.length * 4 && pool.length) {
    guard += 1;
    const pick = pool[Math.floor(rng() * pool.length)];
    if (!pick || taken.has(pick.id) || seen.has(pick.id)) continue;
    seen.add(pick.id);
    out.push(pick);
  }
  return out;
}

/**
 * Pick `count` wrong options for a question about `word`.
 *
 * @param {object} word      the correct answer
 * @param {object} index     from buildIndex
 * @param {string} direction 'en' when options are English, 'la' when Latin
 */
export function pickDistractors(word, index, { count = 3, direction = 'en', rng = Math.random } = {}) {
  const taken = new Set([word.id]);
  const chosen = [];

  // The displayed text of each option must be distinct, or the question has
  // two right answers. Compare on the normalised text actually shown.
  const shownOf = (w) => (direction === 'en'
    ? normalizeEn((w.en || [])[0] || '')
    : normalizeLa(w.lemma));
  const shown = new Set([shownOf(word)]);

  const accept = (candidates) => {
    for (const cand of candidates) {
      if (chosen.length >= count) return;
      if (taken.has(cand.id)) continue;
      const text = shownOf(cand);
      if (!text || shown.has(text)) continue;
      taken.add(cand.id);
      shown.add(text);
      chosen.push(cand);
    }
  };

  // Confusable spelling is the sharpest source, but deliberately not the only
  // one: four near-identical options is a spelling test, not a vocabulary test.
  accept(confusable(word, index, 2));

  if (chosen.length < count) {
    accept(sample(index.byPos.get(word.pos) || [], count * 3, taken, rng));
  }
  if (chosen.length < count) {
    accept(sample(index.bySem.get(word.sem) || [], count * 3, taken, rng));
  }
  if (chosen.length < count) {
    // Nearby frequency, so an everyday word is not sitting next to a rarity.
    const at = index.byRank.findIndex((w) => w.id === word.id);
    const lo = Math.max(0, at - 60);
    accept(sample(index.byRank.slice(lo, at + 60), count * 4, taken, rng));
  }
  if (chosen.length < count) {
    accept(sample(index.words, count * 6, taken, rng));
  }
  return chosen.slice(0, count);
}

/** Build a full set of shuffled options with the correct one marked. */
export function buildOptions(word, index, opts = {}) {
  const rng = opts.rng || Math.random;
  const wrong = pickDistractors(word, index, opts);
  const options = [word, ...wrong].map((w) => ({ word: w, correct: w.id === word.id }));
  for (let i = options.length - 1; i > 0; i--) {
    const j = Math.floor(rng() * (i + 1));
    [options[i], options[j]] = [options[j], options[i]];
  }
  return options;
}
