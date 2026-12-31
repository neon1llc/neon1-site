// scripts/behavior/rabbit.cjs - The white rabbit can be entered, understood, and left from the keyboard.

"use strict";
const { MATRIX_STYLE, check, expect, open, overrides, polled, until } = require("./harness.cjs");

// Rabbit's animation-frame callbacks by name, so a check can see whether the scene loop still runs
// Init scripts are serialized into the page, so this one repeats the style line instead of calling MATRIX_STYLE
const COUNT_FRAMES = () => {
  try { localStorage.setItem("neon1.style", "matrix"); } catch {}
  const raf = window.requestAnimationFrame.bind(window), caf = window.cancelAnimationFrame.bind(window);
  const pending = (window.__frames = new Map());
  window.requestAnimationFrame = (cb) => { const id = raf((t) => { pending.delete(id); cb(t); }); pending.set(id, cb.name); return id; };
  window.cancelAnimationFrame = (id) => { pending.delete(id); caf(id); };
};

const sceneFrames = (page) => page.evaluate(() => [...window.__frames.values()].filter((n) => n === "frame").length);

// The white rabbit
const rabbit = (page) => page.evaluate(() => {
  const root = document.getElementById("whiteRabbit"), a = document.activeElement;
  const how = root.querySelector(".white-rabbit-how");
  // Anything on screen that could be pressed or read as a control: there should never be one over the scene or the card
  const shown = (el) => { const r = el.getBoundingClientRect(), c = getComputedStyle(el); return r.width > 1 && r.height > 1 && c.visibility === "visible" && c.display !== "none"; };
  return {
    state: root.dataset.state, mode: root.dataset.mode, progress: root.dataset.progress,
    canvases: document.querySelectorAll(".white-rabbit-gl").length,
    focus: a.id || a.tagName,
    controls: [...root.querySelectorAll("button, a, [role=group], .chip")].filter(shown).length,
    howShown: !!how && shown(how), howText: how ? how.textContent : "",
  };
});

const isState = (page, s) => until(page, (s) => document.getElementById("whiteRabbit").dataset.state === s, s);

// The scene renders in software here, so the GPU checks use a small window
const SMALL = { viewport: { width: 480, height: 320 }, reducedMotion: "no-preference", init: COUNT_FRAMES };

// Tab from the top of the page to the way in; it is off screen until focused, then in view
async function tabToRabbit(page) {
  // The way in joins the tab order once the rabbit is wired
  await page.waitForSelector("#whiteRabbitIn:not([hidden])", { state: "attached", timeout: 15000 });
  for (let i = 0; i < 40; i++) {
    await page.keyboard.press("Tab");
    if (await page.evaluate(() => document.activeElement.id === "whiteRabbitIn")) {
      const box = await page.locator("#whiteRabbitIn").boundingBox();
      const vp = page.viewportSize();
      expect(box && box.y >= 0 && box.y + box.height <= vp.height, "the focused way in is not on screen", box);
      // It eases in, as every change of state does
      await page.waitForTimeout(400);
      const shown = await page.evaluate(() => getComputedStyle(document.getElementById("whiteRabbitIn")).opacity === "1");
      expect(shown, "the focused way in is not visible");
      return;
    }
  }
  throw new Error("Tab never reached the white rabbit's way in");
}

check("browser", "rabbit: keyboard entry, no controls on screen, Tab, Esc, and focus back (reduced motion card)", async () => {
  const { page, context, errors } = await open({ init: COUNT_FRAMES });
  try {
    await tabToRabbit(page);
    await page.keyboard.press("Enter");
    let r = await rabbit(page);
    expect(r.state === "caught" && r.mode === "card" && r.focus === "whiteRabbitHow", "Enter did not catch and focus the line that says how to move", r);
    expect(!r.howShown && /Esc leaves/.test(r.howText) && r.controls === 0, "something explains or controls the scene on screen", r);
    // Each press moves the card 0.15 x CARD_GAIN, so two presses play it without reaching the end, where a control shows
    for (let i = 0; i < 2; i++) await page.keyboard.press("PageDown");
    r = await rabbit(page);
    expect(r.state === "playing" || r.state === "done", "the down keys did not play the card", r);
    expect(r.controls === 0, "a control showed over the card", r);
    await page.keyboard.press("Tab"); await page.keyboard.press("Shift+Tab");
    r = await rabbit(page);
    expect(r.focus === "whiteRabbitHow", "Tab left the rabbit while the page is covered", r);
    await page.keyboard.press("Escape");
    expect(await isState(page, "idle"), "Esc did not end the entry", await rabbit(page));
    r = await rabbit(page);
    expect(r.focus === "whiteRabbitIn", "focus did not return to the way in", r);
    // Again, leaving with Esc while only caught
    await page.keyboard.press("Enter");
    expect((await rabbit(page)).state === "caught", "a second entry did not catch");
    await page.keyboard.press("Escape");
    r = await rabbit(page);
    expect(r.state === "idle" && r.focus === "whiteRabbitIn", "Esc while caught did not leave and restore focus", r);
    expect(!(await sceneFrames(page)), "the card started the scene loop");
    expect(!errors.length, "page errors", errors);
  } finally { await context.close(); }
});

