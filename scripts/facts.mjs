// scripts/facts.mjs - Checks the privacy panel's retention periods against the privacy policy in neon1-corpus, so
// the policy is the one place a period is written down.
// Usage: CORPUS_DIR=<neon1-corpus checkout> node --test scripts/facts.mjs
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import test from "node:test";

// Each panel item and the policy table row that says how long it's kept
const ROWS = { logs: "security", privacy: "privacy", signin: "sessions", saved: "preferences", chats: "chats", pages: "visits", recording: "activity", details: "sources", return: "returns" };

const panel = await readFile(new URL("../src/app/public/js/amplify-consent.js", import.meta.url), "utf8");
assert.ok(process.env.CORPUS_DIR, "set CORPUS_DIR to a neon1-corpus checkout");
const policy = await readFile(`${process.env.CORPUS_DIR}/corpus/policies/privacy.md`, "utf8");

const block = panel.match(/const ABOUT = \{([\s\S]*?)\n  \};/)?.[1] ?? "";
const about = Object.fromEntries([...block.matchAll(/^    (\w+): (\[.*\]),$/gm)].map(([, key, values]) => [key, JSON.parse(values)]));

// Rows the next corpus release brings. A dev check reads the last release, so until then it may miss them there, and never on main
const NEXT = process.env.GITHUB_REF === "refs/heads/main" || process.env.GITHUB_BASE_REF === "main" ? [] : ["chats"];
const later = (name) => NEXT.includes(name) && !policy.includes(`| **${name}** |`) && `"${name}" comes with the next corpus release`;

// The "What it covers" and "Kept" cells of a policy row
function row(name) {
  const cells = policy.split("\n").find((line) => line.startsWith(`| **${name}** |`))?.split("|").map((cell) => cell.trim());
  assert.ok(cells, `the privacy policy has no "${name}" row`);
  return { covers: cells[2], kept: cells[3] };
}
// The policy joins a number and its unit with a no-break space, and the panel may not
const same = (text) => text.replace(/\s+/g, " ").toLowerCase().replace(/clear (it|them)/, "clear");
const days = (text) => [...same(text).matchAll(/(\d+) days/g)].map(([, n]) => n);

test("every panel item is checked", () => {
  assert.deepEqual(Object.keys(about).sort(), [...Object.keys(ROWS), "device"].sort());
});

for (const [key, name] of Object.entries(ROWS)) {
  test(`${name} is kept as long as the policy says`, { skip: later(name) }, () => {
    assert.equal(same(about[key][1]), same(`Kept ${row(name).kept}`));
  });
}

test("the longer security records match the policy", () => {
  const covers = row("security").covers;
  const [, check, browser] = about.logs[0].match(/remembered for (\d+) days.* for (\d+),/) ?? [];
  assert.deepEqual([check, browser], days(covers), covers);
});

test("a connected browser is kept as long as the policy says", () => {
  const said = same(policy).match(/kept up to (\d+) days, or until you choose \*\*turn off\*\*/)?.[1];
  assert.ok(said, "the privacy policy no longer says how long a connected browser is kept");
  assert.equal(about.device[1], `Kept ${said} days, or until you turn it off`);
});
