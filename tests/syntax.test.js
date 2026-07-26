/**
 * Every shipped module must parse.
 *
 * A missing bracket in a browser module shows up as a blank screen with one
 * opaque console message, and cost a full screenshot cycle to find once. This
 * catches it in a second instead.
 */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { readdirSync, statSync } from 'node:fs';
import { join } from 'node:path';

function jsFiles(dir, found = []) {
  for (const name of readdirSync(dir)) {
    const path = join(dir, name);
    if (statSync(path).isDirectory()) jsFiles(path, found);
    else if (name.endsWith('.js')) found.push(path);
  }
  return found;
}

const files = jsFiles(new URL('../src/js', import.meta.url).pathname);
files.push(new URL('../src/sw.js', import.meta.url).pathname);

test('every source file parses', () => {
  assert.ok(files.length >= 12, `expected the full module set, found ${files.length}`);
  for (const file of files) {
    try {
      execFileSync(process.execPath, ['--check', file], { stdio: 'pipe' });
    } catch (err) {
      assert.fail(`${file}\n${err.stderr?.toString() || err.message}`);
    }
  }
});
