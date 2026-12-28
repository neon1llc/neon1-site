#!/usr/bin/env node

// scripts/kc-crawl.mjs - Crawl built Knowledge Center and blog pages across the required browser matrix.
// Usage: node scripts/kc-crawl.mjs [SITE_DIR] [--base URL] [--output FILE]

import { existsSync, readFileSync, readdirSync, statSync, writeFileSync } from "node:fs"
import { createRequire } from "node:module"
import { dirname, extname, join, relative, resolve, sep } from "node:path"
import { fileURLToPath } from "node:url"


const root = resolve(process.argv[2] && !process.argv[2].startsWith("--") ? process.argv[2] : ".dev-build/site")
const args = process.argv.slice(process.argv[2] && !process.argv[2].startsWith("--") ? 3 : 2)
// The value after a --name option, or the fallback
const option = (name, fallback) => {
  const i = args.indexOf(name)
  return i < 0 ? fallback : args[i + 1]
}
const base = new URL(option("--base", "http://127.0.0.1:4173"))
const output = option("--output", "")
if (!existsSync(root)) throw new Error(`site directory does not exist: ${root}`)

const here = dirname(fileURLToPath(import.meta.url))
const require = createRequire(join(here, "../knowledge/package.json"))
const { chromium, webkit } = require("playwright")
const engines = [["chromium", chromium], ["webkit", webkit]]
const viewports = [["phone", 390], ["desktop", 1440]]
const looks = [["sentinel", "light"], ["sentinel", "dark"], ["matrix", "light"], ["matrix", "dark"]]

// Generated readers' routes are every index page under knowledge and blog.
function pageFiles(dir) {
  if (!existsSync(dir)) return []
  return readdirSync(dir).flatMap((name) => {
    const file = join(dir, name)
    return statSync(file).isDirectory() ? pageFiles(file) : name === "index.html" ? [file] : []
  })
}

const files = [...pageFiles(join(root, "knowledge")), ...pageFiles(join(root, "blog"))].sort()
if (!files.length) throw new Error("no Knowledge Center or blog index pages found")
const routes = files.map((file) => {
  const path = `/${relative(root, dirname(file)).split(sep).join("/")}/`.replace("/knowledge/..", "")
  return { file, path: path === "/./" ? "/" : path }
})
const routeSet = new Set(routes.map((route) => route.path))
const idsByRoute = new Map(routes.map(({ file, path }) => {
  const html = readFileSync(file, "utf8")
  return [path, new Set([...html.matchAll(/\bid=["']([^"']+)["']/g)].map((match) => match[1]))]
}))

// Resolve internal URLs against generated routes and static files without issuing a second browser request.
function localTarget(url) {
  let path = decodeURIComponent(url.pathname)
  if (!path.startsWith("/")) path = `/${path}`
  if (path.endsWith("/")) path += "index.html"
  const file = join(root, path.slice(1))
  if (existsSync(file) && statSync(file).isFile()) return file
  if (!extname(path) && existsSync(join(root, path.slice(1), "index.html"))) return join(root, path.slice(1), "index.html")
  return null
}

