// glow-check.mjs - Shadows and glows that something around them cuts off with a straight edge. Runs in a page: page.evaluate(glowClips, ignore).
// Reads box shadows, drop-shadow filters, text shadows, SVG filters, and lights drawn as radial gradients. Not a canvas's own blur.
// line-check.mjs asks it on every screen it measures, so a panel that only opens on a press is looked at too.

/** One row for each kind of glow an ancestor cuts by more than `min` pixels, in line-check's own shape */
export function glowClips(ignore = "", min = 5) {
  const name = (e) => e.tagName.toLowerCase() + (e.id ? '#' + e.id : '') + [...e.classList].slice(0, 3).map((c) => '.' + c).join('');
  const SIDES = { l: 'left', r: 'right', t: 'top', b: 'bottom' };
  const row = (el, clip, cut) => ({ words: (el.innerText || '').trim().slice(0, 40), off: Infinity, what: `a glow cut off square by ${clip} (${Object.entries(cut).map(([k, v]) => `${v}px at the ${SIDES[k]}`).join(', ')})`, path: `${el.parentElement ? name(el.parentElement) + ' > ' : ''}${name(el)}`, why: el.closest('[data-off-line]')?.dataset.offLine });
  const layers = (v) => v.split(/,(?![^(]*\))/);
  const reach = (css, kind) => {
    const out = { l: 0, r: 0, t: 0, b: 0, color: '' };
    const list = kind === 'filter' ? [...css.matchAll(/drop-shadow\(((?:[^()]|\([^()]*\))*)\)/g)].map((m) => m[1]) : layers(css);
    for (const s of list) {
      if (!s || s === 'none' || /inset/.test(s)) continue;
      const color = (s.match(/(rgba?|color|oklab|oklch|hsl)\([^)]*\)|#[0-9a-f]{3,8}/i) || [''])[0];
      const alpha = color.match(/[,/]\s*([\d.]+)\)$/);
      if (/^rgba|\//.test(color) && alpha && +alpha[1] < 0.04) continue;
      const [x = 0, y = 0, blur = 0, spread = 0] = (s.replace(color, '').match(/-?[\d.]+px/g) || []).map(parseFloat);
      const e = spread + blur * (kind === 'box' ? 0.6 : 1);
      const c = { l: e - x, r: e + x, t: e - y, b: e + y };
      for (const k of 'lrtb') if (c[k] > out[k]) { out[k] = c[k]; out.color = color; }
    }
    return out;
  };
  const clips = (a) => {
    const s = getComputedStyle(a);
    return { x: s.overflowX !== 'visible' || /paint|strict|content/.test(s.contain) || s.contentVisibility === 'auto',
      y: s.overflowY !== 'visible' || /paint|strict|content/.test(s.contain) || s.contentVisibility === 'auto' };
  };
  const found = new Map();
  for (const el of document.querySelectorAll('body *')) {
    const s = getComputedStyle(el), r = el.getBoundingClientRect();
    if (ignore && el.closest(ignore)) continue;
    if (r.width < 4 || r.height < 4 || s.visibility !== 'visible' || +s.opacity === 0) continue;
    const parts = [];
    if (s.boxShadow !== 'none') parts.push(reach(s.boxShadow, 'box'));
    if (s.filter.includes('drop-shadow')) parts.push(reach(s.filter, 'filter'));
    if (s.textShadow !== 'none' && [...el.childNodes].some((n) => n.nodeType === 3 && n.textContent.trim())) parts.push(reach(s.textShadow, 'text'));
    const svgFilter = el.ownerSVGElement && (el.getAttribute('filter') || s.filter.startsWith('url('));
    if (svgFilter) parts.push({ l: 8, r: 8, t: 8, b: 8, color: 'svg filter' });
    for (const g of parts) {
      for (let a = el.parentElement; a && a !== document.body && a !== document.documentElement; a = a.parentElement) {
        const c = clips(a);
        if (!c.x && !c.y) continue;
        const q = a.getBoundingClientRect();
        if (r.left < q.left - 1 || r.right > q.right + 1 || r.top < q.top - 1 || r.bottom > q.bottom + 1) break; // the piece itself is scrolled or cut: not a glow problem
        const cut = {};
        if (c.x && q.left > 1) cut.l = g.l - (r.left - q.left);
        if (c.x && q.right < innerWidth - 1) cut.r = g.r - (q.right - r.right);
        if (c.y) cut.t = g.t - (r.top - q.top);
        if (c.y) cut.b = g.b - (q.bottom - r.bottom);
        const bad = Object.entries(cut).filter(([, v]) => v > min);
        if (bad.length) {
          const key = name(el) + ' < ' + name(a);
          found.set(key, row(el, name(a), Object.fromEntries(bad.map(([k, v]) => [k, Math.round(v)]))));
          break;
        }
      }
    }
  }
  // A radial light drawn with its own size, centered inside the box, that reaches past an edge is cut straight there
  for (const el of document.querySelectorAll('body *')) {
    const bg = getComputedStyle(el).backgroundImage, r = el.getBoundingClientRect();
    if (!bg.includes('radial-gradient') || r.width < 40 || r.height < 40) continue;
    for (const m of bg.matchAll(/radial-gradient\(([\d.]+)px ([\d.]+)px at ([\d.]+)% ([\d.]+)%,((?:[^()]|\((?:[^()]|\([^()]*\))*\))*)\)/g)) {
      const [, rx, ry, x, y, stops] = m, stop = [...stops.matchAll(/([\d.]+)%(?=\s*(,|$))/g)].pop();
      const f = stop ? stop[1] / 100 : 1, cut = {};
      if (x > 8 && x < 92) { const a = rx * f - r.width * x / 100, b = rx * f - r.width * (1 - x / 100); if (a > 24) cut.l = Math.round(a); if (b > 24) cut.r = Math.round(b); }
      if (y > 8 && y < 92) { const a = ry * f - r.height * y / 100, b = ry * f - r.height * (1 - y / 100); if (a > 24) cut.t = Math.round(a); if (b > 24) cut.b = Math.round(b); }
      if (Object.keys(cut).length) found.set(name(el) + ' gradient', row(el, 'its own box', cut));
    }
  }
  return [...found.values()];
}