check("browser", "rabbit: the keyboard way in shows only with keyboard focus, never after a touch entry", async () => {
  const { page, context } = await open({ viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true, init: MATRIX_STYLE }, "/?rabbit=p0.5");
  try {
    const seen = () => page.evaluate(() => { const c = getComputedStyle(document.getElementById("whiteRabbitIn")); return c.opacity !== "0" && c.clipPath === "none"; });
    expect(!(await seen()), "the way in shows before anyone tabs to it");
    expect(await isState(page, "playing"), "the test flag did not catch a rabbit", await rabbit(page));
    await page.keyboard.press("Escape");
    expect(await isState(page, "idle"), "Esc did not leave", await rabbit(page));
    await page.evaluate(() => scrollTo(0, innerHeight * 2));
    await page.waitForTimeout(300);
    expect(!(await seen()), "the way in shows after leaving, or over the sections below");
  } finally { await context.close(); }
});

// The rabbit runs behind the page, so a press on something in front of it is that thing's: a choice in Settings must take even with the rabbit under it
check("browser", "rabbit: a press on Settings with the rabbit behind it makes the choice and catches nothing", async () => {
  const { page, context, errors } = await open({ reducedMotion: "no-preference", init: MATRIX_STYLE }, "/?rabbit=now");
  try {
    await polled(page, () => !!document.getElementById("whiteRabbit").dataset.spot, null, 30000);
    await page.evaluate(() => document.querySelector("[data-n1-settings-open]").click());
    await page.locator("n1-settings dialog[open]").waitFor();
    // Pressed the moment the rabbit's place is written, at that place, before it falls any further
    await page.evaluate(() => new Promise((done) => {
      const root = document.getElementById("whiteRabbit"), label = document.querySelector('n1-settings input[name$="-theme"][value="sentinel"]').parentElement;
      new MutationObserver((_, watch) => {
        watch.disconnect();
        const [clientX, clientY] = root.dataset.spot.split(" ").map(Number);
        label.dispatchEvent(new MouseEvent("click", { bubbles: true, cancelable: true, clientX, clientY }));
        done();
      }).observe(root, { attributes: true, attributeFilter: ["data-spot"] });
    }));
    expect((await rabbit(page)).state === "idle", "a press on Settings caught the rabbit behind it", await rabbit(page));
    // The two themes cross-fade, so the new one is in place a frame or two after the press
    expect(await polled(page, () => !document.documentElement.dataset.effects).then(() => true, () => false), "the press on Sentinel did not take");
    expect(!errors.length, "page errors", errors);
  } finally { await context.close(); }
});

check("browser", "rabbit: a touch screen leaves the card by swiping back up", async () => {
  const { page, context } = await open({ viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true, init: MATRIX_STYLE }, "/?rabbit=p0.5");
  try {
    expect(await isState(page, "playing"), "the test flag did not catch a rabbit", await rabbit(page));
    expect((await rabbit(page)).controls === 0, "a control showed over the card", await rabbit(page));
    const cdp = await context.newCDPSession(page);
    const touch = (type, y) => cdp.send("Input.dispatchTouchEvent", { type, touchPoints: type === "touchEnd" ? [] : [{ x: 195, y }] });
    for (let i = 0; i < 40 && (await rabbit(page)).state !== "idle"; i++) {
      await touch("touchStart", 200);
      for (let y = 260; y <= 800; y += 60) await touch("touchMove", y);
      await touch("touchEnd");
    }
    expect(await isState(page, "idle"), "swiping back up did not leave", await rabbit(page));
  } finally { await context.close(); }
});

check("gpu", "rabbit: turning on reduced motion mid-scene switches to the still card and stops the loop", async () => {
  const { page, context, errors } = await open(SMALL, "/?rabbit=p0.4");
  try {
    expect(await until(page, () => !!document.getElementById("whiteRabbit").dataset.progress, null, 90000), "the scene never rendered", await rabbit(page));
    expect(await sceneFrames(page) === 1, "the scene loop is not running");
    await page.emulateMedia({ reducedMotion: "reduce" });
    await until(page, () => document.getElementById("whiteRabbit").dataset.mode === "card");
    const r = await rabbit(page);
    expect(r.mode === "card" && r.canvases === 0 && r.controls === 0, "the scene did not hand over to the card", r);
    expect(!(await sceneFrames(page)), "the scene loop kept running in the card");
    await page.keyboard.press("Escape");
    expect(await isState(page, "idle"), "the card did not leave", await rabbit(page));
    expect(!errors.length, "page errors", errors);
  } finally { await context.close(); }
});

