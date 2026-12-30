#!/usr/bin/env node

// scripts/feedback.mjs - Writes the feedback page (/feedback/), or checks it matches.
// Usage: node scripts/feedback.mjs sync|check SITE_DIR   (make feedback, and make feedback-check)
//
// For comments, complaints, concerns, and suggestions. It posts to 1NEON's feedback route, which mails neon1 with a
// reference. The form is the report page's (scripts/report-form.mjs), without screenshots.

import { reportPage, select, WHERE, words } from "./report-form.mjs"

// What it is: the value the API takes (1NEON's routes/feedback.ts KIND), and the words shown
const KIND = [
  ["comment", "Comment"],
  ["complaint", "Complaint"],
  ["concern", "Concern"],
  ["suggestion", "Suggestion"],
]

reportPage({
  name: "feedback",
  form: "Feedback form",
  title: "Feedback",
  lead: "A comment, a complaint, a concern, or a suggestion?",
  subject: "Feedback",
  fields: [
    select("What kind?", "kind", KIND),
    select("About?", "where", WHERE),
    words("What's on your mind?", "What did you notice? What would you change, or what worries you?"),
  ],
  send: "Send feedback",
  again: "Send more feedback",
  aside: `Something broken? <a class="ext" href="/report-bug/" target="_blank" rel="noopener"><span class="ext-end">Report a bug</span></a> instead.`,
  description: "Send feedback on neon1.tech, 1NEON, or Neo: a comment, a complaint, or a concern. Leave an email only if you want a reply.",
  hint: "run make feedback to rewrite the feedback page",
})
