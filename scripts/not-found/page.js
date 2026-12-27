import { rain } from "/shared/rain.js";

// The edge sends a sentence and four links; this adds the site's bar, menu, and footer around them
const main = document.querySelector("main");
main.className = "nf";
main.id = "main";
const [home] = main.querySelectorAll("a");
// Names that serve only this page send neon1.tech addresses, so every link here does too
const base = home.getAttribute("href").startsWith("https://") ? "https://neon1.tech" : "";
const row = document.createElement("nav");
row.className = "nf-go";
row.setAttribute("aria-label", "Where to go");
row.append(...main.querySelectorAll("a"));
main.append(row);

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
fetch("/shared/ui/settings.js", { method: "HEAD" }).catch(() => null).then((r) => {
  if (!r?.ok) document.querySelectorAll("[data-n1-settings-open], n1-settings").forEach((el) => el.remove());
});

window.neon1Display = () => {
  const cookie = document.cookie.match(/(?:^|; )n1_keep=([a-z]*)/)?.[1] || "on";
  const local = localStorage.getItem("neon1.privacy.keep") || "on";
  const keep = ["s", "p"].filter((code) => cookie.includes(code) || local.includes(code)).join("") || (cookie === "on" && local === "on" ? "on" : "on");
  if (keep.includes("p")) {
    const display = /^(neon1\.(prefs(\..+)?|theme(\..+)?|style|mode|rain|fill\.view|pill\.last)$|1neon\.(motion$|projects\.view|homeBoxes\.)|work-layout:|lens:)/;
    try { for (let i = localStorage.length - 1; i >= 0; i--) { const key = localStorage.key(i); if (display.test(key)) localStorage.removeItem(key); } } catch { /* storage blocked */ }
    return sessionStorage;
  }
  return localStorage;
};
rain({ canvas: document.getElementById("rain") });
