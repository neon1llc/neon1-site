// src/app/public/js/fold.js - What the Knowledge Center and blog add to the shared folds (shared/ui/changes.js eases every fold open and shut, on --t-open
// and --ease-open, and js/frame.js starts it on every page): the same move for a script, and opening the folds around a link's target.


import { fold } from "/shared/ui/changes.js";


// The same eased move for a script (js/close-all.js). The home page's js/views.js has its own
window.n1Fold ??= fold;

// A link to something inside a closed fold (a day on What's new, from a release note or the address bar) opens the folds
// around it and brings it into view. Browsers that already do this find the folds open
function reveal() {
  let target = null;
  try { target = location.hash.length > 1 ? document.getElementById(decodeURIComponent(location.hash.slice(1))) : null; } catch { return; }
  let opened = false;
  for (let d = target?.closest("details:not([open])"); d; d = d.parentElement?.closest("details:not([open])")) { d.open = true; opened = true; }
  if (opened) target.scrollIntoView();
}
addEventListener("hashchange", reveal);
reveal();
