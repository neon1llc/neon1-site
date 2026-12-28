// scripts/theme.test.cjs - Preference regressions against the real pre-paint script, without a browser.

const { test } = require('node:test');
const assert = require('node:assert/strict');
const { readFileSync } = require('node:fs');
const vm = require('node:vm');
const source = readFileSync(process.env.THEME_SCRIPT || 'src/app/public/js/theme.js', 'utf8');

// The minimal DOM exposes the switches and pending transitions, while storage survives a simulated reload
// A page with nothing stored opens in Sentinel; the checks that follow the Matrix family start from a stored Matrix choice
function page(values = {}, options = {}) {
  const storage = new Map(Object.entries(options.fresh || options.blocked ? values : { 'neon1.style': 'matrix', ...values })), listeners = {}, pending = [];
  // A stand-in button that records attributes and its listener
  const button = () => ({ attrs: {}, setAttribute(k, v) { this.attrs[k] = v; }, addEventListener(k, fn) { this[k] = fn; } });
  const mode = button();
  // The settings dialog's theme choice: it writes the shared record, then announces it with n1:prefs, as <n1-settings> does
  const family = { click() {
    const next = storage.get('neon1.style') === 'matrix' ? 'sentinel' : 'matrix';
    const m = storage.get('neon1.mode') || (last.theme === 'matrix' ? 'dark' : 'light');
    document.cookie = `n1_look=${next}.${m}.100.f; Path=/`;
    storage.set('neon1.prefs', JSON.stringify({ theme: next, mode: m, scale: 100, motion: 'full' })); storage.set('neon1.style', next);
    (bus['n1:prefs'] || []).forEach((fn) => fn({ type: 'n1:prefs' })); if (listeners['n1:prefs']) listeners['n1:prefs']({ type: 'n1:prefs' });
  } };
  const looks = [];
  const bus = {};
  const links = [];
  // What is on screen now, from the n1:theme event the script announces after each paint
  const last = {};
  (bus['n1:theme'] ||= []).push((e) => Object.assign(last, e.detail));
  const attrs = new Map();
  const root = { dataset: { ...options.dataset }, classList: { add() {}, remove() {} }, setAttribute: (k, v) => attrs.set(k, String(v)), removeAttribute: (k) => attrs.delete(k), getAttribute: (k) => attrs.get(k) ?? null, hasAttribute: (k) => attrs.has(k) };
  const document = { cookie: options.cookie || '', documentElement: root, readyState: 'complete', querySelector: () => null,
    querySelectorAll: (s) => s === '.theme-sw' || s.includes(':not') ? [mode] : s === '[data-look]' ? looks : [],
    getElementById: () => null, dispatchEvent(e) { (bus[e.type] || []).forEach((fn) => fn(e)); }, createElement: () => ({}), visibilityState: 'visible',
    addEventListener: (k, fn) => { listeners['doc:' + k] = fn; (bus[k] ||= []).push(fn); },
    head: options.dataset ? { appendChild: (link) => links.push(link) } : undefined };
  // A browser with script-built stylesheets: the page's adopted sheets, and the sheet class that fills them
  if (options.adopt) document.adoptedStyleSheets = [];
  document.referrer = options.referrer || '';
  if (options.transition) document.startViewTransition = (fn) => { pending.push(fn); return { finished: Promise.resolve() }; };
  vm.runInNewContext(source, { document, localStorage: {
    get length() { return storage.size; },
    key(i) { return [...storage.keys()][i] ?? null; },
    getItem(k) { if (options.blocked) throw Error('blocked'); return storage.get(k) ?? null; },
    setItem(k, v) { if (options.blocked || options.readOnly) throw Error('blocked'); storage.set(k, v); },
    removeItem(k) { storage.delete(k); },
  }, matchMedia: (q) => ({ matches: q.includes('reduced') ? !options.transition : !!options.deviceDark }),
    addEventListener: (k, fn) => { listeners[k] = fn; }, window: {}, URL, location: { origin: 'https://neon1.test' },
    CSSStyleSheet: options.adopt ? function () { this.replaceSync = (css) => { this.css = css; }; } : undefined,
    CustomEvent: function (type, init) { this.type = type; this.detail = init && init.detail; },
    MutationObserver: function () { this.observe = () => {}; this.disconnect = () => {}; },
    setTimeout: () => 0, clearTimeout() {}, getComputedStyle: () => ({ getPropertyValue: () => '' }),
  });
  return { shown: () => last, root, storage, mode, family, looks, listeners, document, pending, links, adopted: () => document.adoptedStyleSheets };
}

