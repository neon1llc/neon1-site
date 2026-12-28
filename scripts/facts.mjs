// scripts/facts.mjs - Checks the privacy panel's stated facts and retention periods.
// Usage: node --test scripts/facts.mjs
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { fileURLToPath } from "node:url";
import test from "node:test";

const PANEL_PATH = fileURLToPath(new URL("../src/app/public/js/amplify-consent.js", import.meta.url));
const EXPECTED = {
  logs: ["The usual logs that keep the site safe. A passed human check is remembered for 90 days, and a browser you've signed in to 1NEON on for 180, to warn you of new ones.", "Kept 90 days, or up to a year after an attack"],
  privacy: ["Remembers what you pick here, so anything you turn off stays off.", "Kept until you clear it"],
  signin: ["Keeps you signed in to 1NEON.", "Kept up to 30 days"],
  saved: ["Remembers your display preferences, like theme and size.", "Kept until you clear them"],
  pages: ["Pages you visit, what you click and scroll, where your pointer rests, how long you stay, errors, which form boxes you use, and that you copied or pasted (not the words), so we can see what's useful and what's gathering dust.", "Kept 90 days"],
  recording: ["Recorded activity from your visit, like pages, clicks, scrolling, and mouse movement, so we can see what's confusing, improve it, and spot abuse. What you type isn't recorded.", "Kept 30 days"],
  details: ["Where you're visiting from: the site that sent you, your device and browser, and your IP address, which gives a rough area.", "Kept 90 days"],
  return: ["A random ID in your browser, so we know a second visit isn't someone new.", "Kept 90 days after your last visit"],
  device: ["For neon1's own devices: a code goes only to neon1's owner. A verified browser is left out of the site's totals.", "Kept 400 days, or until you turn it off"],
};

test("privacy panel facts match the checked descriptions and retention periods", async () => {
  const source = await readFile(PANEL_PATH, "utf8");
  const block = source.match(/const ABOUT = \{([\s\S]*?)\n  \};/)?.[1];
  assert.ok(block, "privacy panel ABOUT facts were not found");
  const actual = Object.fromEntries([...block.matchAll(/^    (\w+): (\[.*\]),$/gm)].map(([, key, values]) => [key, JSON.parse(values)]));
  assert.deepEqual(actual, EXPECTED, "privacy panel facts changed; check their source before updating this expectation");
});
