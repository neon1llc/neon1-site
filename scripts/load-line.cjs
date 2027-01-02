#!/usr/bin/env node
// scripts/load-line.cjs - The loading line on the bar's bottom edge (js/frame.js, shared/ui/load-line.js) is a thin line at
// rest and loads on every page change or real wait, in the theme's color, easing in and out, on the landing as on every page. Checked in a browser: unseen at rest, in each of the
// twelve looks on a computer and a phone while a wait is held, on a link pressed to a slow page and not on a link to a
// place on this page, nothing for a wait under 150 ms, no fill after a failed one, still with reduced motion, and at rest
// again after Back. Usage: node scripts/load-line.cjs [SITE_DIR] (needs Playwright; BROWSER=webkit for Safari's engine)
const path = require("path")
const playwright = require("playwright")
const { serve } = require("./static-server.cjs")

const root = path.resolve(process.argv[2] || path.join(__dirname, "../src/app/public"))
const engine = process.env.BROWSER || "chromium"
const SLOW_MS = 2500
const THEMES = ["sentinel", "matrix", "harbor", "ember", "dusk", "ink"]
const BLENDS = ["harbor", "ember", "dusk", "ink"]
const sleep = (ms) => new Promise((r) => setTimeout(r, ms))

// What the line is right now, as a visitor would see it
const read = () => {
  const bar = document.querySelector(".n1-bar"), line = bar.querySelector(":scope > .load-line")
  if (!line) return null
  const c = getComputedStyle(line), r = line.getBoundingClientRect(), b = bar.getBoundingClientRect()
  // The line is painted by its first background layer: one color, or the theme's blend of several
  const inks = c.backgroundImage.split(/,\s*(?=(?:repeating-)?linear-gradient)/)[0].match(/(?:rgba?|color|oklab|oklch)\([^)]*\)/g) || []
  const [red, green, blue, alpha = 1] = (inks[0]?.match(/[\d.]+/g) || []).map(Number)
  return { phase: line.dataset.phase, shown: c.display !== "none" && r.width > 0 && r.height > 0, blend: /gradient\((?:to |-?[\d.]+deg)/.test(c.backgroundImage), color: [red, green, blue, alpha], height: r.height,
    width: r.width, gap: Math.abs(b.bottom - r.bottom), left: r.left, transition: c.transitionDuration, load: Number(line.style.getPropertyValue("--load")), role: line.getAttribute("role"),
    ground: getComputedStyle(bar).backgroundColor, light: bar.classList.contains("light") }
}

