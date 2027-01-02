// src/app/public/js/neo.js - Neo, the "ask neon1" window, on the Knowledge Center and blog pages.
//
// The landing page loads it from js/page.js, beside the rain; these pages have no rain, so this loads
// the same shared window by itself. It is optional: a failure leaves the page working, with the
// contact links in the footer.

// The page's own look decides the window's: light on awake, dark in the matrix (dark) theme
const light = () => getComputedStyle(document.documentElement).getPropertyValue("--dark").trim() !== "1";

// A document page asks about itself first. The title is the page's own h1 and the kind comes from its breadcrumb's section, never the address;
// a page with no breadcrumb (a hub, the blog's front page) keeps the four standard questions
function ownQuestion() {
  const crumbs = [...document.querySelectorAll(".kc-crumbs > :not([aria-hidden])")];
  const title = document.querySelector("h1")?.textContent.replace(/\s+/g, " ").trim();
  if (crumbs.length < 2 || !title) return [];
  const caseStudy = /^case stud/i.test(crumbs.at(-1).textContent.trim());
  return [caseStudy ? `What did the ${title} project change?` : `What are the key points of "${title}"?`];
}

import("/shared/chat.js").then(({ chat }) => {
  chat({ save: true, light, watch: [document.querySelector("header")], suggest: ownQuestion() });
  // The window re-checks its look on scroll; a theme switch (js/theme.js) asks for the same check
  document.addEventListener("n1:theme", () => dispatchEvent(new Event("scroll")));
}).catch(() => { /* Neo unavailable: the contact links remain */ });
