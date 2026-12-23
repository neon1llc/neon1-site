// js/pill-waves.js - The pill's waves (js/pill.js): a displacement filter bends the page's cross-fade into concentric rings that run out from the middle
// of the screen, their wavelength growing as they travel. Safari's engine applies an SVG filter to a view transition's snapshots; Chrome and Firefox
// ignore a filter by reference there, so only Safari loads this and the rest get the cross-fade alone (css/pill.css)

const MAP = { size: 256, rings: 6.5, chirp: 3.2 };   // the map's pixels, how many rings it holds, how fast their wavelength grows outward
const RUN = { from: .08, to: 2.1, steep: .04 };       // the map's half-width in halves of the screen's diagonal at start and end; the push at its rim, as a share of that half-width
const GOV = { frames: 3, slow: 45, stall: 250, key: "neon1.pill.waves" };   // after this many bent frames, a median above this many ms (or the second one alone, past the stall) means the screen can't bend the page at speed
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

// A screen that can't bend the page at speed gets the cross-fade alone, which the compositor runs at the display's rate: judged from the first bent frames,
// remembered for the visit, so only the first switch ever stutters, and for less than a second
export const capable = () => { try { return sessionStorage.getItem(GOV.key) !== "slow"; } catch { return true; } };
const judge = (times) => { const m = [...times].sort((a, b) => a - b)[times.length >> 1]; if (m > GOV.slow || times[1] > GOV.stall) { try { sessionStorage.setItem(GOV.key, "slow"); } catch { /* storage off */ } return true; } return false; };

// The filter the CSS names (--pill-f on the root): the map spreads out from the middle of the screen as time runs, and its push rises to a peak and falls
export const waves = (root, ms) => {
  const NS = "http://www.w3.org/2000/svg", W = innerWidth, H = innerHeight, reach = Math.hypot(W, H) / 2;
  const svg = document.createElementNS(NS, "svg"); svg.setAttribute("width", "0"); svg.setAttribute("height", "0"); svg.setAttribute("aria-hidden", "true"); svg.style.position = "absolute";
  // Two copies of the filter, used by turns: Safari 18 doesn't redraw a transition's snapshot when the filter it names is edited in place, but does when the CSS names another one.
  // Outside the map's rim the map is flat grey (no push), not clear, which would read as a push of half the strength
  const one = (id) => `<filter id="${id}" filterUnits="userSpaceOnUse" x="0" y="0" width="${W}" height="${H}" color-interpolation-filters="sRGB"><feFlood flood-color="rgb(128 128 128)" result="g"/><feImage href="${waveMap()}" preserveAspectRatio="none" x="0" y="0" width="1" height="1" result="i"/><feMerge result="m"><feMergeNode in="g"/><feMergeNode in="i"/></feMerge><feDisplacementMap in="SourceGraphic" in2="m" scale="0" xChannelSelector="R" yChannelSelector="G" result="d"/><feComposite in="d" in2="SourceGraphic" operator="over"/></filter>`;
  svg.innerHTML = one("pillWaveA") + one("pillWaveB");
  document.body.append(svg);
  const pair = ["A", "B"].map((k) => { const f = svg.querySelector("#pillWave" + k); return { id: "pillWave" + k, map: f.querySelector("feImage"), push: f.querySelector("feDisplacementMap") }; });
  let turn = 0;
  const frame = (t) => {
    const e = 1 - Math.pow(1 - t, 2.2), half = (RUN.from + (RUN.to - RUN.from) * e) * reach, env = smooth(0, .1, t) * (1 - smooth(.62, 1, t));
    const { id, map, push } = pair[turn ^= 1];
    map.setAttribute("x", String(W / 2 - half)); map.setAttribute("y", String(H / 2 - half));
    map.setAttribute("width", String(half * 2)); map.setAttribute("height", String(half * 2));
    push.setAttribute("scale", (RUN.steep * half * env * 2).toFixed(1)); // the map spans -1..1 in each channel, and the push is scale/2 at full strength
    root.style.setProperty("--pill-f", env < .01 ? "none" : `url(#${id})`); // where there is no push the compositor alone runs the fade
  };
  frame(0);
  return {
    // Resolves when the run is over, or at once when the first frames show the screen can't keep up (the page then simply finishes its cross-fade)
    run: () => new Promise((done) => {
      const t0 = performance.now(), gaps = []; let prev = t0;
      const tick = (now) => {
        const t = Math.min(1, (now - t0) / ms); gaps.push(now - prev); prev = now;
        if ((gaps.length === GOV.frames + 1 || gaps[2] > GOV.stall) && judge(gaps.slice(1))) { root.style.setProperty("--pill-f", "none"); return done(); }
        frame(t); if (t < 1) requestAnimationFrame(tick); else done();
      };
      requestAnimationFrame(tick);
    }),
    end: () => { svg.remove(); root.style.removeProperty("--pill-f"); },
  };
};
