#!/usr/bin/env node

// scripts/site-frame.mjs - Writes shared/site-frame.js: the site's bar, menu, footer, and landing background as one element, <n1-frame>, for the
// public pages of neon1's other products (1NEON, admin, bright, and the dev sign-in). They load this file, so they show the site's own.
// Usage: node scripts/site-frame.mjs sync|check src/app/public

import { execFileSync } from "node:child_process"
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs"
import { tmpdir } from "node:os"
import { join } from "node:path"
import { DESKTOP, ROOT_SIZE, SCALE, scaleCss } from "./desktop-scale.mjs"
import { chromeAndFooter, lean, prune, selectors, usedIn } from "./frame-parts.mjs"

const [mode, root] = process.argv.slice(2)
if (!["sync", "check"].includes(mode) || !root) {
  console.error("usage: site-frame.mjs sync|check SITE_DIR")
  process.exit(1)
}
const site = (file) => readFileSync(join(root, file), "utf8")
const own = (file) => readFileSync(new URL(`site-frame/${file}`, import.meta.url), "utf8")

const { chrome, footer } = chromeAndFooter(site("index.html"))
const frame = site("js/frame.js")
const part = (name) => {
  const found = frame.match(new RegExp(`// shared:${name}\\b.*\\n([\\s\\S]*?)\\n\\s*// /shared:${name}\\b`))
  if (!found) throw new Error(`js/frame.js marks no shared:${name}`)
  return found[1]
}

// In a shadow root there is no html or body: .r stands for the first and .b for the second (element.js)
const place = (selector) => selector.replace(/:root/g, ".r").replace(/(^|[\s>+~(])html(?![\w-])/g, "$1.r").replace(/(^|[\s>+~(])body(?![\w-])/g, "$1.b")
const rewrite = (css) => css.replace(/([^{}]+)\{/g, (all, head) => (head.trim().startsWith("@") ? all : `${selectors(head).map(place).join(",")}{`))
// The loading line makes its own parts, so its script counts as much as the markup: without it the words it says to a screen reader were drawn on the page
const used = usedIn(chrome + footer + frame + own("element.js") + site("shared/ui/load-line.js"))
const here = (selector) => used(selector) && !/::view-transition|::picker|\[data-pv/.test(selector)
const sheet = (file, keep = here) => prune(lean(scaleCss(site(file))).replace(/@font-face\s*\{[^}]*\}/g, ""), keep)
const rainOnly = (selector) => here(selector) && (selector.includes("[data-rain-screen]") || selector.trim() === ".veil")
// Matrix's dark side for whatever is on the rain, the product's page included
const dark = site("css/site.css").match(/\[data-rain-screen\] :is\(\.n1-bar, \.top[^{]*\{([^}]*)\}/)
if (!dark) throw new Error("css/site.css no longer holds the rain screen's colors")
// A product sets its own base text size on html, and rem follows it. So the parts carry the site's as --site-rem, measured from the browser's own
// text size (font-size: medium), and every rem in them reads that instead: the bar and footer are one size on every product
const inEm = (size) => size.replace(/([\d.]+)%/g, (all, n) => `${n / 100}em`).replace(/rem\b/g, "em")
const siteRem = `.r { font-size: medium; --u: 1; --site-rem: calc(1em * var(--u)); }\n@media screen and ${DESKTOP} { .r { --u: ${SCALE}; --site-rem: ${inEm(ROOT_SIZE)}; } }`
// The site's own steps for its root size, inside whatever width they apply at
const rootSize = (css) => css.replace(/\.r \{\s*font-size:\s*([^;}]*);?\s*\}/g, (_, size) => `.r { --site-rem: ${inEm(size)}; }`)
const ownRem = (css) => css.replace(/@[^{};]*\{|(-?(?:\d*\.)?\d+)rem\b/g, (all, n) => (n === undefined ? all : `calc(${n} * var(--site-rem))`))
// The home page's order, at the desktop size its build gives it
const css = ownRem([
  siteRem, rootSize(rewrite([sheet("shared/neon1.css"), sheet("css/frame.css"), sheet("css/site.css", rainOnly), sheet("css/sentinel.css"), sheet("shared/pairs.css")].join("\n"))),
  `.view[data-rain-screen] {${lean(dark[1])}}`, lean(own("element.css")),
].join("\n"))

// The login box stands in the product's page, not the shadow root, so it works out the site's rem itself, from the browser's own text size. :is(#…) gives its
// rules an id's weight, over any a product's page sets on its inputs, links, and headings
const box = `:is(.n1-login, .n1-links, .n1-also) { font-size: medium; --site-rem: 1em; }\n@media screen and ${DESKTOP} { :is(.n1-login, .n1-links, .n1-also) { --site-rem: ${ROOT_SIZE.replace(/([\d.]+)%/g, (_, n) => `${+(n / 100).toFixed(4)}em`).replace(/rem\b/g, "em")}; } }\n${lean(own("login.css"))}`
  .replace(/\.(n1-login|n1-links|n1-also)\b/g, ":is(#$1, .$1)")
const element = own("element.js")
// The bar's hover dropdowns come from shared/ui/drop-hover.js, written into this file, not imported: the dev sign-in lets a signed-out visitor load only listed files
const hover = lean(site("shared/ui/drop-hover.js")).replace(/^export /gm, "")
// A line that only closes a block joins the one before it, so the file every sign-in loads stays short
const snug = (code) => code.replace(/\n\s*([}\])]+[;,]?)(?=\n)/g, " $1")
const js = snug(`// shared/site-frame.js - The site's bar, footer, and landing background for neon1's other products. Generated by scripts/site-frame.mjs; edit its sources, then run make frame.

import { createPrefs, watch } from "./ui/prefs.js";
import * as loadLine from "./ui/load-line.js";

const CHROME = ${JSON.stringify(chrome)};
const FOOTER = ${JSON.stringify(footer)};
const SHEET = ${JSON.stringify(css)};
const LOGIN = ${JSON.stringify(box)};
{
${lean(part("keys"))}
}
${lean(part("cover"))}
${lean(part("load"))}
${lean(part("menu"))}
${lean(part("drops"))}
${hover}
${element}`)

const file = "shared/site-frame.js"
// Every login stands on this file, so one that doesn't parse stops here. `node --check` lets a broken module through under a .js name, and two branches that each
// add a private method of one name merge without a conflict
const tmp = mkdtempSync(join(tmpdir(), "site-frame-"))
try { writeFileSync(join(tmp, "frame.mjs"), js); execFileSync(process.execPath, ["--check", join(tmp, "frame.mjs")], { stdio: ["ignore", "ignore", "inherit"] }) }
catch { console.error("site-frame: the frame's script doesn't parse"); process.exitCode = 1 }
finally { rmSync(tmp, { recursive: true, force: true }) }
if (process.exitCode) process.exit()
if (mode === "sync") writeFileSync(join(root, file), js)
else if (site(file) !== js) { console.error(`site-frame: ${file} is stale; run make frame`); process.exit(1) }
else console.log("site-frame: the shared file matches its sources")
