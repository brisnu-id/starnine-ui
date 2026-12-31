// @ts-nocheck
/*
 * Three figures adapted for Starnine UI from @lucasmarkes/hairline 0.5.0, bundled with its engine,
 * which the package does not export. Plug, lockers and laptop come straight from the package.
 *
 * MIT License
 *
 * Copyright (c) 2026 Lucas Marques
 *
 * Permission is hereby granted, free of charge, to any person obtaining a copy
 * of this software and associated documentation files (the "Software"), to deal
 * in the Software without restriction, including without limitation the rights
 * to use, copy, modify, merge, publish, distribute, sublicense, and/or sell
 * copies of the Software, and to permit persons to whom the Software is
 * furnished to do so, subject to the following conditions:
 *
 * The above copyright notice and this permission notice shall be included in all
 * copies or substantial portions of the Software.
 *
 * THE SOFTWARE IS PROVIDED "AS IS", WITHOUT WARRANTY OF ANY KIND, EXPRESS OR
 * IMPLIED, INCLUDING BUT NOT LIMITED TO THE WARRANTIES OF MERCHANTABILITY,
 * FITNESS FOR A PARTICULAR PURPOSE AND NONINFRINGEMENT. IN NO EVENT SHALL THE
 * AUTHORS OR COPYRIGHT HOLDERS BE LIABLE FOR ANY CLAIM, DAMAGES OR OTHER
 * LIABILITY, WHETHER IN AN ACTION OF CONTRACT, TORT OR OTHERWISE, ARISING FROM,
 * OUT OF OR IN CONNECTION WITH THE SOFTWARE OR THE USE OR OTHER DEALINGS IN THE
 * SOFTWARE.
 */