async function main() {
  const { base, server } = await serve(root, { answer: async (p) => { if (p !== "/slow-page") return null; await sleep(SLOW_MS); return { body: "<!doctype html><title>slow</title><p>here</p>" } } })
  const browser = await playwright[engine].launch()
  const faults = []
  const fail = (where, what) => faults.push(`${where}: ${what}`)
  const open = async (look, options = {}) => {
    const context = await browser.newContext({ viewport: { width: 1280, height: 720 }, ...options })
    if (look) await context.addInitScript((saved) => { try { localStorage.setItem("neon1.prefs", JSON.stringify(saved)) } catch { /* blocked */ } }, look)
    const page = await context.newPage()
    await page.goto(base + "/", { waitUntil: "load" })
    // The landing settles its address once, and the frame's module brings the line
    await page.waitForFunction(() => !!window.n1Load && !!document.querySelector(".n1-bar > .load-line"), null, { timeout: 15000 })
    await page.waitForTimeout(600)
    return page
  }

  // ---- Every look, on a computer and a phone: a thin line at rest, then the theme's own color on the bar's bottom edge ----
  const looks = ["computer", "phone"].flatMap((device) => THEMES.flatMap((theme) => ["light", "dark"].map((mode) => ({ device, theme, mode }))))
  const checkLook = async ({ device, theme, mode }) => {
    const where = `${device}, ${theme} ${mode}`
    const page = await open({ theme, mode }, device === "phone" ? { ...playwright.devices["iPhone 15"], defaultBrowserType: undefined } : {})
    const rest = await page.evaluate(read)
    if (!rest || rest.phase !== "rest" || (rest.shown ? rest.height > 1.5 : !BLENDS.includes(theme))) fail(where, "no thin line on a page at rest")
    await page.evaluate(() => { window.n1Load.hold(new Promise((r) => setTimeout(r, 3000))) })
    await page.waitForTimeout(900)
    const on = await page.evaluate(read)
    if (on.phase !== "loading" || !on.shown) fail(where, "no line while a wait is held")
    else {
      if (on.gap > 0.5 || on.left > 0.5) fail(where, `the line is ${on.gap}px off the bar's bottom edge, ${on.left}px off its left`)
      if (on.height < 2 || on.height > 4) fail(where, `the line is ${on.height}px tall`)
      if (on.role !== "progressbar") fail(where, "the line isn't a progress bar to a screen reader")
      const blended = BLENDS.includes(theme)
      if (blended !== on.blend) fail(where, blended ? "the line isn't the theme's blend" : "the line has a blend in a theme without one")
      // A flat line must stand out from the bar it is on: its color differs from the bar's ground
      const ground = (on.ground.match(/[\d.]+/g) || []).map(Number)
      if (!on.blend && (on.color[3] < 0.9 || Math.max(...on.color.slice(0, 3).map((v, i) => Math.abs(v - ground[i]))) < 60)) fail(where, `the line's color ${on.color} is lost on the bar's ${on.ground}`)
    }
    await page.waitForTimeout(3000)
    const after = await page.evaluate(read)
    if (after.phase !== "rest") fail(where, "the line stays after the wait is over")
    await page.context().close()
  }
  // Four pages at a time: each mostly waits
  await Promise.all([0, 1, 2, 3].map(async () => { while (looks.length) await checkLook(looks.shift()) }))

  // ---- It fades in, and out where it stands, even after a wait longer than a press is remembered (shared/ui/changes.js) ----
  {
    const page = await open({ theme: "harbor", mode: "light" })
    const seen = await page.evaluate(async () => {
      const bar = document.querySelector(".n1-bar"), all = []
      const look = () => { const line = bar.querySelector(":scope > .load-line"); all.push({ phase: line.dataset.phase, line: Number(getComputedStyle(line).opacity), rule: Number(getComputedStyle(bar, "::after").opacity) }) }
      let on = true; const each = () => { look(); if (on) requestAnimationFrame(each) }; each()
      await window.n1Load.hold(new Promise((r) => setTimeout(r, 6000))); await new Promise((r) => setTimeout(r, 900)); on = false
      return all
    })
    const between = (phase, part) => seen.some((s) => s.phase === phase && s[part] > 0.05 && s[part] < 0.95)
    if (!between("loading", "line")) fail("a line coming in", "it showed at once instead of fading in")
    if (!between("leaving", "line")) fail("a line going", "it went at once instead of fading out")
    if (!between("loading", "rule") || !between("leaving", "rule")) fail("the bar's blend", "it went or came back at once instead of fading")
    await page.context().close()
  }

  // ---- What counts as a wait ----
  {
    const page = await open()
    const quiet = await page.evaluate(async () => {
      const seen = []; const stop = window.n1Load.subscribe(() => seen.push(window.n1Load.state().phase))
      await window.n1Load.hold(new Promise((r) => setTimeout(r, 60))); await new Promise((r) => setTimeout(r, 400))
      const quick = seen.filter((p) => p !== "rest").length; seen.length = 0
      await window.n1Load.hold(new Promise((_, no) => setTimeout(no, 500))).catch(() => {}); await new Promise((r) => setTimeout(r, 100))
      const failed = seen.includes("filling")
      const here = document.createElement("a"); here.href = "#services"; document.body.append(here); here.click(); await new Promise((r) => setTimeout(r, 400))
      const place = window.n1Load.state().phase; stop(); return { quick, failed, place }
    })
    if (quiet.quick) fail("a wait under 150 ms", "the line showed")
    if (quiet.failed) fail("a failed wait", "the line filled as if it had arrived")
    if (quiet.place !== "rest") fail("a link to a place on this page", "the line started")
    // A real press on a link to a page that answers slowly; the samples are read on the page it lands on
    await page.evaluate((reader) => {
      const link = document.createElement("a"); link.href = "/slow-page"; link.id = "slow-link"; link.textContent = "slow"; document.querySelector("main").prepend(link)
      const now = new Function(`return (${reader})()`)
      // Timed from the press itself, which comes a moment after this
      link.addEventListener("click", () => { for (const at of [100, 1200]) setTimeout(() => sessionStorage.setItem(`load-line-${at}`, JSON.stringify(now())), at) })
    }, read.toString())
    await page.click("#slow-link", { noWaitAfter: true })
    await page.waitForURL(/slow-page/)
    const [early, later] = await page.evaluate(() => [100, 1200].map((at) => JSON.parse(sessionStorage.getItem(`load-line-${at}`))))
    if (early?.phase !== "loading") fail("a pressed link", `no line as soon as it was pressed (${JSON.stringify(early)})`)
    if (!later?.shown || later.phase !== "loading") fail("a pressed link", "no line while the next page was on its way")
    await page.goBack()
    await page.waitForFunction(() => !!window.n1Load, null, { timeout: 15000 })
    await page.waitForTimeout(1500)
    if ((await page.evaluate(read))?.phase !== "rest") fail("Back", "the line is still loading on the page come back to")
    await page.context().close()
  }

  // ---- Reduced motion: the line shows where things stand and holds still ----
  {
    const page = await open(null, { reducedMotion: "reduce" })
    await page.evaluate(() => { window.n1Load.hold(new Promise((r) => setTimeout(r, 3000))) })
    await page.waitForTimeout(400)
    const a = await page.evaluate(read)
    await page.waitForTimeout(1200)
    const b = await page.evaluate(read)
    if (!a.shown) fail("reduced motion", "no line while a wait is held")
    if (parseFloat(a.transition) !== 0 || a.load !== b.load || a.width !== b.width) fail("reduced motion", "the line moves")
    await page.context().close()
  }

  await browser.close()
  server.close()
  if (faults.length) { console.error(`load-line (${engine}): ${faults.length} faults\n  ${faults.join("\n  ")}`); process.exit(1) }
  console.log(`load-line (${engine}): a thin line at rest, the theme's color in 12 looks on a computer and a phone, every page change, still with reduced motion`)
}
main().catch((e) => { console.error(e); process.exit(1) })
