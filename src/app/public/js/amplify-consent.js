// src/app/public/js/amplify-consent.js - Visit counting for the home page, knowledge, and blog, on unless the visitor turns it off.
// Nothing loads unless the page names the /amplify/v1 endpoint in its neon1-amplify meta tag.

const meta = document.querySelector('meta[name="neon1-amplify"]');
if (meta?.content === "/amplify/v1") initialize();

// Builds the notice and settings dialog, then starts counting unless the visitor said no or the browser sends Global Privacy Control
function initialize() {
  // Only these three page families are measured
  const route = location.pathname === "/" ? "home"
    : location.pathname.startsWith("/knowledge/") ? "knowledge"
    : location.pathname.startsWith("/blog/") ? "blog" : null;
  if (!route) return;

  // Policy version, saved choice, and session state; a browser privacy signal keeps everything off
  const version = "analytics-preview-1";
  const key = "neon1.amplify.choice";
  const noticeKey = "neon1.amplify.notice";
  const signal = navigator.globalPrivacyControl === true;
  let active = false;
  let capabilities = {};
  let selected = {};
  const categoryKeys = ["pageViews", "actions", "sectionTime", "scrollMilestones"];
  const categoryNames = { pageViews: "Page views", actions: "Link and search use", sectionTime: "Time on sections", scrollMilestones: "Scroll depth" };
  const allChoices = value => Object.fromEntries(categoryKeys.map(key => [key, value]));
  let expiresAt = 0;
  let expiryTimer;
  let generation = 0;
  let busy = false;
  let renewals = 0;
  let pending = new Set();
  let queue = [];
  let flushTimer;
  let stopObservers = () => {};
  let choice = readChoice();

  // First-visit notice: OK and Settings carry the same weight
  const gear = '<svg viewBox="0 0 24 24" width="18" height="18" aria-hidden="true" focusable="false"><path fill="currentColor" d="M19.4 13a7.6 7.6 0 0 0 0-2l2.1-1.6-2-3.5-2.5 1a7.5 7.5 0 0 0-1.7-1L15 3.3h-4l-.4 2.6a7.5 7.5 0 0 0-1.7 1l-2.5-1-2 3.5L6.6 11a7.6 7.6 0 0 0 0 2l-2.1 1.6 2 3.5 2.5-1a7.5 7.5 0 0 0 1.7 1l.4 2.6h4l.4-2.6a7.5 7.5 0 0 0 1.7-1l2.5 1 2-3.5zM13 15.5a3.5 3.5 0 1 1 0-7 3.5 3.5 0 0 1 0 7z" transform="translate(-1 0)"/></svg>';
  const banner = document.createElement("section");
  banner.className = "amplify-banner";
  banner.dataset.amplifyUi = "";
  banner.hidden = true;
  banner.setAttribute("aria-label", "Visit counting");
  banner.innerHTML =
    '<p>neon1.tech counts visits to its public pages with its own counter, never what you type. Counting is on unless you choose No in Settings. <a href="/knowledge/policies/cookies/">Cookie notice</a></p>' +
    '<div class="amplify-buttons"><button type="button" class="btn" data-ok>OK</button><button type="button" class="btn" data-settings aria-haspopup="dialog">' + gear + 'Settings</button></div>';
  // Settings: one Yes or No per counted kind of data
  const dialog = document.createElement("dialog");
  dialog.className = "amplify-settings";
  dialog.dataset.amplifyUi = "";
  dialog.setAttribute("aria-labelledby", "amplify-settings-title");
  dialog.innerHTML =
    '<h2 id="amplify-settings-title">Privacy settings</h2>' +
    '<p>Counts of public pages only, never what you type or your account. <a href="/knowledge/policies/cookies/">What is kept, and how long</a></p>' +
    categoryKeys.map(name =>
      '<div class="amplify-choice" role="radiogroup" aria-labelledby="amplify-name-' + name + '"><span id="amplify-name-' + name + '">' + categoryNames[name] + '</span>' +
      '<label><input type="radio" name="amplify-' + name + '" value="yes" data-category="' + name + '"> Yes</label>' +
      '<label><input type="radio" name="amplify-' + name + '" value="no" data-category="' + name + '"> No</label></div>').join("") +
    '<p class="amplify-status" role="status" aria-live="polite"></p>' +
    '<div class="amplify-buttons"><button type="button" class="btn btn-primary" data-save>Save</button><button type="button" class="btn" data-close>Close</button></div>';
  document.body.append(banner, dialog);
  // Footer "privacy settings" button, placed after the cookie notice link when the footer has one
  const settings = document.createElement("button");
  settings.type = "button";
  settings.className = "amplify-preferences";
  settings.dataset.amplifyUi = "";
  settings.textContent = "privacy settings";
  settings.setAttribute("aria-haspopup", "dialog");
  const storageLink = [...document.querySelectorAll('footer a[href="/knowledge/policies/cookies/"]')].at(-1);
  const sep = document.createElement("span");
  sep.className = "sep";
  sep.setAttribute("aria-hidden", "true");
  sep.textContent = "\\";
  if (storageLink) { storageLink.after(" ", sep, " ", settings); }
  else document.body.append(settings);

  // Radio state in and out of the dialog
  const radios = [...dialog.querySelectorAll("[data-category]")];
  const choicesFromForm = () => Object.fromEntries(categoryKeys.map(name => [name, dialog.querySelector('[name="amplify-' + name + '"][value="yes"]').checked]));
  const status = dialog.querySelector(".amplify-status");
  const message = text => { status.textContent = text; };
  // Opens with the choices in force: what is counting now, all No after a No or a privacy signal, otherwise all Yes
  const openSettings = () => {
    const current = signal || choice?.choice === "denied" || choice?.choice === "pending" ? allChoices(false)
      : active ? selected : (choice?.choices ?? allChoices(true));
    for (const input of radios) {
      input.checked = (input.value === "yes") === Boolean(current[input.dataset.category]);
      input.disabled = signal;
    }
    dialog.querySelector("[data-save]").hidden = signal;
    message(signal ? "Your browser's Global Privacy Control signal keeps counting off." : "");
    if (!dialog.open) dialog.showModal();
  };
  const setBusy = value => {
    busy = value;
    for (const button of dialog.querySelectorAll("button")) button.disabled = value;
  };
  const dismissNotice = () => {
    banner.hidden = true;
    try { localStorage.setItem(noticeKey, "seen"); } catch { /* the notice shows again next visit */ }
  };
  // Button wiring; closing the dialog returns focus to whichever control opened it
  banner.querySelector("[data-ok]").addEventListener("click", dismissNotice);
  banner.querySelector("[data-settings]").addEventListener("click", openSettings);
  settings.addEventListener("click", openSettings);
  dialog.querySelector("[data-save]").addEventListener("click", () => void save());
  dialog.querySelector("[data-close]").addEventListener("click", () => dialog.close());
  dialog.addEventListener("close", () => { if (!banner.hidden) banner.querySelector("[data-settings]").focus(); else settings.focus(); });

  // Saving any choice also answers the notice; all No turns counting off and deletes this choice's events
  async function save() {
    if (signal) return;
    const choices = choicesFromForm();
    // A click while counting is still being set up is kept and applied after it
    while (busy) await new Promise((resolve) => setTimeout(resolve, 100));
    const done = categoryKeys.some(name => choices[name]) ? await allow(choices, { replace: true }) : await turnOff();
    if (done) { dismissNotice(); if (dialog.open) dialog.close(); }
  }

  // Saved choice for this policy version only; anything else counts as no choice
  function readChoice() {
    try {
      const value = JSON.parse(localStorage.getItem(key) || "null");
      return value?.version === version && ["allowed", "denied", "pending"].includes(value.choice) ? value : null;
    } catch { return null; }
  }

  // Saves a choice and confirms it reads back, since a lost write would break withdrawal
  function writeChoice(value) {
    try {
      const serialized = JSON.stringify({ ...value, version });
      localStorage.setItem(key, serialized);
      return localStorage.getItem(key) === serialized;
    } catch { return false; }
  }

  // JSON call to the endpoint without referrer or cache; events use keepalive so they survive page exits
  async function request(path, method, body, signal) {
    const response = await fetch("/amplify/v1/" + path, {
      method, credentials: "same-origin", cache: "no-store", referrerPolicy: "no-referrer", keepalive: path === "events",
      headers: { "content-type": "application/json" },
      ...(body !== undefined && { body: JSON.stringify(body) }), ...(signal && { signal })
    });
    if (!response.ok) {
      const { error } = await response.json().catch(() => ({}));
      throw Object.assign(new Error("Measurement request failed"), { status: response.status, code: error });
    }
    return response.json();
  }

  // Stops local collection at once: invalidates old restores, clears the expiry timer, and aborts sends
  function stop() {
    generation++;
    active = false;
    capabilities = {};
    clearTimeout(expiryTimer);
    clearTimeout(flushTimer);
    flushTimer = undefined;
    queue = [];
    stopObservers();
    stopObservers = () => {};
    for (const controller of pending) controller.abort();
    pending.clear();
  }

  // Starts collection from a valid server receipt and renews it quietly when it expires
  function start(result) {
    const end = Date.parse(result.sessionExpiresAt);
    if (!Number.isFinite(end) || end <= Date.now() || result.policyVersion !== version || !result.capabilities) return false;
    stop();
    active = true;
    capabilities = result.capabilities;
    expiresAt = end;
    expiryTimer = setTimeout(() => { stop(); void renew(); }, Math.min(end - Date.now(), 2147483647));
    installObservers();
    emit("page_view");
    return true;
  }

  // Asks the server for a receipt with these choices; without storage there is no safe way to remember a No, so nothing is counted
  async function allow(choices, { replace = false } = {}) {
    if (busy || signal) return false;
    if (!storageAvailable()) {
      message("Browser storage is unavailable, so nothing is counted.");
      return false;
    }
    if (choice?.choice === "pending" && !await turnOff()) return false;
    // A changed selection deletes the old receipt and its events first
    if (replace && (active || choice?.choice === "allowed")) {
      if (!await turnOff()) return false;
    }
    busy = true;
    const stored = () => { try { return localStorage.getItem(key); } catch { return null; } };
    const before = stored();
    try {
      const result = await request("consent", "POST", { analytics: true, version, choices });
      // A No saved meanwhile in another tab stands
      if (stored() !== before && readChoice()?.choice !== "allowed") {
        await request("consent", "DELETE").catch(() => {});
        choice = readChoice();
        stop();
        return false;
      }
      if (!writeChoice({ choice: "allowed", choices, expiresAt: result.sessionExpiresAt })) {
        await request("consent", "DELETE").catch(() => {});
        throw new Error("Preference unavailable");
      }
      choice = readChoice();
      selected = choices;
      if (!start(result)) throw new Error("Invalid receipt");
      return true;
    } catch (error) {
      stop();
      message(error.status === 403 ? "Counting is paused on neon1.tech right now." : "Your choice could not be saved. Check your connection and try again.");
      return false;
    } finally { busy = false; }
  }

  // Quiet renewal with the saved choices, a few times per page at most
  async function renew() {
    if (renewals++ >= 3 || signal || choice?.choice === "denied") return;
    await allow(choice?.choices ?? allChoices(true));
  }

  // Writes and removes a probe key, since private modes can refuse storage
  function storageAvailable() {
    try {
      const probe = key + ".probe";
      localStorage.setItem(probe, "1");
      localStorage.removeItem(probe);
      return true;
    } catch { return false; }
  }

  // Stops collection and asks the server to delete the receipt; "pending" keeps the retry across reloads
  async function turnOff() {
    if (busy) return false;
    const hadReceipt = active || choice?.choice === "allowed" || choice?.choice === "pending";
    stop();
    if (!hadReceipt) {
      choice = { choice: "denied" };
      writeChoice(choice);
      return true;
    }
    const saved = choice?.choice === "pending" || writeChoice({ choice: "pending" });
    choice = { choice: "pending" };
    setBusy(true);
    try {
      await request("consent", "DELETE");
      writeChoice({ choice: "denied" });
      choice = { choice: "denied" };
      message("");
      return true;
    } catch {
      message(saved
        ? "Counting is off here. Deleting what was counted is still waiting; it retries on your next visit."
        : "Counting is off here, but your browser could not save this choice. Try again before leaving.");
      return false;
    } finally { setBusy(false); }
  }

  // Rebuilds state on load: honors the privacy signal and a saved No, retries pending deletions, otherwise counts
  async function restore() {
    const seen = (() => { try { return localStorage.getItem(noticeKey) === "seen"; } catch { return false; } })();
    if (signal) {
      stop();
      banner.hidden = true;
      if (choice?.choice === "allowed" || choice?.choice === "pending") await turnOff();
      return;
    }
    banner.hidden = seen;
    if (choice?.choice === "denied") return;
    if (choice?.choice === "pending") { await turnOff(); return; }
    if (choice?.choice === "allowed" && Date.parse(choice.expiresAt) > Date.now()) {
      const attempt = generation;
      try {
        const result = await request("consent", "POST", { operation: "status" });
        if (attempt !== generation) return;
        if (result.analytics && result.sessionActive) {
          selected = choice.choices ?? result.capabilities ?? {};
          if (start(result)) return;
        }
      } catch { /* fall through to a fresh receipt */ }
      if (attempt !== generation) return;
    }
    await renew();
  }

  // Queues one event if its category is allowed and the session is live; events leave in batches of up to 20
  function emit(type, details = {}) {
    const capability = { page_view: "pageViews", action: "actions", section_time: "sectionTime", scroll: "scrollMilestones" }[type];
    if (!active || !capabilities[capability] || Date.now() >= expiresAt) return;
    queue.push({ id: crypto.randomUUID(), type, route, ...details });
    if (queue.length >= 20) flush();
    else if (!flushTimer) flushTimer = setTimeout(flush, 2000);
  }

  // Sends what is queued in one request
  function flush() {
    clearTimeout(flushTimer);
    flushTimer = undefined;
    if (!active || !queue.length) { queue = []; return; }
    const batch = queue.splice(0, 20);
    const controller = new AbortController();
    pending.add(controller);
    void request("events", "POST", batch, controller.signal).then(() => {})
      .catch(error => {
        // A server pause or expired receipt also stops local instrumentation.
        // A busy gateway also answers 503, which only drops that batch
        if (active && ([401, 403].includes(error.status) || error.code === "collection_off")) {
          stop();
          if (error.status === 401) void renew();
        }
      })
      .finally(() => pending.delete(controller));
    if (queue.length) flush();
  }

  // Listens only for the allowed categories and returns all listeners through stopObservers
  function installObservers() {
    const cleanups = [];
    const listen = (target, name, fn, options) => {
      target.addEventListener(name, fn, options);
      cleanups.push(() => target.removeEventListener(name, fn, options));
    };
    const milestones = new Set();
    // Scroll depth at 25, 50, 75, and 100 percent, once each
    if (capabilities.scrollMilestones) {
      const scroll = () => {
        if (document.visibilityState !== "visible") return;
        const range = document.documentElement.scrollHeight - innerHeight;
        if (range <= 0) return;
        const percent = Math.max(0, Math.min(100, scrollY / range * 100));
        for (const value of [25, 50, 75, 100]) if (percent >= value && !milestones.has(value)) {
          milestones.add(value); emit("scroll", { value });
        }
      };
      listen(window, "scroll", scroll, { passive: true });
      scroll();
    }
    // Clicks on known site destinations and the booking link; forms, chat, and private areas are skipped
    if (capabilities.actions) {
      listen(document, "click", event => {
        const link = event.target.closest?.("a[href]");
        if (!link || link.closest("form, .n1chat, [data-private], [data-amplify-ui]")) return;
        let url;
        try { url = new URL(link.getAttribute("href"), location.origin); } catch { return; }
        let target;
        if (url.origin === location.origin) {
          if (route === "home" && url.pathname === "/knowledge/") target = "knowledge";
          if (route === "home" && url.pathname === "/blog/") target = "blog";
          if (route === "home" && url.pathname === "/" && url.hash === "#contact") target = "contact";
          if (route === "home" && url.pathname === "/" && url.hash === "#faq") target = "faq";
          if (route === "knowledge" && url.pathname.startsWith("/knowledge/") && url.pathname !== location.pathname) target = url.pathname.endsWith(".pdf") ? "pdf" : "document";
          if (route === "blog" && url.pathname.startsWith("/blog/") && url.pathname !== location.pathname && url.pathname.endsWith("/")) target = "post";
        }
        if (url.hostname === "calendly.com" && url.pathname.startsWith("/book-neon1/")) target = "book";
        if (target) emit("action", { target });
      }, true);
      const search = document.querySelector(".kc-search");
      if (search && route === "knowledge") listen(search, "submit", () => emit("action", { target: "search" }));
    }
    // Seconds on the most visible section, capped at 60 and sent once per section
    if (capabilities.sectionTime) {
      const entries = route === "home"
        ? [...document.querySelectorAll("main > section[id]")].filter(el => ["services", "projects", "process", "why", "work", "faq", "contact", "craft", "products", "articles"].includes(el.id)).map(el => [el, el.id])
        : [[document.querySelector("main .kc-home"), "index"], [document.querySelector("main .kc-text"), route === "blog" ? "article" : "reading"], [document.querySelector("main .kc-next"), "related"]];
      const names = new Map(entries.filter(([el, name]) => el && !(route === "blog" && name === "related")));
      const sent = new Set();
      let current;
      let since;
      let frame;
      const finish = () => {
        if (current && since !== undefined && !sent.has(current)) {
          const seconds = Math.min(60, Math.floor((performance.now() - since) / 1000));
          if (seconds >= 1) {
            sent.add(current);
            emit("section_time", { target: names.get(current), value: seconds });
          }
        }
        since = undefined;
      };
      // Sections can be taller than the viewport, so compare their visible heights.
      const update = () => {
        frame = undefined;
        if (document.visibilityState !== "visible") return;
        let next, visible = 0;
        for (const el of names.keys()) {
          const rect = el.getBoundingClientRect();
          const height = Math.max(0, Math.min(innerHeight, rect.bottom) - Math.max(0, rect.top));
          if (height > visible) { next = el; visible = height; }
        }
        if (next !== current) {
          finish(); current = next; since = next ? performance.now() : undefined;
        }
      };
      const schedule = () => { if (frame === undefined) frame = requestAnimationFrame(update); };
      listen(window, "scroll", schedule, { passive: true });
      listen(window, "resize", schedule, { passive: true });
      listen(document, "visibilitychange", () => {
        if (document.visibilityState !== "visible") { finish(); }
        else { current = undefined; schedule(); }
      });
      listen(window, "pagehide", finish);
      update();
      cleanups.push(() => { if (frame !== undefined) cancelAnimationFrame(frame); });
    }
    stopObservers = () => cleanups.forEach(cleanup => cleanup());
  }

  // A page brought back by Back still holds its old choice: read it again before anything is counted
  window.addEventListener("pageshow", event => {
    if (!event.persisted) return;
    stop();
    choice = readChoice();
    void restore();
  });
  // A choice changed in another tab applies here too
  window.addEventListener("storage", event => {
    if (event.key !== key) return;
    stop();
    choice = readChoice();
    void restore();
  });
  // Leaving or hiding the page sends what is queued, after the section timer has added its last event
  window.addEventListener("pagehide", () => queueMicrotask(flush));
  document.addEventListener("visibilitychange", () => { if (document.visibilityState === "hidden") queueMicrotask(flush); });
  void restore();
}
