// scripts/behavior/services.cjs - Services, situations, client cases, and products.

"use strict";
const { check, expect, open, polled, seen } = require("./harness.cjs");

// The services line and the contact section's "outline a project" name the 1NEON account from the first paint (sign-up is normally open),
// so nothing changes once the sign-up route answers; only an answer that says closed takes them out, and a failed answer leaves them
check("browser", "services: the 1NEON account invitation is in the page from the start, and leaves only when sign-up is closed", async () => {
  const { page, context } = await open({ javaScriptEnabled: false });
  try {
    expect((await page.locator("#services .lead.intro").textContent()).replace(/\s+/g, " ").trim() === "neon1 is an independent engineering practice: software, cloud, and security work, with a written scope and price before work starts. The first step is a first call or a 1NEON account.", "the services line is not whole without scripts", await page.locator("#services .lead.intro").textContent());
  } finally { await context.close(); }
  for (const [answer, shown] of [['{"open":false}', false], ['{"open":true}', true], [null, true]]) {
    const { page: p, context: c } = await open();
    try {
      await p.route("**/1NEON/api/auth/signup", (r) => (answer ? r.fulfill({ status: 200, contentType: "application/json", body: answer }) : r.fulfill({ status: 500 })));
      await p.reload({ waitUntil: "load" });
      await p.waitForTimeout(300);
      const seen = await p.evaluate(() => [...document.querySelectorAll("[data-signup]")].map((e) => !e.hidden));
      expect(seen.length === 2 && seen.every((v) => v === shown), `the invitations are ${shown ? "hidden" : "shown"} when sign-up answers ${answer || "an error"}`, seen);
    } finally { await c.close(); }
  }
});

// The services are a grid at every width: one column on a phone, two in between, three wide. A link to one service brings its card into sight and marks it for a moment
check("browser", "services: one column on a phone, two mid, three wide; a link to a service shows and marks its card", async () => {
  const phone = await open({ reducedMotion: "no-preference", viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true });
  try {
    await phone.page.waitForLoadState("load");
    // With motion a phone's services are the wheel (checked below); its list underneath is one column
    const cols = await phone.page.evaluate(() => { const g = document.getElementById("svc-rail"); return g.dataset.svcLive === "wheel" ? 1 : getComputedStyle(g).gridTemplateColumns.split(" ").length; });
    expect(cols === 1, "a phone's services are not one column", cols);
    // A link to one service, as the Knowledge Center and case panels write them
    await phone.page.evaluate(() => { const a = Object.assign(document.createElement("a"), { href: "#service-support", textContent: "support" }); document.querySelector("#craft").append(a); a.click(); });
    await polled(phone.page, () => { const c = document.querySelector(".svc.is-target"); if (!c || c.id !== "service-support") return false; const r = c.getBoundingClientRect(); return r.top >= 0 && r.bottom <= innerHeight; }, undefined, 6000);
    await phone.page.waitForTimeout(3200);
    expect(!(await phone.page.locator(".svc.is-target").count()), "the mark stayed on the service");
    const wide = await phone.page.evaluate(() => document.documentElement.scrollWidth - innerWidth);
    expect(wide <= 0, "the phone's services widen the page", wide);
  } finally { await phone.context.close(); }
  for (const [width, want] of [[900, 2], [1366, 3]]) {
    const at = await open({ reducedMotion: "no-preference", viewport: { width, height: 900 } });
    try {
      await at.page.waitForLoadState("load");
      const cols = await at.page.evaluate(() => getComputedStyle(document.getElementById("svc-rail")).gridTemplateColumns.split(" ").length);
      expect(cols === want, `the services are not ${want} across at ${width}px`, cols);
    } finally { await at.context.close(); }
  }
});

