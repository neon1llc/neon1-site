// js/pill-mark.js - The wordmark's move between the two looks (js/pill.js). Each letter goes in a straight line from where one look sets it to where the
// other does, and its size, outline, color, and glow are the same weighted mix of the two at every moment, on the page's own cross-fade clock.
// It is drawn on a small canvas over the page while the real wordmark waits hidden, and it starts and ends exactly on it

// "n", "e", "o" and "1" in both faces, at the wordmark's own weights, as paired points, in thousandths of an em: Figtree x, y, then JetBrains Mono x, y (written by scripts/pill_glyphs.py)
const LETTERS = {"n":[[65,0,88,0,65,-500,88,-550,159,-500,186,-550,162,-441,186,-445,162,-441,209,-445,163,-428,186,-422,172,-442,191,-463,179,-450,203,-495,200,-472,224,-522,216,-484,242,-536,243,-498,262,-547,262,-505,284,-554,292,-511,306,-558,343,-511,352,-559,373,-506,386,-554,393,-500,408,-547,421,-487,429,-537,438,-476,448,-524,460,-455,472,-500,482,-421,491,-471,494,-393,504,-439,502,-363,511,-406,506,-333,514,-371,508,-292,514,-326,509,-7,514,0,509,0,506,0,409,0,415,0,409,-271,415,-299,405,-312,415,-356,399,-342,412,-390,387,-370,400,-423,368,-394,379,-449,342,-409,349,-467,323,-415,338,-470,292,-419,304,-474,252,-414,270,-471,233,-407,248,-463,216,-396,229,-451,195,-374,206,-426,180,-347,192,-394,171,-318,187,-360,165,-278,187,-314,165,0,187,0]],"e":[[277,12,291,10,223,5,245,5,197,-3,218,-2,171,-14,192,-12,140,-33,168,-26,118,-50,146,-43,88,-84,116,-78,64,-123,95,-119,48,-166,84,-164,39,-211,81,-210,37,-266,81,-293,44,-321,82,-367,55,-356,89,-413,75,-397,106,-456,103,-434,132,-493,122,-453,152,-513,144,-470,167,-524,168,-484,191,-537,193,-495,217,-548,246,-509,271,-559,301,-512,318,-560,328,-509,345,-557,355,-503,372,-551,397,-485,415,-534,435,-458,446,-514,454,-439,467,-495,471,-417,484,-473,493,-377,505,-432,509,-334,516,-387,519,-280,519,-323,522,-228,519,-251,139,-228,183,-251,140,-222,178,-251,142,-204,178,-192,149,-178,181,-164,160,-153,188,-138,176,-130,202,-114,189,-117,215,-100,210,-100,229,-89,227,-92,246,-81,253,-83,264,-76,280,-78,291,-72,316,-79,328,-73,343,-85,355,-79,368,-96,381,-90,391,-112,396,-101,409,-132,412,-123,420,-147,418,-142,426,-158,426,-142,507,-122,516,-142,513,-119,514,-130,499,-94,502,-95,482,-72,488,-71,463,-52,470,-50,435,-29,441,-27,403,-11,409,-10,359,4,374,2,323,10,337,8],[148,-306,181,-322,409,-306,430,-322,414,-306,426,-318,414,-311,422,-314,410,-334,422,-356,402,-356,419,-387,389,-377,410,-416,375,-392,397,-438,356,-406,379,-456,338,-416,360,-468,311,-423,333,-476,283,-426,305,-479,253,-422,271,-477,228,-414,244,-469,208,-404,222,-457,189,-391,204,-439,171,-372,190,-415,159,-353,181,-385,150,-331,178,-355,146,-306,178,-322]],"o":[[285,12,294,8,229,5,243,3,205,-1,224,-1,176,-13,194,-12,148,-28,171,-24,128,-43,151,-39,93,-79,120,-72,69,-116,98,-111,51,-156,86,-154,40,-205,81,-205,37,-255,81,-281,41,-305,81,-352,54,-354,87,-403,73,-394,101,-445,99,-429,124,-483,116,-447,141,-502,136,-463,161,-519,162,-481,183,-532,185,-492,206,-543,208,-500,224,-549,239,-508,255,-555,295,-512,306,-558,351,-506,357,-553,382,-497,382,-547,405,-487,406,-538,432,-472,429,-526,453,-457,449,-511,488,-421,480,-478,512,-385,502,-439,529,-344,515,-396,541,-295,519,-345,544,-245,519,-269,539,-195,519,-198,526,-146,513,-147,504,-101,496,-99,477,-66,472,-62,460,-48,454,-43,440,-33,434,-28,413,-16,412,-15,390,-6,388,-5,342,8,345,5],[296,-80,304,-79,331,-84,333,-82,360,-96,360,-91,392,-119,387,-110,412,-143,405,-133,426,-167,415,-160,436,-197,419,-192,441,-228,420,-238,442,-259,420,-287,439,-290,420,-341,431,-321,418,-374,419,-346,411,-402,406,-365,401,-424,387,-385,381,-446,354,-407,353,-462,320,-418,325,-469,285,-420,296,-471,250,-416,267,-468,221,-404,240,-459,189,-381,213,-440,168,-357,196,-417,155,-333,185,-390,144,-304,181,-358,139,-273,180,-312,138,-241,180,-263,141,-210,180,-209,150,-179,182,-176,162,-155,189,-148,175,-135,200,-126,194,-115,219,-105,227,-94,247,-88,260,-83,275,-81]],"1":[[195,0,106,0,195,-8,84,0,195,-83,84,-110,195,-210,274,-110,195,-528,274,-609,191,-526,274,-619,152,-503,220,-578,118,-488,175,-545,81,-480,122,-505,51,-479,83,-477,47,-479,83,-484,47,-595,83,-609,47,-603,90,-614,76,-606,126,-639,104,-617,162,-665,142,-641,216,-704,177,-669,251,-730,210,-700,318,-730,326,-700,399,-730,326,-253,399,-110,326,-147,552,-110,326,0,552,0]]};
const WORD = "neon1";
const mix = (a, b, p) => a + (b - a) * p;

