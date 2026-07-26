/**
 * Boss fights.
 *
 * A beast with a health bar. Every correct answer wounds it, every miss wounds
 * you. Beating one is a milestone rather than a grind.
 *
 * The questions come from the words you are WORST at, not from random ones.
 * That is the point: the drama gets pointed at the material that needs the
 * work, so the most memorable fight of the week is over the words you keep
 * forgetting.
 */

import { el, clear, icon, mount, floatText, shake, confetti, toast } from '../ui.js';
import { buildOptions } from '../distractors.js';
import { schedule } from '../srs.js';
import { scoreAnswer, advanceQuests } from '../progression.js';
import * as sfx from '../audio.js';

/** Each beast is unlocked by rank, so they arrive as milestones. */
export const BEASTS = [
  { id: 'lupa',     name: 'The She-Wolf',  face: '🐺', hp: 8,  rank: 0,  reward: 120 },
  { id: 'aquila',   name: 'The Eagle',     face: '🦅', hp: 10, rank: 3,  reward: 180 },
  { id: 'serpens',  name: 'The Serpent',   face: '🐍', hp: 12, rank: 5,  reward: 240 },
  { id: 'aper',     name: 'The Great Boar', face: '🐗', hp: 14, rank: 7,  reward: 300 },
  { id: 'leo',      name: 'The Lion',      face: '🦁', hp: 16, rank: 9,  reward: 380 },
  { id: 'taurus',   name: 'The Minotaur',  face: '🐂', hp: 18, rank: 11, reward: 460 },
  { id: 'cerberus', name: 'Cerberus',      face: '🐕', hp: 22, rank: 14, reward: 600 },
  { id: 'draco',    name: 'The Dragon',    face: '🐉', hp: 26, rank: 17, reward: 800 },
];

/** Beasts available at the player's rank, with the beaten ones marked. */
export function beastsFor(state, rank) {
  const beaten = new Set(state.trophies || []);
  return BEASTS.map((b) => ({
    ...b,
    unlocked: rank >= b.rank,
    beaten: beaten.has(b.id),
  }));
}

/** The words the player is worst at, which is what a boss should test. */
function weakest(words, progress, count) {
  const scored = [];
  for (const word of words) {
    const state = progress[word.id];
    if (!state || state.en.box === 0) continue;
    const card = state.en;
    const misses = card.wrong || 0;
    if (misses === 0 && card.box >= 4) continue;      // already solid
    scored.push({ word, pain: misses * 3 + (5 - card.box) });
  }
  scored.sort((a, b) => b.pain - a.pain);
  const picked = scored.slice(0, count).map((s) => s.word);
  if (picked.length >= 4) return picked;
  // A new player has no weak words yet, so fall back to whatever they have met.
  const seen = words.filter((w) => progress[w.id]);
  return (picked.length ? picked : seen).slice(0, Math.max(count, 6));
}

export function startBoss(ctx, beast, onEnd) {
  const { app, state, words, index } = ctx;

  const pool = weakest(words, state.progress, beast.hp + 8);
  if (pool.length < 4) {
    toast('Play a few rounds first, then come back for this.');
    onEnd(null);
    return null;
  }

  const run = {
    name: 'Boss', beast: beast.id,
    answers: 0, correct: 0, xp: 0, denarii: 0,
    combo: 0, bestCombo: 0, mastered: 0, perfect: true, finished: false,
  };

  let bossHp = beast.hp;
  let playerHp = 3;
  let at = 0;
  let locked = false;
  let controller = null;

  const screen = el('div.screen.screen--full.run');
  clear(app).append(screen);

  function draw() {
    if (run.finished) return;
    if (bossHp <= 0) return win();
    if (playerHp <= 0) return lose();

    controller?.abort();
    controller = new AbortController();
    locked = false;

    const word = pool[at % pool.length];
    at += 1;
    const options = buildOptions(word, index, { count: 3, direction: 'en' });
    const face = el('div.boss-face', {}, beast.face);

    mount(clear(screen),
      el('div.run-head', {},
        el('button.icon-btn', {
          onclick: () => quit(), 'aria-label': 'End this run',
        }, icon('close')),
        el('div.run-title', {}, beast.name),
        el('div.run-score', {},
          el('div.run-xp', {}, String(run.xp)),
          el('div.run-lives', {},
            ...Array.from({ length: 3 }, (_, i) => el(
              `span.life${i < playerHp ? '' : '.spent'}`, {}, '♥'))))),

      el('div.boss-bar', {},
        el('div.boss-top', {},
          el('span.boss-name', {}, beast.name),
          el('span.boss-hp', {}, `${Math.max(0, bossHp)} / ${beast.hp}`)),
        el('div.boss-track', {},
          el('i', { style: { width: `${Math.max(0, bossHp / beast.hp) * 100}%` } }))),

      face,

      el('div.run-body', {},
        el('div.q', {},
          el('div.q-kind', {}, 'What does this mean?'),
          el('div.q-prompt.lat', {}, word.display)),
        el('div.options', {},
          ...options.map((opt) => {
            const button = el('button.opt', { type: 'button' }, opt.word.en[0] || opt.word.lemma);
            button.addEventListener('click', () => hit(opt.correct, word, button, face), {
              signal: controller.signal,
            });
            return button;
          }))),
    );
    return undefined;
  }

  function hit(right, word, button, face) {
    if (locked) return;
    locked = true;
    run.answers += 1;

    const cardState = state.progress[word.id];
    const card = cardState?.en;

    if (right) {
      run.correct += 1;
      run.combo += 1;
      run.bestCombo = Math.max(run.bestCombo, run.combo);
      const { xp, denarii } = scoreAnswer({ correct: true, combo: run.combo });
      run.xp += xp;
      run.denarii += denarii;
      if (card) schedule(card, true);
      bossHp -= 1;
      button.classList.add('opt--right');
      floatText('-1', face);
      face.classList.add('hit');
      sfx.correct(run.combo);
      advanceQuests(state, 'correct');
    } else {
      run.combo = 0;
      run.perfect = false;
      if (card) schedule(card, false);
      playerHp -= 1;
      button.classList.add('opt--wrong');
      shake(screen);
      sfx.wrong();
      mount(screen, el('div.reveal', {},
        el('div.reveal-lat.lat', {}, word.display),
        el('div.reveal-en', {}, word.en.join(', '))));
    }
    advanceQuests(state, 'answers');
    ctx.save();
    setTimeout(draw, right ? 620 : 1500);
  }

  function win() {
    run.finished = true;
    state.trophies = state.trophies || [];
    if (!state.trophies.includes(beast.id)) {
      state.trophies.push(beast.id);
      run.denarii += beast.reward;
      run.firstKill = true;
    }
    advanceQuests(state, 'beast');
    ctx.save();
    confetti(40);
    sfx.rankUp();
    onEnd(run, 'won');
  }

  function lose() {
    run.finished = true;
    ctx.save();
    onEnd(run, 'lost');
  }

  function quit() {
    if (run.finished) return;
    run.finished = true;
    controller?.abort();
    onEnd(run, 'quit');
  }

  draw();
  return run;
}
