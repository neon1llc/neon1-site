#!/usr/bin/env node

// scripts/idle.cjs - Measures what the landing's moving backgrounds cost while nobody touches the page.
// Usage: node scripts/idle.cjs [SITE_DIR]          counts, held to a budget (make idle; needs Playwright and its Chromium)
//        node scripts/idle.cjs [SITE_DIR] --gpu    GPU and processor time on a Mac, for before and after on one machine
//        ONLY=<regex> runs the matching states, SECONDS=<n> sets how long each is watched (4, or 20 with --gpu)
//
// Each state is a page left alone: the landing in both looks as it opens, scrolled past, under Settings and the menu, paused,
// and hidden, plus the shared sign-in frame and the 404 page. For each it counts the frames a script asks for, the frames in
// which a visible-size canvas was drawn, timers, and the memory canvases hold. The counts depend on the code, not the machine.
// --gpu runs the same states in Chrome on the Mac's own graphics, with no counting code in the page, and reads each browser
// process's accumulated GPU time from the system (ioreg), so other apps' work is not in it.

"use strict";
const http = require("http");
const fs = require("fs");
const path = require("path");
const { execFileSync } = require("child_process");
const { chromium } = require("playwright");

const args = process.argv.slice(2), GPU = args.includes("--gpu");
const SITE = path.resolve(args.find((a) => !a.startsWith("--")) || "src/app/public");
const SECONDS = +(process.env.SECONDS || (GPU ? 20 : 4)), ONLY = process.env.ONLY ? new RegExp(process.env.ONLY) : null;
const TYPES = { ".html": "text/html", ".js": "text/javascript", ".css": "text/css", ".woff2": "font/woff2", ".webp": "image/webp", ".png": "image/png", ".svg": "image/svg+xml" };
const FRAME = `<!doctype html><html lang="en"><head><meta charset="utf-8"><title>Sign in</title><meta name="viewport" content="width=device-width"><script type="module" src="/shared/site-frame.js"></script></head>
<body style="margin:0"><n1-frame product="1neon" landing><main data-landing-center style="display:grid;place-items:center;min-height:70vh"><h1>Sign in</h1></main></n1-frame></body></html>`;

const server = http.createServer((req, res) => {
  const at = decodeURIComponent(new URL(req.url, "http://local").pathname);
  const send = (type, body, status = 200) => { res.writeHead(status, { "Content-Type": type, "Cache-Control": "no-store" }); res.end(body); };
  if (at === "/__blank") return send("text/html", "<!doctype html><title>blank</title>");
  if (at === "/__frame") return send("text/html", FRAME);
  const file = path.join(SITE, at.endsWith("/") ? at + "index.html" : at);
  if (!file.startsWith(SITE + path.sep) || !fs.existsSync(file) || !fs.statSync(file).isFile()) return send("text/plain", "", 404);
  send(TYPES[path.extname(file)] || "application/octet-stream", fs.readFileSync(file));
});

// In the page, before its own code: the frames asked for, the frames in which each canvas was drawn, timers, and canvases
const probe = () => {
  const n = (window.__idle = { asked: 0, drawn: 0, timers: 0, all: new Set() });
  let frame = 0;
  const raf = window.requestAnimationFrame.bind(window), marked = new WeakMap();
  window.requestAnimationFrame = (f) => raf((t) => { n.asked++; frame = t; f(t); });
  for (const k of ["setTimeout", "setInterval"]) { const real = window[k].bind(window); window[k] = (f, ms, ...a) => real(typeof f === "function" ? (...x) => { n.timers++; f(...x); } : f, ms, ...a); }
  const get = HTMLCanvasElement.prototype.getContext;
  HTMLCanvasElement.prototype.getContext = function (...a) { if (![...n.all].some((r) => r.deref() === this)) n.all.add(new WeakRef(this)); return get.apply(this, a); };
  for (const k of ["fill", "fillRect", "clearRect", "fillText", "drawImage", "stroke"]) {
    const real = CanvasRenderingContext2D.prototype[k];
    // The lens and the rain are two canvases, so a rain step counts as two
    CanvasRenderingContext2D.prototype[k] = function (...a) { const c = this.canvas; if (c.width * c.height > 1e5 && marked.get(c) !== frame) { marked.set(c, frame); n.drawn++; } return real.apply(this, a); };
  }
};

const SETTINGS = async (p) => { await p.locator("[data-n1-settings-open]").first().click(); await p.waitForTimeout(900); };
const MENU = async (p) => { await p.setViewportSize({ width: 390, height: 844 }); await p.waitForTimeout(500); await p.locator("#menuBtn").click(); await p.waitForTimeout(900); }; // a phone's
const HIDE = async (p) => { await p.evaluate(() => { for (const [k, v] of [["hidden", true], ["visibilityState", "hidden"]]) Object.defineProperty(document, k, { value: v, configurable: true }); document.dispatchEvent(new Event("visibilitychange")); }); };
// name, address, look, what to do first, and the most it may do a second: canvas frames drawn, frames asked for; and the MiB its canvases may hold
const STATES = [
  ["blank page", "/__blank", "", null, [0, 0, 0]],
  ["landing", "/", "", null, null],
  ["landing, motion off", "/", "", (p) => p.evaluate(() => { document.documentElement.dataset.motion = "off"; }), [0, 1]],
  ["landing, scrolled past", "/", "", (p) => p.evaluate(() => { document.documentElement.style.scrollBehavior = "auto"; scrollTo(0, innerHeight * 3); }), [0, 1]],
  ["landing, Settings open", "/", "", SETTINGS, [0, 1]],
  ["landing, menu open", "/", "", MENU, [0, 1]],
  ["landing, hidden", "/", "", HIDE, [0, 1]],
  ["landing, hidden a while", "/", "", async (p) => { await HIDE(p); await p.waitForTimeout(31000); }, [0, 1, 0.1]],
  ["matrix", "/", "matrix", null, null],
  ["matrix, paused", "/", "matrix", (p) => p.locator('.rainctl [data-rain="pause"]').click(), [0, 1]],
  ["matrix, scrolled past", "/", "matrix", (p) => p.evaluate(() => { document.documentElement.style.scrollBehavior = "auto"; scrollTo(0, innerHeight * 3); }), [0, 1]],
  ["matrix, Settings open", "/", "matrix", SETTINGS, [0, 1]],
  ["matrix, menu open", "/", "matrix", MENU, [0, 1]],
  ["matrix, hidden", "/", "matrix", HIDE, [0, 1]],
  ["sign-in frame", "/__frame", "", null, null],
  ["sign-in frame, matrix", "/__frame", "matrix", null, null],
];

