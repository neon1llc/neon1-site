// src/app/public/js/form-gate.js - The bot gate on the report and feedback forms. The site's strict policy lets a
// page load nothing from outside neon1.tech, so there is no hosted check; instead the page asks 1NEON for a one-time
// challenge when it opens and solves a small proof of work in the background (a fraction of a second), and the form
// sends the answer along. The answer is held back until a person-speed delay has passed, since the server refuses
// one that comes sooner. Each answer is used once; a fresh challenge starts as the last is taken.

import { quietly } from "/js/check/retry.js";
import { humanCheck } from "/js/check/flow.js";

/** The check on a report or feedback form. Where neon1-verify is on (js/check/) it takes the challenge's place,
 * with no email step unless the server asks for one after strong signs of abuse. `send(post)` calls `post` with
 * the fields to add to the body and resolves to its response, or null when the person closed a puzzle */
export function gatedForm(el, form) {
  const old = startGate(form);
  const check = humanCheck(el, form);
  el.addEventListener("focusin", () => check.prepare(), { once: true });
  return {
    async send(post) {
      let answer = await check.answer();
      if (answer === null) return null;
      let extra = { check: answer };
      // No challenge to be had (the check is off, or turning requests away): the old gate's answer goes, and a
      // check the server then asks for is still handled below
      if (!answer) {
        const gate = await old.take();
        extra = gate ? { gate } : {};
      }
      const sent = () => quietly(() => post(extra));
      let r = await sent();
      for (let tries = 0; !r.ok && tries < 3; tries++) {
        const j = await r.clone().json().catch(() => ({}));
        if (j.error === "check_again") answer = await check.again(j.current.challenge);
        else if (j.error === "check_email") answer = (await check.verify()) ? await check.answer() : null;
        else break;
        if (!answer) return null;
        extra = { check: answer };
        r = await sent();
      }
      return r;
    },
  };
}

/** Starts getting an answer for one form ("bug" or "feedback"); `take()` resolves to {id, nonce}, or undefined when
 * the challenge couldn't be had (the server then refuses the send, and the form says so as for any failed send) */
export function startGate(form) {
  let pending;
  // Fetches a challenge, solves it, and holds the answer until the person-speed delay has passed
  const start = async () => {
    try {
      const r = await fetch(`/1NEON/api/form-gate/${form}`, { credentials: "same-origin" });
      if (!r.ok) return undefined;
      const { id, bits, minMs } = await r.json();
      // An answer that names no difficulty, or one past a moment's work, would keep the page searching for good
      if (typeof id !== "string" || !(bits >= 0 && bits <= 24) || !(minMs >= 0)) return undefined;
      const born = Date.now();
      const enc = new TextEncoder();
      for (let n = 0; ; n++) {
        const nonce = n.toString(36);
        const h = new Uint8Array(await crypto.subtle.digest("SHA-256", enc.encode(`${id}:${form}:${nonce}`)));
        let zeros = 0;
        for (const b of h) { if (b === 0) { zeros += 8; continue; } zeros += Math.clz32(b) - 24; break; }
        if (zeros >= bits) {
          const wait = born + minMs + 250 - Date.now();
          if (wait > 0) await new Promise((res) => setTimeout(res, wait));
          return { id, nonce };
        }
      }
    } catch {
      return undefined;
    }
  };
  pending = start();
  return {
    async take() {
      const answer = await pending;
      // The next one starts now, so a second try (after a refusal) has its answer ready
      pending = start();
      return answer;
    },
  };
}