// fig/core.js
var LIGHT = { plate: "#ffffff", hi: "#232327", edge: "#a4a4ac", mid: "#c3c3c9", lo: "#e0e0e4" };
var DARK = { plate: "#08090a", hi: "#d0d6e0", edge: "#5b5d64", mid: "#3e3e44", lo: "#29292d" };
var KEYS = ["plate", "hi", "edge", "mid", "lo"];
var vars = (p) => KEYS.map((k) => `--hl-${k}:var(--hairline-${k},${p[k]});`).join("");
var EASE = "cubic-bezier(0.5,0,0.1,1)";
var SVG = ":where([data-hairline]>svg)";
function css(lightDark) {
  const both = Object.fromEntries(KEYS.map((k) => [k, `light-dark(${LIGHT[k]},${DARK[k]})`]));
  return [
    `:where([data-hairline]){display:block;position:relative;aspect-ratio:5/4;touch-action:pan-y;user-select:none;-webkit-user-select:none;--hl-sw:var(--hairline-stroke,0.9);${vars(LIGHT)}}`,
    lightDark ? `:where([data-hairline]){${vars(both)}}` : "",
    `:where(.dark,[data-theme="dark"]) :where([data-hairline]){${vars(DARK)}}`,
    `:where([data-hairline][data-hairline-theme="light"]){${vars(LIGHT)}}`,
    `:where([data-hairline][data-hairline-theme="dark"]){${vars(DARK)}}`,
    `:where([data-hairline]:focus-visible){outline:1.5px solid var(--hl-hi);outline-offset:2px}`,
    `${SVG}{position:absolute;inset:0;width:100%;height:100%;display:block}`,
    `:where([data-hairline]>[data-hairline-live]){position:absolute;width:1px;height:1px;margin:-1px;padding:0;border:0;overflow:hidden;clip-path:inset(50%);white-space:nowrap}`,
    `${SVG} :where(path,polygon,ellipse,line){fill:var(--hl-plate);stroke:var(--hl-mid);stroke-width:var(--hl-sw);vector-effect:non-scaling-stroke;stroke-linejoin:round;stroke-linecap:round;transition:stroke 260ms ${EASE}}`,
    `${SVG} :where(.nf){fill:none}`,
    `${SVG} :where(.fo){stroke:none}`,
    `${SVG} :where(.sil){stroke:var(--hl-edge)}`,
    `${SVG} :where(.hi){stroke:var(--hl-hi)}`,
    `${SVG} :where(.lo){stroke:var(--hl-lo)}`,
    `${SVG} :where(.dash){stroke-dasharray:1 3}`,
    `${SVG} :where(.dot){stroke:none;fill:var(--hl-hi);transition:fill 260ms ${EASE}}`,
    `${SVG} :where(.dot.m){fill:var(--hl-edge)}`,
    `${SVG} :where(.dot.off){fill:var(--hl-lo)}`,
    `${SVG} :where(.ghost path){fill:none;stroke:var(--hl-mid)}`
  ].join("");
}
var done = /* @__PURE__ */ new WeakSet;
function inject(root) {
  if (done.has(root))
    return;
  done.add(root);
  const doc = root.nodeType === 9 ? root : root.ownerDocument;
  const win = doc.defaultView;
  const text = css(!!win?.CSS?.supports?.("color", "light-dark(#000,#fff)"));
  if (win && "adoptedStyleSheets" in root) {
    try {
      const sheet = new win.CSSStyleSheet;
      sheet.replaceSync(text);
      root.adoptedStyleSheets = [...root.adoptedStyleSheets, sheet];
      return;
    } catch {}
  }
  const style = doc.createElement("style");
  style.setAttribute("data-hairline-style", "");
  style.textContent = text;
  (root.nodeType === 9 ? doc.head ?? doc.documentElement : root).appendChild(style);
}
var clamp = (v, a, b) => Math.max(a, Math.min(b, v));
var lerp = (a, b, t) => a + (b - a) * t;
var rad = (d) => d * Math.PI / 180;
var r2 = (n) => Math.round(n * 100) / 100;
var poly = (pts) => "M" + pts.map((p) => r2(p[0]) + " " + r2(p[1])).join("L") + "Z";
var seg = (a, b) => `M${r2(a[0])} ${r2(a[1])}L${r2(b[0])} ${r2(b[1])}`;
var open = (pts) => pts.length < 2 ? "" : "M" + pts.map((p) => r2(p[0]) + " " + r2(p[1])).join("L");
var Cam = (azDeg, k, S9) => ({ az: rad(azDeg), k, S: S9, ox: 0, oy: 0 });
function proj(C) {
  const c = Math.cos(C.az), s = Math.sin(C.az), zf = Math.sqrt(1 - C.k * C.k);
  return (x, y, z) => {
    const X = x * c - y * s, Y = x * s + y * c;
    return [C.ox + C.S * X, C.oy + C.S * (Y * C.k - z * zf)];
  };
}
function unproj(C, sx, sy, z) {
  const c = Math.cos(C.az), s = Math.sin(C.az), zf = Math.sqrt(1 - C.k * C.k);
  const X = (sx - C.ox) / C.S, Y = ((sy - C.oy) / C.S + z * zf) / C.k;
  return [X * c + Y * s, -X * s + Y * c];
}
function fit(C, pts, cx, cy) {
  C.ox = 0;
  C.oy = 0;
  const P = proj(C);
  let a = 1e9, b = -1e9, c = 1e9, d = -1e9;
  for (const p of pts) {
    const q = P(p[0], p[1], p[2]);
    a = Math.min(a, q[0]);
    b = Math.max(b, q[0]);
    c = Math.min(c, q[1]);
    d = Math.max(d, q[1]);
  }
  C.ox = cx - (a + b) / 2;
  C.oy = cy - (c + d) / 2;
}
function rrect(u0, v0, u1, v1, r, n = 4) {
  r = Math.max(0, Math.min(r, (u1 - u0) / 2, (v1 - v0) / 2));
  const out = [];
  for (const [cu, cv, a0] of [[u1 - r, v1 - r, 0], [u0 + r, v1 - r, 90], [u0 + r, v0 + r, 180], [u1 - r, v0 + r, 270]])
    for (let k = 0;k <= n; k++) {
      const a = rad(a0 + 90 * k / n), ca = Math.cos(a), sa = Math.sin(a);
      out.push({ u: cu + r * ca, v: cv + r * sa, nu: ca, nv: sa });
    }
  return out;
}
function circ(R9, n = 96) {
  const out = [];
  for (let k = 0;k < n; k++) {
    const a = k / n * Math.PI * 2, ca = Math.cos(a), sa = Math.sin(a);
    out.push({ u: R9 * ca, v: R9 * sa, nu: ca, nv: sa });
  }
  return out;
}
function hull(input) {
  const pts = input.slice().sort((a, b) => a[0] - b[0] || a[1] - b[1]);
  const x = (o, a, b) => (a[0] - o[0]) * (b[1] - o[1]) - (a[1] - o[1]) * (b[0] - o[0]);
  const lo = [], up = [];
  for (const p of pts) {
    while (lo.length > 1 && x(lo[lo.length - 2], lo[lo.length - 1], p) <= 0)
      lo.pop();
    lo.push(p);
  }
  for (let i = pts.length - 1;i >= 0; i--) {
    const p = pts[i];
    while (up.length > 1 && x(up[up.length - 2], up[up.length - 1], p) <= 0)
      up.pop();
    up.push(p);
  }
  lo.pop();
  up.pop();
  return lo.concat(up);
}
var ringAt = (P, ring, z) => ring.map((q) => P(q.u, q.v, z));
var facing = (C) => {
  const s = Math.sin(C.az), c = Math.cos(C.az);
  return (q) => q.nu * s + q.nv * c >= -0.000001;
};
function run(ring, keep) {
  const n = ring.length;
  let s = -1;
  for (let i = 0;i < n; i++)
    if (keep(ring[i]) && !keep(ring[(i + n - 1) % n])) {
      s = i;
      break;
    }
  if (s < 0)
    return keep(ring[0]) ? ring.slice() : [];
  const out = [];
  for (let k = 0;k < n && keep(ring[(s + k) % n]); k++)
    out.push(ring[(s + k) % n]);
  return out;
}
function prism(P, front2, ring, inner3, z0, z1) {
  return {
    sil: poly(hull(ringAt(P, ring, z1).concat(ringAt(P, ring, z0)))),
    crease: inner3 ? open(ringAt(P, run(inner3, front2), z1)) : ""
  };
}
var rings = (x0, y0, x1, y1, r, b) => [
  rrect(x0, y0, x1, y1, r),
  rrect(x0 + b, y0 + b, x1 - b, y1 - b, Math.max(0.3, r - b))
];
function extremes(P, ring) {
  const pr = ring.map((q) => P(q.u, q.v, 0));
  let a = 0, b = 0, c = 0;
  pr.forEach((p, k) => {
    if (p[0] < pr[a][0])
      a = k;
    if (p[0] > pr[b][0])
      b = k;
    if (p[1] > pr[c][1])
      c = k;
  });
  return [ring[a], ring[b], ring[c]];
}
function fillet(pts, rs, n = 4) {
  const m = pts.length, out = [];
  for (let i = 0;i < m; i++) {
    const a = pts[(i + m - 1) % m], p = pts[i], b = pts[(i + 1) % m];
    const la = Math.hypot(a[0] - p[0], a[1] - p[1]), lb = Math.hypot(b[0] - p[0], b[1] - p[1]);
    const t = Math.min(rs[i], la / 2, lb / 2);
    const p1 = [p[0] + (a[0] - p[0]) / la * t, p[1] + (a[1] - p[1]) / la * t];
    const p2 = [p[0] + (b[0] - p[0]) / lb * t, p[1] + (b[1] - p[1]) / lb * t];
    for (let k = 0;k <= n; k++) {
      const s = k / n, w = 1 - s;
      out.push([w * w * p1[0] + 2 * w * s * p[0] + s * s * p2[0], w * w * p1[1] + 2 * w * s * p[1] + s * s * p2[1]]);
    }
  }
  return out;
}
function ghost(P, front2, ring, z0, depth2) {
  const f = run(ring, front2), lowP = ringAt(P, f, z0 - depth2);
  return {
    d: open(lowP) + [f[0], f[f.length - 1]].map((q) => seg(P(q.u, q.v, z0), P(q.u, q.v, z0 - depth2))).join(""),
    y0: Math.min(...ringAt(P, f, z0).map((p) => p[1])),
    y1: Math.max(...lowP.map((p) => p[1])) + 2
  };
}
var reduced = false;
var setReducedMotion = (on) => {
  reduced = on;
};
var reducedMotion = () => reduced;
function spring(x, o = {}) {
  return { x, v: 0, t: x, k: o.k ?? 100, c: o.c ?? 18, m: o.m ?? 1, eps: o.eps ?? 0.01 };
}
function stepS(sp, dt) {
  if (reduced) {
    sp.x = sp.t;
    sp.v = 0;
    return false;
  }
  const n = Math.max(1, Math.ceil(dt * 240)), h = dt / n;
  for (let i = 0;i < n; i++) {
    const a = (-sp.k * (sp.x - sp.t) - sp.c * sp.v) / sp.m;
    sp.v += a * h;
    sp.x += sp.v * h;
  }
  if (Math.abs(sp.x - sp.t) < sp.eps && Math.abs(sp.v) < sp.eps * 10) {
    sp.x = sp.t;
    sp.v = 0;
    return false;
  }
  return true;
}
function bezier(x1, y1, x2, y2) {
  const cx = 3 * x1, bx = 3 * (x2 - x1) - cx, ax2 = 1 - cx - bx;
  const cy = 3 * y1, by = 3 * (y2 - y1) - cy, ay = 1 - cy - by;
  const X = (u) => ((ax2 * u + bx) * u + cx) * u;
  const Y = (u) => ((ay * u + by) * u + cy) * u;
  const dX = (u) => (3 * ax2 * u + 2 * bx) * u + cx;
  return (t) => {
    if (t <= 0)
      return 0;
    if (t >= 1)
      return 1;
    let u = t;
    for (let i = 0;i < 8; i++) {
      const e = X(u) - t;
      if (Math.abs(e) < 0.00001)
        break;
      const d = dX(u);
      if (Math.abs(d) < 0.000001)
        break;
      u -= e / d;
    }
    if (!(u >= 0 && u <= 1) || Math.abs(X(u) - t) > 0.0001) {
      let lo = 0, hi = 1;
      u = t;
      for (let i = 0;i < 24; i++) {
        if (X(u) < t)
          lo = u;
        else
          hi = u;
        u = (lo + hi) / 2;
      }
    }
    return Y(u);
  };
}
var EASE_LIFT = bezier(0.32, 0.72, 0, 1);
var tween = (v, dur = 700) => ({ from: v, to: v, t0: -1e9, dur });
var tval = (tw, now) => {
  const p = clamp((now - tw.t0) / tw.dur, 0, 1);
  return tw.from + (tw.to - tw.from) * (reduced ? 1 : EASE_LIFT(p));
};
var tset = (tw, to, now, delay) => {
  if (tw.to === to)
    return;
  tw.from = tval(tw, now);
  tw.to = to;
  tw.t0 = now + delay;
};
var tdone = (tw, now) => reduced || now >= tw.t0 + tw.dur;
var NS = "http://www.w3.org/2000/svg";
function mk(tag, attrs, parent) {
  const e = document.createElementNS(NS, tag);
  if (attrs)
    for (const k in attrs)
      e.setAttribute(k, String(attrs[k]));
  if (parent)
    parent.appendChild(e);
  return e;
}
function solid(parent) {
  const g = mk("g", {}, parent);
  return { g, sil: mk("path", { class: "sil" }, g), cr: mk("path", { class: "nf lo" }, g) };
}
var put = (el, s) => {
  el.sil.setAttribute("d", s.sil);
  el.cr.setAttribute("d", s.crease);
};
var fid = 0;
function fade(svg, y0, y1, a0 = 0.7) {
  const id = "hl-fd" + ++fid, defs = mk("defs", {}, svg);
  const lg = mk("linearGradient", { id: id + "g", gradientUnits: "userSpaceOnUse", x1: 0, y1: r2(y0), x2: 0, y2: r2(y1) }, defs);
  mk("stop", { offset: 0, "stop-color": "#fff", "stop-opacity": a0 }, lg);
  mk("stop", { offset: 1, "stop-color": "#fff", "stop-opacity": 0 }, lg);
  const m = mk("mask", { id, maskUnits: "userSpaceOnUse", x: 0, y: 0, width: 400, height: 320 }, defs);
  mk("rect", { x: 0, y: 0, width: 400, height: 320, fill: `url(#${id}g)` }, m);
  return `url(#${id})`;
}
function reflect(svg, parent, P, front2, ring, z0, depth2) {
  const r = ghost(P, front2, ring, z0, depth2);
  const gh = mk("g", { class: "ghost", mask: fade(svg, r.y0, r.y1) }, parent);
  mk("path", { d: r.d }, gh);
}
var boards = [];
var byStage = /* @__PURE__ */ new Map;
var raf = 0;
var last = 0;
var io = null;
var rm = null;
function frame(now) {
  const dt = Math.min(0.05, Math.max(0, (now - last) / 1000));
  last = now;
  let any = false;
  for (const b of boards.slice())
    if (b.vis && b.awake) {
      try {
        b.awake = !!b.tick(dt, now);
      } catch (err) {
        b.awake = false;
        setTimeout(() => {
          throw err;
        });
      }
      any = any || b.awake;
    }
  raf = any ? requestAnimationFrame(frame) : 0;
}
function wake(b) {
  b.awake = true;
  if (!raf) {
    last = performance.now();
    raf = requestAnimationFrame(frame);
  }
}
var onMotion = () => {
  setReducedMotion(!!rm?.matches);
  boards.forEach(wake);
};
function start() {
  if (io)
    return;
  io = new IntersectionObserver((es) => {
    for (const e of es) {
      const set = byStage.get(e.target);
      if (!set)
        continue;
      for (const b of set) {
        b.vis = e.isIntersecting;
        if (b.vis)
          wake(b);
      }
    }
  }, { rootMargin: "80px" });
  rm = matchMedia("(prefers-reduced-motion: reduce)");
  setReducedMotion(rm.matches);
  rm.addEventListener("change", onMotion);
}
function stop() {
  if (raf)
    cancelAnimationFrame(raf);
  raf = 0;
  io?.disconnect();
  io = null;
  rm?.removeEventListener("change", onMotion);
  rm = null;
}
function register(stage, tick) {
  start();
  const b = { stage, tick, vis: false, awake: true };
  boards.push(b);
  const peers = byStage.get(stage);
  if (peers) {
    for (const p of peers)
      b.vis = p.vis;
    peers.add(b);
    if (b.vis)
      wake(b);
  } else {
    byStage.set(stage, /* @__PURE__ */ new Set([b]));
    io.observe(stage);
  }
  tick(0, performance.now());
  let gone = false;
  return {
    wake: () => {
      if (!gone)
        wake(b);
    },
    unregister: () => {
      if (gone)
        return;
      gone = true;
      boards = boards.filter((x) => x !== b);
      const set = byStage.get(stage);
      if (set) {
        set.delete(b);
        if (!set.size) {
          byStage.delete(stage);
          io?.unobserve(stage);
        }
      }
      if (!boards.length)
        stop();
    }
  };
}
var handlers = /* @__PURE__ */ new WeakMap;
var touring = /* @__PURE__ */ new WeakMap;
function pointer(stage, on) {
  handlers.set(stage, on);
  let tm = 0;
  const pt = (e) => {
    const r = stage.getBoundingClientRect();
    return [(e.clientX - r.left) / r.width * 400, (e.clientY - r.top) / r.height * 320];
  };
  const move = (e) => {
    clearTimeout(tm);
    touring.get(stage)?.hold();
    on.move(pt(e), e);
  };
  const down = (e) => {
    clearTimeout(tm);
    touring.get(stage)?.hold();
    if (e.pointerType !== "mouse")
      stage.releasePointerCapture?.(e.pointerId);
    if (on.down)
      on.down(pt(e), e);
    else
      on.move(pt(e), e);
  };
  const leave = (e) => {
    clearTimeout(tm);
    tm = window.setTimeout(() => {
      on.leave(e);
      touring.get(stage)?.release();
    }, e.pointerType === "mouse" ? 0 : 1400);
  };
  stage.addEventListener("pointermove", move);
  stage.addEventListener("pointerdown", down);
  stage.addEventListener("pointerleave", leave);
  return () => {
    clearTimeout(tm);
    if (handlers.get(stage) === on)
      handlers.delete(stage);
    stage.removeEventListener("pointermove", move);
    stage.removeEventListener("pointerdown", down);
    stage.removeEventListener("pointerleave", leave);
  };
}
var LAP = [[128, 150], [200, 118], [272, 150], [200, 206], null];
var TRAVEL = 900;
var DWELL = 1200;
var REST = 1800;
var RESUME = 1200;
var STAGGER = 450;
var GHOST = { pointerType: "ghost" };
var started = 0;
function entry([x, y]) {
  const dx = x - 200, dy = y - 160;
  if (!dx && !dy)
    return [200, 320];
  const k = Math.min(dx ? (dx > 0 ? 200 : -200) / dx : Infinity, dy ? (dy > 0 ? 160 : -160) / dy : Infinity);
  return [200 + dx * k, 160 + dy * k];
}
function tour(stage, stops, onStop) {
  let i = 0;
  let wait = RESUME + STAGGER * (started++ % 4);
  let t = -1;
  let at2 = null;
  let origin = [200, 320];
  let hand = false, keys2 = stage.contains(stage.ownerDocument.activeElement);
  let gone = false;
  const leave = () => {
    at2 = null;
    t = -1;
    handlers.get(stage)?.leave(GHOST);
  };
  const tick = (dt) => {
    if (hand || keys2 || !stops.length)
      return false;
    if (reducedMotion()) {
      if (at2)
        leave();
      return false;
    }
    if (wait > 0) {
      wait -= dt * 1000;
      return true;
    }
    const stop2 = stops[i];
    if (stop2 === null) {
      if (at2)
        leave();
      onStop?.(i);
      i = (i + 1) % stops.length;
      wait = REST;
      return true;
    }
    const h = handlers.get(stage);
    if (!h)
      return true;
    if (t < 0) {
      origin = at2 ?? entry(stop2);
      t = 0;
    }
    t = Math.min(TRAVEL, t + dt * 1000);
    const k = EASE_LIFT(t / TRAVEL);
    at2 = [origin[0] + (stop2[0] - origin[0]) * k, origin[1] + (stop2[1] - origin[1]) * k];
    h.move(at2, GHOST);
    if (t < TRAVEL)
      return true;
    onStop?.(i);
    i = (i + 1) % stops.length;
    t = -1;
    wait = DWELL;
    return true;
  };
  const take = () => {
    at2 = null;
    t = -1;
  };
  const give = () => {
    if (hand || keys2)
      return;
    i = 0;
    t = -1;
    wait = RESUME;
    board.wake();
  };
  const me = {
    hold: () => {
      hand = true;
      take();
    },
    release: () => {
      if (!hand)
        return;
      hand = false;
      give();
    }
  };
  const focusIn = () => {
    keys2 = true;
    take();
  };
  const focusOut = (e) => {
    if (keys2 && !stage.contains(e.relatedTarget)) {
      keys2 = false;
      give();
    }
  };
  stage.addEventListener("focusin", focusIn);
  stage.addEventListener("focusout", focusOut);
  touring.set(stage, me);
  const board = register(stage, tick);
  return {
    stop: () => {
      if (gone)
        return;
      gone = true;
      board.unregister();
      stage.removeEventListener("focusin", focusIn);
      stage.removeEventListener("focusout", focusOut);
      if (touring.get(stage) === me)
        touring.delete(stage);
      if (at2)
        leave();
    }
  };
}
function disposer() {
  let fns = [];
  return {
    add: (fn) => {
      fns.push(fn);
    },
    on: (target, type, fn, opts) => {
      const h = fn;
      target.addEventListener(type, h, opts);
      fns.push(() => target.removeEventListener(type, h, opts));
    },
    dispose: () => {
      const run2 = fns;
      fns = [];
      for (let i = run2.length - 1;i >= 0; i--)
        run2[i]();
    }
  };
}
var TABLE = {
  riffle: [0, 40, 90],
  terrain: [1.5, 3, 5],
  exploded: [12, 28, 40],
  phosphor: [150, 520, 1500],
  slow: [0.6, 0.2, 0.05],
  turntable: [200, 650, 1500],
  keyboard: [1, 2, 3.5],
  elevator: [40, 100, 220],
  phone: [16, 28, 40],
  laptop: [100, 125, 150],
  terminal: [1, 2, 3.5],
  cabinet: [1.5, 3, 5],
  branches: [1, 3, 6],
  vault: [250, 600, 1500],
  lockers: [55, 90, 120],
  padlock: [45, 90, 100],
  patch: [1, 2.5, 5],
  dish: [30, 50, 70],
  router: [0.5, 1.5, 3],
  loupe: [1.3, 1.8, 2.6],
  sieve: [6, 14, 24],
  rail: [1, 2, 3.5],
  plug: [0.35, 0.6, 0.9],
  query: [20, 40, 55],
  drawer: [12, 22, 34],
  basket: [8, 16, 28],
  plot: [3, 6, 12],
  hub: [10, 16, 24],
  relay: [40, 120, 220],
  settle: [90, 120, 150],
  format: [9, 12, 14],
  rebuild: [8, 14, 20],
  stack: [22, 34, 46]
};
var DEFAULT = 0.5;
function intensity(value) {
  const n = typeof value === "string" && value.trim() !== "" ? Number(value) : value;
  if (typeof n !== "number" || !Number.isFinite(n))
    return DEFAULT;
  return Math.min(1, Math.max(0, n));
}
function parameter(figure, value) {
  const [lo, mid, hi] = TABLE[figure];
  const i = intensity(value);
  const v = i <= 0.5 ? lo + i / 0.5 * (mid - lo) : mid + (i - 0.5) / 0.5 * (hi - mid);
  return Math.round(v * 1000) / 1000;
}
var NS2 = "http://www.w3.org/2000/svg";
var mounted = /* @__PURE__ */ new WeakMap;
var report = (err) => {
  if (typeof reportError === "function")
    reportError(err);
  else
    setTimeout(() => {
      throw err;
    });
};
function create(spec, el, options) {
  if (typeof document === "undefined") {
    throw new Error(`hairline: ${spec.id}() needs a DOM. Call it in the browser, once the element exists: in an effect, in onMount, or in a script after the element.`);
  }
  if (!el || el.nodeType !== 1) {
    throw new TypeError(`hairline: ${spec.id}() takes an element as its first argument, and got ${el === null ? "null" : typeof el}.`);
  }
  mounted.get(el)?.();
  const opts = { ...options };
  const doc = el.ownerDocument;
  const root = el.getRootNode();
  inject(root.nodeType === 9 || "host" in root ? root : doc);
  const owned = /* @__PURE__ */ new Set;
  const attr = (name, value2) => {
    if (!owned.has(name) && el.hasAttribute(name))
      return;
    if (value2 === null) {
      el.removeAttribute(name);
      owned.delete(name);
    } else {
      el.setAttribute(name, value2);
      owned.add(name);
    }
  };
  const dress = () => {
    attr("data-hairline-theme", opts.theme === "light" || opts.theme === "dark" ? opts.theme : null);
    attr("aria-label", el.hasAttribute("aria-labelledby") ? null : typeof opts.label === "string" ? opts.label : spec.label);
  };
  attr("data-hairline", spec.id);
  attr("role", spec.focusable ? "group" : "img");
  if (spec.focusable)
    attr("tabindex", "0");
  dress();
  const svg = doc.createElementNS(NS2, "svg");
  svg.setAttribute("viewBox", "0 0 400 320");
  svg.setAttribute("aria-hidden", "true");
  el.appendChild(svg);
  let live = null;
  if (spec.focusable) {
    live = doc.createElement("span");
    live.setAttribute("data-hairline-live", "");
    live.setAttribute("aria-live", "polite");
    el.appendChild(live);
  }
  let text = null;
  let playing = null;
  const read = {
    get textContent() {
      return text;
    },
    set textContent(value2) {
      const next = value2 ?? "";
      if (next === text)
        return;
      text = next;
      if (live && live.textContent !== next && (!playing || next === spec.rest || el.matches(":hover, :focus-within")))
        live.textContent = next;
      const fn = opts.onRead;
      if (typeof fn === "function")
        try {
          fn(next);
        } catch (err) {
          report(err);
        }
    }
  };
  let value = parameter(spec.id, opts.intensity);
  playing = opts.play === true ? tour(el, spec.tour ?? LAP) : null;
  let engine;
  try {
    engine = spec.engine({ stage: el, svg, read }, value);
  } catch (err) {
    playing?.stop();
    throw err;
  }
  if (text === null)
    read.textContent = spec.rest;
  let dead = false;
  const destroy = () => {
    if (dead)
      return;
    dead = true;
    if (mounted.get(el) === destroy)
      mounted.delete(el);
    playing?.stop();
    playing = null;
    engine.destroy();
    svg.remove();
    live?.remove();
    for (const name of owned)
      el.removeAttribute(name);
    owned.clear();
  };
  mounted.set(el, destroy);
  return {
    update(next) {
      if (dead || !next)
        return;
      const own = opts, given = next;
      for (const k in given) {
        if (given[k] === undefined)
          delete own[k];
        else
          own[k] = given[k];
      }
      const v = parameter(spec.id, opts.intensity);
      if (v !== value) {
        value = v;
        engine.set(v);
      }
      const play = opts.play === true;
      if (play !== !!playing) {
        playing?.stop();
        playing = play ? tour(el, spec.tour ?? LAP) : null;
      }
      dress();
    },
    destroy
  };
}
function slab3(P, front2, ring, inner3, z0, z1) {
  return {
    sil: poly(hull(ringAt(P, ring, z1).concat(ringAt(P, ring, z0)))) + open(ringAt(P, run(ring, front2), z1)),
    crease: inner3 ? poly(ringAt(P, inner3, z1)) : ""
  };
}
function inset(C, ring, d, m = 1) {
  const c = Math.cos(C.az), s = Math.sin(C.az), k = C.k, e = d + m, out = [];
  const put2 = (x, y, a, b) => {
    const nu = c * a + k * s * b, nv = k * c * b - s * a, l = Math.hypot(nu, nv);
    out.push({ u: x * c + y / k * s, v: y / k * c - x * s, nu: nu / l, nv: nv / l });
  };
  const v = ring.map((q) => {
    const a = q.nu * c - q.nv * s, b = (q.nu * s + q.nv * c) / k, l = Math.hypot(a, b);
    return [q.u * c - q.v * s, (q.u * s + q.v * c) * k, a / l, b / l];
  });
  const w = v.map(([x, y, a, b]) => [x - e * a, y - e * b, a, b]).filter(([x, y]) => v.every(([X, Y, a, b]) => (x - X) * a + (y - Y) * b < 0.000001 - e));
  w.forEach(([x, y, a, b], i) => {
    const [X, Y, A2, B6] = w[(i + 1) % w.length], t = Math.atan2(a * B6 - b * A2, a * A2 + b * B6);
    put2(x + m * a, y + m * b, a, b);
    if (Math.abs(t) < 0.1)
      return;
    const h = x * a + y * b, H10 = X * A2 + Y * B6, D10 = a * B6 - b * A2, px = (h * B6 - H10 * b) / D10, py = (a * H10 - A2 * h) / D10;
    for (let j = 0, n = Math.ceil(Math.abs(t) / 0.2);j <= n; j++) {
      const r = Math.atan2(b, a) + t * j / n, ca = Math.cos(r), sa = Math.sin(r);
      put2(px + m * ca, py + m * sa, ca, sa);
    }
  });
  return out;
}

