/**
 * Carpe Verbum: boot, routing and the screens.
 *
 * Learn the thousand commonest Latin words by playing. Vocabulary is one mixed
 * pool ordered by how often a word actually appears in Latin, so there is no
 * chapter to pick and nothing to unlock before you can start.
 */

import { el, clear, icon, mount, toast, confetti, plural } from './ui.js';
import { Store } from './store.js';
import { buildIndex } from './distractors.js';
import { isMastered, mastery, MAX_BOX } from './srs.js';
import {
  RANKS, rankProgress, refreshQuests, touchStreak, dayKey,
  collectionState, totalMastered, ITEMS, buy, openChest, maybeChest,
} from './progression.js';
import * as sfx from './audio.js';
import { startRun } from './modes/run.js';
import { startWarmUp } from './modes/warmup.js';
import { startMatch } from './modes/match.js';
import { startLearn } from './modes/learn.js';
import { startTranslate } from './modes/translate.js';
import { startBoss, beastsFor } from './modes/boss.js';
import { watch as watchInstall, onChange as onInstallChange,
  installState, promptInstall } from './install.js';

const app = document.getElementById('app');
const store = new Store();

let words = [];
let index = null;
let state = null;
let route = 'home';
let sentences = [];

const ctx = {
  get app() { return app; },
  get state() { return state; },
  get words() { return words; },
  get index() { return index; },
  save: () => store.save(),
  go,
};

// ------------------------------------------------------------------- boot

async function boot() {
  const [wordRes, sentenceRes] = await Promise.all([
    fetch('data/words.json'),
    // The sentence bank is a bonus: if it fails to load, every other mode
    // must still work rather than the whole app refusing to boot.
    fetch('data/sentences.json').catch(() => null),
  ]);
  const data = await wordRes.json();
  words = data.words;
  index = buildIndex(words);
  try {
    sentences = sentenceRes ? (await sentenceRes.json()).sentences : [];
  } catch {
    sentences = [];
  }

  state = await store.load();
  applyTheme();
  refreshQuests(state);

  // Re-render the home screen when the browser decides an install is possible,
  // which usually happens a moment after load rather than before it.
  onInstallChange(() => { if (route === 'home') go('home'); });

  if (!state.onboarded) return go('welcome');
  return go('home');
}

function applyTheme() {
  const root = document.documentElement;
  if (state.settings.theme) root.dataset.theme = state.settings.theme;
  else delete root.dataset.theme;
  if (state.settings.reduceMotion) root.dataset.motion = 'reduce';
  else delete root.dataset.motion;
  sfx.configure(state.settings);
}

// ------------------------------------------------------------------ router

const SCREENS = {
  welcome: renderWelcome,
  home: renderHome,
  collection: renderCollection,
  words: renderWords,
  progress: renderProgress,
  settings: renderSettings,
};

function go(name, ...args) {
  route = name;
  const render = SCREENS[name];
  if (!render) return;
  clear(app);
  app.append(render(...args));
  if (name !== 'welcome') app.append(navBar());
  window.scrollTo(0, 0);
}

function navBar() {
  const items = [
    ['home', 'Play', 'play'],
    ['collection', 'Collection', 'grid'],
    ['words', 'Words', 'list'],
    ['progress', 'Progress', 'chart'],
  ];
  return el('nav.nav', { 'aria-label': 'Main' },
    ...items.map(([name, label, ic]) => el('button', {
      onclick: () => { sfx.tap(); go(name); },
      'aria-current': route === name ? 'page' : null,
    }, icon(ic, { fill: ic === 'play' }), el('span', {}, label))));
}

// ----------------------------------------------------------------- welcome

