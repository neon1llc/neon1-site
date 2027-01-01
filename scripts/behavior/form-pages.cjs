// scripts/behavior/form-pages.cjs - A form on a phone and on paper: its pages, its toolbar, and what prints.

"use strict";
const fs = require("fs");
const path = require("path");
const { SITE, check, expect, hasPage, open, overrides, pickTool } = require("./harness.cjs");
const { FORM, first, ready, words } = require("./form-sheet.cjs");

// A form's toolbar holds the foot of a phone's screen while someone writes: the line being typed stays above it, a line
// pushed onto the next page included (js/fill.js). 508px is an 844px phone with its keyboard open
if (hasPage("knowledge/forms/discovery/")) check("browser", "on a phone the line being typed in a form stays above the toolbar", async () => {
  const { page, context, errors } = await open({ viewport: { width: 390, height: 508 }, hasTouch: true, isMobile: true }, "/knowledge/forms/discovery/");
  try {
    await page.waitForSelector(".kc-sheet .kc-editing", { timeout: 15000 });
    const at = () => page.evaluate(() => { const f = [...document.querySelectorAll(".kc-sheet .f-answer")], r = f[Math.floor(f.length / 2)].getBoundingClientRect(); return [r.left + 15, r.top + r.height / 2]; });
    await page.evaluate(() => { const f = [...document.querySelectorAll(".kc-sheet .f-answer")]; f[Math.floor(f.length / 2)].scrollIntoView({ block: "center", behavior: "instant" }); });
    await page.waitForTimeout(400);
    await page.touchscreen.tap(...(await at()));
    await page.waitForTimeout(300);
    const over = [];
    for (let i = 0; i < 12; i++) {
      await page.keyboard.type(`line ${i}`);
      await page.keyboard.press("Enter");
      await page.waitForTimeout(600);
      over.push(await page.evaluate(() => {
        const g = getSelection().getRangeAt(0), n = g.startContainer.nodeType === 1 ? g.startContainer : g.startContainer.parentElement, r = g.getBoundingClientRect();
        return Math.round((r.height ? r : n.getBoundingClientRect()).bottom - document.querySelector(".kc-dock.is-writing").getBoundingClientRect().top);
      }));
    }
    expect(over.every((d) => d <= 0), "the line being typed is under the toolbar", over);
    expect(!errors.length, "page errors", errors);
  } finally { await context.close(); }
});

