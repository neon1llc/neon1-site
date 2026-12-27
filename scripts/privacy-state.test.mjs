// scripts/privacy-state.test.mjs - Essential-switch precedence and legacy return-choice migration.

import test from "node:test";
import assert from "node:assert/strict";
import { allowsReturns, migrateReturns, reconcileKeeps, returnsLocked } from "../src/app/public/shared/ui/privacy-state.js";

test("an off choice from either storage wins and the result retains all off switches", () => {
  for (const cookie of ["on", "s", "p", "sp"]) for (const local of ["on", "s", "p", "sp"]) {
    const value = reconcileKeeps(cookie, local);
    for (const code of ["s", "p"]) {
      if (cookie.includes(code) || local.includes(code)) assert.ok(value.includes(code), `${cookie}/${local} lost ${code}`);
    }
  }
});

test("all saved legacy combinations keep return visits off where the prior rule did", () => {
  const skips = ["", "return"];
  const keeps = ["on", "s", "p", "sp"];
  const storage = ["local", "cookie", "both-same", "both-disagree"];
  const consent = ["ask-first", "default"];
  let count = 0;
  for (const skip of skips) for (const keep of keeps) for (const source of storage) for (const region of consent) {
    let cookie = null, local = null;
    if (source === "local") local = keep;
    if (source === "cookie") cookie = keep;
    if (source === "both-same") cookie = local = keep;
    if (source === "both-disagree") { cookie = keep; local = keep === "s" ? "p" : "s"; }
    const result = migrateReturns({ skip, keeps: reconcileKeeps(cookie, local) });
    const returnOff = !allowsReturns(result.skip);
    const oldRuleOff = (skip === "return") || (reconcileKeeps(cookie, local).includes("s") && reconcileKeeps(cookie, local).includes("p"));
    assert.equal(returnOff, oldRuleOff, `${skip}/${keep}/${source}/${region}`);
    if (oldRuleOff) {
      assert.equal(result.removeVisitor, true);
      assert.equal(allowsReturns(result.skip), false, "return IDs are neither created nor included in visit records");
    }
    count++;
  }
  assert.equal(count, 64);
});

test("returns locks only when both essential choices are off", () => {
  assert.equal(returnsLocked("sp"), true);
  assert.equal(returnsLocked("s"), false);
  assert.equal(returnsLocked("p"), false);
  assert.equal(returnsLocked("on"), false);
});

test("migration marker preserves a later explicit return choice", () => {
  const first = migrateReturns({ skip: "return", keeps: "sp" });
  const laterChoice = first.skip.split(",").filter((part) => part !== "return").join(",");
  const second = migrateReturns({ skip: laterChoice, keeps: "sp", done: true });
  assert.equal(second.skip, "");
  assert.equal(second.removeVisitor, false);
});

test("the switch panel reverts a visual change if its module import fails", async () => {
  const source = await import("node:fs/promises").then((fs) => fs.readFile("src/app/public/js/amplify-consent.js", "utf8"));
  const change = source.slice(source.indexOf("async function switchKept"), source.indexOf('dialog.addEventListener("change"'));
  assert.match(change, /catch\s*\{[\s\S]*box\.checked = !requested/);
  assert.match(change, /setKeeps\(part, requested\)/);
});

test("the 404 sets the tab display store before starting rain", async () => {
  const source = await import("node:fs/promises").then((fs) => fs.readFile("src/app/public/shared/not-found.js", "utf8"));
  assert.ok(source.indexOf("window.neon1Display = () =>") < source.indexOf("rain({ canvas:"));
});

test("panel wording explains essential and display behavior while off", async () => {
  const source = await import("node:fs/promises").then((fs) => fs.readFile("src/app/public/js/amplify-consent.js", "utf8"));
  assert.match(source, /When off, this browser is signed out/);
  assert.match(source, /When off, settings last only for this tab/);
  assert.match(source, /turns returns off and locks it/);
  assert.match(source, /box\.disabled = locked/);
  assert.match(source, /ap-why-return/);
});
