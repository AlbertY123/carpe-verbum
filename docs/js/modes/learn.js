/**
 * Learn: meet new words without being scored.
 *
 * Deliberately plain. Everything else in the app is a game, and a player who
 * has just hit a wall of unfamiliar words needs somewhere quiet to actually
 * read them. Nothing here is timed and nothing can be got wrong.
 *
 * New words are taken in introduction order, which is frequency led, so the
 * words that do the most work in real Latin arrive first.
 */

import { el, clear, icon, mount } from '../ui.js';
import * as sfx from '../audio.js';

const BATCH = 8;

export function startLearn(ctx, onDone) {
  const { app, state, words } = ctx;

  const unseen = words
    .filter((w) => !state.progress[w.id] || state.progress[w.id].en.box === 0)
    .sort((a, b) => (a.order ?? 0) - (b.order ?? 0))
    .slice(0, BATCH);

  if (!unseen.length) {
    mount(clear(app), el('div.screen.pad', {},
      el('div.topbar', {}, el('h1', {}, 'Learn')),
      el('div.card', {},
        el('p', {}, 'Every word in the list has been introduced. ',
          'Play a round to keep them fresh.'),
        el('button.btn.btn--primary.btn--wide', { onclick: onDone }, 'Back'))));
    return;
  }

  let at = 0;
  const screen = el('div.screen.screen--full.learn');
  clear(app).append(screen);

  function draw() {
    if (at >= unseen.length) return onDone();
    const word = unseen[at];

    mount(clear(screen),
      el('div.run-head', {},
        el('button.icon-btn', { onclick: onDone, 'aria-label': 'Back' }, icon('close')),
        el('div.run-title', {}, `${at + 1} of ${unseen.length}`)),

      el('div.learn-card', {},
        el('div.learn-pos', {}, word.posLabel),
        el('div.learn-word.lat', {}, word.display),
        el('div.learn-en', {}, word.en.join(', ')),
        word.hints?.length
          ? el('div.learn-hint', {}, word.hints.join(' · ')) : null,
        word.hook
          ? el('div.learn-hook', {},
            el('span', {}, 'English from it: '), el('b', {}, word.hook))
          : null,
        el('div.learn-sem', {}, word.sem)),

      el('div.learn-actions', {},
        el('button.btn.btn--primary.btn--wide', {
          onclick: () => {
            sfx.tap();
            // Seeing a word is not knowing it, so it enters the ladder at box 1
            // and comes straight back in the next run.
            state.progress[word.id] = state.progress[word.id] || {
              en: blank(), la: blank(), seen: 0,
            };
            const card = state.progress[word.id].en;
            if (card.box === 0) { card.box = 1; card.due = Date.now(); }
            state.progress[word.id].seen += 1;
            ctx.save();
            at += 1;
            draw();
          },
        }, at === unseen.length - 1 ? 'Finish' : 'Next')),
    );
    return undefined;
  }

  draw();
}

function blank() {
  return { box: 0, due: 0, last: 0, right: 0, wrong: 0, streak: 0 };
}
