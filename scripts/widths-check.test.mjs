// scripts/widths-check.test.mjs - Checks the shared breakpoint parser and its width calculations.
import { test } from "node:test"
import assert from "node:assert/strict"
import { mkdtempSync, rmSync, symlinkSync, writeFileSync } from "node:fs"
import { spawnSync } from "node:child_process"
import { tmpdir } from "node:os"
import { join } from "node:path"
import { fileURLToPath } from "node:url"
import { WIDTHS, offList } from "./widths-check.mjs"

test("the shared width list stays ordered from phone to wide desktop", () => {
  assert.deepEqual(WIDTHS, [360, 400, 520, 640, 760, 900, 1023, 1200, 1440])
  assert.deepEqual([...WIDTHS].sort((a, b) => a - b), WIDTHS)
})

test("offList accepts shared pixel and rem breakpoints on either media side", () => {
  assert.deepEqual(offList("@media (max-width: 640px) and (min-width: 40.0625rem)"), [])
  assert.deepEqual(offList("@media (max-width: 639px)"), ["max-width: 639px"])
  assert.deepEqual(offList("@media (min-width: 640px)"), ["min-width: 640px"])
})

test("offList accepts equivalent range syntax and skips marked lines", () => {
  assert.deepEqual(offList("@media (width <= 640px) or (641px <= width)"), [])
  assert.deepEqual(offList("@media (width < 640px)"), ["width < 640px"])
  assert.deepEqual(offList("@media (width < 500px) /* widths-ok: legacy */"), [])
  assert.deepEqual(offList(".card { width: 640px }"), [])
})

test("the command runs when invoked through a symlink", () => {
  const dir = mkdtempSync(join(tmpdir(), "widths-check-"))
  const script = fileURLToPath(new URL("./widths-check.mjs", import.meta.url))
  const link = join(dir, "check-widths.mjs")
  const css = join(dir, "fixture.css")
  try {
    symlinkSync(script, link)
    writeFileSync(css, "@media (max-width: 639px) { .card {} }\n")
    const result = spawnSync(process.execPath, [link, css], { encoding: "utf8" })
    assert.equal(result.status, 1, result.stdout + result.stderr)
    assert.match(result.stderr, /widths: 1 not on the list/)
  } finally {
    rmSync(dir, { recursive: true, force: true })
  }
})