// fig/logo.js
var MARK =
  "M57.848 0C72.9591 0 87.4661 5.91385 98.2773 16.4688C109.082 27.0302 115.33 41.4034 115.683 56.5094C116.03 71.6154 110.457 86.2587 100.154 97.3086L52.2423 146.874C50.6612 148.564 48.5336 149.651 46.2326 149.927C43.9315 150.21 41.6112 149.664 39.6701 148.397C37.7289 147.124 36.302 145.215 35.6336 142.998C34.9651 140.773 35.1065 138.389 36.0256 136.267L57.3081 83.6938C57.3788 83.5267 57.5138 83.3853 57.6809 83.2953C57.848 83.2117 58.0408 83.186 58.2272 83.2246C58.4072 83.2696 58.5743 83.3724 58.69 83.5203L71.5836 100.098C71.7893 100.368 72.085 100.568 72.4128 100.658C72.7406 100.754 73.0941 100.741 73.4155 100.625C73.7369 100.51 74.0133 100.291 74.2061 100.008C74.3989 99.7255 74.4889 99.3848 74.4825 99.0441L73.6919 77.7286C73.6855 77.5614 73.7305 77.4007 73.814 77.2593C73.904 77.1243 74.0326 77.0151 74.1868 76.9508C74.3411 76.8865 74.5082 76.8736 74.6689 76.9058L95.5198 81.3862C95.8541 81.4569 96.2076 81.4247 96.5161 81.2833C96.831 81.1419 97.0946 80.9105 97.2617 80.6148C97.4352 80.3127 97.5059 79.972 97.4738 79.6313C97.4352 79.2906 97.2938 78.9692 97.0624 78.7121L82.7547 62.8925C82.6455 62.7704 82.5748 62.6225 82.5555 62.4554C82.5362 62.2947 82.5619 62.1276 82.639 61.9797C82.7162 61.8319 82.8319 61.7097 82.9797 61.639L101.832 51.6626C102.134 51.5019 102.378 51.2512 102.532 50.9427C102.68 50.6341 102.732 50.287 102.674 49.9463C102.609 49.6121 102.449 49.3035 102.198 49.0657C101.954 48.8278 101.639 48.6736 101.298 48.6221L80.1709 45.7038C80.0102 45.6781 79.8559 45.6074 79.7338 45.4981C79.6117 45.3824 79.5281 45.241 79.4895 45.0738C79.4574 44.9131 79.4702 44.746 79.5281 44.5917L87.5625 24.8317C87.6911 24.5168 87.7168 24.1697 87.6332 23.8354C87.5497 23.5011 87.3697 23.2054 87.1062 22.9869C86.8426 22.7619 86.5148 22.6333 86.1742 22.6076C85.8335 22.5819 85.4929 22.6719 85.2036 22.8519L67.1358 34.1975C67.0008 34.281 66.8337 34.326 66.673 34.3196C66.5059 34.3132 66.3452 34.2489 66.2167 34.1525C66.0817 34.0496 65.9853 33.9146 65.9338 33.7604L59.3906 13.454C59.2813 13.1326 59.0756 12.8433 58.7993 12.6441C58.5229 12.4448 58.1886 12.3355 57.848 12.3355C57.5073 12.3355 57.1731 12.4448 56.8967 12.6441C56.6203 12.8433 56.4146 13.1326 56.3054 13.454L49.7621 33.7604C49.7107 33.9146 49.6143 34.0496 49.4793 34.1525C49.3508 34.2489 49.1901 34.3132 49.023 34.3196C48.8623 34.326 48.6952 34.281 48.5602 34.1975L30.4924 22.8519C30.2031 22.6719 29.8625 22.5819 29.5218 22.6076C29.1811 22.6333 28.8533 22.7619 28.5898 22.9869C28.3327 23.2054 28.1463 23.5011 28.0627 23.8354C27.9792 24.1697 28.0049 24.5168 28.1334 24.8317L36.1679 44.5917C36.2257 44.746 36.2386 44.9131 36.2064 45.0738C36.1679 45.241 36.0843 45.3824 35.9622 45.4981C35.8401 45.6074 35.6858 45.6781 35.5251 45.7038L14.3978 48.6221C14.0571 48.6736 13.7422 48.8278 13.4979 49.0657C13.2472 49.3035 13.0866 49.6121 13.0223 49.9463C12.9644 50.287 13.0159 50.6341 13.1637 50.9427C13.318 51.2512 13.5622 51.5019 13.8643 51.6626L32.7163 61.639C32.8641 61.7097 32.9798 61.8319 33.0569 61.9797C33.1341 62.1276 33.1598 62.2947 33.1405 62.4554C33.1212 62.6225 33.0505 62.7704 32.9348 62.8925L18.6335 78.7121C18.4021 78.9692 18.2607 79.2906 18.2222 79.6313C18.19 79.972 18.2607 80.3127 18.4343 80.6148C18.6014 80.9105 18.8649 81.1419 19.1799 81.2833C19.4884 81.4247 19.8419 81.4569 20.1761 81.3862L40.7057 76.9765C40.8921 76.9379 41.0849 76.9636 41.2521 77.0472C41.4192 77.1372 41.5477 77.2786 41.6249 77.4522C41.6956 77.6257 41.7084 77.8186 41.6506 77.9986L32.787 107.69C32.6841 108.024 32.4913 108.32 32.2214 108.538C31.9578 108.757 31.63 108.892 31.2894 108.924C30.9423 108.956 30.5952 108.886 30.2931 108.718C18.9806 102.592 10.0335 92.8667 4.86573 81.0776C-0.302019 69.2885 -1.38827 56.1173 1.77408 43.6404C4.93643 31.1634 12.1674 20.1007 22.3229 12.1941C32.4785 4.29397 44.98 0 57.848 0Z";
