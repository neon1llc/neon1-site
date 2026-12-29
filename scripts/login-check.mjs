#!/usr/bin/env node

// scripts/login-check.mjs - Checks that a product's login is the shared login box (scripts/site-frame/login.css) and nothing else: the same parts in the same
// order, and each part the same size, place, type, and color as in a plain page that has only the shared styles. In two looks, on a phone and a desktop.
// Usage: node scripts/login-check.mjs SITE_DIR [login address...]
//   With no address it checks its own sample, which is the markup a product copies. HEADERS='{"cookie":"…"}' goes with each request (dev's gate).

import { execFileSync } from "node:child_process"
import { cpSync, existsSync, mkdtempSync, readFileSync, rmSync, statSync } from "node:fs"
import { createServer } from "node:http"
import { createRequire } from "node:module"
import { tmpdir } from "node:os"
import { extname, join, normalize } from "node:path"
import { fileURLToPath } from "node:url"
import { edges } from "./login-edges.mjs"

const { chromium } = createRequire(join(process.cwd(), "x.js"))("playwright")
const [root, ...targets] = process.argv.slice(2)
if (!root) { console.error("usage: login-check.mjs SITE_DIR [address...]"); process.exit(1) }

// What a product writes. Its logo, words, and links are its own; the class names and their order are the design
const SAMPLE = `<section class="n1-login" data-landing-center>
  <h1 class="n1-logo"><svg viewBox="0 0 64 64" role="img" aria-label="sample"><circle cx="32" cy="32" r="30" fill="currentColor"/></svg></h1>
  <h2 class="n1-name">Client portal</h2>
  <p class="n1-lead">Sign in to your account.</p>
  <form>
    <div class="n1-field"><label for="email">Email address</label><input id="email" type="email"><span class="n1-aside"><label><input type="checkbox" checked>remember me</label></span></div>
    <button class="n1-go" type="submit">Continue</button>
    <p class="n1-hint">Sign in with a code sent to your email, or with a passkey.</p>
  </form>
  <nav class="n1-more" aria-label="Other ways in"><a href="#">Create an account</a><a href="#">Try it yourself</a><a href="#">Walkthrough</a></nav>
</section>
<nav class="n1-links" aria-label="Public pages" data-landing-quiet><a href="#">FAQs</a></nav>`
const PAGE = `<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><title>login</title>
<link rel="stylesheet" href="/shared/neon1.css"><link rel="stylesheet" href="/shared/pairs.css"><script type="module" src="/shared/site-frame.js" blocking="render"></script>
<style>body { margin: 0; } :root:not([data-effects="matrix"]) { --mono: var(--sans); }</style></head><body><n1-frame product="site" landing><main>${SAMPLE}</main></n1-frame></body></html>`

// A built copy, since the desktop size is applied when the site is built
const site = mkdtempSync(join(tmpdir(), "login-check-"))
process.on("exit", () => rmSync(site, { recursive: true, force: true }))
cpSync(root, site, { recursive: true })
execFileSync(process.execPath, [fileURLToPath(new URL("bundle.mjs", import.meta.url)), site], { stdio: "ignore" })
const TYPES = { ".html": "text/html", ".js": "text/javascript", ".mjs": "text/javascript", ".css": "text/css", ".svg": "image/svg+xml", ".woff2": "font/woff2" }
const server = createServer((req, res) => {
  const path = normalize(decodeURIComponent(new URL(req.url, "http://x").pathname))
  if (path === "/login.html") return res.writeHead(200, { "content-type": "text/html" }).end(PAGE)
  const file = join(site, path)
  if (!existsSync(file) || statSync(file).isDirectory()) return res.writeHead(404).end()
  res.writeHead(200, { "content-type": TYPES[extname(file)] || "application/octet-stream" }).end(readFileSync(file))
})
await new Promise((up) => server.listen(0, "127.0.0.1", up))
const sample = `http://127.0.0.1:${server.address().port}/login.html`

