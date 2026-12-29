// Copied from neon1-verify web/stepup.js; change it there and copy it here.
// web/stepup.js - The email step after strong signs of abuse: the address, checked as soon as it's
// entered, then the code. Opens over the page, so what was typed stays. `calls` are the site's own
// routes: precheck(email), start(email), confirm(email, code, ticket). A device already known closes at once.

import { keeps } from "/shared/ui/prefs.js";

// With "sessions" off, 1NEON keeps a passed check only long enough to send the form
export const note = () => `After you verify, this browser is remembered ${keeps("sessions") ? "for 90 days" : "only long enough to send this"}, for security only.`;

/** Resolves with { confirmed: true }, { known: true }, or undefined if closed. With `sent` ({ email, ticket }),
 * a code is already on its way and the step starts at the code. `address` fills in one the form already has */
export function askEmail(calls, sent, address) {
  const dialog = document.createElement("dialog");
  dialog.className = "n1s";
  dialog.setAttribute("aria-label", "Verify your email");
  dialog.innerHTML = `<header><span>Verify your email</span><button type="button" class="n1close">Close</button></header>
<form novalidate><label for="n1s-in">Email</label><input id="n1s-in" type="email" autocomplete="email" inputmode="email" required>
<button class="n1go">Send code</button><p class="n1said" role="alert"></p></form><p class="n1note">${note()}</p><a class="n1mail" href="mailto:hello@neon1.tech">Email us instead</a>`;
  document.body.append(dialog);
  dialog.showModal();
  const $ = (s) => dialog.querySelector(s);
  const input = $("input"), said = $(".n1said"), go = $(".n1go");
  const say = (r) => { said.textContent = r?.ok === false ? r.message ?? "Try again." : r?.suggest ? `Did you mean ${r.suggest}?` : ""; };
  return new Promise((resolve) => {
    let email, ticket, result, busy = false;
    function wantCode() {
      $("label").textContent = "Code from your email";
      Object.assign(input, { value: "", type: "text", autocomplete: "one-time-code", inputMode: "numeric", maxLength: 6 });
      go.textContent = "Verify";
      input.focus();
    }
    if (sent) { ({ email, ticket } = sent); wantCode(); }
    else if (address) input.value = address;
    dialog.addEventListener("close", () => { dialog.remove(); resolve(result); });
    $(".n1close").onclick = () => dialog.close();
    // Checked when the address is entered, before any code is asked for
    input.addEventListener("change", async () => { if (!email && input.value.includes("@")) say(await calls.precheck(input.value.trim())); });
    $("form").onsubmit = async (e) => {
      e.preventDefault();
      if (busy) return;
      busy = true;
      try {
        if (!email) {
          const r = await calls.start(input.value.trim());
          say(r);
          if (!r.ok) return;
          if (r.known) { result = { known: true }; dialog.close(); return; }
          ticket = r.ticket;
          email = input.value.trim();
          wantCode();
        } else {
          const r = await calls.confirm(email, input.value.trim(), ticket);
          if (!r.ok) { said.textContent = r.reason === "wrong" ? "That code isn't right." : r.reason === "expired" ? "That code has ended. Close this and start again." : r.error === "check_busy" || !r.reason ? "Busy right now. Try again in a moment." : r.message ?? "Try again."; return; }
          // The site's route keeps the tokens in HttpOnly cookies; the page only learns that it worked
          result = { confirmed: true };
          dialog.close();
        }
      } catch {
        said.textContent = "That didn't go through. Try again.";
      } finally {
        busy = false;
      }
    };
  });
}
