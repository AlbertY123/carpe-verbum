import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  newCard, newWordState, schedule, isDue, isMastered, mastery,
  buildQueue, requeue, INTERVALS, MAX_BOX,
} from '../src/js/srs.js';

const DAY = 86_400_000;
const NOW = 1_700_000_000_000;

test('a new card is box 0 and not due', () => {
  const c = newCard();
  assert.equal(c.box, 0);
  assert.equal(isDue(c, NOW), false);
});

test('a correct answer promotes one box and sets the interval', () => {
  const c = newCard();
  schedule(c, true, NOW);
  assert.equal(c.box, 1);
  assert.equal(c.due, NOW + INTERVALS[1] * DAY);
  schedule(c, true, NOW);
  assert.equal(c.box, 2);
  assert.equal(c.due, NOW + 1 * DAY);
});

test('promotion stops at the top box', () => {
  const c = newCard();
  for (let i = 0; i < 12; i++) schedule(c, true, NOW);
  assert.equal(c.box, MAX_BOX);
});

test('REGRESSION: a miss drops two boxes, it does not reset to box 1', () => {
  // The earlier trainer sent a lapsed box-5 card straight back to box 1,
  // discarding a sixteen day interval for one slip under a timer.
  const c = newCard();
  c.box = 5;
  schedule(c, false, NOW);
  assert.equal(c.box, 3);
  schedule(c, false, NOW);
  assert.equal(c.box, 1);
  schedule(c, false, NOW);
  assert.equal(c.box, 1, 'never falls below box 1');
});

test('counters and streaks track answers', () => {
  const c = newCard();
  schedule(c, true, NOW);
  schedule(c, true, NOW);
  assert.equal(c.right, 2);
  assert.equal(c.streak, 2);
  schedule(c, false, NOW);
  assert.equal(c.wrong, 1);
  assert.equal(c.streak, 0);
});

test('a card is due once its interval has elapsed', () => {
  const c = newCard();
  schedule(c, true, NOW);   // box 1, interval 0
  assert.equal(isDue(c, NOW), true);
  schedule(c, true, NOW);   // box 2, interval 1 day
  assert.equal(isDue(c, NOW), false);
  assert.equal(isDue(c, NOW + DAY), true);
});

test('mastery needs BOTH directions at the top box', () => {
  const s = newWordState();
  s.en.box = 5;
  assert.equal(isMastered(s), false);
  s.la.box = 5;
  assert.equal(isMastered(s), true);
  assert.equal(mastery(s), 1);
});

// ---------------------------------------------------------------- the queue

const words = Array.from({ length: 40 }, (_, i) => ({
  id: `w${i}`, lemma: `lemma${i}`, order: i, pos: 'noun', sem: 'Time', rank: i + 1,
  en: [`gloss${i}`],
}));

test('an empty progress record yields a queue of new words', () => {
  const q = buildQueue(words, {}, { size: 10, newLimit: 4, now: NOW });
  assert.ok(q.length > 0);
  assert.ok(q.every((c) => c.isNew));
  assert.ok(q.length <= 4, 'new words are capped by newLimit');
});

test('new words are always introduced in the recognition direction', () => {
  const q = buildQueue(words, {}, { size: 10, newLimit: 4, now: NOW });
  assert.ok(q.every((c) => c.dir === 'en'),
    'producing a word never seen before would be a guess, not a question');
});

test('new words arrive in introduction order', () => {
  const q = buildQueue(words, {}, { size: 10, newLimit: 3, now: NOW });
  assert.deepEqual(q.map((c) => c.word.order), [0, 1, 2]);
});

test('due cards come before new ones and the hardest come first', () => {
  const progress = {};
  for (const w of words.slice(0, 6)) progress[w.id] = newWordState();
  progress.w0.en = { ...newCard(), box: 4, due: NOW - DAY };
  progress.w1.en = { ...newCard(), box: 1, due: NOW - DAY };
  progress.w2.en = { ...newCard(), box: 2, due: NOW - 5 * DAY };

  const q = buildQueue(words, progress, { size: 10, newLimit: 2, now: NOW });
  const due = q.filter((c) => !c.isNew);
  assert.equal(due[0].word.id, 'w1', 'lowest box first');
  assert.equal(due[1].word.id, 'w2');
});