// A computed color as red, green, blue (0 to 255) and alpha
const rgba = (text) => {
  const n = (text.match(/-?[\d.]+(?:e-?\d+)?/g) || []).map(Number), k = text.startsWith("color(") ? 255 : 1;
  return [n[0] * k, n[1] * k, n[2] * k, n[3] ?? 1];
};
const mixed = (a, b, p) => a.map((v, i) => mix(v, b[i], p));
const css = ([r, g, b, a]) => `rgb(${r.toFixed(1)} ${g.toFixed(1)} ${b.toFixed(1)} / ${a.toFixed(4)})`;
// A computed text-shadow as its layers: color, then x, y, and blur in pixels
const glows = (text) => (text === "none" ? [] : text.split(/,(?![^(]*\))/).map((s) => {
  const color = /[a-z]+\([^)]*\)/.exec(s)[0], [x, y, blur] = s.replace(color, "").match(/-?[\d.]+/g).map(Number);
  return { color: rgba(color), x, y, blur };
}));

export const mark = (brand) => {
  if (brand?.textContent !== WORD) return null;
  const canvas = document.createElement("canvas"), g = canvas.getContext("2d");
  if (!g) return null;
  canvas.className = "pill-mark"; canvas.setAttribute("aria-hidden", "true");

  // Where an element's line of text stands: the foot of an empty box set on it, taken away at once
  const baseline = (el) => { const foot = document.createElement("i"); foot.style.cssText = "display:inline-block;width:0;height:0"; el.append(foot); const y = foot.getBoundingClientRect().bottom; foot.remove(); return y; };
  // How the page sets each letter now: its origin on the baseline, its size, color, and glow (the "1" may be set apart from "neon"), and which face it is in
  const read = () => {
    if (brand.textContent !== WORD) return null;
    const px = devicePixelRatio || 1, whole = (v) => Math.round(v * px) / px; // a line of text sits on whole pixels
    const out = [], walk = document.createTreeWalker(brand, NodeFilter.SHOW_TEXT), range = document.createRange();
    for (let node = walk.nextNode(); node; node = walk.nextNode()) {
      const st = getComputedStyle(node.parentElement), named = `${st.fontWeight} ${st.fontSize} ${st.fontFamily.split(",")[0]}`;
      if (!document.fonts.check(named, WORD)) return null; // the named face only: its stand-in never loads
      const base = whole(baseline(node.parentElement)), look = { size: parseFloat(st.fontSize), color: rgba(st.color), glow: glows(st.textShadow), face: st.fontFamily.includes("JetBrains") ? 1 : 0 };
      for (let i = 0; i < node.length; i++) {
        range.setStart(node, i); range.setEnd(node, i + 1);
        const r = range.getBoundingClientRect(); out.push({ x: r.left, y: base, ...look });
      }
    }
    return out;
  };

  const from = read();
  let to = from, aimed = null, left = 0, top = 0, dpr = 1, wide = 0;
  if (!from) return null;
  // The canvas covers the whole way, with room for the glow
  const fit = () => {
    const room = 48, all = [...from, ...to], xs = all.map((q) => q.x), ys = all.map((q) => q.y), em = Math.max(...all.map((q) => q.size));
    dpr = devicePixelRatio || 1; left = Math.floor(Math.min(...xs) - room); top = Math.floor(Math.min(...ys) - em - room);
    const w = Math.ceil(Math.max(...xs) + em + room) - left, h = Math.ceil(Math.max(...ys) + room) - top;
    canvas.width = wide = Math.round(w * dpr); canvas.height = Math.round(h * dpr);
    Object.assign(canvas.style, { left: left + "px", top: top + "px", width: w + "px", height: h + "px" });
  };

  const none = (o) => ({ ...o, color: [...o.color.slice(0, 3), 0], blur: 0 }); // a look without a glow counts as the other's with no reach and no strength
  // The real wordmark can still shift while it waits (the box under the line opens and the block centers again), so the end of the way follows it
  const place = () => { const r = brand.getBoundingClientRect(); return [r.left, r.top]; };
  const draw = (p) => {
    const [ox, oy] = aimed ? place().map((v, i) => v - aimed[i]) : [0, 0];
    const paths = [...WORD].map((ch, i) => {
      const a = from[i], b = to[i], x = mix(a.x, b.x + ox, p) - left, y = mix(a.y, b.y + oy, p) - top, size = mix(a.size, b.size, p) / 1000, face = mix(a.face, b.face, p), path = new Path2D();
      for (const ring of LETTERS[ch]) {
        for (let k = 0; k < ring.length; k += 4) path[k ? "lineTo" : "moveTo"](x + mix(ring[k], ring[k + 2], face) * size, y + mix(ring[k + 1], ring[k + 3], face) * size);
        path.closePath();
      }
      return path;
    });
    g.setTransform(1, 0, 0, 1, 0, 0); g.clearRect(0, 0, canvas.width, canvas.height);
    // Letters of one look are painted together, as the page paints a run of text: the glow alone first (the letters are drawn off the canvas's side and only their shadows land on it), then the letters
    for (let i = 0; i < WORD.length;) {
      const a = from[i], b = to[i], run = new Path2D();
      const same = (q, r) => q.size === r.size && String(q.color) === String(r.color);
      for (; i < WORD.length && same(from[i], a) && same(to[i], b); i++) run.addPath(paths[i]);
      g.setTransform(dpr, 0, 0, dpr, -wide, 0); g.fillStyle = "#000";
      for (let n = Math.max(a.glow.length, b.glow.length) - 1; n >= 0; n--) {
        const u = a.glow[n] ?? none(b.glow[n]), v = b.glow[n] ?? none(a.glow[n]);
        g.shadowColor = css(mixed(u.color, v.color, p)); g.shadowBlur = mix(u.blur, v.blur, p) * dpr;
        g.shadowOffsetX = wide + mix(u.x, v.x, p) * dpr; g.shadowOffsetY = mix(u.y, v.y, p) * dpr;
        g.fill(run);
      }
      g.shadowColor = "transparent"; g.shadowBlur = g.shadowOffsetX = g.shadowOffsetY = 0;
      g.setTransform(dpr, 0, 0, dpr, 0, 0); g.fillStyle = css(mixed(a.color, b.color, p)); g.fill(run);
    }
  };

  const root = document.documentElement;
  fit(); draw(0); document.body.append(canvas); root.classList.add("pill-moving"); // hides the real wordmark (css/pill.css)
  return {
    // Once the page wears the new look: where the wordmark goes. Without a place to go (its font never came) the canvas leaves and the page's fade carries it
    aim: () => { const next = read(); if (!next) { end(); return; } to = next; aimed = place(); fit(); draw(0); },
    draw, end,
  };
  function end() { canvas.remove(); root.classList.remove("pill-moving"); }
};
