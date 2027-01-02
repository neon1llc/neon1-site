// scripts/behavior/contact.cjs - The contact form, the report and feedback forms, and connecting a browser.

"use strict";
const { check, expect, open, polled, run } = require("./harness.cjs");

// The contact form
// Synthetic text only; the API is answered by the test, so nothing leaves the loopback origin
const MARK = "SYNTHETIC-CONTACT-7f3a";

const fillForm = async (page, email = "dana@example.com") => {
  if (!(await page.locator("#cfold").evaluate((d) => d.open))) await page.locator("#cfold > summary").click();
  await page.locator(".tdd-btn").click();
  await page.locator('label.pick:has(input[value="workflows"])').click();
  await page.locator('label.pick:has(input[value="security"])').click();
  if (!(await page.locator("#celse").isChecked())) await page.locator("label.pick:has(#celse)").click();
  await page.keyboard.press("Escape");
  await page.locator("[name=other]").fill("Printer setup");
  await page.locator("[name=today]").type(MARK);
  await page.locator("[name=name]").fill("Dana Kim");
  await page.locator("[name=email]").fill(email);
};

check("browser", "contact: without script, the form stays hidden and the email link remains", async () => {
  const { page, context } = await open({ javaScriptEnabled: false });
  try {
    expect(!(await page.locator("#cform").isVisible()), "the form shows without its script");
    expect(await page.locator('#contact a[href="mailto:hello@neon1.tech"]').count() && await page.locator('#contact a[href^="tel:"]').count() && (await page.locator('#contact a[href*="calendly.com"]').count()), "a way row is missing");
  } finally { await context.close(); }
});

// The contact section: steps, ways, and facts start on one line as three equal columns from 1001px and follow one another in that order below it;
// below that the label column is 96px (in the columns each label stands over its facts), every fact is its own line, and each outbound way's arrow shares the fold arrow's middle and sits halfway down its row
for (const [label, viewport, wide] of [["wide", { width: 1440, height: 900 }, true], ["phone", { width: 390, height: 844, isMobile: true, hasTouch: true }, false]]) {
  check("browser", `contact: steps, ways, and facts line up, one fact to a line, rows at least 56px (${label})`, async () => {
    const { page, context } = await open({ viewport });
    try {
      await page.route("**/1NEON/api/auth/signup", (r) => r.fulfill({ status: 200, contentType: "application/json", body: '{"open":true}' }));
      await page.reload();
      await page.locator("#contact").scrollIntoViewIfNeeded();
      await page.waitForFunction(() => !document.querySelector("[data-signup]").hidden);
      const m = await page.evaluate(() => {
        const R = (e) => e.getBoundingClientRect(), q = (s) => document.querySelector(s);
        const ways = R(q(".ways")), fit = R(q(".fit")), lead = R(q("#contact .lead")), h2 = R(q("#contact-h")), steps = R(q("#contact .steps"));
        const rows = [...q(".ways").children].filter((e) => e.offsetParent).map((e) => R(e).height);
        // The outbound arrow's drawing is centered a 160th of its box left of the box's middle; the fold's closed arrow fills its box
        const link = q("a.way.ext"), out = getComputedStyle(link, "::after"), fold = getComputedStyle(q("#cfold > summary"), "::after");
        const edge = parseFloat(out.width) * 0.50625 + parseFloat(out.marginRight), mid = parseFloat(fold.width) / 2, rowSpan = out.gridRowEnd, gap = parseFloat(getComputedStyle(q(".contact-cols")).columnGap);
        return { ways, fit, left: [h2.left, lead.left, steps.left], rows, labels: [...document.querySelectorAll(".fit dt")].map((d) => R(d).width), u: +getComputedStyle(document.documentElement).getPropertyValue("--u") || 1, edge, facts: [...document.querySelectorAll(".fit .fact")].map((f) => R(f).height), sep: !!q(".fit .sep"), lead, steps, mid, rowSpan, gap };
      });
      expect(m.left.every((x) => Math.abs(x - m.left[0]) < 0.5), "the heading, lead, and steps do not share a left edge", m.left);
      expect(m.rows.every((h) => h >= 56 * m.u), "a way row is under 56px at this size", m.rows);
      if (!wide) expect(m.labels.every((w) => Math.abs(w - 96 * m.u) < 0.5), "the label column is not 96px at this size", m.labels);
      else expect(m.labels.every((w) => Math.abs(w - m.fit.width) < 0.5), "in the three columns a label does not stand over its facts at the column's width", m.labels);
      expect(!m.sep && m.facts.every((h) => h > 0), "the facts carry separator characters");
      expect(Math.abs(m.lead.bottom + 24 * m.u - m.steps.top) < 1, "the lead is not --sp-5 above the steps", [m.lead.bottom, m.steps.top]);
      expect(Math.abs(m.edge - m.mid) < 0.5 && m.rowSpan === "span 2", "an outbound way's arrow is off the fold arrow's middle, or not centered down its whole row", [m.edge, m.mid, m.rowSpan]);
      if (wide) {
        const cols = [m.steps, m.ways, m.fit];
        expect(cols.every((c) => Math.abs(c.top - m.steps.top) < 0.5 && Math.abs(c.width - m.steps.width) < 0.5), "the three columns do not start on one line at equal width", cols);
        expect(Math.abs(m.ways.left - m.steps.right - m.gap) < 0.5 && Math.abs(m.fit.left - m.ways.right - m.gap) < 0.5 && m.gap > 0, "the columns are not --col-gap apart, steps then ways then facts", cols);
      } else {
        expect(Math.abs(m.steps.bottom + 32 * m.u - m.ways.top) < 1, "the steps are not --sp-6 above the ways", [m.steps.bottom, m.ways.top]);
        expect(m.fit.top >= m.ways.bottom, "the facts are not below the ways", [m.ways, m.fit]);
      }
    } finally { await context.close(); }
  });
}

