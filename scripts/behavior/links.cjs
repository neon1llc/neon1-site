// scripts/behavior/links.cjs - How links look, in every theme.

"use strict";
const fs = require("fs");
const path = require("path");
const { SITE, check, expect, open } = require("./harness.cjs");

// One link rule in every look: a link that stays on neon1 is underlined at about half color and takes the full color on hover; a link that
// leaves (a.ext) is bold, never underlined, even on hover
for (const [style, mode] of [["sentinel", "light"], ["sentinel", "dark"], ["matrix", "light"], ["matrix", "dark"]]) {
  check("browser", `links: internal links dim-underline and brighten on hover, outbound links never underline (${style}, ${mode})`, async () => {
    const { page, context } = await open({ init: ([s, m]) => { try { localStorage.setItem("neon1.style", s); localStorage.setItem("neon1.mode", m); localStorage.setItem("neon1.theme.shared", "1"); } catch {} }, initArg: [style, mode] });
    try {
      await page.waitForLoadState("load");
      const alpha = (c) => { const m = c.match(/\/\s*([\d.]+)/) || c.match(/rgba\([^)]*,\s*([\d.]+)\)/); return m ? +m[1] : 1; };
      const look = (sel) => page.locator(sel).first().evaluate((a) => { const c = getComputedStyle(a); return { line: c.textDecorationLine, color: c.textDecorationColor, weight: +c.fontWeight }; });
      const SAMPLES = [["internal", ".legal a:not(.ext)"], ["internal", ".foot a:not(.ext)"], ["internal", "#contact .fit a:not(.ext, [class])"], ["outbound", "main a.ext"]].filter(() => true);
      for (const [kind, sel] of SAMPLES) {
        if (!(await page.locator(sel).count())) continue;
        const loc = page.locator(sel).first();
        await loc.scrollIntoViewIfNeeded();
        const rest = await look(sel);
        await loc.hover({ force: true });
        await page.waitForTimeout(400);
        const over = await look(sel);
        if (kind === "internal") {
          expect(rest.line.includes("underline"), `${sel}: an internal link is not underlined`, rest);
          expect(alpha(rest.color) > 0.4 && alpha(rest.color) < 0.7, `${sel}: the underline is not dimmed at rest`, rest);
          expect(alpha(over.color) === 1, `${sel}: the underline does not reach full color on hover`, over);
        } else {
          expect(rest.line === "none" && over.line === "none" && rest.weight >= 500, `${sel}: an outbound link is underlined or light`, { rest, over });
        }
      }
    } finally { await context.close(); }
  });
}

// A link's title keeps every space: a flex or grid box turns a text run and the element beside it (the arrow's last word) into separate items and
// drops the space between them ("Secure,Go"), so no such box may hold words on both sides of a space. A phone gets its own rules (pointer: coarse), so it
// is checked as a touch device as well as at desktop width
check("browser", "links: no flex or grid box swallows the space between a link's words and its arrow word, on a phone or a desktop", async () => {
  const PAGES = ["/", "/knowledge/", "/knowledge/company/whats-new/", "/blog/"].filter((p) => fs.existsSync(path.join(SITE, p, "index.html")));
  for (const phone of [true, false]) {
    for (const url of PAGES) {
      const { page, context } = await open(phone ? { viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true } : {}, url);
      try {
        await page.waitForLoadState("load");
        const lost = await page.evaluate(() => {
          const words = (n) => /\S/.test(n.textContent || "");
          const flat = /flex|grid/;
          const found = [];
          for (const a of document.querySelectorAll("a.ext, a.n1chat-link")) {
            for (const e of [a, ...a.querySelectorAll("*")]) {
              if (!flat.test(getComputedStyle(e).display)) continue;
              const kids = [...e.childNodes];
              kids.forEach((n, i) => {
                const [next, prev] = [kids[i + 1], kids[i - 1]];
                const apart = (/\s$/.test(n.data || "") && next && next.nodeType === 1 && words(next)) || (/^\s/.test(n.data || "") && prev && prev.nodeType === 1 && words(prev));
                if (n.nodeType === 3 && /\S/.test(n.data) && apart) found.push(`${e.tagName.toLowerCase()}.${e.className}: ${e.textContent.replace(/\s+/g, " ").trim().slice(0, 60)}`);
              });
            }
          }
          return [...new Set(found)];
        });
        expect(!lost.length, `${url} (${phone ? "phone" : "desktop"}): a link title loses a space`, lost);
      } finally { await context.close(); }
    }
  }
});

// Links in a case study are the brand green in every look and mode. Matrix's light-mode glow is a pale neon that cannot be read on the light
// page, so a case's related-work and next-step links once showed in it instead of the dark brand green
for (const [style, mode] of [["sentinel", "light"], ["sentinel", "dark"], ["matrix", "light"], ["matrix", "dark"]]) {
  check("browser", `links: case study links are the brand green (${style}, ${mode})`, async () => {
    const { page, context } = await open({ viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true, init: ([s, m]) => { try { localStorage.setItem("neon1.style", s); localStorage.setItem("neon1.mode", m); localStorage.setItem("neon1.theme.shared", "1"); } catch {} }, initArg: [style, mode] }, "/#craft");
    try {
      await page.waitForLoadState("load");
      const buttons = page.locator("#cases button.open");
      for (let i = 0; i < await buttons.count(); i++) {
        await buttons.nth(i).click({ force: true });
        await page.waitForTimeout(400);
        const seen = await page.evaluate(() => {
          // The brand token as the case body sees it, resolved to a color through a probe element
          const probe = document.querySelector(".case-body").appendChild(document.createElement("i"));
          probe.style.color = "var(--brand)";
          const brand = getComputedStyle(probe).color;
          probe.remove();
          return { brand, off: [...document.querySelectorAll(".case-body a:not(.ext)")].filter((a) => getComputedStyle(a).color !== brand).map((a) => `${a.textContent.trim().slice(0, 30)}: ${getComputedStyle(a).color}`) };
        });
        expect(!seen.off.length, `case ${i} (${style}, ${mode}): links are not the brand green ${seen.brand}`, seen.off);
        await page.keyboard.press("Escape");
        await page.waitForTimeout(300);
      }
    } finally { await context.close(); }
  });
}