// Start wherever you are: four situations above the services, and client cases that say how they ran
check("browser", "start: four drawn situations in one column on a phone, two mid, four wide, each one link to Ways to engage covering the whole stop, the rail through the drawings' centers, about, capabilities, and pricing under the services; each client case names its engagement and opens with its facts", async () => {
  for (const [w, cols] of [[390, 1], [900, 2], [1366, 4]]) {
    const { page, context, errors } = await open({ viewport: { width: w, height: 900 } });
    try {
      await page.locator(".start").scrollIntoViewIfNeeded();
      await page.waitForTimeout(1800); // the drawings play once, after the block's own fade
      const s = await page.evaluate(() => { const rows = [...document.querySelectorAll(".start-list > .stop")];
        const rail = rows.map((r) => { const q = getComputedStyle(r, "::before"), b = r.getBoundingClientRect(), art = r.querySelector(".stop-art").getBoundingClientRect();
          return innerWidth <= 640 ? Math.abs(b.left + parseFloat(q.left) + .5 - (art.left + art.right) / 2) : Math.abs(b.top + parseFloat(q.top) + .5 - (art.top + art.bottom) / 2); });
        return { n: rows.length, cols: new Set(rows.map((r) => Math.round(r.getBoundingClientRect().left))).size, art: rows.every((r) => r.querySelector(".stop-art path.add, .stop-art rect.add")),
          hrefs: rows.map((r) => [...r.querySelectorAll("a")].map((a) => a.getAttribute("href"))), cover: rows.map((r) => { const b = r.getBoundingClientRect(), c = getComputedStyle(r.querySelector("a"), "::after"); return c.position === "absolute" && b.height >= 44; }),
          shown: rows.every((r) => !r.classList.contains("wait")), rail: Math.max(...rail),
          links: [...document.querySelectorAll(".svc-foot a")].map((a) => a.getAttribute("href")), wide: document.documentElement.scrollWidth > innerWidth }; });
      expect(s.n === 4 && s.cols === cols && s.art && !s.wide, `at ${w}px the four drawn situations are not in ${cols} column(s)`, s);
      expect(s.hrefs.every((h) => h.length === 1 && h[0].startsWith("/knowledge/engagement/ways-to-engage/#")) && s.cover.every(Boolean), "a stop does not have one link covering all of it", s);
      expect(s.shown && s.rail < .6, "a drawing is still hidden after it played, or the rail is off the drawings' centers", s);
      expect(s.links.join() === "/knowledge/company/about/,/knowledge/engagement/capabilities/,/knowledge/engagement/pricing/", "the line under the services is not about, capabilities, and pricing", s);
      if (w === 1366) {
        const roles = await page.$$eval("#cases .case .role", (all) => all.map((r) => r.textContent));
        expect(roles.length >= 4 && roles.every((r) => / · /.test(r)), "a client case does not name its engagement", roles);
        await page.locator("#cases .case .open").first().click();
        await polled(page, () => !document.querySelector("#caseLayer").hidden && document.querySelectorAll("#caseBody .case-facts li").length >= 2);
      }
      expect(!errors.length, "page errors", errors);
    } finally { await context.close(); }
  }
});

