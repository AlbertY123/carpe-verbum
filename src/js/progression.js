/**
 * Ranks, XP, currency, streaks, quests and the collection.
 *
 * The rank ladder follows the Roman career, in English, because the navigation
 * of an app should be readable at a glance rather than decorative. The Latin
 * belongs in the vocabulary, which is the point of the thing.
 */

import { isMastered, mastery } from './srs.js';

/** Twenty ranks. The XP cost of each grows, but never enough to stall. */
export const RANKS = [
  'Newcomer', 'Servant', 'Freedman', 'Citizen', 'Recruit',
  'Legionary', 'Standard Bearer', 'Optio', 'Centurion', 'Camp Prefect',
  'Tribune', 'Quaestor', 'Aedile', 'Praetor', 'Legate',
  'Governor', 'Senator', 'Consul', 'Censor', 'Imperator',
];

/** XP needed to reach each rank. Early ranks come fast, to build momentum. */
export const RANK_XP = RANKS.map((_, i) => Math.round(60 * i ** 1.85));

export function rankFor(xp) {
  let r = 0;
  for (let i = 0; i < RANK_XP.length; i++) if (xp >= RANK_XP[i]) r = i;
  return r;
}

export function rankProgress(xp) {
  const r = rankFor(xp);
  const from = RANK_XP[r];
  const to = RANK_XP[r + 1] ?? from + 1;
  return {
    rank: r,
    name: RANKS[r],
    next: RANKS[r + 1] || null,
    into: xp - from,
    needed: to - from,
    fraction: Math.min(1, (xp - from) / (to - from)),
  };
}

// ------------------------------------------------------------------ scoring

/** Base XP for one answer, before combo and speed. */
const BASE_XP = 10;

/**
 * Score a single answer.
 *
 * Combo is the main lever, because a rising multiplier that a mistake resets is
 * what makes a player want the next question. Speed matters less, so that being
 * thoughtful is never actively punished.
 */
export function scoreAnswer({ correct, combo = 0, msLeft = 0, msTotal = 1, golden = false, typed = false }) {
  if (!correct) return { xp: 0, denarii: 0, multiplier: 0 };

  const comboMult = 1 + Math.min(combo, 20) * 0.15;         // caps at 4x
  const speed = msTotal > 0 ? Math.max(0, msLeft / msTotal) : 0;
  const speedMult = 1 + speed * 0.5;                         // up to 1.5x
  const goldMult = golden ? 3 : 1;
  const typedMult = typed ? 1.4 : 1;                         // harder, worth more

  const multiplier = comboMult * speedMult * goldMult * typedMult;
  const xp = Math.round(BASE_XP * multiplier);
  return { xp, denarii: Math.max(1, Math.round(xp / 4)), multiplier };
}

/** One question in ten is worth triple, announced before it is answered. */
export function isGolden(rng = Math.random) {
  return rng() < 0.1;
}

// ------------------------------------------------------------------ streaks

const dayKey = (ts = Date.now()) => {
  const d = new Date(ts);
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
};

export { dayKey };

/**
 * Update the daily streak.
 *
 * A missed day spends a freeze rather than destroying the streak outright.
 * Losing months of work to one busy Tuesday makes people quit, and the streak
 * is supposed to bring them back, not punish them.
 */
export function touchStreak(streak, now = Date.now()) {
  const today = dayKey(now);
  if (streak.lastDay === today) return streak;

  const yesterday = dayKey(now - 86_400_000);
  if (streak.lastDay === yesterday || streak.lastDay === null) {
    streak.count += 1;
  } else if (streak.freezes > 0) {
    streak.freezes -= 1;
    streak.count += 1;
    streak.usedFreeze = true;
  } else {
    streak.count = 1;
  }
  streak.lastDay = today;
  streak.best = Math.max(streak.best || 0, streak.count);
  return streak;
}

// ------------------------------------------------------------------- quests

const QUEST_POOL = [
  { id: 'combo15', text: 'Reach a streak of 15 in one run', target: 15, kind: 'combo', reward: 60 },
  { id: 'answer40', text: 'Answer 40 questions', target: 40, kind: 'answers', reward: 50 },
  { id: 'correct30', text: 'Get 30 answers right', target: 30, kind: 'correct', reward: 55 },
  { id: 'verbs20', text: 'Clear 20 verbs', target: 20, kind: 'pos:verb', reward: 55 },
  { id: 'nouns20', text: 'Clear 20 nouns', target: 20, kind: 'pos:noun', reward: 55 },
  { id: 'runs3', text: 'Finish 3 runs', target: 3, kind: 'runs', reward: 45 },
  { id: 'master5', text: 'Master 5 new words', target: 5, kind: 'mastered', reward: 80 },
  { id: 'perfect', text: 'Finish a run with no mistakes', target: 1, kind: 'perfect', reward: 90 },
  { id: 'sentence5', text: 'Translate 5 sentences', target: 5, kind: 'sentences', reward: 70 },
];