function renderWelcome() {
  return el('div.screen.screen--full.welcome',
    {},
    el('div.welcome-mark', {}, 'CV'),
    el('h1', {}, 'Carpe Verbum'),
    el('p.welcome-sub', {},
      'The thousand words that make up about three quarters of any Latin text. ',
      'Learn them by playing.'),
    el('div.welcome-facts', {},
      fact('997', 'core words'),
      fact('38', 'collections'),
      fact('0', 'chapters to slog through')),
    el('button.btn.btn--primary.btn--hero.btn--wide', {
      onclick: () => { sfx.unlock(); startWarmUp(ctx, onWarmUpDone); },
    }, 'Find my level'),
    el('button.btn.btn--ghost.btn--wide', {
      onclick: () => { sfx.unlock(); state.onboarded = true; store.save(); go('home'); },
      style: { marginTop: '10px' },
    }, 'Skip, start from the beginning'),
    el('p.fineprint', {},
      'A ninety second check so you are not asked to learn words you already know.'));
}

function fact(n, label) {
  return el('div.fact', {}, el('b', {}, n), el('span', {}, label));
}

function onWarmUpDone(result) {
  state.onboarded = true;
  store.save();
  go('home');
  if (result?.known) {
    toast(`${plural(result.known, 'word')} marked as already known.`);
  }
}

// -------------------------------------------------------------------- home

function renderHome() {
  const rank = rankProgress(state.xp);
  const screen = el('div.screen');

  mount(screen,
    el('div.topbar', {},
      el('h1', {}, 'Carpe Verbum'),
      el('button.icon-btn', {
        onclick: () => go('settings'), 'aria-label': 'Settings',
      }, icon('gear'))),

    el('div.pad', {},
      el('div.stat-row', {},
        el('div.chip.chip--fire', {}, '🔥 ', plural(state.streak.count, 'day')),
        el('div.chip.chip--gold', {}, '⌘ ', String(state.denarii)),
        el('div.chip', {},
          `${totalMastered(words, state.progress)} mastered`)),

      el('div.rank-card', {},
        el('div.rank-top', {},
          el('span.rank-name', {}, rank.name),
          el('span.rank-next', {}, rank.next ? `next: ${rank.next}` : 'highest rank')),
        el('div.bar', {}, el('i', { style: { width: `${rank.fraction * 100}%` } })),
        el('div.rank-xp', {}, `${rank.into} / ${rank.needed} XP`)),

      el('button.btn.btn--primary.btn--hero.btn--wide.play-btn', {
        onclick: () => { sfx.unlock(); playBlitz(); },
      }, icon('play', { fill: true, size: 26 }), 'Play'),

      questsCard(),
      modesCard(),
      installCard()),
  );
  return screen;
}

/**
 * The prompt to install.
 *
 * Shown only when it is actually possible and the app is not already
 * installed, and dismissible, so it never becomes nagging furniture.
 */
function installCard() {
  const how = installState();
  if (how === 'installed' || how === 'none' || state.settings.hideInstall) return null;

  const dismiss = el('button.install-x', {
    'aria-label': 'Not now',
    onclick: () => { state.settings.hideInstall = true; store.save(); go('home'); },
  }, '\u00d7');

  if (how === 'manual') {
    return el('div.card.install', {},
      dismiss,
      el('h2', {}, 'Add to your home screen'),
      el('p', {},
        'Tap the Share button at the bottom of Safari, then ',
        el('b', {}, 'Add to Home Screen'),
        '. It gets its own icon and works without a connection.'));
  }

  return el('div.card.install', {},
    dismiss,
    el('h2', {}, 'Install'),
    el('p', {},
      'Add Carpe Verbum to your home screen. It gets its own icon, opens ',
      'full screen, and works with no connection.'),
    el('button.btn.btn--primary.btn--wide', {
      onclick: async () => {
        const outcome = await promptInstall();
        if (outcome === 'accepted') toast('Installed. Look for it on your home screen.');
        go('home');
      },
    }, 'Install'));
}

function questsCard() {
  refreshQuests(state);
  const list = state.quests.list || [];
  return el('div.card.quests', {},
    el('h2', {}, 'Today'),
    ...list.map((q) => el('div.quest', { dataset: { done: q.done } },
      el('div.quest-text', {}, q.text),
      el('div.quest-bar', {},
        el('i', { style: { width: `${Math.min(1, q.progress / q.target) * 100}%` } })),
      el('div.quest-reward', {}, q.done ? '✓' : `${q.reward}`))));
}

