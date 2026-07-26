import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  RANKS, RANK_XP, rankFor, rankProgress, scoreAnswer, touchStreak,
  questsFor, refreshQuests, advanceQuests, dayKey,
  ITEMS, buy, openChest, maybeChest, collectionState, totalMastered,
} from '../src/js/progression.js';
import { freshState } from '../src/js/store.js';

const DAY = 86_400_000;

test('the rank ladder is twenty ranks and always climbs', () => {
  assert.equal(RANKS.length, 20);
  for (let i = 1; i < RANK_XP.length; i++) {
    assert.ok(RANK_XP[i] > RANK_XP[i - 1], `rank ${i} costs no more than ${i - 1}`);
  }
});

test('rank is found from XP, and the first rank is free', () => {
  assert.equal(rankFor(0), 0);
  assert.equal(rankFor(RANK_XP[1]), 1);
  assert.equal(rankFor(RANK_XP[1] - 1), 0);
  assert.equal(rankFor(1e9), RANKS.length - 1);
});

test('rank progress never reports more than a full bar', () => {
  for (const xp of [0, 50, 500, 5000, 1e9]) {
    const p = rankProgress(xp);
    assert.ok(p.fraction >= 0 && p.fraction <= 1, `fraction ${p.fraction} at ${xp} XP`);
    assert.ok(p.name);
  }
});

test('a wrong answer is worth nothing', () => {
  assert.deepEqual(scoreAnswer({ correct: false, combo: 9 }),
    { xp: 0, denarii: 0, multiplier: 0 });
});

test('a longer streak is worth more, and the multiplier is capped', () => {
  const one = scoreAnswer({ correct: true, combo: 1 }).xp;
  const ten = scoreAnswer({ correct: true, combo: 10 }).xp;
  const huge = scoreAnswer({ correct: true, combo: 500 }).xp;
  assert.ok(ten > one);
  assert.equal(huge, scoreAnswer({ correct: true, combo: 20 }).xp,
    'the combo bonus stops growing, so a run cannot spiral');
});

test('a golden word is worth triple, and typing is worth more than tapping', () => {
  const plain = scoreAnswer({ correct: true, combo: 0 }).xp;
  assert.equal(scoreAnswer({ correct: true, combo: 0, golden: true }).xp, plain * 3);
  assert.ok(scoreAnswer({ correct: true, combo: 0, typed: true }).xp > plain);
});

// ------------------------------------------------------------------ streaks

test('playing on consecutive days builds a streak', () => {
  const s = { count: 0, best: 0, lastDay: null, freezes: 2 };
  const now = Date.parse('2026-03-10T12:00:00Z');
  touchStreak(s, now);
  assert.equal(s.count, 1);
  touchStreak(s, now + DAY);
  assert.equal(s.count, 2);
  assert.equal(s.best, 2);
});

test('playing twice in one day does not double count', () => {
  const s = { count: 0, best: 0, lastDay: null, freezes: 2 };
  const now = Date.parse('2026-03-10T09:00:00Z');
  touchStreak(s, now);
  touchStreak(s, now + 3600_000);
  assert.equal(s.count, 1);
});

test('a missed day spends a freeze rather than destroying the streak', () => {
  const s = { count: 30, best: 30, lastDay: dayKey(0), freezes: 2 };
  const now = Date.parse('2026-03-10T12:00:00Z');
  s.lastDay = dayKey(now);
  touchStreak(s, now + 3 * DAY);       // two days skipped
  assert.equal(s.count, 31, 'the streak survived');
  assert.equal(s.freezes, 1, 'and it cost a freeze');
});

test('with no freezes left the streak really does reset', () => {
  const now = Date.parse('2026-03-10T12:00:00Z');
  const s = { count: 30, best: 30, lastDay: dayKey(now), freezes: 0 };
  touchStreak(s, now + 3 * DAY);
  assert.equal(s.count, 1);
  assert.equal(s.best, 30, 'the best is still remembered');
});

// ------------------------------------------------------------------- quests

test('quests are stable for a day and change between days', () => {
  const a = questsFor('2026-03-10');
  const b = questsFor('2026-03-10');
  const c = questsFor('2026-03-11');
  assert.deepEqual(a.map((q) => q.id), b.map((q) => q.id), 'a reload keeps the same quests');
  assert.notDeepEqual(a.map((q) => q.id), c.map((q) => q.id));
  assert.equal(a.length, 3);
  assert.equal(new Set(a.map((q) => q.id)).size, 3, 'no quest is handed out twice');
});

test('a quest completes once and pays once', () => {
  const state = freshState();
  refreshQuests(state);
  state.quests.list = [{
    id: 't', text: 't', target: 2, kind: 'correct', reward: 50, progress: 0, done: false,
  }];
  assert.equal(advanceQuests(state, 'correct').length, 0);
  const done = advanceQuests(state, 'correct');
  assert.equal(done.length, 1);
  assert.equal(state.denarii, 50);
  advanceQuests(state, 'correct');
  assert.equal(state.denarii, 50, 'a finished quest does not pay again');
});

// -------------------------------------------------------------------- items

test('an item can only be bought when it is affordable', () => {
  const state = freshState();
  const item = ITEMS[0];
  state.denarii = item.cost - 1;
  assert.equal(buy(state, item.id), false);
  assert.equal(state.denarii, item.cost - 1, 'nothing was deducted');

  state.denarii = item.cost;
  const before = state.items[item.id];
  assert.equal(buy(state, item.id), true);
  assert.equal(state.denarii, 0);
  assert.equal(state.items[item.id], before + 1);
});

test('buying something that does not exist changes nothing', () => {
  const state = freshState();
  state.denarii = 9999;
  assert.equal(buy(state, 'nonsense'), false);
  assert.equal(state.denarii, 9999);
});

test('a chest always gives something', () => {
  const state = freshState();
  for (let i = 0; i < 200; i++) {
    const before = state.denarii + Object.values(state.items).reduce((a, b) => a + b, 0);
    const prize = openChest(state, () => i / 200);
    const after = state.denarii + Object.values(state.items).reduce((a, b) => a + b, 0);
    assert.ok(prize.text, 'the prize has something to show the player');
    assert.ok(after > before, 'the player is better off than before');
  }
});

test('a chest is earned every third run', () => {
  const state = freshState();
  const earned = [];
  for (let run = 1; run <= 9; run++) {
    state.stats.runs = run;
    if (maybeChest(state)) earned.push(run);
  }
  assert.deepEqual(earned, [3, 6, 9]);
});

// --------------------------------------------------------------- collection

test('the collection counts only fully mastered words', () => {
  const words = [
    { id: 'a', sem: 'Time' }, { id: 'b', sem: 'Time' }, { id: 'c', sem: 'War' },
  ];
  const card = (box) => ({ box, due: 0, last: 0, right: 0, wrong: 0, streak: 0 });
  const progress = {
    a: { en: card(5), la: card(5), seen: 1 },     // mastered
    b: { en: card(5), la: card(2), seen: 1 },     // only one direction
  };
  const panels = collectionState(words, progress);
  const time = panels.find((p) => p.name === 'Time');
  assert.equal(time.total, 2);
  assert.equal(time.lit, 1, 'one direction at the top box is not mastery');
  assert.equal(totalMastered(words, progress), 1);
});
