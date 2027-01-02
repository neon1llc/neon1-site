// src/app/public/js/sent-line.js - The "Sent with it" line under the bug report and feedback forms: what goes with a message (the page you came
// from, your mode, browser, and window size), named exactly. A plain script right after the line, so it is written before the first paint and
// never shown first in general terms and then changed; without scripts the general line stays. It follows a switch of look (n1:theme).
(() => {
  const line = document.currentScript?.previousElementSibling;
  if (!line || line.id !== "rb-sent") return;
  // A short name for the browser: "Safari 17", not the whole agent string
  const browserName = () => {
    // Edge, Opera, and DuckDuckGo also say Chrome or Safari, earlier in the string, so their own names are looked for first
    const ua = navigator.userAgent;
    const m = /(Edge|EdgA|EdgiOS|Edg|OPR|DuckDuckGo|Ddg)\/(\d+)/.exec(ua) || /(Firefox|Chrome|CriOS|FxiOS|Version)\/(\d+)/.exec(ua);
    const name = { Edg: "Edge", EdgA: "Edge", EdgiOS: "Edge", Ddg: "DuckDuckGo", OPR: "Opera", CriOS: "Chrome", FxiOS: "Firefox", Version: "Safari" }[m?.[1]] || m?.[1];
    return m ? `${name} ${m[2]}` : "your browser";
  };
  // The full address from a neon1 page, only the site from elsewhere, nothing when there was no page before
  const page = () => { try { const u = new URL(document.referrer); return u.origin === location.origin ? u.pathname : u.origin; } catch { return ""; } };
  const dark = () => getComputedStyle(document.documentElement).getPropertyValue("--dark").trim() === "1";
  const show = () => { line.textContent = `Sent with it: ${page() ? `the page you came from (${page()}), ` : ""}your ${dark() ? "dark" : "light"} mode, ${browserName()} with its full version, and a ${innerWidth} by ${innerHeight} window.`; };
  show();
  document.addEventListener("n1:theme", show);
})();
