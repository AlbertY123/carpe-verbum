/**
 * Match: tap a Latin word, then tap its meaning.
 *
 * No timer and no lives, so it works as a warm up or as something to do when
 * a sixty second scramble is not wanted. Being untimed also makes it the
 * gentlest place for a new word to appear for the second time.
 */

import { el, clear, icon, mount, shake } from '../ui.js';
import { buildQueue, schedule } from '../srs.js';
import { scoreAnswer, advanceQuests } from '../progression.js';
import * as sfx from '../audio.js';

const PAIRS = 6;
const ROUNDS = 4;

export function startMatch(ctx, onEnd) {
  const { app, state, words } = ctx;

  const run = {
    name: 'Match',
    answers: 0, correct: 0, xp: 0, denarii: 0,
    combo: 0, bestCombo: 0, mastered: 0, perfect: true, finished: false,
  };

  let round = 0;
  let selected = null;
  let solved = 0;
  let current = [];

  const screen = el('div.screen.screen--full.match');
  clear(app).append(screen);

  function deal() {
    const queue = buildQueue(words, state.progress, { size: PAIRS, newLimit: 1 });
    if (!queue.length) return finish();

    // One card per word: a grid with the same word twice is unsolvable.
    const seen = new Set();
    current = [];
    for (const item of queue) {
      if (seen.has(item.word.id)) continue;
      seen.add(item.word.id);
      current.push(item.word);
      if (current.length >= PAIRS) break;
    }
    if (current.length < 3) return finish();

    solved = 0;
    selected = null;
    draw();
    return undefined;
  }

  function draw() {
    const latin = shuffle(current.map((w) => ({ w, side: 'la' })));
    const english = shuffle(current.map((w) => ({ w, side: 'en' })));

    mount(clear(screen),
      el('div.run-head', {},
        el('button.icon-btn', { onclick: finish, 'aria-label': 'End' }, icon('close')),
        el('div.run-title', {}, `Round ${round + 1} of ${ROUNDS}`),
        el('div.run-score', {}, el('div.run-xp', {}, String(run.xp)))),
      el('div.match-grid', {},
        el('div.match-col', {}, ...latin.map(tile)),
        el('div.match-col', {}, ...english.map(tile))),
    );
  }

  function tile({ w, side }) {
    const label = side === 'la' ? w.lemma : (w.en[0] || w.lemma);
    const node = el(`button.tile${side === 'la' ? '.lat' : ''}`, {
      dataset: { id: w.id, side },
    }, label);
    node.addEventListener('click', () => pick(node, w, side));
    return node;
  }

  function pick(node, word, side) {
    if (node.classList.contains('tile--done')) return;
    sfx.tap();

    if (!selected) {
      clearSelection();
      selected = { node, word, side };
      node.classList.add('tile--sel');
      return;
    }
    if (selected.node === node) {
      clearSelection();
      selected = null;
      return;
    }
    if (selected.side === side) {
      clearSelection();
      selected = { node, word, side };
      node.classList.add('tile--sel');
      return;
    }

    const right = selected.word.id === word.id;
    run.answers += 1;
    const cardState = state.progress[word.id] || fresh(state, word.id);
    const card = cardState.en;
    const wasMastered = card.box >= 5;

    if (right) {
      run.correct += 1;
      run.combo += 1;
      run.bestCombo = Math.max(run.bestCombo, run.combo);
      const { xp, denarii } = scoreAnswer({ correct: true, combo: run.combo });
      run.xp += xp;
      run.denarii += denarii;
      schedule(card, true);
      if (!wasMastered && card.box >= 5) run.mastered += 1;

      node.classList.add('tile--done');
      selected.node.classList.add('tile--done');
      sfx.correct(run.combo);
      advanceQuests(state, 'correct');
      advanceQuests(state, `pos:${word.pos}`);
      solved += 1;
      selected = null;
      if (solved >= current.length) {
        round += 1;
        setTimeout(() => (round >= ROUNDS ? finish() : deal()), 420);
      }
    } else {
      run.combo = 0;
      run.perfect = false;
      schedule(card, false);
      shake(node);
      sfx.wrong();
      node.classList.add('tile--miss');
      const missed = node;
      setTimeout(() => missed.classList.remove('tile--miss'), 420);
      clearSelection();
      selected = null;
    }
    advanceQuests(state, 'answers');
    ctx.save();
  }

  function clearSelection() {
    for (const node of screen.querySelectorAll('.tile--sel')) {
      node.classList.remove('tile--sel');
    }
  }

  function finish() {
    if (run.finished) return;
    run.finished = true;
    onEnd(run, 'cleared');
  }

  deal();
  return run;
}

function fresh(state, id) {
  state.progress[id] = {
    en: { box: 0, due: 0, last: 0, right: 0, wrong: 0, streak: 0 },
    la: { box: 0, due: 0, last: 0, right: 0, wrong: 0, streak: 0 },
    seen: 0,
  };
  return state.progress[id];
}

function shuffle(list) {
  const out = [...list];
  for (let i = out.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [out[i], out[j]] = [out[j], out[i]];
  }
  return out;
}