const MODES = [
  { id: 'blitz', name: 'Blitz', blurb: 'Sixty seconds. Build a streak.', go: playBlitz },
  { id: 'arena', name: 'Arena', blurb: 'Three lives. Bank or push on.', go: playArena },
  { id: 'match', name: 'Match', blurb: 'Pair the words. No timer.', go: playMatch },
  { id: 'learn', name: 'Learn', blurb: 'Meet new words. No score.', go: playLearn },
  { id: 'translate', name: 'Translate', blurb: 'Build the English, tile by tile.', go: playTranslate },
  { id: 'boss', name: 'Beasts', blurb: 'Fight with your weakest words.', go: showBeasts },
];

function modesCard() {
  return el('div.card.modes', {},
    el('h2', {}, 'Ways to play'),
    el('div.mode-grid', {},
      ...MODES.map((m) => el('button.mode', {
        onclick: () => { sfx.unlock(); m.go(); },
      },
      el('span.mode-name', {}, m.name),
      el('span.mode-blurb', {}, m.blurb)))));
}

// ------------------------------------------------------------------- modes

function playBlitz() {
  startRun(ctx, {
    name: 'Blitz',
    duration: 60_000,
    size: 60,
    onEnd: showResults,
    header: (run, left) => el('div.run-title', {},
      el('b', {}, Math.ceil((left ?? 0) / 1000)), el('span', {}, 'seconds')),
  });
}

function playArena() {
  startRun(ctx, {
    name: 'Arena',
    lives: 3,
    size: 80,
    waveSize: 5,
    onEnd: showResults,
    header: (run) => el('div.run-title', {},
      el('b', {}, `Wave ${run.wave}`),
      el('span', {}, `${run.multiplier.toFixed(1)}x`)),
  });
}

function playMatch() {
  startMatch(ctx, showResults);
}

function playLearn() {
  startLearn(ctx, () => go('home'));
}

/** The beast list, so a fight is chosen rather than handed out at random. */
function showBeasts() {
  const rank = rankProgress(state.xp).rank;
  const beasts = beastsFor(state, rank);
  clear(app).append(
    el('div.screen', {},
      el('div.topbar', {},
        el('button.icon-btn', { onclick: () => go('home'), 'aria-label': 'Back' },
          icon('back')),
        el('h1', {}, 'Beasts')),
      el('div.pad', {},
        el('p.lede', {},
          'Every fight draws on the words you get wrong most, so the beast you ',
          'struggle with is telling you something.'),
        el('div.beasts', {},
          ...beasts.map((beast) => el('button.beast', {
            disabled: !beast.unlocked,
            onclick: () => {
              if (!beast.unlocked) return;
              sfx.unlock();
              startBoss(ctx, beast, (run, how) => (run ? bossEnd(run, how, beast) : go('home')));
            },
          },
          el('span.beast-face', {}, beast.face),
          el('span.beast-body', {},
            el('b', {}, beast.name),
            el('span', {}, beast.unlocked
              ? `${beast.hp} health, ${beast.reward} denarii`
              : `unlocks at ${RANKS[beast.rank]}`)),
          beast.beaten ? el('span.beast-won', {}, 'beaten') : null))))),
  );
  app.append(navBar());
}

function bossEnd(run, how, beast) {
  if (how === 'won') {
    toast(run.firstKill
      ? `${beast.name} is beaten. ${beast.reward} denarii.`
      : `${beast.name} is beaten again.`);
  } else if (how === 'lost') {
    toast(`${beast.name} got the better of you this time.`);
  }
  showResults(run, how === 'won' ? 'cleared' : 'dead');
}

function playTranslate() {
  startTranslate(ctx, sentences, (run) => (run ? showResults(run, 'cleared') : go('home')));
}

// ----------------------------------------------------------------- results