// Each part's place from the box's own corner, its size, and how it is drawn. A height or a top that follows from the words is left out
function read() {
  const boxes = [...document.querySelectorAll(".n1-login")], box = boxes[0]
  if (boxes.length !== 1) return { faults: [`${boxes.length} login boxes on the page, not 1`] }
  const faults = [], from = box.getBoundingClientRect(), parts = {}
  const order = ["n1-logo", "n1-name", "n1-lead", "alert", "form", "n1-more"]
  const kind = (el) => order.find((c) => el.classList.contains(c)) ?? (el.matches("[role=alert], .n1-note") ? "alert" : el.localName === "form" ? "form" : "")
  let last = 0
  for (const el of box.children) {
    if (el.matches("script, template, [hidden], .sr, .visually-hidden") || (el.childElementCount === 0 && !el.textContent.trim())) continue
    const at = order.indexOf(kind(el))
    if (at < 0) faults.push(`<${el.localName} class="${el.className}"> is not a part of the login box`)
    else if (at < last) faults.push(`${order[at]} comes after ${order[last]}`)
    else last = at
  }
  for (const need of ["h1.n1-logo", "h2.n1-name", ".n1-lead", "form"]) if (!box.querySelector(`:scope > ${need}`)) faults.push(`no ${need}`)
  const logo = box.querySelector(".n1-logo")
  if (logo && !logo.querySelector("svg")) faults.push("the logo is not drawn")
  if (box.querySelectorAll(".n1-go").length > 1) faults.push("more than one filled button")
  // Whatever comes last keeps clear of the box's edge
  const shown = [...box.querySelectorAll("form > *, .n1-lead, [role=alert], .n1-more > *")].filter((el) => el.checkVisibility() && el.getClientRects().length)
  const clear = from.bottom - Math.max(...shown.map((el) => el.getBoundingClientRect().bottom))
  if (clear < 6) faults.push(`its last line is ${Math.round(clear)}px from the box's edge`)
  faults.push(...edges(box))
  if (document.documentElement.scrollWidth > innerWidth) faults.push("the page scrolls sideways")
  faults.push(...middle())
  // Links in one row stand on one line, whether each is a link or a button
  for (const row of document.querySelectorAll(".n1-more, .n1-links")) {
    const words = [...row.children].map((el) => { const r = document.createRange(); r.selectNodeContents(el); return r.getBoundingClientRect().top })
    if (words.some((a) => words.some((b) => Math.abs(a - b) > 0.1 && Math.abs(a - b) < 12))) faults.push(`the links in ${row.className} don't stand on one line`)
    if (innerWidth > 1040 && words.some((a) => Math.abs(a - words[0]) >= 12)) faults.push(`the links in ${row.className} wrap on a desktop`)
  }
  const add = (name, el, what) => {
    if (!el) return
    const r = el.getBoundingClientRect(), c = getComputedStyle(el), px = (n) => Math.round(n * 2) / 2
    const all = { left: px(r.left - from.left), top: px(r.top - from.top), width: px(r.width), height: px(r.height), face: c.fontFamily.split(",")[0], size: c.fontSize, weight: c.fontWeight, align: c.textAlign, color: c.color, ground: c.backgroundColor,
      edge: `${c.borderTopWidth} ${c.borderTopColor}`, round: c.borderTopLeftRadius, shadow: c.boxShadow, pad: c.padding, space: c.letterSpacing }
    parts[name] = { ...parts[name], ...Object.fromEntries(what.map((k) => [k, all[k]])) }
  }
  const type = ["face", "size", "weight", "align", "color", "space"], drawn = ["ground", "edge", "round"]
  add("box", box, ["width", ...drawn, "shadow"])
  // Words that every login shares are the same words
  const say = (name, el) => { if (el?.textContent.trim()) parts[name] = { ...parts[name], wording: el.textContent.trim() } }
  if (box.querySelector("input[type=email]")) say("label", box.querySelector(".n1-field:has(input[type=email]) > label"))
  say("words beside the label", box.querySelector(".n1-aside"))
  say("hint", box.querySelector(".n1-hint"))
  add("logo", logo, ["left", "top", "width", "height", "color"])
  add("name", box.querySelector(".n1-name"), ["left", "top", "width", ...type])
  add("lead", box.querySelector(".n1-lead"), ["left", "width", ...type])
  add("label", box.querySelector(".n1-field > label"), ["left", ...type])
  add("field", box.querySelector(".n1-field > input:not(.n1-code)"), ["left", "width", "height", ...type, ...drawn])
  add("button", box.querySelector(".n1-go:not(:disabled)"), ["left", "width", "height", "face", "size", "weight", "color", ...drawn, "shadow"])
  // The space from the last field to the button
  const field = [...box.querySelectorAll("form > .n1-field")].pop(), go = field?.nextElementSibling
  if (go?.matches(".n1-go")) parts["space over the button"] = { height: Math.round((go.getBoundingClientRect().top - field.getBoundingClientRect().bottom) * 2) / 2 }
  add("hint", box.querySelector(".n1-hint"), ["left", "width", ...type])
  add("other ways in", box.querySelector(".n1-more:has(> *)"), ["left", "width", "pad", "edge"])
  add("a link", box.querySelector(".n1-more :is(a, button)"), ["height", "face", "size", "weight", "color"])
  // The row of public pages, where a product has one: its place under the box and how a link is drawn
  const row = document.querySelector(".n1-links")
  if (row) {
    if (!row.hasAttribute("data-landing-quiet")) faults.push("the links under the box don't hold the background off their words")
    if (row.querySelector("a")?.textContent.trim() !== "FAQs") faults.push("the links under the box don't start with FAQs")
    add("a link under the box", row.querySelector("a"), ["height", "face", "size", "weight", "color", "space"])
    if (row.previousElementSibling === box) parts["the links"] = { "space under the box": Math.round((row.getBoundingClientRect().top - from.bottom) * 2) / 2 }
  }
  return { faults, parts }
}