const results = []
const findings = []
let sequence = 0
for (const [engineName, engine] of engines) {
  const browser = await engine.launch()
  try {
    for (const [viewportName, width] of viewports) for (const [style, theme] of looks) {
      const context = await browser.newContext({ viewport: { width, height: viewportName === "phone" ? 844 : 900 } })
      await context.addInitScript(({ styleValue, themeValue }) => {
        localStorage.setItem("neon1.style", styleValue)
        localStorage.setItem("neon1.mode", themeValue)
      }, { styleValue: style, themeValue: theme })
      await context.route("**/*", (route) => {
        try {
          if (new URL(route.request().url()).origin !== base.origin) return route.abort()
          return route.fetch().then(async (response) => {
            if (!response.headers()["content-type"]?.includes("text/html")) return route.fulfill({ response })
            const html = (await response.text()).replace(/<meta\b[^>]*http-equiv=["']?refresh[^>]*>/gi, "")
            return route.fulfill({ response, body: html })
          })
        } catch { return route.abort() }
      })
      const page = await context.newPage()
      const errors = []
      page.on("pageerror", (error) => errors.push(error.message))
      for (const route of routes) {
        sequence += 1
        const response = await page.goto(new URL(route.path, base).href, { waitUntil: "domcontentloaded" })
        await page.evaluate(() => document.fonts.ready).catch(() => {})
        const snapshot = await page.evaluate(() => {
          const isVisible = (el) => !!(el.offsetWidth || el.offsetHeight || el.getClientRects().length)
          const links = [...document.querySelectorAll("a[href]")].map((a) => ({
            href: a.href,
            raw: a.getAttribute("href"),
            target: a.getAttribute("target"),
            rel: a.rel,
            classes: [...a.classList],
            ordinary: !a.closest("nav, footer, .menu, .n1-bar, .skip, .n1chat, .kc-card, .kc-path, .kc-next, .kc-actions, .kc-shelves, .kc-toc, .kc-crumbs, .kc-none, .btn, .chip"),
            text: (a.innerText || a.getAttribute("aria-label") || "").trim().slice(0, 100),
            underlined: getComputedStyle(a).textDecorationLine.includes("underline"),
            weight: Number.parseInt(getComputedStyle(a).fontWeight, 10) || 400,
            arrow: [getComputedStyle(a, "::after"), ...[...a.querySelectorAll("*")].map((child) => getComputedStyle(child, "::after"))]
              .some((style) => style.content !== "none" && style.content !== "normal"),
          }))
          return {
            title: document.title.trim(),
            overflow: document.documentElement.scrollWidth > innerWidth + 1 || document.body.scrollWidth > innerWidth + 1,
            width: innerWidth,
            headings: [...document.querySelectorAll("h1,h2,h3,h4,h5,h6")].map((h) => Number(h.tagName.slice(1))),
            images: [...document.images].map((img) => ({ src: img.currentSrc || img.src, hasAlt: img.hasAttribute("alt"), alt: img.alt })),
            tables: [...document.querySelectorAll("table")].map((table) => ({ visible: isVisible(table), width: table.getBoundingClientRect().width, scrollWidth: table.scrollWidth, parentWidth: table.parentElement?.getBoundingClientRect().width })),
            lists: [...document.querySelectorAll("ul,ol")].filter(isVisible).length,
            links,
          }
        })
        const cell = { path: route.path, engine: engineName, viewport: viewportName, style, theme, status: response?.status() ?? 0, ...snapshot, errors: [...errors] }
        results.push(cell)
        errors.length = 0
        if (cell.status < 200 || cell.status >= 400) findings.push({ ...cell, type: "http-status" })
        if (!cell.title) findings.push({ ...cell, type: "missing-title" })
        if (cell.overflow) findings.push({ ...cell, type: "horizontal-overflow" })
        if (cell.headings.length && cell.headings[0] !== 1) findings.push({ ...cell, type: "heading-order", detail: "first heading is not h1" })
        if (cell.headings.some((level, i) => i > 0 && level > cell.headings[i - 1] + 1)) findings.push({ ...cell, type: "heading-order", detail: "heading level skipped" })
        for (const img of cell.images) if (!img.hasAlt) findings.push({ ...cell, type: "image-missing-alt", detail: img.src })
        for (const link of cell.links) {
          const u = new URL(link.href)
          const internal = u.origin === base.origin || ["neon1.tech", "www.neon1.tech"].includes(u.hostname)
          const emailOrPhone = ["mailto:", "tel:"].some((scheme) => link.href.startsWith(scheme))
          const owned = !link.classes.includes("n1chat-ext") && !u.pathname.startsWith("/1NEON")
          if (!internal && !emailOrPhone && link.ordinary) {
            if (link.target !== "_blank" || !/(^|\s)noopener(\s|$)/i.test(link.rel) || !link.classes.includes("ext") || link.underlined || link.weight < 600 || !link.arrow) {
              findings.push({ ...cell, type: "outbound-link-semantics", detail: link })
            }
          } else if (internal && owned && link.ordinary && !link.classes.includes("ext") && !link.underlined) {
            findings.push({ ...cell, type: "internal-link-semantics", detail: link })
          }
          if (!internal || !owned) continue
          const target = localTarget(u)
          if (!target) {
            findings.push({ ...cell, type: "broken-internal-link", detail: link.href })
            continue
          }
          if (!u.hash) continue
          const routePath = routeSet.has(u.pathname) ? u.pathname : u.pathname.endsWith("/") ? u.pathname : `${u.pathname}/`
          const ids = idsByRoute.get(routePath)
          if (ids && !ids.has(decodeURIComponent(u.hash.slice(1)))) findings.push({ ...cell, type: "broken-anchor", detail: link.href })
        }
        if (viewportName === "phone") for (const table of cell.tables) if (table.visible && table.width > width + 1 && table.parentWidth >= width) {
          findings.push({ ...cell, type: "phone-table-overflow", detail: table })
        }
        if (cell.errors.length) findings.push({ ...cell, type: "page-error", detail: cell.errors })
      }
      await context.close()
      console.log(`${engineName} ${viewportName} ${style} ${theme}: ${routes.length} pages`)
    }
  } finally {
    await browser.close()
  }
}

// Verify links after collecting the IDs for every generated page and deduplicate repeat matrix findings.
const unique = new Map()
for (const finding of findings) {
  const detail = typeof finding.detail === "string" ? finding.detail : JSON.stringify(finding.detail ?? "")
  const key = `${finding.type}|${finding.path}|${detail}`
  if (!unique.has(key)) unique.set(key, { path: finding.path, type: finding.type, detail: finding.detail, contexts: new Set() })
  unique.get(key).contexts.add(`${finding.engine}/${finding.viewport}/${finding.style}/${finding.theme}`)
}
const pageReports = routes.map(({ path }) => {
  const checks = results.filter((result) => result.path === path)
  return {
    path,
    renders: checks.length,
    statuses: [...new Set(checks.map((check) => check.status))],
    overflowRenders: checks.filter((check) => check.overflow).length,
    missingTitles: checks.filter((check) => !check.title).length,
    pageErrors: checks.reduce((count, check) => count + check.errors.length, 0),
    images: checks[0]?.images.length ?? 0,
    lists: checks[0]?.lists ?? 0,
    tables: checks[0]?.tables.length ?? 0,
  }
})
const report = {
  base: base.href,
  routes: pageReports,
  runs: results.length,
  findings: [...unique.values()].map((finding) => ({ ...finding, contexts: [...finding.contexts].sort() })),
}
const summary = `kc-crawl: ${routes.length} pages, ${results.length} page-renders, ${report.findings.length} findings`
console.log(summary)
if (output) writeFileSync(output, `${JSON.stringify(report, null, 2)}\n`)
else console.log(JSON.stringify(report, null, 2))
if (report.findings.some(({ type }) => ["http-status", "horizontal-overflow", "broken-internal-link", "broken-anchor", "outbound-link-semantics", "internal-link-semantics", "phone-table-overflow"].includes(type))) process.exitCode = 1
