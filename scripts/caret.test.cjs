// scripts/caret.test.cjs - The Matrix input caret stays Matrix-only, token-colored, and free of inline styles.
//
// Usage: node --test scripts/caret.test.cjs

const { test } = require('node:test');
const assert = require('node:assert/strict');
const { readFileSync } = require('node:fs');
const css = readFileSync('src/app/public/css/frame.css', 'utf8');
const js = readFileSync('src/app/public/js/caret.js', 'utf8');

test('the caret is colored and drawn for the Matrix look alone', () => {
  assert.match(css, /:root\[data-effects="matrix"\] \{ --n1-caret: light-dark\(var\(--brand\), var\(--glow\)\); \}/);
  assert.match(js, /root\.dataset\.effects === "matrix"/);
});

test('only the blinking caret shows, never a still one in the other fields', () => {
  assert.match(css, /\.n1-caret:not\(\.live\) \{ display: none; \}/);
  assert.doesNotMatch(css, /\.n1-caret \{[^}]*opacity/);
});

test('with less motion the caret holds still', () => {
  assert.match(css, /prefers-reduced-motion: reduce\) \{ \.n1-caret\.live \{ animation: none; \}/);
  assert.match(css, /data-motion="off"\] \.n1-caret\.live \{ animation: none; \}/);
});

// A strict CSP blocks the style attribute, so the script only sets properties through the CSSOM
test('the script writes no style attribute and no inline markup', () => {
  assert.doesNotMatch(js, /setAttribute\(["']style["']/);
  assert.doesNotMatch(js, /cssText|innerHTML|insertAdjacentHTML/);
});
