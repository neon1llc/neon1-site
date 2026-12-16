// scripts/menu-style.test.cjs - The phone menu's dev-only motion switch is off on neon1.tech and every other host but dev and local runs.

const { test } = require('node:test');
const assert = require('node:assert/strict');
const { readFileSync } = require('node:fs');
const source = readFileSync('src/app/public/js/menu-style.js', 'utf8').replace(/^export /gm, '');
const { menuSwitchAllowed, chooseMenuStyle } = new Function(`${source}\nreturn { menuSwitchAllowed, chooseMenuStyle };`)();

test('the switch is off for production and look-alike hosts', () => {
  for (const host of ['neon1.tech', 'www.neon1.tech', 'admin.neon1.tech', 'dev.neon1.tech.evil.com', 'evil-dev.neon1.tech']) assert.equal(menuSwitchAllowed(host), false, host);
});

test('the switch is on for the dev host and local runs', () => {
  for (const host of ['dev.neon1.tech', 'localhost', '127.0.0.1', 'a.localhost']) assert.equal(menuSwitchAllowed(host), true, host);
});

test('the live site always draws, whatever the address says', () => {
  assert.equal(chooseMenuStyle(false, '?menu=curtain', 'plain'), 'draw');
});

test('the address wins, then the tab, then Draw', () => {
  assert.equal(chooseMenuStyle(true, '?menu=plain', 'curtain'), 'plain');
  assert.equal(chooseMenuStyle(true, '', 'curtain'), 'curtain');
  assert.equal(chooseMenuStyle(true, '?menu=nope', 'bad'), 'draw');
});
