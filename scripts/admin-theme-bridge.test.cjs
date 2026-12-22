// scripts/admin-theme-bridge.test.cjs - The relay accepts only theme data from its paired admin origin.
const { test } = require('node:test');
const assert = require('node:assert/strict');
const { readFileSync } = require('node:fs');
const vm = require('node:vm');

const source = readFileSync('src/app/public/_neon1/admin-theme-bridge.js', 'utf8');
function relay(hostname = 'dev.neon1.tech') {
  const messages = [], listeners = {}, values = new Map(), parent = { postMessage: (data, origin) => messages.push({ data, origin }) };
  vm.runInNewContext(source, {
    location: { hostname }, parent, window: {},
    addEventListener: (type, callback) => { listeners[type] = callback; },
    localStorage: { getItem: (key) => values.get(key) ?? null, setItem: (key, value) => values.set(key, value) },
  });
  return { messages, listeners, values, parent };
}

test('relay binds each site host to its exact admin origin', () => {
  const dev = relay();
  assert.equal(dev.messages[0].data.type, 'neon1:theme:ready');
  assert.equal(dev.messages[0].origin, 'https://admin-dev.neon1.tech');
  const prod = relay('neon1.tech');
  assert.equal(prod.messages[0].origin, 'https://admin.neon1.tech');
  assert.deepEqual(relay('evil.neon1.tech').messages, []);
});

test('relay ignores unpaired senders and stores only a validated theme', () => {
  const r = relay(), theme = { style: 'sentinel', mode: 'dark', revision: { counter: 12, source: 'admin' } };
  const event = (origin, source, data) => r.listeners.message({ origin, source, data });
  event('https://evil.neon1.tech', r.parent, { version: 1, type: 'neon1:theme:set', theme });
  event('https://admin-dev.neon1.tech', {}, { version: 1, type: 'neon1:theme:set', theme });
  assert.equal(r.values.size, 0);
  event('https://admin-dev.neon1.tech', r.parent, { version: 1, type: 'neon1:theme:set', theme: { ...theme, mode: 'device' } });
  assert.equal(r.values.size, 0);
  event('https://admin-dev.neon1.tech', r.parent, { version: 1, type: 'neon1:theme:set', theme });
  assert.equal(r.values.get('neon1.style'), 'sentinel');
  assert.equal(r.values.get('neon1.mode'), 'dark');
  assert.equal(JSON.parse(r.values.get('neon1.theme.revision.v1')).counter, 12);
  assert.equal(r.values.get('neon1.theme.shared'), '1');
});

test('site revision wins an exact tie and stale admin writes are rejected', () => {
  const r = relay(), event = (theme) => r.listeners.message({
    origin: 'https://admin-dev.neon1.tech', source: r.parent,
    data: { version: 1, type: 'neon1:theme:set', theme },
  });
  const siteTheme = { style: 'matrix', mode: 'light', revision: { counter: 20, source: 'site' } };
  r.values.set('neon1.style', 'matrix'); r.values.set('neon1.mode', 'light');
  r.values.set('neon1.theme.shared', '1'); r.values.set('neon1.theme.revision.v1', JSON.stringify(siteTheme.revision));
  event({ style: 'sentinel', mode: 'dark', revision: { counter: 20, source: 'admin' } });
  assert.equal(r.values.get('neon1.style'), 'matrix');
  assert.equal(r.messages.at(-1).data.type, 'neon1:theme:value');
  assert.equal(r.messages.at(-1).data.theme.style, 'matrix');
});
