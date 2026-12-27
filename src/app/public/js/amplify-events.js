// src/app/public/js/amplify-events.js - Sends allowlisted Neo actions after first-party analytics consent.

const meta = document.querySelector('meta[name="neon1-amplify"]');
const actions = new Set(['opened', 'message_sent', 'answer_link_followed']);

if (meta?.content === '/amplify/v1') {
  document.addEventListener('neon1:monitor', (event) => {
    const action = event.detail?.action;
    if (actions.has(action)) void send(action);
  });
}

// The receipt is checked by the collector too, so a withdrawal between these requests still blocks storage.
async function send(action) {
  try {
    const consent = await fetch('/amplify/v1/consent', { credentials: 'same-origin', cache: 'no-store' });
    if (!consent.ok) return;
    const state = await consent.json();
    if (state.analytics !== true || state.sessionActive !== true) return;
    await fetch('/amplify/v1/events', {
      method: 'POST', credentials: 'same-origin', cache: 'no-store',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify([{ id: crypto.randomUUID(), type: 'action', route: 'neo', target: action }]),
    });
  } catch {
    // A dropped metrics request doesn't affect the conversation.
  }
}
