# Report

The shared Neo widget emits only `opened`, `message_sent`, and `answer_link_followed`. The site sends those fixed keys to the same-origin collector only when its consent receipt is active. Conversation text, link text, and URLs are not part of the event payload.

Checks: `node --test scripts/amplify-events.test.mjs` and `node --check src/app/public/js/amplify-events.js` passed. Browser behavior and CI are unverified here.

Second review: verify the collector gate and payload in the browser workflow, including that a marker in a Neo message or answer link never appears in any monitoring request or stored event. The CSP remains `connect-src 'self'`; the collector is same-origin.
