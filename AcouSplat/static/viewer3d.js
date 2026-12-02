/* AcouSplat supplementary: interactive 3-D Gaussian-field viewer (WebGL2, no external libraries, works from file://).
   Primitives are drawn as oriented planar ellipses (instanced quads, 1 sigma, extent capped as in the paper figures);
   the room reconstruction as depth-tested points; markers on a 2-D overlay.
   window.Viewer3D(stage) is reusable: the "Explore the fields in 3D" section and the SoundSpaces viewpoint switcher. */
(function () {
  'use strict';
  const h = (tag, attrs, ...kids) => {
    const e = document.createElement(tag);
    for (const [k, v] of Object.entries(attrs || {})) { if (k === 'text') e.textContent = v; else if (k.startsWith('on')) e.addEventListener(k.slice(2), v); else e.setAttribute(k, v); }
    kids.forEach((c) => c != null && e.append(c));
    return e;
  };
  const dec = (s, T) => { const b = atob(s), u = new Uint8Array(b.length); for (let i = 0; i < b.length; i++) u[i] = b.charCodeAt(i); return new T(u.buffer); };
  const sub = (a, b) => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
  const cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
  const dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
  const norm = (a) => { const l = Math.hypot(...a) || 1; return [a[0] / l, a[1] / l, a[2] / l]; };
  const mul = (A, B) => { const o = new Float32Array(16); for (let c = 0; c < 4; c++) for (let r = 0; r < 4; r++) { let s = 0; for (let k = 0; k < 4; k++) s += A[k * 4 + r] * B[c * 4 + k]; o[c * 4 + r] = s; } return o; };
  const persp = (fov, asp, n, f) => { const t = 1 / Math.tan(fov / 2); return new Float32Array([t / asp, 0, 0, 0, 0, t, 0, 0, 0, 0, (f + n) / (n - f), -1, 0, 0, 2 * f * n / (n - f), 0]); };
  const lookAt = (eye, tgt, up) => {
    const f = norm(sub(tgt, eye)), r = norm(cross(f, up)), u = cross(r, f);
    return new Float32Array([r[0], u[0], -f[0], 0, r[1], u[1], -f[1], 0, r[2], u[2], -f[2], 0, -dot(r, eye), -dot(u, eye), dot(f, eye), 1]);
  };
  const ACC = [0.0, 0.45, 0.85];
  const LIGHT = norm([-0.4, -0.6, 0.7]);

  const VS_PTS = `#version 300 es
    layout(location=0) in vec3 a_p; layout(location=1) in vec3 a_c;
    uniform mat4 u_vp; uniform mat4 u_v; uniform float u_q; uniform float u_ps;
    out vec3 v_c;
    void main(){ vec3 p = a_p / u_q; vec4 vp = u_v * vec4(p,1.0); gl_Position = u_vp * vec4(p,1.0);
      gl_PointSize = clamp(u_ps / max(-vp.z, 0.05), 1.0, 7.0); v_c = a_c; }`;
  const FS_PTS = `#version 300 es
    precision mediump float; in vec3 v_c; out vec4 o;
    void main(){ vec2 d = gl_PointCoord*2.0-1.0; if(dot(d,d)>1.0) discard; o = vec4(v_c,1.0); }`;
  const VS_ELL = `#version 300 es
    layout(location=0) in vec2 a_uv; layout(location=1) in vec3 i_c; layout(location=2) in vec3 i_a1; layout(location=3) in vec3 i_a2;
    layout(location=4) in vec4 i_fill; layout(location=5) in vec4 i_edge;
    uniform mat4 u_vp; uniform vec3 u_light; uniform float u_amb;
    out vec2 v_uv; out vec4 v_fill; out vec4 v_edge;
    void main(){ vec3 w = i_c + i_a1*a_uv.x + i_a2*a_uv.y; gl_Position = u_vp*vec4(w,1.0); v_uv = a_uv;
      vec3 n = cross(i_a1, i_a2); float ln = length(n); float sh = ln > 1e-9 ? abs(dot(n/ln, u_light)) : 1.0;
      float k = u_amb + (1.0-u_amb)*sh; v_fill = vec4(i_fill.rgb*k, i_fill.a); v_edge = vec4(i_edge.rgb*k, i_edge.a); }`;
  const FS_ELL = `#version 300 es
    precision mediump float; in vec2 v_uv; in vec4 v_fill; in vec4 v_edge; out vec4 o;
    void main(){ float r = length(v_uv); if(r>1.0) discard; float e = smoothstep(0.80, 0.97, r); o = mix(v_fill, v_edge, e); }`;

  class Viewer3D {
    constructor(stage) {
      this.stage = stage;
      this.canvas = h('canvas', { class: 'v3d-gl', 'aria-label': 'Interactive 3-D view' });
      this.over = h('canvas', { class: 'v3d-over' });
      this.msg = h('div', { class: 'v3d-msg', text: 'Loading scene…' });
      stage.append(this.canvas, this.over, this.msg);
      this.st = { sc: null, mode: 'query', room: true, az: 0, el: 40, dist: 10, tgt: [0, 0, 0], fov: 32, dirty: true };
      this.cache = {};
      this.overlayFn = null;          // (ctx, project, W, H) -> custom markers; default: the query-view markers
      this.onPick = null;             // (x, y) click in CSS px
      const gl = this.gl = this.canvas.getContext('webgl2', { antialias: true, premultipliedAlpha: false });
      if (!gl) { this.msg.textContent = 'This viewer needs WebGL 2, which is not available in this browser.'; this.ok = false; return; }
      this.ok = true;
      this.PTS = this.prog(VS_PTS, FS_PTS);
      this.ELL = this.prog(VS_ELL, FS_ELL);
      this.interaction();
      const loop = () => { if (this.st.dirty) this.render(); requestAnimationFrame(loop); };
      requestAnimationFrame(loop);
      window.addEventListener('resize', () => { this.st.dirty = true; });
    }
    prog(vs, fs) {
      const gl = this.gl, p = gl.createProgram();
      for (const [t, src] of [[gl.VERTEX_SHADER, vs], [gl.FRAGMENT_SHADER, fs]]) {
        const s = gl.createShader(t); gl.shaderSource(s, src); gl.compileShader(s);
        if (!gl.getShaderParameter(s, gl.COMPILE_STATUS)) throw new Error(gl.getShaderInfoLog(s));
        gl.attachShader(p, s);
      }
      gl.linkProgram(p);
      if (!gl.getProgramParameter(p, gl.LINK_STATUS)) throw new Error(gl.getProgramInfoLog(p));
      return p;
    }
    redraw() { this.st.dirty = true; }
    setMode(m) { this.st.mode = m; this.redraw(); }
    setRoom(b) { this.st.room = b; this.redraw(); }

    /* load a scene from window.SCENES3D (script loaded on demand) */
    show(key, file, then) {
      const go = () => {
        if (!this.cache[key]) this.cache[key] = this.build(window.SCENES3D[key]);
        this.st.sc = this.cache[key]; this.msg.style.display = 'none'; this.reset(); if (then) then(this.st.sc.D);
      };
      if (!this.ok) return;
      if (window.SCENES3D && window.SCENES3D[key]) { go(); return; }
      this.msg.style.display = 'flex'; this.msg.textContent = 'Loading scene…';
      const s = document.createElement('script'); s.src = file; s.onload = go;
      s.onerror = () => { this.msg.textContent = 'Could not load this scene.'; };
      document.body.append(s);
    }
    build(D) {
      const gl = this.gl, P = D.prim, n = D.n_prim;
      const sc = { D, n, mu: dec(P.mu, Float32Array), e1: dec(P.e1, Float32Array), e2: dec(P.e2, Float32Array), s: dec(P.s, Float32Array),
        rgb: dec(P.rgb, Uint8Array), wE: dec(P.wE, Float32Array), wS: dec(P.wS, Float32Array), cat: dec(P.cat, Uint8Array) };
      sc.plainShow = new Uint8Array(n);                // query view: one plain Gaussian per 0.5-m voxel (as in the figure)
      const seen = new Set();
      for (let i = 0; i < n; i++) {
        if (sc.cat[i] !== 0) continue;
        const k = `${Math.floor(sc.mu[3 * i] / 0.5)},${Math.floor(sc.mu[3 * i + 1] / 0.5)},${Math.floor(sc.mu[3 * i + 2] / 0.5)}`;
        if (!seen.has(k)) { seen.add(k); sc.plainShow[i] = 1; }
      }
      sc.pvao = gl.createVertexArray(); gl.bindVertexArray(sc.pvao);
      const pb = gl.createBuffer(); gl.bindBuffer(gl.ARRAY_BUFFER, pb); gl.bufferData(gl.ARRAY_BUFFER, dec(D.points.p, Int16Array), gl.STATIC_DRAW);
      gl.enableVertexAttribArray(0); gl.vertexAttribPointer(0, 3, gl.SHORT, false, 0, 0);
      const cb = gl.createBuffer(); gl.bindBuffer(gl.ARRAY_BUFFER, cb); gl.bufferData(gl.ARRAY_BUFFER, dec(D.points.rgb, Uint8Array), gl.STATIC_DRAW);
      gl.enableVertexAttribArray(1); gl.vertexAttribPointer(1, 3, gl.UNSIGNED_BYTE, true, 0, 0);
      sc.npts = D.n_points;
      sc.evao = gl.createVertexArray(); gl.bindVertexArray(sc.evao);
      const qb = gl.createBuffer(); gl.bindBuffer(gl.ARRAY_BUFFER, qb); gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 1, -1, -1, 1, 1, 1]), gl.STATIC_DRAW);
      gl.enableVertexAttribArray(0); gl.vertexAttribPointer(0, 2, gl.FLOAT, false, 0, 0);
      sc.ib = gl.createBuffer(); gl.bindBuffer(gl.ARRAY_BUFFER, sc.ib);
      [[1, 3, 0], [2, 3, 3], [3, 3, 6], [4, 4, 9], [5, 4, 13]].forEach(([loc, size, off]) => {
        gl.enableVertexAttribArray(loc); gl.vertexAttribPointer(loc, size, gl.FLOAT, false, 68, off * 4); gl.vertexAttribDivisor(loc, 1);
      });
      gl.bindVertexArray(null);
      const xs = [], ys = [], zs = [];
      for (let i = 0; i < n; i++) { xs.push(sc.mu[3 * i]); ys.push(sc.mu[3 * i + 1]); zs.push(sc.mu[3 * i + 2]); }
      [xs, ys, zs].forEach((a) => a.sort((p, q) => p - q));
      const q = (a, f) => a[Math.floor(f * (a.length - 1))];
      const ss = D.dataset === 'soundspaces';
      sc.fov = ss ? 40 : 32;
      const tf = Math.tan(sc.fov * Math.PI / 360);
      sc.home = ss
        ? { tgt: [0, 0, 0], dist: 0.95 * Math.hypot(q(xs, 0.98) - q(xs, 0.02), q(ys, 0.98) - q(ys, 0.02), q(zs, 0.98) - q(zs, 0.02)) / (2 * tf) }
        : { tgt: [0, 0, D.floor + 0.6], dist: 1.1 * Math.hypot(q(xs, 0.98) - q(xs, 0.02), q(ys, 0.98) - q(ys, 0.02)) / (2 * tf) };
      sc.home.az = D.azim; sc.home.el = D.elev;
      return sc;
    }
    reset() { const st = this.st, H = st.sc.home; st.fov = st.sc.fov; st.az = H.az; st.el = H.el; st.dist = H.dist; st.tgt = H.tgt.slice(); this.redraw(); }
    setHome(o) { Object.assign(this.st.sc.home, o); this.reset(); }

    instances(sc, eye) {
      const field = this.st.mode === 'field', list = [];
      const cap = field ? 0.15 : 0.2, foot = field ? 1.0 : 1.25;
      for (let i = 0; i < sc.n; i++) { if (!field && sc.cat[i] === 0 && !sc.plainShow[i]) continue; list.push(i); }
      const dz = (i) => { const a = sc.mu[3 * i] - eye[0], b = sc.mu[3 * i + 1] - eye[1], c = sc.mu[3 * i + 2] - eye[2]; return a * a + b * b + c * c; };
      list.sort((a, b) => dz(b) - dz(a));
      const out = new Float32Array(list.length * 17);
      list.forEach((i, k) => {
        const o = k * 17, s1 = Math.min(sc.s[2 * i], cap) * foot, s2 = Math.min(sc.s[2 * i + 1], cap) * foot;
        for (let j = 0; j < 3; j++) { out[o + j] = sc.mu[3 * i + j]; out[o + 3 + j] = sc.e1[3 * i + j] * s1; out[o + 6 + j] = sc.e2[3 * i + j] * s2; }
        let fill, edge;
        if (field) {
          const r = sc.rgb[3 * i] / 255, g = sc.rgb[3 * i + 1] / 255, b = sc.rgb[3 * i + 2] / 255;
          fill = [r, g, b, 0.94]; edge = [r * 0.6, g * 0.6, b * 0.6, 0.95];
        } else {
          const c = sc.cat[i];
          if (c === 1) { fill = [ACC[0] * 0.55, ACC[1] * 0.55, ACC[2] * 0.55, 0.9]; edge = [0, 0, 0, 0.9]; }
          else if (c === 2) { fill = [...ACC, 0.2 + 0.55 * sc.wE[i]]; edge = [...ACC, 0.9]; }
          else if (c === 3) { fill = [0.95, 0.66, 0.0, 0.2 + 0.55 * sc.wS[i]]; edge = [0.85, 0.55, 0.0, 0.9]; }
          else { fill = [0.40, 0.52, 0.68, 0.07]; edge = [0.35, 0.47, 0.64, 0.5]; }
        }
        out.set(fill, o + 9); out.set(edge, o + 13);
      });
      return out;
    }
    eye() {
      const st = this.st, a = st.az * Math.PI / 180, e = st.el * Math.PI / 180;
      return [st.tgt[0] + st.dist * Math.cos(e) * Math.cos(a), st.tgt[1] + st.dist * Math.cos(e) * Math.sin(a), st.tgt[2] + st.dist * Math.sin(e)];
    }
    render() {
      const st = this.st, gl = this.gl, sc = st.sc;
      st.dirty = false;
      const dpr = Math.min(window.devicePixelRatio || 1, 2), W = this.stage.clientWidth, H = this.stage.clientHeight;
      for (const c of [this.canvas, this.over]) if (c.width !== Math.round(W * dpr) || c.height !== Math.round(H * dpr)) { c.width = Math.round(W * dpr); c.height = Math.round(H * dpr); }
      gl.viewport(0, 0, this.canvas.width, this.canvas.height);
      gl.clearColor(0.985, 0.985, 0.98, 1); gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT);
      if (!sc) return;
      const eye = this.eye();
      this.V = lookAt(eye, st.tgt, [0, 0, 1]);
      this.VP = mul(persp(st.fov * Math.PI / 180, W / H, Math.max(0.02, st.dist * 0.01), st.dist * 20 + 50), this.V);
      gl.enable(gl.DEPTH_TEST);
      if (st.room) {
        gl.useProgram(this.PTS); gl.bindVertexArray(sc.pvao);
        gl.uniformMatrix4fv(gl.getUniformLocation(this.PTS, 'u_vp'), false, this.VP);
        gl.uniformMatrix4fv(gl.getUniformLocation(this.PTS, 'u_v'), false, this.V);
        gl.uniform1f(gl.getUniformLocation(this.PTS, 'u_q'), sc.D.qscale);
        const fpx = this.canvas.height / (2 * Math.tan(st.fov * Math.PI / 360));
        gl.uniform1f(gl.getUniformLocation(this.PTS, 'u_ps'), 2 * (sc.D.dataset === 'soundspaces' ? 0.018 : 0.022) * fpx);
        gl.depthMask(true); gl.disable(gl.BLEND);
        gl.drawArrays(gl.POINTS, 0, sc.npts);
      }
      if (st.mode !== 'none') {
        const inst = this.instances(sc, eye);
        gl.useProgram(this.ELL); gl.bindVertexArray(sc.evao);
        gl.bindBuffer(gl.ARRAY_BUFFER, sc.ib); gl.bufferData(gl.ARRAY_BUFFER, inst, gl.DYNAMIC_DRAW);
        gl.uniformMatrix4fv(gl.getUniformLocation(this.ELL, 'u_vp'), false, this.VP);
        gl.uniform3fv(gl.getUniformLocation(this.ELL, 'u_light'), LIGHT);
        gl.uniform1f(gl.getUniformLocation(this.ELL, 'u_amb'), st.mode === 'field' ? 0.62 : 1.0);
        gl.enable(gl.BLEND); gl.blendFuncSeparate(gl.SRC_ALPHA, gl.ONE_MINUS_SRC_ALPHA, gl.ONE, gl.ONE_MINUS_SRC_ALPHA);
        gl.depthMask(st.mode === 'field');
        gl.drawArraysInstanced(gl.TRIANGLE_STRIP, 0, 4, inst.length / 17);
        gl.depthMask(true); gl.bindVertexArray(null);
      }
      const c = this.over.getContext('2d');
      c.setTransform(dpr, 0, 0, dpr, 0, 0); c.clearRect(0, 0, W, H);
      const proj = (p) => this.project(p, W, H);
      if (this.overlayFn) this.overlayFn(c, proj, W, H);
      else if (st.mode === 'query') Viewer3D.queryMarkers(c, proj, sc.D);
    }
    project(p, W, H) {
      const VP = this.VP;
      const x = VP[0] * p[0] + VP[4] * p[1] + VP[8] * p[2] + VP[12], y = VP[1] * p[0] + VP[5] * p[1] + VP[9] * p[2] + VP[13];
      const w = VP[3] * p[0] + VP[7] * p[1] + VP[11] * p[2] + VP[15];
      if (w <= 0.01) return null;
      return [(x / w * 0.5 + 0.5) * W, (1 - (y / w * 0.5 + 0.5)) * H];
    }
    interaction() {
      const st = this.st, stage = this.stage, ptrs = new Map();
      let pinch = 0, moved = 0;
      stage.addEventListener('contextmenu', (e) => e.preventDefault());
      stage.addEventListener('pointerdown', (e) => { stage.setPointerCapture(e.pointerId); moved = 0; ptrs.set(e.pointerId, { x: e.clientX, y: e.clientY, b: e.button, shift: e.shiftKey }); });
      const up = (e) => {
        const p = ptrs.get(e.pointerId);
        ptrs.delete(e.pointerId); pinch = 0;
        if (p && moved < 4 && p.b === 0 && this.onPick) { const r = stage.getBoundingClientRect(); this.onPick(e.clientX - r.left, e.clientY - r.top); }
      };
      stage.addEventListener('pointerup', up);
      stage.addEventListener('pointercancel', (e) => { ptrs.delete(e.pointerId); pinch = 0; });
      stage.addEventListener('pointermove', (e) => {
        const p = ptrs.get(e.pointerId);
        if (!p || !st.sc) return;
        const dx = e.clientX - p.x, dy = e.clientY - p.y;
        moved += Math.abs(dx) + Math.abs(dy);
        if (ptrs.size === 2) {
          const [a, b] = [...ptrs.values()], d = Math.hypot(a.x - b.x, a.y - b.y);
          if (pinch) st.dist = Math.min(200, Math.max(0.3, st.dist * pinch / Math.max(d, 1)));
          pinch = d;
        } else if (p.b === 2 || p.shift) {
          const a = st.az * Math.PI / 180, k = st.dist * 0.0016;
          const r = [-Math.sin(a), Math.cos(a)], f = [-Math.cos(a), -Math.sin(a)];
          st.tgt = [st.tgt[0] - (r[0] * dx - f[0] * dy) * k, st.tgt[1] - (r[1] * dx - f[1] * dy) * k, st.tgt[2]];
        } else {
          st.az -= dx * 0.35; st.el = Math.min(89, Math.max(-10, st.el + dy * 0.3));
        }
        p.x = e.clientX; p.y = e.clientY; this.redraw();
      });
      stage.addEventListener('wheel', (e) => { if (!st.sc) return; e.preventDefault(); st.dist = Math.min(200, Math.max(0.3, st.dist * Math.exp(e.deltaY * 0.0012))); this.redraw(); }, { passive: false });
      stage.addEventListener('dblclick', () => st.sc && this.reset());
    }

    /* marker helpers (2-D overlay) */
    static star(c, p, r = 14) {
      c.beginPath();
      for (let k = 0; k < 10; k++) { const rr = k % 2 ? r * 0.43 : r, a = -Math.PI / 2 + k * Math.PI / 5; c.lineTo(p[0] + rr * Math.cos(a), p[1] + rr * Math.sin(a)); }
      c.closePath(); c.fillStyle = '#f2a900'; c.strokeStyle = '#000'; c.lineWidth = 1; c.fill(); c.stroke();
    }
    static receiver(c, proj, pos, fwd, col, opt = {}) {
      const p = proj(pos);
      if (!p) return null;
      const fh = norm([fwd[0], fwd[1], 0]);
      const q = proj([pos[0] + 0.6 * fh[0], pos[1] + 0.6 * fh[1], pos[2]]);
      const R = opt.r || 7;
      if (q) {
        const dx = q[0] - p[0], dy = q[1] - p[1], l = Math.hypot(dx, dy) || 1, L = opt.len || 46, tx = p[0] + L * dx / l, ty = p[1] + L * dy / l;
        for (const [w, s] of [[6, '#fff'], [2.6, col]]) { c.strokeStyle = s; c.lineWidth = w; c.beginPath(); c.moveTo(p[0], p[1]); c.lineTo(tx, ty); c.stroke(); }
        const a = Math.atan2(dy, dx);
        c.fillStyle = col; c.beginPath(); c.moveTo(tx + 9 * Math.cos(a), ty + 9 * Math.sin(a));
        c.lineTo(tx + 7 * Math.cos(a + 2.4), ty + 7 * Math.sin(a + 2.4)); c.lineTo(tx + 7 * Math.cos(a - 2.4), ty + 7 * Math.sin(a - 2.4)); c.closePath(); c.fill();
      }
      if (opt.ring) { c.strokeStyle = 'rgba(54,125,189,0.45)'; c.lineWidth = 5; c.beginPath(); c.arc(p[0], p[1], R + 5, 0, 2 * Math.PI); c.stroke(); }
      c.fillStyle = col; c.strokeStyle = '#fff'; c.lineWidth = 2; c.beginPath(); c.arc(p[0], p[1], R, 0, 2 * Math.PI); c.fill(); c.stroke();
      if (opt.label) { c.fillStyle = '#fff'; c.font = `bold ${Math.round(R * 1.45)}px "STIX Local", serif`; c.textAlign = 'center'; c.textBaseline = 'middle'; c.fillText(opt.label, p[0], p[1] + 0.5); c.textAlign = 'left'; c.textBaseline = 'alphabetic'; }
      return p;
    }
    static path(c, a, b) {
      if (!a || !b) return;
      c.setLineDash([6, 4]); c.strokeStyle = 'rgba(0,115,217,0.9)'; c.lineWidth = 1.6; c.beginPath(); c.moveTo(a[0], a[1]); c.lineTo(b[0], b[1]); c.stroke(); c.setLineDash([]);
    }
    static queryMarkers(c, proj, D) {
      const S = proj(D.source), L = proj(D.listener);
      Viewer3D.path(c, S, L);
      Viewer3D.receiver(c, proj, D.listener, D.listener_fwd, 'rgb(0,115,217)');
      if (D.reference) Viewer3D.receiver(c, proj, D.reference.pos, D.reference.fwd, 'rgb(89,89,89)');
      if (S) Viewer3D.star(c, S);
    }
  }
  window.Viewer3D = Viewer3D;

  /* ---------- "Explore the fields in 3D" section ---------- */
  const IDX = window.SCENES3D_INDEX, root = document.getElementById('v3d');
  if (!IDX || !root) return;
  const $ = (s) => document.querySelector(s);
  const V = new Viewer3D($('#v3d-stage'));
  if (!V.ok) return;
  const info = () => {
    const D = V.st.sc.D;
    $('#v3d-info').textContent = `${D.n_prim.toLocaleString()} Gaussian primitives` +
      (V.st.mode === 'query' ? ` · on the direct path ${D.counts.path}, near the listener ${D.counts.listener}, near the source ${D.counts.source}` : '');
    $('#v3d-legend').style.display = V.st.mode === 'query' ? 'flex' : 'none';
  };
  IDX.forEach((s, i) => {
    const b = h('button', { class: 'tab', type: 'button', role: 'tab', 'aria-selected': String(i === 0), text: s.title });
    b.addEventListener('click', () => { $('#v3d-tabs').querySelectorAll('.tab').forEach((x) => x.setAttribute('aria-selected', String(x === b))); V.show(s.key, s.file, info); });
    $('#v3d-tabs').append(b);
  });
  const roomBox = h('input', { type: 'checkbox', id: 'v3d-room' });
  roomBox.checked = true;
  roomBox.addEventListener('change', () => V.setRoom(roomBox.checked));
  const MODES = [['query', 'Field queried for one configuration'], ['field', 'Acoustic Gaussian field']];
  const mbtn = MODES.map(([id, name]) => {
    const b = h('button', { class: 'chip', type: 'button', 'aria-pressed': String(id === 'query'), text: name });
    b.addEventListener('click', () => { V.setMode(id); V.setRoom(id === 'query'); roomBox.checked = id === 'query'; mbtn.forEach((x) => x.setAttribute('aria-pressed', String(x === b))); info(); });
    $('#v3d-modes').append(b);
    return b;
  });
  $('#v3d-modes').append(h('label', { class: 'v3d-check', for: 'v3d-room' }, roomBox, ' room reconstruction'));
  $('#v3d-modes').append(h('button', { class: 'chip', type: 'button', text: 'Reset view', onclick: () => V.st.sc && V.reset() }));
  V.show(IDX[0].key, IDX[0].file, info);
}());
