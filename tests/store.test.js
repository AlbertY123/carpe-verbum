import { test } from 'node:test';
import assert from 'node:assert/strict';
import { freshState, migrate, validate, SCHEMA_VERSION } from '../src/js/store.js';

test('a fresh state is valid and carries the current schema', () => {
  const s = freshState();
  assert.equal(s.schema, SCHEMA_VERSION);
  assert.equal(validate(s), null);
});

test('REGRESSION: an unfamiliar shape is migrated, never discarded', () => {
  // The earlier trainer replaced the whole state with a blank one whenever the
  // settings key was missing, silently destroying every card the player had
  // learned. Migration must preserve progress it does not recognise.
  const old = {
    progress: {
      w001: { en: { box: 4, due: 5 }, la: { box: 3, due: 7 } },
    },
    xp: 4200,
  };
  const out = migrate(old);
  assert.equal(out.progress.w001.en.box, 4, 'existing progress survived');
  assert.equal(out.xp, 4200, 'earned XP survived');
  assert.equal(out.schema, SCHEMA_VERSION);
});

test('migration fills in fields added since the backup was written', () => {
  const out = migrate({ progress: {}, xp: 10 });
  assert.ok(out.settings, 'settings added');
  assert.equal(out.settings.typing, false);
  assert.ok(out.streak);
  assert.ok(Array.isArray(out.history));
});

test('migration does not overwrite settings the player chose', () => {
  const out = migrate({ progress: {}, settings: { sound: false } });
  assert.equal(out.settings.sound, false, 'player choice kept');
  assert.equal(out.settings.haptics, true, 'missing key defaulted');
});

test('null and rubbish produce a usable fresh state', () => {
  assert.equal(migrate(null).schema, SCHEMA_VERSION);
  assert.equal(migrate('nonsense').schema, SCHEMA_VERSION);
  assert.equal(migrate(42).schema, SCHEMA_VERSION);
});

test('validation rejects a file that is not progress', () => {
  assert.ok(validate(null));
  assert.ok(validate({}));
  assert.ok(validate({ progress: 'no' }));
});

test('validation rejects an out-of-range box, which would break scheduling', () => {
  assert.ok(validate({
    progress: { w1: { en: { box: 9 }, la: { box: 1 } } },
  }));
  assert.ok(validate({
    progress: { w1: { en: { box: -1 }, la: { box: 1 } } },
  }));
  assert.ok(validate({
    progress: { w1: { en: { box: 2 } } },
  }), 'a missing direction is invalid');
});

test('validation accepts a well formed backup', () => {
  assert.equal(validate({
    progress: { w1: { en: { box: 2, due: 0 }, la: { box: 0, due: 0 } } },
    xp: 100,
  }), null);
});

test('validation rejects nonsense XP', () => {
  assert.ok(validate({ progress: {}, xp: -5 }));
  assert.ok(validate({ progress: {}, xp: 'lots' }));
});
