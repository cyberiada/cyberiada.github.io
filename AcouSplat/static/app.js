/* AcouSplat supplementary page. Offline: data comes from assets/data.js (window.SUPP); audio uses <audio> elements. */
(function () {
  'use strict';
  const S = window.SUPP;
  const $ = (sel, el) => (el || document).querySelector(sel);
  const h = (tag, attrs, ...kids) => {
    const e = document.createElement(tag);
    for (const [k, v] of Object.entries(attrs || {})) {
      if (k === 'class') e.className = v;
      else if (k === 'text') e.textContent = v;
      else if (k.startsWith('on')) e.addEventListener(k.slice(2), v);
      else e.setAttribute(k, v);
    }
    for (const c of kids) if (c != null) e.append(c);
    return e;
  };
  const fmt = (t) => { t = Math.max(0, t || 0); return `${Math.floor(t / 60)}:${(t % 60).toFixed(1).padStart(4, '0')}`; };

  /* one thing plays at a time across the page */
  const players = new Set();
  const stopOthers = (keep) => players.forEach((p) => { if (p !== keep) p.stop(); });

  /* ---------- 1. listening comparisons ---------- */
  const DS = [['soundspaces', 'SoundSpaces-NVAS'], ['replay', 'Replay-NVAS'], ['rwavs', 'RWAVS']];
  const DS_NOTE = {
    soundspaces: 'Synthetic SoundSpaces rooms; the reference view’s binaural recording is the input.',
    replay: 'Real recordings; the source-proximal microphone is the input. ViGAS receives the recording of the nearest reference receiver instead.',
    rwavs: 'Real recordings with a static loudspeaker; the dry source signal is the input.',
  };
  const single = {
    audio: new Audio(), cell: null, raf: 0,
    stop() { this.audio.pause(); if (this.cell) this.cell.classList.remove('playing'); this.cell = null; cancelAnimationFrame(this.raf); },
    play(url, cell) {
      if (this.cell === cell && !this.audio.paused) { this.stop(); return; }
      stopOthers(this); this.stop();
      this.audio.src = url; this.audio.currentTime = 0; this.cell = cell; cell.classList.add('playing');
      const cur = $('.cursor', cell);
      const tick = () => {
        const d = this.audio.duration || 1;
        cur.style.left = `${(100 * this.audio.currentTime / d).toFixed(2)}%`;
        if (!this.audio.paused) this.raf = requestAnimationFrame(tick);
      };
      this.audio.onended = () => this.stop();
      this.audio.play().then(tick).catch(() => this.stop());
    },
  };
  players.add(single);

  function renderExamples(ds) {
    single.stop();
    const box = $('#examples');
    box.innerHTML = '';
    $('#ds-note').textContent = DS_NOTE[ds];
    for (const ex of S.examples[ds]) {
      const n = ex.methods.length;
      const grid = h('div', { class: 'egrid', style: `grid-template-columns: 0.95fr repeat(${n}, 1fr)` });
      grid.append(h('div', { class: 'ecol' }, h('div', { class: 'lab', text: 'Target view' }),
        h('div', { class: 'view' }, h('img', { src: ex.view, alt: `Target view: ${ex.caption}`, loading: 'lazy' }))));
      for (const m of ex.methods) {
        const ours = m.id === 'clean' || m.id === 'ours';
        const cell = h('button', { class: 'cellbtn', type: 'button', title: `Play ${m.name}`, 'aria-label': `Play ${m.name}` },
          h('img', { src: m.img, alt: `${m.name}: left / right spectrograms and waveforms`, loading: 'lazy' }),
          h('span', { class: 'play' }), h('span', { class: 'cursor' }));
        cell.addEventListener('click', () => single.play(m.audio, cell));
        grid.append(h('div', { class: 'ecol' + (ours ? ' ours' : '') }, h('div', { class: 'lab', text: m.name }), cell));
      }
      box.append(h('div', { class: 'example' },
        h('div', { class: 'example-head' }, h('span', { class: 'title', text: ex.caption })),
        h('div', { class: 'grid-scroll' }, grid)));
    }
    box.append(h('div', { class: 'legend' },
      h('span', {}, 'Rows: left-ear spectrogram, right-ear spectrogram, waveforms'),
      h('span', {}, h('i', { style: 'background: var(--left)' }), 'left ear'),
      h('span', {}, h('i', { style: 'background: var(--right)' }), 'right ear')));
  }

  function tabs(container, items, onPick, initial) {
    const btns = items.map(([id, label]) => {
      const b = h('button', { class: 'tab', role: 'tab', type: 'button', 'aria-selected': 'false', text: label });
      b.addEventListener('click', () => { btns.forEach((x) => x.setAttribute('aria-selected', String(x === b))); onPick(id); });
      container.append(b);
      return b;
    });
    btns[items.findIndex(([id]) => id === initial)].click();
  }
  tabs($('#ds-tabs'), DS, renderExamples, 'replay');

  /* ---------- synchronized group of audio versions (switch without losing the time position) ---------- */
  class Group {
    constructor(srcs, active) {
      this.els = {};
      for (const [id, url] of Object.entries(srcs)) {
        const a = new Audio(url);
        a.preload = 'auto';
        a.muted = id !== active;
        this.els[id] = a;
      }
      this.active = active;
    }
    get master() { return this.els[this.active]; }
    get paused() { return this.master.paused; }
    get time() { return this.master.currentTime; }
    get duration() { return this.master.duration || 0; }
    play() { return Promise.all(Object.values(this.els).map((a) => { a.currentTime = this.time; return a.play(); })); }
    pause() { Object.values(this.els).forEach((a) => a.pause()); }
    seek(t) { Object.values(this.els).forEach((a) => { a.currentTime = t; }); }
    setActive(id) {
      const t = this.time;
      this.active = id;
      for (const [k, a] of Object.entries(this.els)) { a.muted = k !== id; if (Math.abs(a.currentTime - t) > 0.03) a.currentTime = t; }
    }
    sync() {
      const t = this.time;
      for (const a of Object.values(this.els)) if (a !== this.master && Math.abs(a.currentTime - t) > 0.06) a.currentTime = t;
    }
    destroy() { this.pause(); Object.values(this.els).forEach((a) => { a.removeAttribute('src'); a.load(); }); }
  }

  /* transport: play button + timeline with ticks */
  function transport(box, { ticks, onToggle, onSeek }) {
    box.innerHTML = '';
    const btn = h('button', { class: 'pbtn', type: 'button', 'aria-label': 'Play / pause' });
    const fill = h('div', { class: 'fill' }), knob = h('div', { class: 'knob' });
    const tl = h('div', { class: 'timeline' }, h('div', { class: 'track' }), fill, knob);
    const time = h('span', { class: 'ptime', text: '0:00.0' });
    btn.addEventListener('click', onToggle);
    tl.addEventListener('click', (e) => { const r = tl.getBoundingClientRect(); onSeek((e.clientX - r.left) / r.width); });
    box.append(btn, tl, time);
    const setTicks = (tk) => { tl.querySelectorAll('.tick').forEach((x) => x.remove()); tk.forEach(([f, label]) => tl.append(h('span', { class: 'tick', style: `left:${100 * f}%`, text: label }))); };
    setTicks(ticks || []);
    return {
      update(t, d, playing) {
        const f = d ? Math.min(1, t / d) : 0;
        fill.style.width = `${100 * f}%`; knob.style.left = `${100 * f}%`;
        time.textContent = `${fmt(t)} / ${fmt(d)}`;
        btn.classList.toggle('on', playing);
      },
      setTicks,
    };
  }

  /* ---------- 2. moving listener (RWAVS walks) ---------- */
  const walk = { W: null, g: null, method: 'clean', raf: 0, tr: null, imgs: [] };
  const canvas = $('#walk-map');
  const smooth = (x) => { x = Math.min(1, Math.max(0, x)); return x * x * (3 - 2 * x); };

  function walkFrames(tau) {
    const n = walk.imgs.length;
    const fpos = Math.min(n - 1, Math.max(0, tau - 0.5));
    const i0 = Math.floor(fpos), frac = fpos - i0;
    const a = smooth((frac - 0.35) / 0.3);
    walk.imgs.forEach((im, k) => { im.style.opacity = k === i0 ? 1 - a : (k === i0 + 1 ? a : 0); });
    if (i0 === n - 1) walk.imgs[n - 1].style.opacity = 1;
    const k = Math.min(n - 1, Math.max(0, Math.floor(tau)));
    $('.stamp', $('#walk-frames')).textContent = `held-out keyframe ${walk.W.t[k]}  ·  t = ${tau.toFixed(1)} s`;
    return fpos;
  }

  function drawMap(fpos) {
    const W = walk.W, dpr = window.devicePixelRatio || 1;
    const cw = canvas.clientWidth, ch = canvas.clientHeight;
    if (canvas.width !== Math.round(cw * dpr) || canvas.height !== Math.round(ch * dpr)) { canvas.width = Math.round(cw * dpr); canvas.height = Math.round(ch * dpr); }
    const c = canvas.getContext('2d');
    c.setTransform(dpr, 0, 0, dpr, 0, 0);
    c.clearRect(0, 0, cw, ch);
    const B = walk.bounds, pad = 22;
    const s = Math.min((cw - 2 * pad) / (B[2] - B[0]), (ch - 2 * pad) / (B[3] - B[1]));
    const ox = (cw - s * (B[2] - B[0])) / 2, oy = (ch - s * (B[3] - B[1])) / 2;
    const X = (p) => [ox + s * (p[0] - B[0]), ch - (oy + s * (p[1] - B[1]))];
    // field primitives (top view, appearance colour)
    for (let i = 0; i < W.field_xy.length; i++) {
      const [x, y] = X(W.field_xy[i]), col = W.field_rgb[i];
      c.fillStyle = `rgba(${col[0]},${col[1]},${col[2]},0.55)`;
      c.fillRect(x - 1.1, y - 1.1, 2.2, 2.2);
    }
    // training poses
    c.fillStyle = 'rgba(120,126,136,0.35)';
    for (const p of W.train) { const [x, y] = X(p); c.beginPath(); c.arc(x, y, 1.6, 0, 2 * Math.PI); c.fill(); }
    // path
    c.strokeStyle = 'rgba(54,125,189,0.85)'; c.lineWidth = 2; c.setLineDash([5, 4]);
    c.beginPath(); W.pos.forEach((p, i) => { const [x, y] = X(p); i ? c.lineTo(x, y) : c.moveTo(x, y); }); c.stroke(); c.setLineDash([]);
    W.pos.forEach((p) => { const [x, y] = X(p); c.fillStyle = '#fff'; c.strokeStyle = 'rgba(54,125,189,0.9)'; c.lineWidth = 1.5; c.beginPath(); c.arc(x, y, 3.2, 0, 2 * Math.PI); c.fill(); c.stroke(); });
    // source star
    const [sx, sy] = X(W.src);
    c.beginPath();
    for (let k = 0; k < 10; k++) { const r = k % 2 ? 4.6 : 11, a = -Math.PI / 2 + k * Math.PI / 5; c.lineTo(sx + r * Math.cos(a), sy + r * Math.sin(a)); }
    c.closePath(); c.fillStyle = '#e8b931'; c.strokeStyle = '#6b5310'; c.lineWidth = 1.2; c.fill(); c.stroke();
    // listener (interpolated pose)
    const i0 = Math.floor(fpos), i1 = Math.min(W.pos.length - 1, i0 + 1), f = fpos - i0;
    const P = [W.pos[i0][0] * (1 - f) + W.pos[i1][0] * f, W.pos[i0][1] * (1 - f) + W.pos[i1][1] * f];
    let fx = W.fwd[i0][0] * (1 - f) + W.fwd[i1][0] * f, fy = W.fwd[i0][1] * (1 - f) + W.fwd[i1][1] * f;
    const nn = Math.hypot(fx, fy) || 1; fx /= nn; fy /= nn;
    const [lx, ly] = X(P);
    const ang = Math.atan2(-fy, fx);
    c.fillStyle = 'rgba(54,125,189,0.18)';
    c.beginPath(); c.moveTo(lx, ly); c.arc(lx, ly, 34, ang - 0.5, ang + 0.5); c.closePath(); c.fill();
    c.fillStyle = '#367dbd'; c.strokeStyle = '#fff'; c.lineWidth = 2.5;
    c.beginPath(); c.arc(lx, ly, 7, 0, 2 * Math.PI); c.fill(); c.stroke();
    c.strokeStyle = '#1f4f7c'; c.lineWidth = 2.2;
    c.beginPath(); c.moveTo(lx, ly); c.lineTo(lx + 17 * Math.cos(ang), ly + 17 * Math.sin(ang)); c.stroke();
    // scale bar (1 m) + labels
    c.fillStyle = '#4a505a'; c.font = '13px "STIX Local", serif';
    const bx = 14, by = ch - 14;
    c.fillRect(bx, by - 2, s, 2); c.fillText('1 m', bx + s + 6, by + 2);
    c.fillText(`Scene ${W.scene} (${W.env}) · top view`, 12, 18);
  }

  function walkLoop() {
    const g = walk.g;
    if (!g) return;
    g.sync();
    const t = g.time, d = g.duration;
    drawMap(walkFrames(t));
    walk.tr.update(t, d, !g.paused);
    if (!g.paused) walk.raf = requestAnimationFrame(walkLoop);
  }

  const walkPlayer = {
    stop() { if (walk.g) { walk.g.pause(); walkLoop(); } },
  };
  players.add(walkPlayer);

  function loadWalk(idx) {
    if (walk.g) walk.g.destroy();
    cancelAnimationFrame(walk.raf);
    const W = S.walks[idx];
    walk.W = W;
    const fr = $('#walk-frames');
    fr.innerHTML = '';
    walk.imgs = W.frames.map((src, k) => { const im = h('img', { src, alt: `Held-out keyframe ${W.t[k]}` }); fr.append(im); return im; });
    fr.append(h('span', { class: 'stamp' }));
    // map bounds: robust extent of the field, plus path and source, padded
    const xs = W.field_xy.map((p) => p[0]).sort((a, b) => a - b), ys = W.field_xy.map((p) => p[1]).sort((a, b) => a - b);
    const q = (a, f) => a[Math.floor(f * (a.length - 1))];
    const pts = W.pos.concat([W.src]);
    walk.bounds = [Math.min(q(xs, 0.01), ...pts.map((p) => p[0])) - 0.3, Math.min(q(ys, 0.01), ...pts.map((p) => p[1])) - 0.3,
                   Math.max(q(xs, 0.99), ...pts.map((p) => p[0])) + 0.3, Math.max(q(ys, 0.99), ...pts.map((p) => p[1])) + 0.3];
    walk.g = new Group(W.audio, walk.method);
    const n = W.t.length;
    walk.tr.setTicks(Array.from({ length: Math.floor(n / 3) + 1 }, (_, k) => [(3 * k) / n, `${3 * k} s`]));
    walk.g.master.addEventListener('loadedmetadata', walkLoop);
    for (const a of Object.values(walk.g.els)) a.addEventListener('ended', () => { if (a === walk.g.master) { walk.g.pause(); walkLoop(); } });
    renderWalkMethods();
    walkLoop();
  }

  function renderWalkMethods() {
    const box = $('#walk-methods');
    box.innerHTML = '';
    for (const [id, name] of Object.entries(walk.W.names)) {
      const b = h('button', { class: 'chip' + (id === 'clean' ? ' ours' : ''), type: 'button', 'aria-pressed': String(id === walk.method), text: name });
      b.addEventListener('click', () => { walk.method = id; walk.g.setActive(id); renderWalkMethods(); });
      box.append(b);
    }
  }

  walk.tr = transport($('#walk-player'), {
    onToggle: () => {
      const g = walk.g;
      if (g.paused) { stopOthers(walkPlayer); if (g.time >= g.duration - 0.02) g.seek(0); g.play().then(() => { walk.raf = requestAnimationFrame(walkLoop); }); }
      else { g.pause(); walkLoop(); }
    },
    onSeek: (f) => { walk.g.seek(f * walk.g.duration); walkLoop(); },
  });
  tabs($('#walk-tabs'), S.walks.map((W, i) => [i, `Scene ${W.scene} · ${W.env}`]), loadWalk, 0);
  window.addEventListener('resize', () => walk.g && walkLoop());

  /* ---------- 3. switching receivers (Replay-NVAS) ---------- */
  const R = S.receivers;
  const rx = { cam: R.cams[6].cam, method: 'clean', g: null, raf: 0, tr: null };
  const RX_METHODS = [['gt', 'Recording'], ['clean', 'Ours'], ['input', 'Input (source-proximal, mono)']];

  function rxSources() {
    if (rx.method === 'input') return { input: R.input };
    const o = {};
    for (const c of R.cams) o[`cam${c.cam}`] = c.audio[rx.method];
    return o;
  }
  function rxActive() { return rx.method === 'input' ? 'input' : `cam${rx.cam}`; }
  function rxLoop() {
    const g = rx.g;
    if (!g) return;
    g.sync();
    rx.tr.update(g.time, g.duration, !g.paused);
    if (!g.paused) rx.raf = requestAnimationFrame(rxLoop);
  }
  function rxBuild() {
    let t = 0, playing = false;
    if (rx.g) { t = rx.g.time; playing = !rx.g.paused; rx.g.destroy(); }
    rx.g = new Group(rxSources(), rxActive());
    rx.g.master.addEventListener('loadedmetadata', () => { rx.g.seek(t); rxLoop(); });
    for (const a of Object.values(rx.g.els)) a.addEventListener('ended', () => { if (a === rx.g.master) { rx.g.pause(); rxLoop(); } });
    if (playing) rx.g.play().then(() => { rx.raf = requestAnimationFrame(rxLoop); });
    rxRender();
  }
  function rxRender() {
    const mbox = $('#rx-methods');
    mbox.innerHTML = '';
    for (const [id, name] of RX_METHODS) {
      const b = h('button', { class: 'chip' + (id === 'clean' ? ' ours' : ''), type: 'button', 'aria-pressed': String(id === rx.method), text: name });
      b.addEventListener('click', () => { rx.method = id; rxBuild(); });
      mbox.append(b);
    }
    const grid = $('#rx-grid');
    grid.innerHTML = '';
    for (const c of R.cams) {
      const b = h('button', { class: 'rx', type: 'button', 'aria-pressed': String(c.cam === rx.cam), 'aria-label': `Receiver ${c.cam}` },
        h('img', { src: c.img, alt: `Camera view of receiver ${c.cam}`, loading: 'lazy' }), h('span', { class: 'tag', text: `Receiver ${c.cam}` }));
      b.addEventListener('click', () => {
        rx.cam = c.cam;
        if (rx.method === 'input') { rxRender(); return; }
        rx.g.setActive(rxActive());
        grid.querySelectorAll('.rx').forEach((x) => x.setAttribute('aria-pressed', String(x === b)));
        if (rx.g.paused) { stopOthers(rxPlayer); rx.g.play().then(() => { rx.raf = requestAnimationFrame(rxLoop); }); }
      });
      grid.append(b);
    }
  }
  const rxPlayer = { stop() { if (rx.g) { rx.g.pause(); rxLoop(); } } };
  players.add(rxPlayer);
  rx.tr = transport($('#rx-player'), {
    ticks: Array.from({ length: Math.floor(R.seconds / 5) + 1 }, (_, k) => [5 * k / R.seconds, `${5 * k} s`]),
    onToggle: () => {
      const g = rx.g;
      if (g.paused) { stopOthers(rxPlayer); if (g.time >= g.duration - 0.02) g.seek(0); g.play().then(() => { rx.raf = requestAnimationFrame(rxLoop); }); }
      else { g.pause(); rxLoop(); }
    },
    onSeek: (f) => { rx.g.seek(f * rx.g.duration); rxLoop(); },
  });
  rxBuild();

  /* ---------- 4. switching viewpoints (SoundSpaces-NVAS), with an interactive 3-D view ---------- */
  const V = S.ssviews;
  if (V) {
    const ssv = { method: 'ours', audio: new Audio(), card: null, sel: null, raf: 0, vw: null, cards: [] };
    const SSV_M = [['gt', 'Recording'], ['dsp', 'DSP'], ['vigas', 'ViGAS'], ['ours', 'Ours']];
    const redraw = () => ssv.vw && ssv.vw.redraw();
    const ssvPlayer = { stop() { ssv.audio.pause(); if (ssv.card) ssv.card.classList.remove('playing'); ssv.card = null; cancelAnimationFrame(ssv.raf); } };
    players.add(ssvPlayer);
    const play = (key, card) => {
      if (ssv.card === card && !ssv.audio.paused) { ssvPlayer.stop(); ssv.sel = null; redraw(); return; }
      stopOthers(ssvPlayer); ssvPlayer.stop();
      ssv.sel = key; ssv.card = card; card.classList.add('playing'); redraw();
      ssv.audio.src = key === 'ref' ? V.reference.audio : V.views[key].audio[ssv.method];
      const bar = $('.bar', card);
      const tick = () => { bar.style.width = `${100 * ssv.audio.currentTime / (ssv.audio.duration || 1)}%`; if (!ssv.audio.paused) ssv.raf = requestAnimationFrame(tick); };
      ssv.audio.onended = () => { ssvPlayer.stop(); bar.style.width = '0'; };
      ssv.audio.play().then(tick).catch(() => ssvPlayer.stop());
    };
    const render = () => {
      const mb = $('#ssv-methods'); mb.innerHTML = '';
      for (const [id, name] of SSV_M) {
        const b = h('button', { class: 'chip' + (id === 'ours' ? ' ours' : ''), type: 'button', 'aria-pressed': String(id === ssv.method), text: name });
        b.addEventListener('click', () => { ssvPlayer.stop(); ssv.sel = null; ssv.method = id; render(); });
        mb.append(b);
      }
      const cards = $('#ssv-cards'); cards.innerHTML = ''; ssv.cards = [];
      const mk = (key, img, label) => {
        const b = h('button', { class: 'ssv-card', type: 'button', 'aria-label': `Play ${label}` },
          h('img', { src: img, alt: label, loading: 'lazy' }), h('span', { class: 'tag', text: label }), h('span', { class: 'bar' }));
        b.addEventListener('click', () => play(key, b));
        cards.append(b); ssv.cards.push([key, b]);
      };
      mk('ref', V.reference.img, 'Reference view (input)');
      V.views.forEach((v, j) => mk(j, v.img, `Viewpoint ${j + 1}`));
      redraw();
    };
    render();
    // the 3-D view (window.Viewer3D is defined by static/viewer3d.js, loaded after this file)
    window.addEventListener('DOMContentLoaded', () => {
      if (!window.Viewer3D || !window.SCENES3D_INDEX) return;
      const vw = new window.Viewer3D($('#ssv-stage'));
      if (!vw.ok) return;
      ssv.vw = vw;
      vw.st.mode = 'none';
      const marks = () => [['ref', V.reference.p3, V.reference.f3, 'R']].concat(V.views.map((v, j) => [j, v.p3, v.f3, String(j + 1)]));
      vw.overlayFn = (c, proj) => {
        const D = vw.st.sc.D, sp = proj(D.source);
        for (const [k, p] of marks()) if (k === ssv.sel) Viewer3D.path(c, sp, proj(p));
        for (const [k, p, f, lab] of marks()) {
          const on = k === ssv.sel;
          Viewer3D.receiver(c, proj, p, f, k === 'ref' ? 'rgb(89,89,89)' : (on ? '#1f5f99' : '#367dbd'), { label: lab, r: on ? 11 : 9, ring: on, len: 38 });
        }
        if (sp) Viewer3D.star(c, sp, 13);
      };
      vw.onPick = (x, y) => {
        const W = $('#ssv-stage').clientWidth, H = $('#ssv-stage').clientHeight;
        let best = null, bd = 20;
        for (const [k, p] of marks()) { const q = vw.project(p, W, H); if (q) { const d = Math.hypot(q[0] - x, q[1] - y); if (d < bd) { bd = d; best = k; } } }
        if (best !== null) { const e = ssv.cards.find(([k]) => k === best); if (e) e[1].click(); }
      };
      const entry = window.SCENES3D_INDEX.find((s) => s.key === V.scene3d);
      vw.show(V.scene3d, entry.file, () => {
        // start just behind and above the reference camera, looking along its view direction
        const r = V.reference.p3;
        vw.setHome({ az: 180, el: 32, tgt: [r[0] + 2.2, r[1], r[2] - 0.6] });
      });
      const tools = $('#ssv-tools');
      const box = (id, label, on, fn) => {
        const inp = h('input', { type: 'checkbox', id }); inp.checked = on; inp.addEventListener('change', () => fn(inp.checked));
        tools.append(h('label', { class: 'v3d-check', for: id }, inp, ` ${label}`));
      };
      box('ssv-room', 'room reconstruction', true, (b) => vw.setRoom(b));
      box('ssv-gauss', 'Gaussian primitives', false, (b) => vw.setMode(b ? 'field' : 'none'));
      tools.append(h('button', { class: 'chip', type: 'button', text: 'Reset view', onclick: () => vw.st.sc && vw.reset() }));
    });
  }
}());
