// src/app/public/js/hero-sea.js - The dot water behind the landing's first screen (shared/sea.js), pushed by the words of "engineering for".

import { sea } from "/shared/sea.js";

const hero = document.querySelector(".hero"), strip = document.getElementById("pfStrip");
if (hero && strip) sea({ hero, strip, quiet: () => hero.querySelectorAll(".brand > *, .pf-lead, .pitch-ask-wrap, .pitch-links > *") });