check("gpu", "rabbit: nothing to press shows at the window, and Tab stays on the rabbit", async () => {
  const { page, context, errors } = await open(SMALL, "/?rabbit=p0.7");
  try {
    expect(await until(page, () => !!document.getElementById("whiteRabbit").dataset.progress, null, 90000), "the scene never rendered", await rabbit(page));
    let r = await rabbit(page);
    expect(r.controls === 0 && !r.howShown, "something to press showed over the scene at the window", r);
    await page.keyboard.press("Tab");
    r = await rabbit(page);
    expect(r.focus === "whiteRabbitHow", "Tab left the rabbit while the scene covers the page", r);
    expect(!errors.length, "page errors", errors);
  } finally { await context.close(); }
});

check("browser", "rabbit: at the end of the card, \"go back\" and the model credits are the controls, Tab reaches both, and Enter fades back to the landing", async () => {
  const { page, context, errors } = await open({ init: COUNT_FRAMES });
  try {
    await tabToRabbit(page);
    await page.keyboard.press("Enter");
    expect(await isState(page, "caught"), "Enter did not catch the rabbit", await rabbit(page));
    await page.keyboard.press("End");
    expect(await isState(page, "done"), "End did not finish the card", await rabbit(page));
    let r = await rabbit(page);
    expect(r.controls === 2, "\"go back\" and the credits are not the two controls at the end", r);
    await page.keyboard.press("Tab");
    expect(await page.evaluate(() => document.activeElement.classList.contains("white-rabbit-back")), "Tab did not reach \"go back\"", await rabbit(page));
    await page.keyboard.press("Tab");
    expect(await page.evaluate(() => document.activeElement.getAttribute("href") === "/media/white-rabbit/CREDITS-3.txt"), "Tab did not reach the model credits", await rabbit(page));
    await page.keyboard.press("Tab");
    expect((await rabbit(page)).focus === "whiteRabbitHow", "Tab did not cycle back to the line that says how to move", await rabbit(page));
    await page.keyboard.press("Tab");
    await page.keyboard.press("Enter");
    expect(await isState(page, "idle"), "\"go back\" did not return to the landing", await rabbit(page));
    r = await rabbit(page);
    expect(r.focus === "whiteRabbitIn", "focus did not return to the way in", r);
    expect(!(await sceneFrames(page)), "the card started the scene loop");
    expect(!errors.length, "page errors", errors);
  } finally { await context.close(); }
});

check("gpu", "rabbit: \"go back\" shows only at the end and plays the walk back calmly to the landing", async () => {
  const { page, context, errors } = await open(SMALL, "/?rabbit=p1");
  try {
    // The scene loads and renders in software here, as the context-loss checks below allow for
    expect(await until(page, () => document.getElementById("whiteRabbit").dataset.state === "done", null, 90000), "the scene never reached the end", await rabbit(page));
    let r = await rabbit(page);
    expect(r.controls === 2, "\"go back\" and the credits are not the two controls at the end", r);
    await page.click(".white-rabbit-back");
    r = await rabbit(page);
    expect(r.state === "reversing" && r.controls === 0, "\"go back\" did not start playing back, or stayed on screen", r);
    // Calm: after two seconds most of the walk is still ahead, and the progress only ever goes down
    const seen = [];
    for (let i = 0; i < 8; i++) { await page.waitForTimeout(250); seen.push(+(await rabbit(page)).progress); }
    expect(seen[seen.length - 1] > 0.6, "\"go back\" rushed: too much of the walk went by in two seconds", seen);
    expect(seen.every((x, i) => !i || x <= seen[i - 1] + 0.001), "the walk did not play steadily back", seen);
    // The scene moves at most a twentieth of a second per frame, and software rendering on a shared runner can take seconds a frame,
    // so the walk back takes minutes there. It is judged by whether it keeps moving, not by the clock
    let least = seen[seen.length - 1], moved = Date.now();
    for (r = await rabbit(page); r.state !== "idle" && Date.now() - moved < 60000; r = await rabbit(page)) {
      expect(+r.progress <= least + 0.001, "the walk turned around on its way back", { least, r });
      if (+r.progress < least) { least = +r.progress; moved = Date.now(); }
      await page.waitForTimeout(500);
    }
    expect(r.state === "idle", "\"go back\" never reached the landing", r);
    expect(!(await sceneFrames(page)), "the scene loop kept running after the landing returned");
    expect(!errors.length, "page errors", errors);
  } finally { await context.close(); }
});

