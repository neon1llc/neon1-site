// src/app/public/js/amplify-consent.js - Visitor monitoring on public pages, and its notice and setting.
// Nothing loads unless the page names the /amplify/v1 endpoint in its neon1-amplify meta tag. It's on by default,
// except where the law asks first (the server says where), and off after a saved "off".
// Typed text is never read: recordings mask every input, and events carry no field values. Pages show typed words back (a
// search's "no match" line, its address), so from the first keystroke a recording keeps only pointer, scrolling, and
// window size, and later pages in the tab are recorded with every word on them hidden.

import { encodeKeeps, reconcileKeeps, storageBlocked } from "/shared/ui/privacy-state.js";

// Inside 1NEON everything on screen is a client's, so only its shape is kept: no words, no names, and no record's ID in
// an address. The demo and walkthroughs are left out
const PORTAL = /^\/1NEON(\/|$)/i.test(location.pathname);
const MADE_UP = /^\/1NEON\/(demo|live|example)(\/|$)/i;
const shapes = PORTAL ? await import("/js/shapes.js") : null;
// The sample project can draw before followScreens notices it, so each point of sending asks the address itself
const onMadeUp = () => PORTAL && MADE_UP.test(location.pathname);
const screenPath = () => (PORTAL ? shapes.shapePath(location.pathname) : location.pathname);

const meta = document.querySelector('meta[name="neon1-amplify"]');
if (meta?.content === "/amplify/v1" && !MADE_UP.test(location.pathname) && !/^\/+bright(\/|$)/i.test(location.pathname)) initialize();

