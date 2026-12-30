// src/app/public/js/sheet-wait.js - Before a form or template is read: does this browser hold a draft of it? If so the
// sheet's words wait for the editor (css/fill.css), so the blank page is never drawn ahead of what was written. In the
// head, since a browser may paint the printed sheet before any script that follows it runs. js/sheet-fit.js ends the
// wait after a second; the longer limit here is for a page whose scripts never arrive
(() => {
  try { if (!localStorage.getItem(`neon1.fill.${document.currentScript.dataset.fill}`)) return; } catch { return; /* storage blocked: no draft */ }
  document.documentElement.classList.add("kc-draft-coming");
  setTimeout(() => document.documentElement.classList.remove("kc-draft-coming"), 5000);
})();