check("browser", "contact: the fold opens with its arrow turned down, and a send posts every pick and the visitor's words", async () => {
  const { page, context, errors } = await open();
  try {
    let sent = null;
    await page.route("**/1NEON/api/contact", async (r) => { sent = { body: r.request().postDataJSON(), header: r.request().headers()["x-1neon"] }; await r.fulfill({ status: 200, contentType: "application/json", body: '{"ok":true}' }); });
    await page.locator("#contact").scrollIntoViewIfNeeded();
    expect(!(await page.locator("#cform").isVisible()), "the form shows before the fold is opened");
    await fillForm(page);
    const turned = await page.locator("#cfold > summary").evaluate((s) => getComputedStyle(s, "::after").transform);
    expect(turned !== "none", "the arrow did not turn when the fold opened", turned);
    await page.locator('#cform [type="submit"]').click();
    await page.waitForSelector("#cdone:not([hidden])");
    const b = sent && sent.body;
    expect(sent && sent.header === "1" && b.topics.join() === "workflows,security" && b.other === "Printer setup" && b.today.includes(MARK) && !b.website, "unexpected request", sent);
    expect((await page.locator("#cdoneTo").textContent()) === "dana@example.com", "the confirmation names the wrong address");
    expect(!page.url().includes(MARK), "the message reached the URL");
    const stored = await page.evaluate(() => JSON.stringify({ ...localStorage }) + JSON.stringify({ ...sessionStorage }));
    expect(!stored.includes(MARK), "the message reached browser storage");
    expect(!errors.length, "page errors", errors);
  } finally { await context.close(); }
});

check("browser", "contact: a saved message whose email is late says so, and the next one that goes says Sent", async () => {
  const { page, context, errors } = await open();
  try {
    let queued = true;
    await page.route("**/1NEON/api/contact", (r) => r.fulfill({ status: 200, contentType: "application/json", body: JSON.stringify(queued ? { ok: true, queued } : { ok: true }) }));
    await page.locator("#contact").scrollIntoViewIfNeeded();
    await fillForm(page);
    await page.locator('#cform [type="submit"]').click();
    await page.waitForSelector("#cdone:not([hidden])");
    expect((await page.locator("#cdoneHead").textContent()) === "Saved." && (await page.locator("#cdoneLate").isVisible()), "a late email reads as sent", await page.locator("#cdone").innerText());
    queued = false;
    await page.locator("#cagain").click();
    await page.waitForSelector("#cform:not([hidden])");
    await page.locator("#cform [name=today]").fill("A second synthetic message.");
    await page.locator("#cform [name=name]").fill("Dana Synthetic");
    await page.locator("#cform [name=email]").fill("dana@example.com");
    await page.locator('#cform [type="submit"]').click();
    await page.waitForSelector("#cdone:not([hidden])");
    expect((await page.locator("#cdoneHead").textContent()) === "Sent." && !(await page.locator("#cdoneLate").isVisible()), "the late line stayed", await page.locator("#cdone").innerText());
    expect(!errors.length, "page errors", errors);
  } finally { await context.close(); }
});