test('new words are spread through the run, not stacked at the front', () => {
  const progress = {};
  for (const w of words.slice(0, 12)) {
    progress[w.id] = newWordState();
    progress[w.id].en = { ...newCard(), box: 2, due: NOW - DAY };
  }
  const q = buildQueue(words, progress, { size: 12, newLimit: 3, now: NOW });
  const positions = q.map((c, i) => (c.isNew ? i : -1)).filter((i) => i >= 0);
  assert.ok(positions.length > 0);
  assert.ok(positions[0] > 0, 'a run does not open on an unknown word');
});

test('the queue respects its size limit', () => {
  const progress = {};
  for (const w of words) {
    progress[w.id] = newWordState();
    progress[w.id].en = { ...newCard(), box: 2, due: NOW - DAY };
    progress[w.id].la = { ...newCard(), box: 2, due: NOW - DAY };
  }
  const q = buildQueue(words, progress, { size: 15, now: NOW });
  assert.equal(q.length, 15);
});

test('a filter narrows the pool', () => {
  const q = buildQueue(words, {}, {
    size: 10, newLimit: 5, now: NOW, filter: (w) => w.rank <= 3,
  });
  assert.ok(q.every((c) => c.word.rank <= 3));
});

test('requeue reinserts a missed card, at most twice', () => {
  const queue = words.slice(0, 10).map((w) => ({ word: w, dir: 'en' }));
  const counts = new Map();
  const item = queue[0];

  requeue(queue, 0, item, counts);
  assert.equal(queue.length, 11);
  requeue(queue, 0, item, counts);
  assert.equal(queue.length, 12);
  requeue(queue, 0, item, counts);
  assert.equal(queue.length, 12, 'third attempt is refused so the run ends');
});

test('a requeued card is marked as a repeat, not as new', () => {
  const queue = words.slice(0, 10).map((w) => ({ word: w, dir: 'en', isNew: true }));
  const counts = new Map();
  requeue(queue, 0, queue[0], counts);
  const added = queue.find((c) => c.isRepeat);
  assert.ok(added);
  assert.equal(added.isNew, false);
});

test('REGRESSION: production is introduced once recognition is under way', () => {
  // A word known in one direction must eventually be tested in the other, or
  // isMastered can never become true, the collection never lights a single
  // tile, and the "master 5 words" quest can never be completed.
  const progress = { w0: newWordState() };
  progress.w0.en = { ...newCard(), box: 3, due: NOW - DAY };

  const q = buildQueue(words, progress, { size: 10, newLimit: 4, now: NOW });
  assert.ok(q.some((c) => c.word.id === 'w0' && c.dir === 'la'),
    'a word known in recognition must eventually be tested in production');
});

test('production does NOT appear before recognition is established', () => {
  // Asking someone to produce a word they met once is a guess, not a question.
  const progress = { w0: newWordState() };
  progress.w0.en = { ...newCard(), box: 1, due: NOW - DAY };
  const q = buildQueue(words, progress, { size: 10, newLimit: 4, now: NOW });
  assert.ok(!q.some((c) => c.word.id === 'w0' && c.dir === 'la'));
});

test('a word can reach full mastery through the queue', () => {
  // The end to end property: keep answering correctly and both ladders fill.
  // A player answers every card in a run, not just the first, so the test does
  // the same. Answering only the first card would always pick the due
  // recognition card and never touch production.
  const progress = { w0: newWordState() };
  let now = NOW;
  for (let i = 0; i < 20; i++) {
    const q = buildQueue(words, progress, { size: 20, newLimit: 2, now });
    for (const card of q.filter((c) => c.word.id === 'w0')) {
      schedule(progress.w0[card.dir], true, now);
    }
    now += 30 * DAY;
  }
  assert.equal(isMastered(progress.w0), true,
    'answering correctly for long enough must eventually master a word');
});

test('both directions of a word actually reach the queue', () => {
  // The specific failure this guards: production cards were built but silently
  // dropped, so every mastery-driven feature was dead while looking healthy.
  const progress = { w0: newWordState() };
  progress.w0.en = { ...newCard(), box: 3, due: NOW - DAY };
  const q = buildQueue(words, progress, { size: 20, newLimit: 2, now: NOW });
  const dirs = new Set(q.filter((c) => c.word.id === 'w0').map((c) => c.dir));
  assert.deepEqual([...dirs].sort(), ['en', 'la']);
});
