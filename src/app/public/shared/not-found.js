// shared/not-found.js - Starts the rain behind the not-found page that neon1.tech serves for
// unknown paths.

import { rain } from "/shared/rain.js";

// This page is assembled at the edge, so it loads monitoring here instead of in a page template
const monitoring = document.createElement("meta");
monitoring.name = "neon1-amplify";
monitoring.content = "/amplify/v1";
const consent = document.createElement("script");
consent.type = "module";
consent.src = "/js/amplify-consent.js";
document.head.append(monitoring, consent);

// The rain, with the lens magnifying it behind the glass pane and the button, as on the landing
rain({ canvas: document.getElementById("rain"), lens: document.getElementById("lens"), panes: () => document.querySelectorAll(".nf, .nf a") });
