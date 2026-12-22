// scripts/pause-banner.test.mjs - Checks which status responses add the pause notice and how its end time reads.
// Usage: node --test scripts/pause-banner.test.mjs

import { test } from "node:test";
import assert from "node:assert/strict";
import { pauseBanner } from "../src/app/public/shared/pause-banner.mjs";

const at = "2026-12-18T12:00:00Z";
const good = { pause: { at, note: "Scheduled work" } };

// Absent, malformed, and ended pauses must leave the page untouched
test("ignores missing, malformed, and ended pauses", () => {
  assert.equal(pauseBanner({ pause: null }), null);
  assert.equal(pauseBanner({ pause: { note: "x" } }), null);
  assert.equal(pauseBanner({ pause: { at, note: "x", until: "bad" } }), null);
  assert.equal(pauseBanner({ pause: { at, note: "x", until: at } }, Date.parse(at)), null);
});

// Notes remain plain text data and are limited to the endpoint contract
test("keeps an empty note and truncates long notes", () => {
  assert.deepEqual(pauseBanner({ pause: { at, note: "" } }), { note: "", until: undefined });
  assert.equal(pauseBanner({ pause: { at, note: "x".repeat(401) } }).note.length, 400);
  assert.equal(pauseBanner(good).note, "Scheduled work");
});

// The return model formats the end time in the site's Eastern time zone
test("formats a future end in Eastern time", () => {
  assert.match(pauseBanner({ pause: { at, note: "", until: "2099-12-20T20:00:00Z" } }).until, /Dec 20, 3:00 PM ET/);
});