check("browser", "contact: the form has its own address, /#contact?message=1: a link opens it, Back closes it, Forward opens it again, and a reload keeps it", async () => {
  const { page, context, errors } = await open();
  try {
    const isOpen = () => page.locator("#cfold").evaluate((d) => d.open);
    const settle = (want) => page.waitForFunction((w) => document.getElementById("cfold").open === w && !document.getElementById("cfold").style.height, want);
    await page.goto(`${page.url().split("#")[0]}#contact?message=1`);
    await page.reload();
    await settle(true);
    expect(await isOpen(), "the address did not open the form on arrival");
    await page.locator("#cfold > summary").click();
    await settle(false);
    expect(!page.url().includes("message=1"), "closing left the address on the form", page.url());
    await page.locator("#cfold > summary").click();
    await settle(true);
    expect(page.url().endsWith("#contact?message=1"), "opening did not put the address in the URL", page.url());
    await page.goBack();
    await settle(false);
    await page.goForward();
    await settle(true);
    expect(!errors.length, "page errors", errors);
  } finally { await context.close(); }
});

check("browser", "contact: the topic list opens from the keyboard, Escape and Enter close it without sending, and unticked words aren't sent", async () => {
  const { page, context, errors } = await open();
  try {
    let sent = null, calls = 0;
    await page.route("**/1NEON/api/contact", async (r) => { calls++; sent = r.request().postDataJSON(); await r.fulfill({ status: 200, contentType: "application/json", body: '{"ok":true}' }); });
    await page.locator("#contact").scrollIntoViewIfNeeded();
    await page.locator("#cfold > summary").click();
    const button = page.locator(".tdd-btn"), list = page.locator(".tdd-panel"), value = page.locator(".tdd-value");
    // Opening the fold moves the cursor to the message, a moment later: the keys wait for that
    await polled(page, () => document.activeElement?.name === "today" && !document.getElementById("cfold").style.height);
    await button.focus();
    await page.keyboard.press("Enter");
    await list.waitFor();
    await page.keyboard.press("Tab");
    await page.keyboard.press("Space");
    expect((await value.textContent()) === "Custom software", "the button doesn't say what's picked", await value.textContent());
    await page.keyboard.press("Enter");
    await list.waitFor({ state: "hidden" });
    expect(await button.evaluate((b) => b === document.activeElement && b.getAttribute("aria-expanded") === "false"), "Enter did not close the list back to the button");
    await button.click();
    await page.locator("label.pick:has(#celse)").click();
    await page.keyboard.press("Escape");
    await list.waitFor({ state: "hidden" });
    expect(calls === 0 && !(await page.locator("#cstatus").textContent()), "closing the list sent or checked the form");
    await page.locator("#cform [name=today]").fill("A synthetic message about printers.");
    await page.locator("#cform [name=name]").fill("Dana Synthetic");
    await page.locator("#cform [name=email]").fill("dana@example.com");
    await page.locator('#cform [type="submit"]').click();
    expect(calls === 0 && /Say what else/.test(await page.locator("#cstatus").textContent()), "an empty \"something else\" was sent");
    await page.locator("[name=other]").fill("Printer setup");
    await button.click();
    await page.locator("label.pick:has(#celse)").click();
    await page.locator("[name=other]").waitFor({ state: "hidden" });
    await page.locator('#cform [type="submit"]').click();
    await page.waitForSelector("#cdone:not([hidden])");
    expect(sent.topics.join() === "software" && sent.other === "", "unexpected request", sent);
    await page.locator("#cagain").click();
    await page.waitForSelector("#cform:not([hidden])");
    expect((await value.textContent()) === "Choose topics" && !(await page.locator("#celse").isChecked()), "a new message keeps the old picks");
    expect(!errors.length, "page errors", errors);
  } finally { await context.close(); }
});

