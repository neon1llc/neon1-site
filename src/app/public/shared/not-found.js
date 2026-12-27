// shared/not-found.js - Starts the rain behind the not-found page that neon1.tech serves for
// unknown paths.

import { rain } from "/shared/rain.js";

// This page is assembled at the edge, so no build step tags it. It monitors only when the home page does
fetch("/").then((page) => page.text()).then((home) => {
  if (!home.includes('<meta name="neon1-amplify" content="/amplify/v1"')) return;
  const monitoring = document.createElement("meta");
  monitoring.name = "neon1-amplify";
  monitoring.content = "/amplify/v1";
  const consent = document.createElement("script");
  consent.type = "module";
  consent.src = "/js/amplify-consent.js";
  document.head.append(monitoring, consent);
}).catch(() => { /* can't tell, so nothing is monitored */ });

// The rain, with the lens magnifying it behind the glass pane and the button, as on the landing
rain({ canvas: document.getElementById("rain"), lens: document.getElementById("lens"), panes: () => document.querySelectorAll(".nf, .nf a") });