// Each family switch preserves the mode, even when the old per-family choices disagree
for (const dark of [false, true]) test(`family round trip preserves ${dark ? 'dark' : 'light'}`, () => {
  const p = page({ 'neon1.theme': dark ? 'matrix' : 'awake', 'neon1.theme.business': dark ? 'alert' : 'lamp' }, { deviceDark: !dark });
  p.family.click();
  assert.equal(p.shown().theme, dark ? 'matrix' : 'awake');
  p.family.click();
  assert.equal(p.shown().theme, dark ? 'matrix' : 'awake');
  p.mode.click();
  assert.equal(p.shown().theme, dark ? 'awake' : 'matrix');
});

test('legacy sentinel choice migrates and both mode tooltips stay literal', () => {
  const p = page({ 'neon1.style': 'business', 'neon1.theme.business': 'lamp' });
  assert.equal(p.shown().look, 'desert-of-the-real');
  assert.equal(p.storage.get('neon1.mode'), 'dark');
  assert.equal(p.mode.title, 'light or dark');
  p.mode.click();
  assert.equal(p.shown().look, 'providence');
});

test('a first visit opens in Sentinel, light', () => {
  const p = page({}, { fresh: true });
  assert.equal(p.shown().look, 'providence');
  assert.equal(p.shown().style, 'sentinel');
});

test('blocked storage still permits both switches on this page', () => {
  const p = page({}, { blocked: true });
  p.mode.click(); p.family.click();
  assert.equal(p.shown().look, 'plugged');
  p.mode.click();
  assert.equal(p.shown().look, 'awake');
});

test('a stale dawn callback cannot reverse a rapid second mode toggle', () => {
  const p = page({ 'neon1.mode': 'dark' }, { transition: true });
  p.mode.click(); p.mode.click();
  p.pending.forEach((fn) => fn());
  assert.equal(p.shown().look, 'plugged');
});

test('other tabs and Back restore both axes', () => {
  const p = page();
  put(p, 'neon1.prefs', { theme: 'matrix', mode: 'dark' }); p.listeners.storage({ key: 'neon1.prefs' });
  assert.equal(p.shown().look, 'plugged');
  put(p, 'neon1.prefs', { theme: 'sentinel', mode: 'dark' }); p.listeners.pageshow({ persisted: true });
  assert.equal(p.shown().look, 'desert-of-the-real');
});

test('readable storage with rejected writes retains the current page choice', () => {
  const p = page({ 'neon1.mode': 'light' }, { readOnly: true });
  p.mode.click();
  assert.equal(p.shown().look, 'plugged');
  p.mode.click();
  assert.equal(p.shown().look, 'awake');
});

// The landing's Matrix-only hints (rain and rabbit modules, the Matrix font) are added only for a Matrix visitor
const hints = { matrixPreload: '/shared/rain.js /js/white-rabbit.js', matrixFont: '/fonts/mono.woff2' };
test('Sentinel adds no preload hints, and Matrix adds the module and font hints', () => {
  assert.equal(page({}, { fresh: true, dataset: hints }).links.length, 0);
  const matrix = page({ 'neon1.style': 'matrix' }, { dataset: hints }).links;
  assert.deepEqual(matrix.map((l) => [l.rel, l.href]), [['modulepreload', '/shared/rain.js'], ['modulepreload', '/js/white-rabbit.js'], ['preload', '/fonts/mono.woff2']]);
  assert.equal(matrix[2].as, 'font');
});

