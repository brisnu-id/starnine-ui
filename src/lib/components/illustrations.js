// @ts-nocheck
/*
 * Three figures adapted for NU UI Library from @lucasmarkes/hairline 0.5.0, bundled with its engine,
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
var LOGO_GREEN = "#19B378";
var MARK = ["m87.7 88.5.1 1.1c-.1 1.2 0 1.4.4 2q-2 .3-2-2l.1-.7q.4 0 .9-.4l.1-.1zm-1.8.3c-.2 1.2-.2 1.4.2 2q-1.6.2-1.8-1.4h.7zm-3.5-3h.7l-.4.6zm-1.7-1q1.8 0 1.6 1.9H82l-.8.7-.3.7v.1h-.2q-.3-.5 0-1.4c.3-1.2.4-1.4 0-2", "M79.1 83.6q2 .1 1.3 2.5c-.4 1-.4 1.3 0 2q-2.2-.3-1.4-2.6c.4-1 .5-1.3.1-1.9", "M77.6 82.3q2.1.3 1.1 2.6c-.5 1-.5 1.3-.2 1.9q-2.1-.3-1.1-2.6c.5-1 .5-1.2.2-1.9", "M76.2 81q2 .5 1 2.6c-.6 1-.7 1.2-.5 1.9q-2-.4-.9-2.7c.6-1 .7-1.2.4-1.8", "M74.9 79.5c1.3.2 1.6 1.4.8 2.6-.7 1-.7 1.3-.5 2-1.3-.3-1.6-1.5-.8-2.7.6-1 .7-1.3.5-2", "M73.7 78q1.8.6.5 2.6c-.6 1-.7 1.2-.6 1.9q-2-.7-.6-2.7c.7-1 .8-1.2.7-1.9", "M72.6 76.3c1.2.4 1.3 1.6.4 2.7-.8 1-1 1.1-.8 1.8-1.3-.4-1.4-1.6-.4-2.7.8-1 .9-1.1.8-1.8", "M71.6 74.6c1.2.5 1.3 1.7.2 2.8-.8.8-1 1-1 1.7q-1.7-1 0-2.8c.7-.8.9-1 .8-1.7", "M70.7 72.8q1.7 1 0 2.8c-.8.8-1 1-1 1.7-1.1-.6-1.1-1.8 0-2.8.9-.8 1-1 1-1.7", "M70 71q1.6 1.2-.2 2.7c-.9.8-1 1-1 1.7-1.2-.7-1.1-1.9 0-2.8 1-.8 1.1-1 1.1-1.6", "M69.4 69.1q1.5 1.4-.4 2.8c-1 .6-1.1.8-1.2 1.5q-1.6-1.4.3-2.8c1-.6 1.2-.8 1.3-1.5", "M68.9 67.2q1.4 1.5-.6 2.7c-1 .6-1.2.8-1.3 1.5q-1.4-1.6.6-2.8c1-.6 1.1-.7 1.3-1.4", "M68.5 65.2q1.4 1.6-.7 2.7c-1 .6-1.2.7-1.4 1.4q-1.4-1.5.7-2.7c1-.5 1.2-.7 1.4-1.4", "M68.3 63.3q1.3 1.6-.9 2.6c-1.1.5-1.3.6-1.5 1.3q-1.3-1.6.9-2.6c1-.5 1.3-.6 1.5-1.3", "M68.2 61.3q1.2 1.7-1 2.6c-1.2.4-1.4.5-1.6 1.1q-1.2-1.6 1-2.5c1.2-.4 1.4-.5 1.6-1.2", "M68.2 59.3q1.1 1.8-1.2 2.6c-1.1.3-1.3.4-1.6 1q-1-1.6 1.2-2.5c1.1-.3 1.3-.4 1.6-1", "M68.4 57.4q1 1.9-1.4 2.4c-1.1.2-1.3.3-1.7 1q-.9-2 1.4-2.5c1.2-.2 1.4-.3 1.7-.9", "M68.7 55.4q.9 1.9-1.5 2.4c-1.2.1-1.4.2-1.8.8q-.8-1.9 1.6-2.3c1.2-.2 1.4-.3 1.7-.9", "M69.2 53.6q.6 1.9-1.7 2.1c-1.2.1-1.4.1-1.9.7q-.6-1.9 1.8-2.2c1.2 0 1.4 0 1.8-.6", "M69.8 51.6q.5 2-1.9 2.1c-1.2 0-1.4 0-1.8.6q-.6-2 1.8-2c1.2 0 1.4-.1 1.9-.7", "M70.5 49.8q.4 2-2 2c-1.2-.1-1.4 0-1.9.4q-.4-2 2-2c1.2.1 1.4 0 1.9-.4", "M71.4 48q.2 2.1-2.2 1.8c-1.2-.2-1.4-.1-2 .3q-.2-2 2.2-1.8c1.2.2 1.4.2 2-.3", "M72.3 46.3q.1 2-2.2 1.6c-1.2-.2-1.4-.2-2 .2q-.1-2 2.3-1.6c1.1.2 1.3.2 1.9-.2", "M73.4 44.7q-.2 2-2.4 1.4c-1.1-.3-1.4-.3-2 0q.2-2 2.4-1.4c1.2.3 1.4.4 2 0", "M74.6 43q-.1 2.2-2.5 1.4c-1.1-.4-1.3-.4-2 0q.1-2.2 2.5-1.4c1.1.4 1.4.4 2 0", "M75.8 41.5q-.1 2.1-2.5 1.2c-1-.4-1.3-.4-2-.1q.3-2.1 2.6-1.2c1 .4 1.3.4 2 .1", "M77.2 40.2q-.3 2-2.6 1c-1-.6-1.2-.6-1.9-.4q.5-2 2.6-1c1 .6 1.3.6 2 .4", "M78.7 38.8q-.4 2-2.7.9c-1-.6-1.2-.7-1.9-.4q.6-2 2.7-1c1 .7 1.2.7 2 .5", "M80.3 37.7q-.7 2-2.7.6c-1-.7-1.2-.8-1.9-.6q.8-2 2.7-.6c1 .6 1.2.7 1.9.6", "M82 36.5q-.9 2-2.8.5c-1-.7-1.1-.8-1.8-.7q.8-1.9 2.7-.5c1 .8 1.2.9 1.8.7", "M83.7 35.5c-.5 1.3-1.7 1.3-2.8.4s-1.1-1-1.8-.8q.9-2 2.8-.4c.9.8 1 .9 1.8.8", "M85.4 34.7q-1 1.8-2.8.1c-.8-.8-1-1-1.7-1 .6-1.1 1.8-1.1 2.8 0 .8.8 1 1 1.7 1", "M87.3 34q-1.2 1.5-2.8-.1c-.8-1-1-1-1.7-1 .7-1.2 1.9-1.1 2.8 0 .8.9 1 1 1.7 1", "M89.2 33.4q-1.4 1.5-2.8-.3c-.7-1-.9-1.2-1.6-1.2.8-1.1 2-1 2.8.3.7 1 .8 1.1 1.6 1.2", "M91 32.9c-.7 1-1.9.8-2.7-.5-.6-1-.8-1.1-1.5-1.2q1.5-1.5 2.8.4c.6 1 .8 1.2 1.5 1.3", "M93 32.5c-.8 1-2 .7-2.7-.6q-.6-1.3-1.4-1.3 1.5-1.5 2.7.5c.6 1 .8 1.2 1.5 1.4", "M95 32.3q-1.6 1.4-2.7-.8c-.4-1.1-.6-1.3-1.2-1.5q1.6-1.3 2.6.9c.5 1 .6 1.2 1.3 1.4", "M97 32.2q-1.6 1.2-2.6-1-.5-1.4-1.2-1.5 1.6-1.2 2.6 1c.4 1 .5 1.3 1.2 1.5", "M99 32.2q-1.6 1-2.5-1c-.4-1.2-.5-1.4-1.2-1.7q1.7-1.1 2.6 1.1c.4 1.2.5 1.4 1.1 1.6", "M101 32.5q-2 .9-2.5-1.4c-.3-1.1-.4-1.3-1-1.7q1.8-.9 2.5 1.4.1 1.4 1 1.7", "M103 32.8q-2 .8-2.4-1.5c-.2-1.2-.3-1.4-1-1.7q2-.9 2.4 1.4c.2 1.2.3 1.4 1 1.8", "M104.8 33.3q-2 .6-2.2-1.7c0-1.2-.2-1.4-.7-1.8q2-.7 2.2 1.7c0 1.1.1 1.4.7 1.8", "M106.7 33.8q-1.9.6-2.1-1.8c0-1.2 0-1.4-.6-1.8q1.9-.6 2.1 1.8c0 1.2 0 1.4.6 1.8", "M108.6 34.5q-2 .5-2-1.9c0-1.2 0-1.4-.6-1.9q2-.5 2 2c0 1.1 0 1.3.6 1.8", "M110.4 35.4q-2 .3-1.9-2.1c.2-1.2.2-1.4-.3-2q2-.2 1.8 2.2c-.1 1.1-.1 1.4.3 1.9", "M112.1 36.3q-2 .3-1.7-2.2c.2-1.1.2-1.4-.2-1.9q2-.2 1.7 2.2c-.2 1.2-.2 1.4.2 2", "M113.7 37.4q-2 0-1.5-2.3c.3-1.2.4-1.4 0-2q2 .1 1.5 2.4c-.3 1.1-.4 1.3 0 2", "M115.4 38.6q-2.1-.1-1.4-2.4c.3-1.2.4-1.4 0-2q2 .2 1.4 2.4c-.4 1.2-.4 1.4 0 2", "M117 39.9q-2.2-.2-1.4-2.5c.4-1.1.5-1.3.1-2q2.2.2 1.3 2.5c-.4 1.1-.4 1.3 0 2", "M118.3 41.3q-2.2-.5-1-2.6c.4-1 .5-1.3.2-2q2.1.5 1 2.7c-.4 1-.5 1.2-.2 1.9", "M119.6 42.7q-2-.5-.9-2.6c.6-1 .6-1.2.4-1.9q2 .5 1 2.6c-.6 1-.7 1.3-.5 2", "M120.8 44.3c-1.3-.3-1.5-1.5-.7-2.7.7-1 .8-1.2.6-1.8q2 .6.7 2.7c-.7 1-.8 1.1-.6 1.8", "M122 46q-2-.9-.6-2.8c.7-1 .8-1.1.6-1.8q2 .8.6 2.7c-.7 1-.8 1.2-.7 1.9", "M123 47.7q-1.9-.9-.5-2.8c.8-.9.9-1.1.8-1.8q1.9.9.4 2.8c-.8.9-.8 1-.7 1.8", "M123.8 49.4c-1.3-.5-1.3-1.7-.2-2.7.8-.9 1-1 1-1.7 1.1.5 1.1 1.7 0 2.7-.8.9-.9 1-.8 1.7", "M124.5 51.3q-1.6-1.1 0-2.8c1-.8 1-1 1-1.7q1.8 1.2 0 2.8c-.8.8-1 1-1 1.7", "M125 53.2q-1.5-1.4.3-2.8c1-.7 1.1-.9 1.2-1.6q1.6 1.3-.3 2.8c-1 .7-1 .9-1.1 1.6", "M125.6 55q-1.5-1.2.4-2.7c1-.6 1.1-.8 1.2-1.5q1.6 1.4-.4 2.8c-1 .6-1.1.8-1.2 1.5", "M126 57c-1-.8-.8-2 .5-2.7 1-.6 1.2-.7 1.3-1.4 1 .8.8 2-.5 2.7-1 .6-1.2.8-1.3 1.5", "M126.1 59q-1.3-1.6.8-2.7c1-.5 1.3-.6 1.5-1.3q1.3 1.6-.8 2.7c-1 .5-1.3.6-1.5 1.3", "M126.3 61q-1.3-1.6.9-2.7c1-.4 1.3-.5 1.5-1.2q1.3 1.6-1 2.6c-1 .5-1.2.6-1.4 1.3", "M126.2 63q-1.2-1.9 1.1-2.6c1.2-.4 1.3-.5 1.6-1.1q1.1 1.6-1.1 2.5c-1.2.4-1.3.5-1.6 1.1", "M126 65q-1-2 1.3-2.5c1.1-.3 1.3-.5 1.6-1q1 1.6-1.2 2.4c-1.2.3-1.4.4-1.7 1", "M125.7 66.9q-.9-1.9 1.4-2.4c1.2-.2 1.4-.3 1.8-1q.8 2-1.5 2.5c-1.2.2-1.4.3-1.7.9", "M125.2 68.8q-.8-1.9 1.6-2.3c1.2-.1 1.4-.2 1.8-.8q.8 1.9-1.6 2.3c-1.2.1-1.4.2-1.8.8", "M124.6 70.7q-.6-2 1.8-2.2c1.2 0 1.4 0 1.8-.6q.7 1.9-1.8 2.1c-1.1 0-1.4.1-1.8.7", "M123.9 72.5q-.5-2 2-2c1.1 0 1.3 0 1.8-.5q.5 2-2 2c-1.1 0-1.3 0-1.8.5", "M123 74.3q-.3-2 2-1.9c1.3 0 1.5 0 2-.4q.4 2-2 1.9c-1.2-.1-1.4 0-2 .4", "M122 76q-.2-2 2.2-1.7c1.2.1 1.4.1 2-.3q.2 2-2.2 1.8c-1.1-.2-1.4-.2-2 .2", "M121 77.7q-.1-2 2.3-1.6c1.1.3 1.4.3 2-.2q0 2.2-2.4 1.6c-1.1-.2-1.3-.2-2 .2", "M119.8 79.3q.2-2.2 2.4-1.5c1.1.4 1.4.4 2 0q-.2 2.1-2.4 1.5c-1.2-.4-1.4-.4-2 0", "M118.5 80.7q.1-2 2.5-1.2c1.1.4 1.3.4 2 .1q-.2 2-2.5 1.3c-1.2-.5-1.4-.5-2-.2", "M117.1 82.1q.3-2 2.6-1c1 .5 1.3.5 2 .2q-.4 2.1-2.7 1.1c-1-.5-1.2-.5-1.9-.3", "M115.6 83.5q.4-2 2.7-1c1 .6 1.2.6 1.9.4q-.5 2-2.7 1c-1-.6-1.2-.6-1.9-.4", "M114 84.7q.6-2 2.7-.8c1 .6 1.2.7 2 .5q-.7 2-2.8.8c-1-.6-1.2-.7-1.9-.5", "M112.4 85.8c.3-1.3 1.5-1.5 2.7-.6 1 .7 1.2.8 1.8.6-.3 1.3-1.5 1.5-2.7.6-1-.7-1.2-.8-1.8-.6m-23.6 2.5q1 .4 1 1.9c-.2 1-.2 1.3.3 1.7q-2 .4-1.8-1.8c0-1 0-1.2-.2-1.6z", "M89.4 88.6q1.9-.6 2 1.6c.2 1.1.2 1.3.7 1.7q-1.8.6-2-1.6c-.1-1-.2-1.3-.7-1.7m11.6-3.2q1.5-1 2.4 1c.3 1 .5 1.2 1 1.5q-1.5 1-2.4-1c-.3-1-.5-1.2-1-1.5", "M102.8 84.9q1.7-1 2.3 1.2.3 1.3 1 1.6-1.7.9-2.3-1.2c-.3-1.1-.4-1.3-1-1.6", "M104.8 84.5q1.8-.7 2.1 1.5.2 1.2.5 1.5l-.2.1-.3.3q-1 0-1.4-1.7c-.1-1.1-.2-1.3-.7-1.7m2.1-.1q2-.5 1.8 1.8v1l-1.2.2-.2-1.2c0-1.1 0-1.3-.4-1.8m2.1.3q1.7 0 1.5 1.7h-.6q-.4 0-.9.4v-.3c.4-1 .4-1.3 0-1.8m2.1.7h.4l-.3.2zm2.6 3.1-.6.8c-.8.8-1 1-1 1.6q-.7-.3-.7-.9l.3-.5h.6q.6 0 1-.4 0-.3.4-.6", "M114.4 88.4c1 .8.7 1.9-.6 2.5-1 .6-1.1.7-1.2 1.4q-1.4-1.5.5-2.6 1.3-.6 1.3-1.3", "M115.3 90.2q1 1.6-1 2.5c-1 .4-1.2.5-1.5 1.1q-1.2-1.6 1-2.5c1-.3 1.2-.5 1.5-1", "M115.9 92.3q.8 1.8-1.5 2.2c-1.2.1-1.4.2-1.7.8q-.8-1.8 1.5-2.2c1-.2 1.3-.2 1.7-.8m-4.2 9.4q-1.4 1.4-2.7-.4c-.6-1-.8-1-1.5-1.1q1.3-1.5 2.7.3c.6 1 .8 1.1 1.5 1.2", "M109.8 102.7q-1.6 1.3-2.6-.9c-.4-1-.5-1.2-1.2-1.5q1.6-1.2 2.6 1c.4 1 .5 1.2 1.2 1.4", "M107.8 103.3c-1 .7-2 0-2.4-1.3-.2-1.1-.3-1.3-1-1.7q1.9-.8 2.4 1.3c.3 1.1.4 1.3 1 1.7", "M105.8 103.5q-1.8.7-2.2-1.6c-.1-1.1-.2-1.3-.7-1.7q1.8-.7 2.2 1.5c.1 1.2.2 1.4.7 1.8", "M103.9 103.4q-2 .6-2-1.8c0-1.1-.1-1.3-.6-1.7q1.9-.6 2 1.7c0 1.2 0 1.4.6 1.8", "M101.9 103.2q-2 .3-1.8-2V100h.4l.8-.2q.3.6.3 1.5c-.2 1.1-.2 1.4.3 1.9m-2-4q.6 0 .9.2h-.3z", "M100 102.7q-2 .1-1.6-2h.4q.6 0 1-.4l.1-.2v.7c-.3 1.1-.3 1.3.1 1.9m-1.5-2.7v-.7l.5.3.4.2-.6.3zm.3-1.4q.6 0 1 .6l-.5-.1z", "M98.2 102q-.9 0-1.3-.5h.2l.9-.3zm-2.9-3.8q.1-.7-.2-1.2.9 0 1.3.4-.4 0-.7.4zm-.6 2.2q-.8 0-1-.7h.3l.6.6zM93.5 99v-.6c.2-1.1.2-1.4-.2-2q1.8 0 1.7 2-.6 0-1 .3l-.2.3zm1.4 0v.5h-.2l-.4-.2z", "M93.6 99.8H93l-.4-.1h.1l.6-.3zm-1.5-.5q-.5-.5-.3-1.6c.2-1.1.1-1.3-.3-1.8q2-.3 1.8 2v1a2 2 0 0 0-1.2.4", "M92.1 99.2q-1.9.6-2-1.8c0-1.1-.1-1.3-.6-1.8q1.9-.5 2 1.8c0 1.2.1 1.4.6 1.8", "M90.6 98.8q-1.7.9-2.3-1.4c-.2-1.2-.3-1.4-.9-1.8q1.9-.8 2.4 1.5c.1 1.2.2 1.4.8 1.7", "M89 98.7q-1.6 1-2.5-1.2c-.3-1.1-.4-1.3-1-1.6q1.6-1.1 2.4 1.2c.4 1.1.5 1.3 1.1 1.6m-6.9 2.8q-.2 2.1-2.5 1.2c-1-.5-1.3-.5-2-.3q.3-2 2.6-1.1c1 .5 1.3.5 2 .2", "M81.1 102.8q0 1.5-1.3 1.5l-1.7-.1-1.5-.4q.2-1.6 2.5-1c1.2.3 1.4.4 2 0m24-13.9q1.4-1.6 2.8.2c.7 1 .9 1.1 1.6 1.2-.8 1-2 1-2.8-.3-.7-1-.9-1-1.6-1.1", "M103.3 89.1q1.6-1.4 2.8.6c.6 1 .7 1.1 1.4 1.3-.8 1-2 .7-2.7-.6-.6-1-.8-1.2-1.5-1.3", "m101.6 89 .9-.1.4-.3q.8.2 1.3 1.4c.5 1 .6 1.2 1.3 1.5q-1.6 1.2-2.7-1c-.4-1-.5-1.2-1.2-1.4", "M101.8 89q.4.4.5 1c.3 1.2.4 1.4 1 1.7q-1.7 1-2.4-1.2l-.3-1h.3l.6-.5z", "M100.4 89.6v.3c.2 1.2.3 1.4.9 1.8q-1.7.8-2.3-1.4l.3-.1.6-.5v-.1zm-1.8.8q0 .7.5 1-1 .3-1.6-.4.3 0 .6-.4l.3-.2zm-3.3-3.9q.9-.1 1.3.4l-1 .5q0-.5-.3-1", "M93.4 85.7q2-.4 1.9 1.8h-.7l-.6.5-.2-.1v-.3c0-1.2 0-1.4-.4-2m-2.1-.4q1.9-.6 2.2 1.7v1h-.4l-.6.4h-.1v-.1l-.3-.3-.1-.9c-.1-1.1-.2-1.4-.7-1.8", "M89.2 85q1.8-.9 2.4 1.5c.2 1.1.3 1.3.9 1.7h-.9l-.5.1q-.8-.3-1-1.6c-.2-1.1-.3-1.3-1-1.7", "M87 85.1q1.8-1.1 2.6 1.1c.4 1.2.5 1.3 1.2 1.6Q89 89 88.2 86.7c-.4-1.1-.5-1.3-1.1-1.6M79 92q-.3-2.1 2.1-1.8c1.2.2 1.4.2 2-.3q.2 2.1-2.2 1.8c-1.2-.2-1.4-.2-2 .3", "M78.6 94.3q-.8-1.9 1.6-2.3c1.2-.2 1.4-.2 1.8-.8q.8 1.8-1.6 2.3c-1.2.1-1.4.2-1.8.8", "M79.3 96.7q-1.4-1.6.6-2.7c1-.6 1.2-.7 1.4-1.4q1.5 1.5-.7 2.7c-1 .6-1.2.7-1.3 1.4", "M80.1 98.5q-1.3-1 .3-2.6c.8-.8 1-1 1-1.7 1.1.6 1 1.8 0 2.8q-.9.7-1 1.2z", "m81.1 97.9.2-.3c.6-1 .7-1.1.5-1.8q1 .3 1.2 1h-.3q-.4 0-.9.4-.3.1-.4.6h-.1zm2.7 3.7-.7-.1.2-.3.2-.3h.1zm2.2.8q-2 .3-2-1.7.3 0 .5-.4l.2-.3h.2q.4 0 .7-.2v.8c-.2 1.1-.1 1.3.3 1.9", "M88.1 102.8q-1.8.7-2.2-1.7 0-1-.3-1.3l.2-.2.2-.1h.8q.5.5.6 1.5c.1 1.2.2 1.4.7 1.8m-3-3.4.2-.1z", "M90.3 102.8q-1.7 1-2.5-1.3c-.3-1.1-.4-1.3-1-1.6q1.8-1 2.5 1.3.3 1.3 1 1.6", "M92.4 102.5q-1.6 1.3-2.6-.9c-.5-1-.6-1.3-1.3-1.5q1.6-1.3 2.7 1c.4 1 .5 1.2 1.2 1.4", "M94.4 102c-.8 1-2 .7-2.7-.6-.6-1-.7-1.2-1.4-1.3q1.5-1.4 2.7.6.7 1.3 1.4 1.3m9.1-3.5c-.8 1.1-2 .9-2.8-.4-.6-1-.8-1.1-1.5-1.2q1.4-1.5 2.8.4c.6 1 .8 1.1 1.5 1.2", "M105.2 98.3q-1.5 1.5-2.7-.7-.6-1.3-1.3-1.3 1.5-1.4 2.7.6c.5 1 .6 1.3 1.3 1.4", "M107 98.2q-1.6 1.4-2.6-.9c-.5-1-.6-1.3-1.2-1.5q1.6-1.3 2.6 1 .5 1.3 1.2 1.4", "M108.8 98.5q-1.8 1-2.5-1.3c-.3-1.2-.4-1.3-1-1.7q1.6-1 2.5 1.3c.2 1.1.3 1.3 1 1.7", "M109 98.9q-.6-.4-.8-1.6c-.2-1.2-.2-1.4-.8-1.7q1.8-.9 2.3 1.5 0 1 .3 1.3h-.1q-.4 0-.9.5m1-.7v-.6c.1-1.1 0-1.4-.4-1.9q1.3-.4 1.8.8l-.4.5v.4h-.1zm4.7 3.4q-1.2 0-1.5-.9l.3-.3.1-.4h.1l.8-.7.2-.7.1-.4q.3.6 0 1.5c-.4 1-.5 1.3-.1 2", "M116 103q-2.2-.5-1-2.6c.5-1 .5-1.3.3-2q2 .5 1 2.7c-.6 1-.6 1.2-.4 1.9", "M116.8 104.5q-1.9-.8-.6-2.7c.7-1 .8-1.2.6-1.9q2 .8.6 2.7c-.6 1-.7 1.2-.6 1.9", "M117.4 104.4q-.5 0-.2-.8 1-1.2 1-2c.7.3 1.5 1.4 1.4 1.9 0 .4-1.4.7-2.2.9", "m118.1 111.8.5 1q-2.8-3-2-5.4 2.2.5 5.2-.9 1.8 2.1.9 4.9l-.6-1.4v1.4l-.5-1.4-.2 1.8-.9-1.5.4 1.8-.8-.8v.9l-.4-.3v.6l-1.2-1.3.2 1.1zM80 108q-.3 0-.2-.4t-.4-.5h-.9q-1.5 0-3-.6-.6-.1-.6-.7l-.8 1q-.5.3-.7.9-.6 1.5-.1 3.3l.6-1.2v1.2l.7-1.3.2 1.7.8-1.6-.3 1.8.8-.8v1l.5-.5-.2.6 1.4-1.1-.2 1 .7-.5-.4.9 1.4-1.9q1.1-1.9.7-2.3m41.3-2.7q.3.7-.2 1a8 8 0 0 1-4.5.5q-.3 0-.4-.3-.2-.7 0-1.3 0-.4.7-.4 1.3-.2 2.2-.6t1.5 0z", "m80.5 105.2-.1 1q-.4.5-1.4.5-1.5 0-3.1-.6-.5 0-.5-.7.2-.6.6-1t1-.2q1.2.4 2.4.4 1-.1 1 .6M116 94.6q.2 1.9-2.1 1.7c-1.1-.2-1.3-.2-1.8.2q-.3-1.9 2-1.7c1.1.2 1.3.2 1.9-.2", "M115.5 96.6q-.1 2-2.4 1.3c-1-.4-1.3-.4-1.9-.1q.2-2 2.4-1.3c1 .4 1.3.5 1.9.1m-2.2 3.6q-1 1.8-2.7.3c-.8-.8-1-1-1.7-.9q.9-1.7 2.7-.2c.8.8 1 1 1.7.8", "M114.5 98.6q-.5 1.9-2.5.7c-1-.6-1.2-.7-1.8-.5q.5-1.9 2.5-.7c1 .6 1.2.6 1.8.5m-18.1 2.7c-.7 1-1.9 1-2.8-.3-.7-1-.8-1-1.5-1.1q1.2-1.7 2.7.2c.7 1 .9 1.1 1.6 1.2", "M98.3 100.3q-1.2 1.8-2.8 0c-.8-.8-1-1-1.7-.9q1-1.7 2.8 0c.8.8 1 1 1.7 1", "M100 99.5q-1.2 1.7-2.8 0c-.8-.9-1-1-1.7-1 .6-1.2 1.8-1 2.8 0 .8 1 1 1 1.7 1", "M101.7 99q-1.2 1.6-2.8-.3c-.7-.9-.9-1-1.6-1q1.4-1.7 2.8.1c.7 1 .9 1.1 1.6 1.2m-21.3-.3q-1.7-1.1 0-2.8c.8-.8 1-1 1-1.7 1.1.6 1 1.8 0 2.8-.9.8-1 1-1 1.7m7.1 0Q86 100 84.8 98c-.5-1-.7-1.1-1.4-1.3q1.6-1.4 2.7.6c.6 1 .7 1.2 1.4 1.4", "M86 98.9q-1 1.6-2.7 0c-.8-.9-1-1-1.7-1 .6-1.2 1.8-1.1 2.8 0 .8.9 1 1 1.6 1", "M84.6 99.5c-.4 1.3-1.6 1.4-2.7.5-1-.8-1.1-.9-1.8-.8.4-1.2 1.6-1.3 2.7-.4 1 .8 1.1.8 1.8.7", "M83.3 100.4q-.6 2-2.7.9c-1-.7-1.2-.7-1.9-.5q.6-2 2.7-.8c1 .6 1.2.6 1.9.4M85 85.7c.8-1 2-.8 2.7.6.6 1 .7 1.1 1.4 1.3q-1.5 1.4-2.7-.6c-.6-1-.8-1.2-1.5-1.3", "M83 86.6c.6-1.1 1.8-1 2.7 0 .8 1 1 1.1 1.7 1.2q-1.2 1.6-2.8-.1c-.8-1-1-1-1.6-1.1", "M81.2 88.1q.8-2 2.7-.6c1 .7 1.2.7 1.9.6q-.7 2-2.7.6c-1-.6-1.2-.7-1.9-.6", "M79.9 90q.1-2.2 2.5-1.3c1 .4 1.3.5 2 .1q-.3 2-2.6 1.3c-1-.5-1.3-.5-2-.2M91 88.7q1.8-.8 2.3 1.3c.2 1.1.2 1.3.8 1.6-1 .7-2 0-2.2-1.3q-.2-1.3-.9-1.6m8.1-2.6q1.6-1.2 2.5.8c.5 1 .6 1.1 1.3 1.3q-1.6 1.4-2.6-.7c-.4-1-.5-1.2-1.2-1.4", "M92.6 88.6q1.6-1 2.4 1c.3 1 .4 1.2 1 1.5q-1.6 1-2.3-1-.4-1.3-1-1.5", "M94.2 88.2q1.6-1.1 2.5.8c.5 1 .6 1.2 1.2 1.4q-1.6 1.3-2.5-.8-.4-1.3-1.2-1.4", "M95.8 87.7q1.3-1.3 2.5.6c.6 1 .7 1 1.3 1.2q-1.3 1.4-2.5-.5c-.6-1-.7-1.1-1.3-1.3", "M97.4 87c.8-1 1.9-.7 2.5.5.6 1 .7 1.1 1.4 1.3q-1.5 1.3-2.6-.6c-.5-1-.7-1.1-1.3-1.3m13.2-.2c.5-1.2 1.7-1.3 2.8-.3 1 .7 1.1.8 1.8.7q-.8 2-2.8.4c-.9-.8-1-.9-1.8-.8", "M108.9 87.6q1-1.7 2.8-.2c.8.8 1 1 1.7 1q-1 1.6-2.8 0c-.8-.7-1-.9-1.7-.8", "M107 88.4q1.1-1.8 2.8 0c.8.8 1 .9 1.7.9q-1 1.7-2.8 0c-.8-.8-1-1-1.7-1", "M19.3 47.6q1.2 11.4.6 22.2 1 5 5 4a8 8 0 0 1-3.4-2.6q-.3-2.7 1-5.8a5 5 0 0 1 4.1-3l3.6-.4q4.5-.5 5.8-3.8a8 8 0 0 1-.8 5q-1.2 2-4.7 2.3l-4.8.4q-2.1.1-2.9 1.6.9 3.3 6.1 3.7a8 8 0 0 0 8-4q.5 3.3-1.6 5.5a12 12 0 0 1-5.6 3.7q1 2.8 4.8 2 4-1.5 4.1-4L38 54.2l2-3.2q12.8 5 8 20 .2-14.7-8.3-16l.3 20q0 4.5-4 6.8a7 7 0 0 1-3.8.8q-3.5-.7-3.6-6-5.6 1.7-9.1-1.4-.2 1.2.6 2.2a6 6 0 0 0 3.2 1.8l2 .8q2.7 1 1 4.8-3.5-2.8-6.8-1.7l-2 1.2q-2.5 1.6-4.9 1-2.1-.6-3.3-5.1-.6-4.7-.2-11 .7-16-2.1-20.6l2.5-3.1a58 58 0 0 1 2.2 15.7l-.1 11q-.8 8.6 2.7 9 2 .3 3.4-1 1.5-1.2 3-.8a6 6 0 0 1-2.3-2.8q-.9-2.7-.6-7.3.5-9-1-18.5zM.3 80.9q2-3.3 3.4-3.5h.1A6 6 0 0 1 8 78q-.5 1-2.1 2.2-2.2-1.3-4 0-.3 1.7 1.5 2 3 .4 5.8-.8l-.8 3q-4.1 0-7.7 3l-.2-1.3q.7-.8 1.7-1.4-1.6-1-2-2.5-.1-.8.2-1.3", "M181.7 69.5q4.9 3.2 3.3 7.5-3 5-7.5 3.7-1 4.2 3.1 4.4a15 15 0 0 0 8.1-3.2q0-4-1.2-7.8l-1.2-.6q1.5-2.4 3-4.2 1.9 4.1 3 8.5l-1.7-1.5q.6 3.3-.6 6a14 14 0 0 1-6.4 6q-5.3 2.5-7.5-1.2-1.6-2.8.4-6.8-3.3-1.5-7.2-2.2-8.8 4.5-12.4 2.7-2.6-2-.8-6.4a22 22 0 0 1-8.6 1.8q-6.1 0-8.6-2.1l-3.9 3 .3-1.8 2.5-2.2q-2-2-2-4.9a169 169 0 0 1-43.5 5.5 65 65 0 0 1-28.9-6.2q-5.2-3.2-6.9-1.4-1.5 2-3 8.1-1.5 4.2-4.9 4.4-5-.6-5-13.9 2.3 10.5 5.3 10 2.1-.7 2.9-5.1.3-2.3 1-4.4 2.7-6.5 7.6-2.7 2.5 2.1 6 3.6a90 90 0 0 0 29 4.6q20.7.4 43.6-6.8a7 7 0 0 0 2 6.4l6.5-5.6Q156.8 58 162 63q2.6 2.7-1 7.6-1.3 1.8-3.4 3-1.6 6.5 7.1 3-4.5-1.8-1.3-6.4 3.5-5 8.4-6.7l-.3-1.2h-.5q1.2-2.7 2.6-4.7l6.5 7.5q-2.4-1.1-4.8-1.9 2.3 3.3 6.5 6.3m-36.4 2.6-2.7-.8q5.5-5 11.5-6.2 4-.9 5.2 1.7.8 2.8-2 4.3a18 18 0 0 1-12 1m22-4.3a6 6 0 0 0-2.1 4.2q.8 1.4 4.2 2.4 5.6-3.5 4.4-7.8-3.6-.6-6.4 1.2m14.4 7.6q-1.3-2.5-5.2-6.3-.6 3.6-3.5 6.4 3.6 1.8 6.8 2.3 2.6 0 1.9-2.4", "m150.4 55.4 3 3-3 2.8-2.9-2.9zm35.6 6.4 3 3-3 2.8-3-2.9zM59.6 58.7l-2.7-2.6-2.6 2.6-3-2.9 3-2.9 2.6 2.6 2.7-2.6 2.9 3zM12.3 46.8q1.5 2 1.2 5.1a7 7 0 0 0 .1-6.8q-.8.7-1.3 1.7m157.7 12 3.5-2.3q2-2.9 3.1-5.9-4-.5-8 1.4l-1.3 4q2-2.1 4.8-2 1.5.5.8 1.4a30 30 0 0 1-6 3.4zm-9.2-7.4-1.2 1.6q-2.6 3.5-1.6 5 1 1.9 2.9 1.4a2.5 2.5 0 0 0 1.8-2.6q-2.2 1.2-3.2.1t1.5-4.7zm-17.1 7.5V58l-1.6 3.4q-.6 1.4-.1 2t1.6.3q1.4-.5 1.2-1.7-.5.5-1.1.5t-1-.5q-.3-1.2 1-3.2m13-6.6 2.4-2-15.8 4q-3.3 1-7 2.5l-2 2.3q6-2.8 12.1-4.2zm36.3-4.3q-3.7-.8-4.4 3.4-.6 3.9-1.7 4.2-1.3-5.4-4.4-5.9-1.3 0-1.6.8-.9 2-.6 3.4.9 1 2.7.5 2.2 0 2.4.6.7 1-2.6 4.2 3.9.2 6-3.5l1-2.2q1-2.5 2.7-1.2.5-2 .5-4.3m-1.2-5q-12.4 2.4-25 5.8l-3 2.9q13-4 26-6.8zM1.9 51q-.5 1.1-.1 2t1.5.5T5 51.3q-1 .5-1.7.3-.9-.4-.4-1.7l.7-1.6v-1zm-.4 13.1q5.8-2.6 12.2-4.1l9.2-2.6 1.6-1.5-11 3.1Q8 60.4 3 62.5zM5.6 68q-.9.5-1.3 1.2-.8 1.2-.6 2 .3 1.5 1.5 1.4.9 0 .9-.5-.6-1-2.1-1.1 0-.6.3-1 1.6-.1 2.5 1.1.1 1-.9 1.7-1 .8-2 .6t-1.2-1.2V71l.9-1.8q.6-.8 2-1.4zm-4.1-7.9q5.8-2.7 12.2-4.3l9.2-2.5 1.6-1.6-11 3.2Q8 56.2 3 58.3z", "M30.8 50.9q-1 1-1.8 2.6-.6 1.2 0 2.4l.3.8a30 30 0 0 1-14.7 7.2q5.1 1.9 15-6.6.7 1 0 2.5l1-1 .4-.8q.1-1-.2-2 1.2-1 2-2.6.9-2 0-2.8-.8-.9-2 .2m.3 1q-.5 0-1 .9t-.2 1.5l.6 1.2 1-1q.8-1 .6-1.8-.3-1-1-.8M98.5 0l3.2 9.9H112l-8.4 6 3.2 10-8.4-6.2-8.5 6.1 3.3-9.8-8.5-6.1h10.5zM73.6 17l1.7 5.1h5.5l-4.5 3.2 1.7 5.1-4.4-3.2-4.4 3.2 1.7-5.1-4.4-3.2H72zm48.4 0 1.7 5.1h5.4l-4.4 3.2 1.7 5.1-4.4-3.2-4.4 3.2 1.7-5.1-4.4-3.2h5.4zm13.4 14.8L137 37h5.5l-4.5 3 1.7 5.2-4.4-3.2-4.4 3.2 1.7-5.2-4.5-3.2h5.5zm-75.7 0 1.6 5.2h5.5l-4.4 3 1.7 5.2-4.4-3.2-4.4 3.2L57 40l-4.4-3H58zm3.3 47 1.7 5.2h5.5l-4.4 3.2 1.7 5.1-4.4-3.2-4.4 3.2 1.7-5.1-4.5-3.2h5.5zm68.2-.3 1.7 5.2h5.4l-4.4 3.1 1.7 5.2-4.4-3.2-4.4 3.2 1.7-5.2-4.4-3.1h5.4zM83.6 111l3.5 4.1 5-2-2.8 4.6 3.5 4.1-5.3-1.3-2.9 4.6-.4-5.4-5.2-1.3 5-2zm28.4 0-3.6 4.1-5-2 2.9 4.6-3.5 4.1 5.3-1.3 2.8 4.6.4-5.4 5.3-1.3-5-2zm32.8 1.8q-3.5-.1-5.2-1.6c-1.2-.9-2-2-2-6.3v-5.3q0-.5-.3-.8l-1.4-.2v-1.1h6.3v1.1q-1 0-1.4.2t-.3.8v7.3q.2 4.3 4.4 4.2 1.5-.1 2.3-1.3.7-1 .7-2.8v-7.4q0-.5-.2-.8l-1.5-.2v-1.1h5.7v1l-1.4.3q-.3.3-.3.8v7.4c0 3.8-3.2 5.7-5.5 5.7M43.4 97.5v1.1q1.7.1 1.9 1v10.8q0 .9-1.8 1v1.1H49v-1q-1 0-1.4-.3t-.3-.8V99.9l7.5 12.6h2V99.7q0-.9 1.8-1v-1.1H53v1q1 0 1.4.3t.3.8v8l-6.5-10.1z", "M101.7 37.8h-.7l-.1-.1h-.6l-.2-.1.4 1.7q1.4-.5 2.7-1.2L102 38h-.3m4 1.1 1.8 3 1.8-1.3zm2.4 4.2a37 37 0 0 1 3.7 11.7q3.7-1.2 7.2-3a23 23 0 0 0-8.7-10.5zm1 5.5-2-4.9a23 23 0 0 1-5.4 2.4l1 10.5a48 48 0 0 0 7.9-1.5q-.5-3.3-1.5-6.5m-2.6-6q-1-1.9-2.3-3.6-1.5.9-3.4 1.5l.8 4.4a22 22 0 0 0 5-2.2M112 56a37 37 0 0 1-.1 9.6q4.6-1.4 8.7-3.7v-4.7l-.1-.1v-.5h-.1V56l-.1-.2v-.3l-.2-.3q-.1-1.1-.6-2.3a49 49 0 0 1-7.5 3m-1 4.3-.2-4-1.6.4q-3 .8-6.3 1.1a115 115 0 0 1 0 9.7q3.5-.5 6.8-1.2l.9-.3q.4-2.8.4-5.7m.7 6.7a38 38 0 0 1-2.2 7.7q4.2-1 8-2.9 2.4-3.8 3-8.4a49 49 0 0 1-8.8 3.6m-2.6 5q.9-2.2 1.3-4.7l-.4.1a50 50 0 0 1-7.2 1.3L102 76q3-.3 5.9-.9zm-.2 4q-1.5 3-3.2 5.8a23 23 0 0 0 9.7-7l.2-.1.2-.3.2-.2.1-.2.2-.2v-.1q-3.5 1.5-7.4 2.4m-5.1 6.4q2.1-3 3.6-6-2.7.5-5.5.7l-1 5.8q1.5-.1 2.9-.5m-3.2-5.1h-6l1 5.8h4zm-3-1.2h3.2l.7-7.3a48 48 0 0 1-7.8 0l.8 7.2zm-4.2 1q-2.5 0-5-.6a29 29 0 0 0 5.2 6.3l.8.2zm-5.8-2 5.6.8-.7-7.2q-3.6-.4-7.1-1.3l-.5-.1a29 29 0 0 0 2.7 7.8m-.8 1q-4-.9-7.7-2.4 1 1.5 2.4 2.8a23 23 0 0 0 9.8 5.8q-2.5-2.9-4.5-6.2m-9-4.1q4 1.8 8.2 2.8l-.4-1Q84 70.7 83.5 67q-4.5-1.3-8.6-3.5.6 4.6 3 8.5zm5.5-6.3a30 30 0 0 1 .3-9.5q-4-1.2-7.8-3a23 23 0 0 0-1.1 8.6v.3q4 2.2 8.6 3.6m1-3.9q0 2.2.3 4.3l1 .2q3.4.9 6.7 1.3a104 104 0 0 1 0-9.7 48 48 0 0 1-7.5-1.4q-.5 2.6-.5 5.3m-.5-6.8a30 30 0 0 1 4-9.3 23 23 0 0 1-5.1-2.7l-1.3 1.2Q78 47.5 76.2 52q3.7 1.8 7.6 3m4-7a29 29 0 0 0-2.8 7.3l1.3.3q3 .7 6 1a110 110 0 0 1 1-9.7Q91 46.6 89 46zm.7-3.4 2.5-3-1-.2-3.5-1q-1.5.8-2.8 1.8 2.2 1.5 4.8 2.5m3.5-4.1 2.9-2.5v-.3a23 23 0 0 0-7 2 19 19 0 0 0 4.1.8m5.7-3-1.7 1-.4 1.8q2-.2 3.8-.7l-.5-2.2zM94.5 40l-.8.7h.6zm-2 1.8Q91 43.2 89.7 45q1.8.6 3.7.7l.7-4zm2.8-5.3H99q3 0 5.5 1 3.5 1 6.3 2.9l.4.2a24 24 0 0 1 8.8 10.9l.1.4q1 2.7 1.4 5.6v.5l.1.1v1.4l.1.4v2.9a24 24 0 0 1-21.3 21.6l-2.6.2h-.7q-1.3 0-2.5-.2h-.1a24 24 0 0 1-21-21.5l-.2-2.2v-2.3l.1-.2v-.4q.5-3 1.5-5.9l.1-.4a24 24 0 0 1 6.6-9.2l.3-.2a24 24 0 0 1 13.2-5.6m0 5.3-.6 4.1h.8a21 21 0 0 0 4.9-.5l-.8-4.3a21 21 0 0 1-4.3.8m-.8 5.3a112 112 0 0 0-1 9.8 51 51 0 0 0 8 0 109 109 0 0 0-1-10.3 22 22 0 0 1-6 .5m-1 11a108 108 0 0 0 0 9.7 50 50 0 0 0 8 0 107 107 0 0 0 .1-9.7 52 52 0 0 1-8.1 0m26.8-1.4v-.2zm1.5 4v.8z", "M97.6 36.2a24.2 24.2 0 1 1-24.2 24.1 24 24 0 0 1 24.2-24m0 30-.1.1h-.1v.3H99l.1-.1v-.1h.1v-.2.1H99v.1h-1v-.1h-.4m16.2-22q-3-3.2-7.2-5v.1l-.2.1v.1l-.1.1v.1l-.2-.2h-.1l-.3.1v.2h-.1v.2h-.3v-.1h-.1v-.3h-.3.2l.1-.2h.1v-.2h.6V39l-.2-.2h-.2l-.2.1h-.3v.3h-.1l-.2-.2h-.2l-.1.1h-.2V39h.2v-.1h.1v-.1h.2v-.1l-1.5-.5-.1.2h-.5v.2h-.5v.1h-.2v.1h-.1v-.1h-.1l-.1.2h-.2l-.2-.1v-.1h.2v-.1h-.1V38h.1v-.2h.1v-.1q-1.8-.4-3.7-.4h-.1v.2h-.1v.1h-.1v-.1h-.1v.2h-.1v.1h-.1v.1H97v.2l-.1.2h-.1v.2h.1l.1.1.1.1h.1l.2.1v.1l.1.2v.2l.2.1v.2l.1.1v.3l.3.1v.2h.2v.1h.1v.2l-.3-.1h-.2l-.1-.1h-.5.4v.1h.1l.1.1h.1v.2h.3v.2l.1.2h-.2l-.2.1h-.2v.2h-.4v.1h.6l.2.2h.3l-.1.1-.1.2h-.1.2v.3l-.1-.1H98v.1h.1v.5l-.2.1h-.1l-.1.1h-.1v.3h-.1v.2h-.1v.1h-.1l-.1.2v.2H97V44v.1l.1.1v.1l-.2.1h-.2v.2h.2v.3h-.2v.1h-.1v.2h-.1v.1h-.1v.1l-.1.1h-.4v.3h-.1v.2h-.2v.1h-.3v.2H95v.3h-.7v.1h-.6v.1h-.2v.2h-.2l-.1-.2-.1-.1v-.1H93v.5l-.1.1h-.1l-.1.1h-.2v.1h-.1v-.1.1H92v.1h-.3v.1h-.4v.2h-.2l-.2.1v.1h.1v.1l.1.2v.1h-.3l-.1-.1V48h-.1v-.4h.1v-.1h-.1v-.1h-.1v.1H90v-.2.1h-.2v.1h-.3v.1h-.3v.2l-.1.1h-.3v.1l-.1.2v.1l-.1.1-.2.1-.2.3v.6h.1l.1.2h.1l.1.2v.2l.2.2.1.1.2.1v.1h.1l.1.2h.1v.1h.2v.1l.1.1.1.2.1.2h.1l.1.2v.2h.1v.3l.1.2v.5l.1.2v.6h-.1v.2h-.1v.2H90l-.1.1h-.1l-.1.1v.1h-.2v.2h-.3l-.1.1h-.3v.1h-.3v.1h.1v.2h-.1l-.3-.2.3.3v.1h-.2l-.2-.2.1.1v.2l-.4.2v.2h-.2l-.1.1h-.1V55h.1l-.1-.1h-.1v-.1h-.1l-.1-.1h-.5v-.1l.1-.1v-.2h-.1l-.1.1h-.1V54h-.1v-.2h-.1v-.2H86v-.1l-.1-.1-.2-.1H85v-.5l-.2-.1h-.3l-.1.1v.8l-.1.1v.1h-.1v.2l-.1.1v.3l-.2.2v.8h.4v.4h.1v.1l.1.1.1.5v.2-.3h-.2v.1l.2.1v.1h.1l.2.1v.1h.5v.2l.3.2h.1l.1.2.2.2h.1l.1.1v.1l.2.3v1.2h.1l.2.2v.2l.3.3v.2H87v-.1h-.2l-.2.2v-.1l-.4-.2-.2-.2-.2-.1-.2-.1v-.1l-.3-.1v-.3l-.2-.2-.2-.2v-.2l-.1-.1v-.2l-.1-.2v-.6l-.1-.1v-.1l-.1-.1-.2-.2v-.2h-.1v-.1h-.1v-.1l-.1-.1v-.1h-.2v-.2h-.1V56h-.3v-.7h.1v-.2l.1-.3v.1h-.1v-.4l.1-.2V54h.1v-.5h-.1V53l-.1-.1-.1-.2v-.1.1h-.1v-.3l-.1-.2v-.4l-.1-.1v-.4H83v-.4l-.1-.1v-.2h-.1v-.2h-.2v.4l-.1.1h-.2v-.1.2h-.1v.1H82v.1l-.1.2h-.2v-.1l-.1.1h-.2v-.2l-.1.1V51l-.1.1v.1H81v-.7h.1v-.6l-.2-.2v-.2l-.1-.2v-.1.2h-.2v-.2h-.1.2V49l-.1-.1v-.1h-.2v-.1h-.1v.1l-.1-.1v-.2l-.1.2v-.2l-.1-.1v.2-.1l-.2-.2-.1-.1-.1-.2v-.3l-.1-.2v-.2h-.1v-.1l-.2-.2v-.1h-.1v.2h-.3v.3h-.2a23 23 0 0 0 2.6 29.3Q86.5 82 94 83.2V83h.3l.1-.1v-1.1l-.1-.2-.1-.3h-.1V81l-.1-.3V80l-.2-.2v-.2l-.2-.2v-.2l-.1-.3v-.1l-.2-.4-.3-.2V78l.2.2h.1v-.1l-.1-.2v-.1l-.1-.1h.1v.2h.1v.1h.1v.1h.1v-.5l-.2-.3v-.1l-.1-.2-.1-.2v-.4l.2-.2v-.7l.1-.3h.1v.4h.1v-.1h.1l.1-.3.2-.1.2-.1h.2v-.2h.1l.1-.1h.1l.4-.3h.6l.1-.1.2-.1h.2l.2-.1.2-.2h.9l.3-.2.2-.1v-.1l.2-.2v-.1l.1-.1V73h.1l.1-.1.2-.2V72l.1-.1h.1v-.1h.1v-.2h.1l.1.1v.1l.1.1v.2h.2v.1-.2h.1l.1-.1v-.1h-.1l-.1-.2v-.1h.7-.2.1v-.2l-.1-.1V71h.4l-.1-.1h.1v-.1h.2v-.2h.1v-.2h.1v.1h.2v-.3h.4V70h.4l.1.1.1.1.2.2.1.1v.4h.1v-.2h.1v-.1h.4v.1h.1v-.1h.1l.1.1h.1v-.1h.1-.1v-.1l-.1-.1v-.3h.1V70l.1-.1h.2v-.1h.1v-.5h.2v-.1h.2V69h1.1v-.4h-.3l-.1-.1v-.1h.2l.2.1v.1h.3v.1h.3l.2.1h.2v.1h.4l.2.1h.2l.2-.1h.1l-.1.1h.2v.1h.2v-.2h.1l.1.1h.1l.1.1-.3.3v.3l-.1-.1h-.1l-.2.1v.6l-.2.2v.2l.2.1v.1l.2.1v.1h.2v.1h.1v.1h.3v.1l.2.1h.1l.2.2.2.1h.2l.1.2h.2v.3h.2l.2.1h.1v.1h.4l.2-.2v-.2l.3-.3v-.7l.2-.2v-1.5h.2v-.1l-.1-.1v-.3h.1v-.3l.1-.2v-.2h.1l.1-.1h.1v.2h.1v.4h.1v.1h.2v.3l.1.2v.4h.1v.5l.1.1.2.1h.1v-.1h.2v.1l.3.2h.1l.1.1v.6l.1.2v.3h.1l.1.2h.1v.3l.1.2v.3l.1.2v.3h.1v.1h.1l.2.1h.1v.1h.3v.2h.2v.1h.3v.1h.2l.1.2.1.1h-.1v.2h.1l.1.1a22.7 22.7 0 0 0-1.8-30.2m-16.7 39h.5q4.2 0 8-1.4l-.2-.1h-.3l-.4-.2-.2-.1H103l-.2.1-.2.1-.3.2h-.5l-.1.1h-.8l-.2.2h-.2l-.3.2h-.2v.1l-.2.1v.2l-.1.1-.2.2h-.1l-.2.1h-.6l-.2-.1h-1.3zm.5-18.2.1-.3v-.1zm-.8 2h-.1v.1l.2.1h.2l.1.1h.1v.1h.1l.1.1h.3v-.2l-.1-.1h-.2V67l-.1-.1H97m2.6-5.1h-.2v.2-.1zv.1h.2v.1h-.1zM97 66.5v.2zm1.7-2V64l-.2.1v.3m-.3-.1v-.2zm-3.8 2.2h.3v.1h.2v-.2l.1-.1v-.1h-.4v.3zm-.4-.4h-.4v.1h.1l.1.1h.1v.2h.2l.1-.2h.1v-.2zm1 .5h.9l.1-.2v.1h.4v-.3h-.5v-.1h-.3l.1.2h.2l-.2.1h-.1v-.1H95zm-.3-3.5v.4h.1V63m0 0v.1h.1m7-2V61m0 .3v.1h.3-.1v-.2h-.2m1.5.8.2.1h.2V62zm.5-20.5v-.1h-.1m-.3-1.3h.2v-.2h-.2zm-.5 22.6v-.1h-.6l-.2.2v.2l.1-.1v.1h.1l.2.1h.9l.2.1h.1l.1.2h.2v-.2h-.1V63l-.2-.1h-.4v-.1zm.7-1.8h.2v.1l.1.1h.1l-.1-.2.1.1h.2l-.1-.1zm-4.1 5.9v.5h.1l.2-.1h.2v-.1h.1l.1-.2h.1v.1l.2-.1.3-.2h.3l.1-.1h.1l.1-.1h.1l.1-.1.1-.1h-1.2v.1h-.1l-.1.2h-.1l-.1.1h-.1l-.3.1v.1zm.1-.7h.2l.1-.1zm.3 0h.5v-.2h-.4zm1.1-3.7v-.3h-.1zm-.2 3.3h.5v.2h.1v-.1h-.4zm-.3-3.7h-.6v.2h.1l.2-.1zm0 0h.5zm2.6-1-.1-.2zm10.8 1.2h.5v-.1zm-10.9-23.5v-.2zm13.2 23.6h-.1v.2h.2zM102.1 44v.1h.1zv-.1h.1l.1-.1v.2l-.1.1h-.1v.1zv.1m-.2 16 .1.2v.3h.1v.4h.1v.1l.1.2h.2l-.1-.2-.1-.1v-.4h.3l.3.1h-.1v-.2h-.2l-.1-.1v-.1h.1l.2-.1v-.3h-.3v.2h-.2v.1h-.2l.2-.1v-.6h-.2v.3zm1.5-21.1v.1m-.3-.2v.1zm.2.6.2.1v.2l-.1-.1v.3l.1-.1h.3v.1h-.1v-.2h.1v.1l.1.1v.4h-.1v.6h-.1v.1h.3v-.3h.1v.4h.2V41h.1l.1-.2v-.2l.1-.2v-.1l.1-.1.2-.2v-.1h-.1v-.1h-.1l-.1-.1v-.2h-.3v-.1l-.1-.1h-.3v.1l-.1.1h-.1l-.2.1v.1zm-.2 3.5.1-.1h-.3zM116 62v.1h.1zm1.3-5.4v-.1m.3 6.4-.1-.1m-1.8 1.6h-.5v.1h.2l.2.2h.2l.1.1h.7v-.1h.2l.2-.1v-.1l.1-.1h.3v-.1l.1-.1V64l.1-.1v-.4h-.4v.4h-.1l-.2.1v.1l-.1.1h-.3l-.1.1h-.1V64l-.1.2h-.2l-.1.1zm2.6 3.6h.2zm-1.7-5.4.2.2h.2l.1.2h.1l.1.1h.1v.1l.2.2v.3l.1.1v.1h.1v.1l.1-.1v-.2l-.4-.3-.2-.1v-.1h-.2V63h-.1l-.1-.1h-.1v-.1h-.2zm1.3.3h-.1zm-10.4 5.3v-.1zm-1-3.4v-.5h-.1l-.1.2h-.1v.2l.1.1zm-1.2-.2v-.1zm.2-.2-.1.1v.1zv-.2zm.7.6v.2zl.1-.1zm3.4 6.2h-.2v.2h.1zm-.4-5.4v-.2h-.5l-.2.2v.3h.5zm-1.3 4v-.3h-.3v.3zm-5.6-8h-.3v.2h.4zm.1 1.5h-.2zm2.2 2.1v.2h-.1v.1l.1.1.1-.1.1-.1zm-.7-4h.2zm0-.1v-.1zm.1.3h.2v-.2zm.2 6.8.2-.2h.1V68h-.7v.2h.2zm-.6-.2h.3V68l-.1-.1h-.1zm.7-2.2h-.2v.1zm3.1-4h-.4 1zm0-.5h-.4.2v.2h.1l.2.1h.1zm5.8-9.3v-.1m-.3.5v-.1l.1-.1h-.2zm-8.1 8.6-.3.1h-.1v.3h-.1v.1h.5v.3h.1v.1l.1.1h.9l.2-.1-.1.1v.2h-.3v-.1h-.1l-.2.1v.1h-.5v.1h.1l.2.1.1.1v.4h.1v.1h.2l.1-.1V63h.1l.1-.1v.4h.2v.1h.4v.2l.3.2h.5l.1.1h.1l.2.1h.2l.1.1h.1l.3.2h.1l.1.1v.1h.2v.5h.2v.2h-.1v.2h.3v.1h-.1v.1h.1v.3l-.1.1v.1h.1l.1-.1.1.1h.3l.1-.1v.1l.3.2v.1h.1v.2h.2l.1.1h.8l.1.1h.2l.1-.1h.1l.1-.1v-.3h-.2l-.1-.1h-.4v-.1h.1v.1h.8V66h.1v-.3h-.1.1l.2.1h.6l.1.1h.3l.2.2h.1v.2l.2.1.1.2h.2v.3l.2.1h.1v.1l.1.1.1.1h.7v.1h.6v.1h.1v.1h.4l-.1-.1h.3-.2v-.1h-.2l-.1-.1h-.1v-.2h-.3V67h-.1v-.3h-.4l-.1-.1v-.2h-.2v-.3l-.2-.1-.1-.1-.1-.1-.2-.1v-.1l-.1-.1-.1-.2v-.1h.5V65l-.1-.1h-.1v-.1h-.2l-.5-.2h-.2l-.1-.1h-.1V64l-.3-.3h-.1l-.1-.1-.1-.1h-.1v-.1h-.4v-.1h-.1l-.2-.2h-.4l-.2-.1h-.2l-.1-.2h-.2l-.3-.2h-.3l-.3-.1h-.2l-.3-.1-.1-.1h-.2v-.1h-.1l-.1-.1-.4-.1h-.4l-.1.1v.1l-.1.1h-.3l-.1.1v.1h-.1l-.2.2v.1l-.2.2h-.4l-.1-.1v-.1h-.1v-.2h-.1v.1l-.1-.1-.1-.2v-.2l-.1-.2h.1v-.2l-.1-.1v-.1h-.4l-.1-.1-.1-.1h-.2l-.1-.1h-.3zm7.3 5.1h.2zm.3 0h-.2zm4.6.7h-.2v.1zm-5.5.8v-.2zm3.5-3.3h.2zm2.1 1.8v.2zm-.5.7v-.2zm.3.1h.2zM80.4 53.6v.1m-.7-6v-.1m-.2-.6v-.1zm-.3 0v.2zm1.2 1.7v-.2zm-.2 4.9v.3zv-.2h.1v-.8.5h-.1v.4zm-.5-6.3v.1zm4.2 6.5v.1zm6.6-5-.2.1v.5l.1.2h.7v-.1h.1v-.1h.1l.1-.2V49l.2-.2h.1v-.3h-1v.1h-.1zm-.5 10v-.3l-.2.1v.1zm.5 1.6v.6h.1v.6h.1l.2.1.1.1v.1l.1.1v.5l.1.3v.2h1v.3h.7V63l.1-.1.2.2h.7l.1.2v.3l.4-.1.5-.2v-.2h.1V63h.1v-.3h.1v-.4H95l.1-.1V62h.2v-.1h.2l.1-.2h.2V61l.1-.3h.1v-.1h.7v-.1l-.2-.1-.1-.1-.2-.1-.2-.2v-.1h.1v-.3H96v-.2h-.1v-.1h-.1v-.1l-.2-.2h.2v-.1h.2v-.1l-.1-.1v-.1h.6v-.1h.1l-.1-.2h-.1V58h.6v-.2h-.1l-.2-.1-.1-.1h-.3v-.2H96v-.1h.1v-.2h-.2V57l-.1-.1h-.1l-.1.2v-.2h-.1l-.1.2-.3.3v.2H95v.1h-.2l-.1.2v.2h-.5v.1l-.1.1h-.3v.3l-.2.2-.1.1-.1.1-.1.2h-.1l-.2.1-.4.1h-.2v.1h-.2v.2H92v.6h-.3l-.2-.1h-.3L91 60h-.2v.1l-.1.1h-.1zm-.9 2.6v.1h.3l.1-.2-.1-.1h-.3zm2.3-3.5v.1zm-4 1.9h-.2v-.1h-.1v.1zm-.2-1h-.2v.2h.1zm-.2 1v.2l.1-.1zm.6.9v.1h.2l.1.1v.1h.1v.2l.1.1h.2v.1h.1v-.2h.1v-.1h-.2l-.1-.2v-.2l-.1-.1zv.2m8-7-.2.2v.1h-.2v.3h.1V56h.1l.1-.1.1-.1.1-.1h.1l.1-.1.2-.3.1-.1h.2V55h.2v-.6l-.2.1v.4h-.1l-.2.2-.2.2v.1zm-6.8-.7v.1m0 10.4h-.7v.3h-.1l-.1.1H88h.4l.2.1h.2v.3h.5l.2.1.1.1H91l.2.1.3.2h.5v.1h1.2l.2.1h.2l.1.1h.3l-.1-.1V66l-.2-.1h-.8v-.2h-.1v-.3h-.6v-.1h-.3l-.1-.2h-.2v.2l-.1.1h-1.2v-.1l-.1-.1-.1-.1V65h-.5l-.1-.1v-.1h-.2zm-2.2-4v.1h.1zm12.8-15.5h-.1zm-1-3.7V42m-.2 9.9v-.2h-.1zm1.3.7h.2v-.3h-.1v.1zm1.3-13h.5v-.1h-.4m-1.1 13.6v.2l.1.1h.1v.1h.1v.1h.1v.3h.1v.1h.3-.1v-.5h-.1v-.1h-.6m-.1-7.5v-.2l-.1.1m-2.6.7.1.2v.1h.1l.1.2.1.2h.1V47l.1-.1.1-.1v-.1h.1v-.2l.1-.1V46l.1-.2.1-.1v-.4l-.1-.1H98l-.3.1v.1l-.1.1-.1.2-.3.5v.3zm-.1 4.6V51h-.1zl.1.3v.3h.1v.1h.1v.2h.4v.2l-.1.2v.2l.1.1h.4l.1-.1h.2l.1.2h.1l.1.1v.1h.1v-.4h.1v.2h.2v.1l.1.1v.1h.1l.1.1h.2v.2h.1v-.2l-.1-.1V53l-.1-.1-.1-.1.1-.1v-.1h-.2v-.1h-.1v.1h-.1v-.1l-.1-.1H99v.2h-.2l-.1-.1-.1-.2v-.4h-.1v-.5h.1v-.1h.3V51l.2-.3v-.3H99v-.2h-.1v-.4h.1v-.1h-.4l-.3-.1H98v.1l-.1.1v.8l-.1.1v.5h-.2zm1.5-9.1h-.1zm-17 16.1.3.3.2.1v.1l.1.1h.3v.1l.2.2v.2h.2v.3l.1.1h.2v.1l.4.2v.1l.1.2.1.3v.2l.1.1v.1h.1l.2.1.2.3.1.1.1.2.1.1v.2l.3.3v.3l.2.1v.1h.1v.1l.2.2.1.1.2.2.2.2v.1l.3.2h.2v.1l.1.1.2.2.2.2h.1l.1.2h.2v-.1h.2v.1h.1l.1-.1h.2v.1h.1v-1l.1-.1v-.3l.1-.1v-.3l-.3-.2-.2-.1-.1.1v-.3h-.1V62h-.1v-.2h-.3l-.1-.1H87l-.1-.2v-.3h.2V61H87v-.1h-.5v.1h-.2.2l.1-.1v-.1h-.1l-.2-.1-.2-.2v-.1l-.1-.1-.2-.1h-.1l-.1-.1V60l-.1-.1-.1-.1h-.1v.1h-.2v-.1H85v-.1l-.2-.2-.1-.1v-.1l-.1-.1h-.2l-.2-.3H84l-.1-.1-.1-.1h-.1v-.2l-.2-.2-.1-.1-.1-.2H83v-.1h-.6l-.2-.1-.1-.1h-.2zm1.9-4.8v.2zm-.1-.4v.2zM80 54.4v.2zm.8 2.4v.2h.1zm5.5 3.4H86zm0 .3h.2l-.1-.1zm-.1-.2v.2zm1 0H87v.1zm-1.5-.1V60h.1v-.2h-.1v.2m-2-4v.1zm-.2-2.3v-.1zm0 .4v.1l.1.1zm1.4 3.5v.1m-.4-.6v.1h.1zM81 48.9v.1m5.5 4.8v.1m.9.8v.2zm11-13.7-.1-.1H98zh.2zm-1 13.8v.1m.8 2.8H98zm-.6-3.8h-.2v.1zm-.2 4.3v-.1zm-.3 3.5-.1.2v.4l-.1.2v.1l-.1.1h-.1v.6h.3v.1l.2.2v.4l-.1.1v.4l.1.1h.6v-.1l-.1-.2V63l.1-.1h.1v-.1h.2v.5l.2.3h.2v.5h.2V64h.4v-.1h.1v-.2H99v-.1l-.1-.1h-.1V63l-.1-.1-.1-.2-.1-.1h-.1v-.1h-.1v-.1H98v-.1h.3l.2-.1h.1l.2-.2v-.2h.5v-.2h-.7l-.1.1h-.4l-.1.2v.1h-.3l-.1-.2h-.1l-.1-.1-.1-.1V61h.1v-.1h2.7v-.1h.1v-.1l.2-.1v-.1l.1-.2v-.1h-.3v.1l-.1.1-.1.1-.2.1h-1l-.2-.1h-.4v-.1h-.4v.1h-.1v.1h-.3v.1h-.1v.1h-.1v.4H97zv-.1zm.5-9.1v-.1h-.1m-13.3 9.6V62l-.1-.1v-.1h-.2v.4zm16.7-7.6v.3zm-1-.5v.3l-.2.1v.3l-.2.1v.3h.1l.1-.3v-.1h.1l.1-.1zm0 .7v.2h.4l-.1-.1zm-1 .2v.2h.1v.1l.1.1h.2v-.7h.1l.1-.2v-.1h-.3v.1l-.1.1v.4zm-.4 2h.2zm.1-3.8v.3zm.3 1.4.1-.1zm-6 22.9v-.2zv.2h.1zM95.7 56v.1m-11.1 6.6v-.1zh.1m.3.5V63l-.2-.2v.2zm-.3-.2v-.2h-.1zm10.7-6.8v.1zm0 .5h.2zm-5.1 2.6v.1m.5 2.5v.2h.1zm2.1 3.9h.5v-.1h.2v-.1h-.8zm-.2-1v.1m5.6-11.3V53h-.1v-.1H98l-.1-.1h-.3v.1l.1.1v.2h.1v.2h.1v.1h.1v.1h.1zm4.5-14.8v.1h.1zm.2 1.3v.1zm-.4 19.8v.2h.2zm.3-19.6h-.1v.1h.1m0 3.4v.1zm-3.4 18.7v.1M99 68h.2v-.1h.2v-.1h-.2v.1zm0-3.8v.2l-.1.1v.2h.1l.1-.1h.1V64h-.1zm19 2.7h-.3zM99 53.6v-.1m.6-.1-.2-.1v.4zv.1l.1.1h.1v.1-.3zm-.9.3h-.1v.1zv.7l-.1.1h.1l.3-.1v-.1h.1v-.1h.1l.1-.1V54h-.4v-.2zm2 1.1v.1zm-.5-.8h-.1m-.4-.6v-.1h-.1zm.3.6v.3h.2v.4l.2.1v-.1h.1v-.5l-.1-.1-.1-.1zm1.5 4.7.1-.2v-.1.2m.3 4.4h-.7v.2l.2.1h.1v.1h.3l.1-.1zm-1-8v.4h-.2v.1h-.2v.1l-.1.1h-.2v.1l-.1.1h-.2v.1h-.1v-.3h-.4v.1h-.1v.2h-.4l-.1.1v.2l-.1.2v.1h-.1v.1h.2v-.2l.1-.1.1-.1h.1v.1h.2v-.1l.1.1h.2v-.1h.3l.1.2v.7l.2.1h.1l.2.2h.1v-.1h.1v.2h.2v-.2h.1v-.3h-.1V57l.1-.1v-.1h.1v.1h.1v.2l.1.2v.1-.3h.1l.1-.1v-1h-.2l.1-.1v-.3h-.2v-.1l-.2-.1zm.3-16.6v.1m-3.8 15.2h-.1v.1h.1zM83 60.5l.2.1v.1h.1v-.3l-.2-.2h-.3zm.6 1v-.3zm-1.1-1.7-.2-.1h-.1v-.2H82v.2h.1l.2.1zm37 5-.2-.1h-.1v.3h.1v.1h.2v.3h.4v-.2l-.1-.1h-.1v-.2zm-.8 3.5"];
function makeLogo(parent, color) {
  const g = mk("g", { "data-w": 193, "data-h": 126 }, parent);
  for (const d of MARK)
    mk("path", { d, style: `fill:${color};fill-rule:evenodd;stroke:none` }, g);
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
  placeLogo(makeLogo(hub2, LOGO_GREEN), P, 0, 0, HUBT, LOGO_SIZE);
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
    label: "Twelve tiles lie crooked round the NU.ID hub; as the pointer nears it they slide into a tree and the links draw in.",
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
