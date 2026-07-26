/**
 * Distractor tests, run against the real 997 word dataset rather than fixtures,
 * because the failure mode being guarded against (a question with two correct
 * answers) only shows up on real data with real synonyms.
 */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { buildIndex, pickDistractors, buildOptions } from '../src/js/distractors.js';
import { normalizeEn, normalizeLa } from '../src/js/checker.js';

const { words } = JSON.parse(
  readFileSync(new URL('../src/data/words.json', import.meta.url), 'utf8'),
);
const index = buildIndex(words);

/** Deterministic generator so a failure can be reproduced. */
function seeded(seed) {
  let s = seed;
  return () => {
    s = (s * 1103515245 + 12345) & 0x7fffffff;
    return s / 0x7fffffff;
  };
}

test('the dataset loaded', () => {
  assert.equal(words.length, 997);
});

test('every word can be given three distractors', () => {
  const rng = seeded(1);
  for (const word of words) {
    const picked = pickDistractors(word, index, { count: 3, rng });
    assert.equal(picked.length, 3, `only ${picked.length} for ${word.lemma}`);
  }
});

test('the correct answer is never offered as a distractor', () => {
  const rng = seeded(2);
  for (const word of words) {
    const picked = pickDistractors(word, index, { count: 3, rng });
    assert.ok(!picked.some((p) => p.id === word.id), `self-distractor for ${word.lemma}`);
  }
});

test('CRITICAL: no question has two options with the same English answer', () => {
  // Latin has many near-synonyms in this list. If a distractor's gloss matches
  // the correct answer's gloss, the question cannot be answered correctly and
  // the player is punished for being right.
  const rng = seeded(3);
  for (const word of words) {
    const options = buildOptions(word, index, { count: 3, direction: 'en', rng });
    const shown = options.map((o) => normalizeEn((o.word.en || [])[0] || ''));
    assert.equal(new Set(shown).size, shown.length,
      `duplicate option text for ${word.lemma}: ${shown.join(' | ')}`);
  }
});

test('CRITICAL: no question has two options with the same Latin answer', () => {
  const rng = seeded(4);
  for (const word of words) {
    const options = buildOptions(word, index, { count: 3, direction: 'la', rng });
    const shown = options.map((o) => normalizeLa(o.word.lemma));
    assert.equal(new Set(shown).size, shown.length,
      `duplicate Latin option for ${word.lemma}: ${shown.join(' | ')}`);
  }
});

test('exactly one option is marked correct', () => {
  const rng = seeded(5);
  for (const word of words.slice(0, 200)) {
    const options = buildOptions(word, index, { count: 3, rng });
    assert.equal(options.filter((o) => o.correct).length, 1);
    assert.equal(options.length, 4);
  }
});

test('distractors mostly share the part of speech', () => {
  // Not a hard requirement, since rare parts of speech cannot fill a pool, but
  // if this drops low the options are giving the answer away by grammar.
  const rng = seeded(6);
  let same = 0;
  let total = 0;
  for (const word of words) {
    for (const d of pickDistractors(word, index, { count: 3, rng })) {
      total += 1;
      if (d.pos === word.pos) same += 1;
    }
  }
  const ratio = same / total;
  assert.ok(ratio > 0.8, `only ${(ratio * 100).toFixed(1)}% shared part of speech`);
});

test('confusable spellings are actually being found', () => {
  // caedo/cedo style traps are the point of the confusable pass, so check a
  // word with a known near-twin in the list gets at least one close option.
  const rng = seeded(7);
  const withTwins = words.filter((w) => w.pos === 'verb' && w.lemma.length >= 5);
  let found = 0;
  for (const word of withTwins.slice(0, 150)) {
    const picked = pickDistractors(word, index, { count: 3, rng });
    const target = normalizeLa(word.lemma);
    if (picked.some((p) => {
      const c = normalizeLa(p.lemma);
      return Math.abs(c.length - target.length) <= 2 && c[0] === target[0];
    })) found += 1;
  }
  assert.ok(found > 30, `only ${found} of 150 verbs got a similar-looking option`);
});

test('shuffling is deterministic for a given seed', () => {
  const a = buildOptions(words[0], index, { count: 3, rng: seeded(9) });
  const b = buildOptions(words[0], index, { count: 3, rng: seeded(9) });
  assert.deepEqual(a.map((o) => o.word.id), b.map((o) => o.word.id));
});
