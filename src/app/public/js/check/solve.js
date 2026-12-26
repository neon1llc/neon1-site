// Copied from neon1-verify web/solve.js; change it there and copy it here.
// web/solve.js - The page's half of a challenge: the proof of work, and what it reports about how the
// form was filled. Adapted from neon1.tech's js/form-gate.js.

/** A nonce whose SHA-256 starts with `bits` zero bits */
export async function solve({ id, bits }, action) {
  const enc = new TextEncoder();
  for (let n = 0; ; n++) {
    const nonce = n.toString(36);
    const hash = new Uint8Array(await crypto.subtle.digest("SHA-256", enc.encode(`${id}:${action}:${nonce}`)));
    let zeros = 0;
    for (const byte of hash) { if (byte === 0) { zeros += 8; continue; } zeros += Math.clz32(byte) - 24; break; }
    if (zeros >= bits) return nonce;
  }
}

/** Count key, pointer, and touch use on a form. Counts only: never which keys or what was typed */
export function watch(form) {
  const seen = { keys: 0, pointers: 0, touches: 0 };
  form.addEventListener("keydown", () => seen.keys++);
  form.addEventListener("pointerdown", (e) => (e.pointerType === "touch" ? seen.touches++ : seen.pointers++));
  return () => ({ ...seen, webdriver: navigator.webdriver === true });
}