/** Three quests a day, chosen deterministically so they survive a reload. */
export function questsFor(day, count = 3) {
  let seed = 0;
  for (let i = 0; i < day.length; i++) seed = (seed * 31 + day.charCodeAt(i)) >>> 0;
  const pool = [...QUEST_POOL];
  const out = [];
  for (let i = 0; i < count && pool.length; i++) {
    seed = (seed * 1103515245 + 12345) >>> 0;
    const [q] = pool.splice(seed % pool.length, 1);
    out.push({ ...q, progress: 0, done: false });
  }
  return out;
}

export function refreshQuests(state, now = Date.now()) {
  const today = dayKey(now);
  if (state.quests.day !== today) {
    state.quests = { day: today, list: questsFor(today) };
  }
  return state.quests;
}

/** Advance any quest matching `kind`. Returns quests completed by this event. */
export function advanceQuests(state, kind, amount = 1) {
  const finished = [];
  for (const q of state.quests.list || []) {
    if (q.done || q.kind !== kind) continue;
    q.progress = Math.min(q.target, q.progress + amount);
    if (q.progress >= q.target) {
      q.done = true;
      state.denarii += q.reward;
      finished.push(q);
    }
  }
  return finished;
}

// ------------------------------------------------------------------- items

/**
 * Things to spend denarii on.
 *
 * A currency with nothing to buy is just a number going up. These cost enough
 * to be a real decision and are capped per run, so a stocked player still has
 * to answer the questions.
 */
export const ITEMS = [
  { id: 'halve',  name: 'Halve it',   blurb: 'Removes two wrong answers.',        cost: 90 },
  { id: 'time',   name: 'Extra time', blurb: 'Adds ten seconds to a timed run.',  cost: 120 },
  { id: 'shield', name: 'Shield',     blurb: 'Survive one miss with your streak intact.', cost: 150 },
  { id: 'skip',   name: 'Skip',       blurb: 'Pass on a word without losing anything.',   cost: 70 },
];

export function buy(state, id) {
  const item = ITEMS.find((i) => i.id === id);
  if (!item || state.denarii < item.cost) return false;
  state.denarii -= item.cost;
  state.items[id] = (state.items[id] || 0) + 1;
  return true;
}

/**
 * What a chest holds.
 *
 * Deliberately variable. A known reward is a transaction; an unknown one is
 * worth opening, and that is the whole reason chests exist.
 */
export function openChest(state, rng = Math.random) {
  const roll = rng();
  if (roll < 0.42) {
    const coins = 60 + Math.floor(rng() * 140);
    state.denarii += coins;
    return { kind: 'denarii', amount: coins, text: `${coins} denarii` };
  }
  if (roll < 0.92) {
    const item = ITEMS[Math.floor(rng() * ITEMS.length)];
    state.items[item.id] = (state.items[item.id] || 0) + 1;
    return { kind: 'item', id: item.id, text: item.name };
  }
  const coins = 300 + Math.floor(rng() * 200);
  state.denarii += coins;
  return { kind: 'jackpot', amount: coins, text: `${coins} denarii` };
}

/** A chest every third run, so they arrive often enough to matter. */
export function maybeChest(state) {
  if (state.stats.runs > 0 && state.stats.runs % 3 === 0) {
    state.chests = (state.chests || 0) + 1;
    return true;
  }
  return false;
}

// ---------------------------------------------------------------- collection

/**
 * The collection is the 38 semantic groups the vocabulary already carries, so
 * a panel fills as a real consequence of learning rather than as a parallel
 * grind. Tiles light only on a genuine correct answer in a mode, never from
 * the opening self-assessment, which is why this reads mastery rather than
 * being incremented directly.
 */
export function collectionState(words, progress) {
  const panels = new Map();
  for (const w of words) {
    if (!panels.has(w.sem)) panels.set(w.sem, { name: w.sem, total: 0, lit: 0, partial: 0 });
    const panel = panels.get(w.sem);
    panel.total += 1;
    const state = progress[w.id];
    if (!state) continue;
    if (isMastered(state)) panel.lit += 1;
    else panel.partial += mastery(state);
  }
  return [...panels.values()].sort((a, b) => {
    const ra = a.lit / a.total;
    const rb = b.lit / b.total;
    return rb - ra || a.name.localeCompare(b.name);
  });
}

export function totalMastered(words, progress) {
  return words.reduce((n, w) => n + (progress[w.id] && isMastered(progress[w.id]) ? 1 : 0), 0);
}
