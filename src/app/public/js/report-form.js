// src/app/public/js/report-form.js - What the report-a-bug and feedback pages share: the fields and their messages, what
// goes along without asking (the page it came from, the theme, the browser, and the window size, as the page says), and
// the send to 1NEON, which mails neon1 and answers with a reference. Nothing is stored in the browser. A send waits at
// most WAIT ms; past that the outcome is unknown, so the words stay and the visitor is told to check before sending
// again (no auto-retry). Without script the form stays hidden and an email link shows instead.

import { swap, watchDirection } from "/shared/motion.js";
import { gatedForm } from "/js/form-gate.js";
import { prefillWhere } from "/js/where-from.js";

const WAIT = 15000;
const UNSURE = "Sending couldn't be confirmed. It may have arrived, so email hello@neon1.tech before sending again.";
const NO_NET = "That didn't send. You can also email hello@neon1.tech.";

/** A POST that gives up after `ms` */
export async function post(url, init, ms) {
  const stop = new AbortController();
  const timer = setTimeout(() => stop.abort(), ms);
  // The bar's loading line follows the send (js/frame.js)
  const sent = fetch(url, { method: "POST", credentials: "same-origin", ...init, signal: stop.signal });
  try { return await (window.n1Load?.hold(sent) ?? sent); }
  finally { clearTimeout(timer); }
}

/** Runs the page's form. `name` is 1NEON's route and its check ("bug" or "feedback"), `selects` maps each dropdown to
 * its message when nothing is picked, and `empty` is the message for no words. `more()` adds fields to the send,
 * `after(answer, status)` runs once it is in, and `cleared()` after the form empties. Returns what sets a field's message */