// ---- Rapid and interleaved switches: the page always ends on the newest saved choice ----
// The pending list is the dawn's view-transition callbacks, which a browser runs a frame or more after the click
const lookOf = (family, dark) => family === 'sentinel' ? (dark ? 'desert-of-the-real' : 'providence') : (dark ? 'plugged' : 'awake');
for (const family of ['matrix', 'sentinel']) for (const dark of [true, false]) for (const order of ['forward', 'reverse', 'each']) {
  const runs = [];
  // Every sequence of up to four mode and family switches
  const build = (prefix) => { if (prefix.length) runs.push(prefix); if (prefix.length < 4) for (const op of ['mode', 'family']) build([...prefix, op]); };
  build([]);
  test(`rapid switches from ${family} ${dark ? 'dark' : 'light'} end on the newest choice (callbacks ${order})`, () => {
    for (const run of runs) {
      const p = page({ 'neon1.style': family, 'neon1.mode': dark ? 'dark' : 'light' }, { transition: true });
      let f = family, d = dark;
      for (const op of run) {
        if (op === 'mode') { d = !d; p.mode.click(); } else { f = f === 'matrix' ? 'sentinel' : 'matrix'; p.family.click(); }
        if (order === 'each') p.pending.splice(0).forEach((fn) => fn());
      }
      const fns = p.pending.splice(0);
      (order === 'reverse' ? fns.reverse() : fns).forEach((fn) => fn());
      assert.equal(p.shown().look, lookOf(f, d), run.join());
      assert.equal(p.storage.get('neon1.mode'), d ? 'dark' : 'light', run.join());
      assert.equal(p.storage.get('neon1.style'), f, run.join());
    }
  });
}

test('another tab changing the choice while a dawn is waiting is not painted over by it', () => {
  const p = page({ 'neon1.mode': 'dark' }, { transition: true });
  p.mode.click();                                   // dark to light: the dawn waits
  put(p, 'neon1.prefs', { theme: 'matrix', mode: 'dark' }); p.listeners.storage({ key: 'neon1.prefs' });
  p.pending.splice(0).forEach((fn) => fn());
  assert.equal(p.shown().look, 'plugged');
});

test('the family switch flips the saved family even while a dawn has not painted yet', () => {
  const p = page({ 'neon1.mode': 'dark' }, { transition: true });
  p.mode.click();                                   // dark to light: painted state is still plugged
  p.family.click();                                 // matrix to sentinel, from the saved family
  p.pending.splice(0).forEach((fn) => fn());
  assert.equal(p.shown().look, 'providence');
  assert.equal(p.storage.get('neon1.style'), 'sentinel');
  assert.equal(p.storage.get('neon1.mode'), 'light');
});

test('a tab brought forward catches up with a change it slept through', () => {
  const p = page();
  put(p, 'neon1.prefs', { theme: 'matrix', mode: 'dark' });
  p.listeners['doc:visibilitychange']();
  assert.equal(p.shown().look, 'plugged');
});

// ---- The settings dialog's record: pairs, size, motion, system mode, and "use here only" ----
const announce = (p) => p.listeners['n1:prefs']({ type: 'n1:prefs' });
// Another page's change to the record, as this page would find it: the cookie is the other page's to set, and a test document has none to read
const put = (p, key, rec) => { p.document.cookie = ''; p.storage.set(key, JSON.stringify(rec)); };
test('a pair chosen in the dialog sets the sentinel structure, the pair, the size and motion', () => {
  const p = page({}, { fresh: true });
  put(p, 'neon1.prefs', { theme: 'harbor', mode: 'dark', scale: 112, content: 140, motion: 'reduced' });
  announce(p);
  assert.equal(p.shown().style, 'sentinel');
  assert.equal(p.shown().look, 'desert-of-the-real');
  assert.equal(p.root.getAttribute('data-pair'), 'harbor');
  assert.equal(p.root.getAttribute('data-pair-mode'), 'dark');
  assert.equal(p.root.dataset.ctlScale, '110');
  assert.equal(p.root.dataset.contentScale, '140');
  assert.equal(p.root.dataset.motion, 'off');
  assert.equal(p.root.dataset.rule, 'blend');
  assert.equal(p.root.dataset.effects, undefined);
  put(p, 'neon1.prefs', { theme: 'matrix', mode: 'light' });
  announce(p);
  assert.equal(p.root.getAttribute('data-pair'), 'matrix');
  assert.equal(p.root.dataset.effects, 'matrix');
  assert.equal(p.root.dataset.rule, undefined);
  assert.equal(p.shown().look, 'awake');
  assert.equal(p.root.dataset.motion, undefined);
});

