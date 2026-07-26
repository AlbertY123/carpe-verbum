/**
 * Saved progress.
 *
 * Everything lives in one IndexedDB record. The whole state is small, a few
 * tens of kilobytes even with all 997 words in play, so there is nothing to
 * gain from splitting it across object stores and plenty to lose in complexity.
 *
 * IndexedDB rather than localStorage because an installed app is expected to
 * hold months of work, and localStorage is both size limited and the first
 * thing browsers evict. A localStorage copy is still written as a fallback, so
 * a failed database read cannot wipe a streak.
 *
 * Migration is real here. An earlier trainer wrote a version field it never
 * read, and guarded startup with a check that silently replaced all progress
 * with a fresh state whenever the shape looked unfamiliar. Losing a year of
 * study to a schema change is not an acceptable failure mode.
 */

const DB_NAME = 'carpe-verbum';
const DB_VERSION = 1;
const STORE = 'state';
const KEY = 'main';
const MIRROR = 'carpe-verbum:mirror';

/** Bump when the shape of the saved state changes, and add a migration below. */
export const SCHEMA_VERSION = 1;

export function freshState() {
  return {
    schema: SCHEMA_VERSION,
    created: Date.now(),
    progress: {},          // wordId -> { en: card, la: card, seen }
    xp: 0,
    denarii: 0,
    rank: 0,
    streak: { count: 0, best: 0, lastDay: null, freezes: 2 },
    quests: { day: null, list: [] },
    stats: { runs: 0, answers: 0, correct: 0, bestCombo: 0, byMode: {} },
    mosaic: {},            // semantic group -> count of tiles lit
    items: { halve: 1, time: 1, shield: 1, skip: 1 },   // one of each to start
    chests: 0,
    trophies: [],          // beasts beaten
    history: [],           // one entry per day: { day, answers, correct, xp }
    settings: {
      typing: false,       // tap answering by default; typing is a hard mode
      sound: true,
      haptics: true,
      theme: null,         // null follows the system
      reduceMotion: false,
      hideInstall: false,
    },
    onboarded: false,
    flags: [],             // sentences the player reported as wrong
  };
}

/**
 * Migrations, applied in order until the state reaches SCHEMA_VERSION.
 *
 * Each takes a state at version N and returns one at N+1. Never throw away a
 * field a player earned; add defaults instead.
 */
const MIGRATIONS = {
  // 0 -> 1: the first released shape. Anything without a schema number
  // predates release, so it is merged onto a fresh state rather than replaced.
  0: (old) => ({ ...freshState(), ...old, schema: 1 }),
};

export function migrate(state) {
  if (!state || typeof state !== 'object') return freshState();
  let out = state;
  let guard = 0;
  while ((out.schema ?? 0) < SCHEMA_VERSION && guard++ < 20) {
    const step = MIGRATIONS[out.schema ?? 0];
    if (!step) break;
    out = step(out);
  }
  // Fill in anything a migration missed, without overwriting real progress.
  const base = freshState();
  for (const key of Object.keys(base)) {
    if (out[key] === undefined) out[key] = base[key];
  }
  out.settings = { ...base.settings, ...(out.settings || {}) };
  out.streak = { ...base.streak, ...(out.streak || {}) };
  out.stats = { ...base.stats, ...(out.stats || {}) };
  out.items = { ...base.items, ...(out.items || {}) };
  out.schema = SCHEMA_VERSION;
  return out;
}

function openDb() {
  return new Promise((resolve, reject) => {
    if (!globalThis.indexedDB) return reject(new Error('no indexedDB'));
    const req = indexedDB.open(DB_NAME, DB_VERSION);
    req.onupgradeneeded = () => {
      const db = req.result;
      if (!db.objectStoreNames.contains(STORE)) db.createObjectStore(STORE);
    };
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
    return undefined;
  });
}

async function idbGet() {
  const db = await openDb();
  return new Promise((resolve, reject) => {
    const tx = db.transaction(STORE, 'readonly');
    const req = tx.objectStore(STORE).get(KEY);
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  });
}

async function idbPut(value) {
  const db = await openDb();
  return new Promise((resolve, reject) => {
    const tx = db.transaction(STORE, 'readwrite');
    tx.objectStore(STORE).put(value, KEY);
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error);
  });
}

export class Store {
  constructor() {
    this.state = freshState();
    this.listeners = new Set();
    this._timer = null;
    this._writing = false;
  }

  async load() {
    let raw = null;
    try {
      raw = await idbGet();
    } catch {
      raw = null;
    }
    if (!raw) {
      // The database is unavailable or empty; fall back to the mirror rather
      // than assuming a new player.
      try {
        const text = globalThis.localStorage?.getItem(MIRROR);
        if (text) raw = JSON.parse(text);
      } catch {
        raw = null;
      }
    }
    this.state = migrate(raw);
    return this.state;
  }

  /** Queue a write. Called on every answer, so it coalesces. */
  save({ immediate = false } = {}) {
    if (this._timer) clearTimeout(this._timer);
    const write = async () => {
      this._timer = null;
      const snapshot = JSON.stringify(this.state);
      try {
        await idbPut(JSON.parse(snapshot));
      } catch {
        // Ignore: the mirror below is the fallback.
      }
      try {
        globalThis.localStorage?.setItem(MIRROR, snapshot);
      } catch {
        // Storage full or blocked. Nothing useful to do, and losing a write is
        // better than breaking the run in progress.
      }
    };
    if (immediate) return write();
    this._timer = setTimeout(write, 800);
    return Promise.resolve();
  }

  subscribe(fn) {
    this.listeners.add(fn);
    return () => this.listeners.delete(fn);
  }

  emit() {
    for (const fn of this.listeners) fn(this.state);
  }

  /** Human-readable export, for moving between devices or keeping a backup. */
  exportJson() {
    return JSON.stringify({
      app: 'carpe-verbum',
      exported: new Date().toISOString(),
      state: this.state,
    }, null, 2);
  }

  /**
   * Import a backup, validating before replacing anything.
   *
   * Returns { ok, error }. A malformed file must never leave the player with
   * neither their old progress nor the new.
   */
  async importJson(text) {
    let parsed;
    try {
      parsed = JSON.parse(text);
    } catch {
      return { ok: false, error: 'That file is not valid JSON.' };
    }
    const candidate = parsed?.state ?? parsed;
    const problem = validate(candidate);
    if (problem) return { ok: false, error: problem };

    this.state = migrate(candidate);
    await this.save({ immediate: true });
    this.emit();
    return { ok: true };
  }
}

/** Returns an error message, or null when the object is usable. */
export function validate(state) {
  if (!state || typeof state !== 'object') return 'That file does not contain any progress.';
  if (typeof state.progress !== 'object' || state.progress === null) {
    return 'That backup has no word progress in it.';
  }
  for (const [id, entry] of Object.entries(state.progress)) {
    if (!entry || typeof entry !== 'object') return `Progress for ${id} is malformed.`;
    for (const dir of ['en', 'la']) {
      const card = entry[dir];
      if (!card || typeof card.box !== 'number' || card.box < 0 || card.box > 5) {
        return `Progress for ${id} has an invalid ${dir} box.`;
      }
    }
  }
  if (state.xp != null && (typeof state.xp !== 'number' || state.xp < 0)) {
    return 'That backup has an invalid XP total.';
  }
  return null;
}
