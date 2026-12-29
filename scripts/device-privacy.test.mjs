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

test('a browser is marked connected only after the code succeeds', () => {
  assert.match(source, /await call\("device", "POST", \{ request, code[^\n]+\n\s*write\(localStorage, deviceKey, crypto\.randomUUID\(\)\)/);
});

test('verification starts a fresh visit in every open tab before a device mark can link activity', () => {
  assert.match(source, /addEventListener\("storage",\s*\(event\)\s*=>\s*\{[\s\S]*?if\s*\(event\.key\s*===\s*deviceKey\)\s*\{\s*stop\(\);\s*uncounted = true;\s*write\(sessionStorage, sessionKey, null\);\s*write\(sessionStorage, seqKey, null\);\s*write\(localStorage, visitorKey, null\);\s*write\(localStorage, visitedKey, null\);\s*if\s*\(wanted\(\)\)\s*start\(\);/);
  assert.match(source, /write\(localStorage, deviceKey, crypto\.randomUUID\(\)\)/);
});

test('typed or displayed email stays private from recordings, including a fresh connected tab', () => {
  assert.match(source, /dialog\.dataset\.amplifyUi\s*=\s*""/);
  assert.match(source, /blockSelector:\s*hidden\s*\+\s*',\s*\[data-amplify-ui\]/);
  assert.match(source, /const deviceBox = dialog\.querySelector\("\.amplify-device"\)/);
  assert.match(source, /field\("email",\s*"email"/);
  assert.match(source, /panel\.querySelector\("\.amplify-sent"\)\.textContent\s*=\s*"if this address can be verified and hasn't had today's limit, a "\s*\+\s*\(again \? "new " : ""\)\s*\+\s*"code is on its way to "\s*\+\s*email/);
  assert.match(source, /if\s*\(!read\(localStorage, deviceKey\)\)\s*return askEmail\(\)/);
  assert.match(source, /if\s*\(found\.name\)\s*showVerified\(\)/);
  assert.doesNotMatch(source, /found\.email|verified\.email/);
});
