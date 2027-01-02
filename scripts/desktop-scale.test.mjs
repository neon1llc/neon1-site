// scripts/desktop-scale.test.mjs - Checks the build-time size and breakpoint rules.

import test from "node:test"
import assert from "node:assert/strict"
import { scaleCss, scaleQuery } from "./desktop-scale.mjs"

test("scales real lengths while leaving comments, strings, URLs, and hairlines alone", () => {
  const css = '/* 20px */ .card { width: 32px; border: 1px solid; content: "20px"; background: url(20px.png); }'
  assert.equal(scaleCss(css), '/* 20px */ .card { width: 2rem; border: 1px solid; content: "20px"; background: url(20px.png); }')
})

test("uses the chosen rem base and scales fluid font sizes with desktop zoom", () => {
  assert.equal(scaleCss("p { margin: 36px; }", { base: 18 }), "p { margin: 2rem; }")
  assert.match(scaleCss("h1 { font-size: clamp(2rem, 5vw, 4rem); }"), /5vw \* var\(--u, 1\)/)
})

test("moves desktop width queries while preserving their non-desktop behavior", () => {
  const query = scaleQuery("(min-width: 1024px)")
  assert.equal(query, "(min-width: 1280px) and (min-width: 1024px) and (hover: hover) and (pointer: fine), (min-width: 1024px) and (not ((min-width: 1024px) and (hover: hover) and (pointer: fine)))")
  assert.equal(scaleQuery("(orientation: landscape)"), "(orientation: landscape)")
})
