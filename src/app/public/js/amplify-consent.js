// src/app/public/js/amplify-consent.js - Opt-in visit counting for the home page, knowledge, and blog.
// Nothing loads unless the page names the /amplify/v1 endpoint in its neon1-amplify meta tag.

const meta = document.querySelector('meta[name="neon1-amplify"]');
if (meta?.content === "/amplify/v1") initialize();

// Builds the banner and settings dialog, then restores any saved choice; other paths are not counted
function initialize() {
  // Only these three page families are measured
  const route = location.pathname === "/" ? "home"
    : location.pathname.startsWith("/knowledge/") ? "knowledge"
    : location.pathname.startsWith("/blog/") ? "blog" : null;
  if (!route) return;

  // Policy version, saved choice, and session state; a browser privacy signal keeps everything off
  const version = "analytics-preview-1";
  const key = "neon1.amplify.choice";
  const signal = navigator.globalPrivacyControl === true;
  let active = false;
  let capabilities = {};
  let selected = {};
  const categoryKeys = ["pageViews", "actions", "sectionTime", "scrollMilestones"];
  const allChoices = value => Object.fromEntries(categoryKeys.map(key => [key, value]));
  let expiresAt = 0;
  let expiryTimer;
  let generation = 0;
  let busy = false;
  let pending = new Set();
  let stopObservers = () => {};
  let choice = readChoice();

  // First-visit banner and the settings dialog with one box per counted category
  const banner = document.createElement("section");
  banner.className = "amplify-banner";
  banner.dataset.amplifyUi = "";
  banner.setAttribute("aria-label", "Privacy choice");
  banner.innerHTML =
    '<p>Count my visit to help improve neon1.tech? <a href="/knowledge/policies/cookies/">Cookie notice</a></p>' +
    '<p class="amplify-status" role="status" aria-live="polite"></p>' +
    '<div class="amplify-buttons"><button type="button" class="btn btn-primary" data-accept>Accept</button><button type="button" class="btn btn-ghost" data-settings>Customize</button></div>';
  const dialog = document.createElement("dialog");
  dialog.className = "amplify-settings";
  dialog.dataset.amplifyUi = "";
  dialog.setAttribute("aria-labelledby", "amplify-settings-title");
  dialog.innerHTML =
    '<h2 id="amplify-settings-title">Privacy settings</h2>' +
    '<p>Counts of public pages only, never what you type or your account. Each choice lasts 30 minutes. <a href="/knowledge/policies/cookies/">What is kept, and how long</a></p>' +
    '<label class="amplify-all"><input type="checkbox" data-analytics> Measurement</label>' +
    '<fieldset><legend class="amplify-sr">What is counted</legend>' +
    '<label><input type="checkbox" data-category="pageViews"> Page views</label>' +
    '<label><input type="checkbox" data-category="actions"> Link and search use</label>' +
    '<label><input type="checkbox" data-category="sectionTime"> Time on sections</label>' +
    '<label><input type="checkbox" data-category="scrollMilestones"> Scroll depth</label></fieldset>' +
    '<p class="amplify-status" role="status" aria-live="polite"></p>' +
    '<div class="amplify-buttons"><button type="button" class="btn btn-primary" data-save>Save</button><button type="button" class="btn btn-ghost" data-off>Turn off</button><button type="button" class="btn btn-ghost" data-close>Close</button></div>';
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

  // The Measurement box checks or clears every category; a partial set shows as indeterminate
  const checkbox = dialog.querySelector("[data-analytics]");
  const categories = [...dialog.querySelectorAll("[data-category]")];
  const choicesFromForm = () => Object.fromEntries(categories.map(input => [input.dataset.category, input.checked]));
  checkbox.addEventListener("change", () => categories.forEach(input => { input.checked = checkbox.checked; }));
  categories.forEach(input => input.addEventListener("change", () => {
    checkbox.checked = categories.some(item => item.checked);
    checkbox.indeterminate = checkbox.checked && categories.some(item => !item.checked);
  }));
  // Shared status line, settings opener, and busy lock for both surfaces
  const status = element => element.querySelector(".amplify-status");
  const message = text => { status(banner).textContent = text; status(dialog).textContent = text; };
  const openSettings = () => {
    checkbox.checked = active;
    checkbox.indeterminate = active && categoryKeys.some(key => !selected[key]);
    checkbox.disabled = signal;
    categories.forEach(input => {
      input.checked = active && Boolean(selected[input.dataset.category]);
      input.disabled = signal;
    });
    dialog.querySelector("[data-off]").hidden = !active && choice?.choice !== "pending" && choice?.choice !== "allowed";
    message(signal ? "Your browser privacy signal keeps optional measurement off." : "");
    if (!dialog.open) dialog.showModal();
  };
  const setBusy = value => {
    busy = value;
    for (const button of [...banner.querySelectorAll("button"), ...dialog.querySelectorAll("button")]) button.disabled = value;
  };
  // Button wiring; closing the dialog returns focus to whichever control opened it
  banner.querySelector("[data-settings]").addEventListener("click", openSettings);
  settings.addEventListener("click", openSettings);
  banner.querySelector("[data-accept]").addEventListener("click", () => void allow());
  dialog.querySelector("[data-save]").addEventListener("click", () => void (checkbox.checked ? allow(choicesFromForm()) : turnOff()));
  dialog.querySelector("[data-off]").addEventListener("click", () => void turnOff());
  dialog.querySelector("[data-close]").addEventListener("click", () => dialog.close());
  dialog.addEventListener("close", () => { if (!banner.hidden) banner.querySelector("[data-settings]").focus(); else settings.focus(); });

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
    stopObservers();
    stopObservers = () => {};
    for (const controller of pending) controller.abort();
    pending.clear();
  }

  // Starts collection from a valid server receipt and shows the banner again when it expires
  function start(result) {
    const end = Date.parse(result.sessionExpiresAt);
    if (!Number.isFinite(end) || end <= Date.now() || result.policyVersion !== version || !result.capabilities) return false;
    stop();
    active = true;
    capabilities = result.capabilities;
    expiresAt = end;
    expiryTimer = setTimeout(() => {
      stop();
      banner.hidden = false;
      message("Your measurement choice has expired. Choose again to continue.");
    }, Math.min(end - Date.now(), 2147483647));
    banner.hidden = true;
    message("");
    installObservers();
    emit("page_view");
    return true;
  }

  // Records consent on the server and in storage; any failure leaves measurement off
  async function allow(choices = allChoices(true)) {
    if (busy || signal) return;
    if (choice?.choice === "pending") {
      message("Finish turning off the previous choice before enabling measurement.");
      return;
    }
    // A durable, non-identifying preference is required for safe withdrawal on reload.
    if (!storageAvailable()) {
      message("Browser storage is unavailable. Measurement remains off. Enable storage and try again.");
      return;
    }
    // Stop and remove the old receipt before applying a changed selection.
    if (active || choice?.choice === "allowed") {
      if (!await turnOff()) return;
    }
    setBusy(true);
    try {
      const result = await request("consent", "POST", { analytics: true, version, choices });
      if (!writeChoice({ choice: "allowed", expiresAt: result.sessionExpiresAt })) {
        await request("consent", "DELETE").catch(() => {});
        throw new Error("Preference unavailable");
      }
      choice = readChoice();
      selected = choices;
      if (!start(result)) throw new Error("Invalid receipt");
      if (dialog.open) dialog.close();
    } catch (error) {
      stop();
      message(error.status === 403
        ? "Measurement is currently paused. Your choice was not enabled."
        : "Measurement could not be enabled. Check your connection and try again.");
    } finally { setBusy(false); }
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
    if (busy) return;
    const hadReceipt = active || choice?.choice === "allowed" || choice?.choice === "pending";
    stop();
    if (!hadReceipt) {
      choice = { choice: "denied" };
      writeChoice(choice);
      banner.hidden = true;
      if (dialog.open) dialog.close();
      return true;
    }
    const saved = choice?.choice === "pending" || writeChoice({ choice: "pending" });
    choice = { choice: "pending" };
    setBusy(true);
    try {
      await request("consent", "DELETE");
      writeChoice({ choice: "denied" });
      choice = { choice: "denied" };
      banner.hidden = true;
      if (dialog.open) dialog.close();
      message("");
      return true;
    } catch {
      banner.hidden = false;
      message(saved
        ? "Collection is off here. Deletion is awaiting confirmation. Open Settings to retry."
        : "Collection is off here, but your browser could not save this choice. Retry deletion before leaving.");
      return false;
    } finally { setBusy(false); }
  }

  // Rebuilds state on load: honors the privacy signal, retries pending deletions, and checks an allowed receipt with the server
  async function restore() {
    if (signal) {
      stop();
      banner.hidden = true;
      if (choice?.choice === "allowed" || choice?.choice === "pending") await turnOff();
      return;
    }
    if (choice?.choice === "denied") { banner.hidden = true; return; }
    if (choice?.choice === "pending") {
      banner.hidden = false;
      await turnOff();
      return;
    }
    if (choice?.choice !== "allowed" || !(Date.parse(choice.expiresAt) > Date.now())) {
      banner.hidden = false;
      return;
    }
    const attempt = generation;
    try {
      const result = await request("consent", "POST", { operation: "status" });
      if (attempt !== generation) return;
      if (result.analytics && result.sessionActive) {
        selected = result.capabilities ?? {};
        if (start(result)) return;
      }
    } catch { /* Keep collection off until the receipt can be checked. */ }
    banner.hidden = false;
    message("Measurement is off until your choice can be confirmed.");
  }

  // Sends one event if its category is allowed and the session is live
  function emit(type, details = {}) {
    const capability = { page_view: "pageViews", action: "actions", section_time: "sectionTime", scroll: "scrollMilestones" }[type];
    if (!active || !capabilities[capability] || Date.now() >= expiresAt) return;
    const controller = new AbortController();
    pending.add(controller);
    const event = { id: crypto.randomUUID(), type, route, ...details };
    void request("events", "POST", [event], controller.signal).then(() => {})
      .catch(error => {
        // A server pause or expired receipt also stops local instrumentation.
        // A busy gateway also answers 503, which only drops that one event
        if (active && ([401, 403].includes(error.status) || error.code === "collection_off")) {
          stop();
          banner.hidden = false;
          message("Measurement is paused or your choice has expired. Choose again to continue.");
        }
      })
      .finally(() => pending.delete(controller));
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
        if (url.hostname === "calendly.com" && url.pathname === "/1isgladtobeofservice/neon1-consultation") target = "book";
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
  if (signal) banner.querySelector("[data-accept]").hidden = true;
  void restore();
}
