// shared/not-found.js - Starts the rain behind the not-found page that neon1.tech serves for
// unknown paths.

import { rain } from "/shared/rain.js";

// Where the edge's page gives several ways on, they sit in their own row, under the sentence
const ways = document.querySelectorAll(".nf p > a");
if (ways.length) {
  const row = document.createElement("div");
  row.className = "nf-links";
  row.append(...ways);
  document.querySelector(".nf").append(row);
}

// This page is assembled at the edge, so no build step tags it. It monitors only when the home page does
fetch("/").then((page) => page.text()).then((home) => {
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
  // The page has no footer of its own, so it gets one for "cookies: manage"
  const foot = document.createElement("footer");
  foot.className = "nf-foot";
  foot.innerHTML = '<div class="policies"></div>';
  document.body.append(foot);
  // The script waits for the styles, so the notice never shows bare
  styles.onload = styles.onerror = () => document.head.append(consent);
  document.head.append(monitoring, styles);
}).catch(() => { /* can't tell, so nothing is monitored */ });

// The rain, with the lens magnifying it behind the glass pane and the button, as on the landing
rain({ canvas: document.getElementById("rain"), lens: document.getElementById("lens"), panes: () => document.querySelectorAll(".nf, .nf a") });
