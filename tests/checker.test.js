/**
 * Answer checker tests.
 *
 * The table is deliberately adversarial. Several cases are taken straight from
 * bugs found in an earlier Latin trainer, so they stay fixed.
 */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  normalizeEn, normalizeLa, editDistance,
  checkEnglish, checkLatin, RESULT,
} from '../src/js/checker.js';

const immineo = { lemma: 'immineō', en: ['hang over', 'threaten', 'be imminent'] };
const luceo = { lemma: 'lūceō', tail: ['lūcēre', 'lūxī'], en: ['shine'] };
const pro = { lemma: 'prō', en: ['in front of', 'on behalf of'] };
const color = { lemma: 'color', tail: ['-ōris', 'm.'], en: ['color'] };
const nonWord = { lemma: 'ac', variants: ['ac'], en: ['and', 'than'] };

test('macrons are optional in both directions', () => {
  assert.equal(normalizeLa('lūceō'), 'luceo');
  assert.equal(checkLatin('luceo', luceo).result, RESULT.CORRECT);
  assert.equal(checkLatin('lūceō', luceo).result, RESULT.CORRECT);
});

test('i/j and u/v fold together', () => {
  assert.equal(normalizeLa('Jūlius'), 'iulius');
  assert.equal(normalizeLa('ciuis'), 'ciuis');
  assert.equal(normalizeLa('cīvis'), 'ciuis');
});

test('a leading to/I/the is ignored, once', () => {
  assert.equal(normalizeEn('to shine'), 'shine');
  assert.equal(normalizeEn('I shine'), 'shine');
  assert.equal(normalizeEn('the shine'), 'shine');
  // Only one leading word is dropped, so a real gloss is not eaten away.
  assert.equal(normalizeEn('to the point'), 'the point');
});

test('hyphens and apostrophes normalise sensibly', () => {
  assert.equal(normalizeEn('well-known'), normalizeEn('well known'));
  assert.equal(normalizeEn("don't"), 'dont');
});

test('REGRESSION: a substring of a gloss is not a correct answer', () => {
  // The old grader accepted any 4+ character substring, so "over" scored full
  // marks for immineo, "hang over". It must not.
  assert.equal(checkEnglish('over', immineo).result, RESULT.WRONG);
  assert.equal(checkEnglish('hang', immineo).result, RESULT.WRONG);
  assert.equal(checkEnglish('hang over', immineo).result, RESULT.CORRECT);
});

test('REGRESSION: a word whose gloss is a substring is not correct either', () => {
  assert.equal(checkEnglish('imminent', immineo).result, RESULT.WRONG);
  assert.equal(checkEnglish('be imminent', immineo).result, RESULT.CORRECT);
});

test('REGRESSION: a parenthesised headword is still gradeable', () => {
  // The old grader turned "pro (+ abl.)" into "pro abl", making "pro"
  // ungradeable. Annotations are stripped at build time now, so this works.
  assert.equal(checkLatin('pro', pro).result, RESULT.CORRECT);
  assert.equal(checkLatin('prō', pro).result, RESULT.CORRECT);
});

test('any one of several glosses is accepted', () => {
  assert.equal(checkEnglish('threaten', immineo).result, RESULT.CORRECT);
  assert.equal(checkEnglish('hang over', immineo).result, RESULT.CORRECT);
});

test('a single typo is near, not wrong and not silently correct', () => {
  assert.equal(checkEnglish('threatn', immineo).result, RESULT.NEAR);
  assert.equal(checkEnglish('shien', luceo).result, RESULT.NEAR);
});

test('short inputs get no typo leniency, so guesses do not sneak through', () => {
  // "and" vs "an" is one edit, but three letters is too short to assume a typo.
  assert.equal(checkEnglish('an', nonWord).result, RESULT.WRONG);
});

test('a different word is wrong even when it looks similar', () => {
  assert.equal(checkEnglish('threatened', immineo).result, RESULT.WRONG);
  assert.equal(checkLatin('lucere', { lemma: 'dūcō', en: ['lead'] }).result, RESULT.WRONG);
});

test('Latin and English homographs both work', () => {
  assert.equal(checkEnglish('color', color).result, RESULT.CORRECT);
  assert.equal(checkLatin('color', color).result, RESULT.CORRECT);
});

test('the lemma alone is accepted, principal parts are not required', () => {
  assert.equal(checkLatin('luceo', luceo).result, RESULT.CORRECT);
  assert.equal(checkLatin('luceo lucere luxi', luceo).result, RESULT.CORRECT);
});

test('empty input is wrong and flagged, never a crash', () => {
  assert.equal(checkEnglish('', immineo).empty, true);
  assert.equal(checkEnglish('   ', immineo).result, RESULT.WRONG);
  assert.equal(checkLatin(null, luceo).empty, true);
  assert.equal(checkEnglish('x', { lemma: 'y' }).result, RESULT.WRONG);
});

test('case and stray punctuation do not matter', () => {
  assert.equal(checkEnglish('  THREATEN! ', immineo).result, RESULT.CORRECT);
  assert.equal(checkLatin('  LŪCEŌ.  ', luceo).result, RESULT.CORRECT);
});

test('edit distance is correct and its cap works', () => {
  assert.equal(editDistance('abc', 'abc'), 0);
  assert.equal(editDistance('abc', 'abd'), 1);
  assert.equal(editDistance('abc', 'axd'), 2);
  assert.equal(editDistance('abc', 'zzzzzz', 2), 3);
});

test('transposed letters count as one edit, the commonest typo', () => {
  assert.equal(editDistance('shine', 'shien'), 1);
  assert.equal(editDistance('threaten', 'htreaten'), 1);
  // Still not so loose that a genuinely different word slips through.
  assert.equal(editDistance('threaten', 'threatened', 2), 2);
});
