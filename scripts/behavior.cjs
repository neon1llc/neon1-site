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
const { ONLY, SHARD, checks, chromium, leaks, run, server, violations } = require("./behavior/harness.cjs");

// Each file adds its checks to the list as it loads. A shard takes every nth, so the order only decides which shard runs what
for (const subject of [
  "contact", "services", "screens", "words", "dots", "looks", "pill", "bar", "links", "privacy", "cases", "history",
  "loading", "search", "rabbit", "form-pages", "form-writing",
]) require(`./behavior/${subject}.cjs`);

(async () => {
  await new Promise((r) => server.listen(0, "127.0.0.1", r));
  run.origin = `http://127.0.0.1:${server.address().port}`;
  run.browser = await chromium.launch();
  let failed = 0;
  for (const [at, { tag, name, fn }] of checks.entries()) {
    if (ONLY && !ONLY.test(name)) continue;
    if (SHARD && at % Number(SHARD[2]) !== Number(SHARD[1])) continue;
    const t0 = Date.now();
    try { await fn(); console.log(`ok   [${tag}] ${name} (${Date.now() - t0} ms)`); }
    catch (e) { failed++; console.log(`FAIL [${tag}] ${name}: ${e.message}`); }
  }
  // Whole-run guarantees: nothing left loopback, and the policy blocked nothing the page needs
  if (leaks.length) { failed++; console.log(`FAIL [browser] requests left the loopback origin: ${[...new Set(leaks)].join(", ")}`); }
  if (violations.length) { failed++; console.log(`FAIL [browser] content security policy violations: ${[...new Set(violations)].join(" | ")}`); }
  await run.browser.close();
  server.close();
  console.log(failed ? `behavior: ${failed} failed` : "behavior: all checks passed");
  process.exit(failed ? 1 : 0);
})();
