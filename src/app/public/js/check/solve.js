// Copied from neon1-verify web/solve.js; change it there and copy it here.
// web/solve.js - The page's half of a challenge: the proof of work, and what it reports about how the
// form was filled. Adapted from neon1.tech's js/form-gate.js.

import { sha256 } from "./sha256.js";

// Hashes tried between pauses, where there's no worker and the page has to keep answering
const SLICE = 4000;

/** Try nonces from `from` for at most `count` tries; the one that works, or undefined */
export function search({ id, bits }, action, from = 0, count = Infinity) {
  const enc = new TextEncoder();
  const input = new Uint8Array(256);
  const head = enc.encodeInto(`${id}:${action}:`, input).written;
  for (let n = from; n < from + count; n++) {
    const nonce = n.toString(36);
    for (let i = 0; i < nonce.length; i++) input[head + i] = nonce.charCodeAt(i);
    const hash = sha256(input, head + nonce.length);
    let zeros = 0;
    for (const byte of hash) { if (byte === 0) { zeros += 8; continue; } zeros += Math.clz32(byte) - 24; break; }
    if (zeros >= bits) return nonce;
  }
}

async function inSlices(challenge, action) {
  for (let from = 0; ; from += SLICE) {
    const nonce = search(challenge, action, from, SLICE);
    if (nonce !== undefined) return nonce;
    await new Promise((r) => setTimeout(r));
  }
}

/** A nonce whose SHA-256 starts with `bits` zero bits. Found in a worker, so typing and scrolling never
 * wait; a browser that won't start one does the same work in slices */
export function solve({ id, bits }, action) {
  const challenge = { id, bits };
  if (typeof Worker === "undefined") return inSlices(challenge, action);
  return new Promise((resolve) => {
    let worker;
    const fallback = () => { worker?.terminate(); resolve(inSlices(challenge, action)); };
    try {
      worker = new Worker(new URL("./solve.worker.js", import.meta.url), { type: "module" });
    } catch {
      fallback();
      return;
    }
    worker.onmessage = (e) => { worker.terminate(); resolve(e.data); };
    worker.onerror = fallback;
    worker.postMessage({ challenge, action });
  });
}

/** Count key, pointer, and touch use on a form. Counts only: never which keys or what was typed */
export function watch(form) {
  const seen = { keys: 0, pointers: 0, touches: 0 };
  form.addEventListener("keydown", () => seen.keys++);
  form.addEventListener("pointerdown", (e) => (e.pointerType === "touch" ? seen.touches++ : seen.pointers++));
  // A screen reader or a switch can press a control with no key or pointer event before it
  form.addEventListener("click", (e) => { if (e.isTrusted) seen.pointers++; });
  return () => ({ ...seen, webdriver: navigator.webdriver === true });
}