export function reportForm(form, { name, selects, empty, more = () => ({}), after, cleared }) {
  // The bot gate's challenge is solved while the form is filled (js/form-gate.js)
  const gate = gatedForm(form, name);
  const status = document.getElementById("rb-status");
  const done = document.getElementById("rb-done");
  const submit = form.querySelector('[type="submit"]');
  let pending = false;

  // ---- What the page captures ----
  // The page they came from, as the line under the form says it: a neon1 page's address without what follows a ?, only the site from elsewhere
  const referrer = (() => { try { const u = new URL(document.referrer); return u.origin === location.origin ? u.origin + u.pathname : `${u.origin}/`; } catch { return ""; } })();
  const currentTheme = () => (getComputedStyle(document.documentElement).getPropertyValue("--dark").trim() === "1" ? "matrix" : "awake");
  let theme = currentTheme();
  const browser = navigator.userAgent.slice(0, 300);
  const viewport = () => `${innerWidth}x${innerHeight}${devicePixelRatio && devicePixelRatio !== 1 ? ` @${devicePixelRatio}x` : ""}`;
  // The theme is read again at send time (js/sent-line.js keeps the line under the form in step)
  document.addEventListener("n1:theme", () => { theme = currentTheme(); });

  prefillWhere(form.elements.where);
  // Kept for the next one: "Send more" starts on the same page
  const where = form.elements.where.value;
  for (const key of Object.keys(selects)) {
    const select = form.elements[key];
    watchDirection(select);
    // Safari does not focus a dropdown when it is pressed, so the focus ring would wait until a choice; press focuses it, as in 1NEON
    select.addEventListener("pointerdown", (e) => { if (document.activeElement !== e.currentTarget) e.currentTarget.focus({ preventScroll: true }); });
  }

  // ---- Fields and their messages ----
  // Each message follows its field label, is linked by aria-describedby, and typing clears only that message link
  function describedBy(el) { return (el.getAttribute("aria-describedby") || "").split(/\s+/).filter(Boolean); }
  function linkDescription(el, id, add) {
    const ids = describedBy(el).filter((value) => value !== id);
    if (add) ids.push(id);
    if (ids.length) el.setAttribute("aria-describedby", ids.join(" "));
    else el.removeAttribute("aria-describedby");
  }
  function fieldError(el, text) {
    const id = `rb-err-${el.name}`;
    document.getElementById(id)?.remove();
    linkDescription(el, id, false);
    if (!text) { el.removeAttribute("aria-invalid"); return; }
    const note = document.createElement("span");
    note.id = id; note.className = "rb-err"; note.textContent = text;
    const label = el.closest("label");
    const group = label || el.closest(".rb-shots");
    if (group) group.after(note);
    else el.after(note);
    el.setAttribute("aria-invalid", "true");
    linkDescription(el, id, true);
  }
  form.addEventListener("input", (e) => { if (e.target.getAttribute?.("aria-invalid") === "true") fieldError(e.target, ""); });
  // (not the screenshots: their own handler says why a file was left out, and this one, which runs after it, would wipe that)
  form.addEventListener("change", (e) => { if (e.target.type !== "file" && e.target.getAttribute?.("aria-invalid") === "true") fieldError(e.target, ""); });

  // The same minimums the API holds: a sentence or so; an email only when one is given
  function problems() {
    const f = form.elements;
    const out = Object.entries(selects).filter(([key]) => !f[key].value);
    const what = f.what.value.trim().replace(/\s+/g, " ");
    if (!what) out.push(["what", empty]);
    else if (what.length < 10) out.push(["what", "Add a little more, at least 10 characters."]);
    const email = f.email.value.trim();
    if (email && !/^[^\s@]+@[^\s@]+\.[a-z]{2,}$/i.test(email)) out.push(["email", "Enter a full email address, or leave it empty."]);
    return out;
  }

  // ---- Sending ----
  form.addEventListener("submit", async (e) => {
    e.preventDefault();
    if (pending) return;
    form.querySelectorAll("[aria-invalid]").forEach((el) => fieldError(el, ""));
    const bad = problems();
    if (bad.length) {
      for (const [n, m] of bad) fieldError(form.elements[n], m);
      status.textContent = "";
      form.elements[bad[0][0]].focus();
      return;
    }
    pending = true;
    submit.disabled = true;
    status.className = "rb-status";
    status.textContent = "Sending…";
    // Nothing typed after Send is wiped unsent: the fields are held until this one is done
    const hold = (on) => { for (const el of form.querySelectorAll("input, textarea, select, button")) if (el.type !== "submit") el.disabled = on; };
    const f = form.elements;
    let answer;
    try {
      // Read once, then held: a puzzle may open before anything leaves
      const data = {
        ...Object.fromEntries(Object.keys(selects).map((key) => [key, f[key].value])),
        what: f.what.value,
        ...(f.email.value.trim() ? { email: f.email.value.trim() } : {}),
        ...more(),
        page: referrer, theme, browser, viewport: viewport(),
        website: f.website.value,
      };
      hold(true);
      const r = await gate.send((extra) => post(`/1NEON/api/${name}`, {
        headers: { "content-type": "application/json", "x-1neon": "1" },
        body: JSON.stringify({ ...data, ...extra }),
      }, WAIT));
      // Closing the puzzle sends nothing, and the words stay
      if (!r) {
        hold(false);
        status.textContent = "";
        return;
      }
      if (!r.ok) {
        hold(false);
        const j = await r.json().catch(() => ({}));
        // The server's checks answer field by field; each message goes under its field
        const fields = j.error === "check_fields" && j.current?.fields;
        if (fields) {
          let first;
          for (const [n, m] of Object.entries(fields)) if (f[n]) { fieldError(f[n], String(m)); first ??= f[n]; }
          first?.focus();
          status.textContent = "A field above needs another look.";
        } else if (j.error === "gate") {
          // Nothing was sent, and a fresh check is already under way
          status.textContent = "The page's check didn't pass. Try sending again.";
        } else {
          status.textContent = `${r.status === 429 || r.status === 503 ? j.message || NO_NET : NO_NET}`;
        }
        status.className = "rb-status err";
        return;
      }
      answer = await r.json();
    } catch (err) {
      // The draft is kept. An aborted wait is an unknown outcome, so it says to check before sending again
      status.textContent = navigator.onLine === false ? NO_NET : UNSURE;
      hold(false);
      status.className = "rb-status err";
      return;
    } finally {
      pending = false;
      submit.disabled = false;
    }

    // It is in: what follows it, then the reference to quote
    if (after) {
      pending = true;
      submit.disabled = true;
      await after(answer, status);
      pending = false;
      submit.disabled = false;
    }
    document.getElementById("rb-ref").textContent = answer.ref;
    hold(false);
    form.reset();
    cleared?.();
    if (where) form.elements.where.value = where;
    status.textContent = "";
    await swap(form, done);
    done.focus();
  });

  document.getElementById("rb-again").addEventListener("click", () => {
    swap(done, form).then(() => form.elements.what.focus());
  });

  return { fieldError };
}