// What is written never gets cut off, and the download is the pages on the screen: a long paragraph goes on on the next page, a cell and a
// blank in a sentence take more lines, and a list picked in an empty cell is in that cell
if (hasPage("knowledge/forms/discovery/")) check("browser", "long writing in a form is never cut off, and it prints on the same pages as the screen shows", async () => {
  const { page, context, errors } = await open({}, "/knowledge/forms/discovery/");
  const words = "Copied by hand from the shared mailbox every morning by two people who also answer the phone. ";
  try {
    await page.waitForSelector(".kc-sheet[data-ready] .kc-editing", { timeout: 15000 });
    await page.locator(".kc-sheet .f-answer").nth(3).click();
    await page.keyboard.insertText(words.repeat(40));
    const cells = page.locator(".kc-sheet td.write");
    await cells.nth(0).click();
    await page.keyboard.insertText(words);
    await cells.nth(2).click();
    await pickTool(page, "Numbers", "Connected steps");
    await page.keyboard.type("First");
    await page.waitForTimeout(900);
    const state = () => page.evaluate(() => {
      const box = (el) => el.getBoundingClientRect(), sheet = document.querySelector(".kc-sheet"), k = box(sheet).width / sheet.offsetWidth;
      const r = document.createRange(), margins = [...sheet.querySelectorAll(".sheet-margin")].map(box);
      r.selectNodeContents(sheet.querySelectorAll(".f-answer")[3]);
      const hidden = [...r.getClientRects()].filter((t) => t.width > 40 * k && t.height < 30 * k && margins.some((m) => t.top + t.height / 2 > m.top && t.top + t.height / 2 < m.bottom)).length;
      const cell = sheet.querySelector("td.write");
      return { pages: sheet.querySelectorAll(".sheet-page").length, gaps: sheet.querySelectorAll(".kc-gap").length, hidden, tall: cell.offsetHeight, steps: cell.closest("table").querySelector("td.write > ol.steps")?.textContent };
    });
    const screen = await state();
    expect(screen.gaps > 0 && screen.hidden === 0, "a long paragraph is not cut between its pages", screen);
    expect(screen.tall > 40 && screen.steps === "First", "a cell cuts its writing off, or its list is not in it", screen);
    await page.evaluate(() => dispatchEvent(new Event("beforeprint")));
    const paper = await state();
    expect(paper.pages === screen.pages && !errors.length, "the download has other pages than the screen", { screen, paper, errors });
    // Long steps in fields side by side: the pages the browser really prints
    await page.evaluate(() => dispatchEvent(new Event("afterprint")));
    const side = await page.evaluate(() => [...document.querySelectorAll(".kc-sheet .f-answer")].findIndex((a) => a.closest(".fields")?.querySelectorAll(".f-answer").length > 1));
    for (const n of [side, side + 1]) {
      await page.locator(".kc-sheet .f-answer").nth(n).click();
      await pickTool(page, "Numbers", "Connected steps");
      for (let i = 0; i < 12; i++) { await page.keyboard.insertText(words); await page.keyboard.press("Enter"); }
    }
    await page.waitForTimeout(900);
    const long = await state();
    const printed = (await page.pdf({ preferCSSPageSize: true, printBackground: true })).toString("latin1").match(/\/Type\s*\/Page\b/g).length;
    expect(long.pages > screen.pages && printed === long.pages, "long steps side by side print on other pages than the screen shows", { long, printed });
  } finally { await context.close(); }
});

// Safari and iPhones put their own margins round a page, so there every page prints as a box of its own (js/fill.js paper)
if (hasPage("knowledge/forms/discovery/")) check("browser", "in Safari a form prints each of its pages as a box of its own, lines and writing included", async () => {
  const { page, context, errors } = await open({ init: () => { const own = CSS.supports.bind(CSS); CSS.supports = (...a) => a[0] === "font: -apple-system-body" || own(...a); } }, "/knowledge/forms/discovery/");
  try {
    await page.waitForSelector(".kc-sheet[data-ready] .kc-editing", { timeout: 15000 });
    await page.locator(".kc-sheet .f-answer").nth(3).click();
    await page.keyboard.insertText("Copied by hand from the shared mailbox every morning. ".repeat(60));
    await page.waitForTimeout(900);
    const pages = await page.locator(".sheet-page").count();
    await page.emulateMedia({ media: "print" });
    await page.evaluate(() => dispatchEvent(new Event("beforeprint")));
    const paper = await page.evaluate(() => {
      const boxes = [...document.querySelectorAll(".kc-paper")];
      return { boxes: boxes.length, tall: boxes.map((b) => b.offsetHeight), foot: boxes.every((b, i) => { const r = b.getBoundingClientRect(), f = b.querySelectorAll(".sheet-foot")[i].getBoundingClientRect(); return f.top > r.top + r.height * .85 && f.bottom <= r.bottom; }),
        rules: boxes[0].querySelectorAll(".kc-rule").length, drawn: getComputedStyle(boxes[0].querySelector(".kc-rule")).position, words: boxes[0].querySelectorAll(".f-answer")[3].textContent.length };
    });
    expect(paper.boxes === pages && paper.tall.every((t) => t < 810) && paper.foot && paper.rules > 40 && paper.drawn === "absolute" && paper.words > 3000, "the pages Safari prints are not the ones on the screen", { pages, paper });
    await page.evaluate(() => dispatchEvent(new Event("afterprint")));
    expect((await page.locator(".kc-papers").count()) === 0 && !errors.length, "the printed copies stay on the page", errors);
  } finally { await context.close(); }
});

