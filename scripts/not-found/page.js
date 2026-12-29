// scripts/not-found/page.js - Builds the not-found page shell and display store.

import { rain } from "/shared/rain.js";

// Dark Reader's own off switch, as every page here has (index.html says why). The edge writes this page's head, so it is added here
document.head.insertAdjacentHTML("beforeend", '<meta name="darkreader-lock">');

// The edge sends a sentence and links; this adds the site's bar, menu, and footer around them. The bar holds the ways
// on, so the links are dropped, and the page stays unshown until all of it is here (page.css)
const main = document.querySelector("main");
main.className = "nf";
main.id = "main";
const [home] = main.querySelectorAll("a");
// Names that serve only this page send neon1.tech addresses, so every link here does too
const base = home.getAttribute("href").startsWith("https://") ? "https://neon1.tech" : "";
main.querySelectorAll("a").forEach((a) => a.remove());

document.body.className = "kc";
const box = document.createElement("div");
box.className = "top awake nf-page";
main.before(box);
box.append(main);
box.insertAdjacentHTML("beforebegin", CHROME);
box.insertAdjacentHTML("beforeend", FOOTER);
// Names that serve only this page send their links to neon1.tech
if (base) document.querySelectorAll('.n1-bar a[href^="/"], .menu a[href^="/"], footer a[href^="/"]').forEach((a) => a.setAttribute("href", base + a.getAttribute("href")));
// The settings dialog's own files are not served there, nor to a browser the dev sign-in turns away: no button that does nothing
const settled = fetch("/shared/ui/settings.js", { method: "HEAD" }).catch(() => null).then((r) => {
  if (!r?.ok) document.querySelectorAll("[data-n1-settings-open], n1-settings").forEach((el) => el.remove());
});

// This page is assembled at the edge, so no build step tags it. It monitors only when the home page does, and after
// the settings check, so "cookies: manage" is added where there is no settings panel to hold it
settled.then(() => fetch("/")).then((page) => page.text()).then((home) => {
  if (!home.includes('<meta name="neon1-amplify" content="/amplify/v1"')) return;
  const monitoring = document.createElement("meta");
  monitoring.name = "neon1-amplify";
  monitoring.content = "/amplify/v1";
  const consent = document.createElement("script");
  consent.type = "module";
  consent.src = "/js/amplify-consent.js";
  const styles = document.createElement("link");
  styles.rel = "stylesheet";
  styles.href = "/css/amplify-consent.css";
  // The script waits for the styles, so the notice never shows bare
  styles.onload = styles.onerror = () => document.head.append(consent);
  document.head.append(monitoring, styles);
}).catch(() => { /* can't tell, so nothing is monitored */ });

// The whole page stands on Matrix's rain, so it is dark in either mode, as the landing is (css/site.css, [data-rain-screen])
document.documentElement.toggleAttribute("data-rain-screen", true);
rain({ canvas: document.getElementById("rain") });

// Shown once, whole: after the buttons that cannot work here are gone and the fonts are in
Promise.race([settled.then(() => document.fonts.ready), new Promise((r) => setTimeout(r, 4000))]).then(() => document.body.classList.add("nf-whole"));
