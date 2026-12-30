// src/app/public/js/feedback.js - The feedback page (/feedback/): what kind, what it is about, what they wrote, and an
// optional email. The form itself is js/report-form.js, shared with the report page (js/report-bug.js).

import { reportForm } from "/js/report-form.js";

const form = document.getElementById("rb-form");
if (form) {
  reportForm(form, {
    name: "feedback",
    selects: { kind: "Pick what kind of feedback it is.", where: "Pick what it is about." },
    empty: "Say what's on your mind.",
  });
}