// The first screen: the box and everything under it are one group, with the same space above and below it between the bar and the window's bottom, where the
// footer starts. Measured to what is drawn, so the words of a link and not its tap room
function middle() {
  const main = document.querySelector(".n1-login").parentElement, shadow = document.querySelector("n1-frame")?.shadowRoot
  if (!shadow) return ["no neon1 frame around the login"]
  scrollTo(0, 0)
  const range = document.createRange(), drawn = []
  for (const el of main.children) {
    if (!el.checkVisibility() || !el.getClientRects().length) continue
    if (el.matches(".n1-login")) { drawn.push(el.getBoundingClientRect()); continue }
    range.selectNodeContents(el)
    const boxed = getComputedStyle(el).borderTopWidth !== "0px"
    if (boxed) drawn.push(el.getBoundingClientRect())
    else { const words = document.createTreeWalker(el, NodeFilter.SHOW_TEXT); while (words.nextNode()) { range.selectNodeContents(words.currentNode); drawn.push(...range.getClientRects()) } }
  }
  const bar = shadow.querySelector(".under-bar").getBoundingClientRect(), foot = shadow.querySelector("footer").getBoundingClientRect()
  const above = Math.min(...drawn.map((r) => r.top)) - bar.bottom, below = foot.top - Math.max(...drawn.map((r) => r.bottom)), out = []
  const left = Math.min(...drawn.map((r) => r.left)), right = document.documentElement.clientWidth - Math.max(...drawn.map((r) => r.right))
  if (Math.abs(above - below) > 2) out.push(`${above.toFixed(1)}px above the login and ${below.toFixed(1)}px below it`)
  if (Math.abs(left - right) > 1) out.push(`${left.toFixed(1)}px left of the login and ${right.toFixed(1)}px right of it`)
  if (above < 20) out.push(`the login is ${above.toFixed(1)}px from the bar`)
  if (foot.top < innerHeight - 0.5) out.push(`the footer shows ${(innerHeight - foot.top).toFixed(1)}px before a scroll`)
  return out
}

// Matrix behind a login: the landing's rain, dimmer, and never its rabbit
function rain() {
  const shadow = document.querySelector("n1-frame")?.shadowRoot, out = []
  for (const id of ["rain", "lens"]) {
    const el = shadow?.getElementById(id)
    if (!el || !el.width) out.push(`Matrix's ${id} is not drawn`)
    else if (getComputedStyle(el).opacity !== "0.6") out.push(`Matrix's ${id} is at opacity ${getComputedStyle(el).opacity}, not 0.6`)
  }
  return out
}