function showResults(run, reason) {
  sfx.runEnd();
  const before = rankProgress(state.xp);
  state.xp += run.xp;
  state.denarii += run.denarii;
  const after = rankProgress(state.xp);

  state.stats.runs += 1;
  state.stats.answers += run.answers;
  state.stats.correct += run.correct;
  state.stats.bestCombo = Math.max(state.stats.bestCombo || 0, run.bestCombo);
  state.stats.byMode[run.name] = (state.stats.byMode[run.name] || 0) + 1;

  touchStreak(state.streak);
  recordDay(run);
  const earnedChest = maybeChest(state);
  store.save({ immediate: true });

  const rankedUp = after.rank > before.rank;
  if (rankedUp) { sfx.rankUp(); confetti(); }

  const accuracy = run.answers ? Math.round((run.correct / run.answers) * 100) : 0;
  mount(clear(app),
    el('div.screen.screen--full.results', {},
      el('div.results-head', {},
        el('div.results-kicker', {},
          reason === 'time' ? 'Time' : reason === 'dead' ? 'Out of lives'
            : reason === 'cleared' ? 'Cleared' : 'Stopped'),
        el('div.results-xp', {}, `+${run.xp}`),
        el('div.results-sub', {}, 'XP')),

      rankedUp ? el('div.rankup', {},
        el('div.rankup-label', {}, 'New rank'),
        el('div.rankup-name', {}, after.name)) : null,

      el('div.results-grid', {},
        stat(`${run.correct}/${run.answers}`, 'correct'),
        stat(`${accuracy}%`, 'accuracy'),
        stat(String(run.bestCombo), 'best streak'),
        stat(`${run.denarii}`, 'denarii')),

      run.mastered
        ? el('div.results-note', {}, `${plural(run.mastered, 'word')} fully mastered.`)
        : null,

      earnedChest || state.chests > 0 ? chestCard() : null,

      el('div.results-actions', {},
        el('button.btn.btn--primary.btn--wide', {
          onclick: () => (run.name === 'Match' ? playMatch()
            : run.name === 'Arena' ? playArena()
              : run.name === 'Translate' ? playTranslate()
                : run.name === 'Boss' ? showBeasts() : playBlitz()),
        }, 'Play again'),
        el('button.btn.btn--ghost.btn--wide', { onclick: () => go('home') }, 'Home'))),
  );
  app.append(navBar());
}

/** A chest to open, which is the only unpredictable reward in the app. */
function chestCard() {
  const card = el('div.chest');
  const button = el('button.chest-btn', { 'aria-label': 'Open the chest' }, '🎁');
  button.addEventListener('click', () => {
    if (state.chests <= 0) return;
    state.chests -= 1;
    const prize = openChest(state);
    store.save({ immediate: true });
    sfx.golden();
    confetti(18);
    clear(card).append(
      el('div.chest-btn', {}, '🎉'),
      el('div.chest-prize', {}, prize.text),
      state.chests > 0
        ? el('div.fineprint', {}, `${plural(state.chests, 'chest')} left`)
        : null);
  }, { once: false });
  card.append(button, el('div.fineprint', {},
    state.chests === 1 ? 'A chest to open' : `${state.chests} chests to open`));
  return card;
}

function stat(value, label) {
  return el('div.stat', {}, el('b', {}, value), el('span', {}, label));
}

function recordDay(run) {
  const day = dayKey();
  let entry = state.history.find((h) => h.day === day);
  if (!entry) {
    entry = { day, answers: 0, correct: 0, xp: 0 };
    state.history.push(entry);
    if (state.history.length > 400) state.history.shift();
  }
  entry.answers += run.answers;
  entry.correct += run.correct;
  entry.xp += run.xp;
}

// -------------------------------------------------------------- collection

function renderCollection() {
  const panels = collectionState(words, state.progress);
  const done = panels.filter((p) => p.lit === p.total).length;

  return el('div.screen', {},
    el('div.topbar', {}, el('h1', {}, 'Collection')),
    el('div.pad', {},
      el('p.lede', {},
        'Every word you master lights a tile. The panels are the subjects the ',
        'vocabulary covers, and they all fill at once as you play.'),
      el('div.chip', {}, `${done} of ${panels.length} panels complete`),
      el('div.panels', {},
        ...panels.map((p) => panelCard(p)))));
}

