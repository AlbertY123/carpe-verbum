/**
 * Translate: read a Latin sentence, build the English by tapping word tiles.
 *
 * Tapping rather than dragging, because dragging on a phone fights the browser
 * for the scroll gesture and loses. Duolingo taps for the same reason.
 *
 * A sentence appears only once every word in it is already known, so reading
 * feels like something unlocked rather than a wall walked into. The bank
 * records the exact words each sentence needs, so that gate is exact.
 */

import { el, clear, icon, mount, shake, toast } from '../ui.js';
import { schedule } from '../srs.js';
import { scoreAnswer, advanceQuests } from '../progression.js';
import * as sfx from '../audio.js';

/** A word counts as known for reading once it is past the first box. */
const KNOWN_BOX = 2;

/** How many sentences make a round. */
const ROUND = 6;

/** Extra tiles thrown in so the puzzle cannot be solved by elimination. */
const DISTRACTORS = ['quickly', 'never', 'again', 'always', 'today', 'often',
  'here', 'away', 'soon', 'nearly'];

export function startTranslate(ctx, sentences, onEnd) {
  const { app, state, words } = ctx;
  const byId = new Map(words.map((w) => [w.id, w]));

  const known = new Set(
    Object.entries(state.progress)
      .filter(([, s]) => s.en.box >= KNOWN_BOX)
      .map(([id]) => id),
  );

  const level = grammarLevel(state);
  const available = sentences.filter(
    (s) => s.level <= level && s.lemmas.every((id) => known.has(id)),
  );

  if (available.length < 1) {
    const need = shortfall(sentences, known, level);
    mount(clear(app), el('div.screen.pad', {},
      el('div.topbar', {},
        el('button.icon-btn', { onclick: onEnd, 'aria-label': 'Back' }, icon('back')),
        el('h1', {}, 'Translate')),
      el('div.card', {},
        el('h2', {}, 'Not yet'),
        el('p', {},
          'Sentences appear once you know every word in them, so nothing here ',
          'is ever a guess. Keep playing and they will start unlocking.'),
        need
          ? el('p', {}, `The nearest sentence needs ${need} more ${need === 1 ? 'word' : 'words'}.`)
          : null,
        el('button.btn.btn--primary.btn--wide', { onclick: onEnd }, 'Back'))));
    return null;
  }

  const queue = shuffle(available).slice(0, ROUND);
  const run = {
    name: 'Translate',
    answers: 0, correct: 0, xp: 0, denarii: 0,
    combo: 0, bestCombo: 0, mastered: 0, perfect: true, finished: false,
  };

  let at = 0;
  let built = [];
  let checked = false;

  const screen = el('div.screen.screen--full.translate');
  clear(app).append(screen);

  function draw() {
    if (at >= queue.length) return finish();
    const sentence = queue[at];
    built = [];
    checked = false;

    const tiles = shuffle([
      ...sentence.en.map((word, i) => ({ word, key: `w${i}` })),
      ...pickDistractors(sentence.en).map((word, i) => ({ word, key: `d${i}` })),
    ]);

    const slot = el('div.tr-slot', { 'aria-label': 'Your translation' });
    const bank = el('div.tr-bank');
    const feedback = el('div.tr-feedback');
    const checkBtn = el('button.btn.btn--primary.btn--wide', {
      onclick: () => check(sentence, slot, bank, feedback, checkBtn),
    }, 'Check');
    checkBtn.disabled = true;

    function refresh() {
      clear(slot);
      built.forEach((tile, i) => {
        slot.append(el('button.tr-tile.tr-tile--placed', {
          onclick: () => {
            if (checked) return;
            built.splice(i, 1);
            sfx.tap();
            refresh();
          },
        }, tile.word));
      });
      for (const node of bank.querySelectorAll('.tr-tile')) {
        const used = built.some((t) => t.key === node.dataset.key);
        node.classList.toggle('tr-tile--used', used);
        node.disabled = used;
      }
      checkBtn.disabled = built.length === 0;
    }

    clear(bank);
    for (const tile of tiles) {
      bank.append(el('button.tr-tile', {
        dataset: { key: tile.key },
        onclick: () => {
          if (checked) return;
          built.push(tile);
          sfx.tap();
          refresh();
        },
      }, tile.word));
    }

    mount(clear(screen),
      el('div.run-head', {},
        el('button.icon-btn', { onclick: finish, 'aria-label': 'End' }, icon('close')),
        el('div.run-title', {}, `${at + 1} of ${queue.length}`),
        el('div.run-score', {}, el('div.run-xp', {}, String(run.xp)))),

      el('div.tr-body', {},
        el('div.tr-kicker', {}, 'Translate this'),
        el('div.tr-latin.lat', {},
          ...sentence.la.map((word) => el('button.tr-word', {
            onclick: () => explain(word, sentence, feedback),
          }, word))),
        el('div.tr-note', {}, sentence.note),
        slot,
        feedback,
        bank),

      el('div.tr-actions', {}, checkBtn),
    );
    refresh();
    return undefined;
  }

  function check(sentence, slot, bank, feedback, button) {
    if (checked) return;
    checked = true;
    run.answers += 1;

    const given = built.map((t) => t.word).join(' ').toLowerCase();
    const want = sentence.en.join(' ').toLowerCase();
    const right = given === want;

    // Every word in the sentence moves in the scheduler, because reading it is
    // a genuine test of each one.
    for (const id of sentence.lemmas) {
      const card = state.progress[id]?.en;
      if (card) schedule(card, right);
    }

    if (right) {
      run.correct += 1;
      run.combo += 1;
      run.bestCombo = Math.max(run.bestCombo, run.combo);
      const { xp, denarii } = scoreAnswer({ correct: true, combo: run.combo });
      // Reading a whole sentence is worth more than one word.
      run.xp += xp * 2;
      run.denarii += denarii * 2;
      slot.classList.add('tr-slot--right');
      sfx.correct(run.combo);
      mount(clear(feedback), el('div.tr-ok', {}, 'Correct'));
      advanceQuests(state, 'sentences');
    } else {
      run.combo = 0;
      run.perfect = false;
      slot.classList.add('tr-slot--wrong');
      shake(slot);
      sfx.wrong();
      mount(clear(feedback),
        el('div.tr-bad', {}, want.charAt(0).toUpperCase() + want.slice(1)),
        el('div.tr-tip', {}, 'Tap any Latin word above to see what it means.'));
    }

    button.textContent = at === queue.length - 1 ? 'Finish' : 'Next';
    button.disabled = false;
    button.onclick = () => { at += 1; draw(); };
    ctx.save();
  }

  /** Tapping a Latin word shows its dictionary entry, so a miss teaches. */
  function explain(surface, sentence, feedback) {
    const bare = surface.toLowerCase();
    const match = sentence.lemmas
      .map((id) => byId.get(id))
      .filter(Boolean)
      .find((w) => sharesStem(w.lemma, bare));
    sfx.tap();
    if (!match) {
      mount(clear(feedback), el('div.tr-gloss', {},
        el('b.lat', {}, surface),
        el('span', {}, ' is a small word holding the sentence together.')));
      return;
    }
    mount(clear(feedback), el('div.tr-gloss', {},
      el('b.lat', {}, match.display),
      el('span', {}, ` ${match.en.join(', ')}`)));
  }

  function finish() {
    if (run.finished) return;
    run.finished = true;
    onEnd(run, 'cleared');
  }

  draw();
  return run;
}

