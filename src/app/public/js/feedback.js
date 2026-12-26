// src/app/public/js/feedback.js - The feedback page (/feedback/): what kind, what it is about, what they wrote, and an
// optional email. It sends to 1NEON's feedback route (which mails neon1 and answers with a reference). The page it
// came from, the theme, the browser, and the window size go along without asking, and the page says so. Nothing is
// stored in the browser. A send waits at most WAIT ms; past that the outcome is unknown, so the words stay and the
// visitor is told to check before sending again (no auto-retry). Without this script the form stays hidden and an
// email link shows instead. It is the report page's sibling (js/report-bug.js), without screenshots.

import { swap, watchDirection } from "/shared/motion.js";
import { gatedForm } from "/js/form-gate.js";
import { prefillWhere } from "/js/where-from.js";

const form = document.getElementById("rb-form");
if (form) {
  // The bot gate's challenge is solved while the form is filled (js/form-gate.js)
  const gate = gatedForm(document.getElementById("rb-form"), "feedback");
  const status = document.getElementById("rb-status");
  const done = document.getElementById("rb-done");
  const submit = form.querySelector('[type="submit"]');

  const WAIT = 15000;
  const UNSURE = "Sending couldn't be confirmed. It may have arrived, so email hello@neon1.tech before sending again.";
  const NO_NET = "That didn't send. You can also email hello@neon1.tech.";
  let pending = false;

  // ---- What the page captures ----
  // The page they came from, as far as the browser says: the full address from a neon1 page, only the site from elsewhere
  const referrer = document.referrer || "";
  const currentTheme = () => (getComputedStyle(document.documentElement).getPropertyValue("--dark").trim() === "1" ? "matrix" : "awake");
  let theme = currentTheme();
  const browser = navigator.userAgent.slice(0, 300);
  const viewport = () => `${innerWidth}x${innerHeight}${devicePixelRatio && devicePixelRatio !== 1 ? ` @${devicePixelRatio}x` : ""}`;
  // The theme is read again at send time (js/sent-line.js keeps the line under the form in step)
  document.addEventListener("n1:theme", () => { theme = currentTheme(); });

  prefillWhere(form.elements.where);
  // Kept for the next one: "Send more" starts on the same page
  const where = form.elements.where.value;
  watchDirection(form.elements.kind);
  watchDirection(form.elements.where);
  // Safari does not focus a dropdown when it is pressed, so the focus ring would wait until a choice; press focuses it, as in 1NEON
  for (const sel of [form.elements.kind, form.elements.where]) sel.addEventListener("pointerdown", (e) => { if (document.activeElement !== e.currentTarget) e.currentTarget.focus({ preventScroll: true }); });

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
  form.addEventListener("change", (e) => { if (e.target.getAttribute?.("aria-invalid") === "true") fieldError(e.target, ""); });

  // The same minimums the API holds: a sentence or so; an email only when one is given
  function problems() {
    const f = form.elements, out = [];
    const what = f.what.value.trim().replace(/\s+/g, " ");
    if (!f.kind.value) out.push(["kind", "Pick what kind of feedback it is."]);
    if (!f.where.value) out.push(["where", "Pick what it is about."]);
    if (!what) out.push(["what", "Say what's on your mind."]);
    else if (what.length < 10) out.push(["what", "Add a little more, at least 10 characters."]);
    const email = f.email.value.trim();
    if (email && !/^[^\s@]+@[^\s@]+\.[a-z]{2,}$/i.test(email)) out.push(["email", "Enter a full email address, or leave it empty."]);
    return out;
  }

  // ---- Sending ----
  async function post(url, init, ms) {
    const stop = new AbortController();
    const timer = setTimeout(() => stop.abort(), ms);
    try { return await fetch(url, { method: "POST", credentials: "same-origin", ...init, signal: stop.signal }); }
    finally { clearTimeout(timer); }
  }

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
        kind: f.kind.value,
        where: f.where.value,
        what: f.what.value,
        ...(f.email.value.trim() ? { email: f.email.value.trim() } : {}),
        page: referrer, theme, browser, viewport: viewport(),
        website: f.website.value,
      };
      hold(true);
      const r = await gate.send((extra) => post("/1NEON/api/feedback", {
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

    // It is in: the reference to quote
    document.getElementById("rb-ref").textContent = answer.ref;
    hold(false);
    form.reset();
    if (where) form.elements.where.value = where;
    status.textContent = "";
    await swap(form, done);
    done.focus();
  });

  document.getElementById("rb-again").addEventListener("click", () => {
    swap(done, form).then(() => form.elements.what.focus());
  });

}
