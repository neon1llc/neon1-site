// js/shapes.js - What monitoring may keep from inside 1NEON: the shape of a screen. No words, names, images, or record IDs.
// Loaded only there, by js/amplify-consent.js. The collector strips everything again with the same code.
//
// The same file as neon1-amplify packages/core/src/shapes.mjs: change both together.

// The words 1NEON's addresses are made of. Any other part is an ID, a name, or a code
const PARTS = new Set('1NEON o all me contact projects new closeout status-report proposal invoices agreement workspace people documents settings clients workflow privacy terms cookies faqs not-me :id'.split(' '));
export const inPortal = path => /^\/1NEON(\/|$)/.test(path ?? '');
export const shapePath = path => path.split(/[?#]/)[0].split('/').map((part, i, parts) => !part || (PARTS.has(part) && !['o', 'projects', 't'].includes(parts[i - 1])) || (part === 'new' && parts[i - 1] === 'projects') ? part : ':id').join('/');

// An event keeps the kind of thing pressed, a tag name, and nothing it says
export function shapeEvent(event) {
  if (!inPortal(event.path)) return event;
  const { label, href, title, message, form, field, ...rest } = event;
  return { ...rest, path: shapePath(event.path), ...(/^[a-z]{1,10}$/.test(label ?? '') && { label }) };
}

// Every word becomes the same four stars, so even its length is gone
const STARS = '****';
const hide = text => text.trim() ? STARS : text;
// The attributes that lay a page out. Anything else can name a client or a record, so it goes
const LAYOUT = /^(class|style|type|role|dir|lang|width|height|rows|cols|colspan|rowspan|size|hidden|open|disabled|media|_cssText|rr_\w+|viewBox|d|points|x|y|x1|x2|y1|y2|cx|cy|r|rx|ry|fill|stroke|stroke-[a-z]+|transform|preserveAspectRatio|fill-rule|clip-rule|opacity|xmlns)$/;
const ROOT = /^data-(theme|effects|mode|motion|look|scale)$/;
// A style can carry a name or an address too
const plainStyle = (name, value) => !/^--|name$|^content$/i.test(name.trim()) && !/url\(|["']/i.test(String(value));
const styleText = text => text.split(';').filter(rule => { const at = rule.indexOf(':'); return at > 0 && plainStyle(rule.slice(0, at), rule.slice(at + 1)); }).join(';');

function shapeAttributes(attributes, tag) {
  for (const [name, value] of Object.entries(attributes)) {
    const sheet = tag === 'link' && (name === 'rel' || (name === 'href' && attributes.rel === 'stylesheet'));
    const icon = tag === 'use' && /^(xlink:)?href$/.test(name) && /^#[\w-]+$/.test(value);
    if (!(LAYOUT.test(name) || sheet || icon || ((tag === 'html' || tag === 'body') && ROOT.test(name)))) delete attributes[name];
    else if (name === 'style') {
      if (typeof value === 'string') attributes.style = styleText(value);
      else if (value && typeof value === 'object') for (const [key, set] of Object.entries(value)) if (!plainStyle(key, set)) delete value[key];
    } else if (sheet && name === 'href') attributes.href = value.split(/[?#]/)[0];
    else if (name === '_cssText' && !/^(style|link)$/.test(tag ?? '')) delete attributes[name];
  }
}

function shapeNode(node, parent) {
  if (!node || typeof node !== 'object') return;
  const tag = typeof node.tagName === 'string' ? node.tagName.toLowerCase() : undefined;
  if (node.attributes) shapeAttributes(node.attributes, tag);
  // A stylesheet's rules are the product's own; every other text is a client's
  if (typeof node.textContent === 'string' && parent !== 'style') node.textContent = hide(node.textContent);
  for (const child of node.childNodes ?? []) shapeNode(child, tag);
}

// One rrweb event, stripped in place. False for a kind that isn't known to be free of words, which is then left out
export function shapeRecorded(event) {
  const { type, data } = event ?? {};
  if (type === 0 || type === 1) { event.data = {}; return true; }
  if (type === 2) { shapeNode(data?.node); return true; }
  if (type === 4) {
    // The host stays, since styles are loaded from it when a recording is watched
    const at = /^https?:\/\/[\w.:-]+/.exec(data.href)?.[0] ?? '', path = String(data.href).slice(at.length);
    data.href = at + (inPortal(path) ? shapePath(path) : '/1NEON');
    return true;
  }
  if (type !== 3) return false;
  if (data.source === 0) {
    for (const add of data.adds ?? []) shapeNode(add.node);
    for (const text of data.texts ?? []) if (typeof text.value === 'string') text.value = hide(text.value);
    for (const change of data.attributes ?? []) if (change.attributes) shapeAttributes(change.attributes);
    return true;
  }
  if (data.source === 5) { if (typeof data.text === 'string') data.text = hide(data.text); return true; }
  // Pointer, presses, scrolling, window size, and touch carry numbers only
  return [1, 2, 3, 4, 6, 12].includes(data.source);
}