// A phone shows a form's PDF pages, not a layout of its own. A press zooms them to print size with the cursor in view, the toolbar
// goes back to the whole page, and one column stays a choice. A window's resize that leaves the frame as wide, as an iPhone's
// pinch sends, lays nothing out again (js/fill.js)
if (hasPage("knowledge/forms/discovery/")) check("browser", "on a phone a form is its PDF pages: a press zooms in to write, a button shows the whole page, and a pinch lays nothing out again", async () => {
  const { page, context, errors } = await open({ viewport: { width: 390, height: 700 }, hasTouch: true, isMobile: true }, "/knowledge/forms/discovery/");
  try {
    await page.waitForSelector(".kc-sheet[data-ready] .sheet-page", { timeout: 15000 });
    const state = () => page.evaluate(() => {
      const sheet = document.querySelector(".kc-sheet"), wrap = sheet.parentElement, g = getSelection();
      const r = g.rangeCount && sheet.contains(g.anchorNode) ? g.getRangeAt(0).getBoundingClientRect() : null;
      return { fit: +sheet.style.getPropertyValue("--fit"), pages: sheet.querySelectorAll(".sheet-page").length, wide: document.documentElement.scrollWidth - innerWidth, frame: wrap.clientWidth, caret: r && r.left };
    });
    const first = await state();
    expect(first.pages > 1 && first.fit < 0.6 && first.wide <= 0, "the phone does not show whole pages", first);
    const spot = await page.evaluate(() => { const f = document.querySelectorAll(".kc-sheet .f-answer")[1]; f.scrollIntoView({ block: "center", behavior: "instant" }); const r = f.getBoundingClientRect(); return [r.left + r.width / 2, r.top + r.height / 2]; });
    await page.touchscreen.tap(...spot);
    await page.waitForFunction(() => document.querySelector(".kc-sheet").style.getPropertyValue("--fit") === "1");
    await page.keyboard.type("Zoomed");
    await page.waitForTimeout(900);
    const near = await state();
    expect(near.caret > 0 && near.caret < 390 && near.wide <= 0 && near.pages === first.pages, "zoomed in, the cursor is off the screen or the pages changed", near);
    const again = await page.evaluate(async () => {
      let n = 0;
      document.addEventListener("kc:content", () => n++);
      for (let i = 0; i < 20; i++) { dispatchEvent(new Event("resize")); window.visualViewport.dispatchEvent(new Event("resize")); await new Promise(requestAnimationFrame); }
      return n;
    });
    expect(again === 0, "a resize that leaves the page as wide lays it out again", { again });
    await page.locator(".kc-tool").first().tap();
    expect((await state()).fit === first.fit, "the toolbar did not go back to the whole page", await state());
    // Print size is the browser's smallest, so pinching in from it goes back to the whole page, and the next press zooms again
    await page.evaluate(() => document.activeElement.blur());
    const cdp = await context.newCDPSession(page);
    for (let i = 0; i < 2; i++) {
      const spot = await page.evaluate(() => { const f = document.querySelectorAll(".kc-sheet .f-answer")[1]; f.scrollIntoView({ block: "center", behavior: "instant" }); const r = f.getBoundingClientRect(); return [r.left + r.width / 2, r.top + r.height / 2]; });
      await page.touchscreen.tap(...spot);
      await page.waitForFunction(() => document.querySelector(".kc-sheet").style.getPropertyValue("--fit") === "1");
      const two = (d) => [{ x: 195 - d, y: 300, id: 0 }, { x: 195 + d, y: 300, id: 1 }];
      await cdp.send("Input.dispatchTouchEvent", { type: "touchStart", touchPoints: two(120) });
      for (let d = 110; d > 40; d -= 10) await cdp.send("Input.dispatchTouchEvent", { type: "touchMove", touchPoints: two(d) });
      await cdp.send("Input.dispatchTouchEvent", { type: "touchEnd", touchPoints: [] });
      await page.waitForTimeout(100);
      expect((await state()).fit === first.fit, "pinching in from print size does not show the whole page", { round: i, state: await state() });
    }
    // In a table the toolbar moves on to the row tools, and the way back to the whole page stays in reach
    await page.evaluate(() => document.activeElement.blur());
    await page.locator(".kc-sheet td.write").first().tap();
    await page.waitForFunction(() => document.querySelector(".kc-sheet").style.getPropertyValue("--fit") === "1");
    await page.waitForFunction(() => getComputedStyle(document.querySelector(".kc-dock")).visibility === "visible", null, { timeout: 2000 });
    const back = await page.evaluate(() => { const r = document.querySelector(".kc-lens").getBoundingClientRect(); return { left: r.left, on: !!document.elementFromPoint(r.left + r.width / 2, r.top + r.height / 2)?.closest(".kc-lens") }; });
    expect(back.left >= 0 && back.on, "in a table the button back to the whole page is out of reach", back);
    await page.locator(".kc-lens").tap();
    // An iPhone scrolls to where a field was before the page changed size, a moment after the press; the writing comes back
    await page.evaluate(() => document.activeElement.blur());
    const far = await page.evaluate(() => { const f = [...document.querySelectorAll(".kc-sheet .f-answer")].at(-1); f.scrollIntoView({ block: "center", behavior: "instant" }); const r = f.getBoundingClientRect(); return [r.left + r.width / 2, r.top + r.height / 2, scrollY]; });
    await page.touchscreen.tap(far[0], far[1]);
    await page.waitForFunction(() => document.querySelector(".kc-sheet").style.getPropertyValue("--fit") === "1");
    await page.waitForTimeout(250);
    await page.evaluate((y) => scrollTo({ top: y, behavior: "instant" }), far[2]);
    await page.waitForTimeout(300);
    const kept = await page.evaluate(() => ({ top: getSelection().getRangeAt(0).getBoundingClientRect().top || getSelection().anchorNode.getBoundingClientRect().top, own: parseFloat(getComputedStyle(document.querySelector(".kc-editing")).fontSize) }));
    expect(kept.top > 60 && kept.top < 640 && kept.own >= 16, "the field pressed is off the screen, or its editor is under 16px", kept);
    await page.locator(".kc-tool").first().tap();
    await page.locator(".kc-view").tap();
    await page.waitForSelector(".kc-flow");
    await page.locator(".kc-view").tap();
    await page.waitForSelector(".kc-sheet-wrap:not(.kc-flow) .sheet-page");
    expect((await state()).pages === first.pages && !errors.length, "page view does not come back", { state: await state(), errors });
  } finally { await context.close(); }
});