// Accumulated GPU nanoseconds of the processes under pid, as the system counts them (Apple silicon)
const kids = (pid) => { const rows = execFileSync("ps", ["-axo", "pid=,ppid="], { encoding: "utf8" }).trim().split("\n").map((l) => l.trim().split(/\s+/).map(Number)); const out = [pid]; for (const p of out) for (const [c, up] of rows) if (up === p) out.push(c); return out; };
const gpuNs = (pids) => {
  const text = ["AGXDeviceUserClient", "IGAccelCommandQueue", "AMDRadeonX6000_AMDAccelCommandQueue"].map((c) => execFileSync("ioreg", ["-r", "-l", "-w", "0", "-c", c], { encoding: "utf8", maxBuffer: 1 << 28 })).join("\n");
  let sum = 0;
  for (const part of text.split(/\+-o /)) { const who = /"IOUserClientCreator" = "pid (\d+),/.exec(part); if (who && pids.includes(+who[1])) for (const m of part.matchAll(/"accumulatedGPUTime"\s*=\s*(\d+)/g)) sum += +m[1]; }
  return sum;
};
const cpuSec = (pids) => execFileSync("ps", ["-o", "time=", "-p", pids.join(",")], { encoding: "utf8" }).trim().split("\n").reduce((a, l) => a + l.trim().split(":").reduce((s, v) => s * 60 + +v, 0), 0);

(async () => {
  await new Promise((r) => server.listen(0, "127.0.0.1", r));
  const origin = `http://127.0.0.1:${server.address().port}`, rows = [], over = [];
  const measure = async ([name, url, look, act, most]) => {
    // A launched server, for its process id: Playwright does not give one for a plain launch
    const host = await chromium.launchServer({ channel: GPU ? "chrome" : undefined, args: ["--mute-audio", ...(GPU ? ["--use-angle=metal", "--enable-gpu-rasterization", "--ignore-gpu-blocklist"] : [])] });
    const browser = await chromium.connect(host.wsEndpoint());
    const context = await browser.newContext({ viewport: { width: 1440, height: 900 }, deviceScaleFactor: 2 });
    const page = await context.newPage();
    if (!GPU) await page.addInitScript(probe);
    if (look) await page.addInitScript((v) => { try { localStorage.setItem("neon1.style", v); } catch { /* blank page */ } }, look);
    await page.goto(origin + url, { waitUntil: "load" });
    await page.waitForTimeout(3000);
    if (act) { await act(page); await page.waitForTimeout(1200); }
    if (GPU) {
      const pids = kids(host.process().pid), g = gpuNs(pids), c = cpuSec(pids), t = Date.now();
      await page.waitForTimeout(SECONDS * 1000);
      const s = (Date.now() - t) / 1000;
      rows.push({ state: name, "GPU ms a second": +((gpuNs(pids) - g) / 1e6 / s).toFixed(2), "CPU ms a second": +((cpuSec(pids) - c) * 1000 / s).toFixed(1) });
    } else {
      const read = () => page.evaluate(() => ({ asked: __idle.asked, drawn: __idle.drawn, timers: __idle.timers, mib: [...__idle.all].map((r) => r.deref()).filter(Boolean).reduce((s, c) => s + c.width * c.height * 4, 0) / 1048576 }));
      const a = await read(); await page.waitForTimeout(SECONDS * 1000); const b = await read();
      const rate = (k) => +((b[k] - a[k]) / SECONDS).toFixed(1), row = { state: name, drawn: rate("drawn"), asked: rate("asked"), timers: rate("timers"), "canvas MiB": +b.mib.toFixed(1) };
      rows.push(row);
      if (most && (row.drawn > most[0] || row.asked > most[1] || (most[2] !== undefined && b.mib > most[2]))) over.push(name);
    }
    await browser.close(); await host.close();
  };
  // States that keep moving, and every state with --gpu, are watched one at a time; the still ones should do nothing, so four share the machine
  const all = STATES.filter(([name]) => !ONLY || ONLY.test(name)), alone = all.filter((s) => GPU || !s[4]), rest = all.filter((s) => !alone.includes(s));
  for (const s of alone) await measure(s);
  await Promise.all(Array.from({ length: 4 }, async () => { for (let s; (s = rest.shift());) await measure(s); }));
  rows.sort((a, b) => STATES.findIndex(([n]) => n === a.state) - STATES.findIndex(([n]) => n === b.state));
  server.close();
  console.table(rows);
  if (over.length) { console.error(`idle: over budget: ${over.join("; ")}`); process.exitCode = 1; }
})();