// Work: each client case leads with its result, drawn; two columns where they fit, a sideways row with arrows and dots on a phone
check("browser", "work: the four cases show their figures to scale on one grid in two columns, and other work is four ruled one-line rows", async () => {
  const { page, context, errors } = await open({ viewport: { width: 1366, height: 900 } });
  try {
    await page.locator("#cases").scrollIntoViewIfNeeded();
    const m = await page.evaluate(() => {
      const rail = document.getElementById("cases"), cards = [...rail.querySelectorAll(".case")], r = (e) => e.getBoundingClientRect();
      const fig = cards.map((c) => ({ h: r(c.querySelector(".case-fig")).height, track: r(c.querySelector(".fig-track")).left - r(c).left, v: r(c.querySelector(".fig-v")).width,
        bars: [...c.querySelectorAll(".fig-bar")].map((b) => r(b).width), full: r(c.querySelector(".fig-track")).width, stat: getComputedStyle(c.querySelector(".stat")).display, top: r(c.querySelector("h3")).top, glance: r(c.querySelector(".glance")).top }));
      return { n: cards.length, cols: new Set(cards.map((c) => Math.round(r(c).left))).size, scrolls: rail.scrollWidth > rail.clientWidth + 1, tab: rail.hasAttribute("tabindex"), mask: getComputedStyle(rail).maskImage,
        ctl: getComputedStyle(document.querySelector(".case-ctl")).display, fig, wide: document.documentElement.scrollWidth > innerWidth,
        rows: [...document.querySelectorAll(".o-row")].map((e) => r(e).height), head: document.querySelector(".sub-h").textContent, all: document.querySelector(".o-all a").getAttribute("href") };
    });
    expect(m.n === 4 && m.cols === 2 && !m.scrolls && !m.tab && m.mask === "none" && m.ctl === "none" && !m.wide, "the cases are not four in two columns with no sideways scroll, fade, or controls", m);
    expect(m.fig.every((f) => Math.abs(f.h - m.fig[0].h) < 0.5 && Math.abs(f.track - m.fig[0].track) < 0.5 && Math.abs(f.v - m.fig[0].v) < 0.5 && f.stat === "none"), "the figures differ in height or where their tracks start, or a card still shows its stat line", m.fig);
    expect(Math.abs(m.fig[0].top - m.fig[1].top) < 0.5 && Math.abs(m.fig[0].glance - m.fig[1].glance) < 0.5 && Math.abs(m.fig[2].top - m.fig[3].top) < 0.5, "titles or needs do not line up across a row", m.fig);
    for (const [i, share] of [[0, 14 / 300], [1, 3.4 / 62.4]]) {
      const [a, b] = m.fig[i].bars;
      expect(Math.abs(a - m.fig[i].full) < 0.5 && Math.abs(b / a - share) < 0.002 && b >= 3, `card ${i}'s bars are not drawn to scale`, m.fig[i]);
    }
    expect(m.rows.length >= 4 && m.rows.every((h) => h >= 41 && h < 60) && m.head === "Other work" && m.all === "/knowledge/#case-studies", "other work is not rows of at least 41px (44 at the desktop's root size), one line each, ending in All case studies", m);
    expect(!errors.length, "page errors", errors);
  } finally { await context.close(); }
});

check("browser", "work: on a phone the cases are one sideways row from the 24px gutter to the gutter, with previous, four dots, and next that follow it", async () => {
  const { page, context, errors } = await open({ viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true });
  try {
    await page.locator("#cases").scrollIntoViewIfNeeded();
    const state = () => page.evaluate(() => {
      const rail = document.getElementById("cases"), cards = [...rail.querySelectorAll(".case")], r = (e) => e.getBoundingClientRect(), c = document.querySelector(".case-ctl");
      const dots = [...c.querySelectorAll(".shots-dot")];
      return { scrolls: rail.scrollWidth > rail.clientWidth + 1, tab: rail.getAttribute("tabindex"), n: dots.length, cur: dots.findIndex((d) => d.getAttribute("aria-current") === "true"),
        prev: c.querySelector('[data-rail="-1"]').disabled, next: c.querySelector('[data-rail="1"]').disabled, first: r(cards[0]).left, lastRight: r(cards[3]).right, peek: r(cards[1]).left < innerWidth,
        step: cards[1].offsetLeft - cards[0].offsetLeft, left: rail.scrollLeft, w: r(cards[0]).width, mask: getComputedStyle(rail).maskImage, wide: document.documentElement.scrollWidth > innerWidth, ctl: r(c).height, dotH: r(dots[0]).height };
    });
    const a = await state();
    expect(a.scrolls && a.tab === "0" && a.n === 4 && a.cur === 0 && a.prev && !a.next && Math.abs(a.first - 24) < 0.5 && a.peek && a.mask === "none" && !a.wide && a.ctl >= 44 && a.dotH >= 44, "the phone row does not start on the gutter with the next card peeking, the first dot, and a disabled Previous", a);
    await page.locator('.case-ctl [data-rail="1"]').click();
    await polled(page, () => document.querySelector('.case-ctl [aria-current="true"]') === document.querySelectorAll(".case-ctl .shots-dot")[1]);
    await page.waitForTimeout(400);
    const b = await state();
    expect(Math.abs(b.left - b.step) < 1 && !b.prev && !b.next && b.cur === 1, "Next did not move by the distance between two cards' left edges", b);
    await page.locator('.case-ctl .shots-dot').nth(3).click();
    await polled(page, () => document.querySelector('.case-ctl [data-rail="1"]').disabled);
    await page.waitForTimeout(400);
    const c = await state();
    expect(c.cur === 3 && c.next && !c.prev && Math.abs(c.lastRight - (390 - 24)) < 0.5, "the last card does not end on the right gutter with Next disabled", c);
    expect(!errors.length, "page errors", errors);
  } finally { await context.close(); }
});