function initialize() {
  const choiceKey = "neon1.privacy";          // "off" | "on"; a storage key name. gitleaks:allow
  const seenKey = "neon1.privacy.seen";  // gitleaks:allow
  const okKey = "neon1.privacy.ok";      // pressed OK or Allow; gitleaks:allow
  const deviceKey = "neon1.device";       // set once this browser is verified; gitleaks:allow
  const skipKey = "neon1.privacy.skip";  // parts unchecked, comma separated. gitleaks:allow
  const visitorKey = "neon1.visitor";
  const visitedKey = "neon1.visitor.at";  // when that ID last went with a visit; gitleaks:allow
  const RETURN_LASTS = 90 * 24 * 60 * 60 * 1000;
  const sessionKey = "neon1.visit";
  const seqKey = "neon1.visit.seq";
  // Never watched: marked content, Neo, and places that show back what someone typed or picked
  const hidden = "[data-private], .n1chat, #cdoneTo, .rb-name";
  const typedKey = "neon1.visit.typed";
  // A browser can refuse storage outright, and then even naming localStorage throws. A choice couldn't be remembered there, so
  // nothing is asked, sent, or recorded, and the panel says so
  const blocked = storageBlocked();
  const localStorage = blocked ? null : window.localStorage, sessionStorage = blocked ? null : window.sessionStorage;
  const read = (store, key) => { try { return store.getItem(key); } catch { return null; } };
  const write = (store, key, value) => { try { value === null ? store.removeItem(key) : store.setItem(key, value); } catch { /* private mode: asked again next time */ } };
  const id = (store, key) => {
    let value = read(store, key);
    if (!value) { value = crypto.randomUUID(); write(store, key, value); }
    return value;
  };

  // A return-visit ID that hasn't been used for 90 days is dropped. One saved before this was dated starts its 90
  // days the next time it's used
  if (Date.now() - Number(read(localStorage, visitedKey) || Date.now()) > RETURN_LASTS) {
    write(localStorage, visitorKey, null);
    write(localStorage, visitedKey, null);
  }
  // What a visitor can turn off, each on its own. Sources and returns only ever go along with
  // visits or activity: with both of those off, nothing about a visit is sent
  const parts = [["pages", "visits"], ["recording", "activity"], ["details", "sources"], ["return", "returns"]];
  const skipped = () => new Set((read(localStorage, skipKey) || "").split(",").filter(Boolean));
  // The two essential switches (shared/ui/prefs.js writes them; this file only reads before it has loaded). "s" and "p"
  // are what is switched off
  const keepCookie = () => document.cookie.match(/(?:^|; )n1_keep=([^;]*)/)?.[1] ?? null;
  const keptOff = () => {
    const cookie = keepCookie(), local = read(localStorage, "neon1.privacy.keep");
    const value = encodeKeeps(reconcileKeeps(cookie, local));
    if (cookie !== null || local !== null) {
      if (cookie !== value) document.cookie = `n1_keep=${value}; Path=/; Max-Age=34560000; SameSite=Lax; Domain=neon1.tech; Secure`;
      if (local !== value) write(localStorage, "neon1.privacy.keep", value);
    }
    return reconcileKeeps(cookie, local).value;
  };
  const keeping = (code) => keptOff() === "on" || !keptOff().includes(code);
  const has = (part) => !skipped().has(part);

  // ---- Typing ----
  // Set once a visitor types anywhere, or arrives on an address that carries a search. Kept for the tab's visit
  let typed = false;
  let halt = null;
  // A page you can write in puts a saved draft back into its text, headings, and contents list, so it counts as typed
  // from the start: never recorded, and its events carry no words from the page
  const writable = () => !!document.querySelector('.kc-sheet.fillable, [contenteditable]:not([contenteditable="false"])');
  const hasTyped = () => PORTAL || typed || writable() || read(sessionStorage, typedKey) === "1" || new URLSearchParams(location.search).has("q") || location.hash.startsWith("#q=");
  const writes = (el) => el?.isContentEditable || el?.tagName === "TEXTAREA" || (el?.tagName === "INPUT" && !/^(button|checkbox|color|image|radio|range|reset|submit)$/.test(el.type));
  // Caught on the window before the page reacts, so nothing that shows the words is recorded
  for (const name of ["beforeinput", "compositionstart", "paste", "drop", "input"]) {
    addEventListener(name, (event) => {
      // A chosen, pasted, or dropped file counts too: its name is shown back
      const files = event.clipboardData?.files?.length || event.dataTransfer?.files?.length;
      if (!files && !writes(event.composedPath()[0])) return;
      typed = true;
      write(sessionStorage, typedKey, "1");
      halt?.();
    }, true);
  }

  let askFirst = true;
  let policyReady = false;
  // The newer parts the collector takes now: "typing", "search", "neo", "portal", "rhythm". neon1 switches them with no deploy
  let taken = [];
  // In California, or where the region can't be told, recordings and the finer detail wait for a yes, as they do where
  // monitoring is asked first: a saved "on" from the earlier notice never covered them
  let askRecord = false;
  // Whether this site's collector can verify a device yet
  let canVerify = false;
  const mayRecord = () => !(askRecord || askFirst) || read(localStorage, okKey) === "1";
  const detail = new Set(["hover", "rage", "dead", "field", "paste", "copy", "idle", "away"]);
  let active = false;
  let queue = [];
  let timers = [];
  let stops = [];
  const recordingEnds = [];

  // ---- What's remembered ----
  // The same answers live in a cookie the server sets, which Safari doesn't delete after a week away as it does
  // what a script saves. Each side restores the other, and an "off" from either one wins
  const kept = new URLSearchParams(document.cookie.match(/(?:^|; )neon1_privacy=([^;]*)/)?.[1] ?? "");
  if (kept.get("c") === "off" || (kept.get("c") && !read(localStorage, choiceKey))) write(localStorage, choiceKey, kept.get("c"));
  if (kept.get("k")) write(localStorage, skipKey, [...new Set([...skipped(), ...kept.get("k").split(".")])].join(","));
  if (kept.get("s") && !read(localStorage, seenKey)) write(localStorage, seenKey, kept.get("s"));
  if (kept.get("o") && kept.get("c") !== "off") write(localStorage, okKey, "1");
  // The letters of the essential switches that are off, from whichever saved copy counts (shared/ui/privacy-state.js)
  const savedOff = keptOff() === "on" ? "" : keptOff();
  const returnMigrationKey = "neon1.privacy.return-migrated.v1"; // gitleaks:allow
  let migratedReturns = false;
  if (read(localStorage, returnMigrationKey) !== "1") {
    const oldReturnOff = skipped().has("return") || (savedOff.includes("s") && savedOff.includes("p"));
    write(localStorage, returnMigrationKey, "1");
    if (oldReturnOff) {
      const next = skipped();
      next.add("return");
      write(localStorage, skipKey, [...next].join(","));
      migratedReturns = true;
    }
  }
  // An off restored from the choice cookie, or saved by an earlier build, takes what was stored before it
  if (read(localStorage, choiceKey) === "off" || !has("return")) {
    write(localStorage, visitorKey, null);
    write(localStorage, visitedKey, null);
  }
  if (savedOff.includes("s")) write(localStorage, "1neon.email", null);
  function keep(changed = false) {
    if (!policyReady) return;
    const choice = read(localStorage, choiceKey), seen = read(localStorage, seenKey), skip = [...skipped()];
    // An existing cookie is always rewritten, even with nothing left off, or it would switch parts off again on the next load
    if (changed || choice || seen || skip.length || migratedReturns || /(?:^|; )neon1_privacy=/.test(document.cookie)) void send("choice", { choice, skip, seen, ok: read(localStorage, okKey) === "1" }, true);
  }

  // ---- Notice ----
  const notice = document.createElement("div");
  notice.className = "amplify-banner";
  notice.dataset.amplifyUi = "";
  notice.hidden = true;
  notice.setAttribute("role", "region");
  notice.setAttribute("aria-label", "Monitoring notice");
  const why = "neon1 monitors and records activity across its website and related services to protect users, maintain the security and integrity of our systems, and improve your experience.";

  // Raise when the notice changes materially, so a closed bar shows again
  const version = "5";
  const SIX_MONTHS = 182 * 24 * 60 * 60 * 1000;
  // Closed stays closed for six months, stored as the version and when; a settings choice is kept apart and never resets
  const closedLately = () => {
    const [at, when] = (read(localStorage, seenKey) || "").split(":");
    if (at !== version) return false;
    if (!when) write(localStorage, seenKey, version + ":" + Date.now());
    return !when || Date.now() - Number(when) < SIX_MONTHS;
  };
  function showNotice() {
    // #notice brings the bar back after it has been closed
    if (location.hash !== "#notice" && closedLately()) return;
    // A saved off stands: the bar then only closes, and the settings panel is where it's turned back on
    const off = read(localStorage, choiceKey) === "off";
    notice.innerHTML =
      '<p>' + why + (off ? ' It\'s off in this browser.' : askFirst ? ' It stays off unless you allow it.' : '') +
      ' <a href="/knowledge/policies/privacy/">Privacy Policy</a></p>' +
      (off ? '' : askFirst ? '<button type="button" class="btn" data-allow>Allow</button>' : mayRecord() ? '' : '<button type="button" class="btn" data-allow>OK</button>') +
      '<button type="button" class="amplify-x" data-x aria-label="close"><svg viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" aria-hidden="true"><path d="M6 6l12 12M18 6L6 18"/></svg></button>';
    notice.hidden = false;
    document.body.append(notice);
    // The page keeps focused controls, and Neo's button, clear of the bar
    // A frame later, so the page's own size watchers never see the change mid-pass
    sizes = new ResizeObserver(() => requestAnimationFrame(() => closing || !notice.offsetHeight || room(notice.offsetHeight)));   // it steps aside for the menu and Neo without giving up its room
    sizes.observe(notice);
    notice.querySelector("[data-x]").addEventListener("click", dismiss);
    notice.querySelector("[data-allow]")?.addEventListener("click", () => { agree(); dismiss(); });
  }
  let sizes, closing = false;
  // On a screen too short for the landing and the bar together, the landing is taller by what doesn't fit. Someone further
  // down the page keeps their place as that comes and goes. Says whether it had to
  const landing = document.querySelector(".hero");
  function room(height) {
    const root = document.documentElement, set = () => root.style.setProperty("--amplify-bar", height + "px");
    if (!landing || landing.getBoundingClientRect().bottom > 0) return set(), false;
    const before = landing.offsetHeight;
    root.style.overflowAnchor = "none";   // or Chrome would make up for it a second time
    set();
    const grew = landing.offsetHeight - before;
    if (grew) scrollBy({ top: grew, behavior: "instant" });
    requestAnimationFrame(() => root.style.removeProperty("overflow-anchor"));
    return true;
  }
  // Closes at the press, then fades for the site's short transition while the room it held settles. The bar keeps
  // catching clicks until it's gone, so a second press never lands on what's under it
  function dismiss() {
    if (closing || notice.hidden) return;
    closing = true;
    write(localStorage, seenKey, version + ":" + Date.now());   // closed, which is not agreement
    keep();
    const held = notice.contains(document.activeElement);
    const main = held && document.querySelector("main");
    if (main) { main.tabIndex = -1; main.focus({ preventScroll: true }); }
    sizes?.disconnect();
    const gone = () => { notice.hidden = true; notice.classList.remove("is-closing"); document.documentElement.classList.remove("amplify-closing"); closing = false; };
    if (!room(0)) document.documentElement.classList.add("amplify-closing");
    notice.classList.add("is-closing");
    // No animations to wait for where motion is off
    Promise.allSettled(notice.getAnimations().map((animation) => animation.finished)).then(gone);
  }

  // ---- The one setting, opened from the footer's settings ----
  // Built as the settings panel is (shared/ui/settings.js): its frame, title line, X, group labels, switches, and buttons
  const dialog = document.createElement("dialog");
  dialog.className = "n1-settings amplify-settings";
  dialog.dataset.amplifyUi = "";
  dialog.dataset.scaleExempt = "";
  dialog.tabIndex = -1;
  dialog.setAttribute("aria-labelledby", "amplify-settings-title");
  // What each thing is, said when its (i) is pressed. It must match the Privacy Policy
  // Each says what it is, then how long it's kept
  const ABOUT = {
    logs: ["The usual logs that keep the site safe. A passed human check is remembered for 90 days, and a browser you've signed in to 1NEON on for 180, to warn you of new ones.", "Kept 90 days, or up to a year after an attack"],
    privacy: ["Remembers what you pick here, so anything you turn off stays off.", "Kept until you clear it"],
    signin: ["Keeps you signed in to 1NEON.", "Kept up to 30 days"],
    saved: ["Remembers your display preferences, like theme and size.", "Kept until you clear them"],
    chats: ["Keeps your chats with Neo, and how you set the chat window, in this browser, so they're here when you come back. Off, they go when you close the tab.", "Kept 30 days after you last use one, or until you delete it"],
    pages: ["Pages you visit, what you click and scroll, where your pointer rests, how long you stay, errors, which form boxes you use, and that you searched, used Neo, copied, or pasted (not the words), so we can see what's useful and what's gathering dust. Rough totals of how typing went in forms, tied to no visit, stay 13 months.", "Kept 90 days"],
    recording: ["Recorded activity from your visit, like pages, clicks, scrolling, and mouse movement, so we can see what's confusing, improve it, and spot abuse. What you type isn't recorded.", "Kept 30 days"],
    details: ["Where you're visiting from: the site that sent you, your device and browser, and your IP address, which gives a rough area.", "Kept 90 days"],
    return: ["A random ID in your browser, so we know a second visit isn't someone new.", "Kept 90 days after your last visit"],
    device: ["Connects this browser to you, so neon1 knows these visits are yours. A code confirms your email.", "Kept 400 days, or until you turn it off"],
  };

  // Why a locked switch can't be changed: its own note, apart from what the (i) says the thing does
  const WHY = { logs: "Always on. The site isn't safe without it.", privacy: "Always on. Without it, your choices would be lost." };
  // The (i) is the shared one, in an .ink-row with its name (shared/neon1.css, "The middle line"); shared.wireInfo() makes it work when the panel first opens
  const info = (id, name) => '<button type="button" class="n1-i" aria-expanded="false" aria-controls="ap-about-' + id + '" aria-label="about ' + name + '"></button>';
  const note = (id) => '<p class="n1-about" id="ap-about-' + id + '" hidden>' + ABOUT[id][0] + '<span class="n1-life">' + ABOUT[id][1] + '</span></p>';
  // Looks like the other switches, on, with a lock in its knob. It never moves; hovering, focusing, or pressing it says why
  const locked = (id, name) => '<li class="ap-item"><div class="ap-line"><span class="ink-row ink-before"><span class="ap-name">' + name + '</span>' + info(id, name) + '</span>' + note(id) + '<button type="button" class="ap-locked ink-tap" role="switch" aria-checked="true" aria-disabled="true" aria-label="' + name + '" aria-controls="ap-why-' + id + '" aria-describedby="ap-why-' + id + '" data-n1-note><span class="n1-tr n1-on" aria-hidden="true"></span></button><p class="n1-about" id="ap-why-' + id + '" hidden>' + WHY[id] + '</p></div></li>';
  const essential = ([code, part, id, name]) => '<li class="ap-item ap-choice"><div class="ap-line"><span class="ink-row ink-before"><label class="ap-name" for="ap-' + part + '">' + name + '</label>' + info(id, name) + '</span>' + note(id) +
    '<label class="n1-use amplify-switch"><input type="checkbox" role="switch" id="ap-' + part + '" data-keep="' + part + '" data-code="' + code + '"><span class="n1-tr" aria-hidden="true"></span></label></div></li>';
  // Neo's chats (shared/chat-save.js): the same choice as in the chat's own settings. 1NEON's pages keep none
  const chats = PORTAL ? "" : essential(["", "chats", "chats", "chats"]).replace('data-keep="chats" data-code=""', "data-chats");
  const choice = ([part, name]) => '<div class="ap-item ap-choice"><div class="ap-line"><span class="ink-row ink-before"><label class="ap-name" for="ap-' + part + '">' + name + '</label>' + info(part, name) + '</span>' + note(part) +
    '<label class="n1-use amplify-switch"><input type="checkbox" role="switch" id="ap-' + part + '" data-part="' + part + '"><span class="n1-tr" aria-hidden="true"></span></label></div></div>';
  // The title line comes from the shared module when the panel first opens
  dialog.innerHTML =
    '<div class="n1-settings-body">' +
    (blocked ? '<p class="n1-unsaved" role="note">This browser blocks storage, so these settings can\'t be saved. Everything optional stays off.</p>' : '') +
    '<fieldset><legend>essential</legend><ul class="n1-rows ap-list">' + locked("logs", "security") + locked("privacy", "privacy") + [["s", "sessions", "signin", "sessions"], ["p", "preferences", "saved", "preferences"]].map(essential).join("") + chats + '</ul></fieldset>' +
    '<fieldset><legend>optional</legend><div class="ap-options">' + parts.map(choice).join("") + '</div></fieldset>' +
    '<div class="amplify-device" role="group" aria-labelledby="ap-device" hidden>' +
    '<div class="ap-line ap-head"><span class="ink-row"><span class="ap-title" id="ap-device">connect this browser</span>' + info("device", "connect this browser") + '</span>' + note("device") + '<span class="ap-step"></span></div>' +
    '<div class="ap-steps"></div><p class="helper warn amplify-note" role="status"></p></div>' +
    '</div><div class="n1-settings-foot amplify-foot"><button type="button" class="amplify-back ink-tap" aria-label="back to preferences" hidden>' +
    '<svg class="ink-x" viewBox="0 0 13.8 11.82" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M12.7 5.91H1.1M5.91 1.1 1.1 5.91l4.81 4.81"/></svg></button><p class="n1-links"><a href="/knowledge/policies/privacy/">privacy policy</a><span class="sep" aria-hidden="true">\\</span><a href="/knowledge/company/monitoring/">monitoring and recording</a></p>' +
    '</div>';
  let closeInfo;
  document.body.append(dialog);
  const boxes = [...dialog.querySelectorAll("[data-part]")];
  const keepBoxes = [...dialog.querySelectorAll("[data-keep]")];
  const chatBox = dialog.querySelector("[data-chats]");
  const showChats = () => chatBox && void import("/shared/chat-save.js").then(({ keepsVisit }) => { chatBox.checked = !keepsVisit(); });
  document.addEventListener("n1:chats", showChats);
  // ---- Verify device: marks this browser with a code sent to its owner's email ----
  const deviceBox = dialog.querySelector(".amplify-device");
  const panel = deviceBox.querySelector(".ap-steps");
  const counter = deviceBox.querySelector(".ap-step");
  const status = deviceBox.querySelector("[role=status]");
  const field = (name, label, attributes) => '<input class="n1-input" name="' + name + '" aria-label="' + label + '" placeholder="' + label + '" required ' + attributes + '>';
  const action = (label) => '<button class="n1-btn">' + label + '</button>';
  const call = async (path, method, body) => {
    const response = await fetch("/amplify/v1/" + path, { method, credentials: "same-origin", cache: "no-store", ...(body && { headers: { "content-type": "application/json" }, body: JSON.stringify(body) }) });
    if (!response.ok) throw new Error(String(response.status));
    return response.status === 204 ? {} : response.json();
  };
  // "Safari on iPhone": enough to tell one's own browsers apart
  const likely = () => {
    const agent = navigator.userAgent;
    const browser = [["DuckDuckGo", /DuckDuckGo|Ddg/], ["Edge", /Edg/], ["Opera", /OPR/], ["Firefox", /Firefox|FxiOS/], ["Chrome", /Chrome|CriOS/], ["Safari", /Safari/]].find(([, sign]) => sign.test(agent))?.[0];
    const system = /iPhone|iPad|Android|Mac|Windows|Linux/.exec(agent)?.[0];
    return [browser, system].filter(Boolean).join(" on ");
  };
  const OFFLINE = "You're offline.";
  let request = "";
  let busy = false;
  // One request at a time; what went wrong is said under the fields, which are marked when they are what's wrong
  async function attempt(work, wrong) {
    if (busy) return;
    busy = true;
    status.textContent = "";
    panel.querySelectorAll("[aria-invalid]").forEach((el) => el.removeAttribute("aria-invalid"));
    try { await work(); }
    catch (error) {
      status.textContent = !navigator.onLine || error instanceof TypeError ? OFFLINE : error.message === "400" ? wrong : error.message === "410" ? "That code expired." : "Try again later, or email hello@neon1.tech.";
      if (/^4(00|10)$/.test(error.message)) panel.querySelector("[name=email], [name=code]")?.setAttribute("aria-invalid", "true");
    }
    busy = false;
  }
  function step(html, submit, wrong, count = "") {
    counter.textContent = count;
    deviceBox.append(status);   // out of the form that is about to be replaced
    panel.innerHTML = "<form novalidate>" + html + "</form>";
    deviceBox.querySelector(":scope > .n1-links")?.remove();
    status.textContent = "";
    panel.firstChild.addEventListener("submit", (event) => {
      event.preventDefault();
      // The browser's own bubble would sit over the panel, so an empty or malformed field is said in the same place as the rest
      const bad = [...event.target.elements].find((el) => el.willValidate && !el.validity.valid);
      if (bad) { bad.setAttribute("aria-invalid", "true"); bad.focus(); status.textContent = bad.type === "email" ? (bad.value ? "Check that email address." : "Enter your email.") : bad.name === "code" ? "Enter the 6 digits." : "Name this device."; return; }
      const values = Object.fromEntries(new FormData(event.target));
      if (busy) return;
      // The button says what it is doing and can't be pressed again until there's an answer
      const button = event.target.querySelector(".n1-btn"), label = button.textContent;
      const doing = { verify: "verifying", "send code": "sending", "turn off": "turning off" }[label];
      button.disabled = true;
      button.setAttribute("aria-busy", "true");
      button.innerHTML = doing + '<span class="amplify-spin" aria-hidden="true"></span>';
      void attempt(() => submit(values), wrong).finally(() => {
        button.disabled = false;
        button.removeAttribute("aria-busy");
        button.textContent = label;
        // The line that says why makes the step taller: the links under it stay in sight
        if (panel.contains(button)) reveal();
      });
    });
  }
  // A finger on the code field may be after the phone's Paste bubble, which a change on the page can put away: the
  // countdown holds still for a few seconds, and so does the panel if the field was already in use
  let held = 0, still = 0;
  deviceBox.addEventListener("pointerdown", (event) => {
    if (!event.target.matches("input[name=code]")) return;
    held = Date.now() + 8000;
    still = document.activeElement === event.target ? held : 0;
  });
  // A pasted code often brings spaces along: only its digits are kept, then six of them
  deviceBox.addEventListener("input", (event) => {
    if (event.target.name !== "code") return;
    held = still = 0;
    const digits = event.target.value.replace(/\D/g, "").slice(0, 6);
    if (event.target.value !== digits) event.target.value = digits;
  });
  // When another code may be sent to an address. The server holds the same minute; this only shows it
  const WAIT = 60_000, waits = new Map();
  const sendCode = async (email, again) => {
    ({ request } = await call("device/code", "POST", { email }));
    if (!(waits.get(email) > Date.now())) waits.set(email, Date.now() + WAIT);
    askCode(email, again);
    panel.querySelector("[name=code]").focus({ preventScroll: true });
    reveal();
  };
  const links = (...buttons) => deviceBox.insertAdjacentHTML("beforeend", '<p class="n1-links">' + buttons.map(([key, text]) => '<button type="button" data-' + key + '>' + text + '</button>').join('<span class="sep" aria-hidden="true">\\</span>') + '</p>');
  const on = (key, run) => deviceBox.querySelector("[data-" + key + "]").addEventListener("click", run);
  const askEmail = () => step('<p class="ap-why">Connects this browser to you, so neon1 knows these visits are yours.</p><div class="n1-line">' + field("email", "email", 'type="email" autocomplete="email"') + action("send code") + '</div>',
    ({ email }) => sendCode(email.trim()), "Check that email address.", "step 1 of 2");
  // Connecting or disconnecting falls between two visits: what was recorded is sent and the visit ends, the change is made,
  // then a new visit and return ID begin. A change that fails puts the visit back as it was
  async function betweenVisits(change) {
    const wasActive = active;
    const previous = {
      visit: read(sessionStorage, sessionKey), sequence: read(sessionStorage, seqKey),
      visitor: read(localStorage, visitorKey), visited: read(localStorage, visitedKey),
    };
    await flush(true);
    await drainRecordings();
    stop();
    write(sessionStorage, sessionKey, null);
    write(sessionStorage, seqKey, null);
    write(localStorage, visitorKey, null);
    write(localStorage, visitedKey, null);
    try {
      await change();
    } catch (error) {
      write(sessionStorage, sessionKey, previous.visit);
      write(sessionStorage, seqKey, previous.sequence);
      write(localStorage, visitorKey, previous.visitor);
      write(localStorage, visitedKey, previous.visited);
      if (wasActive && wanted()) start();
      throw error;
    }
    uncounted = true;   // this page's timings began before the change
    if (wanted()) start();
  }
  // Only the code is asked for. The device names itself and can be renamed once it's verified
  function askCode(email, again) {
    step('<p class="amplify-sent"></p><div class="n1-line">' + field("code", "code", 'inputmode="numeric" autocomplete="one-time-code" pattern="[0-9]{6}"') + action("verify") + '</div>',
    async ({ code }) => {
      // Verification never joins earlier activity: the unlinked visit ends before the response can set a device cookie
      await betweenVisits(async () => {
        await call("device", "POST", { request, code, name: likely() });
        write(localStorage, deviceKey, crypto.randomUUID());
      });
      showVerified();
    }, "That didn't match.", "step 2 of 2");
    // Only some addresses can be verified for now, and the answer mustn't say which
    panel.querySelector(".amplify-sent").textContent = "if this address can be verified and hasn't had today's limit, a " + (again ? "new " : "") + "code is on its way to " + email +
      // Said for every address, so it names no one
      (location.hostname === "dev.neon1.tech" ? ". dev sends codes only to listed addresses." : "");
    // Under the message, so what went wrong stays next to the fields
    panel.querySelector(".n1-line").after(status);
    links(["resend", "send a new code"], ["change", "change email"]);
    on("resend", () => void attempt(() => sendCode(email, true), "Try again later, or email hello@neon1.tech."));
    on("change", () => { askEmail(); panel.querySelector("input").focus({ preventScroll: true }); reveal(); });
    // Counted from the clock, so it's right however long the panel was closed
    const resend = deviceBox.querySelector("[data-resend]");
    (function count() {
      if (!resend.isConnected) return;
      const left = waits.get(email) - Date.now();
      if (Date.now() >= held) {
        resend.disabled = left > 0;
        resend.textContent = left > 0 ? "send a new code in " + Math.ceil(left / 1000) + "s" : "send a new code";
      }
      if (left > 0 || Date.now() < held) setTimeout(count, left > 0 ? left % 1000 || 1000 : 1000);
    })();
  }
  function showVerified() {
    step('<div class="n1-row"><span></span>' + action("turn off") + '</div>', async () => {
      // The connected visit ends here, so nothing after this joins it
      await betweenVisits(async () => {
        await call("device", "DELETE");
        write(localStorage, deviceKey, null);
      });
      askEmail();
    }, "Try again later, or email hello@neon1.tech.");
    panel.querySelector("span").textContent = "connected";
  }
  // The verification box is available in settings to every visitor. The server decides which addresses can receive dev mail.
  async function showDevice() {
    deviceBox.hidden = !canVerify;
    if (deviceBox.hidden || panel.firstChild) return;
    if (!read(localStorage, deviceKey)) return askEmail();
    // Without a connection nothing is known either way, so the mark stays and the next opening asks again
    if (!navigator.onLine) { status.textContent = OFFLINE; return; }
    let found;
    try { found = await call("device", "GET"); }
    catch {
      status.textContent = "Couldn't check this connection. Try again.";
      links(["retry", "try again"]);
      on("retry", () => { panel.replaceChildren(); void showDevice(); });
      return;
    }
    status.textContent = "";
    if (found.name) showVerified(); else { write(localStorage, deviceKey, null); askEmail(); }
  }

  function show() {
    void showDevice();
    const on = wanted();
    for (const box of boxes) box.checked = on && has(box.dataset.part) && (box.dataset.part !== "recording" || mayRecord()) && (box.dataset.part !== "details" || mayRecord());
    for (const box of keepBoxes) box.checked = keeping(box.dataset.code);
    showChats();
    if (!blocked) return;
    if (chatBox) chatBox.disabled = true;
    // The two essential ones are also a cookie, which may still work
    for (const box of navigator.cookieEnabled ? boxes : [...boxes, ...keepBoxes]) { box.disabled = true; box.checked = false; }
  }
  // The server re-sets the choice as its own cookie, which Safari keeps past a week, and with sessions off ends what it
  // keeps about a sign-in. Said again on each later visit while something is off, so a failed call is made up
  const tellServer = () => {
    keptOff(); // Persist the effective off choice before the server reads the cookie
    return void fetch("/1NEON/api/auth/keep", { method: "POST", credentials: "same-origin", keepalive: true, headers: { "x-1neon": "1" } }).catch(() => { /* said again next visit */ });
  };
  if (keptOff() !== "on") tellServer();
  async function switchKept(box) {
    const part = box.dataset.keep, requested = box.checked;
    try {
      const { setKeeps } = await import("/shared/ui/prefs.js");
      setKeeps(part, requested);
    } catch {
      box.checked = !requested;
      box.removeAttribute("aria-invalid");
      return;
    }
    if (part === "sessions" && !box.checked) {
      // Nothing about signing in outlasts the browser now: the address kept to fill in goes, and the server ends the rest with it
      write(localStorage, "1neon.email", null);
      write(localStorage, "1neon.last", null);
    }
    tellServer();
    show();
  }
  dialog.addEventListener("change", (event) => {
    if (event.target === chatBox) return void import("/shared/chat-save.js").then(({ keepVisit }) => keepVisit(!chatBox.checked));
    if (event.target.dataset.keep) return void switchKept(event.target);
    const { part } = event.target.dataset;
    if (!part) return;
    const { checked } = event.target;
    if (part === "return" && !checked) { write(localStorage, visitorKey, null); write(localStorage, visitedKey, null); }
    // Every switch off is the whole "off", which the server's cookie keeps and every older page understands
    if (boxes.every((box) => !box.checked)) {
      write(localStorage, skipKey, parts.map(([key]) => key).join(","));
      choose("off");
    } else {
      // Where everything was off, or still waited for a yes, only what's switched on now comes on
      const before = wanted() ? skipped() : new Set(parts.map(([key]) => key));
      checked ? before.delete(part) : before.add(part);
      // Turning on activity or sources while they wait is the yes they wait for; sources alone leaves activity off
      if (checked && part === "details" && !mayRecord()) before.add("recording");
      if (checked && (part === "recording" || part === "details")) write(localStorage, okKey, "1");
      if (!wanted()) write(localStorage, choiceKey, "on");
      write(localStorage, skipKey, [...before].join(",") || null);
      keep(true);   // an empty answer too: it replaces a cookie that may still be on its way
      // Starting again picks up the new set of parts
      stop();
      if (wanted()) start();
    }
    show();
  });
  // Closing eases out as the settings panel does, and Back closes it on a phone by the one history entry it takes
  let closer = 0, entry = false, from = null, own = false, at = "";
  // Opened from preferences, the panel is a step inside them: its arrow, and the browser's Back, return there. The X and Escape close both
  let parent = null, early = false, leaving = false, place = 0;
  const back = dialog.querySelector(".amplify-back");
  function toParent() {
    const settings = parent;
    parent = null;
    settings.open(from);
    close();
  }
  back.addEventListener("click", () => {
    if (!parent || closer || leaving) return;   // one press is one step back, however long the browser takes to make it
    leaving = true;
    if (entry) return history.back();
    early = true;   // preferences' own step is still being taken back, and this panel's goes in after it
    setTimeout(() => { if (early) toParent(); }, 800);   // or never does, when the browser refused preferences one
  });
  function close() {
    if (!dialog.open || closer) return;
    dialog.classList.remove("n1-shown");
    const ms = Math.max(0, ...getComputedStyle(dialog).transitionDuration.split(",").map((part) => (parseFloat(part) || 0) * 1000));
    if (!ms) return dialog.close();
    closer = setTimeout(() => dialog.close(), ms);
  }
  const push = () => { try { at = location.href; history.pushState({ ...(history.state || {}), amp: 1 }, ""); entry = true; } catch { /* no entry: Back leaves the page as before */ } if (early) { early = false; entry ? history.back() : toParent(); } };
  dialog.addEventListener("close", () => {
    clearTimeout(closer);
    closer = 0;
    dialog.classList.remove("n1-shown");
    document.documentElement.classList.remove("amplify-open");
    early = leaving = false;
    if (Math.abs(scrollY - place) > 1) scrollTo({ top: place, behavior: "instant" });   // a phone's keyboard may have moved the page under the panel
    if (document.querySelector("n1-settings")?.dialog?.open) return;   // back in preferences, which hold the page and the focus now
    document.documentElement.style.removeProperty("padding-right");
    const step = entry && history.state?.amp;
    entry = false;
    if (from?.isConnected) from.focus({ preventScroll: true });
    if (step) requestAnimationFrame(() => setTimeout(() => { own = true; history.back(); }, 0));
  });
  // Back while the panel is open, or the step it takes back after closing: the panel's own, so the page under it never hears
  // it and stays where it was (@neon1llc/ui settings.js, quietStep, which this panel can't import before it opens)
  addEventListener("popstate", (event) => {
    const open = dialog.open && entry && !history.state?.amp;
    if ((!open && !own) || location.href !== at) return;
    own = false;
    if (open) { entry = false; parent ? toParent() : dialog.close(); }
    event.stopImmediatePropagation();
  }, true);
  dialog.addEventListener("cancel", (event) => { event.preventDefault(); close(); });
  dialog.addEventListener("keydown", (event) => { if (event.key === "Escape") event.stopPropagation(); });
  dialog.addEventListener("click", (event) => { if (event.target === dialog || event.target.closest(".n1-settings-x")) close(); });
  // With a phone's keyboard up, the panel stays inside what is left of the screen and the field in use stays in view
  // The step being worked on is the last thing in the panel, so it goes to the bottom, as far as its field stays in view
  function reveal() {
    const body = dialog.querySelector(".n1-settings-body");
    const field = panel.querySelector("[name=code], [name=email]");
    if (!field) return;
    // One move to one place: to the bottom, short of losing the field off the top. Nothing moves if it's already there,
    // so a phone's paste bubble isn't dismissed by a scroll that changes nothing
    const bottom = body.scrollHeight - body.clientHeight;
    const keep = body.scrollTop + field.getBoundingClientRect().top - body.getBoundingClientRect().top - 8;
    const top = Math.max(0, Math.min(bottom, keep));
    if (Math.abs(body.scrollTop - top) > 1) body.scrollTo({ top, behavior: matchMedia("(prefers-reduced-motion: reduce)").matches || document.documentElement.dataset.motion === "off" ? "instant" : "smooth" });
  }
  // A tap on a field, before and whether or not a keyboard comes up; the frame's wait lets Safari's own scroll land first
  deviceBox.addEventListener("focusin", (event) => { if (event.target.matches("input") && matchMedia("(pointer: coarse)").matches) requestAnimationFrame(reveal); });
  const fit = () => {
    const view = window.visualViewport;
    // iPhone Safari may also pan the page up under the keyboard, so how tall the keyboard is and how much of the
    // bottom it covers are read apart, and the title line with its X stays on screen either way
    const keyboard = dialog.open && view ? innerHeight - view.height : 0;
    const covered = keyboard > 80 ? Math.max(0, Math.round(keyboard - view.offsetTop)) : 0;
    dialog.classList.toggle("amplify-lifted", keyboard > 80);
    if (keyboard <= 80) return;
    const working = deviceBox.contains(document.activeElement);
    dialog.style.setProperty("--amplify-kb", covered + "px");
    dialog.style.setProperty("--amplify-view", Math.round(view.height) + "px");
    if (working) { if (Date.now() >= still) reveal(); }
    else if (dialog.contains(document.activeElement)) document.activeElement.scrollIntoView({ block: "nearest" });
  };
  window.visualViewport?.addEventListener("resize", fit);
  window.visualViewport?.addEventListener("scroll", fit);
  // The Privacy Policy's link to the settings, followed here or arrived at
  const open = () => document.dispatchEvent(new CustomEvent("n1:settings-cookies"));
  const linked = () => { if (/^#(privacy-settings|verify-device)$/.test(location.hash)) open(); };
  document.addEventListener("click", (event) => {
    if (!event.target.closest?.('a[href$="#privacy-settings"]')) return;
    event.preventDefault();
    open();
  });
  if (!PORTAL) {
    addEventListener("hashchange", linked);
    setTimeout(linked);   // once the listener below is in place
  }
  // A footer without the settings panel gets its own way in
  const policies = !document.querySelector("n1-settings") && document.querySelector("footer .policies");
  if (policies) {
    const open = document.createElement("button");
    open.type = "button";
    open.className = "amplify-manage";
    open.textContent = "cookies: manage";
    open.addEventListener("click", () => document.dispatchEvent(new CustomEvent("n1:settings-cookies")));
    policies.prepend(open, Object.assign(document.createElement("span"), { className: "sep", textContent: "\\", ariaHidden: "true" }));
  }

  if (!PORTAL) document.addEventListener("n1:settings-cookies", async () => {
    if (dialog.open) return;
    const settings = document.querySelector("n1-settings");
    const over = settings?.dialog?.open;
    // The settings panel's own module carries the look both share
    const shared = await import("/shared/ui/settings.js").catch(() => null);
    shared?.installPanelStyles();
    if (shared) { if (!closeInfo) { closeInfo = shared.wireInfo(dialog); shared.holdPage?.(dialog); } closeInfo(); }
    if (shared && !dialog.querySelector(".n1-settings-head")) dialog.insertAdjacentHTML("afterbegin", shared.panelHead("amplify-settings-title", "privacy", "close"));
    if (dialog.open) return;
    from = over ? document.querySelector("[data-n1-settings-open]") : document.activeElement;
    parent = over ? settings : null;
    back.hidden = !over;
    place = scrollY;
    const root = document.documentElement, held = root.style.paddingRight;
    // Its Back step runs after it has closed, so this panel's entry goes in once that has happened
    if (over) {
      document.addEventListener("n1:panel-step", () => { if (dialog.open) push(); }, { once: true });
      settings.addEventListener("n1:settings-close", () => { if (dialog.open) root.style.paddingRight = held; }, { once: true });   // the page stays held, so the room for its scrollbar does too
      settings.close();
    }
    show();
    dialog.showModal();
    if (!over) push();
    const before = root.clientWidth;
    root.classList.add("amplify-open");
    if (root.clientWidth > before) root.style.paddingRight = root.clientWidth - before + "px";
    requestAnimationFrame(() => requestAnimationFrame(() => dialog.classList.add("n1-shown")));
    dialog.focus({ preventScroll: true });
  });

  const wanted = () => {
    const choice = read(localStorage, choiceKey);
    // A yes given on the public pages never covered the portal, so where one is asked for, 1NEON is left alone
    if (PORTAL && (askFirst || askRecord || !taken.includes("portal"))) return false;
    return !blocked && policyReady && choice !== "off" && (!askFirst || choice === "on");
  };
  function choose(value) {
    write(localStorage, choiceKey, value);
    keep();
    if (value === "off") { write(localStorage, visitorKey, null); write(localStorage, visitedKey, null); write(localStorage, okKey, null); keep(); }
    wanted() ? start() : stop();
  }
  // The notice's button: a yes to everything left checked, recordings included
  function agree() {
    if (read(localStorage, choiceKey) === "off") return;   // turned off since the bar was drawn
    write(localStorage, okKey, "1");
    stop();
    choose("on");
  }

  // ---- Sending ----
  // An address inside 1NEON or bright can name a client's record or a learner, a link to it and the page before this one included
  const whole = (address) => { try { const at = new URL(address, location.href); return at.origin + decodeURIComponent(at.pathname) + at.search + at.hash; } catch { return address; } };
  const inside = (address) => address && /^(https?:\/\/[^/]*)?\/+(1NEON(\/|$|[?#])|bright\/+[^/])/i.test(whole(address));
  const base = () => ({ sid: id(sessionStorage, sessionKey), ...(PORTAL && { portal: true }), ...(!has("pages") && { statistics: false }), ...(!(has("recording") && mayRecord()) && { recordings: false }), ...(!(has("details") && mayRecord()) && { details: false }), ...(!has("return") && { linked: false }), ...(read(localStorage, choiceKey) === "on" && { consent: "granted" }), ...(read(localStorage, okKey) === "1" && { recording: "granted" }) });
  const send = (path, body, leaving = false) => fetch("/amplify/v1/" + path, {
    method: "POST", credentials: "same-origin", cache: "no-store", keepalive: leaving,
    headers: { "content-type": "application/json" }, body: JSON.stringify(body),
  }).catch(() => { /* a lost batch is only a gap in the record */ });

  const short = (value, maximum = 120) => String(value ?? "").replace(/\s+/g, " ").trim().slice(0, maximum);
  function device() {
    const connection = navigator.connection?.effectiveType;
    const url = new URL(location.href);
    const campaign = [...url.searchParams].filter(([key]) => key.startsWith("utm_")).map(([key, value]) => key + "=" + value).join("&");
    return {
      language: navigator.language, languages: (navigator.languages || []).join(","),
      timeZone: Intl.DateTimeFormat().resolvedOptions().timeZone, platform: navigator.userAgentData?.platform || navigator.platform,
      connection, ...(!PORTAL && { referrer: inside(document.referrer) ? new URL(document.referrer).origin + "/" : short(document.referrer.split("?")[0], 300), campaign: short(campaign, 200) }),
      scheme: matchMedia("(prefers-color-scheme: dark)").matches ? "dark" : "light",
      look: [document.documentElement.dataset.theme, document.documentElement.dataset.effects].filter(Boolean).join(" ").slice(0, 30),
      width: innerWidth, height: innerHeight, screenWidth: screen.width, screenHeight: screen.height, ratio: devicePixelRatio,
      cores: navigator.hardwareConcurrency, memory: navigator.deviceMemory, touch: navigator.maxTouchPoints,
    };
  }

  // What goes with a visit's first batch: the parts left checked, and nothing else
  const about = () => {
    const visitor = has("return") ? id(localStorage, visitorKey) : undefined;
    if (visitor) write(localStorage, visitedKey, String(Date.now()));
    return has("details") && mayRecord() ? { ...device(), visitor } : visitor && { visitor };
  };

  let sentDevice = false;
  let left = false;   // gone from 1NEON to its sample project, with no page load between
  function flush(leaving = false) {
    const sends = [];
    while (queue.length) {
      const events = queue.splice(0, 40);
      sends.push(send("visit", { ...base(), events, ...(!sentDevice && { device: about() }) }, leaving));
      sentDevice = true;
    }
    return Promise.allSettled(sends);
  }
  function emit(type, details = {}) {
    if (!active || onMadeUp() || (detail.has(type) && !mayRecord())) return;
    queue.push({ type, at: Date.now(), path: screenPath(), ...details });
    if (queue.length >= 40) flush();
  }

  // After half an hour with nothing moving, what follows is a new visit
  const VISIT_IDLE = 30 * 60;
  function anew() {
    flush();
    write(sessionStorage, sessionKey, null);
    write(sessionStorage, seqKey, null);
    stop();
    start();
  }

  // ---- Typing rhythm ----
  const PAUSE = 2000, ENOUGH = 20;
  const below = (value, limits) => limits.filter((limit) => value >= limit).length;
  const typedBox = (field) => (field.tagName === "TEXTAREA" || (field.tagName === "INPUT" && /^(text|email|tel|url)$/.test(field.type)))
    && !field.closest('[role="search"], [role="searchbox"], [role="combobox"]') && !field.matches('[role="searchbox"], [role="combobox"]');
  const named = (name) => (/^[\w.:-]{1,80}$/.test(name || "") ? name : "");
  // 0 under a second, 1 to 5 s, 2 to 15 s, 3 over, 4 never typed. Speed: 0 too little to say, then edits a minute under
  // 100, to 300, over. Fixes (backspaces and undos, a held one once): none, under a tenth, a tenth or more
  function answers({ wait, pauses, edits, paced, active: busy, fixes, helped }) {
    if (wait === null) return { wait: 4 };
    const out = { wait: below(wait, [1000, 5000, 15000]), pauses: below(pauses, [1, 3]), helped };
    if (edits < ENOUGH || !busy) return { ...out, speed: 0 };
    return { ...out, speed: 1 + below(paced / (busy / 60000), [100, 300]), fixes: fixes ? 1 + below(fixes / edits, [0.1]) : 0 };
  }
  function countRhythm(listen, fieldOf) {
    const fields = new Map();
    const boxOf = (event) => { const field = fieldOf(event.composedPath()[0]); return field && typedBox(field) ? field : null; };
    const counted = () => has("pages") && mayRecord();
    listen(document, "focusin", (event) => {
      const field = boxOf(event);
      if (!field || !counted()) return;
      if (!fields.has(field)) fields.set(field, { path: location.pathname.slice(0, 120), wait: null, pauses: 0, active: 0, paced: 0, edits: 0, fixes: 0, helped: 0 });
      Object.assign(fields.get(field), { came: performance.now(), last: 0, fixing: false });
    }, true);
    listen(document, "input", (event) => {
      const counts = event.isTrusted && fields.get(event.composedPath()[0]);
      if (!counts) return;
      const at = performance.now(), kind = event.inputType ?? "";
      counts.wait ??= at - counts.came;
      // Speed is measured between edits that follow closely, so a slow typist's pauses don't make the rest look quick
      const gap = counts.last ? at - counts.last : null;
      counts.last = at;
      if (gap >= PAUSE) counts.pauses++;
      // Paste, drop, autofill, and autocorrect put words in without typing them
      if (!kind || /^insert(From|Replacement)/.test(kind)) return void (counts.helped = 1);
      const fixing = /^(delete(?!Composition)|historyUndo)/.test(kind);
      counts.edits++;
      if (gap !== null && gap < PAUSE) { counts.active += gap; counts.paced++; }
      if (fixing && !counts.fixing) counts.fixes++;
      counts.fixing = fixing;
    }, true);
    // Time away isn't a pause
    listen(document, "visibilitychange", () => { for (const counts of fields.values()) counts.last = 0; });
    const finish = (form) => {
      const done = [...fields].filter(([field]) => !form || field.form === form);
      done.forEach(([field]) => fields.delete(field));
      if (!done.length || !counted()) return;
      const phone = matchMedia("(pointer: coarse)").matches;
      const rhythm = done.map(([field, counts]) => ({ path: counts.path, form: named(field.form?.getAttribute("name") || field.form?.id), field: named(field.name || field.id) || field.type, phone, ...answers(counts) }));
      const { consent, recording } = base();
      for (let from = 0; from < rhythm.length; from += 10) void send("visit", { rhythm: rhythm.slice(from, from + 10), consent, recording }, true);
    };
    listen(document, "submit", (event) => finish(event.target), true);
    listen(window, "pagehide", () => finish());
  }

  // ---- What's watched ----
  let timed = false;   // this page's largest paint is sent once
  let viewed = null;   // the visit whose page view has gone: watching restarts often, a visit is counted once
  // How quickly the page answers a press, and how far it shifts (GoogleChrome/web-vitals). The library
  // reports for as long as the page lives, so it is asked once; what it says is kept only while visits are counted
  let vitals = false;
  // Timings cover the page's whole life, so a page that went uncounted for any of it sends none
  const counting = () => wanted() && has("pages");
  let uncounted = false;
  function measureVitals() {
    if (vitals) return;
    vitals = true;
    void import("/js/vendor/web-vitals-6.2.3.js").then(({ onCLS, onINP }) => {
      const send = (name, value) => { if (!uncounted && active && counting()) emit("perf", { [name]: value }); };
      onCLS(({ value }) => send("cls", Math.round(value * 1000) / 1000));
      onINP(({ value }) => send("inp", Math.round(value)));
    }).catch(() => { /* the visit still counts without them */ });
  }
  // When the page first left the front: a paint after that is late for no fault of its own
  let hiddenAt = document.visibilityState === "hidden" ? 0 : performance.getEntriesByType?.("visibility-state").find((entry) => entry.name === "hidden")?.startTime ?? Infinity;
  addEventListener("visibilitychange", () => { if (document.visibilityState === "hidden") hiddenAt = Math.min(hiddenAt, performance.now()); }, true);
  function watch() {
    const listen = (target, name, fn, options) => {
      target.addEventListener(name, fn, options);
      stops.push(() => target.removeEventListener(name, fn, options));
    };
    // Time counts only while the page is in front: visible and focused
    let frontAt = document.visibilityState === "visible" && document.hasFocus() ? Date.now() : 0;
    let front = 0;
    const settle = () => { if (frontAt) front += Date.now() - frontAt; frontAt = 0; };
    const resume = () => { if (!frontAt && document.visibilityState === "visible") frontAt = Date.now(); };
    listen(window, "blur", settle);
    listen(window, "focus", resume);
    let depth = 0;
    let mark = 0;
    const visit = id(sessionStorage, sessionKey);
    if (viewed !== visit) emit("view", { ...(!hasTyped() && { title: short(document.title, 160) }) });
    viewed = visit;
    measureVitals();
    // Load speed as a person meets it: when the largest thing on the screen was painted. A browser that can't say
    // sends nothing
    let largest = 0;
    if (window.PerformanceObserver) {
      const paints = new PerformanceObserver((list) => { largest = list.getEntries().findLast((entry) => entry.startTime < hiddenAt)?.startTime ?? largest; });
      try { paints.observe({ type: "largest-contentful-paint", buffered: true }); } catch { /* not measured here */ }
      stops.push(() => paints.disconnect());
    }
    listen(window, "scroll", () => {
      const range = document.documentElement.scrollHeight - innerHeight;
      if (range > 0) depth = Math.max(depth, Math.min(100, Math.round(scrollY / range * 100)));
      while (depth >= mark + 25) { mark += 25; emit("scroll", { depth: mark }); }
    }, { passive: true });
    // A search of the Knowledge Center or blog (js/search.js): that there was one, and how many pages matched
    if (taken.includes("search")) listen(document, "n1:searched", (event) => {
      // None, a few (1), or many (6 and up): the index is public, so an exact count can narrow down the words
      const { found } = event.detail;
      emit("search", { found: found >= 6 ? 6 : found > 0 ? 1 : 0 });
    });
    // What happens with Neo: that it was opened, a question sent, or an answer shown. Never what was said
    if (taken.includes("neo")) listen(document, "n1:neo", (event) => emit("neo", { label: event.detail.step }));
    // A control's own name, never what a field holds
    // After typing, a control's words may be the visitor's own, so only its kind is kept
    const nameOf = (target) => short(hasTyped() ? target.tagName?.toLowerCase()
      : target.matches?.("input, textarea, select, [contenteditable]") ? target.name || target.type
      : target.getAttribute?.("aria-label") || (target.matches?.("a, button, summary, label, [role]") ? target.textContent : target.tagName?.toLowerCase()));
    const controls = "a, button, summary, [role=button], [role=tab], input[type=submit], label";
    const unwatched = (target) => target.closest?.("[data-amplify-ui], " + hidden);
    // A press on a label arrives a second time from its box; it counts once
    let forwarded = null;
    listen(document, "click", (event) => {
      if (event.target === forwarded) { forwarded = null; return; }
      const box = event.target.closest?.("label")?.control;
      forwarded = box && box !== event.target ? box : null;
      const target = event.target.closest?.(controls) || event.target;
      if (unwatched(target)) return;
      // A link inside writing belongs to the writer, so only the press is counted, not where it leads
      let href = target.closest?.("[contenteditable]") ? undefined : target.getAttribute?.("href") || undefined;
      if (href) href = PORTAL ? undefined : inside(href) ? /\/(1NEON(\/(demo|live|example)(?=\/|$|[?#]))?|bright\/)/i.exec(whole(href))[0] : short(href.split(hasTyped() ? /[?#]/ : "?")[0], 300);
      // A keyboard press has no position, so it lands in the middle of what was pressed
      const keyed = event.detail === 0;
      const rect = keyed && target.getBoundingClientRect();
      const at = keyed ? { x: Math.round(rect.left + rect.width / 2 + scrollX), y: Math.round(rect.top + rect.height / 2 + scrollY) }
        : { x: Math.round(event.pageX), y: Math.round(event.pageY) };
      emit("click", { label: nameOf(target), href, ...at });
      if (!keyed) frustration(event);
    }, true);

    // Three quick clicks in one spot, or a click on what looks pressable and changes nothing
    let burst = [];
    function frustration(event) {
      const at = { x: Math.round(event.pageX), y: Math.round(event.pageY) };
      const now = Date.now();
      const pressed = event.target.closest?.(controls) || event.target;
      burst = burst.filter((one) => one.pressed === pressed && now - one.now < 1000 && Math.hypot(one.x - at.x, one.y - at.y) < 40);
      burst.push({ ...at, now, pressed });
      if (burst.length === 3) emit("rage", at);
      const target = event.target;
      if (burst.length > 1 || !target.closest || target.closest(controls + ", input, textarea, select, video, audio, [contenteditable], [data-amplify-ui], " + hidden)) return;
      if (!target.closest("img, svg") && getComputedStyle(target).cursor !== "pointer") return;
      let answered = false;
      const from = scrollY, address = location.href;
      const changes = new MutationObserver(() => { answered = true; });
      changes.observe(document.body, { subtree: true, childList: true, attributeFilter: ["open", "hidden", "aria-expanded", "aria-selected", "aria-pressed"] });
      setTimeout(() => {
        changes.disconnect();
        if (!answered && Math.abs(scrollY - from) < 3 && location.href === address) emit("dead", { ...at, label: target.tagName.toLowerCase() });
      }, 700);
    }

    // A mouse resting on a control, once for each control on the page
    const rested = new WeakSet();
    let resting;
    listen(document, "pointerover", (event) => {
      clearTimeout(resting);
      const target = event.pointerType === "mouse" && event.target.closest?.(controls);
      if (!target || rested.has(target) || unwatched(target)) return;
      resting = setTimeout(() => { rested.add(target); emit("hover", { label: nameOf(target) }); }, 800);
    });
    listen(document, "pointerout", () => clearTimeout(resting));

    // Lengths of time, of copied text, and of a list of matches go as the step reached, never the exact number
    const step = (value, steps) => steps.findLast((from) => value >= from) ?? 0;

    // Which fields were used and for how long, and whether something was left in them. Sign-in codes, passwords, and
    // payment fields are left alone
    const secret = (field) => field.type === "password" || /cc-|one-time-code|password/.test(field.autocomplete || "")
      || /pass|code|otp|card|cvc|cvv|iban|routing|account/i.test((field.name || "") + " " + (field.id || ""));
    const fieldOf = (target) => target.matches?.("input:not([type=button]):not([type=submit]):not([type=hidden]), textarea, select") && !unwatched(target) && !secret(target) && target;
    // How typing went in a field: five answers, each one of a few steps, counted here and sent with no visit attached,
    // to be added to a month's totals. No key, character, length, or time of a key is read into it or leaves the page
    if (taken.includes("rhythm") && !PORTAL && !writable() && !navigator.globalPrivacyControl) countRhythm(listen, fieldOf);

    let since = 0;
    listen(document, "focusin", () => { since = Date.now(); });
    listen(document, "focusout", (event) => {
      const field = fieldOf(event.target);
      if (!field || !since) return;
      const ticked = /^(checkbox|radio)$/.test(field.type) ? field.checked : field.value !== "";
      emit("field", { form: PORTAL ? "" : short(field.form?.getAttribute("name") || field.form?.id, 80), field: PORTAL ? field.type : short(field.name || field.id || field.type, 80), seconds: step(Math.round((Date.now() - since) / 1000), [0, 5, 15, 30, 60, 120, 300]), filled: ticked ? 1 : 0 });
    });
    listen(document, "paste", (event) => {
      const target = event.composedPath()[0];
      if (!target.matches?.("input, textarea") || fieldOf(target)) emit("paste");
    }, true);

    // Half a minute or more with nothing moving, reported when the visitor comes back to it
    let movedAt = Date.now();
    const moved = () => {
      const quiet = Math.round((Date.now() - movedAt) / 1000);
      movedAt = Date.now();
      if (quiet >= VISIT_IDLE) return anew();
      if (quiet >= 30 && document.visibilityState === "visible") emit("idle", { seconds: quiet });
    };
    for (const name of ["pointermove", "pointerdown", "keydown", "scroll"]) listen(window, name, moved, { passive: true, capture: true });
    listen(document, "submit", (event) => !unwatched(event.target) && emit("submit", { form: PORTAL ? "" : short(event.target.getAttribute("name") || event.target.id || event.target.getAttribute("aria-label"), 80) }), true);
    // What is copied from a box someone writes in may be their own words, so not even its size is said
    listen(document, "copy", (event) => {
      if (unwatched(event.target)) return;
      const from = event.composedPath()[0];
      const own = (from.closest ? from : from.parentElement)?.closest('input, textarea, [contenteditable]:not([contenteditable="false"])');
      emit("copy", PORTAL || own ? {} : { length: step(String(getSelection() ?? "").length, [0, 1, 50, 200, 1000]) });
    });
    listen(window, "error", (event) => emit("error", { ...(!hasTyped() && { message: short(event.message, 200) }) }));
    listen(window, "load", performanceEvent, { once: true });
    if (document.readyState === "complete") performanceEvent();
    let leftAt = 0;
    listen(document, "visibilitychange", () => {
      if (document.visibilityState === "visible") {
        if (Date.now() - movedAt >= VISIT_IDLE * 1000) return anew();
        movedAt = Date.now();
        resume();
        if (leftAt) emit("away", { seconds: Math.round((movedAt - leftAt) / 1000) });
        return;
      }
      leftAt = Date.now();
      settle();
      // A page that fits on screen has been seen in full
      const fits = document.documentElement.scrollHeight <= innerHeight;
      emit("leave", { seconds: Math.round(front / 1000), depth: fits ? 100 : depth });
      if (largest && !timed && !uncounted) { timed = true; emit("perf", { lcp: Math.round(largest) }); }
      front = 0;
      flush(true);
    });
    listen(window, "pagehide", () => flush(true));
    timers.push(setInterval(flush, 5000));
    setTimeout(flush, 1000);
  }
  function performanceEvent() {
    setTimeout(() => {
      const nav = performance.getEntriesByType("navigation")[0];
      if (nav && !uncounted) emit("perf", { ttfb: Math.round(nav.responseStart), load: Math.round(nav.loadEventEnd) });
    }, 0);
  }

  // ---- Session recording ----
  // A gzip file that stores its bytes unpacked, made at once: CompressionStream only answers later, after a leaving
  // page is gone, and the last seconds of a recording went with it
  function storedGzip(bytes) {
    const blocks = Math.ceil(bytes.length / 65535);
    const out = new Uint8Array(18 + bytes.length + blocks * 5);
    const view = new DataView(out.buffer);
    out.set([31, 139, 8, 0, 0, 0, 0, 0, 0, 3]);
    let at = 10;
    for (let from = 0; from < bytes.length; from += 65535) {
      const part = bytes.subarray(from, from + 65535);
      out[at] = from + 65535 >= bytes.length ? 1 : 0;
      view.setUint16(at + 1, part.length, true);
      view.setUint16(at + 3, part.length ^ 0xffff, true);
      out.set(part, at + 5);
      at += 5 + part.length;
    }
    let crc = -1;
    for (const byte of bytes) { crc ^= byte; for (let bit = 0; bit < 8; bit++) crc = (crc >>> 1) ^ (0xedb88320 & -(crc & 1)); }
    view.setUint32(at, ~crc >>> 0, true);
    view.setUint32(at + 4, bytes.length >>> 0, true);
    return out;
  }
  const base64 = (bytes) => {
    let text = "";
    for (let i = 0; i < bytes.length; i += 0x8000) text += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
    return btoa(text);
  };

  // What rrweb reports about movement alone: pointer, presses, scrolling, window size, and touch. None carries text
  const MOTION = new Set([1, 2, 3, 4, 6]);
  // Where a recording hides words, what an element says about itself can hold them too. The page's own look stays
  const SPOKEN = /^(value|title|alt|placeholder|label|content|download|aria-(label|description|valuetext|roledescription|placeholder)|data-.*)$/;
  function unsaid(node, parent) {
    if (!node || typeof node !== "object") return;
    const { attributes, tagName } = node;
    // The recorder's own mask follows a word up to its nearest component's edge and no further, so it's done again here
    if (typeof node.textContent === "string" && parent !== "style") node.textContent = node.textContent.replace(/\S/g, "*");
    if (Array.isArray(node.texts)) for (const text of node.texts) if (typeof text.value === "string") text.value = text.value.replace(/\S/g, "*");
    if (attributes) for (const [name, value] of Object.entries(attributes)) {
      if ((SPOKEN.test(name) && !(name.startsWith("data-") && /^(html|body)$/.test(tagName)))) delete attributes[name];
      else if (/^(href|xlink:href|src|action|formaction|srcset|poster|ping)$/.test(name) && typeof value === "string" && tagName !== "use") attributes[name] = value.split(/[?#]/)[0];
    }
    for (const child of Object.values(node)) unsaid(child, Array.isArray(node) ? parent : tagName);
  }

  async function record() {
    // A page you can write in is left out whole
    if (typeof CompressionStream !== "function" || writable()) return;
    const { record: rrweb } = await import("/js/vendor/rrweb-record-2.4.2.min.js");
    if (!active || writable()) return;
    const wordless = hasTyped();
    // Until recording past typing is switched on, it stops at the first keystroke for the rest of the tab's visit
    const goesOn = taken.includes("typing");
    if (wordless && !PORTAL && !goesOn) return;
    // A recording that starts again on a page someone typed on would draw the page anew
    if (typed) return;
    let still = false;   // typed on this page: movement only from here
    // With statistics off the visit is still named, so its recording can be found, and marked to stay out of the counts
    if (!has("pages")) void send("visit", { ...base(), events: [], device: about() });
    let events = [];
    let size = 0;
    let chain = Promise.resolve();
    const ship = (leaving = false) => {
      if (!events.length || !active || onMadeUp()) return;
      const batch = events;
      events = [];
      size = 0;
      const seq = Number(read(sessionStorage, seqKey) || 0);
      write(sessionStorage, seqKey, String(seq + 1));
      const context = { ...base(), ...((still || (wordless && !PORTAL)) && { typed: true }) };
      if (leaving) {
        // A leaving page's requests may carry about 64 KB between them
        const data = base64(storedGzip(new TextEncoder().encode(JSON.stringify(batch))));
        if (data.length < 60_000) return void send("replay", { ...context, seq, data }, true);
      }
      chain = chain.then(async () => {
        const stream = new Response(JSON.stringify(batch)).body.pipeThrough(new CompressionStream("gzip"));
        const bytes = new Uint8Array(await new Response(stream).arrayBuffer());
        const data = base64(bytes);
        if (data.length < 250_000) await send("replay", { ...context, seq, data }, data.length < 50_000 && document.visibilityState === "hidden");
      }).catch(() => { /* a lost chunk is only a gap in the recording */ });
    };
    const stopRecording = rrweb({
      emit(event) {
        if (onMadeUp()) return;
        // The page's address goes without its query
        if (event.data?.href) event.data.href = event.data.href.split(wordless ? /[?#]/ : "?")[0];
        if (still && !(event.type === 3 && MOTION.has(event.data.source))) return;
        // A selection says where it starts and ends, which is the exact size of what was picked up to copy
        if (event.type === 3 && event.data.source === 14) return;
        // A text box scrolls as its lines are typed, so only the page's own scrolling is kept
        if (event.type === 3 && event.data.source === 3 && rrweb.mirror?.getNode(event.data.id)?.matches?.("input, textarea")) return;
        if (PORTAL) { if (!shapes.shapeRecorded(event)) return; }
        else if (wordless) unsaid(event.data);
        events.push(event);
        size += JSON.stringify(event).length;
        // Small enough that what is still waiting when the page is left fits in the request that outlives it
        if (size > 30_000) ship();
      },
      maskAllInputs: true,
      ...(wordless && { maskTextSelector: "body, title" }),
      blockSelector: hidden + ', [data-amplify-ui], canvas, video, [contenteditable]:not([contenteditable="false"])' + (PORTAL ? ", img, svg image, iframe, object, embed, .progress, .trend, .ready-bar, .path-bar" : ""),
      slimDOMOptions: "all",
      inlineStylesheet: false,
      sampling: { mousemove: 100, scroll: 200, input: "last" },
    });
    const timer = setInterval(() => ship(), 8000);
    const leave = () => ship(true);
    const away = () => { if (document.visibilityState === "hidden") leave(); };
    document.addEventListener("visibilitychange", away);
    addEventListener("pagehide", leave);
    setTimeout(() => ship(), 1500);
    const end = () => { ship(); halt = null; stopRecording?.(); clearInterval(timer); document.removeEventListener("visibilitychange", away); removeEventListener("pagehide", leave); return chain; };
    // What was recorded before the typing is sent as it was
    halt = goesOn ? () => { if (still) return; ship(); still = true; } : () => void end();
    recordingEnds.push(end);
  }

  // Inside 1NEON a screen opens with no page load
  function followScreens() {
    let shown = screenPath();
    const moved = () => {
      // The sample project opens that way too. Nothing is watched from there until a page loads
      if (MADE_UP.test(location.pathname)) { left = true; return stop(); }
      if (screenPath() === shown) return;
      if (has("pages")) emit("view");
      shown = screenPath();
      // Another screen counts as another page: after typing it's drawn again, still without a word
      if (typed && taken.includes("typing") && has("recording")) { typed = false; void drainRecordings().then(record).catch(() => { /* events still arrive */ }); }
    };
    const each = setInterval(moved, 500);
    stops.push(() => clearInterval(each));
    if (window.navigation) {
      navigation.addEventListener("currententrychange", moved);
      stops.push(() => navigation.removeEventListener("currententrychange", moved));
    }
  }

  // ---- On and off ----
  function start() {
    const counted = has("pages"), replayed = has("recording") && mayRecord();
    if (!policyReady || active || left || !(counted || replayed)) return;
    if (PORTAL && MADE_UP.test(location.pathname)) { left = true; return; }
    active = true;
    if (PORTAL) followScreens();
    if (counted) watch();
    if (replayed) void record().catch(() => { /* events still arrive without a recording */ });
  }
  function stop() {
    if (!counting()) uncounted = true;
    active = false;
    queue = [];
    sentDevice = false;
    timers.forEach(clearInterval);
    timers = [];
    stops.forEach((end) => end());
    stops = [];
    void drainRecordings();
  }

  async function drainRecordings() {
    const ending = recordingEnds.splice(0);
    await Promise.allSettled(ending.map((end) => end()));
  }

  // A choice made in another tab applies here too
  addEventListener("storage", (event) => {
    if (event.key === choiceKey || event.key === skipKey || event.key === okKey) { stop(); if (wanted()) start(); }
    if (event.key === deviceKey) {
      stop();
      uncounted = true;
      write(sessionStorage, sessionKey, null);
      write(sessionStorage, seqKey, null);
      write(localStorage, visitorKey, null);
      write(localStorage, visitedKey, null);
      if (wanted()) start();
    }
  });

  async function boot() {
    if (blocked) return;
    try {
      const response = await fetch("/amplify/v1/visit", { credentials: "same-origin", cache: "no-store" });
      if (!response.ok) return;
      ({ askFirst = false, askRecord = false, verify: canVerify = false, parts: taken = [] } = await response.json());
    } catch { return; }
    policyReady = true;
    if (!counting()) uncounted = true;   // whatever happens before a yes is not measured
    keep();   // each visit puts the cookie's end date off again
    if (dialog.open) show();   // opened from a link before the answer came
    if (wanted()) start();
    showNotice();   // in 1NEON too, until it is answered, whether or not anything is recorded there
  }
  // 1NEON's chat button waits for this, so it arrives above the bar instead of under it
  void boot().finally(() => dispatchEvent(new Event("n1:notice")));
}