/**
 * How much grammar the player has met, which gates which sentences appear.
 *
 * Tied to how many words are known rather than to rank, because grammar only
 * becomes readable once there is vocabulary to read it with.
 */
export function grammarLevel(state) {
  const known = Object.values(state.progress).filter((s) => s.en.box >= KNOWN_BOX).length;
  if (known >= 260) return 5;
  if (known >= 170) return 4;
  if (known >= 100) return 3;
  if (known >= 50) return 2;
  return 1;
}

/** How many more words the easiest locked sentence needs. */
function shortfall(sentences, known, level) {
  let best = Infinity;
  for (const s of sentences) {
    if (s.level > level) continue;
    const missing = s.lemmas.filter((id) => !known.has(id)).length;
    if (missing > 0 && missing < best) best = missing;
  }
  return Number.isFinite(best) ? best : 0;
}

function pickDistractors(answer) {
  const taken = new Set(answer.map((w) => w.toLowerCase()));
  const pool = DISTRACTORS.filter((w) => !taken.has(w));
  return shuffle(pool).slice(0, answer.length > 5 ? 3 : 2);
}

/** True when two Latin words plausibly come from the same lemma. */
function sharesStem(lemma, surface) {
  const strip = (s) => s.normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase();
  const a = strip(lemma);
  const b = strip(surface);
  const n = Math.min(a.length, b.length, 4);
  return n >= 3 && a.slice(0, n) === b.slice(0, n);
}

function shuffle(list) {
  const out = [...list];
  for (let i = out.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [out[i], out[j]] = [out[j], out[i]];
  }
  return out;
}
