/**
 * The question loop.
 *
 * Blitz, Arena and Boss are the same loop with different endings, so the loop
 * lives here once and each mode supplies rules: how a run ends, what a wrong
 * answer costs, and what sits at the top of the screen.
 *
 * Every mode draws from the scheduler, so playing is studying. Nothing picks
 * words at random.
 */

import { el, clear, icon, mount, floatText, shake, toast } from '../ui.js';
import { buildOptions } from '../distractors.js';
import { check, RESULT } from '../checker.js';
import { schedule, requeue, buildQueue } from '../srs.js';
import { scoreAnswer, isGolden, advanceQuests } from '../progression.js';
import * as sfx from '../audio.js';

/** How long a tapped question is allowed, in milliseconds. */
const TAP_TIME = 9000;

const POWERS = [
  { id: 'halve',  name: 'Halve it',   icon: '½' },
  { id: 'time',   name: 'Extra time', icon: '＋' },
  { id: 'shield', name: 'Shield',     icon: '🛡' },
  { id: 'skip',   name: 'Skip',       icon: '⤳' },
];

export function startRun(ctx, config) {
  const { app, state, words, index, save } = ctx;
  const {
    name,
    duration = null,        // ms for the whole run, or null for untimed
    lives = null,           // number of mistakes allowed, or null
    size = 40,
    onEnd,
    header,
    filter = null,
    waveSize = null,        // questions per wave in a bank-or-push run
  } = config;

  const queue = buildQueue(words, state.progress, {
    size,
    newLimit: config.newLimit ?? 3,
    filter,
  });

  if (!queue.length) {
    toast('No words are waiting for review just now.');
    return null;
  }

  const run = {
    name,
    queue,
    position: 0,
    combo: 0,
    bestCombo: 0,
    correct: 0,
    answers: 0,
    xp: 0,
    denarii: 0,
    lives,
    livesLeft: lives,
    startedAt: Date.now(),
    endsAt: duration ? Date.now() + duration : null,
    repeats: new Map(),
    pot: 0,                 // denarii earned since the last bank
    banked: 0,
    multiplier: 1,
    wave: 1,
    mastered: 0,
    perfect: true,
    finished: false,
  };

  const screen = el('div.screen.screen--full.run');
  const head = el('div.run-head');
  const body = el('div.run-body');
  screen.append(head, body);
  clear(app).append(screen);

  let questionStart = 0;
  let golden = false;
  let locked = false;
  let ticker = null;
  // One controller per question, so listeners cannot leak between questions.
  // The earlier trainer stashed handlers on a session object and lost one.
  let controller = null;

  function renderHead() {
    clear(head);
    const left = run.endsAt ? Math.max(0, run.endsAt - Date.now()) : null;
    mount(head,
      el('button.icon-btn', {
        onclick: () => finish('quit'),
        'aria-label': 'End this run',
      }, icon('close')),
      run.lives != null
        ? el('div.run-lives', {},
          ...Array.from({ length: run.lives }, (_, i) => el(
            `span.life${i < run.livesLeft ? '' : '.spent'}`, {}, '♥')))
        : null,
      header ? header(run, left) : el('div.run-title', {}, name),
      el('div.run-score', {},
        el('div.run-xp', {}, `${run.xp}`),
        waveSize && run.pot
          ? el('div.run-pot', {}, `${Math.round(run.pot * run.multiplier)} at risk`)
          : null,
        run.combo > 1 ? el('div.run-combo', { dataset: { hot: run.combo >= 5 } },
          `${run.combo} in a row`) : null),
    );
    if (left != null) {
      const frac = Math.max(0, left / duration);
      mount(head, el('div.run-timer', {},
        el('i', { style: { width: `${frac * 100}%` } })));
    }
  }

  function currentItem() {
    return run.queue[run.position];
  }

  function ask() {
    if (run.finished) return;
    if (run.position >= run.queue.length) return finish('cleared');
    if (run.endsAt && Date.now() >= run.endsAt) return finish('time');

    controller?.abort();
    controller = new AbortController();
    locked = false;
    questionStart = Date.now();
    golden = isGolden();

    const item = currentItem();
    const { word, dir } = item;
    // dir names the ANSWER: 'en' shows Latin and wants English.
    const prompt = dir === 'en' ? word.display : (word.en[0] || word.lemma);
    const options = buildOptions(word, index, { count: 3, direction: dir });

    clear(body);
    renderHead();

    const typing = state.settings.typing && !item.isNew;

    mount(body,
      golden ? el('div.golden-flag', {}, 'Golden word, triple points') : null,
      el('div.q', {},
        el('div.q-kind', {}, typing
          ? (dir === 'en' ? 'Type what this means' : 'Type this word in Latin')
          : (dir === 'en' ? 'What does this mean?' : 'Which word is this?')),
        el(`div.q-prompt${dir === 'en' ? '.lat' : ''}`, {}, prompt),
        item.isNew ? el('div.q-new', {}, 'New word') : null,
        word.hints?.length && dir === 'en'
          ? el('div.q-hint', {}, word.hints[0]) : null),
      typing
        ? typedAnswer(item)
        : el('div.options', {},
          ...options.map((opt) => optionButton(opt, dir, item))),
    );
    return undefined;
  }

  /**
   * Typing mode.
   *
   * Harder than tapping and worth more, but never the default: typing Latin
   * with macrons on a phone keyboard is miserable, so the checker accepts a
   * macron-free spelling and tolerates a single typo.
   */
  function typedAnswer(item) {
    const input = el('input.q-in', {
      type: 'text',
      autocomplete: 'off',
      autocapitalize: 'off',
      autocorrect: 'off',
      spellcheck: 'false',
      enterkeyhint: 'go',
      'aria-label': 'Your answer',
      placeholder: item.dir === 'en' ? 'in English' : 'in Latin',
    });
    const submit = el('button.btn.btn--primary.btn--wide', {
      onclick: () => grade(),
    }, 'Answer');

    function grade() {
      if (locked) return;
      const verdict = check(input.value, item.word, item.dir);
      if (verdict.empty) return;
      input.blur();
      if (verdict.result === RESULT.NEAR) {
        // Accepted, said so, and deliberately does NOT advance the scheduler:
        // a near miss is a typo, not evidence the word is known.
        mount(body, el('div.q-near', {}, `Close enough. It is "${verdict.matched}".`));
        answer(true, item, submit, { noAdvance: true });
        return;
      }
      answer(verdict.result === RESULT.CORRECT, item, submit);
    }

    input.addEventListener('keydown', (event) => {
      if (event.key === 'Enter') grade();
    }, { signal: controller.signal });
    setTimeout(() => input.focus(), 60);

    return el('div.typed', {}, input, submit);
  }

  function optionButton(opt, dir, item) {
    const label = dir === 'en'
      ? (opt.word.en[0] || opt.word.lemma)
      : opt.word.lemma;
    const button = el(`button.opt${dir === 'la' ? '.lat' : ''}`, {
      type: 'button',
    }, label);
    button.addEventListener('click', () => answer(opt.correct, item, button, opt), {
      signal: controller.signal,
    });
    return button;
  }

  function answer(isCorrect, item, button, opts = {}) {
    if (locked) return;
    locked = true;

    const elapsed = Date.now() - questionStart;
    const msLeft = Math.max(0, TAP_TIME - elapsed);
    const state_ = state.progress[item.word.id] || newState(state, item.word.id);
    const card = state_[item.dir];
    const wasMastered = card.box >= 5;

    run.answers += 1;
    if (isCorrect) {
      run.correct += 1;
      run.combo += 1;
      run.bestCombo = Math.max(run.bestCombo, run.combo);

      const { xp, denarii } = scoreAnswer({
        correct: true, combo: run.combo, msLeft, msTotal: TAP_TIME, golden,
        typed: Boolean(state.settings.typing),
      });
      run.xp += xp;
      if (waveSize) run.pot += denarii;
      else run.denarii += denarii;

      if (!opts.noAdvance) schedule(card, true);
      if (!wasMastered && card.box >= 5) run.mastered += 1;

      button.classList.add('opt--right');
      floatText(`+${xp}`, button, { className: golden ? 'float--gold' : '' });
      if (golden) sfx.golden(); else sfx.correct(run.combo);
      advanceQuests(state, 'correct');
      advanceQuests(state, `pos:${item.word.pos}`);
      next(650);
    } else {
      if (run.shielded) {
        // The shield keeps the streak alive but does NOT pretend the answer was
        // right: the word still moves down the scheduler, because the player
        // still did not know it.
        run.shielded = false;
        toast('Shield held. Your streak survives.');
      } else {
        run.combo = 0;
      }
      run.perfect = false;
      if (waveSize && run.pot) {
        toast(`Lost ${Math.round(run.pot * run.multiplier)} unbanked denarii.`);
        run.pot = 0;
        run.multiplier = 1;
      }
      schedule(card, false);
      button.classList.add('opt--wrong');
      revealCorrect(item);
      shake(body);
      sfx.wrong();
      if (run.livesLeft != null) {
        run.livesLeft -= 1;
        renderHead();
        if (run.livesLeft <= 0) return finish('dead', 900);
      }
      requeue(run.queue, run.position, item, run.repeats);
      // A Latin grader is wrong occasionally, so the player always has recourse.
      mount(body, el('button.btn.btn--quiet.override', {
        onclick: (event) => {
          event.target.remove();
          schedule(card, true);
          run.correct += 1;
          unrequeue(run.queue, item);
          save();
          toast('Counted as correct.');
        },
      }, 'I was right, count it'));
      next(2600);
    }
    advanceQuests(state, 'answers');
    advanceQuests(state, 'combo', 0);
    for (const q of state.quests.list || []) {
      if (q.kind === 'combo' && !q.done && run.combo >= q.target) {
        q.progress = q.target; q.done = true; state.denarii += q.reward;
      }
    }
    save();
    return undefined;
  }

  /**
   * Show the right answer and its memory hook after a mistake.
   *
   * The hook appears only when the player got it wrong, which is deliberate:
   * it is remediation at the moment it will stick, not a reward for already
   * knowing.
   */
  function revealCorrect(item) {
    const { word, dir } = item;
    const right = dir === 'en' ? word.en.join(', ') : word.display;
    for (const node of body.querySelectorAll('.opt')) {
      const text = node.textContent;
      const target = dir === 'en' ? (word.en[0] || word.lemma) : word.lemma;
      if (text === target) node.classList.add('opt--right');
    }
    mount(body, el('div.reveal', {},
      el('div.reveal-lat.lat', {}, word.display),
      el('div.reveal-en', {}, right),
      word.hook ? el('div.reveal-hook', {}, `English from it: ${word.hook}`) : null));
  }

  function next(delay) {
    setTimeout(() => {
      if (run.finished) return;
      run.position += 1;
      if (waveSize && run.position > 0 && run.position % waveSize === 0) {
        return offerBank();
      }
      return ask();
    }, delay);
  }

  /**
   * Bank or push on.
   *
   * This is the decision that separates a game from a drill. Everything earned
   * since the last bank sits in a pot at a rising multiplier; taking it is safe,
   * and pushing raises the multiplier but risks the lot on the next mistake.
   *
   * Most vocabulary apps never ask the player to decide anything, which is why
   * they feel like homework however many points they hand out.
   */
  function offerBank() {
    controller?.abort();
    const pot = run.pot;
    const held = Math.round(pot * run.multiplier);
    const nextMult = run.multiplier + 0.5;

    clear(body);
    renderHead();
    mount(body, el('div.bank', {},
      el('div.bank-kicker', {}, `Wave ${run.wave} cleared`),
      el('div.bank-pot', {}, String(held)),
      el('div.bank-sub', {}, `denarii at ${run.multiplier.toFixed(1)}x`),
      el('button.btn.btn--primary.btn--wide.btn--hero', {
        onclick: () => {
          run.denarii += held;
          run.banked += held;
          run.pot = 0;
          run.multiplier = 1;
          run.wave += 1;
          sfx.runEnd();
          ask();
        },
      }, `Bank ${held}`),
      el('button.btn.btn--ghost.btn--wide', {
        style: { marginTop: '10px' },
        onclick: () => {
          run.multiplier = nextMult;
          run.wave += 1;
          sfx.tap();
          ask();
        },
      }, `Push on for ${nextMult.toFixed(1)}x`),
      el('p.bank-warn', {},
        'One wrong answer from here loses everything not banked.')));
    return undefined;
  }

  function finish(reason, delay = 0) {
    if (run.finished) return;
    run.finished = true;
    controller?.abort();
    clearInterval(ticker);
    setTimeout(() => onEnd(run, reason), delay);
  }

  if (duration) {
    ticker = setInterval(() => {
      if (run.finished) return clearInterval(ticker);
      if (Date.now() >= run.endsAt) return finish('time');
      renderHead();
      return undefined;
    }, 250);
  }

  ask();
  return run;
}

/** Take a card back out of the queue after a manual override. */
function unrequeue(queue, item) {
  const at = queue.findIndex(
    (c) => c.isRepeat && c.word.id === item.word.id && c.dir === item.dir);
  if (at >= 0) queue.splice(at, 1);
}

function newState(state, id) {
  state.progress[id] = {
    en: { box: 0, due: 0, last: 0, right: 0, wrong: 0, streak: 0 },
    la: { box: 0, due: 0, last: 0, right: 0, wrong: 0, streak: 0 },
    seen: 0,
  };
  return state.progress[id];
}

export { TAP_TIME };
