/* neon1 · board 3 · Powers of ten — theme, scene, menu, sound, zoom navigation */
(() => {
  const root = document.documentElement;
  const RM = matchMedia('(prefers-reduced-motion: reduce)');
  const params = new URLSearchParams(location.search);

  // Theme: explicit URL param > stored choice > system
  let stored = null;
  try { stored = localStorage.getItem('n1-theme'); } catch (e) {}
  const forced = params.get('theme');
  if (forced === 'light' || forced === 'dark') root.dataset.theme = forced;
  else if (stored) root.dataset.theme = stored;
  const isDark = () => root.dataset.theme ? root.dataset.theme === 'dark' : matchMedia('(prefers-color-scheme: dark)').matches;

  // Arrival zoom
  let enter = null;
  try { enter = sessionStorage.getItem('n1-enter'); sessionStorage.removeItem('n1-enter'); } catch (e) {}
  if (enter && !RM.matches) {
    root.classList.add(enter === 'in' ? 'enter-in' : 'enter-out');
    requestAnimationFrame(() => requestAnimationFrame(() => root.classList.remove('enter-in', 'enter-out')));
  }

  /* ---------- Scene ---------- */
  const canvas = document.getElementById('scene');
  const ctx = canvas && canvas.getContext('2d');
  const kind = root.dataset.scene || 'galaxy';
  const quiet = root.dataset.quiet === 'true';
  let W = 0, H = 0, DPR = 1, items = null;

  function rng(seed) { let s = seed >>> 0; return () => { s = (s * 1664525 + 1013904223) >>> 0; return s / 4294967296; }; }

  function resize() {
    if (!canvas) return;
    DPR = Math.min(2, window.devicePixelRatio || 1);
    W = window.innerWidth; H = window.innerHeight;
    canvas.width = W * DPR; canvas.height = H * DPR;
    ctx.setTransform(DPR, 0, 0, DPR, 0, 0);
    items = build();
  }

  function sky(top, mid, bottom) {
    const g = ctx.createLinearGradient(0, 0, 0, H);
    g.addColorStop(0, top); g.addColorStop(.62, mid); g.addColorStop(1, bottom);
    ctx.fillStyle = g; ctx.fillRect(0, 0, W, H);
  }

  function stars(r, n, maxY) {
    const out = [];
    for (let i = 0; i < n; i++) out.push({ x: r() * W, y: r() * H * (maxY || 1), s: r() * 1.3 + .2, p: r() * 6.28, k: .4 + r() * 1.4 });
    return out;
  }
  function drawStars(list, t, alpha) {
    for (const s of list) {
      const a = alpha * (.45 + .55 * Math.sin(t * s.k * .001 + s.p) ** 2);
      ctx.fillStyle = `rgba(235,240,255,${a})`;
      ctx.fillRect(s.x, s.y, s.s, s.s);
    }
  }

  function build() {
    const r = rng(kind.length * 977 + 13);
    const small = W < 700;
    const o = { stars: stars(r, small ? 140 : 320, kind === 'galaxy' || kind === 'micro' ? 1 : .7) };
    if (kind === 'galaxy') {
      o.cx = small ? W * .62 : W * .7; o.cy = small ? H * .3 : H * .38;
      o.R = Math.min(W, H) * (small ? .62 : .5);
      o.parts = [];
      const n = small ? 1300 : 2600;
      for (let i = 0; i < n; i++) {
        const arm = i % 3, d = Math.pow(r(), .55);
        const a = arm * 2.094 + d * 5.2 + (r() - .5) * (.9 - d * .5);
        const spread = (r() - .5) * .12 * o.R * (1 - d * .6);
        o.parts.push({ d, a, sp: spread, s: r() * 1.4 + .3, w: r() });
      }
    }
    if (kind === 'orbit') {
      o.lights = [];
      for (let i = 0; i < (small ? 260 : 520); i++) o.lights.push({ a: Math.PI * (1.12 + r() * .76), d: .86 + Math.pow(r(), .7) * .135, s: r() * 1.4 + .4, p: r() * 6.28 });
    }
    if (kind === 'town') {
      o.blocks = []; let x = -10;
      while (x < W + 20) { const w = 26 + r() * (small ? 40 : 70); const h = 30 + r() * H * .2; o.blocks.push({ x, w, h, wins: [] }); x += w + 2 + r() * 8; }
      for (const b of o.blocks) for (let wy = 10; wy < b.h - 8; wy += 12) for (let wx = 6; wx < b.w - 6; wx += 10) if (r() < .28) b.wins.push({ x: wx, y: wy, p: r() * 6.28 });
      o.arcs = [];
      for (let i = 0; i < (small ? 5 : 9); i++) { const a = o.blocks[Math.floor(r() * o.blocks.length)], b = o.blocks[Math.floor(r() * o.blocks.length)]; if (a !== b) o.arcs.push({ a, b, off: r(), sp: .00006 + r() * .00008 }); }
    }
    if (kind === 'meadow') {
      o.flies = [];
      for (let i = 0; i < (quiet ? 18 : small ? 34 : 64); i++) o.flies.push({ x: r() * W, y: H * (quiet ? .2 + r() * .6 : .45 + r() * .5), p: r() * 6.28, q: r() * 6.28, s: 1 + r() * 1.6, k: .5 + r() });
      o.hills = [0, 1, 2].map(j => { const pts = []; for (let i = 0; i <= 12; i++) pts.push(H * (.78 + j * .06) - r() * H * .05 * (3 - j)); return pts; });
    }
    if (kind === 'micro') {
      o.cells = []; const step = small ? 46 : 58;
      for (let y = -step; y < H + step; y += step * .866) for (let x = -step; x < W + step; x += step) {
        const odd = Math.round(y / (step * .866)) % 2;
        o.cells.push({ x: x + (odd ? step / 2 : 0), y, z: r(), p: r() * 6.28 });
      }
      o.motes = []; for (let i = 0; i < 70; i++) o.motes.push({ x: r() * W, y: r() * H, z: r(), p: r() * 6.28 });
    }
    return o;
  }

  function frame(t) {
    if (!ctx || !items) return;
    const dark = isDark();
    ctx.clearRect(0, 0, W, H);
    const o = items;
    if (kind === 'galaxy') {
      dark ? sky('#03050d', '#070b1a', '#0a0f22') : sky('#c9d6ec', '#efe3d9', '#f6e6d6');
      drawStars(o.stars, t, dark ? .85 : .0);
      const rot = t * 0.000018;
      ctx.globalCompositeOperation = dark ? 'lighter' : 'source-over';
      const glow = ctx.createRadialGradient(o.cx, o.cy, 0, o.cx, o.cy, o.R * .45);
      glow.addColorStop(0, dark ? 'rgba(255,224,170,.45)' : 'rgba(255,255,255,.7)'); glow.addColorStop(1, 'rgba(255,224,170,0)');
      ctx.fillStyle = glow; ctx.beginPath(); ctx.arc(o.cx, o.cy, o.R * .45, 0, 6.29); ctx.fill();
      for (const p of o.parts) {
        const a = p.a + rot * (1.6 - p.d);
        const rr = p.d * o.R;
        const x = o.cx + Math.cos(a) * rr + Math.cos(a + 1.57) * p.sp;
        const y = o.cy + (Math.sin(a) * rr + Math.sin(a + 1.57) * p.sp) * .46;
        const warm = 1 - p.d;
        ctx.fillStyle = dark
          ? `rgba(${200 + 55 * warm | 0},${200 + 30 * warm | 0},${255 - 60 * warm | 0},${.35 + .5 * (1 - p.d) * p.w})`
          : `rgba(${70 + 60 * warm | 0},${80 + 40 * warm | 0},${140 - 40 * warm | 0},${.18 + .3 * (1 - p.d) * p.w})`;
        ctx.fillRect(x, y, p.s, p.s);
      }
      ctx.globalCompositeOperation = 'source-over';
    }
    if (kind === 'orbit') {
      dark ? sky('#02040b', '#050a19', '#08122a') : sky('#b9cbe6', '#dfe6f1', '#f3e4d4');
      drawStars(o.stars, t, dark ? .9 : 0);
      const R = Math.max(W, H) * 1.05, cx = W * .5, cy = H + R * .62;
      const atm = ctx.createRadialGradient(cx, cy, R * .98, cx, cy, R * 1.08);
      atm.addColorStop(0, dark ? 'rgba(120,180,255,.55)' : 'rgba(255,190,140,.75)'); atm.addColorStop(1, 'rgba(120,180,255,0)');
      ctx.fillStyle = atm; ctx.beginPath(); ctx.arc(cx, cy, R * 1.08, 0, 6.29); ctx.fill();
      const ground = ctx.createLinearGradient(0, cy - R, 0, cy - R * .7);
      ground.addColorStop(0, dark ? '#0d1d3a' : '#8aa4c8'); ground.addColorStop(1, dark ? '#050a16' : '#5a7298');
      ctx.fillStyle = ground; ctx.beginPath(); ctx.arc(cx, cy, R, 0, 6.29); ctx.fill();
      for (const l of o.lights) {
        const x = cx + Math.cos(l.a) * R * l.d, y = cy + Math.sin(l.a) * R * l.d;
        if (y > H || y < 0) continue;
        const a = (dark ? .55 : .35) + .35 * Math.sin(t * .0012 + l.p);
        ctx.fillStyle = dark ? `rgba(255,214,140,${a})` : `rgba(255,245,220,${a})`;
        ctx.fillRect(x, y, l.s, l.s);
      }
    }
    if (kind === 'town') {
      dark ? sky('#050917', '#14183a', '#3a2a4a') : sky('#c3d3ec', '#f1dccb', '#f6c9a8');
      drawStars(o.stars, t, dark ? .8 : 0);
      const base = H;
      for (const arc of o.arcs) {
        const x1 = arc.a.x + arc.a.w / 2, y1 = base - arc.a.h, x2 = arc.b.x + arc.b.w / 2, y2 = base - arc.b.h;
        const mx = (x1 + x2) / 2, my = Math.min(y1, y2) - 40 - Math.abs(x2 - x1) * .25;
        ctx.strokeStyle = dark ? 'rgba(169,200,255,.22)' : 'rgba(40,70,130,.18)'; ctx.lineWidth = 1; ctx.setLineDash([3, 5]);
        ctx.beginPath(); ctx.moveTo(x1, y1); ctx.quadraticCurveTo(mx, my, x2, y2); ctx.stroke(); ctx.setLineDash([]);
        const u = (arc.off + t * arc.sp) % 1, iu = 1 - u;
        const px = iu * iu * x1 + 2 * iu * u * mx + u * u * x2, py = iu * iu * y1 + 2 * iu * u * my + u * u * y2;
        ctx.fillStyle = dark ? 'rgba(242,207,122,.95)' : 'rgba(150,90,10,.8)'; ctx.beginPath(); ctx.arc(px, py, 2, 0, 6.29); ctx.fill();
      }
      for (const b of o.blocks) {
        ctx.fillStyle = dark ? '#070a16' : '#4b5672';
        ctx.fillRect(b.x, base - b.h, b.w, b.h);
        for (const w of b.wins) { const a = .5 + .4 * Math.sin(t * .0004 + w.p); ctx.fillStyle = dark ? `rgba(255,210,130,${a})` : `rgba(255,230,180,${a * .8})`; ctx.fillRect(b.x + w.x, base - b.h + w.y, 4, 5); }
      }
    }
    if (kind === 'meadow') {
      dark ? sky('#040816', '#0b1430', '#1b2342') : sky('#c7d5ec', '#efe1d4', '#f4d9bd');
      drawStars(o.stars, t, dark ? .75 : 0);
      if (!quiet) o.hills.forEach((pts, j) => {
        ctx.fillStyle = dark ? ['#0a1124', '#070c1b', '#04070f'][j] : ['#a8b3c8', '#8d99b2', '#717e99'][j];
        ctx.beginPath(); ctx.moveTo(0, H);
        pts.forEach((y, i) => { const x = i / (pts.length - 1) * W; i ? ctx.lineTo(x, y) : ctx.lineTo(0, y); });
        ctx.lineTo(W, H); ctx.fill();
      });
      ctx.globalCompositeOperation = dark ? 'lighter' : 'source-over';
      for (const f of o.flies) {
        const x = f.x + Math.sin(t * .00025 * f.k + f.p) * 40, y = f.y + Math.cos(t * .0003 * f.k + f.q) * 24;
        const a = Math.max(0, Math.sin(t * .0011 * f.k + f.p)) * (dark ? .9 : .55) * (quiet ? .4 : 1);
        const g = ctx.createRadialGradient(x, y, 0, x, y, 10 * f.s);
        g.addColorStop(0, dark ? `rgba(255,232,150,${a})` : `rgba(190,130,20,${a})`); g.addColorStop(1, 'rgba(255,232,150,0)');
        ctx.fillStyle = g; ctx.beginPath(); ctx.arc(x, y, 10 * f.s, 0, 6.29); ctx.fill();
      }
      ctx.globalCompositeOperation = 'source-over';
    }
    if (kind === 'micro') {
      dark ? sky('#03070f', '#061222', '#08162a') : sky('#e4ecf3', '#eef1f2', '#f1ece6');
      for (const c of o.cells) {
        const pulse = .5 + .5 * Math.sin(t * .0007 + c.p);
        const rad = 2 + c.z * 3;
        const g = ctx.createRadialGradient(c.x, c.y, 0, c.x, c.y, rad * 5);
        const a = (.12 + .25 * c.z) * (.6 + .4 * pulse);
        g.addColorStop(0, dark ? `rgba(140,220,230,${a})` : `rgba(40,90,120,${a * .7})`); g.addColorStop(1, 'rgba(140,220,230,0)');
        ctx.fillStyle = g; ctx.beginPath(); ctx.arc(c.x, c.y, rad * 5, 0, 6.29); ctx.fill();
      }
      for (const m of o.motes) {
        const x = (m.x + t * .006 * (m.z + .2)) % W, y = m.y + Math.sin(t * .0005 + m.p) * 8;
        ctx.fillStyle = dark ? `rgba(242,207,122,${.3 + .5 * m.z})` : `rgba(120,80,10,${.2 + .3 * m.z})`;
        ctx.beginPath(); ctx.arc(x, y, .8 + m.z * 1.6, 0, 6.29); ctx.fill();
      }
      const v = ctx.createRadialGradient(W / 2, H * .45, Math.min(W, H) * .2, W / 2, H * .45, Math.max(W, H) * .8);
      v.addColorStop(0, 'rgba(0,0,0,0)'); v.addColorStop(1, dark ? 'rgba(3,7,15,.85)' : 'rgba(241,236,230,.8)');
      ctx.fillStyle = v; ctx.fillRect(0, 0, W, H);
    }
  }

  let raf = 0, t0 = performance.now();
  function loop(now) { frame(now - t0 + 4000); raf = requestAnimationFrame(loop); }
  function start() {
    cancelAnimationFrame(raf);
    if (RM.matches) { frame(6000); return; }
    raf = requestAnimationFrame(loop);
  }
  if (canvas) {
    resize(); start();
    let rt; addEventListener('resize', () => { clearTimeout(rt); rt = setTimeout(() => { resize(); if (RM.matches) frame(6000); }, 120); });
    RM.addEventListener('change', start);
    document.addEventListener('visibilitychange', () => document.hidden ? cancelAnimationFrame(raf) : start());
  }

  /* ---------- Theme toggle ---------- */
  const themeBtn = document.querySelector('[data-theme-toggle]');
  function syncTheme() {
    if (!themeBtn) return;
    const d = isDark();
    themeBtn.setAttribute('aria-label', d ? 'Switch to dawn (light)' : 'Switch to night (dark)');
    themeBtn.querySelector('.i-sun').hidden = !d; themeBtn.querySelector('.i-moon').hidden = d;
    if (RM.matches) frame(6000);
  }
  if (themeBtn) {
    themeBtn.addEventListener('click', () => {
      root.dataset.theme = isDark() ? 'light' : 'dark';
      try { localStorage.setItem('n1-theme', root.dataset.theme); } catch (e) {}
      syncTheme();
    });
    syncTheme();
  }

  /* ---------- Header state ---------- */
  const head = document.querySelector('.site-head');
  if (head) { const on = () => head.classList.toggle('scrolled', scrollY > 24); on(); addEventListener('scroll', on, { passive: true }); }

  /* ---------- Menu ---------- */
  const menu = document.getElementById('menu');
  const menuBtn = document.querySelector('[data-menu-open]');
  function openMenu() {
    menu.classList.add('open'); menu.removeAttribute('inert'); menu.setAttribute('aria-hidden', 'false');
    menuBtn.setAttribute('aria-expanded', 'true');
    setTimeout(() => menu.querySelector('[data-menu-close]').focus(), 30);
  }
  function closeMenu() {
    menu.classList.remove('open'); menu.setAttribute('inert', ''); menu.setAttribute('aria-hidden', 'true');
    menuBtn.setAttribute('aria-expanded', 'false'); menuBtn.focus();
  }
  if (menu && menuBtn) {
    menuBtn.addEventListener('click', openMenu);
    menu.querySelectorAll('[data-menu-close]').forEach(b => b.addEventListener('click', closeMenu));
    addEventListener('keydown', e => { if (e.key === 'Escape' && menu.classList.contains('open')) closeMenu(); });
    if (params.get('menu') === 'open') openMenu();
  }

  /* ---------- Ambient sound (opt-in, never autoplays) ---------- */
  const soundBtn = document.querySelector('[data-sound]');
  let audio = null;
  function makeAudio() {
    const AC = window.AudioContext || window.webkitAudioContext; if (!AC) return null;
    const ac = new AC(), out = ac.createGain(); out.gain.value = 0; out.connect(ac.destination);
    const len = ac.sampleRate * 4, buf = ac.createBuffer(1, len, ac.sampleRate), d = buf.getChannelData(0);
    let last = 0; for (let i = 0; i < len; i++) { const w = Math.random() * 2 - 1; last = (last + .02 * w) / 1.02; d[i] = last * 3.2; }
    const src = ac.createBufferSource(); src.buffer = buf; src.loop = true;
    const lp = ac.createBiquadFilter(); lp.type = 'lowpass'; lp.frequency.value = 520;
    src.connect(lp).connect(out); src.start();
    [110, 164.8].forEach((f, i) => { const o = ac.createOscillator(), g = ac.createGain(); o.frequency.value = f; g.gain.value = .018 - i * .006; o.connect(g).connect(out); o.start(); });
    return { ac, out };
  }
  if (soundBtn) soundBtn.addEventListener('click', () => {
    if (!audio) audio = makeAudio(); if (!audio) return;
    const on = soundBtn.getAttribute('aria-pressed') !== 'true';
    audio.ac.resume();
    audio.out.gain.setTargetAtTime(on ? .5 : 0, audio.ac.currentTime, .6);
    soundBtn.setAttribute('aria-pressed', String(on));
    soundBtn.querySelector('.sound-label').textContent = on ? 'Sound on' : 'Sound off';
  });

  /* ---------- Zoom navigation between scales ---------- */
  const here = parseFloat(root.dataset.exp || '0');
  document.addEventListener('click', e => {
    const a = e.target.closest('a[data-exp]');
    if (!a || e.metaKey || e.ctrlKey || e.shiftKey || e.button !== 0) return;
    const url = new URL(a.href, location.href);
    if (url.pathname === location.pathname) return; // same page anchors scroll normally
    const to = parseFloat(a.dataset.exp);
    if (RM.matches || to === here) return;
    e.preventDefault();
    const dir = to < here ? 'in' : 'out';
    try { sessionStorage.setItem('n1-enter', dir); } catch (err) {}
    root.classList.add(dir === 'in' ? 'zoom-in' : 'zoom-out');
    setTimeout(() => { location.href = a.href; }, 520);
  });
  addEventListener('pageshow', e => { if (e.persisted) root.classList.remove('zoom-in', 'zoom-out'); });
})();
