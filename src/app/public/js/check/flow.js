// src/app/public/js/check/flow.js - The human check as a form uses it: whether it's on, the challenge solved
// while the form is filled, the puzzle when asked, and the emailed code. Switched on by 1NEON; without it
// every call here says so and the form sends as before.

import { solve, watch } from "/js/check/solve.js";
import { FACES } from "/js/check/faces.js";
import { askEmail } from "/js/check/stepup.js";
import { quietly } from "/js/check/retry.js";

const API = "/1NEON/api/check";
// A challenge lasts ten minutes; an older one is replaced before it's used
const FRESH = 9 * 60 * 1000;
// Each challenge says how long it should age before it's answered; the page waits out what's left
const age = (challenge, at) => new Promise((r) => setTimeout(r, at + (challenge.minMs ?? 0) + 100 - Date.now()));

async function post(path, data) {
  const r = await quietly(() => fetch(`${API}${path}`, { method: "POST", headers: { "content-type": "application/json", "x-1neon": "1" }, body: JSON.stringify(data) }));
  return { status: r.status, body: await r.json().catch(() => ({})) };
}

// The visitor's monitoring choice, so their input counts aren't looked at when it's off
const monitoringOff = () => { try { return localStorage.getItem("neon1.privacy") === "off"; } catch { return false; } };

async function challengeFor(action) {
  const r = await quietly(() => fetch(`${API}/challenge/${action}`, { cache: "no-store" }));
  if (!r.ok) return undefined;
  const { challenge } = await r.json();
  return { challenge, at: Date.now(), nonce: solve(challenge, action) };
}

/** A check for one form. `answer()` resolves to what goes along with a send, or undefined when the check is off */
export function humanCheck(form, action) {
  // Neo's host is an empty box and the code step is a dialog outside it, so there the whole page counts
  const signals = watch(form.tagName === "FORM" ? form : document);
  let pending;
  const prepare = () => { pending ??= challengeFor(action).catch(() => undefined); return pending; };

  // The puzzle if there is one, then the finished answer. `given` is a challenge the server just sent back
  async function solved(kind, challenge, nonce, at = Date.now()) {
    let answer;
    if (challenge.puzzle) {
      // A puzzle in front of the code step itself offers no emailed code: that would only lead back here
      answer = await FACES[challenge.puzzle.face](challenge.puzzle, { byCode: kind !== "code" });
      if (answer === undefined) return null;
      if (answer === "code") return byCode(kind);
    } else await age(challenge, at);
    const counts = monitoringOff() ? { monitoring: false } : { signals: signals() };
    return { id: challenge.id, nonce: await (nonce ?? solve(challenge, kind)), ...(answer === undefined ? {} : { answer }), ...counts };
  }

  // The code `prove` sent, which may still be waiting in the inbox
  let waiting;
  // The emailed code in place of the puzzle: a browser that has proven an address gets a challenge without one.
  // A code already sent is asked for, since a second one so soon would be refused
  async function byCode(kind) {
    const address = form.elements?.email?.value.trim();
    // Offered once, and only for the address the form still shows: a mistyped one must be changeable
    const sent = waiting?.email === address && Date.now() - waiting.at < FRESH ? waiting : undefined;
    waiting = undefined;
    if (!(await askEmail(calls, sent, address))) return null;
    const held = await challengeFor(kind);
    return held ? solved(kind, held.challenge, held.nonce, held.at) : undefined;
  }

  async function take() {
    let held = await prepare();
    if (held && Date.now() - held.at > FRESH) { pending = undefined; held = await prepare(); }
    pending = undefined;
    return held;
  }

  let coded;
  // Asked for once the address is typed, so its work and its minimum wait are over before Send
  const prepareCode = () => { coded ??= challengeFor("code").catch(() => undefined); };

  // A code to the address. The server may ask again; closing a puzzle gives up
  async function start(email) {
    let held = await coded;
    coded = undefined;
    if (!held || Date.now() - held.at > FRESH) held = await challengeFor("code");
    if (!held) return { ok: false };
    let check = await solved("code", held.challenge, held.nonce, held.at);
    for (let tries = 0; check && tries < 3; tries++) {
      const r = await post("/code", { email, check });
      if (r.body.error !== "check_again") return r.status === 200 ? r.body : { ok: false, message: r.body.message };
      check = await solved("code", r.body.current.challenge);
    }
    return { ok: false, closed: true };
  }

  const calls = {
    precheck: async (email) => (await post("/address", { email })).body,
    start,
    confirm: async (email, code, ticket) => (await post("/confirm", { email, code, ticket })).body,
  };

  return {
    prepare,
    prepareCode,
    async answer() {
      const held = await take();
      return held ? solved(action, held.challenge, held.nonce, held.at) : undefined;
    },
    /** The answer to a challenge the server sent back with a refusal */
    again: (challenge) => solved(action, challenge),
    /** Once per browser: prove the address. Skipping it still sends, marked as unconfirmed */
    async prove(email) {
      const r = await start(email);
      if (!r.ok || !r.ticket) return;
      waiting = { email, ticket: r.ticket, at: Date.now() };
      await askEmail(calls, waiting);
    },
    /** The step-up after strong signs: true once an address is verified */
    verify: async () => Boolean(await askEmail(calls)),
  };
}
