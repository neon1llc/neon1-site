// js/shapes.js - What monitoring may keep from inside 1NEON: the shape of a screen. No words, names, images, or record IDs.
// Loaded only there, by js/amplify-consent.js. The collector strips everything again with the same code.
//
// The same file as neon1-amplify packages/core/src/shapes.mjs: change both together.

// The words 1NEON's addresses are made of. Any other part is an ID, a name, or a code
const PARTS = new Set('1NEON o all me contact projects new closeout status-report proposal invoices agreement workspace people documents settings clients workflow privacy terms cookies faqs not-me demo live example :id'.split(' '));
// Matched loosely, since a sender picks the address: any case, a space in front, or the whole address
export const inPortal = path => typeof path === 'string' && /^\s*(https?:\/\/[^/]*)?\/+1NEON(\/|$|[?#])/i.test(path);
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
const LAYOUT = /^(class|style|type|role|dir|lang|width|height|rows|cols|colspan|rowspan|size|hidden|open|disabled|media|rr_(width|height|scrollTop|scrollLeft)|viewBox|d|points|x|y|x1|x2|y1|y2|cx|cy|r|rx|ry|fill|stroke|stroke-[a-z]+|transform|preserveAspectRatio|fill-rule|clip-rule|opacity|xmlns)$/;
const ROOT = /^data-(theme|effects|mode|motion|look|scale)$/;
// What each may hold, where a sender could write a sentence instead. Class names are the product's own fixed lists
const NUMBER = /^[\d\s.,%+-]*(px|r?em|pt)?$/, WORDS = list => new RegExp(`^(${list})?$`), COLOR = /^(none|transparent|currentcolor|#[\da-f]{3,8}|rgba?\([\d\s.,%/]*\)|var\(--[a-z\d-]{1,24}\))$/i, PATH = /^[mzlhvcsqtae\d\s,.+-]*$/i;
const VALUES = {
  d: PATH, points: NUMBER, viewBox: NUMBER, fill: COLOR, stroke: COLOR, lang: /^[a-z]{2,3}(-[a-z]{2,4})?$/i, dir: WORDS('ltr|rtl|auto'), role: /^[a-z]{1,16}$/, media: WORDS('all|screen|print'),
  type: WORDS('button|submit|reset|text|email|password|search|tel|url|number|checkbox|radio|date|time|datetime-local|month|file|range|color|hidden|text/css|module'),
  hidden: WORDS('hidden|until-found|true'), open: WORDS('open|true'), disabled: WORDS('disabled|true'), xmlns: /^http:\/\/www\.w3\.org\/[\w/]{1,20}$/,
  transform: /^((translate|rotate|scale|matrix|skew)[XY]?\([\d\s.,-]*\)\s*)*$/i, preserveAspectRatio: /^(none|x(Min|Mid|Max)Y(Min|Mid|Max)( (meet|slice))?)$/,
  'fill-rule': WORDS('nonzero|evenodd'), 'clip-rule': WORDS('nonzero|evenodd'), 'stroke-linecap': WORDS('round|butt|square'), 'stroke-linejoin': WORDS('round|bevel|miter'),
  'data-theme': /^[a-z\d-]{1,16}$/, 'data-effects': /^[a-z\d-]{1,16}$/, 'data-mode': /^[a-z\d-]{1,16}$/, 'data-motion': /^[a-z\d-]{1,16}$/, 'data-look': /^[a-z\d-]{1,16}$/, 'data-scale': /^[a-z\d.-]{1,16}$/,
};
const fits = (name, value) => value === null || typeof value === 'boolean' || typeof value === 'number' || (typeof value === 'string' && (name === 'class' || (VALUES[name] ?? NUMBER).test(value) && !(name === 'd' && /[a-z]{3}/i.test(value))));
const SHEET = /^(https:\/\/(dev\.)?neon1\.tech|http:\/\/(localhost|127\.0\.0\.1)(:\d+)?)?\/[\w./-]*$/;
// Only the styles that place and color a thing: others can carry a name, an address, or words
const PLACES = /^(-webkit-)?((min-|max-)?(width|height|inline-size|block-size)|inset(-.+)?|top|left|right|bottom|margin(-.+)?|padding(-.+)?|position|display|visibility|opacity|overflow(-.+)?|transform(-origin)?|translate|rotate|scale|flex(-.+)?|order|(row-|column-)?gap|(align|justify|place)-.+|grid-(row|column|template-rows|template-columns)|z-index|color|background(-color)?|border(-.+)?|outline(-.+)?|box-shadow|white-space|text-align|line-height|font-size|font-weight|aspect-ratio|clip-path|pointer-events|transition(-.+)?)$/i;
const plainStyle = (name, value) => PLACES.test(name.trim()) && !/["'\\[]|url\(|image|\/\*/i.test(String(value));
const styleText = text => text.split(';').filter(rule => { const at = rule.indexOf(':'); return at > 0 && plainStyle(rule.slice(0, at), rule.slice(at + 1)); }).join(';');
function shapeAttributes(attributes, tag) {
  for (const [name, value] of Object.entries(attributes)) {
    if (tag === 'link' && attributes.rel === 'stylesheet' && (name === 'rel' || name === 'href')) {
      if (name === 'href') { const at = typeof value === 'string' ? value.split(/[?#]/)[0] : ''; if (SHEET.test(at)) attributes.href = at; else delete attributes.href; }
    } else if (tag === 'use' && /^(xlink:)?href$/.test(name)) { if (!/^#[a-z\d-]{1,32}$/i.test(value)) delete attributes[name]; }
    else if (!LAYOUT.test(name) && !((tag === 'html' || tag === 'body') && ROOT.test(name))) delete attributes[name];
    else if (name === 'style') {
      if (typeof value === 'string') attributes.style = styleText(value);
      else if (value && typeof value === 'object') { for (const [key, set] of Object.entries(value)) if (!plainStyle(key, set)) delete value[key]; }
      else delete attributes.style;
    } else if (!fits(name, value)) delete attributes[name];
  }
}

const only = (from, keep) => { for (const key of Object.keys(from)) if (!keep.includes(key)) delete from[key]; };
const NODE = ['id', 'type', 'name', 'tagName', 'attributes', 'childNodes', 'isSVG', 'needBlock', 'rootId', 'isShadowHost', 'isShadow', 'isStyle', 'textContent', 'compatMode'];
const isObject = value => !!value && typeof value === 'object' && !Array.isArray(value);
const list = value => Array.isArray(value) ? value.filter(isObject) : [];
function shapeNode(node) {
  only(node, NODE);
  for (const key of ['id', 'type', 'rootId']) if (key in node && !Number.isFinite(node[key])) delete node[key];
  for (const key of ['isSVG', 'needBlock', 'isShadowHost', 'isShadow', 'isStyle']) if (key in node) node[key] = node[key] === true;
  if ('name' in node) node.name = 'html';
  if ('compatMode' in node && !/^(BackCompat|CSS1Compat)$/.test(node.compatMode)) delete node.compatMode;
  if ('tagName' in node && !/^[a-z][a-z\d-]{0,30}$/i.test(node.tagName)) node.tagName = 'div';
  if (isObject(node.attributes)) shapeAttributes(node.attributes, node.tagName?.toLowerCase());
  else if ('attributes' in node) node.attributes = {};
  // Every text is a client's. The product's own styles come from its linked files
  if (typeof node.textContent === 'string') node.textContent = node.isStyle ? '' : hide(node.textContent);
  else delete node.textContent;
  if ('childNodes' in node) for (const child of node.childNodes = list(node.childNodes)) { if (node.tagName?.toLowerCase() === 'style') child.isStyle = true; shapeNode(child); }
}

// Numbers under the names rrweb gives them, and nothing that could be a word
const NAMES = new Set('source type positions x y id timeOffset pointerType width height top left isChecked userTriggered parentId nextId previousId'.split(' '));
function numbers(value) {
  if (Array.isArray(value)) return value.map(numbers).filter(item => item !== undefined);
  if (value && typeof value === 'object') return Object.fromEntries(Object.entries(value).filter(([key]) => NAMES.has(key)).map(([key, item]) => [key, numbers(item)]).filter(([, item]) => item !== undefined));
  return typeof value === 'number' || typeof value === 'boolean' ? value : undefined;
}

// One rrweb event, stripped in place. False for a kind that isn't known to be free of words, which is then left out
export function shapeRecorded(event) {
  try { return strip(event); } catch { return false; }   // a shape nobody's recorder makes
}
function strip(event) {
  if (!event || typeof event !== 'object') return false;
  only(event, ['type', 'data', 'timestamp', 'delay']);
  if (!Number.isFinite(event.timestamp)) delete event.timestamp;
  if (!Number.isFinite(event.delay)) delete event.delay;
  const { type, data } = event;
  if (type === 0 || type === 1) { event.data = {}; return true; }
  if (!data || typeof data !== 'object') return false;
  if (type === 2) { if (!isObject(data.node)) return false; only(data, ['node', 'initialOffset']); shapeNode(data.node); if (data.initialOffset) data.initialOffset = numbers(data.initialOffset); return true; }
  if (type === 4) {
    // The host stays, since styles are loaded from it when a recording is watched
    const at = /^https?:\/\/((dev\.)?neon1\.tech|localhost|127\.0\.0\.1)(:\d+)?(?=\/|$)/.exec(data.href)?.[0] ?? '';
    event.data = { ...numbers({ width: data.width, height: data.height }), href: at + (inPortal(data.href) ? shapePath(String(data.href)) : '/1NEON') };
    return true;
  }
  if (type !== 3) return false;
  if (data.source === 0) {
    only(data, ['source', 'adds', 'removes', 'texts', 'attributes']);
    data.adds = list(data.adds).filter(add => isObject(add.node)).map(add => ({ ...numbers(add), nextId: Number.isFinite(add.nextId) ? add.nextId : null, node: add.node }));
    for (const add of data.adds) shapeNode(add.node);
    data.removes = list(data.removes).map(numbers);
    data.texts = list(data.texts).map(({ id, value }) => ({ ...numbers({ id }), value: typeof value === 'string' ? hide(value) : null }));
    data.attributes = list(data.attributes).filter(change => isObject(change.attributes)).map(({ id, attributes }) => ({ ...numbers({ id }), attributes }));
    for (const change of data.attributes) shapeAttributes(change.attributes);
    return true;
  }
  if (data.source === 5) { event.data = { ...numbers(data), text: typeof data.text === 'string' ? hide(data.text) : '' }; return true; }
  // Pointer, presses, scrolling, window size, and touch carry numbers only
  if (![1, 2, 3, 4, 6, 12].includes(data.source)) return false;
  event.data = numbers(data);
  return true;
}