// Services on a phone: a wheel the finger spins, and an arrow that unrolls it into the list and rolls it back (css/svc-motion.css)
check("browser", "services: on a phone the cards are a wheel with the first service in front, a side card comes to the front before it opens, the arrow unrolls the list and rolls it back to the first service, and reduced motion, a short screen or a wide one keep the plain list", async () => {
  const { page, context, errors } = await open({ reducedMotion: "no-preference", viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true });
  try {
    const state = () => page.evaluate(() => {
      const g = document.querySelector("#svc-rail"), t = document.querySelector(".svc-turn"), bar = document.querySelector(".n1-bar").getBoundingClientRect().bottom;
      const cards = [...g.querySelectorAll(":scope > .svc")].map((c) => { const r = c.getBoundingClientRect(); return { id: c.id, top: r.top, bottom: r.bottom, mid: (r.top + r.bottom) / 2, o: +getComputedStyle(c).opacity }; });
      const gr = g.getBoundingClientRect();
      return { live: g.dataset.svcLive, open: t?.getAttribute("aria-expanded"), bar, mid: (gr.top + gr.bottom) / 2, cards, section: document.querySelector("#services").getBoundingClientRect().top };
    });
    const front = (s) => s.cards.reduce((a, c) => (c.o > a.o ? c : a)).id;
    await page.evaluate(() => { const g = document.querySelector("#svc-rail"); scrollTo({ top: g.getBoundingClientRect().top + scrollY - 160, behavior: "instant" }); });
    await page.waitForTimeout(400);
    let s = await state();
    expect(s.live === "wheel" && s.open === "false", "the wheel is not on at 390x844", s.live);
    expect(front(s) === "service-software", "the first service is not in front", front(s));
    // The shutter is the wheel's base: a box with the front card's width, surface, border, corners and shadow, flush under the wheel, a 44px target with the arrow centered, no round button
    const box = await page.evaluate(() => {
      const g = document.querySelector("#svc-rail"), t = document.querySelector(".svc-turn"), f = document.querySelector("#service-software"), tr = t.getBoundingClientRect(), fr = f.getBoundingClientRect(), gr = g.getBoundingClientRect(), ar = t.querySelector(".arr").getBoundingClientRect();
      const fc = getComputedStyle(f), tc = getComputedStyle(t);
      return { mid: Math.abs((tr.left + tr.right) / 2 - (fr.left + fr.right) / 2), gap: Math.abs(tr.top - gr.bottom), h: tr.height, round: tc.borderRadius === "99px" || tc.borderTopLeftRadius === "99px", radius: [fc.borderTopLeftRadius, tc.borderTopLeftRadius], shadow: fc.boxShadow === tc.boxShadow, bg: fc.backgroundColor === tc.backgroundColor, border: fc.borderTopColor === tc.borderTopColor && fc.borderTopWidth === tc.borderTopWidth, cx: Math.abs((ar.left + ar.right) / 2 - (tr.left + tr.right) / 2), cy: Math.abs((ar.top + ar.bottom) / 2 - (tr.top + tr.bottom) / 2), tag: t.tagName, fade: getComputedStyle(t.parentElement).getPropertyValue("--fade").trim() };
    });
    expect(box.tag === "BUTTON" && !box.round && box.mid < 0.5 && box.gap < 0.5 && box.h >= 44 && box.cx < 0.5 && box.cy < 0.5, "the shutter box is not centered on the cards, flush under the wheel, 44px tall, with its arrow centered", box);
    // Down while the wheel is rolled up (it opens down), green like a link, and as wide as the card turned in just above it (not the front card)
    const shut = await page.evaluate(() => { const t = document.querySelector(".svc-turn"), tr = t.getBoundingClientRect(), f = document.querySelector("#service-software").getBoundingClientRect(), a = getComputedStyle(t.querySelector(".arr")); return { rot: a.rotate, color: a.backgroundColor, brand: getComputedStyle(document.documentElement).getPropertyValue("--brand").trim(), narrowVar: getComputedStyle(t.parentElement).getPropertyValue("--shutter-w").trim(), brandRgb: (() => { const i = document.createElement("i"); i.style.color = "var(--brand)"; document.body.append(i); const c = getComputedStyle(i).color; i.remove(); return c; })(), w: tr.width, fw: f.width }; });
    expect(shut.rot === "270deg" && shut.color === shut.brandRgb && shut.narrowVar && shut.w < shut.fw - 4, "the shutter does not point down and start narrower than the front card at the width of the card turned in above it", shut);
    expect(box.radius[0] === box.radius[1] && box.shadow && box.bg && box.border && parseFloat(String(box.fade).replace(/^calc\(/, "")) > 0, "the shutter box does not share a service card's surface, border, corners and shadow, or its top does not fade", box);
    // A side card comes to the front first; only the front one opens
    // Tapped where the card shows: its head can sit behind the front card and its foot behind the next
    const spot = await page.evaluate(seen, "#service-workflow");
    await page.touchscreen.tap(spot.x, spot.y);
    await page.waitForTimeout(600);
    s = await state();
    expect(front(s) === "service-workflow" && (await page.evaluate(() => document.querySelector("#caseLayer").hidden)), "a side card opened or did not come to the front", front(s));
    await page.locator("#service-workflow .open").tap();
    await page.waitForTimeout(900);
    expect(await page.evaluate(() => !document.querySelector("#caseLayer").hidden && document.querySelector("#casePanelTitle").textContent === "Workflow automation"), "the front card's button did not open its details");
    await page.keyboard.press("Escape");
    await page.waitForTimeout(600);
    // Unroll: the list, in order, the first card under the bar
    await page.locator(".svc-turn").tap();
    // The state is the list from the tap, not from the end of the motion: aria-expanded and the label turn at once, and the arrow starts to turn
    await page.waitForTimeout(100);
    const early = await page.evaluate(() => { const t = document.querySelector(".svc-turn"); return { open: t.getAttribute("aria-expanded"), label: t.getAttribute("aria-label"), rot: parseFloat(getComputedStyle(t.querySelector(".arr")).rotate) }; });
    expect(early.open === "true" && early.label === "Roll the services back up" && early.rot > 270, "aria-expanded, the label or the arrow did not change within 100ms of the tap that opens the list", early);
    await page.waitForTimeout(3100);
    s = await state();
    expect(s.live === "list" && s.open === "true", "the arrow did not unroll the list", s.live);
    const openBox = await page.evaluate(() => { const t = document.querySelector(".svc-turn"), tr = t.getBoundingClientRect(), f = document.querySelector("#service-software").getBoundingClientRect(); return { dw: Math.abs(tr.width - f.width), dl: Math.abs(tr.left - f.left), rot: getComputedStyle(t.querySelector(".arr")).rotate }; });
    expect(openBox.dw < 0.5 && openBox.dl < 0.5 && openBox.rot === "90deg", "the open shutter is not a card's whole width with its arrow up", openBox);
    expect(s.cards.every((c, i) => i === 0 || c.top >= s.cards[i - 1].bottom - 1), "the unrolled cards overlap or are out of order", s.cards.map((c) => [c.top, c.bottom]));
    expect(s.cards[0].top >= s.bar - 1 && s.cards[0].top < 400, "the first service is not in sight under the bar", s.cards[0].top);
    // Roll back: the page returns to the section and the wheel stops on the first service
    await page.locator(".svc-turn").scrollIntoViewIfNeeded();
    await page.locator(".svc-turn").tap();
    await page.waitForTimeout(100);
    const early2 = await page.evaluate(() => { const t = document.querySelector(".svc-turn"); return { open: t.getAttribute("aria-expanded"), label: t.getAttribute("aria-label"), rot: parseFloat(getComputedStyle(t.querySelector(".arr")).rotate) }; });
    expect(early2.open === "false" && early2.label === "Show all services as a list" && early2.rot >= 90, "aria-expanded, the label or the arrow did not change within 100ms of the tap that closes the list", early2);
    await page.waitForTimeout(5100);
    s = await state();
    expect(s.live === "wheel" && s.open === "false", "the arrow did not roll the wheel back", s.live);
    await page.waitForTimeout(2500);
    const shut2 = await page.evaluate(() => { const t = document.querySelector(".svc-turn"); return { w: t.getBoundingClientRect().width, fw: document.querySelector("#service-software").getBoundingClientRect().width, rot: getComputedStyle(t.querySelector(".arr")).rotate, v: getComputedStyle(t.parentElement).getPropertyValue("--shutter-w").trim() }; });
    expect(shut2.rot === "270deg" && shut2.w < shut2.fw - 4 && Math.abs(shut2.w - parseFloat(shut2.v)) < 0.5, "the shutter did not narrow to the turned-in card's width, arrow down, after the roll back", shut2);
    expect(Math.abs(s.section - s.bar) < 24, "the page did not return to the services heading", [s.section, s.bar]);
    expect(front(s) === "service-software", "the wheel did not stop on the first service", front(s));
    expect(!errors.length, "the page logged errors", errors);
  } finally { await context.close(); }
  for (const options of [{ viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true }, { reducedMotion: "no-preference", viewport: { width: 844, height: 390 } }, { reducedMotion: "no-preference", viewport: { width: 1366, height: 900 } }]) {
    const { page, context } = await open(options);
    try {
      await page.waitForLoadState("load");
      const on = await page.evaluate(() => [document.querySelector("#svc-rail").hasAttribute("data-svc-live"), !!document.querySelector(".svc-turn")]);
      expect(!on[0] && !on[1], `the wheel or its arrow is on at ${options.viewport.width}x${options.viewport.height}${options.reducedMotion ? "" : " with reduced motion"}`, on);
    } finally { await context.close(); }
  }
});

// The code section lists neon1's repositories and the tools in folds; every row says whether it is
// public or private and names its license, public rows open GitHub in a new tab, and a private product opens on this site ----
check("browser", "products: 1NEON starts open, bright and the three groups start closed, all open with their arrows turned, every row names a license, public rows (education ones included) open GitHub in a new tab, a private product opens on this site, any other row opens the Knowledge Center", async () => {
  const { page, context, errors } = await open();
  try {
    await page.locator("#products").scrollIntoViewIfNeeded();
    const folds = page.locator("#products details.fold");
    expect((await folds.count()) === 5, "there aren't five folds");
    expect((await folds.evaluateAll((all) => all.map((d) => +d.open).join(""))) === "10000", "1NEON alone should start open");
    for (let i = 0; i < 5; i++) {
      if (!(await folds.nth(i).evaluate((d) => d.open))) await folds.nth(i).locator(":scope > summary").click();
      await page.waitForTimeout(400);
      expect(await folds.nth(i).evaluate((d) => d.open && getComputedStyle(d.querySelector(":scope > summary"), "::after").transform !== "none"), "a group did not open with its arrow turned");
    }
    const rows = await page.$$eval("#products .repo", (rs) => rs.map((r) => ({ state: r.querySelector(".state").textContent, links: [...r.querySelectorAll("a")].map((a) => [a.href, a.target, a.rel]) })));
    expect(rows.length >= 8, "rows are missing", rows);
    for (const r of rows) {
      // A license placeholder (TBD) or a missing one fails here, so no row ships without its real license
      // A repository with no release yet shows its license alone, and a product whose code is private says so and opens on this site
      if (r.state === "Private code") {
        expect(r.links.length === 1 && new URL(r.links[0][0]).origin === new URL(page.url()).origin && !r.links[0][1], "a private product doesn't open on this site", r);
        continue;
      }
      expect(/(^| · )(MIT|Apache-2\.0|CC BY-SA 4\.0|CC BY-ND 4\.0|FSL-1\.1)/.test(r.state) && !/TBD/.test(r.state), "a row doesn't name its license", r);
      // The section says all of it is public, so a row opens its repository on GitHub in a new tab (a row that links elsewhere is a teaching row and opens the Knowledge Center in place)
      if (r.links.length === 1 && /^https:\/\/github\.com\/neon1llc\//.test(r.links[0][0])) expect(r.links[0][1] === "_blank" && /noopener/.test(r.links[0][2]), "a row doesn't open GitHub in a new tab", r);
      else expect(r.links.length === 1 && new URL(r.links[0][0]).pathname.startsWith("/knowledge/") && !r.links[0][1], "a teaching row doesn't open the Knowledge Center in place", r);
    }
    expect(!errors.length, "page errors", errors);
  } finally { await context.close(); }
});

// A person can turn motion down while the page is open: nothing may stay hidden waiting for a drawing that won't play
check("browser", "motion turned off after the page opened shows every result bar and start drawing complete", async () => {
  const { page, context, errors } = await open({ viewport: { width: 390, height: 844 }, reducedMotion: "no-preference" });
  try {
    const read = () => page.evaluate(() => ({
      bars: [...document.querySelectorAll(".case-fig .fig-bar")].map((b) => getComputedStyle(b).transform),
      parts: [...document.querySelectorAll(".stop .add")].map((a) => getComputedStyle(a).opacity),
    }));
    await page.emulateMedia({ reducedMotion: "reduce" });
    await page.waitForTimeout(300);
    const m = await read();
    expect(m.bars.length > 0 && m.bars.every((t) => t === "none"), "a result bar is still empty", m.bars);
    expect(m.parts.length > 0 && m.parts.every((o) => o === "1"), "a start drawing is still hidden", m.parts);
    expect(!errors.length, "page errors", errors);
  } finally { await context.close(); }
});

check("browser", "craft: the word figures play once and end complete, motion off shows them complete, and old section links land on the new names", async () => {
  const { page, context, errors } = await open({ viewport: { width: 1366, height: 900 }, reducedMotion: "no-preference" }, "/#work");
  try {
    await page.waitForFunction(() => location.hash === "#craft");
    const read = () => page.evaluate(() => ["business", "migration"].map((id) => { const f = document.querySelector(`#case-${id} .case-fig`), o = (e) => (e ? +getComputedStyle(e).opacity : 1);
      return { state: f.dataset.fig, stage: f.querySelectorAll(".fig-stage").length, text: f.querySelector(".is-after .fig-track").textContent, shown: [...f.querySelectorAll(".is-after :is(.fig-block, rect, .fig-link)")].every((e) => o(e) === 1) }; }));
    await page.locator("#case-business").scrollIntoViewIfNeeded();
    await page.waitForSelector("#case-business .fig-stage.on", { state: "attached" });
    await page.locator("#case-migration .case-fig").scrollIntoViewIfNeeded();
    await page.waitForFunction(() => ["business", "migration"].every((id) => document.querySelector(`#case-${id} .case-fig`).dataset.fig === "in"));
    const done = await read();
    expect(done.every((f) => f.shown && !f.stage) && done[0].text === "remote-enabled, unified operations" && done[1].text === "appdatabasefilesVPN", "a word figure did not end complete", done);
    await page.evaluate(() => { location.hash = "#writing"; });
    await page.waitForFunction(() => location.hash === "#highlights");
    await page.reload();
    await page.emulateMedia({ reducedMotion: "reduce" });
    const calm = await read();
    expect(calm.every((f) => f.shown && !f.stage), "with less motion a word figure is incomplete", calm);
    expect(!errors.length, "page errors", errors);
  } finally { await context.close(); }
});

check("browser", "services: on a phone the shutter's width follows the cards on every frame of a drag, with no jump", async () => {
  const { page, context, errors } = await open({ reducedMotion: "no-preference", viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true });
  try {
    await page.evaluate(() => { const g = document.querySelector("#svc-rail"); scrollTo({ top: g.getBoundingClientRect().top + scrollY - 160, behavior: "instant" }); });
    await page.waitForSelector('#svc-rail[data-svc-live="wheel"] + .svc-turn-row');
    // One 2px pointer move at a time, its width read in the same task as the card it follows
    const widths = await page.evaluate(() => {
      const g = document.querySelector("#svc-rail"), t = document.querySelector(".svc-turn"), r = g.getBoundingClientRect(), out = [];
      g.setPointerCapture = () => {};
      const send = (type, y) => g.dispatchEvent(new PointerEvent(type, { pointerId: 7, pointerType: "touch", bubbles: true, clientX: r.left + 60, clientY: y }));
      let y = r.bottom - 20; send("pointerdown", y);
      for (let i = 0; i < 160; i++) { y -= 2; send("pointermove", y); out.push(t.getBoundingClientRect().width); }
      send("pointerup", y);
      return out;
    });
    const steps = widths.slice(1).map((w, i) => Math.abs(w - widths[i])), range = Math.max(...widths) - Math.min(...widths);
    expect(range > 8 && new Set(widths.map((w) => w.toFixed(1))).size > 40, "the shutter's width does not follow the drag", { range });
    expect(Math.max(...steps) < 6, "the shutter's width jumps between two frames", { max: Math.max(...steps), range });
    expect(!errors.length, "page errors", errors);
  } finally { await context.close(); }
});

// A fold pressed while it moves turns round from where it is
check("browser", "folds: pressing a home fold while it opens or closes reverses it, and an odd or even run of presses ends open or shut with the arrow to match (motion)", async () => {
  const { page, context, errors } = await open({ reducedMotion: "no-preference" });
  try {
    await page.waitForLoadState("load");
    for (const sel of ["#products details.fold.group:not([open])", "#products details.fold.group[open]"]) {
      await page.evaluate((s) => document.querySelector(s).closest(".view").scrollIntoView({ behavior: "instant" }), sel);
      await page.waitForTimeout(1200); // the view's entrance
      for (const gaps of [[0, 120], [0, 120, 120], [0, 300, 300, 300], [0, 80, 80, 80, 80]]) {
        const r = await page.evaluate(async ([s, gaps]) => {
          const d = document.querySelector(s), sum = d.querySelector(":scope > summary"), sleep = (ms) => new Promise((x) => setTimeout(x, ms));
          const startOpen = d.open;
          for (const g of gaps) { await sleep(g); sum.click(); }
          await sleep(1100);
          return { open: d.open, want: gaps.length % 2 ? !startOpen : startOpen, closing: d.classList.contains("closing"), height: d.style.height, arrow: getComputedStyle(sum, "::after").transform };
        }, [sel, gaps]);
        expect(r.open === r.want, `${sel}: ${gaps.length} presses ended ${r.open ? "open" : "shut"}`, r);
        expect(!r.closing && !r.height, `${sel}: a press left the fold half done`, r);
        expect((r.arrow !== "none") === r.open, `${sel}: the arrow does not match the fold`, r);
      }
    }
    expect(!errors.length, "page errors", errors);
  } finally { await context.close(); }
});
