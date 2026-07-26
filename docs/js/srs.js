/**
 * Spaced repetition scheduling.
 *
 * A Leitner ladder is the source of truth for what the player knows. Every game
 * mode draws its questions from here rather than picking at random, so playing
 * for fun and studying properly are the same activity.
 *
 * Two directions are tracked separately for every word, because recognising
 * facio -> "do" is a different skill from producing "do" -> facio, and the
 * second is reliably harder. Directions are named for what the ANSWER is:
 *
 *   'en'  Latin prompt, English answer   (recognition)
 *   'la'  English prompt, Latin answer   (production)
 */

/** Days until a card in each box comes back. Box 0 means never seen. */
export const INTERVALS = [0, 0, 1, 3, 7, 16];
export const MAX_BOX = 5;
const DAY = 86_400_000;

/**
 * How far a card falls when the player gets it wrong.
 *
 * An earlier trainer reset a lapsed card all the way to box 1, throwing away
 * sixteen days of interval for one slip. Under a sixty second timer that
 * punishes the format rather than the learner, so a miss drops two boxes.
 */
const DEMOTE_BY = 2;

/**
 * The recognition box at which production unlocks for the same word.
 *
 * Being shown a word once is not enough to be asked to produce it from English,
 * which would be a guess rather than a question. Two correct recognitions is.
 */
const PRODUCE_AT = 2;

export const DIRECTIONS = ['en', 'la'];

export function newCard() {
  return { box: 0, due: 0, last: 0, right: 0, wrong: 0, streak: 0 };
}

export function newWordState() {
  return { en: newCard(), la: newCard(), seen: 0 };
}

/** Move a card after an answer. Returns the same object, mutated. */
export function schedule(card, correct, now = Date.now()) {
  if (correct) {
    card.box = Math.min((card.box || 0) + 1, MAX_BOX);
    card.right += 1;
    card.streak += 1;
  } else {
    card.box = Math.max(1, (card.box || 1) - DEMOTE_BY);
    card.wrong += 1;
    card.streak = 0;
  }
  card.last = now;
  card.due = now + INTERVALS[card.box] * DAY;
  return card;
}

export function isDue(card, now = Date.now()) {
  return card.box >= 1 && card.due <= now;
}

/** A word counts as mastered only when BOTH directions are at the top box. */
export function isMastered(state) {
  return state.en.box >= MAX_BOX && state.la.box >= MAX_BOX;
}

/** 0 to 1, how far through the ladder a word is across both directions. */
export function mastery(state) {
  return (state.en.box + state.la.box) / (MAX_BOX * 2);
}

/**
 * Build the queue of cards for a run.
 *
 * Due cards come first, hardest and most overdue at the front, then near-due
 * cards to pad a thin queue, then a capped number of new words in introduction
 * order. The queue is always filled to `size` if there is any material at all,
 * because a game mode that runs out of questions mid-run feels broken.
 *
 * @param {object[]} words     every word, each with an `order` field
 * @param {object}   progress  wordId -> word state
 * @param {object}   opts
 */
export function buildQueue(words, progress, opts = {}) {
  const {
    size = 20,
    newLimit = 4,
    now = Date.now(),
    directions = DIRECTIONS,
    filter = null,
  } = opts;

  const pool = filter ? words.filter(filter) : words;
  const due = [];
  const soon = [];
  const fresh = [];      // words never met at all
  const unlocked = [];   // words known well enough to start producing

  for (const word of pool) {
    const state = progress[word.id];
    if (!state) {
      fresh.push({ word, dir: 'en', isNew: true });
      continue;
    }
    for (const dir of directions) {
      const card = state[dir];
      if (card.box === 0) {
        if (dir === 'en') {
          fresh.push({ word, dir: 'en', isNew: true });
        } else if (state.en.box >= PRODUCE_AT) {
          // Production opens once recognition is established. Without this the
          // 'la' ladder never starts, so isMastered can never become true, no
          // collection tile ever lights, and the mastery quest is unwinnable.
          unlocked.push({ word, dir: 'la', isNew: true });
        }
        continue;
      }
      if (isDue(card, now)) {
        due.push({ word, dir, box: card.box, over: now - card.due });
      } else {
        soon.push({ word, dir, box: card.box, until: card.due - now });
      }
    }
  }

  // Lowest box first, because those are the words being forgotten, then most
  // overdue first within a box.
  due.sort((a, b) => a.box - b.box || b.over - a.over);
  soon.sort((a, b) => a.until - b.until);
  fresh.sort((a, b) => (a.word.order ?? 0) - (b.word.order ?? 0));

  const queue = due.slice(0, size);

  // Production cards for words already known count as review rather than as
  // new material, so they are not charged against the new-word budget: they
  // are the same vocabulary being asked a second way.
  unlocked.sort((a, b) => (a.word.order ?? 0) - (b.word.order ?? 0));
  for (const item of unlocked) {
    if (queue.length >= size) break;
    queue.push(item);
  }

  // Genuinely new words are introduced in the recognition direction only, and
  // capped, so a run never turns into a wall of unfamiliar material.
  const newcomers = [];
  const seenNew = new Set();
  for (const item of fresh) {
    if (seenNew.has(item.word.id)) continue;
    seenNew.add(item.word.id);
    newcomers.push({ word: item.word, dir: 'en', isNew: true });
    if (newcomers.length >= newLimit) break;
  }
  queue.push(...newcomers);

  for (const item of soon) {
    if (queue.length >= size) break;
    queue.push(item);
  }

  return interleave(queue, size);
}

/**
 * Spread new words through the queue instead of stacking them at the front.
 *
 * A run that opens with four unknown words in a row feels like a wall, and a
 * run that ends with them feels like a punishment for doing well.
 */
function interleave(queue, size) {
  const news = queue.filter((q) => q.isNew);
  const rest = queue.filter((q) => !q.isNew);
  if (!news.length) return rest.slice(0, size);

  const out = rest.slice(0, Math.max(0, size - news.length));
  const gap = Math.max(1, Math.floor(out.length / (news.length + 1)));
  news.forEach((item, i) => {
    const at = Math.min(out.length, gap * (i + 1) + i);
    out.splice(at, 0, item);
  });
  return out.slice(0, size);
}

/**
 * Put a missed card back into the current run, a few questions later.
 *
 * Capped at two reappearances per card so a run with a bad patch still ends.
 * Carried over from an earlier trainer, where it worked well.
 */
export function requeue(queue, position, item, counts) {
  const key = `${item.word.id}|${item.dir}`;
  const seen = counts.get(key) || 0;
  if (seen >= 2) return queue;
  counts.set(key, seen + 1);

  const at = Math.min(queue.length, position + 3 + Math.floor(Math.random() * 3));
  queue.splice(at, 0, { ...item, isNew: false, isRepeat: true });
  return queue;
}