function panelCard(panel) {
  const grid = el('div.tiles');
  const lit = panel.lit;
  const shown = Math.min(panel.total, 60);
  for (let i = 0; i < shown; i++) {
    grid.append(el(`i${i < lit ? '.on' : ''}`));
  }
  return el('div.panel', {},
    el('div.panel-top', {},
      el('span.panel-name', {}, panel.name),
      el('span.panel-count', {}, `${panel.lit}/${panel.total}`)),
    grid);
}

// ------------------------------------------------------------------- words

let wordFilter = '';

function renderWords() {
  const screen = el('div.screen', {});
  const list = el('div.wordlist');

  const search = el('input.search', {
    type: 'search',
    placeholder: 'Search Latin or English',
    value: wordFilter,
    autocomplete: 'off',
    autocapitalize: 'off',
    spellcheck: 'false',
    'aria-label': 'Search words',
  });
  search.addEventListener('input', () => {
    wordFilter = search.value;
    fillWordList(list);
  });

  mount(screen,
    el('div.topbar', {}, el('h1', {}, 'Words')),
    el('div.pad', {}, search),
    list,
  );
  fillWordList(list);
  return screen;
}

function fillWordList(list) {
  clear(list);
  const q = wordFilter.trim().toLowerCase();
  const matches = words.filter((w) => {
    if (!q) return true;
    return w.lemma.toLowerCase().includes(q)
      || w.display.toLowerCase().includes(q)
      || w.en.some((e) => e.toLowerCase().includes(q));
  }).slice(0, 200);

  if (!matches.length) {
    list.append(el('p.empty', {}, 'Nothing matches that.'));
    return;
  }
  for (const w of matches) {
    const st = state.progress[w.id];
    const m = st ? mastery(st) : 0;
    list.append(el('div.word-row', {},
      el('div.word-main', {},
        el('div.word-lat.lat', {}, w.display),
        el('div.word-en', {}, w.en.join(', '))),
      el('div.word-meta', {},
        el('div.word-dots', {},
          ...Array.from({ length: MAX_BOX }, (_, i) => el(
            `i${st && st.en.box > i ? '.on' : ''}`))),
        el('div.word-sem', {}, w.sem))));
  }
}

// ---------------------------------------------------------------- progress

function renderProgress() {
  const mastered = totalMastered(words, state.progress);
  const started = Object.keys(state.progress).length;
  const acc = state.stats.answers
    ? Math.round((state.stats.correct / state.stats.answers) * 100) : 0;

  return el('div.screen', {},
    el('div.topbar', {}, el('h1', {}, 'Progress')),
    el('div.pad', {},
      el('div.card', {},
        el('div.big-stat', {},
          el('b', {}, String(mastered)),
          el('span', {}, `of ${words.length} words mastered`)),
        el('div.bar', {}, el('i', {
          style: { width: `${(mastered / words.length) * 100}%` },
        }))),
      el('div.card', {},
        el('h2', {}, 'All time'),
        el('div.results-grid', {},
          stat(String(state.stats.runs), 'runs'),
          stat(String(state.stats.answers), 'answers'),
          stat(`${acc}%`, 'accuracy'),
          stat(String(state.stats.bestCombo || 0), 'best streak'),
          stat(String(started), 'words started'),
          stat(String(state.streak.best || 0), 'best day streak'))),
      el('div.card', {},
        el('h2', {}, 'Last two weeks'),
        historyChart())));
}

function historyChart() {
  const days = [];
  for (let i = 13; i >= 0; i--) {
    const key = dayKey(Date.now() - i * 86_400_000);
    const entry = state.history.find((h) => h.day === key);
    days.push({ key, answers: entry?.answers || 0 });
  }
  const max = Math.max(10, ...days.map((d) => d.answers));
  return el('div.spark', {},
    ...days.map((d) => el('div.spark-col', { title: `${d.answers} answers` },
      el('i', { style: { height: `${(d.answers / max) * 100}%` } }))));
}

// ---------------------------------------------------------------- settings

