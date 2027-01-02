// scripts/scroll-memory.test.mjs - Scroll history keeps each entry's spot in its own session record.

import assert from "node:assert/strict"
import test from "node:test"
import { createScrollMemory } from "../src/app/public/shared/ui/scroll.js"

function storage(values = {}) {
  const data = new Map(Object.entries(values))
  return {
    getItem(key) { return data.get(key) ?? null },
    setItem(key, value) { data.set(key, String(value)) },
    removeItem(key) { data.delete(key) },
  }
}

function events() {
  const listeners = new Map()
  return {
    addEventListener(name, fn) { listeners.set(name, fn) },
    removeEventListener(name) { listeners.delete(name) },
    fire(name, event = {}) { listeners.get(name)?.(event) },
  }
}

test("scroll memory writes the newest entries and drops the oldest past its limit", () => {
  const prior = {
    sessionStorage: globalThis.sessionStorage,
    window: globalThis.window,
    document: globalThis.document,
    history: globalThis.history,
  }
  const saved = storage()
  const win = events()
  const doc = events()
  globalThis.sessionStorage = saved
  globalThis.window = win
  globalThis.document = doc
  globalThis.history = { scrollRestoration: "auto" }

  try {
    const memory = createScrollMemory({ storageKey: "scroll-test", keep: 2 })
    memory.set("first", 10)
    memory.set("second", 20)
    memory.set("third", 30)
    const stop = memory.attach()
    win.fire("pagehide")

    assert.deepEqual(JSON.parse(saved.getItem("scroll-test")), { second: 20, third: 30 })
    stop()
    assert.equal(globalThis.history.scrollRestoration, "auto")
  } finally {
    for (const [key, value] of Object.entries(prior)) {
      if (value === undefined) delete globalThis[key]
      else globalThis[key] = value
    }
  }
})

test("forget removes the stored scroll record and clears the in-memory copy", () => {
  const prior = globalThis.sessionStorage
  const saved = storage({ "scroll-test": JSON.stringify({ old: 5 }) })
  globalThis.sessionStorage = saved

  try {
    const memory = createScrollMemory({ storageKey: "scroll-test" })
    assert.equal(memory.get("old"), 5)
    memory.forget()
    assert.equal(saved.getItem("scroll-test"), null)
    assert.equal(memory.get("old"), undefined)
  } finally {
    if (prior === undefined) delete globalThis.sessionStorage
    else globalThis.sessionStorage = prior
  }
})
