// scripts/behavior/form-writing.cjs - Writing in a form: drafts, lists, keys, pasting, and two tabs at once.

"use strict";
const { check, expect, hasPage, open, pickTool, run } = require("./harness.cjs");
const { FORM, KEY, first, ready, words } = require("./form-sheet.cjs");

if (hasPage("knowledge/forms/intake/")) {
  check("browser", "a form opens whole and takes writing over any draft: none, cut off, empty, or in an older shape", async () => {
    let whole = 0;
    for (const draft of [null, '{"v":3,"doc":', '{"v":3,"doc":{}}', '{"v":3,"doc":{"type":"doc","content":[{"type":"gone"}]}}', '{"v":2,"doc":{"type":"doc","content":[{"type":"paragraph"}]}}']) {
      const { page, context, errors } = await open({ init: ([k, v]) => { if (v && !sessionStorage.getItem("seeded")) { localStorage.setItem(k, v); sessionStorage.setItem("seeded", "1"); } }, initArg: [KEY, draft] }, FORM);
      try {
        await ready(page);
        const n = await words(page);
        whole ||= n;
        expect(n >= whole, "the document lost words", { draft, n, whole });
        await first(page).click();
        await page.keyboard.type("Dana Kim");
        await page.waitForTimeout(500);
        await page.reload();
        await ready(page);
        expect((await first(page).innerText()).includes("Dana Kim"), "writing did not survive a reload", draft);
        expect(!errors.length, "page errors", errors);
      } finally { await context.close(); }
    }
  });

  check("browser", "every list style can be picked anywhere in a document, answers included, and one becomes another in place", async () => {
    const { page, context, errors } = await open({}, "/knowledge/templates/business-associate-agreement/");
    const styles = { Curves: ["Bullets", "ul:not([data-type], .dots)"], Dots: ["Bullets", "ul.dots"], Checklist: ["Bullets", "ul[data-type=taskList]"], Numbers: ["Numbers", "ol:not(.steps)"], "Connected steps": ["Numbers", "ol.steps"] };
    try {
      await ready(page);
      for (const place of [".kc-editing > p", "ol.steps > li p", ".kc-editing ul:not([data-type]) > li p", ".callout p:not(.callout-title)", ".sign .f-answer p"]) for (const [name, [menu, sel]] of Object.entries(styles)) {
        await page.evaluate((q) => {
          const el = [...document.querySelectorAll(q)].find((e) => e.textContent.trim() || e.closest(".f-answer")), r = document.createRange();
          r.selectNodeContents(el); r.collapse(true);
          document.querySelector(".kc-editing").focus();
          getSelection().removeAllRanges(); getSelection().addRange(r);
        }, place);
        await page.waitForTimeout(150);
        const at = () => page.evaluate((q) => { const n = getSelection().anchorNode, el = n.nodeType === 1 ? n : n.parentElement; return !!el.closest("ul, ol")?.matches(q); }, sel);
        if (await at()) continue;
        await pickTool(page, menu, name);
        expect(await at(), "the list is not the style that was picked", { place, name });
        await page.locator(`.kc-tool[title="${menu}"]`).click();
        expect((await page.locator(".kc-menu [aria-checked=true]").allInnerTexts()).join() === name, "the picked style is not marked in its menu", { place, name });
        await page.keyboard.press("Escape");
        await page.locator('.kc-tool[title="Undo"]').click();
      }
      expect(!errors.length, "page errors", errors);
    } finally { await context.close(); }
  });

  check("browser", "every part of a document can be added from the menus, and comes out with Backspace, with Remove, or highlighted and deleted", async () => {
    const { page, context, errors } = await open({}, FORM);
    const parts = { Heading: "h2.plain", Subheading: "h3", "Small heading": "h4", Quote: "blockquote", Line: "hr", Field: ".fields", "Long answer": ".f-wide", Signatures: ".sign-blocks", Table: "table", "Key figures": ".figures", Note: ".callout.note", Warning: ".callout.warning", Important: ".callout.danger" };
    const count = (sel) => page.locator(`.kc-editing ${sel}`).count();
    const all = () => page.evaluate(() => document.querySelector(".kc-editing").innerText.replace(/\s+/g, " ").trim() + document.querySelectorAll(".kc-editing .f-label").length);
    // Highlights from the first letter of one place to the last of another
    const mark = async (from, to) => {
      // (the editor puts its own cursor back a moment after it takes focus)
      await page.evaluate(() => document.querySelector(".kc-editing").focus());
      await page.waitForTimeout(100);
      await page.evaluate(([a, b]) => {
        const all = [...document.querySelectorAll(".kc-editing .f-label, .kc-editing .f-answer")], r = document.createRange();
        r.setStart(all[a].firstChild, 0); r.setEnd(all[b], all[b].childNodes.length);
        getSelection().removeAllRanges(); getSelection().addRange(r);
      }, [from, to]);
      await page.waitForTimeout(150);
    };
    try {
      await ready(page);
      await first(page).click();
      await page.keyboard.type("Dana");
      for (const [name, sel] of Object.entries(parts)) {
        const before = await count(sel);
        await pickTool(page, "Add", name);
        expect(await count(sel) === before + 1, "the part was not added", { name });
        if (name === "Heading") await page.keyboard.type("Goals");
        if (name === "Heading") expect(await page.evaluate(() => getComputedStyle(document.querySelector(".kc-editing h2.plain"), "::before").content) === "none", "a plain heading is numbered");
        const words = await all();
        if (["Field", "Table", "Key figures", "Note"].includes(name)) {
          // Backspace selects the part first, and the next press takes it out
          for (let i = 0; i < 8 && await count(sel) > before; i++) { await page.waitForTimeout(320); await page.keyboard.press("Backspace"); if (name === "Note" && !i) { await page.locator(".kc-tool[title='Remove the note']").click(); } }
          expect(await count(sel) === before, "the part does not come out", { name, words });
        }
      }
      // A field highlighted whole goes; so does what is between two of them, and one Undo brings it back
      const fields = await count(".f-label"), was = await all();
      await mark(2, 3);
      const marked = await page.evaluate(() => ({ words: getSelection().toString(), in: document.activeElement.className, first: [...document.querySelectorAll(".kc-editing .f-label")].slice(0, 4).map((l) => l.textContent) }));
      await page.keyboard.press("Delete");
      const left = await count(".f-label");
      expect(left === fields - 1, "a highlighted field is still there", { fields, left, marked, after: (await all()).slice(0, 300), node: await page.evaluate(() => document.querySelector(".ProseMirror-selectednode")?.className), later: (await page.waitForTimeout(400), await count(".f-label")) });
      await page.locator('.kc-tool[title="Undo"]').click();
      expect(await all() === was, "Undo did not bring the field back");
      // A key held down never runs through the fields
      await page.locator(".kc-sheet .f-answer").nth(1).click();
      for (let i = 0; i < 30; i++) { await page.keyboard.down("Backspace"); await page.waitForTimeout(20); }
      await page.keyboard.up("Backspace");
      expect(await count(".f-label") >= fields, "a held Backspace took fields out", { fields, now: await count(".f-label") });
      expect(!errors.length, "page errors", errors);
    } finally { await context.close(); }
  });

  for (const [label, phone] of [["phone", true], ["desktop", false]]) check("browser", `On this page names the section at the top of a form, before and after its headings are renamed, added, and taken out (${label})`, async () => {
    const { page, context, errors } = await open(phone ? { viewport: { width: 390, height: 664 }, hasTouch: true, isMobile: true } : { viewport: { width: 1280, height: 800 } }, FORM);
    const agree = async (when) => {
      for (const part of [0, 0.15, 0.4, 0.7, 1]) {
        await page.evaluate((f) => { const r = document.querySelector(".kc-sheet-wrap").getBoundingClientRect(); scrollTo({ top: scrollY + r.top - 150 + f * (r.height - 300), behavior: "instant" }); }, part);
        const look = () => page.evaluate(() => {
          const fold = document.querySelector(".sec-bar-fold"), docked = fold.closest(".sec-bar").classList.contains("is-stuck");
          const list = fold, bar = document.querySelector(".n1-bar").getBoundingClientRect().bottom;
          // A form's toolbar, where it is held under the bar, is what a heading passes under
          const tools = document.querySelector(".kc-dock"), t = tools && getComputedStyle(tools).position === "sticky" ? tools.getBoundingClientRect() : null;
          const held = bar + (docked ? fold.closest(".sec-bar").offsetHeight : 0), edge = t && t.top <= held + 1 && t.bottom > held ? t.bottom : held;
          const heads = [...document.querySelectorAll(".kc-editing h2")], names = heads.map((h) => h.textContent.trim());
          let at = heads.filter((h) => h.getBoundingClientRect().top <= edge + 56).length - 1;
          if (innerHeight + scrollY >= document.documentElement.scrollHeight - 2) at = heads.length - 1;
          const links = [...list.querySelectorAll(":scope > ol > li > a")], parts = [...fold.querySelectorAll(".sec-line i")].map((i) => Number(i.style.getPropertyValue("--p")));
          return { at, names: names.join(), listed: links.map((a) => a.textContent.trim()).join(), marked: links.findIndex((a) => a.hasAttribute("aria-current")), says: docked ? fold.querySelector("summary span").textContent : "", should: !docked ? "" : at < 0 ? `${names.length} sections` : `${at + 1} of ${names.length} \u00b7 ${names[at]}`, parts, line: parts.length === names.length && parts.every((p, i) => (i < at ? p === 1 : i > at ? p === 0 : true)) };
        });
        const right = (s) => s.names === s.listed && s.at === s.marked && s.says === s.should && s.line;
        let s = await look();
        for (let i = 0; i < 12 && !right(s); i++) { await page.waitForTimeout(100); s = await look(); }
        expect(right(s), "On this page and the page disagree", { when, part, s });
      }
    };
    // A cursor at the end of a heading; on a phone the page then goes back to its whole width
    const write = async (nth, keys) => {
      const h = page.locator(".kc-editing h2").nth(nth);
      await h.scrollIntoViewIfNeeded();
      await (phone ? h.tap() : h.click());
      await page.waitForTimeout(150);
      await page.keyboard.press("End");
      await keys();
      if (await page.locator(".kc-stage").count()) await page.locator(".kc-lens").tap();
      await page.waitForTimeout(700);
    };
    try {
      await page.waitForSelector(".kc-editing h2");
      await agree("as it opens");
      await write(1, () => page.keyboard.type(" today"));
      await agree("a heading renamed");
      await write(0, async () => { await page.keyboard.press("Enter"); await page.keyboard.type("Added"); await page.click('.kc-tool[title="Numbers"]'); await page.click('.kc-menu-item:has-text("Numbered heading")'); });
      await agree("a heading added");
      await write(2, async () => { await page.keyboard.press("Home"); await page.keyboard.press("Backspace"); });
      await agree("a heading made text");
      expect(!errors.length, "script errors", errors);
    } finally { await context.close(); }
  });

  for (const [label, phone] of [["phone", true], ["desktop", false]]) check("browser", `a press past the end of a line writes at its end, Enter adds one more of the part it is in, and Enter again goes on below it, each a step to undo (${label})`, async () => {
    const { page, context, errors } = await open(phone ? { viewport: { width: 390, height: 664 }, hasTouch: true, isMobile: true } : { viewport: { width: 1280, height: 800 } }, FORM);
    const words = (t) => ({ type: "paragraph", ...(t && { content: [{ type: "text", text: t }] }) });
    const item = (type, ...kids) => ({ type, content: kids });
    const cell = (t) => ({ type: "tableCell", attrs: { class: "write" }, content: [words(t)] });
    const lines = (...kids) => ({ type: "fields", content: [{ type: "field", attrs: { kind: "f-wide", lines: 3 }, content: [{ type: "fieldLabel" }, { type: "fieldAnswer", content: kids }] }] });
    // Each part, and how many Enters after the first lead out of it. A long answer keeps every line (true), so a blank
    // one between two paragraphs never puts the next words in another field
    const parts = {
      bullets: [item("bulletList", item("listItem", words("end"))), 1],
      steps: [{ ...item("orderedList", item("listItem", words("end"))), attrs: { class: "steps" } }, 1],
      checklist: [item("taskList", item("taskItem", words("end"))), 1],
      nested: [item("bulletList", item("listItem", words("one"), item("bulletList", item("listItem", words("end"))))), 2],
      note: [{ type: "callout", attrs: { class: "callout note" }, content: [{ ...words("Note"), attrs: { class: "callout-title" } }, words("end")] }, 1],
      quote: [item("blockquote", words("end")), 1],
      table: [item("table", item("tableRow", cell("a"), cell("b")), item("tableRow", cell("c"), cell("end"))), 1],
      answer: [lines(words("end")), 1, true],
      "list in an answer": [lines(item("bulletList", item("listItem", words("end")))), 2, true],
      "list in a cell": [item("table", item("tableRow", cell("a"), { ...cell(), content: [item("bulletList", item("listItem", words("end")))] })), 3],
    };
    try {
      await page.waitForSelector(".kc-editing");
      for (const [name, [part, out, stays]] of Object.entries(parts)) {
        await page.evaluate((json) => {
          const { editor } = document.querySelector(".kc-editing"), { state } = editor, node = (j) => state.schema.nodeFromJSON(j);
          editor.view.dispatch(state.tr.replaceWith(0, state.doc.content.size, [node({ type: "heading", attrs: { level: 2, id: "top" }, content: [{ type: "text", text: "Top" }] }), node(json), node({ type: "paragraph", content: [{ type: "text", text: "below" }] })]));
        }, part);
        await page.waitForTimeout(500);
        const spot = await page.evaluate(() => {
          const p = [...document.querySelectorAll(".kc-editing p")].find((n) => n.textContent === "end"), r = p.getBoundingClientRect();
          return [r.right - 4, r.top + r.height / 2];
        });
        await (phone ? page.touchscreen.tap(...spot) : page.mouse.click(...spot));
        await page.waitForTimeout(phone ? 300 : 80);
        const now = () => page.evaluate(() => { const { doc, selection: { $head } } = document.querySelector(".kc-editing").editor.state; return { doc: JSON.stringify(doc), lines: doc.child(1).content.size, line: $head.parent.textContent, end: $head.parentOffset === $head.parent.content.size, deep: $head.depth, top: $head.index(0) }; });
        const seen = [await now()];
        expect(seen[0].line === "end" && seen[0].end, "the press did not land at the end of its line", { name, at: seen[0] });
        for (let i = 0; i <= out; i++) { await page.keyboard.press("Enter"); await page.waitForTimeout(30); seen.push(await now()); }
        expect(seen[1].lines > seen[0].lines && seen[1].deep > 1 && !seen[1].line, "Enter did not add one more", { name, seen });
        const last = seen.at(-1);
        if (stays) expect(last.deep > 1 && last.top === 1 && last.lines > seen[1].lines - 3, "Enter again left a long answer", { name, last });
        else expect(last.deep === 1 && last.top === 2 && last.lines <= seen[0].lines, "Enter again did not go on below", { name, last });
        for (let i = seen.length - 2; i >= 0; i--) { await page.keyboard.press("ControlOrMeta+z"); const back = await now(); expect(back.doc === seen[i].doc, "undo is not one step for each Enter", { name, step: i, back: back.doc, was: seen[i].doc }); }
        if (await page.locator(".kc-stage").count()) { await page.locator(".kc-lens").tap(); await page.waitForTimeout(400); }
      }
      // A second line in a table's last cell, where Enter adds a row
      const cell = page.locator(".kc-editing").getByText("end", { exact: true });
      await page.evaluate((json) => { const { editor } = document.querySelector(".kc-editing"), { state } = editor; editor.view.dispatch(state.tr.replaceWith(0, state.doc.content.size, state.schema.nodeFromJSON(json))); }, parts.table[0]);
      await page.waitForTimeout(500);
      await (phone ? cell.tap() : cell.click());
      await page.waitForTimeout(300);
      await page.keyboard.press("End");
      await page.click('.kc-tool[title="Table"]');
      await page.click('.kc-menu-item:has-text("Add a line in the cell")');
      await page.keyboard.type("second");
      const table = await page.evaluate(() => { const t = document.querySelector(".kc-editing table"); return { rows: t.rows.length, last: [...t.rows[t.rows.length - 1].cells].at(-1).innerText.trim().split(/\n+/) }; });
      expect(table.rows === 2 && table.last.join() === "end,second", "the Table menu did not add a line in the last cell", table);
      expect(!errors.length, "script errors", errors);
    } finally { await context.close(); }
  });

  check("browser", "Tab goes through every place to write in a form in order, changes nothing, and then leaves it; Escape and Tab leave at once", async () => {
    // (one with checklists and a choice, one with tables, blanks in sentences, and lines to fill in)
    for (const doc of ["/knowledge/forms/intake/", "/knowledge/templates/proposal/"]) {
      const { page, context, errors } = await open({ viewport: { width: 1280, height: 800 } }, doc);
      try {
        await ready(page);
        const state = () => page.evaluate(() => {
          const { editor } = document.querySelector(".kc-editing");
          let places = 0;
          editor.state.doc.descendants((n) => { if (["blank", "check", "fieldAnswer", "taskItem"].includes(n.type.name) || ["write", "line"].includes(n.attrs.class)) places++; return !n.isLeaf; });
          return { places, doc: JSON.stringify(editor.getJSON()), inside: !!document.activeElement.closest(".kc-editing"), below: !!document.activeElement.closest(".kc-sheet") };
        });
        const start = await state();
        await page.locator(".kc-head-field").last().click();
        for (let i = 0; i < start.places; i++) { await page.keyboard.press("Tab"); if (!(await state()).inside) expect(false, "Tab left early", { doc, at: i + 1, of: start.places }); }
        await page.keyboard.press("Tab");
        const end = await state();
        expect(!end.below, "Tab did not leave after the last place", { doc });
        expect(end.doc === start.doc, "Tab changed the document", { doc });
        await first(page).click();
        await page.keyboard.type("Dana");
        await page.keyboard.press("Tab");
        await page.keyboard.press("Shift+Tab");
        await page.keyboard.type("Lee");
        expect((await first(page).innerText()).trim() === "Lee", "Shift and Tab did not select the answer before", await first(page).innerText());
        await page.keyboard.press("Escape");
        await page.keyboard.press("Tab");
        expect(!(await state()).below, "Escape and Tab did not leave", { doc });
        expect(!errors.length, "script errors", errors);
      } finally { await context.close(); }
    }
  });

  check("browser", "a form's section names, links, blanks, notes, and headings follow what its writer does", async () => {
    const { page, context, errors } = await open({ viewport: { width: 1280, height: 800 } }, FORM);
    const pick = async (menu, item) => { await page.click(`.kc-tool[title="${menu}"]`); await page.click(`.kc-menu-item:has-text("${item}")`); };
    const names = () => page.evaluate(() => [...document.querySelectorAll(".parts li")].map((l) => l.textContent));
    const active = (name) => page.evaluate((n) => document.querySelector(".kc-editing").editor.isActive(n), name);
    let address = "";
    page.on("dialog", (d) => d.accept(address));
    try {
      await ready(page);
      const was = await names(), h2 = page.locator(".kc-editing h2").first();
      await h2.click();
      await page.keyboard.press("End");
      await page.keyboard.type(" today");
      await page.waitForTimeout(200);
      expect((await names())[0] === `${was[0]} today`, "the parts under the title kept a section's old name", await names());
      // A list's line becomes a heading, and a heading a list's line
      await page.keyboard.press("Enter");
      await page.keyboard.type("Extra");
      await pick("Bullets", "Dots");
      await pick("Numbers", "Numbered heading");
      await page.waitForTimeout(200);
      expect(await active("heading") && !(await active("listItem")) && (await names()).length === was.length + 1, "a list's line did not become a section", await names());
      await pick("Bullets", "Dots");
      expect(await active("listItem") && !(await active("heading")), "a heading did not become a list's line");
      // A new heading redraws the index; one chosen there lands under the toolbar
      await page.waitForTimeout(700);
      await page.setViewportSize({ width: 1440, height: 800 });
      await page.waitForTimeout(400);
      await page.evaluate(() => { document.querySelector(".sec-bar-fold").open = true; }); await page.locator(".sec-bar-fold > ol > li > a").nth(1).click();
      await page.waitForTimeout(900);
      const [top, foot] = await page.evaluate(() => [document.querySelectorAll(".kc-editing h2")[1].getBoundingClientRect().top, document.querySelector(".kc-dock").getBoundingClientRect().bottom]);
      expect(top >= foot, "a section chosen in the index landed under the toolbar", { top, foot });
      const links = { "neon1.tech": "https://neon1.tech", "hello@neon1.tech": "mailto:hello@neon1.tech", "http://neon1.tech": "http://neon1.tech" };
      for (const [i, typed] of Object.keys(links).entries()) {
        address = typed;
        const answer = page.locator(".kc-sheet .f-answer").nth(i);
        await answer.click();
        await page.keyboard.type("words");
        await page.keyboard.press("ControlOrMeta+a");
        await page.click('.kc-tool[title="Add link"]');
        const got = await answer.locator("a").getAttribute("href", { timeout: 5000 });
        expect(got === links[typed], "a link's address was not finished", { typed, got });
      }
      // Quick presses each count; Backspace, or the toolbar, takes out an empty blank
      const blanks = page.locator(".kc-editing textarea.blank"), had = await blanks.count();
      await h2.click();
      await page.keyboard.press("End");
      await page.keyboard.press("Enter");
      await pick("Add", "Blank");
      expect(await blanks.count() === had + 1, "no blank was added");
      // (long enough for removing it to be a step of its own to undo)
      await page.waitForTimeout(600);
      await blanks.first().click();
      await page.click('.kc-tool[title="Remove the blank"]');
      expect(await blanks.count() === had, "the toolbar did not remove the blank");
      await page.click('.kc-tool[title="Undo"]');
      await blanks.first().click();
      await page.keyboard.press("Backspace");
      expect(await blanks.count() === had, "Backspace did not remove an empty blank");
      // Enter goes from a note's title into the note
      await pick("Add", "Note");
      const note = page.locator(".kc-editing .callout");
      await note.locator(".callout-title").click();
      await page.keyboard.press("End");
      await page.keyboard.press("Enter");
      await page.keyboard.type("inside");
      const lines = (await note.innerText()).trim().split(/\n+/);
      expect(await note.count() === 1 && lines.join() === "Note,inside", "Enter in a note's title did not go into the note", lines);
      expect(!errors.length, "script errors", errors);
    } finally { await context.close(); }
  });

  check("browser", "a form open in two tabs keeps the newer writing when the untouched tab prints or closes", async () => {
    const { page, context } = await open({}, FORM);
    try {
      await ready(page);
      const other = await context.newPage();
      await other.goto(run.origin + FORM);
      await ready(other);
      await first(page).click();
      await page.keyboard.type("Dana Kim");
      await page.waitForTimeout(500);
      await other.evaluate(() => { dispatchEvent(new Event("beforeprint")); dispatchEvent(new Event("afterprint")); });
      await other.close({ runBeforeUnload: true });
      await page.waitForTimeout(300);
      expect((await page.evaluate((k) => localStorage.getItem(k) ?? "", KEY)).includes("Dana Kim"), "the other tab removed the draft");
    } finally { await context.close(); }
  });

  check("browser", "a tab that slept takes in what another wrote as it wakes, with the cursor where it was", async () => {
    const { page, context } = await open({}, FORM);
    try {
      await ready(page);
      await first(page).click();
      await page.keyboard.type("Dana");
      await page.waitForTimeout(500);
      // Written with no word to this page, as a phone leaves a tab in the back
      await page.evaluate((k) => localStorage.setItem(k, localStorage.getItem(k).replace("Dana", "Dana Kim")), KEY);
      const at = await page.evaluate(() => { const { editor } = document.querySelector(".kc-editing"), { from } = editor.state.selection; document.dispatchEvent(new Event("visibilitychange")); return [from, editor.state.selection.from]; });
      expect((await first(page).innerText()).trim() === "Dana Kim", "the woken tab kept the older writing", await first(page).innerText());
      expect(at[0] === at[1], "the cursor moved", at);
      await page.keyboard.type("!");
      await page.waitForTimeout(500);
      expect((await page.evaluate((k) => localStorage.getItem(k), KEY)).includes(" Kim"), "the woken tab wrote over the newer writing");
    } finally { await context.close(); }
  });

  check("browser", "a title and date changed on their own are kept for a new edition of the document, and by a second tab", async () => {
    const DATED = "/knowledge/forms/incident-and-restore/", DATED_KEY = "neon1.fill.forms-incident-and-restore";
    const { page, context } = await open({}, DATED);
    const heads = (p) => p.evaluate(() => [...document.querySelectorAll(".kc-head-field")].map((e) => e.textContent));
    try {
      await ready(page);
      const other = await context.newPage();
      await other.goto(run.origin + DATED);
      await ready(other);
      const [title, date] = [page.locator(".titles h1 > .kc-head-field"), page.locator(".titles .filled .blank")];
      await title.fill("Front desk intake");
      await date.fill("December 24");
      await page.waitForTimeout(500);
      expect((await heads(other)).join() === "Front desk intake,December 24", "the second tab did not take the title and date", await heads(other));
      await first(other).click();
      await other.keyboard.type("Dana Kim");
      await other.waitForTimeout(500);
      const head = () => page.evaluate((k) => JSON.parse(localStorage.getItem(k)).head, DATED_KEY);
      expect((await head()).title === "Front desk intake", "the second tab wrote over the title", await head());
      await other.close();
      // The same draft with nothing in its body, as if written on an earlier edition
      await page.evaluate((k) => { const d = JSON.parse(localStorage.getItem(k)); d.doc = JSON.parse(JSON.stringify(d.doc).replace("Dana Kim", " ")); d.rev = 1; d.own = false; localStorage.setItem(k, JSON.stringify(d)); }, DATED_KEY);
      const later = await context.newPage();
      await later.goto(run.origin + DATED);
      await ready(later);
      expect((await heads(later)).join() === "Front desk intake,December 24", "a new edition dropped the title or date", await heads(later));
    } finally { await context.close(); }
  });

  check("browser", "changed wording from an earlier edition prints under that edition, and moves to this one only when asked", async () => {
    const { page, context, errors } = await open({}, FORM);
    const OLD = "Edition 0.1 · January 2026";
    const draft = () => page.evaluate((k) => JSON.parse(localStorage.getItem(k)), KEY);
    const foot = () => page.locator(".kc-sheet .sheet-foot-n > span:first-child").first().textContent();
    const line = () => page.locator(".kc-viewing").allInnerTexts();
    const heading = () => page.locator(".kc-editing h2").first().innerText();
    // Puts the draft back as one of an earlier edition, and opens the page again
    const earlier = async (change) => {
      await page.evaluate(([k, c]) => { const d = { ...JSON.parse(localStorage.getItem(k)), rev: 1, ...c }; if (c.edition === null) delete d.edition; localStorage.setItem(k, JSON.stringify(d)); }, [KEY, change]);
      await page.reload();
      await ready(page);
    };
    try {
      await ready(page);
      const now = await foot(), was = await heading(), newer = now.match(/Edition (\S+)/)?.[1];
      await first(page).click();
      await page.keyboard.type("Dana Kim");
      await page.locator(".kc-editing h2").first().click();
      await page.keyboard.press("End");
      await page.keyboard.type(" (ours)");
      await page.waitForTimeout(500);
      expect((await draft()).edition === now && (await draft()).own, "the draft does not keep the edition it was made from", [(await draft()).edition, (await draft()).own]);
      // A draft saved before editions were kept: no edition at the foot, rather than this one's
      await earlier({ edition: null });
      expect(await foot() === "" && (await line()).join().startsWith("You started this on an earlier edition."), "a draft of unknown edition names one", [await foot(), await line()]);
      await earlier({ edition: OLD });
      expect(await foot() === OLD && (await line()).join().startsWith(`You started this on edition 0.1. This page is now edition ${newer}.`), "the earlier edition is not named", [await foot(), await line()]);
      await page.emulateMedia({ media: "print" });
      await page.evaluate(() => dispatchEvent(new Event("beforeprint")));
      expect(await foot() === OLD, "it prints under another edition", await foot());
      await page.evaluate(() => dispatchEvent(new Event("afterprint")));
      await page.emulateMedia({ media: null });
      // Writing on keeps it the earlier edition's
      await first(page).click();
      await page.keyboard.type(" Jr");
      await page.waitForTimeout(500);
      expect((await draft()).edition === OLD && (await draft()).rev === 1, "writing on it renamed its edition", [(await draft()).edition, (await draft()).rev]);
      const before = JSON.stringify(await draft());
      await page.getByRole("button", { name: `Use edition ${newer}` }).press("Enter");
      await page.waitForTimeout(300);
      expect(await foot() === now && await heading() === was && !(await line()).length, "the page did not move to this edition", [await foot(), await heading(), await line()]);
      expect((await first(page).innerText()).includes("Dana Kim"), "the answer was not kept");
      expect((await draft()).edition === now && !(await draft()).own, "the moved draft is not this edition's", [(await draft()).edition, (await draft()).own]);
      // Focus is on Undo, which brings back the draft as it was
      await page.keyboard.press("Enter");
      await page.waitForTimeout(300);
      expect(JSON.stringify(await draft()) === before && await foot() === OLD && (await heading()).includes("(ours)"), "Undo did not bring the draft back", [await foot(), await heading()]);
      // Wording left alone: this edition's text with the answers, as before
      await earlier({ edition: OLD, own: false });
      expect(await foot() === now && !(await line()).length && await heading() === was, "unchanged wording should move by itself", [await foot(), await line()]);
      expect(!errors.length, "page errors", errors);
    } finally { await context.close(); }
  });

  check("browser", "plain text pasted into a document keeps every word, and only lines numbered one after another become a list", async () => {
    const { page, context } = await open({}, FORM);
    try {
      await ready(page);
      for (const [text, list] of [["OK. I will call tomorrow", false], ["no. 5 is broken", false], ["A. Smith called", false], ["2026. A good year", false], ["OK. One\nTwo", false], ["1. one\n2. two", true], ["a) one\nb) two", true]]) {
        const got = await page.evaluate((t) => {
          const { editor } = document.querySelector(".kc-editing"), copied = new DataTransfer();
          editor.commands.setContent({ type: "doc", content: [{ type: "paragraph" }] });
          editor.commands.focus("start");
          copied.setData("text/plain", t);
          editor.view.dom.dispatchEvent(new ClipboardEvent("paste", { clipboardData: copied, bubbles: true, cancelable: true }));
          return { list: !!editor.view.dom.querySelector("ol"), words: editor.getText({ blockSeparator: "\n" }).trim() };
        }, text);
        expect(got.list === list && (list || got.words === text), "the paste changed", { text, got });
      }
    } finally { await context.close(); }
  });
}
