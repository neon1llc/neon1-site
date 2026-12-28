// src/app/public/js/signup.js - Takes away the invitations to start a free 1NEON account (elements marked data-signup) while 1NEON's sign-up is closed.
// The page is built with them showing, since sign-up is normally open, so nothing changes on screen once this answers. Only an answer that says closed
// hides them; a slow, failed, or missing answer leaves them, and 1NEON's own sign-up page says when it isn't taking accounts.

const marked = document.querySelectorAll("[data-signup]");
if (marked.length) {
  // Same-origin credentials, so the private dev site's gate cookie goes along (without it the gate answers 404)
  const ctl = new AbortController();
  setTimeout(() => ctl.abort(), 5000);
  fetch("/1NEON/api/auth/signup", { signal: ctl.signal, credentials: "same-origin" })
    .then((r) => (r.ok ? r.json() : null))
    .then((info) => {
      if (info?.open === false) for (const el of marked) el.hidden = true;
    })
    .catch(() => {});
}