const headers = JSON.parse(process.env.HEADERS || "{}")
const browser = await chromium.launch(), wrong = []
const SIZES = { phone: { viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true }, desktop: { viewport: { width: 1440, height: 900 } } }
async function look(url, size, theme) {
  const context = await browser.newContext({ ...SIZES[size], reducedMotion: "reduce", ignoreHTTPSErrors: false })
  const here = new URL(url).origin
  await context.addCookies([{ name: "n1_look", value: `${theme}.100.f`, url: here }])
  if (url !== sample && Object.keys(headers).length) await context.route(`${here}/**`, (route) => route.continue({ headers: { ...route.request().headers(), ...headers } }))
  const page = await context.newPage()
  await page.addInitScript(`window.edges = ${edges}; window.middle = ${middle}`)
  await page.goto(url)
  const found = await page.waitForSelector(".n1-login", { timeout: 15000 }).catch(() => null)
  // An address in the field brings out remember me
  const mail = page.locator(".n1-login input[type=email]")
  if (found && await mail.count()) await mail.first().fill("jordan@company.example")
  if (found) { await page.evaluate(() => document.fonts.ready); await page.waitForTimeout(900) }
  const got = found ? await page.evaluate(read) : { faults: ["no login box on the page"] }
  // The same box at the smallest and largest Controls and Content, and on the narrowest phone
  if (found) for (const [ctl, content, width, height = 844] of [[0.5, 0.5], [1.5, 0.5], [0.5, 1.5], [1.5, 1.5], [1.5, 1.5, 320], [1, 1, 320], [1, 1, 844, 390], [1, 1, 375, 553]]) {
    if (width && size === "desktop") continue
    // A phone reports the old zoom for a moment after its size changes
    if (width) { await page.setViewportSize({ width, height }); await page.waitForFunction(([w, h]) => innerWidth === w && innerHeight === h, [width, height], { timeout: 5000 }).catch(() => got.faults.push(`${width} by ${height}: the page is wider than the screen`)) }
    const over = await page.evaluate(([ctl, content]) => {
      const box = document.querySelector(".n1-login")
      for (const el of box.parentElement.children) { el.style.setProperty("--ctl-user", ctl); el.style.setProperty("--content-user", content) }
      return [...edges(box), ...middle()]
    }, [ctl, content])
    got.faults.push(...over.map((fault) => `Controls ${ctl * 100}, Content ${content * 100}${width ? `, ${width} by ${height}` : ""}: ${fault}`))
  }
  if (found && theme.startsWith("matrix")) got.faults.push(...await page.evaluate(rain))
  await context.close()
  return got
}
// One shadow is the other when only its lengths differ, by no more than a tenth: a product's root size moves them that much
const sameShadow = (a = "", b = "") => {
  const px = /-?[\d.]+px/g, [x, y] = [a, b].map((v) => (v.match(px) ?? []).map(parseFloat))
  return a.replace(px, "") === b.replace(px, "") && x.every((n, i) => Math.abs(n - y[i]) <= Math.abs(y[i]) / 10)
}
const jobs = Object.keys(SIZES).flatMap((size) => ["sentinel.light", "matrix.dark", "matrix.light"].map((theme) => ({ size, theme })))
await Promise.all(jobs.map(async ({ size, theme }) => {
  const right = await look(sample, size, theme)
  if (right.faults.length) return wrong.push(`the sample, ${theme} ${size}: ${right.faults.join("; ")}`)
  for (const url of targets) {
    const got = await look(url, size, theme), at = `${url}, ${theme} ${size}`
    for (const fault of got.faults) wrong.push(`${at}: ${fault}`)
    for (const [part, has] of Object.entries(got.parts ?? {})) for (const [key, value] of Object.entries(has)) {
      const want = right.parts[part]?.[key], near = typeof value === "number" ? Math.abs(value - want) <= 0.5 : key === "shadow" && sameShadow(value, want)
      if (value !== want && !near) wrong.push(`${at}: the ${part}'s ${key} is ${value}, not ${want}`)
    }
  }
}))
await browser.close()
server.close()
if (wrong.length) { console.error(`login-check: ${wrong.length} differences\n  ${wrong.join("\n  ")}`); process.exit(1) }
console.log(`login-check: ${targets.length ? `${targets.length} login${targets.length > 1 ? "s" : ""} match` : "the sample matches"} the shared design`)