if (hasPage("knowledge/forms/intake/")) {
  check("browser", "on a phone the toolbar's menus open upward, inside the screen, with the cursor still in the document", async () => {
    const { page, context, errors } = await open({ viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true }, FORM);
    try {
      await ready(page);
      await first(page).tap();
      for (const name of ["Bullets", "Numbers", "Add"]) {
        await page.locator(`.kc-tool[title="${name}"]`).tap();
        const at = await page.evaluate(() => { const m = document.querySelector(".kc-menu").getBoundingClientRect(), b = document.querySelector(".kc-tools").getBoundingClientRect(); return { left: m.left, right: innerWidth - m.right, top: m.top, over: b.top - m.bottom, hit: Math.min(...[...document.querySelectorAll(".kc-menu-item")].map((i) => i.offsetHeight)), writing: document.activeElement.classList.contains("kc-editing") }; });
        expect(at.left >= 0 && at.right >= 0 && at.top >= 0 && at.over >= 0 && at.hit >= 44 && at.writing, "the menu is off the screen, under the toolbar, too small to press, or took the cursor", { name, at });
        await page.locator(`.kc-tool[title="${name}"]`).tap();
        expect(await page.locator(".kc-menu").isHidden(), "a second press does not close the menu", { name });
      }
      expect(!errors.length, "page errors", errors);
    } finally { await context.close(); }
  });

  check("browser", "on a phone the whole page keeps Undo and Redo after writing, while the document is on the screen", async () => {
    // An iPhone's view gets its height back before its place when the keyboard goes
    const { page, context } = await open({ viewport: { width: 390, height: 664 }, hasTouch: true, isMobile: true, init: () => {
      const view = visualViewport, tall = Object.getOwnPropertyDescriptor(VisualViewport.prototype, "height");
      let keys = 0, off = 0;
      Object.defineProperty(view, "height", { get: () => tall.get.call(view) - keys });
      Object.defineProperty(view, "offsetTop", { get: () => off });
      window.__view = (k, o) => { keys = k; off = o; view.dispatchEvent(new Event("resize")); view.dispatchEvent(new Event("scroll")); };
    } }, FORM);
    const bar = () => page.evaluate(() => (getComputedStyle(document.querySelector(".kc-dock")).visibility === "hidden" ? "" : [...document.querySelectorAll(".kc-tool")].filter((b) => b.offsetWidth).map((b) => b.title).join()));
    try {
      await ready(page);
      expect(await bar() === "", "the toolbar showed before anything was written", await bar());
      await first(page).tap();
      await page.waitForTimeout(900);
      await page.keyboard.type("Dana");
      await page.evaluate(() => window.__view(300, 200));
      await page.waitForTimeout(900);
      await page.locator(".kc-lens").evaluate((b) => b.click());
      // Safari's view can stay short a while, and say nothing
      await page.evaluate(() => window.__view(300, 0));
      await page.waitForTimeout(600);
      expect(await bar() === "", "the toolbar showed while the view was still short", await bar());
      // (it is whole for a moment first, before it says it has moved)
      await page.evaluate(() => window.__view(0, 0));
      await page.waitForTimeout(60);
      expect(await bar() === "", "the toolbar showed as soon as the view was whole", await bar());
      await page.evaluate(() => window.__view(0, 200));
      await page.waitForTimeout(600);
      expect(await bar() === "", "the toolbar showed while the view was still moving back", await bar());
      await page.evaluate(() => window.__view(0, 0));
      await page.waitForTimeout(500);
      expect(await bar() === "Zoom in to write,Undo,Redo", "the whole page did not keep its short toolbar", await bar());
      await page.locator('.kc-tool[title="Undo"]').tap();
      await page.waitForTimeout(300);
      expect(!(await first(page).innerText()).trim() && !(await page.evaluate(() => !!document.activeElement.closest(".kc-editing"))), "Undo on the whole page did not undo, or opened the keyboard");
      // Room after the page, so the document can leave the screen however little follows it (an unlisted form has no read next)
      await page.evaluate(() => {
        const room = document.body.appendChild(document.createElement("div"));
        room.style.height = "100vh";
        scrollTo(0, document.documentElement.scrollHeight);
      });
      await page.waitForTimeout(400);
      expect(await bar() === "", "the toolbar stayed past the document", await bar());
    } finally { await context.close(); }
  });

  // An iPhone can still give the height a keyboard left when the next writing starts
  check("browser", "on a phone the toolbar takes no notice of the last keyboard's height when writing starts again, and shows over the new one once it stands still", async () => {
    const { page, context } = await open({ viewport: { width: 390, height: 664 }, hasTouch: true, isMobile: true, init: () => {
      const view = visualViewport, tall = Object.getOwnPropertyDescriptor(VisualViewport.prototype, "height");
      let keys = 300;
      Object.defineProperty(view, "height", { get: () => tall.get.call(view) - keys });
      window.__keys = (n) => { keys = n; view.dispatchEvent(new Event("resize")); };
    } }, FORM);
    const foot = () => page.evaluate(() => Math.round(document.querySelector(".kc-dock").getBoundingClientRect().bottom));
    const shown = () => page.evaluate(() => getComputedStyle(document.querySelector(".kc-dock")).visibility === "visible");
    try {
      await ready(page);
      await first(page).tap();
      await page.waitForTimeout(250);
      expect(await foot() === 664, "the toolbar rose to a keyboard that had gone", await foot());
      expect(!await shown(), "the toolbar showed before the keyboard had come");
      await page.evaluate(() => __keys(0));
      await page.waitForTimeout(100);
      expect(await foot() === 664, "the toolbar left the foot", await foot());
      for (const n of [120, 200, 280]) { await page.evaluate((n) => __keys(n), n); await page.waitForTimeout(60); }
      expect(!await shown(), "the toolbar showed while the keyboard was still coming");
      await page.waitForTimeout(450);
      expect(await shown(), "the toolbar did not come back over the keyboard");
      // A keyboard slower than that, with the view moved up under it a little later
      await page.evaluate(() => { document.activeElement.blur(); __keys(0); });
      await page.waitForTimeout(300);
      await first(page).tap();
      await page.waitForTimeout(900);
      expect(await shown() && await foot() === 664, "with no keyboard the toolbar does not show at the foot", await foot());
      await page.evaluate(() => __keys(280));
      expect(!await shown(), "the toolbar showed while a slow keyboard was coming");
      await page.waitForTimeout(450);
      expect(await shown() && await foot() === 384, "the toolbar did not come back over the slow keyboard", await foot());
      expect(await foot() === 384, "the toolbar did not rise with the keyboard", await foot());
    } finally { await context.close(); }
  });

  // The view's height stands in for a keyboard, and events with two touches for two fingers (Playwright has neither)
  check("browser", "on a phone only the document zooms: at any size, with a keyboard or without, the toolbar is its own size at the foot, its menus sit on it, and the line being written shows", async () => {
    const { page, context, errors } = await open({ viewport: { width: 390, height: 664 }, hasTouch: true, isMobile: true, init: () => {
      const view = visualViewport, tall = Object.getOwnPropertyDescriptor(VisualViewport.prototype, "height");
      let keys = 0;
      Object.defineProperty(view, "height", { get: () => tall.get.call(view) - keys });
      window.__keys = (n) => { keys = n; view.dispatchEvent(new Event("resize")); };
      window.__pinch = async (x, y, from, to) => {
        const send = (type, d) => {
          const at = document.querySelector(".kc-sheet"), e = new Event(type, { bubbles: true, cancelable: true });
          Object.defineProperty(e, "touches", { value: d ? [x - d, x + d].map((clientX, identifier) => ({ identifier, clientX, clientY: y, target: at })) : [] });
          at.dispatchEvent(e);
        };
        send("touchstart", from);
        for (let i = 1; i <= 8; i++) { send("touchmove", from + (to - from) * i / 8); await new Promise(requestAnimationFrame); }
        send("touchend", 0);
        await new Promise((done) => setTimeout(done, 350));
      };
    } }, FORM);
    const look = () => page.evaluate(() => {
      const box = (q) => { const r = document.querySelector(q).getBoundingClientRect(); return { left: r.left, top: r.top, right: r.right, bottom: r.bottom, tall: r.height, wide: r.width }; };
      const at = getSelection().anchorNode, line = at && (at.nodeType === 1 ? at : at.parentElement).getBoundingClientRect();
      return { size: Number(document.querySelector(".kc-sheet").style.getPropertyValue("--fit")), close: !!document.querySelector(".kc-stage"), dock: box(".kc-dock"), page: box(".kc-sheet-wrap"), foot: visualViewport.height, writing: document.activeElement.classList.contains("kc-editing"), line: line && { top: line.top, bottom: line.bottom }, menu: document.querySelector(".kc-menu").hidden ? null : box(".kc-menu") };
    });
    const steady = async (when) => {
      const s = await look();
      expect(Math.abs(s.dock.wide - 390) < 1 && s.dock.tall < 75 && Math.abs(s.dock.bottom - s.foot) < 1.5, "the toolbar is not its own size at the foot", { when, s });
      expect(s.close && Math.abs(s.page.top) < 1 && Math.abs(s.page.bottom - s.dock.top) < 1.5, "the document does not fill the screen down to the toolbar", { when, s });
      if (s.writing) expect(s.line.top >= -1 && s.line.bottom <= s.dock.top + 1, "the line being written is out of sight", { when, s });
      return s;
    };
    try {
      await ready(page);
      for (const n of [1, 8]) {
        const field = page.locator(".kc-sheet .f-answer").nth(n);
        await field.scrollIntoViewIfNeeded();
        await field.tap();
        await page.waitForTimeout(300);
        await steady("pressed");
        await page.evaluate(() => __keys(300));
        await page.waitForTimeout(200);
        for (const size of [1, 2]) {
          if (size > 1) { const { line } = await look(); await page.evaluate((y) => __pinch(195, y, 40, 80), (line.top + line.bottom) / 2); }
          await page.keyboard.type("a");
          await page.waitForTimeout(100);
          const before = await steady(`size ${size}, keyboard up`);
          for (const name of ["Bullets", "Numbers", "Add"]) {
            await page.locator(`.kc-tool[title="${name}"]`).tap();
            const s = await look();
            expect(s.menu && s.menu.top >= 0 && s.menu.bottom <= s.dock.top && s.dock.top - s.menu.bottom < 12, "the menu is not right over the toolbar", { name, size, s });
            expect(s.writing && s.size === before.size && Math.abs(s.line.top - before.line.top) < 1, "opening a menu moved the document or put the cursor away", { name, size, before, s });
            await page.locator(`.kc-tool[title="${name}"]`).tap();
          }
        }
        await page.evaluate(() => __keys(0));
        await page.waitForTimeout(200);
        await steady("keyboard gone");
        await page.evaluate(() => __pinch(195, 300, 170, 30));
        const back = await look();
        expect(!back.close && !back.writing && back.page.left >= 0 && back.page.right <= 390, "pinching in does not show the whole page", back);
      }
      expect(!errors.length, "page errors", errors);
    } finally { await context.close(); }
  });

  check("browser", "a form is back to its screen layout at the first touch when a browser never says printing ended", async () => {
    const { page, context } = await open({}, FORM);
    try {
      await ready(page);
      await page.evaluate(() => dispatchEvent(new Event("beforeprint")));
      expect(await page.evaluate(() => document.documentElement.classList.contains("kc-printing")), "the pages were not laid out for paper");
      await first(page).click();
      await page.keyboard.type("Dana Kim");
      expect(!(await page.evaluate(() => /kc-p(rinting|aper)/.test(document.documentElement.className))), "the page stayed in its print layout");
      expect((await first(page).innerText()).includes("Dana Kim"), "the page took no writing after printing");
    } finally { await context.close(); }
  });

  check("browser", "a form whose editor never arrives still shows its pages and offers Reload", async () => {
    // The file that carries the editor: js/fill.js, or in a bundled build the joined file that holds it
    const html = fs.readFileSync(path.join(SITE, FORM, "index.html"), "utf8");
    const editor = [...html.matchAll(/<script type="module" src="([^"]+)"/g)].map((m) => m[1])
      .find((u) => u === "/js/fill.js" || (u.startsWith("/b/") && fs.readFileSync(path.join(SITE, u), "utf8").includes("//! /js/fill.js\n")));
    overrides.set(editor, () => null);
    const { page, context } = await open({}, FORM);
    try {
      await page.getByRole("button", { name: "Reload" }).waitFor({ timeout: 15000 });
      expect((await words(page)) > 200, "the printed pages are gone");
      overrides.delete(editor);
      await page.getByRole("button", { name: "Reload" }).click();
      await ready(page);
    } finally { overrides.delete(editor); await context.close(); }
  });
}