for (const [when, p] of [["at the start", "0.02"], ["midway", "0.5"], ["at the end", "1"]]) {
  check("gpu", `rabbit: context lost ${when}, then the card, then leaving, leaves no scene loop`, async () => {
    const { page, context, errors } = await open(SMALL, `/?rabbit=p${p}`);
    try {
      expect(await until(page, () => !!document.getElementById("whiteRabbit").dataset.progress, null, 90000), "the scene never rendered", await rabbit(page));
      await page.evaluate(() => document.querySelector(".white-rabbit-gl").getContext("webgl2").getExtension("WEBGL_lose_context").loseContext());
      expect(await until(page, () => document.getElementById("whiteRabbit").dataset.mode === "card"), "no fallback after the context was lost", await rabbit(page));
      const r = await rabbit(page);
      expect(r.canvases === 0 && !(await sceneFrames(page)), "the scene or its loop outlived the fallback", { r, frames: await sceneFrames(page) });
      await page.keyboard.press("Escape");
      expect(await isState(page, "idle"), "Esc did not leave the card", await rabbit(page));
      await page.waitForTimeout(500);
      expect(!(await sceneFrames(page)), "a scene frame was scheduled after leaving");
      expect(!errors.length, "page errors", errors);
    } finally { await context.close(); }
  });
}

check("gpu", "rabbit: catch, leave, and catch again before the scene loads builds one scene, and leaving frees it", async () => {
  let release;
  const gate = new Promise((r) => (release = r));
  overrides.set("/js/white-rabbit-scene.js", async (b) => { await gate; return b; });
  const { page, context, errors } = await open(SMALL);
  try {
    await tabToRabbit(page);
    await page.keyboard.press("Enter");
    await page.keyboard.press("Escape");
    await page.locator("#whiteRabbitIn").focus();
    await page.keyboard.press("Enter");
    expect((await rabbit(page)).state === "caught", "the second catch did not take");
    release();
    expect(await until(page, () => !!document.querySelector(".white-rabbit-gl"), null, 30000), "no scene was built");
    await page.waitForTimeout(1000);
    expect((await rabbit(page)).canvases === 1, "more than one scene was built", await rabbit(page));
    await page.keyboard.press("PageDown");
    expect(await until(page, () => !!document.getElementById("whiteRabbit").dataset.progress, null, 90000), "the scene never played", await rabbit(page));
    await page.keyboard.press("Escape");
    expect(await isState(page, "idle"), "Esc did not play back out", await rabbit(page));
    await page.waitForTimeout(1500);
    const r = await rabbit(page);
    expect(r.canvases === 0 && !(await sceneFrames(page)), "the scene was not freed after leaving", r);
    expect(!errors.length, "page errors", errors);
  } finally { overrides.delete("/js/white-rabbit-scene.js"); await context.close(); }
});

check("gpu", "rabbit: a room model that lands after leaving is dropped, and repeat entries keep one scene at most", async () => {
  let release;
  const gate = new Promise((r) => (release = r));
  // The first request is the fetch ahead, which the scene waits for; only the loader's own request after it is held
  let asked = 0;
  overrides.set("/media/white-rabbit/room-3.glb", async (b) => { if (asked++) await gate; return b; });
  const { page, context, errors } = await open(SMALL);
  try {
    await tabToRabbit(page);
    await page.keyboard.press("Enter");
    expect(await until(page, () => !!document.querySelector(".white-rabbit-gl"), null, 30000), "no scene was built");
    await page.keyboard.press("Escape");
    await page.waitForTimeout(1500); // past the delayed drop
    expect((await rabbit(page)).canvases === 0, "the scene outlived its entry", await rabbit(page));
    expect(asked > 1, "the scene never asked for the room model", asked);
    release();
    await page.waitForTimeout(1500);
    overrides.delete("/media/white-rabbit/room-3.glb");
    let most = 0;
    for (let i = 0; i < 3; i++) {
      await page.locator("#whiteRabbitIn").focus();
      await page.keyboard.press("Enter");
      await page.waitForTimeout(400);
      most = Math.max(most, (await rabbit(page)).canvases);
      await page.keyboard.press("Escape");
      await page.waitForTimeout(200);
    }
    await page.waitForTimeout(1500);
    const r = await rabbit(page);
    expect(most <= 1 && r.canvases === 0 && r.state === "idle", "entries left scenes behind", { most, r });
    expect(!(await sceneFrames(page)), "a scene frame is still scheduled");
    expect(!errors.length, "page errors", errors);
  } finally { overrides.delete("/media/white-rabbit/room-3.glb"); await context.close(); }
});
