// scripts/prefs.test.mjs - Preference storage behavior when display preferences are switched back on.
// Usage: node --test scripts/prefs.test.mjs

import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import test from "node:test";

const source = (await readFile(new URL("../src/app/public/shared/ui/prefs.js", import.meta.url), "utf8"))
  .replace(/^import .* from "\.\/look\.js";$/m, `
const THEMES = ["sentinel", "matrix", "harbor", "ember", "dusk", "ink"];
const MODES = ["light", "dark", "system"], MOTIONS = ["full", "reduced"], EFFECTS = {}, RULED = [];
const snapScale = (value) => Number(value) || 100, snapContent = (value) => Number(value) || 100;
`).replace(/^import \{ reconcileKeeps \} from "\.\/privacy-state\.js";$/m, `
const returnsLocked = (keeps) => String(keeps || "on").includes("s") && String(keeps || "on").includes("p");
const reconcileKeeps = (cookie, local) => { const values = [cookie, local].filter((value) => ["on", "s", "p", "sp"].includes(value)); if (!values.length || values.every((value) => value === "on")) return "on"; return ["s", "p"].filter((code) => values.some((value) => value.includes(code))).join("") || "on"; };
`);
const prefs = await import(`data:text/javascript;base64,${Buffer.from(source).toString("base64")}`);

function storage(values = {}) {
  const data = new Map(Object.entries(values));
  return {
    get length() { return data.size; },
    key(index) { return [...data.keys()][index] ?? null; },
    getItem(key) { return data.get(key) ?? null; },
    setItem(key, value) { data.set(key, String(value)); },
    removeItem(key) { data.delete(key); },
  };
}

test("turning preferences back on restores the saved shared look cookie", () => {
  const cookies = new Map([["n1_keep", "p"]]);
  const writes = [];
  const g = {
    location: { hostname: "site.neon1.tech" },
    localStorage: storage({
      "neon1.privacy.keep": "p",
      "neon1.prefs": JSON.stringify({ theme: "harbor", mode: "dark", scale: 120, content: 130, motion: "reduced" }),
    }),
    sessionStorage: storage(),
    document: {
      get cookie() { return [...cookies].map(([key, value]) => `${key}=${value}`).join("; "); },
      set cookie(value) { writes.push(value); const [pair] = value.split(";"); const [key, val] = pair.split("="); if (value.includes("Max-Age=0")) cookies.delete(key); else cookies.set(key, val); },
    },
  };

  prefs.setKeeps("preferences", true, g);

  assert.equal(cookies.get("n1_keep"), "on");
  assert.equal(cookies.get("n1_look"), "harbor.dark.120.r.c130");
  assert.ok(writes.some((value) => value.startsWith("n1_look=harbor.dark.120.r.c130;") && value.includes("Domain=neon1.tech")));
});

test("turning preferences off keeps the freshest shared record for this tab and restores it", () => {
  const cookies = new Map([["n1_keep", "on"], ["n1_look", "ember.dark.120.r.c130"]]);
  const writes = [];
  const g = {
    location: { hostname: "site.neon1.tech" },
    localStorage: storage({
      "neon1.privacy.keep": "on",
      "neon1.prefs": JSON.stringify({ theme: "harbor", mode: "light", scale: 100, content: 100, motion: "full" }),
      "work-layout:main": "wide",
    }),
    sessionStorage: storage(),
    document: {
      get cookie() { return [...cookies].map(([key, value]) => `${key}=${value}`).join("; "); },
      set cookie(value) { writes.push(value); const [pair] = value.split(";"); const [key, val] = pair.split("="); if (value.includes("Max-Age=0")) cookies.delete(key); else cookies.set(key, val); },
    },
  };

  prefs.setKeeps("preferences", false, g);
  assert.equal(cookies.has("n1_look"), false);
  assert.equal(JSON.parse(g.sessionStorage.getItem("neon1.prefs")).theme, "ember");
  assert.equal(g.sessionStorage.getItem("work-layout:main"), "wide");
  prefs.setKeeps("preferences", true, g);
  assert.equal(cookies.get("n1_look"), "ember.dark.120.r.c130");
});
