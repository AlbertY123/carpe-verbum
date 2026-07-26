/**
 * Answer checking.
 *
 * This is where vocabulary apps quietly fail, so it is built and tested before
 * any game code. Three rules were set by reading the grader in an earlier Latin
 * trainer and finding what it got wrong:
 *
 *   1. No substring matching. That grader accepted any input of four or more
 *      characters appearing anywhere inside a gloss, so typing "over" scored
 *      full marks for immineo, "I hang over". Matching here is on whole
 *      normalised token sequences against one specific gloss.
 *
 *   2. Parenthetical annotations never reach the grader. That grader normalised
 *      "pro (+ abl.)" to "pro abl", which made the correct answer "pro"
 *      impossible to type. Here annotations are split off at build time into a
 *      separate hints field, so the accepted answers are already clean.
 *
 *   3. A near miss counts as correct, once. That grader computed an edit
 *      distance and then scored a near miss as wrong anyway, making it a
 *      cosmetic message rather than leniency. Here an edit distance of one is
 *      accepted, is told to the player, and does not advance the scheduler.
 */

/** Drop every combining mark: macrons, breves, anything else. */
export function stripDiacritics(s) {
  return s.normalize('NFD').replace(/[̀-ͯ]/g, '');
}

const LEADING = /^(?:to|i|a|an|the)\s+/;

/**
 * Normalise an English gloss or an English answer.
 *
 * Apostrophes are deleted so "don't" meets "dont"; every other punctuation mark
 * becomes a space so "well-known" meets "well known". One leading article or
 * verb marker is dropped, which is what lets "shine", "to shine" and "I shine"
 * all match a gloss stored as "I shine".
 */
export function normalizeEn(s) {
  let t = stripDiacritics(String(s ?? '')).toLowerCase();
  t = t.replace(/['’]/g, '');
  t = t.replace(/[^a-z0-9]+/g, ' ').trim();
  t = t.replace(LEADING, '');
  return t.replace(/\s+/g, ' ').trim();
}

/**
 * Normalise a Latin form.
 *
 * Macrons are optional, since typing them on a phone is impractical, and the
 * classical spellings i/j and u/v are folded together.
 */
export function normalizeLa(s) {
  let t = stripDiacritics(String(s ?? '')).toLowerCase();
  t = t.replace(/j/g, 'i').replace(/v/g, 'u');
  t = t.replace(/[^a-z ]+/g, ' ');
  return t.replace(/\s+/g, ' ').trim();
}

/**
 * Damerau-Levenshtein distance (optimal string alignment), capped.
 *
 * Transposition counts as ONE edit, not two. Swapping adjacent letters is the
 * commonest typing mistake there is, and plain Levenshtein scores "shien" for
 * "shine" as distance 2, which would fail a player for an obvious slip.
 */
export function editDistance(a, b, max = 2) {
  if (a === b) return 0;
  if (Math.abs(a.length - b.length) > max) return max + 1;

  let prev2 = null;
  let prev = Array.from({ length: b.length + 1 }, (_, i) => i);
  for (let i = 1; i <= a.length; i++) {
    const cur = [i];
    let best = i;
    for (let j = 1; j <= b.length; j++) {
      const cost = a[i - 1] === b[j - 1] ? 0 : 1;
      let d = Math.min(prev[j] + 1, cur[j - 1] + 1, prev[j - 1] + cost);
      if (i > 1 && j > 1 && a[i - 1] === b[j - 2] && a[i - 2] === b[j - 1]) {
        d = Math.min(d, prev2[j - 2] + 1);
      }
      cur[j] = d;
      if (d < best) best = d;
    }
    if (best > max) return max + 1;
    prev2 = prev;
    prev = cur;
  }
  return prev[b.length];
}

/**
 * Accepted Latin forms for a word, used when the player produces Latin.
 *
 * The lemma alone is always enough. Full principal parts and spelling variants
 * are accepted too, but never required, because requiring four principal parts
 * under a sixty second timer is a different skill from knowing the word.
 */
export function acceptedLatin(word) {
  const out = new Set();
  const add = (v) => {
    const n = normalizeLa(v);
    if (n) out.add(n);
  };
  add(word.lemma);
  (word.variants || []).forEach(add);
  if (word.tail && word.tail.length) {
    add([word.lemma, ...word.tail].join(' '));
  }
  return out;
}

const CORRECT = 'correct';
const NEAR = 'near';
const WRONG = 'wrong';

/**
 * Grade an English answer for a Latin prompt.
 *
 * Every accepted gloss is compared as a whole. A gloss matches only if the
 * normalised strings are equal, or differ by a single character, which covers
 * an ordinary typo without opening the door to a wrong word that happens to
 * share a substring.
 */
export function checkEnglish(input, word) {
  const given = normalizeEn(input);
  if (!given) return { result: WRONG, empty: true };

  let nearest = null;
  for (const gloss of word.en || []) {
    const target = normalizeEn(gloss);
    if (!target) continue;
    if (target === given) return { result: CORRECT, matched: gloss };
    // Long enough that a single edit is a typo rather than a different word.
    if (given.length >= 4 && editDistance(given, target, 1) === 1) {
      nearest = nearest || gloss;
    }
  }
  return nearest
    ? { result: NEAR, matched: nearest }
    : { result: WRONG };
}

/** Grade a Latin answer for an English prompt. */
export function checkLatin(input, word) {
  const given = normalizeLa(input);
  if (!given) return { result: WRONG, empty: true };

  const accepted = acceptedLatin(word);
  if (accepted.has(given)) return { result: CORRECT, matched: word.lemma };

  for (const target of accepted) {
    if (given.length >= 4 && editDistance(given, target, 1) === 1) {
      return { result: NEAR, matched: word.lemma };
    }
  }
  return { result: WRONG };
}

/** Grade in whichever direction the question was asked. */
export function check(input, word, direction) {
  return direction === 'la' ? checkLatin(input, word) : checkEnglish(input, word);
}

export const RESULT = { CORRECT, NEAR, WRONG };
