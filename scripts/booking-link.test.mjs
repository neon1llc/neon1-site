// scripts/booking-link.test.mjs - Checks that the visit counter recognizes the booking link the site uses.
// Usage: node --test scripts/booking-link.test.mjs

import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

// The counter's own test of a booking link, read from its source so the two can't drift
const source = readFileSync(new URL("../src/app/public/js/amplify-consent.js", import.meta.url), "utf8");
const rule = /if \((url\.hostname === "calendly\.com" && url\.pathname\.startsWith\("[^"]+"\))\) target = "book";/.exec(source)?.[1];
assert.ok(rule, "amplify-consent.js no longer has the booking rule in the expected form");
const isBookingLink = new Function("url", `return ${rule};`);

// The link every page carries today counts as a booking
test("counts the current booking link, with or without a query", () => {
  assert.equal(isBookingLink(new URL("https://calendly.com/book-neon1/initial")), true);
  assert.equal(isBookingLink(new URL("https://calendly.com/book-neon1/initial?month=2027-01")), true);
});

// The retired path and other hosts or accounts do not count
test("ignores the retired path and other accounts or hosts", () => {
  assert.equal(isBookingLink(new URL("https://calendly.com/1isgladtobeofservice/neon1-consultation")), false);
  assert.equal(isBookingLink(new URL("https://calendly.com/someone-else/initial")), false);
  assert.equal(isBookingLink(new URL("https://example.com/book-neon1/initial")), false);
  assert.equal(isBookingLink(new URL("https://calendly.com/book-neon1x/initial")), false);
});

// Every Calendly link the home page carries must be counted, so a changed link fails here
test("counts every Calendly link on the home page", () => {
  const html = readFileSync(new URL("../src/app/public/index.html", import.meta.url), "utf8");
  const links = [...html.matchAll(/href="(https:\/\/calendly\.com\/[^"]*)"/g)].map(m => m[1]);
  assert.ok(links.length >= 3);
  for (const link of links) assert.equal(isBookingLink(new URL(link)), true, link);
});

// The chat panel's own booking link must be the one the home page carries
test("the chat panel books the same link as the home page", () => {
  const chat = readFileSync(new URL("../src/app/public/shared/chat.js", import.meta.url), "utf8");
  const home = readFileSync(new URL("../src/app/public/index.html", import.meta.url), "utf8");
  const booking = /const BOOKING = "([^"]+)"/.exec(chat)?.[1];
  assert.ok(booking && isBookingLink(new URL(booking)));
  assert.ok(home.includes('href="' + booking + '"'));
});
