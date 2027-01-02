#!/usr/bin/env node

// scripts/behavior.cjs - Browser checks for the home page's interactive contracts: the contact form sends
// only what it should, a case study owns the screen while open, case links land on their exact card, and the
// white rabbit can be entered, understood, and left from the keyboard without leaving work behind.
// Usage: node scripts/behavior.cjs [SITE_DIR]   (make behavior; needs Playwright and its Chromium)
//
// Everything runs against a loopback copy of SITE_DIR served with a CSP like production's; any request
// that leaves the loopback origin is aborted and fails the run. Text typed into fields is synthetic.
// Output lines are tagged [browser] for DOM and keyboard behavior and [gpu] for checks that drive the
// WebGL scene (headless Chromium renders it in software, so these are slow and prove lifecycle, not speed).

"use strict";
const { ONLY, SHARD, checks, chromium, leaks, run, start, violations } = require("./behavior/harness.cjs");

// Each file adds its checks to the list as it loads. A shard takes every nth, so the order only decides which shard runs what
for (const subject of [
  "contact", "services", "screens", "words", "dots", "looks", "pill", "bar", "links", "privacy", "cases", "history",
  "loading", "search", "cycles", "replay", "rabbit", "form-pages", "form-writing", "form-editions", "section-bar", "blanks", "folds", "typing",
]) require(`./behavior/${subject}.cjs`);

// On CI's shared machines a check that fails once gets one more try, as in history.cjs. One that passed only then is named at
// the end with why, so a flake stays visible; a real fault fails both times
const RETRIES = Number(process.env.RETRIES ?? (process.env.CI ? 1 : 0));
const retried = [];

(async () => {
  const server = await start();
  run.browser = await chromium.launch();
  let failed = 0;
  for (const [at, { tag, name, fn }] of checks.entries()) {
    if (ONLY && !ONLY.test(name)) continue;
    if (SHARD && at % Number(SHARD[2]) !== Number(SHARD[1])) continue;
    const t0 = Date.now();
    for (let tries = RETRIES; ; tries--) {
      try { await fn(); console.log(`ok   [${tag}] ${name} (${Date.now() - t0} ms)`); break; }
      catch (e) {
        if (tries > 0) { const why = String(e.message).split("\n")[0]; console.log(`retry [${tag}] ${name}: ${why}`); retried.push(`[${tag}] ${name}: ${why}`); continue; }
        failed++; console.log(`FAIL [${tag}] ${name}: ${e.message}`); break;
      }
    }
  }
  // Whole-run guarantees: nothing left loopback, and the policy blocked nothing the page needs
  if (leaks.length) { failed++; console.log(`FAIL [browser] requests left the loopback origin: ${[...new Set(leaks)].join(", ")}`); }
  if (violations.length) { failed++; console.log(`FAIL [browser] content security policy violations: ${[...new Set(violations)].join(" | ")}`); }
  await run.browser.close();
  server.close();
  if (retried.length) console.log(`\n${retried.length} needed a second try:\n  ${retried.join("\n  ")}\n`);
  console.log(failed ? `behavior: ${failed} failed` : "behavior: all checks passed");
  process.exit(failed ? 1 : 0);
})();
