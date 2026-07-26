/**
 * The opening self-assessment.
 *
 * A new player should not be handed 997 unknown words and told to start at the
 * bottom. This sweeps the frequency range, asks which words are already known,
 * and sets a starting point.
 *
 * Two guards, because ninety seconds of self-report must not hand anyone the
 * game:
 *
 *   Claimed words enter at box 3, not box 5, so they still come back for
 *   confirmation and an over-claim corrects itself instead of vanishing.
 *
 *   No collection tile lights from here. Tiles need a real correct answer in a
 *   real mode, so the collection stays something earned.
 */

import { el, clear, icon, mount } from '../ui.js';
import * as sfx from '../audio.js';

const SAMPLE = 24;
const START_BOX = 3;

export function startWarmUp(ctx, onDone) {
  const { app, state, words } = ctx;

  // Sample evenly across the frequency range rather than from the top, so the
  // answer says something about the whole list rather than about easy words.
  const ordered = [...words].sort((a, b) => a.rank - b.rank);
  const step = Math.max(1, Math.floor(ordered.length / SAMPLE));
  const probes = [];
  for (let i = 0; i < ordered.length && probes.length < SAMPLE; i += step) {
    probes.push(ordered[i]);
  }

  let at = 0;
  let known = 0;
  const verdicts = [];

  const screen = el('div.screen.screen--full.warmup');
  clear(app).append(screen);

  function draw() {
    if (at >= probes.length) return finish();

    const word = probes[at];
    mount(clear(screen),
      el('div.warmup-head', {},
        el('button.icon-btn', {
          onclick: finish, 'aria-label': 'Stop',
        }, icon('close')),
        el('div.warmup-progress', {},
          el('i', { style: { width: `${(at / probes.length) * 100}%` } }))),

      el('div.warmup-body', {},
        el('div.warmup-kicker', {}, `${at + 1} of ${probes.length}`),
        el('div.warmup-word.lat', {}, word.display),
        el('div.warmup-ask', {}, 'Do you know what this means?')),

      el('div.warmup-actions', {},
        el('button.btn.btn--wide.btn--ghost', {
          onclick: () => answer(false),
        }, 'Not yet'),
        el('button.btn.btn--wide.btn--primary', {
          onclick: () => answer(true),
        }, 'I know it')),
    );
    return undefined;
  }

  function answer(yes) {
    sfx.tap();
    const word = probes[at];
    verdicts.push({ word, yes });
    if (yes) known += 1;
    at += 1;
    draw();
  }

  function finish() {
    // Everything at or above the hardest rank the player claimed is treated as
    // familiar, which is what makes this worth doing: it moves hundreds of
    // words, not just the two dozen actually shown.
    const claimed = verdicts.filter((v) => v.yes).map((v) => v.word.rank);
    const threshold = claimed.length ? Math.max(...claimed) : 0;
    const confident = new Set(verdicts.filter((v) => v.yes).map((v) => v.word.id));

    let moved = 0;
    for (const word of words) {
      const seen = confident.has(word.id);
      // A word easier than everything claimed is very likely known too, but is
      // trusted less than one the player actually confirmed.
      const inferred = threshold > 0 && word.rank <= threshold * 0.5;
      if (!seen && !inferred) continue;

      state.progress[word.id] = state.progress[word.id] || {
        en: blank(), la: blank(), seen: 0,
      };
      const box = seen ? START_BOX : Math.max(1, START_BOX - 1);
      state.progress[word.id].en.box = Math.max(state.progress[word.id].en.box, box);
      state.progress[word.id].en.due = Date.now();
      moved += 1;
    }

    ctx.save();
    onDone({ known: moved, sampled: probes.length, claimed: known });
  }

  draw();
}

function blank() {
  return { box: 0, due: 0, last: 0, right: 0, wrong: 0, streak: 0 };
}
