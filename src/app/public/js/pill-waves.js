// js/pill-waves.js - The pill's waves (js/pill.js): a displacement filter bends the page's cross-fade into concentric rings that run out from the middle
// of the screen, their wavelength growing as they travel. Safari's engine applies the filter to a view transition's snapshots. Chrome's ignores a filter by
// reference there but honors one on what lies behind a pane, so there a clear pane over the page carries it (css/pill.css). Firefox gets the cross-fade alone

const MAP = { size: 256, rings: 6.5, chirp: 3.2 };   // the map's pixels, how many rings it holds, how fast their wavelength grows outward
const RUN = { from: .08, to: 2.1, steep: .04 };       // the map's half-width in halves of the screen's diagonal at start and end; the push at its rim, as a share of that half-width
const smooth = (a, b, x) => { const t = Math.max(0, Math.min(1, (x - a) / (b - a))); return t * t * (3 - 2 * t); };

// A displacement map (red and green carry the push along x and y, 128 is none) of rings round the middle. Their wavelength grows with the distance
// (a logarithmic chirp), and a shell of strength sits around them, so it reads as a train of waves with calm inside and outside. Drawn once; the filter
// scales it out from the screen's middle, which stretches the waves as they travel
let mapURL = "";
export const waveMap = () => {
  if (mapURL) return mapURL;
  const N = MAP.size, c = document.createElement("canvas"); c.width = c.height = N;
  const g = c.getContext("2d"), img = g.createImageData(N, N);
  for (let j = 0; j < N; j++) for (let i = 0; i < N; i++) {
    const x = (i + .5) / N * 2 - 1, y = (j + .5) / N * 2 - 1, r = Math.hypot(x, y), o = (j * N + i) * 4;
    let u = 0, v = 0;
    if (r < 1 && r > 1e-4) {
      const phase = MAP.rings * 2 * Math.PI * Math.log(1 + MAP.chirp * r) / Math.log(1 + MAP.chirp);
      const k = Math.sin(phase) * smooth(0, .16, r) * (1 - smooth(.5, 1, r)) * (1 + MAP.chirp * r) / (1 + MAP.chirp); // the push grows with the wavelength, so the waves stay as steep as they spread
      u = k * x / r; v = k * y / r;
    }
    img.data[o] = 127.5 + 127.5 * u; img.data[o + 1] = 127.5 + 127.5 * v; img.data[o + 2] = 128; img.data[o + 3] = 255;
  }
  g.putImageData(img, 0, 0);
  return (mapURL = c.toDataURL("image/png"));
};

// The filter the CSS names (--pill-f on the root for the snapshots, --pill-g for the pane): the map spreads out from the middle of the screen as time runs, and its push rises to a peak and falls
export const waves = (root, pane) => {
  const name = pane ? "--pill-g" : "--pill-f";
  const NS = "http://www.w3.org/2000/svg", W = innerWidth, H = innerHeight, reach = Math.hypot(W, H) / 2;
  const svg = document.createElementNS(NS, "svg"); svg.setAttribute("width", "0"); svg.setAttribute("height", "0"); svg.setAttribute("aria-hidden", "true"); svg.style.position = "absolute";
  // Two copies of the filter, used by turns: Safari 18 doesn't redraw a transition's snapshot when the filter it names is edited in place, but does when the CSS names another one.
  // Outside the map's rim the map is flat grey (no push), not clear, which would read as a push of half the strength
  const one = (id) => `<filter id="${id}" filterUnits="userSpaceOnUse" x="0" y="0" width="${W}" height="${H}" color-interpolation-filters="sRGB"><feFlood flood-color="rgb(128 128 128)" result="g"/><feImage href="${waveMap()}" preserveAspectRatio="none" x="0" y="0" width="1" height="1" result="i"/><feMerge result="m"><feMergeNode in="g"/><feMergeNode in="i"/></feMerge><feDisplacementMap in="SourceGraphic" in2="m" scale="0" xChannelSelector="R" yChannelSelector="G" result="d"/><feComposite in="d" in2="SourceGraphic" operator="over"/></filter>`;
  svg.innerHTML = one("pillWaveA") + one("pillWaveB");
  document.body.append(svg);
  const glass = pane ? document.createElement("div") : null;
  if (glass) { glass.className = "pill-glass"; document.body.append(glass); }
  const pair = ["A", "B"].map((k) => { const f = svg.querySelector("#pillWave" + k); return { id: "pillWave" + k, map: f.querySelector("feImage"), push: f.querySelector("feDisplacementMap") }; });
  let turn = 0;
  // One moment of the run: t from 0 to 1
  const draw = (t) => {
    const e = 1 - Math.pow(1 - t, 2.2), half = (RUN.from + (RUN.to - RUN.from) * e) * reach, env = smooth(0, .1, t) * (1 - smooth(.62, 1, t));
    const { id, map, push } = pair[turn ^= 1];
    map.setAttribute("x", String(W / 2 - half)); map.setAttribute("y", String(H / 2 - half));
    map.setAttribute("width", String(half * 2)); map.setAttribute("height", String(half * 2));
    push.setAttribute("scale", Math.max(.2, RUN.steep * half * env * 2).toFixed(1)); // the map spans -1..1 in each channel, and the push is scale/2 at full strength; never quite none, so the still first frames already cost what the moving ones will
    root.style.setProperty(name, `url(#${id})`);
  };
  draw(0);
  // rest leaves the pane in place without its filter: a transition is cut off when an element it carries is taken away
  // The wave is spent when it ends, so nothing of it fades after (shared/ui/changes.js)
  return { draw, rest: () => root.style.removeProperty(name), end: () => { for (const part of [svg, glass]) if (part) { part[Symbol.for("n1.leaving")] = true; part.remove(); } root.style.removeProperty(name); } };
};

// A trial of the waves as light and shade (?ripple=rings): the same train of rings drawn once, then only scaled and faded by the browser's own
// animation (css/pill.css), with no filter on the page. It bends nothing, and costs next to nothing per frame
let ringImage = null;
export const ringMap = () => {
  if (ringImage) return ringImage;
  const N = 1024, c = document.createElement("canvas"); c.width = c.height = N;
  const g = c.getContext("2d"), img = g.createImageData(N, N);
  for (let j = 0; j < N; j++) for (let i = 0; i < N; i++) {
    const r = Math.hypot((i + .5) / N * 2 - 1, (j + .5) / N * 2 - 1), o = (j * N + i) * 4;
    if (r >= 1) continue;
    const phase = MAP.rings * 2 * Math.PI * Math.log(1 + MAP.chirp * r) / Math.log(1 + MAP.chirp);
    const k = Math.sin(phase) * smooth(0, .16, r) * (1 - smooth(.5, 1, r));
    img.data[o] = img.data[o + 1] = img.data[o + 2] = k > 0 ? 255 : 0;
    img.data[o + 3] = 255 * Math.abs(k) * (k > 0 ? .2 : .045);
  }
  g.putImageData(img, 0, 0);
  return (ringImage = c);
};
export const rings = () => {
  const c = ringMap();
  const side = Math.hypot(innerWidth, innerHeight); // the ring image's half-width is half the screen's diagonal
  c.className = "pill-rings"; c.setAttribute("aria-hidden", "true");
  c.style.width = c.style.height = side + "px"; c.style.left = (innerWidth - side) / 2 + "px"; c.style.top = (innerHeight - side) / 2 + "px";
  document.body.append(c);
  return { draw: () => {}, rest: () => {}, end: () => { c[Symbol.for("n1.leaving")] = true; c.remove(); } };
};