test('system mode follows the device, and the bar switch then sets the opposite of what shows', () => {
  const p = page({}, { fresh: true, deviceDark: true });
  put(p, 'neon1.prefs', { theme: 'sentinel', mode: 'system' });
  announce(p);
  assert.equal(p.shown().look, 'desert-of-the-real');
  p.mode.click();
  assert.equal(JSON.parse(p.storage.get('neon1.prefs')).mode, 'light');
  assert.equal(p.shown().look, 'providence');
});

test('a record of this product alone wins over the shared one, and a switch then writes it, not the shared record', () => {
  const p = page({}, { fresh: true });
  p.storage.set('neon1.prefs', JSON.stringify({ theme: 'harbor', mode: 'light' }));
  put(p, 'neon1.prefs.site', { theme: 'ember', mode: 'dark' });
  announce(p);
  assert.equal(p.root.getAttribute('data-pair'), 'ember');
  p.mode.click();
  assert.equal(JSON.parse(p.storage.get('neon1.prefs.site')).mode, 'light');
  assert.equal(JSON.parse(p.storage.get('neon1.prefs')).theme, 'harbor');
  p.storage.delete('neon1.prefs.site');
  announce(p);
  assert.equal(p.root.getAttribute('data-pair'), 'harbor');
});

// ---- The fade between pages follows the family chosen in this page, not the one it loaded with (audit F-24) ----
const fading = (p) => p.adopted().filter((s) => /view-transition/.test(s.css)).length;
test('a page that loaded in Sentinel starts fading once Matrix is chosen in it, and stops when Sentinel returns', () => {
  const p = page({}, { fresh: true, adopt: true });
  assert.equal(fading(p), 0);
  p.family.click();                                    // sentinel to matrix
  assert.equal(p.shown().style, 'matrix');
  assert.equal(fading(p), 1);
  p.mode.click(); p.pending.splice(0).forEach((fn) => fn());
  assert.equal(fading(p), 1);                          // a mode change does not add another
  p.family.click();                                    // matrix to sentinel
  assert.equal(fading(p), 0);
});

test('a Matrix page entered from another neon1 page fades at once, and the family switch turns it off and on', () => {
  const p = page({ 'neon1.style': 'matrix' }, { adopt: true, referrer: 'https://neon1.test/blog/' });
  assert.equal(fading(p), 1);
  p.family.click();                                    // sentinel
  assert.equal(fading(p), 0);
  p.family.click();                                    // matrix
  assert.equal(fading(p), 1);
});

test('a Sentinel page entered from another neon1 page never fades', () => {
  const p = page({}, { fresh: true, adopt: true, referrer: 'https://neon1.test/' });
  assert.equal(fading(p), 0);
});

// ---- Paper is light whatever is chosen, and the choice survives it ----
test('printing shows the light side without effects, then the chosen look again', () => {
  const p = page({ 'neon1.theme': 'matrix' });
  const saved = JSON.stringify([...p.storage]);
  const look = () => [p.root.getAttribute('data-pair'), p.root.getAttribute('data-pair-mode'), p.root.dataset.effects];
  const before = look();
  assert.deepEqual(before, ['matrix', 'dark', 'matrix']);
  p.listeners.beforeprint();
  assert.deepEqual(look(), ['matrix', 'light', undefined]);
  p.listeners.afterprint();
  assert.deepEqual(look(), before);
  assert.equal(JSON.stringify([...p.storage]), saved);
});

test('preferences off removes stale display values on every neon1 host load', () => {
  const p = page({ 'neon1.prefs': JSON.stringify({ theme: 'ember', mode: 'dark' }), 'work-layout:main': 'wide', '1neon.projects.view': 'cards', 'neon1.visitor': 'kept' }, { fresh: true, cookie: 'n1_keep=p' });
  assert.equal(p.storage.has('neon1.prefs'), false);
  assert.equal(p.storage.has('work-layout:main'), false);
  assert.equal(p.storage.has('1neon.projects.view'), false);
  assert.equal(p.storage.get('neon1.visitor'), 'kept');
});
