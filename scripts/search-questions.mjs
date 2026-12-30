// scripts/search-questions.mjs - What visitors might type, and the pages that should answer. scripts/search.test.mjs runs every one against the
// built index. Written before any result was looked at. A miss is a ranking change to look at: change an answer here only after reading the pages.
//
// where: "kc" (Knowledge Center) or "blog". first: any of these may be the top result (/knowledge/ or /blog/ left off; #section
// where the answer sits in one). none: nothing should come back. relaxed: no page holds every word, and the search says so.

export const QUESTIONS = [
  // Several words, in any order
  { where: "kc", kind: "words in any order", q: "restore test backup", first: ["guides/backups-you-can-trust#do-a-test-restore"] },
  { where: "kc", kind: "words in any order", q: "email stop spoofing someone sending as me", first: ["guides/email-authentication"] },
  { where: "kc", kind: "words in any order", q: "leaves employee access remove", first: ["guides/joiners-and-leavers#when-someone-leaves"] },
  { where: "kc", kind: "words in any order", q: "provider old access remove", first: ["guides/changing-it-providers#remove-the-old-provider-s-access"] },
  { where: "blog", kind: "words in any order", q: "documents tax clients send", first: ["how-clients-should-send-tax-documents"] },
  { where: "blog", kind: "words in any order", q: "relative scam practice", first: ["practice-scam-calls-with-an-older-relative"] },
  // Whole questions
  { where: "kc", kind: "whole question", q: "how much does a quick fix cost", first: ["engagement/pricing#quick-fixes"] },
  { where: "kc", kind: "whole question", q: "who owns the work when the project ends", first: ["engagement/service-agreement"] },
  { where: "kc", kind: "whole question", q: "do you come on site", first: ["faq/working-with-neon1#do-you-come-on-site"] },
  { where: "kc", kind: "whole question", q: "I lost my phone and can't sign in", first: ["faq/1neon-help#i-lost-my-phone-or-my-authenticator-app"] },
  { where: "blog", kind: "whole question", q: "what should I ask before hiring an IT consultant", first: ["questions-before-you-hire-a-technology-consultant"] },
  // Words a page holds far apart, against pages that hold them together
  { where: "kc", kind: "close together", q: "invoice bank change call", first: ["guides/payment-fraud"] },
  { where: "kc", kind: "close together", q: "child parent consent", first: ["policies/privacy-bright", "faq/bright-help"] },
  { where: "blog", kind: "close together", q: "server 2016 end of updates", first: ["your-office-server-runs-windows-server-2016"] },
  // Asked after the ranking was built, as a check on it
  { where: "kc", kind: "a visitor's own word", q: "cloud costs too high", first: ["guides/cloud-bills"] },
  { where: "kc", kind: "a visitor's own word", q: "wire fraud", first: ["guides/payment-fraud"] },
  { where: "kc", kind: "a visitor's own word", q: "chatgpt", first: ["guides/ai-at-work"] },
  { where: "kc", kind: "a visitor's own word", q: "tuter", first: ["faq/bright-help", "products/bright", "faq/working-with-neon1"] },
  { where: "blog", kind: "a visitor's own word", q: "grandma scam", first: ["practice-scam-calls-with-an-older-relative"] },
  // Plurals and other endings
  { where: "kc", kind: "endings", q: "invoicing", first: ["faq/1neon-help", "engagement/service-agreement", "engagement/pricing", "guides/payment-fraud"] },
  { where: "kc", kind: "endings", q: "families passwords", first: ["guides/password-manager-for-family"] },
  { where: "blog", kind: "endings", q: "automating tasks", first: ["before-you-automate-a-task"] },
  { where: "blog", kind: "endings", q: "meetups", first: ["start-a-tech-meetup"] },
  // Typos
  { where: "kc", kind: "typo", q: "pasword manger", first: ["guides/password-manager-for-family"] },
  { where: "kc", kind: "typo", q: "accessability", first: ["policies/accessibility"] },
  { where: "kc", kind: "typo", q: "ransomeware", first: ["guides/security-baseline#ransomware", "guides/backups-you-can-trust", "guides/first-hour"] },
  { where: "blog", kind: "typo", q: "consultent questions", first: ["questions-before-you-hire-a-technology-consultant"] },
  { where: "blog", kind: "typo", q: "windos server", first: ["your-office-server-runs-windows-server-2016"] },
  // Short words
  { where: "kc", kind: "short word", q: "AI", first: ["guides/ai-at-work", "policies/ai-use", "standards/ai-quality", "guides/use-case-cloud"] },
  { where: "kc", kind: "short word", q: "PO number", first: ["faq/1neon-help#can-invoices-go-to-our-accounts-payable-team-with-a-po-number"] },
  { where: "blog", kind: "short word", q: "AI", first: ["ai-will-change-how-we-live", "autonomous-engineering-for-the-people", "before-you-automate-a-task"] },
  // A phrase in quotes
  { where: "kc", kind: "quotes", q: "\"sync isn't backup\"", first: ["guides/backups-you-can-trust#sync-isn-t-backup"] },
  { where: "kc", kind: "quotes", q: "\"the first hour\"", first: ["guides/first-hour"] },
  { where: "blog", kind: "quotes", q: "\"30-day clock\"", first: ["tax-preparers-are-financial-institutions#the-30-day-clock"] },
  // Acronyms
  { where: "kc", kind: "acronym", q: "DMARC", first: ["guides/email-authentication"] },
  { where: "kc", kind: "acronym", q: "MFA", first: ["guides/security-baseline", "faq/1neon-help", "guides/password-manager-for-family", "guides/use-case-security-readiness"] },
  { where: "blog", kind: "acronym", q: "BAA dentist", first: ["does-your-it-person-need-a-baa"] },
  { where: "blog", kind: "acronym", q: "FTC", first: ["tax-preparers-are-financial-institutions"] },
  { where: "blog", kind: "acronym", q: "CSP header", first: ["a-strict-security-policy-on-a-small-site"] },
  // A word being typed
  { where: "kc", kind: "unfinished word", q: "phish", first: ["#repo-phishing-awareness-kit", "guides/use-case-security-readiness", "products/ready-secure-go", "case-studies/security-for-non-security-people", "guides/security-baseline"] },
  { where: "blog", kind: "unfinished word", q: "multi-fac", first: ["mfa-in-a-small-office"] },
  // No page holds every word, or any of them
  { where: "kc", kind: "some words missing", q: "backup zebra", first: ["guides/backups-you-can-trust"], relaxed: true },
  { where: "blog", kind: "some words missing", q: "server giraffe 2016", first: ["your-office-server-runs-windows-server-2016"], relaxed: true },
  { where: "kc", kind: "nothing found", q: "xylophone", none: true },
  { where: "blog", kind: "the day a post is about", q: "safer internet day", first: ["what-school-apps-know-about-your-child"] },
  { where: "blog", kind: "the day a post is about", q: "world password day", first: ["mfa-in-a-small-office"] },
  { where: "blog", kind: "nothing found", q: "qqzzx", none: true },
]
