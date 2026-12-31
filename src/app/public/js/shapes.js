// js/shapes.js - What monitoring may keep from inside 1NEON: the shape of a screen. No words, names, images, or record IDs.
// Loaded only there, by js/amplify-consent.js. The collector strips everything again with the same code.
//
// The same file as neon1-amplify packages/core/src/shapes.mjs: change both together.

// The words 1NEON's addresses are made of. Any other part is an ID, a name, or a code
const PARTS = new Set('1NEON o all me contact projects new closeout status-report proposal invoices agreement workspace people documents settings clients workflow privacy terms cookies faqs not-me demo live example :id'.split(' '));
// Matched loosely, since a sender picks the address: any case, a space in front, or the whole address
export const inPortal = path => /^\s*(https?:\/\/[^/]*)?\/+1NEON(\/|$|[?#])/i.test(path ?? '');
export const shapePath = path => path.trim().replace(/^https?:\/\/[^/]*/i, '').split(/[?#]/)[0].split('/').map((part, i, parts) => !part || (PARTS.has(part) && !['o', 'projects', 't'].includes(parts[i - 1])) || (part === 'new' && parts[i - 1] === 'projects') ? part : ':id').join('/');
// A public page's link or referrer that leads into 1NEON names no record either
export const shapeLink = href => inPortal(href) ? shapePath(href) : href;

// An event keeps the kind of thing pressed, a tag name or a step of Neo's, and nothing it says
const KINDS = new Set('a button summary label input textarea select option div span p li ul ol h1 h2 h3 h4 td th tr table svg path use img section article header footer main nav form dialog details body html i b em strong time small code pre figure opened asked answered'.split(' '));
export function shapeEvent(event) {
  const { label, href, title, message, form, field, length, ...rest } = event;
  return { ...rest, path: inPortal(event.path) ? shapePath(event.path) : '/1NEON', ...(KINDS.has(label) && { label }) };
}

// Every word becomes the same four stars, so even its length is gone
const STARS = '****';
const hide = text => text.trim() ? STARS : text;
// The attributes that lay a page out. Anything else can name a client or a record, so it goes
const LAYOUT = /^(class|style|type|role|dir|lang|width|height|rows|cols|colspan|rowspan|size|hidden|open|disabled|media|_cssText|rr_(width|height|scrollTop|scrollLeft)|viewBox|d|points|x|y|x1|x2|y1|y2|cx|cy|r|rx|ry|fill|stroke|stroke-[a-z]+|transform|preserveAspectRatio|fill-rule|clip-rule|opacity|xmlns)$/;
const ROOT = /^data-(theme|effects|mode|motion|look|scale)$/;
// What a value may look like, where a sender could write a sentence instead
const VALUES = { d: /^[a-z\d\s,.+-]*$/i, points: /^[\d\s,.e+-]*$/i, lang: /^[a-z]{2,3}(-[a-z]{2,4})?$/i, type: /^[a-z]+([/+-][a-z]+)*$/i, role: /^[a-z]+$/, media: /^[\w\s():,.<>=-]{0,120}$/ };
const wordy = text => /[a-z]{2}/i.test(text);
// Only the styles that place and color a thing: others can carry a name, an address, or words
const PLACES = /^(-webkit-)?((min-|max-)?(width|height|inline-size|block-size)|inset(-.+)?|top|left|right|bottom|margin(-.+)?|padding(-.+)?|position|display|visibility|opacity|overflow(-.+)?|transform(-origin)?|translate|rotate|scale|flex(-.+)?|order|(row-|column-)?gap|(align|justify|place)-.+|grid-(row|column|template-rows|template-columns)|z-index|color|background(-color)?|border(-.+)?|outline(-.+)?|box-shadow|white-space|text-align|line-height|font-size|font-weight|aspect-ratio|clip-path|pointer-events|transition(-.+)?)$/i;
const plainStyle = (name, value) => PLACES.test(name.trim()) && !/["'\\[]|url\(|image/i.test(String(value));
const styleText = text => text.split(';').filter(rule => { const at = rule.indexOf(':'); return at > 0 && plainStyle(rule.slice(0, at), rule.slice(at + 1)); }).join(';');
// Words a stylesheet would show on the page
const quiet = css => css.replace(/content\s*:\s*[^;}]*/gi, 'content:""');

function shapeAttributes(attributes, tag) {
  for (const [name, value] of Object.entries(attributes)) {
    const sheet = tag === 'link' && (name === 'rel' || (name === 'href' && attributes.rel === 'stylesheet'));
    const icon = tag === 'use' && /^(xlink:)?href$/.test(name) && /^#[\w-]+$/.test(value);
    if (!(LAYOUT.test(name) || sheet || icon || ((tag === 'html' || tag === 'body') && ROOT.test(name)))) delete attributes[name];
    else if (value && typeof value === 'object' && name !== 'style') delete attributes[name];
    else if (typeof value === 'string' && VALUES[name] && (!VALUES[name].test(value) || (name === 'd' && wordy(value)))) delete attributes[name];
    else if (name === 'style') {
      if (typeof value === 'string') attributes.style = styleText(value);
      else if (value && typeof value === 'object') for (const [key, set] of Object.entries(value)) if (!plainStyle(key, set)) delete value[key];
    } else if (sheet && name === 'href') attributes.href = value.split(/[?#]/)[0];
    else if (name === '_cssText') { if (/^(style|link)$/.test(tag ?? '') && typeof value === 'string') attributes[name] = quiet(value); else delete attributes[name]; }
  }
}

const only = (from, keep) => { for (const key of Object.keys(from)) if (!keep.includes(key)) delete from[key]; };
const NODE = ['id', 'type', 'name', 'tagName', 'attributes', 'childNodes', 'isSVG', 'needBlock', 'rootId', 'isShadowHost', 'isShadow', 'isStyle', 'textContent', 'compatMode'];
function shapeNode(node, parent) {
  if (!node || typeof node !== 'object') return;
  only(node, NODE);
  if ('name' in node) node.name = 'html';
  const tag = typeof node.tagName === 'string' ? node.tagName.toLowerCase() : undefined;
  if (node.attributes) shapeAttributes(node.attributes, tag);
  // A stylesheet's rules are the product's own; every other text is a client's
  if (typeof node.textContent === 'string') node.textContent = parent === 'style' ? quiet(node.textContent) : hide(node.textContent);
  else delete node.textContent;
  for (const child of Array.isArray(node.childNodes) ? node.childNodes : []) shapeNode(child, tag);
}

// Numbers, and nothing that could be a word
function numbers(value) {
  if (Array.isArray(value)) return value.map(numbers).filter(item => item !== undefined);
  if (value && typeof value === 'object') return Object.fromEntries(Object.entries(value).filter(([key]) => /^[a-zA-Z]{1,20}$/.test(key)).map(([key, item]) => [key, numbers(item)]).filter(([, item]) => item !== undefined));
  return typeof value === 'number' || typeof value === 'boolean' ? value : undefined;
}
const list = value => Array.isArray(value) ? value.filter(item => item && typeof item === 'object') : [];

// One rrweb event, stripped in place. False for a kind that isn't known to be free of words, which is then left out
export function shapeRecorded(event) {
  if (!event || typeof event !== 'object') return false;
  only(event, ['type', 'data', 'timestamp', 'delay']);
  if (!Number.isFinite(event.timestamp)) delete event.timestamp;
  if (!Number.isFinite(event.delay)) delete event.delay;
  const { type, data } = event;
  if (type === 0 || type === 1) { event.data = {}; return true; }
  if (!data || typeof data !== 'object') return false;
  if (type === 2) { only(data, ['node', 'initialOffset']); shapeNode(data.node); if (data.initialOffset) data.initialOffset = numbers(data.initialOffset); return true; }
  if (type === 4) {
    // The host stays, since styles are loaded from it when a recording is watched
    const at = /^https?:\/\/([\w-]+\.)*(neon1\.tech|localhost|127\.0\.0\.1)(:\d+)?(?=\/|$)/.exec(data.href)?.[0] ?? '';
    event.data = { ...numbers({ width: data.width, height: data.height }), href: at + (inPortal(data.href) ? shapePath(String(data.href)) : '/1NEON') };
    return true;
  }
  if (type !== 3) return false;
  if (data.source === 0) {
    only(data, ['source', 'adds', 'removes', 'texts', 'attributes']);
    data.adds = list(data.adds).map(add => ({ ...numbers(add), nextId: Number.isFinite(add.nextId) ? add.nextId : null, node: add.node }));
    for (const add of data.adds) shapeNode(add.node);
    data.removes = list(data.removes).map(numbers);
    data.texts = list(data.texts).map(({ id, value }) => ({ ...numbers({ id }), value: typeof value === 'string' ? hide(value) : null }));
    data.attributes = list(data.attributes).filter(change => change.attributes && typeof change.attributes === 'object').map(({ id, attributes }) => ({ ...numbers({ id }), attributes }));
    for (const change of data.attributes) shapeAttributes(change.attributes);
    return true;
  }
  if (data.source === 5) { event.data = { ...numbers(data), text: typeof data.text === 'string' ? hide(data.text) : '' }; return true; }
  // Pointer, presses, scrolling, window size, and touch carry numbers only
  if (![1, 2, 3, 4, 6, 12].includes(data.source)) return false;
  event.data = numbers(data);
  return true;
}
