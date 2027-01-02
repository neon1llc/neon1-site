// scripts/sent-line.test.mjs - Checks the browser name and major version in the "Sent with it" line, by running
// the page's script against stubs for each user agent.
// Usage: node --test scripts/sent-line.test.mjs

import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import vm from "node:vm";

const script = new vm.Script(readFileSync(new URL("../src/app/public/js/sent-line.js", import.meta.url), "utf8"));

// The browser part of the line the script writes for one user agent
const named = (userAgent) => {
  const line = { id: "rb-sent", textContent: "" };
  script.runInNewContext({
    navigator: { userAgent },
    document: { currentScript: { previousElementSibling: line }, referrer: "", documentElement: {}, addEventListener() {} },
    location: { origin: "https://neon1.com" },
    getComputedStyle: () => ({ getPropertyValue: () => "0" }),
    innerWidth: 1280,
    innerHeight: 800,
  });
  return /mode, (.*) with its full version, and a 1280 by 800 window\.$/.exec(line.textContent)?.[1];
};

const desktop = "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko)";
const iphone = "Mozilla/5.0 (iPhone; CPU iPhone OS 17_7 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko)";

const agents = [
  ["Edge", `${desktop} Chrome/131.0.0.0 Safari/537.36 Edg/131.0.2903.86`, "Edge 131"],
  ["the older Edge", `${desktop} Chrome/70.0.3538.102 Safari/537.36 Edge/18.19042`, "Edge 18"],
  ["Edge on iPhone", `${iphone} Version/17.0 EdgiOS/124.0.2478.50 Mobile/15E148 Safari/604.1`, "Edge 124"],
  ["DuckDuckGo on a Mac", "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.5 Safari/605.1.15 Ddg/17.5", "DuckDuckGo 17"],
  ["Opera", `${desktop} Chrome/130.0.0.0 Safari/537.36 OPR/115.0.0.0`, "Opera 115"],
  ["Chrome", `${desktop} Chrome/131.0.0.0 Safari/537.36`, "Chrome 131"],
  ["Firefox", "Mozilla/5.0 (Windows NT 10.0; Win64; x64; rv:133.0) Gecko/20100101 Firefox/133.0", "Firefox 133"],
  ["Safari", "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.6 Safari/605.1.15", "Safari 17"],
  ["Chrome on iPhone", `${iphone} CriOS/131.0.6778.73 Mobile/15E148 Safari/604.1`, "Chrome 131"],
  ["Firefox on iPhone", `${iphone} FxiOS/133.0 Mobile/15E148 Safari/605.1.15`, "Firefox 133"],
  ["an unknown agent", "curl/8.7.1", "your browser"],
  ["an empty agent", "", "your browser"],
];

for (const [label, userAgent, expected] of agents) {
  test(`names ${label}`, () => assert.equal(named(userAgent), expected));
}
