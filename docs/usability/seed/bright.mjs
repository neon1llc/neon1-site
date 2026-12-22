#!/usr/bin/env node
// docs/usability/seed/bright.mjs (neon1-site) - Start state for the bright usability tasks B1 to B4
// (docs/usability/scenarios-bright.md): a new Lee family on dev, a week into tutoring, through bright's own scenario
// driver (neon1-bright scripts/replay-scenario.mjs). Each run makes a new family with its own guardian address, so it
// never changes another run's data, and a session starts from a family nobody has touched.
//
// The family lives at real time, with no test clock: the {ago:8d 16:00}, {in:6d 16:00}, and {date:+3d} marks in
// bright-family.jsonl are filled here with moments in the family's time zone before the driver reads the file.
//
// Usage, from neon1-site, with a neon1-bright checkout beside it (feat/bright-experience or anything after it):
//   node docs/usability/seed/bright.mjs --bright ../neon1-bright --plan          (no network: fills and checks the file)
//   MACHINE_KEY=$(security find-generic-password -s neon1/dev-machine-key -w) N1_GATE_STATE=<gate state file> \
//     node docs/usability/seed/bright.mjs --bright ../neon1-bright [--base https://dev.neon1.tech] [--run p01]
// It prints Jordan's sign-in address. Leaves on the test tutor's calendar: one planned session six days out per run.

import { readFileSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";

const HERE = dirname(fileURLToPath(import.meta.url));
const ZONE = "America/New_York";
const DAY = 86_400_000;

/** Minutes a time zone is ahead of UTC at a moment (negative west of Greenwich) */
function offsetMinutes(zone, ms) {
  const p = Object.fromEntries(new Intl.DateTimeFormat("en-US", { timeZone: zone, hourCycle: "h23", year: "numeric", month: "2-digit", day: "2-digit", hour: "2-digit", minute: "2-digit" })
    .formatToParts(new Date(ms)).map((x) => [x.type, x.value]));
  return (Date.UTC(+p.year, +p.month - 1, +p.day, +p.hour, +p.minute) - Math.floor(ms / 60_000) * 60_000) / 60_000;
}

/** The calendar day `n` days from now in the zone, as YYYY-MM-DD */
function dayIn(zone, n, now) {
  const ms = now + n * DAY;
  return new Date(ms + offsetMinutes(zone, ms) * 60_000).toISOString().slice(0, 10);
}

/** That day at HH:MM wall-clock time in the zone, as an ISO moment */
function momentIn(zone, n, hhmm, now) {
  const [h, m] = hhmm.split(":").map(Number);
  const [y, mo, d] = dayIn(zone, n, now).split("-").map(Number);
  const guess = Date.UTC(y, mo - 1, d, h, m);
  return new Date(guess - offsetMinutes(zone, guess) * 60_000).toISOString();
}

/** Fills {ago:Nd HH:MM}, {in:Nd HH:MM}, and {date:+Nd} with real moments, so the family reads as current */
export function fillTimes(text, now = Date.now(), zone = ZONE) {
  return text
    .replace(/\{(ago|in):(\d{1,3})d (\d\d:\d\d)\}/g, (_, dir, n, hhmm) => momentIn(zone, dir === "ago" ? -Number(n) : Number(n), hhmm, now))
    .replace(/\{date:([+-]\d{1,3})d\}/g, (_, n) => dayIn(zone, Number(n), now));
}

async function main() {
  const args = process.argv.slice(2);
  const opt = (name) => { const i = args.indexOf(`--${name}`); return i >= 0 ? args[i + 1] : undefined; };
  const bright = opt("bright");
  if (!bright) { console.error("usage: bright.mjs --bright <neon1-bright checkout> [--plan] [--base URL] [--run tag]"); process.exit(2); }
  const driverPath = resolve(bright, "scripts/replay-scenario.mjs");
  const { parseScenario, resolveCast, runScenario, httpIo } = await import(pathToFileURL(driverPath).href);

  const run = opt("run") ?? `u${Date.now().toString(36)}`;
  const scenario = parseScenario(fillTimes(readFileSync(join(HERE, "bright-family.jsonl"), "utf8")));
  resolveCast(scenario.header, run, opt("tutor-email"));
  const jordan = scenario.header.cast.find((p) => p.key === "jordan").email;

  if (args.includes("--plan")) {
    // No network: every event, with its times filled
    console.log(`${scenario.header.scenario}: ${scenario.events.length} events for ${jordan}`);
    for (const e of scenario.events) console.log(`${String(e.seq).padStart(3)} ${e.actor.padEnd(6)} ${e.op ?? `${e.call.method} ${e.call.path}`}${e.call?.body?.at ? ` at ${e.call.body.at}` : ""}${e.call?.body?.due ? ` due ${e.call.body.due}` : ""}`);
    return;
  }
  const key = process.env.MACHINE_KEY;
  if (!key) { console.error("MACHINE_KEY is not set (security find-generic-password -s neon1/dev-machine-key -w)"); process.exit(2); }
  const base = (opt("base") ?? "https://dev.neon1.tech").replace(/\/$/, "");
  if (!/^https:\/\/dev\./.test(base)) { console.error("bright.mjs: the base must be a dev site"); process.exit(2); }
  const bank = JSON.parse(readFileSync(resolve(bright, "packages/learning/src/items.json"), "utf8")).items;
  // The dev site sits behind a gate: N1_GATE_STATE names a Playwright state file from `n1 signin --surface gate`
  const gate = process.env.N1_GATE_STATE ? Object.fromEntries(JSON.parse(readFileSync(process.env.N1_GATE_STATE, "utf8")).cookies.map((c) => [c.name, c.value])) : {};
  const out = await runScenario(scenario, httpIo(base, key, gate), { bank, log: console.log });
  console.log(`\n${out.results.length} events, ${out.divergences.length} divergences`);
  console.log(`Sign in as Jordan Lee: ${jordan} (the code lands in neon1's test inbox)`);
  process.exit(out.divergences.length ? 1 : 0);
}

if (process.argv[1] && fileURLToPath(import.meta.url) === resolve(process.argv[1])) await main();
