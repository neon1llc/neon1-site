// scripts/amplify-events.test.mjs - Checks that Neo sends only named actions with active consent.

import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import vm from 'node:vm';

const source = await readFile(new URL('../src/app/public/js/amplify-events.js', import.meta.url), 'utf8');

test('Neo actions send fixed event fields only after consent', async () => {
  const listeners = new Map();
  const sent = [];
  const document = {
    querySelector: () => ({ content: '/amplify/v1' }),
    addEventListener: (name, callback) => listeners.set(name, callback),
  };
  const fetch = async (url, init) => {
    if (String(url).endsWith('/consent')) return { ok: true, json: async () => ({ analytics: true, sessionActive: true }) };
    sent.push(JSON.parse(init.body));
    return { ok: true };
  };
  vm.runInNewContext(source, { document, fetch, crypto: { randomUUID: () => '6f7e99c3-c5d2-4f3a-8ce6-2ccf2e5bcd1a' }, Set, JSON });
  listeners.get('neon1:monitor')({ detail: { action: 'message_sent', message: 'NEO-MESSAGE-MARKER' } });
  listeners.get('neon1:monitor')({ detail: { action: 'NEO-MESSAGE-MARKER' } });
  await new Promise((resolve) => setImmediate(resolve));
  assert.equal(sent.length, 1);
  assert.deepEqual(sent[0], [{ id: '6f7e99c3-c5d2-4f3a-8ce6-2ccf2e5bcd1a', type: 'action', route: 'neo', target: 'message_sent' }]);
  assert.equal(JSON.stringify(sent).includes('NEO-MESSAGE-MARKER'), false);
});

test('the tracker stays dormant without the collector endpoint', () => {
  const listeners = new Map();
  vm.runInNewContext(source, {
    document: { querySelector: () => null, addEventListener: (name, callback) => listeners.set(name, callback) },
    fetch: () => { throw new Error('must not send'); }, Set, JSON,
  });
  assert.equal(listeners.size, 0);
});