function renderSettings() {
  const toggle = (key, label, blurb) => {
    const input = el('input', {
      type: 'checkbox', checked: state.settings[key] || false,
    });
    input.addEventListener('change', () => {
      state.settings[key] = input.checked;
      applyTheme();
      store.save();
    });
    return el('label.setting', {},
      el('div', {}, el('div.setting-label', {}, label),
        blurb ? el('div.setting-blurb', {}, blurb) : null),
      input);
  };

  return el('div.screen', {},
    el('div.topbar', {},
      el('button.icon-btn', { onclick: () => go('home'), 'aria-label': 'Back' },
        icon('back')),
      el('h1', {}, 'Settings')),
    el('div.pad', {},
      el('div.card', {},
        toggle('typing', 'Typing mode',
          'Type answers instead of tapping. Harder, and worth more XP.'),
        toggle('sound', 'Sound'),
        toggle('haptics', 'Vibration'),
        toggle('reduceMotion', 'Reduce motion')),

      el('div.card', {},
        el('h2', {}, 'Shop'),
        el('p.fineprint', {}, `You have ${state.denarii} denarii.`),
        el('div.shop-grid', {}, ...ITEMS.map(shopRow))),

      el('div.card', {},
        el('h2', {}, 'Your progress'),
        el('button.btn.btn--wide', { onclick: exportProgress }, 'Export a backup'),
        el('label.btn.btn--wide.btn--ghost', { style: { marginTop: '8px' } },
          'Restore from a backup',
          el('input', {
            type: 'file', accept: 'application/json,.json',
            style: { display: 'none' },
            onchange: importProgress,
          }))),

      el('div.card.credits', {},
        el('h2', {}, 'Where the words come from'),
        el('p', {},
          'Vocabulary is the Latin Core Vocabulary from ',
          el('b', {}, 'Dickinson College Commentaries'),
          ', compiled by Christopher Francese and Meghan Reedy, with frequency ',
          'data from LASLA at the University of Liège. Used under CC BY-SA 3.0.'),
        el('p', {},
          'Word forms were cross-checked at build time against ',
          el('b', {}, 'Collatinus'), ' by Yves Ouvrard and Philippe Verkerk.'),
        el('p.fineprint', {},
          `${words.length} words loaded.`))));
}

function shopRow(item) {
  const have = state.items?.[item.id] || 0;
  const row = el('button.shop-item', {
    disabled: state.denarii < item.cost,
    onclick: () => {
      if (!buy(state, item.id)) return;
      store.save();
      sfx.tap();
      go('settings');
      toast(`${item.name} bought.`);
    },
  },
  el('span.shop-body', {},
    el('b', {}, item.name),
    el('span', {}, item.blurb)),
  el('span.shop-cost', {}, String(item.cost)),
  el('span.shop-have', {}, `have ${have}`));
  return row;
}

function exportProgress() {
  const blob = new Blob([store.exportJson()], { type: 'application/json' });
  const url = URL.createObjectURL(blob);
  const a = el('a', { href: url, download: `carpe-verbum-${dayKey()}.json` });
  document.body.append(a);
  a.click();
  a.remove();
  URL.revokeObjectURL(url);
  toast('Backup saved.');
}

async function importProgress(event) {
  const file = event.target.files?.[0];
  if (!file) return;
  const text = await file.text();
  const { ok, error } = await store.importJson(text);
  if (!ok) return toast(error);
  state = store.state;
  applyTheme();
  go('home');
  return toast('Progress restored.');
}

// -------------------------------------------------------------------------

watchInstall();

boot().catch((err) => {
  mount(clear(app), el('div.screen.pad', {},
    el('h1', {}, 'Something went wrong'),
    el('p', {}, 'The word list could not be loaded.'),
    el('pre.error', {}, String(err && err.message ? err.message : err))));
});

if ('serviceWorker' in navigator) {
  window.addEventListener('load', () => {
    navigator.serviceWorker.register('sw.js').catch(() => {
      // Offline support is a bonus; the app still works without it.
    });
  });
}