check("browser", "contact: missing fields are named and nothing is sent; a refusal says what to do", async () => {
  const { page, context } = await open();
  try {
    let calls = 0;
    await page.route("**/1NEON/api/contact", (r) => { calls++; return r.fulfill({ status: 429, contentType: "application/json", body: '{"error":"too_many","message":"That\'s a lot of messages in an hour."}' }); });
    await page.locator("#contact").scrollIntoViewIfNeeded();
    await page.locator("#cfold > summary").click();
    await page.locator('#cform [type="submit"]').click();
    expect(calls === 0, "an incomplete form was sent");
    expect(/Say what's going on/.test(await page.locator("#cstatus").textContent()), "the problems were not named");
    await fillForm(page);
    await page.locator('#cform [type="submit"]').click();
    await page.waitForFunction(() => /hello@neon1.tech/.test(document.getElementById("cstatus").textContent));
    expect(calls === 1 && !(await page.locator("#cform").evaluate((f) => f.hidden)), "the form did not stay for another try");
  } finally { await context.close(); }
});

// With no connection the browser's fetch throws its own words, which differ by browser and end without a full stop
check("browser", "contact: a send that can't reach the server says so in the site's words, and keeps the draft", async () => {
  const { page, context, errors } = await open();
  try {
    let calls = 0;
    await page.route("**/1NEON/api/contact", (r) => { calls++; return r.abort("failed"); });
    await page.locator("#contact").scrollIntoViewIfNeeded();
    await fillForm(page);
    await page.locator('#cform [type="submit"]').click();
    await page.waitForFunction(() => /hello@neon1.tech/.test(document.getElementById("cstatus").textContent));
    const said = await page.locator("#cstatus").textContent();
    expect(said === "That didn't send. You can also email hello@neon1.tech.", "the browser's own error reached the visitor", said);
    const after = await page.evaluate(() => ({ today: document.querySelector("[name=today]").value, disabled: document.querySelector('#cform [type="submit"]').disabled, hidden: document.getElementById("cform").hidden }));
    expect(after.today.includes(MARK) && !after.disabled && !after.hidden, "the draft or the form was not kept", after);
    expect(calls === 1, "the message was sent more than once", calls);
    expect(!errors.length, "page errors", errors);
  } finally { await context.close(); }
});

// PS-02: a send that never answers ends in an uncertain-outcome message within the deadline, keeps the
// draft, sends once, and leaves retrying to the visitor. The page clock is faked, so no real wait
check("browser", "contact: a send that never answers stops waiting, keeps the draft, and sends only once", async () => {
  const { page, context, errors } = await open();
  try {
    await page.clock.install();
    let calls = 0;
    await page.route("**/1NEON/api/contact", () => { calls++; }); // never fulfilled
    await page.locator("#contact").scrollIntoViewIfNeeded();
    await fillForm(page);
    await page.locator('#cform [type="submit"]').click();
    await page.locator("[name=email]").press("Enter"); // a second submit while the first is pending
    expect(await page.locator('#cform [type="submit"]').isDisabled(), "the send button stays enabled while pending");
    await page.clock.runFor(14000);
    expect(/Sending/.test(await page.locator("#cstatus").textContent()), "gave up before the deadline");
    await page.clock.runFor(2000);
    await page.waitForFunction(() => /couldn't be confirmed/.test(document.getElementById("cstatus").textContent));
    const after = await page.evaluate(() => ({ today: document.querySelector("[name=today]").value, email: document.querySelector("[name=email]").value,
      disabled: document.querySelector('#cform [type="submit"]').disabled, hidden: document.getElementById("cform").hidden }));
    expect(after.today.includes(MARK) && after.email === "dana@example.com" && !after.disabled && !after.hidden, "the draft or the form was not kept", after);
    expect(/hello@neon1.tech/.test(await page.locator("#cstatus").textContent()), "the message does not name the email address");
    expect(calls === 1, "the message was sent more than once", calls);
    expect(!errors.length, "page errors", errors);
  } finally { await context.close(); }
});

// Connecting a browser: a minute between codes, and on a phone the field's step at the panel's bottom
check("browser", "connect this browser: a new code waits a minute, the count runs on while the panel is closed, and a tapped field brings the panel to its bottom", async () => {
  run.consentEnabled = true;
  try {
    const { page, context, errors } = await open({ viewport: { width: 390, height: 560 }, hasTouch: true, isMobile: true });
    try {
      let sent = 0;
      await page.route("**/amplify/v1/visit", (r) => r.fulfill({ json: { verify: true } }));
      await page.route("**/amplify/v1/device/code", (r) => { sent += 1; return r.fulfill({ status: 202, json: { request: "a".repeat(24) } }); });
      await page.clock.install();
      await page.reload({ waitUntil: "load" });
      await page.evaluate(() => document.dispatchEvent(new CustomEvent("n1:settings-cookies")));
      const panel = page.locator("dialog.n1-settings[open]");
      const atBottom = () => panel.locator(".n1-settings-body").evaluate((el) => el.scrollHeight - el.clientHeight - el.scrollTop);
      const tapped = async (name) => {
        await panel.locator(".n1-settings-body").evaluate((el) => { document.activeElement.blur(); el.scrollTop = el.scrollHeight - el.clientHeight - 60; });
        await panel.locator(`[name=${name}]`).tap();
        await page.clock.runFor(100);
        expect(await atBottom() <= 1, `tapping the ${name} field left the panel short of its bottom`, await atBottom());
      };
      await tapped("email");
      await panel.locator("[name=email]").fill("someone@example.com");
      await panel.getByRole("button", { name: "send code" }).click();
      const again = panel.locator("[data-resend]");
      await again.waitFor();
      // The address stays inside the block the recorder never reads, and nowhere else on the page
      const shown = await page.evaluate(() => {
        const hidden = document.querySelector("[data-amplify-ui]");
        const out = document.body.cloneNode(true);
        out.querySelectorAll("[data-amplify-ui]").forEach((el) => el.remove());
        return { inside: hidden.contains(document.querySelector(".amplify-sent")) && hidden.textContent.includes("someone@example.com"), outside: out.innerHTML.includes("someone@example.com") };
      });
      expect(shown.inside && !shown.outside, "the typed address is outside what recordings block", shown);
      expect(await again.isDisabled() && /in (60|59)s$/.test(await again.textContent()), "the new code link is not waiting", await again.textContent());
      await tapped("code");
      await panel.locator(".n1-settings-x").click();
      await page.clock.runFor(30_000);
      await page.evaluate(() => document.dispatchEvent(new CustomEvent("n1:settings-cookies")));
      expect(await again.isDisabled() && /in (30|29|28)s$/.test(await again.textContent()), "closing lost the count", await again.textContent());
      await page.clock.runFor(31_000);
      expect(await again.isEnabled() && await again.textContent() === "send a new code" && sent === 1, "the link did not come back after a minute", { sent, text: await again.textContent() });
      await again.click();
      await page.waitForFunction(() => document.querySelector("[data-resend]")?.disabled);
      expect(sent === 2, "one press sends one code", sent);
      // Pressed for the Paste bubble, the field has a still page; a paste with spaces keeps all six digits
      const code = panel.locator("[name=code]"), timer = panel.locator("[data-resend]");
      await code.dispatchEvent("pointerdown");
      const still = await timer.textContent();
      await page.waitForTimeout(2200);
      expect(await timer.textContent() === still, "the countdown moved under a press on the field", still);
      await code.fill(" 123 456 ");
      expect(await code.inputValue() === "123456", "a pasted code lost digits", await code.inputValue());
      // While the answer is out the button says so and can't be pressed; a wrong code gives it back
      let answer;
      await page.route("**/amplify/v1/device", async (r) => { if (r.request().method() !== "POST") return r.fallback(); await new Promise((ok) => { answer = ok; }); return r.fulfill({ status: 400, json: {} }); });
      await panel.locator("[name=code]").fill("123456");
      const verify = panel.locator(".n1-line .n1-btn");
      await verify.click();
      await page.waitForFunction(() => document.querySelector(".amplify-spin"));
      expect(await verify.isDisabled() && await verify.textContent() === "verifying", "the button does not show it is working", await verify.textContent());
      while (!answer) await new Promise((ok) => setTimeout(ok, 50));
      answer();
      await page.waitForFunction(() => !document.querySelector(".amplify-spin"));
      expect(await verify.isEnabled() && await verify.textContent() === "verify" && (await panel.locator(".amplify-note").textContent()) === "That didn't match.", "a wrong code did not give the button back", await verify.textContent());
      expect(!errors.length, "page errors", errors);
    } finally { await context.close(); }
  } finally { run.consentEnabled = false; }
});

check("browser", "AS-03: the wheel over a long contact message scrolls the box, not the page", async () => {
  const { page, context } = await open({ reducedMotion: "no-preference" }, "/#contact");
  try {
    await page.waitForTimeout(1200);
    await page.locator("#cfold > summary").click();
    // The fold eases open while its view glides to the top; the check starts once both have settled
    await polled(page, () => document.getElementById("cfold").open && !document.getElementById("cfold").style.height);
    await page.waitForTimeout(100);
    const box = page.locator("[name=today]");
    await box.fill(Array.from({ length: 40 }, (_, i) => `synthetic line ${i}`).join("\n"));
    await box.evaluate((t) => (t.scrollTop = 0));
    // The centered view re-snaps once the message grows it, so the check starts when the page has stopped
    await page.waitForTimeout(1200);
    const y0 = await page.evaluate(() => scrollY);
    const b = await box.boundingBox();
    await page.mouse.move(b.x + 20, b.y + 20);
    await page.mouse.wheel(0, 200);
    await page.waitForTimeout(600);
    const moved = (await page.evaluate(() => scrollY)) - y0, inner = await box.evaluate((t) => t.scrollTop);
    expect(moved === 0 && inner > 0, "the page moved or the box didn't", { moved, inner });
  } finally { await context.close(); }
});

// The gate's answer sets how long the page works: one without a difficulty once kept /report-bug/ searching for good
check("browser", "report-bug: a form-gate answer with no difficulty in it leaves the page working", async () => {
  const { page, context } = await open();
  try {
    await page.route("**/1NEON/api/form-gate/**", (r) => r.fulfill({ status: 200, contentType: "application/json", body: "{}" }));
    await page.evaluate(() => { location.href = "/report-bug/"; });
    await page.waitForURL("**/report-bug/");
    await page.waitForTimeout(800);
    const alive = await Promise.race([page.evaluate(() => new Promise((ok) => setTimeout(() => ok(true), 50))), new Promise((ok) => setTimeout(() => ok(false), 4000))]);
    expect(alive, "the page stopped answering");
  } finally { await context.close(); }
});

// The dropdown's own options are the list of places, so a place added to the form needs nothing in the script
check("browser", "report-bug, feedback: the dropdown opens on the page a link names, and on nothing for a name it doesn't offer", async () => {
  for (const url of ["/report-bug/", "/feedback/"]) {
    const { page, context, errors } = await open({}, `${url}?from=neo`);
    try {
      const where = page.locator('select[name="where"]');
      for (const value of await where.locator("option:not([value=''])").evaluateAll((all) => all.map((o) => o.value))) {
        await page.goto(new URL(`${url}?from=${value}`, page.url()).href);
        expect(await where.inputValue() === value, `${url}?from=${value} doesn't choose it`, await where.inputValue());
      }
      await page.goto(new URL(`${url}?from=moon`, page.url()).href);
      expect(await where.inputValue() === "", `${url}?from=moon chooses something`, await where.inputValue());
      expect(!errors.length, "page errors", errors);
    } finally { await context.close(); }
  }
});

check("browser", "report-bug: a screenshot over the limit is left out with a message naming the file, its size, and the limit", async () => {
  const { page, context, errors } = await open({}, "/report-bug/");
  try {
    const png = Buffer.concat([Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]), Buffer.alloc(4 * 1024 * 1024)]);
    await page.locator("#rb-file").setInputFiles({ name: "big.png", mimeType: "image/png", buffer: png });
    await page.waitForTimeout(500);
    const text = await page.locator(".rb-err").first().textContent().catch(() => "");
    expect(/big\.png/.test(text) && /4(\.0)? MB/.test(text) && /3 MB/.test(text), "no message names the file, its size, and the limit", text);
    expect(!(await page.locator("#rb-list li").count()), "the large file was added");
    await page.locator("#rb-file").setInputFiles({ name: "note.png", mimeType: "image/png", buffer: Buffer.from("not an image") });
    await page.waitForTimeout(500);
    expect(/isn't a PNG or JPEG/.test(await page.locator(".rb-err").first().textContent().catch(() => "")), "a file that isn't an image gets no message");
    expect(!errors.length, "page errors", errors);
  } finally { await context.close(); }
});

check("browser", "AS-09: an empty send marks each required field with its own described error", async () => {
  const { page, context } = await open();
  try {
    let posts = 0;
    await page.route("**/1NEON/api/contact", (r) => { posts++; return r.fulfill({ status: 200, body: "{}" }); });
    await page.locator("#contact").scrollIntoViewIfNeeded();
    await page.locator("#cfold > summary").click();
    await page.locator('#cform [type="submit"]').click();
    const marks = await page.evaluate(() => [...document.querySelectorAll("#cform [aria-invalid=true]")].map((e) => !!document.getElementById(e.getAttribute("aria-describedby") || "")?.textContent));
    expect(marks.length >= 3 && marks.every(Boolean), "a flagged field has no described message", marks);
    expect(posts === 0, "an empty form was sent");
  } finally { await context.close(); }
});