function makeLogo(parent) {
  const g = mk("g", { "data-w": 116, "data-h": 150 }, parent);
  mk("path", { d: MARK, fill: "#0a0a0a" }, g);
  return g;
}
function placeLogo(g, P, cx, cy, z, size) {
  const W = Number(g.getAttribute("data-w")), H = Number(g.getAttribute("data-h"));
  const k = size / Math.max(W, H);
  const o = P(cx, cy, z), ex = P(cx, cy - 1, z), ey = P(cx + 1, cy, z);
  const ax = (ex[0] - o[0]) * k, ay = (ex[1] - o[1]) * k, bx = (ey[0] - o[0]) * k, by = (ey[1] - o[1]) * k;
  const e = o[0] - ax * (W / 2) - bx * (H / 2), f = o[1] - ay * (W / 2) - by * (H / 2);
  g.setAttribute("transform", `matrix(${[ax, ay, bx, by, e, f].map((n) => n.toFixed(4)).join(" ")})`);
}

// fig/settle-logo.js
var LOGO_SIZE = 20;
var TH5 = 3.2;
var HALF2 = 9;
var HUB2 = 17;
var HUBT = 6.5;
var GRID2 = 22;
var GN = 0;
var GR = 86;
var T15 = [
  [50, 0, -1, 51, -19, 14, 0],
  [88, 0, 0, 93, 23, -22, 0],
  [50, 34, 0, 58, 50, 26, 0],
  [0, 50, -1, -21, 59, -16, 0],
  [0, 88, 3, 20, 84, 28, 0],
  [-34, 50, 3, -59, 64, -20, 0],
  [-50, 0, -1, -67, -20, -12, 0],
  [-88, 0, 6, -91, 26, 20, 0],
  [-50, -34, 6, -47, -57, -28, 0],
  [0, -50, -1, 22, -46, 18, 0],
  [0, -88, 9, -15, -95, -14, 0],
  [34, -50, 9, 62, -60, 22, 0]
];
function turned(cx, cy, h, r, a) {
  const c = Math.cos(rad(a)), s = Math.sin(rad(a));
  return rrect(-h, -h, h, h, r, 8).map((q) => ({
    u: cx + q.u * c - q.v * s,
    v: cy + q.u * s + q.v * c,
    nu: q.nu * c - q.nv * s,
    nv: q.nu * s + q.nv * c
  }));
}
var mountSettle = ({ stage, svg, read }, value) => {
  const bag = disposer();
  let reach = value, q = 0;
  const C = Cam(45, 0.5, 1.9);
  const pts = [[0, 0, HUBT], [GR, 0, 0], [-GR, 0, 0], [0, GR, 0], [0, -GR, 0]];
  for (const t of T15)
    for (const [x, y] of [[t[0], t[1]], [t[3], t[4]]])
      pts.push([x - 11, y - 11, 0], [x + 11, y + 11, 0], [x + 11, y - 11, 0], [x - 11, y + 11, 0]);
  fit(C, pts, 200, 166);
  const P = proj(C), front2 = facing(C);
  const g = mk("g", {}, svg);
  let d = "";
  for (let k = -GN;k <= GN; k++) {
    const e = Math.sqrt(GR * GR - (k * GRID2) ** 2);
    d += seg(P(k * GRID2, -e, 0), P(k * GRID2, e, 0)) + seg(P(-e, k * GRID2, 0), P(e, k * GRID2, 0));
  }
  if (GN > 0)
    mk("path", { d, class: "nf lo" }, g);
  const links = T15.map((t, i) => {
    const a = t[2] < 0 ? [0, 0] : [T15[t[2]][0], T15[t[2]][1]], b = [t[0], t[1]];
    const L7 = Math.hypot(b[0] - a[0], b[1] - a[1]), u = [(b[0] - a[0]) / L7, (b[1] - a[1]) / L7];
    const ha = t[2] < 0 ? HUB2 : HALF2, from = [a[0] + u[0] * (ha + 2), a[1] + u[1] * (ha + 2)], to = [b[0] - u[0] * (HALF2 + 2), b[1] - u[1] * (HALF2 + 2)];
    return { i, from, to, tw: tween(0), p: parent(i), el: mk("path", { class: "nf" }, g), drawn: NaN };
  });
  function parent(i) {
    return T15[i][2];
  }
  const hub2 = mk("g", {}, g);
  const hr = rrect(-HUB2, -HUB2, HUB2, HUB2, 7, 8);
  const hs = solid(hub2);
  put(hs, slab3(P, front2, hr, inset(C, hr, 1.3), 0, HUBT));
  hs.sil.classList.add("hi");
  mk("path", { d: poly(ringAt(P, inset(C, hr, 2.8), HUBT)), class: "nf lo" }, hub2);
  placeLogo(makeLogo(hub2), P, 0, 0, HUBT, LOGO_SIZE);
  const tiles = T15.map((t, i) => ({
    i,
    t,
    el: solid(mk("g", {}, g)),
    th: [0.05, 0.3, 0.4][i % 3],
    sp: spring(0, { k: i % 3 === 0 ? 120 : 90 - i % 3 * 8, c: i % 3 === 0 ? 14 : 12, eps: 0.002 }),
    key: "",
    ord: 0,
    k: 0,
    rise: { k: i % 3 === 0 ? 120 : 90 - i % 3 * 8, c: i % 3 === 0 ? 14 : 12 },
    fall: { k: [38, 44, 50][i % 3], c: 2 * Math.sqrt([38, 44, 50][i % 3]) },
    lag: [0.3, 0.2, 0.12][i % 3] * 1000,
    want: 0,
    wait: 0,
    falling: false
  }));
  function pose3(tl) {
    const s = tl.sp.x, [sx, sy, , x0, y0, a0, z0] = tl.t;
    const w = clamp(s, 0, 1), hop = 6.5 * w * (1 - w) * 4 / 4;
    const x = lerp(x0, sx, s), y = lerp(y0, sy, s), a = lerp(a0, 0, s), z = Math.max(0, lerp(z0, 0, w) + hop);
    return { x, y, a, z };
  }
  function drawTile(tl) {
    const p = pose3(tl), key = [p.x, p.y, p.a, p.z].map((v) => v.toFixed(2)).join();
    tl.k = p.x + p.y + 6 * p.z;
    if (key === tl.key)
      return;
    tl.key = key;
    const r = turned(p.x, p.y, HALF2, 3.6, p.a);
    put(tl.el, slab3(P, front2, r, inset(C, r, 1), p.z, p.z + TH5));
  }
  let order2 = "";
  function paintOrder2() {
    const list = tiles.slice().sort((a, b) => a.k - b.k);
    const hubAt = list.findIndex((t) => t.k > 0), arr = list.slice();
    const seq = hubAt < 0 ? arr.map((t) => t.el.g).concat(hub2) : arr.slice(0, hubAt).map((t) => t.el.g).concat(hub2, arr.slice(hubAt).map((t) => t.el.g));
    const id = seq.map((e) => e === hub2 ? "h" : tiles.findIndex((t) => t.el.g === e)).join();
    if (id === order2)
      return;
    order2 = id;
    for (const e of seq)
      g.appendChild(e);
  }
  function drawLink(l, now) {
    const A2 = l.p < 0 ? null : tiles[l.p], B22 = tiles[l.i];
    const a = A2 ? A2.sp.x : 1, b = B22.sp.x;
    const want = Math.min(a, b) > 0.96 && B22.want >= 1 && (!A2 || A2.want >= 1) ? 1 : 0;
    if (l.tw.to !== want) {
      tset(l.tw, want, now, 0);
      l.tw.dur = want ? 700 : 900;
    }
    const u = tval(l.tw, now);
    if (u === l.drawn)
      return;
    l.drawn = u;
    const pa = P(l.from[0], l.from[1], 0), pb = P(l.to[0], l.to[1], 0), k = Math.max(2, Math.round(Math.hypot(pb[0] - pa[0], pb[1] - pa[1]) / 9));
    let dd = "";
    for (let j = 0;j < k; j++) {
      const f0 = (j + 0.1) / k, f1 = Math.min((j + 0.6) / k, u);
      if (f1 > f0)
        dd += seg([lerp(pa[0], pb[0], f0), lerp(pa[1], pb[1], f0)], [lerp(pa[0], pb[0], f1), lerp(pa[1], pb[1], f1)]);
    }
    l.el.setAttribute("d", dd);
  }
  const B6 = register(stage, (dt, now) => {
    let m = false;
    for (const tl of tiles) {
      if (tl.wait > 0) {
        tl.wait -= dt * 1000;
        m = true;
        if (tl.wait <= 0)
          tl.sp.t = tl.want;
      }
      if (stepS(tl.sp, dt))
        m = true;
      drawTile(tl);
    }
    for (const l of links) {
      drawLink(l, now);
      if (!tdone(l.tw, now))
        m = true;
    }
    paintOrder2();
    return m;
  });
  bag.add(B6.unregister);
  function retarget() {
    let n = 0;
    for (const tl of tiles) {
      const s = clamp((q - tl.th) / 0.22, 0, 1);
      if (s > tl.want) {
        tl.falling = false;
        tl.wait = 0;
        tl.want = s;
        Object.assign(tl.sp, tl.rise);
        tl.sp.t = s;
      } else if (s < tl.want) {
        if (!tl.falling) {
          tl.falling = true;
          tl.wait = reducedMotion() ? 0 : tl.lag;
          Object.assign(tl.sp, tl.fall);
        }
        tl.want = s;
        if (tl.wait <= 0)
          tl.sp.t = s;
      }
      if (s > 0.5)
        n++;
    }
    read.textContent = q <= 0 ? "rest" : `map ${n}·${tiles.length}`;
    B6.wake();
  }
  const resolve = (dd) => {
    const u = clamp((reach - dd) / (reach - 18), 0, 1);
    return u * u * (3 - 2 * u);
  };
  bag.add(pointer(stage, {
    move: (p) => {
      const [x, y] = unproj(C, p[0], p[1], 0);
      q = resolve(Math.hypot(x, y));
      retarget();
    },
    leave: () => {
      q = 0;
      retarget();
    }
  }));
  bag.add(() => svg.replaceChildren());
  for (const tl of tiles)
    drawTile(tl);
  paintOrder2();
  read.textContent = "rest";
  return { set: (v) => {
    reach = v;
  }, destroy: bag.dispose };
};
function settleLogo(el, options) {
  return create({
    id: "settle",
    label: "Twelve tiles lie crooked round the DS9 hub; as the pointer nears it they slide into a tree and the links draw in.",
    rest: "rest",
    engine: mountSettle,
    tour: [[360, 40], [320, 120], [203, 155], null]
  }, el, options);
}
// fig/padlock-shut.js
var W7 = 56;
var D7 = 20;
var H4 = 44;
var B3 = 1.6;
var T8 = 4.2;
var S22 = 30;
var XL = 13;
var YC = D7 / 2;
var ARM2 = 13;
var SINK = 7;
var LIFT3 = 11;
var O1 = 0.42;
var R0 = 56;
var R1 = 200;
var SC2 = 2.75;
var TMAX = 100;
var VX = Math.SQRT1_2 * Math.sqrt(3);
var ss = (t) => t * t * (3 - 2 * t);
function samples(pts) {
  return pts.map((p, i) => {
    const a = pts[(i + pts.length - 1) % pts.length], b = pts[(i + 1) % pts.length];
    const tx = b[0] - a[0], tz = b[1] - a[1], l = Math.hypot(tx, tz) || 1;
    return { u: p[0], v: p[1], nu: tz / l, nv: -tx / l };
  });
}
function cross(p, q, r, s) {
  const e0 = q[0] - p[0], e1 = q[1] - p[1], f0 = s[0] - r[0], f1 = s[1] - r[1], g0 = r[0] - p[0], g1 = r[1] - p[1];
  const d = e0 * f1 - e1 * f0;
  if (!d)
    return null;
  const t = (g0 * f1 - g1 * f0) / d, u = (g0 * e1 - g1 * e0) / d;
  return t > 0 && t < 1 && u > 0 && u < 1 ? [p[0] + t * e0, p[1] + t * e1] : null;
}
function untangle(L7) {
  for (let i = 0;i < L7.length - 3; i++)
    for (let j = L7.length - 2;j > i + 1; j--) {
      const x = cross(L7[i], L7[i + 1], L7[j], L7[j + 1]);
      if (x) {
        L7.splice(i + 1, j - i, x);
        break;
      }
    }
  return L7;
}
function tube2(Q, rho) {
  const n = Q.length, A2 = [], Bk = [];
  for (let i = 0;i < n; i++) {
    const a = Q[Math.max(i - 1, 0)], c = Q[i], b = Q[Math.min(i + 1, n - 1)];
    const u0 = [c[0] - a[0], c[1] - a[1]], u1 = [b[0] - c[0], b[1] - c[1]];
    const l0 = Math.hypot(u0[0], u0[1]) || 1, l1 = Math.hypot(u1[0], u1[1]) || 1;
    let tx = u0[0] / l0 + u1[0] / l1, ty = u0[1] / l0 + u1[1] / l1;
    const l = Math.hypot(tx, ty) || 1;
    tx /= l;
    ty /= l;
    A2.push([c[0] - ty * rho, c[1] + tx * rho]);
    Bk.push([c[0] + ty * rho, c[1] - tx * rho]);
  }
  const cap = (c) => {
    const o = [];
    for (let k = 7;k >= 1; k--) {
      const t = Math.PI * k / 8;
      o.push([c[0] + rho * Math.cos(t), c[1] + rho * 0.5 * Math.sin(t)]);
    }
    return o;
  };
  return poly([...untangle(A2), ...cap(Q[n - 1]), ...untangle(Bk).reverse(), ...cap(Q[0])]);
}
var mountPadlock = ({ stage, svg, read }, value) => {
  const bag = disposer();
  const tm = spring(value);
  let over = false;
  const line = (P2, lift, th) => {
    const u = [Math.cos(rad(th)), -Math.sin(rad(th))], za = H4 + ARM2 + lift, r = S22 / 2;
    const at2 = (s, z) => P2(XL + u[0] * s, YC + u[1] * s, z);
    const pts = [at2(S22, Math.max(H4 - SINK + lift, H4)), at2(S22, za)];
    for (let i = 1;i < 28; i++) {
      const f = Math.PI * i / 28;
      pts.push(at2(r + r * Math.cos(f), za + r * Math.sin(f)));
    }
    pts.push(at2(0, za), at2(0, H4));
    return pts;
  };
  const C = Cam(45, 0.5, SC2);
  const id = (x, y, z) => [x, y, z];
  const ext = [[0, 0, 0], [W7, 0, 0], [0, D7, 0], [W7, D7, 0], [0, 0, H4]];
  for (const th of [0, 40, 80, TMAX])
    for (const p of line(id, LIFT3, th))
      ext.push([p[0], p[1], p[2] + T8]);
  fit(C, ext, 200, 170);
  const P = proj(C), rho = T8 * SC2;
  const face = fillet([[0, 0], [W7, 0], [W7, H4], [0, H4]], [14, 14, 7, 7], 12);
  const inner3 = samples(fillet([[B3, B3], [W7 - B3, B3], [W7 - B3, H4 - B3], [B3, H4 - B3]], [14 - B3, 14 - B3, 7 - B3, 7 - B3], 12));
  const g = mk("g", {}, svg);
  put(solid(g), {
    sil: poly(hull(face.map((p) => P(p[0], 0, p[1])).concat(face.map((p) => P(p[0], D7, p[1]))))),
    crease: open(run(inner3, (q) => q.nu * VX + q.nv > 0).map((q) => P(q.u, D7, q.v)))
  });
  const kx = W7 / 2, kz = H4 * 0.56, kr = 4.4, kw = 1.8, kb = kz - 12, a0 = Math.asin(kw / kr), key = [];
  for (let i = 0;i <= 20; i++) {
    const t = -Math.PI / 2 + a0 + (2 * Math.PI - 2 * a0) * i / 20;
    key.push([kx + kr * Math.cos(t), kz + kr * Math.sin(t)]);
  }
  for (let i = 0;i <= 6; i++) {
    const t = Math.PI + Math.PI * i / 6;
    key.push([kx + kw * Math.cos(t), kb + kw * Math.sin(t)]);
  }
  mk("path", { d: poly(key.map((p) => P(p[0], D7, p[1]))), class: "nf" }, g);
  const hole = circ(T8 + 1.3, 20);
  for (const x of [XL, XL + S22])
    mk("path", { d: poly(hole.map((q) => P(x + q.u, YC + q.v, H4))), class: "nf lo" }, g);
  const bar2 = mk("path", { class: "sil" }, g);
  const pose3 = (o, max) => [LIFT3 * ss(clamp(o / O1, 0, 1)), max * ss(clamp((o - O1) / (1 - O1), 0, 1))];
  const restO = () => 0;
  const sp = spring(restO(), { eps: 0.002 });
  let dO = NaN, dT = NaN;
  function draw() {
    if (sp.x === dO && tm.x === dT)
      return;
    dO = sp.x;
    dT = tm.x;
    const [lift, th] = pose3(sp.x, tm.x);
    bar2.setAttribute("d", tube2(line(P, lift, th), rho));
  }
  const loop = register(stage, (dt) => {
    const a = stepS(sp, dt), b = stepS(tm, dt);
    draw();
    return a || b;
  });
  bag.add(loop.unregister);
  const c0 = P(W7 / 2, D7 / 2, H4 / 2);
  function retarget() {
    const [lift, th] = pose3(sp.t, tm.t), shut = lift < SINK;
    read.textContent = !over ? "locked" : shut ? "locked" : th < 1 ? "open" : Math.round(th) + "°";
    bar2.classList.toggle("hi", !shut);
    loop.wake();
  }
  retarget();
  bag.add(pointer(stage, {
    move: (p) => {
      over = true;
      sp.t = clamp((R1 - Math.hypot(p[0] - c0[0], p[1] - c0[1])) / (R1 - R0), 0, 1);
      retarget();
    },
    leave: () => {
      over = false;
      sp.t = restO();
      retarget();
    }
  }));
  bag.add(() => svg.replaceChildren());
  return {
    set: (v) => {
      tm.t = v;
      if (!over)
        sp.t = restO();
      retarget();
    },
    destroy: bag.dispose
  };
};
function padlockShut(el, options) {
  return create({
    id: "padlock",
    label: "A padlock, locked: as the pointer nears, the shackle springs up out of the body and swings open about its long leg.",
    rest: "locked",
    engine: mountPadlock
  }, el, options);
}
// fig/qr-tile.js
var N = 21;
var PITCH = 3.3;
var M = 6.5;
var EXT = 2 * M + PITCH * N;
var T = 5;
var DROP = 15;
var BT = 4;
var BO = 7;
var MODULE = PITCH * 0.84;
var BASE = 0.45;
var SCAN_MS = 1700;
var SCAN_PAUSE = 900;
var BAND = 1.8;
var RESUME2 = 1200;
var RAMP = 400;
var frac = (v) => v - Math.floor(v);
var inFinder = (r, c) => r < 7 && c < 7 || r < 7 && c >= N - 7 || r >= N - 7 && c < 7;
var inSeparator = (r, c) => r < 8 && c < 8 || r < 8 && c >= N - 8 || r >= N - 8 && c < 8;
function dark(r, c) {
  if (inFinder(r, c)) {
    const rr = r >= N - 7 ? r - (N - 7) : r, cc = c >= N - 7 ? c - (N - 7) : c;
    return rr === 0 || rr === 6 || cc === 0 || cc === 6 || rr >= 2 && rr <= 4 && cc >= 2 && cc <= 4;
  }
  if (inSeparator(r, c))
    return false;
  if (r === 6)
    return c % 2 === 0;
  if (c === 6)
    return r % 2 === 0;
  return frac(Math.sin(r * 12.9898 + c * 78.233) * 43758.5453) > 0.5;
}
var mountQr = ({ stage, svg, read }, value) => {
  const bag = disposer();
  let tau = value, clock = 0, leftAt = -1e9, painting = false;
  let prev = null;
  const C = Cam(45, 0.5, 2.12), ZB = -DROP - BT;
  fit(C, [[-BO, -BO, ZB], [EXT + BO, EXT + BO, ZB - 6], [EXT + BO, -BO, ZB], [-BO, EXT + BO, ZB], [0, 0, T]], 200, 160);
  const P = proj(C), front2 = facing(C);
  const g = mk("g", {}, svg);
  const [br, bi] = rings(-BO, -BO, EXT + BO, EXT + BO, 11, 1.8);
  reflect(svg, g, P, front2, br, ZB, 12);
  put(solid(g), prism(P, front2, br, bi, ZB, -DROP));
  const [tr, ti] = rings(0, 0, EXT, EXT, 7, 1.3);
  mk("path", { d: extremes(P, tr).map((q) => seg(P(q.u, q.v, 0), P(q.u, q.v, -DROP))).join(""), class: "nf dash" }, g);
  put(solid(g), prism(P, front2, tr, ti, 0, T));
  mk("path", { d: poly(ringAt(P, rrect(3.5, 3.5, EXT - 3.5, EXT - 3.5, 4.5, 5), T)), class: "nf lo" }, g);
  const I = new Float32Array(N * N);
  const mods = [];
  for (let r = 0;r < N; r++)
    for (let c = 0;c < N; c++) {
      if (!dark(r, c))
        continue;
      const x = M + c * PITCH + (PITCH - MODULE) / 2, y = M + r * PITCH + (PITCH - MODULE) / 2;
      const el = mk("path", { d: poly([P(x, y, T), P(x + MODULE, y, T), P(x + MODULE, y + MODULE, T), P(x, y + MODULE, T)]), class: "dot" }, g);
      mods.push({ i: r * N + c, r, el, shown: -1 });
    }
  function excite(x, y, amt) {
    const c = Math.floor((x - M) / PITCH), r = Math.floor((y - M) / PITCH);
    for (let dr = -2;dr <= 2; dr++)
      for (let dc = -2;dc <= 2; dc++) {
        const rr = r + dr, cc = c + dc;
        if (rr < 0 || rr >= N || cc < 0 || cc >= N)
          continue;
        const k = Math.max(0, 1 - Math.hypot(dr, dc) / 2.6);
        I[rr * N + cc] = Math.max(I[rr * N + cc], amt * k);
      }
  }
  const B6 = register(stage, (dt, now) => {
    const decay = Math.exp(-dt * 1000 / tau);
    for (let i = 0;i < N * N; i++)
      I[i] *= decay;
    const still = reducedMotion();
    const gain = painting || still ? 0 : clamp((now - leftAt - RESUME2) / RAMP, 0, 1);
    if (gain > 0) {
      clock += dt * 1000;
      const t = clock % (SCAN_MS + SCAN_PAUSE);
      if (t < SCAN_MS) {
        const row = t / SCAN_MS * (N + 2 * BAND) - BAND;
        for (const m of mods) {
          const d = Math.abs(m.r - row);
          if (d < BAND)
            I[m.i] = Math.max(I[m.i], gain * (1 - d / BAND));
        }
      }
      read.textContent = "scan";
    } else
      read.textContent = painting ? "paint" : "afterglow";
    let lit = false;
    for (const m of mods) {
      const v = clamp(I[m.i], 0, 1);
      if (v > 0.005)
        lit = true;
      const o = BASE + (1 - BASE) * v;
      if (Math.abs(o - m.shown) > 0.01) {
        m.shown = o;
        m.el.setAttribute("opacity", o.toFixed(3));
      }
    }
    return !still || painting || lit;
  });
  bag.add(B6.unregister);
  bag.add(pointer(stage, {
    move: (p) => {
      painting = true;
      const q = unproj(C, p[0], p[1], T);
      if (prev) {
        const n = Math.ceil(Math.hypot(q[0] - prev[0], q[1] - prev[1]) / 2);
        for (let k = 1;k <= n; k++)
          excite(lerp(prev[0], q[0], k / n), lerp(prev[1], q[1], k / n), 1);
      } else
        excite(q[0], q[1], 1);
      prev = q;
      B6.wake();
    },
    leave: () => {
      painting = false;
      prev = null;
      leftAt = performance.now();
      clock = 0;
      B6.wake();
    }
  }));
  bag.add(() => svg.replaceChildren());
  return { set: (v) => {
    tau = v;
  }, destroy: bag.dispose };
};
function qrTile(el, options) {
  return create({
    id: "phosphor",
    label: "A QR code on a floating tile: a scan line sweeps it on a loop, and the modules you paint glow and fade.",
    rest: "scan",
    engine: mountQr
  }, el, options);
}
export {
  padlockShut,
  qrTile,
  settleLogo
};
