// scripts/device-privacy.test.mjs - Keeps device verification text out of visitor recordings.

import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';

const source = readFileSync(new URL('../src/app/public/js/amplify-consent.js', import.meta.url), 'utf8');

test('device email input and connection state stay inside the recording block', () => {
  assert.match(source, /dialog\.dataset\.amplifyUi\s*=\s*""/);
  assert.match(source, /blockSelector:\s*hidden\s*\+\s*',\s*\[data-amplify-ui\]/);
  assert.match(source, /field\("email",\s*"email"/);
  assert.match(source, /function showVerified\(\)/);
  assert.match(source, /textContent\s*=\s*"connected"/);
  assert.doesNotMatch(source, /verified\.email\s*\|\|\s*verified\.name/);
});
