import {
  at, frameAt, girthAt, isBloom, reachAt, tipRadius, touchesAt, upto,
  type Leaf, type Limb, type Organism,
} from "./organism";
import type { Language } from "./languages";

export type Mode = "light" | "dark";
export interface Theme {
  mode: Mode;
  paper: string;
  ink: string;
  soft: string;
  pulse: string;
  pigment: (l: Language) => string;
}
export const themes: Record<Mode, Theme> = {
  light: {
    mode: "light", paper: "#f6f5f1", ink: "#111110", soft: "#66645d", pulse: "#d2350f",
    pigment: (l) => l.light,
  },
  dark: {
    mode: "dark", paper: "#09090b", ink: "#e9e6dd", soft: "#99968d", pulse: "#ffd9a0",
    pigment: (l) => l.dark,
  },
};

/** World point (x, y) lands on the canvas at (x * k + ox, y * k + oy). */
export interface View { k: number; ox: number; oy: number }
export interface Rect { x: number; y: number; w: number; h: number }
export type Target = { leaf: Leaf; limb?: undefined } | { limb: Limb; leaf?: undefined };

const clamp01 = (v: number) => (v < 0 ? 0 : v > 1 ? 1 : v);
const outCubic = (t: number) => 1 - (1 - t) ** 3;
const PULSE = 0.95;

const mixCache = new Map<string, string>();
export function mix(a: string, b: string, t: number) {
  const key = a + b + t;
  let hit = mixCache.get(key);
  if (!hit) {
    const p = (h: string, i: number) => parseInt(h.slice(i, i + 2), 16);
    const c = [1, 3, 5].map((i) => Math.round(p(a, i) + (p(b, i) - p(a, i)) * t));
    hit = `rgb(${c.join(",")})`;
    mixCache.set(key, hit);
  }
  return hit;
}

/** Framing for a moment in time: everything grown so far, inside `area`. */
export function frameView(o: Organism, t: number, area: Rect): View {
  const u = clamp01(t / o.duration) * (o.boxCount - 1);
  const i = Math.min(o.boxCount - 2, Math.floor(u));
  const f = u - i;
  const v = [0, 1, 2, 3].map((k) => o.boxes[i * 4 + k] + (o.boxes[i * 4 + 4 + k] - o.boxes[i * 4 + k]) * f);
  const e = o.extent;
  const final = Math.min(area.w / (e.x1 - e.x0), area.h / (e.y1 - e.y0));
  const k = Math.min(area.w / (v[2] - v[0]), area.h / (v[3] - v[1]), final * 2.6, Math.min(area.w, area.h) / 105);
  return {
    k,
    ox: area.x + area.w / 2 - ((v[0] + v[2]) / 2) * k,
    oy: area.y + area.h / 2 - ((v[1] + v[3]) / 2) * k,
  };
}

export interface DrawOptions {
  view: View;
  time: number;
  theme: Theme;
  /** Device pixels per CSS pixel; hairlines are sized from this. */
  px: number;
  width: number;
  height: number;
  pulses?: boolean;
  focus?: Target | null;
  focusAmount?: number;
}

type Ctx = CanvasRenderingContext2D;

export function draw(ctx: Ctx, o: Organism, opt: DrawOptions) {
  const { view, theme, width, height } = opt;
  ctx.setTransform(1, 0, 0, 1, 0, 0);
  ctx.globalAlpha = 1;
  ctx.globalCompositeOperation = "source-over";
  ctx.fillStyle = theme.paper;
  ctx.fillRect(0, 0, width, height);
  ctx.setTransform(view.k, 0, 0, view.k, view.ox, view.oy);
  ctx.lineCap = "round";
  ctx.lineJoin = "round";

  const seen = {
    x0: -view.ox / view.k - 40, y0: -view.oy / view.k - 40,
    x1: (width - view.ox) / view.k + 40, y1: (height - view.oy) / view.k + 40,
  };
  drawStems(ctx, o, opt, seen);
  drawLimbs(ctx, o, opt, seen);
  drawTips(ctx, o, opt, seen);
  if (opt.pulses !== false) drawPulses(ctx, o, opt);

  const amount = opt.focusAmount ?? (opt.focus ? 1 : 0);
  if (opt.focus && amount > 0) {
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.globalAlpha = 0.78 * amount;
    ctx.fillStyle = theme.paper;
    ctx.fillRect(0, 0, width, height);
    ctx.setTransform(view.k, 0, 0, view.k, view.ox, view.oy);
    ctx.globalAlpha = amount;
    drawFocus(ctx, o, opt, opt.focus);
  }
  ctx.globalAlpha = 1;
}

type Seen = { x0: number; y0: number; x1: number; y1: number };
const hidden = (l: Leaf, s: Seen) => l.tx < s.x0 || l.tx > s.x1 || l.ty < s.y0 || l.ty > s.y1;

const growth = (l: Leaf, t: number) => outCubic(clamp01((t - l.start) / 1.05));

/** One capillary as a tapered sliver, grown to fraction g. */
function sliver(ctx: Ctx, l: Leaf, g: number, base: number, tip: number) {
  // De Casteljau split keeps the partial curve on the final path.
  const cx = l.bx + (l.cx - l.bx) * g;
  const cy = l.by + (l.cy - l.by) * g;
  const dx = l.cx + (l.tx - l.cx) * g;
  const dy = l.cy + (l.ty - l.cy) * g;
  const ex = cx + (dx - cx) * g;
  const ey = cy + (dy - cy) * g;
  let nx = -(ey - l.by);
  let ny = ex - l.bx;
  const n = Math.hypot(nx, ny) || 1;
  nx /= n;
  ny /= n;
  const m = base * 0.45 + tip * 0.55;
  ctx.moveTo(l.bx + nx * base, l.by + ny * base);
  ctx.quadraticCurveTo(cx + nx * m, cy + ny * m, ex + nx * tip, ey + ny * tip);
  ctx.lineTo(ex - nx * tip, ey - ny * tip);
  ctx.quadraticCurveTo(cx - nx * m, cy - ny * m, l.bx - nx * base, l.by - ny * base);
}

function drawStems(ctx: Ctx, o: Organism, { view, time, theme, px }: DrawOptions, seen: Seen) {
  const hair = px / view.k;
  const base = Math.max(0.3 * hair, 0.34);
  const tip = Math.max(0.2 * hair, 0.1);
  const ghosts: Leaf[] = [];
  for (const { lang, leaves } of o.byLanguage) {
    ctx.fillStyle = mix(theme.ink, theme.pigment(lang), 0.55);
    ctx.beginPath();
    for (const l of leaves) {
      if (time <= l.start || hidden(l, seen)) continue;
      if (time > l.deathTime) ghosts.push(l);
      else sliver(ctx, l, growth(l, time), base, tip);
    }
    ctx.fill();
  }
  // Deleted files wither to a dry stalk and leave the outline of their tip.
  ctx.lineWidth = Math.max(0.7 * hair, 0.16);
  ctx.strokeStyle = theme.ink;
  for (const l of ghosts) {
    const fade = clamp01((time - l.deathTime) / 1.4);
    ctx.globalAlpha = 0.85 - 0.68 * fade;
    ctx.beginPath();
    ctx.moveTo(l.bx, l.by);
    ctx.quadraticCurveTo(l.cx, l.cy, l.tx, l.ty);
    const r = 0.8 + 0.8 * fade;
    ctx.moveTo(l.tx + r, l.ty);
    ctx.arc(l.tx, l.ty, r, 0, Math.PI * 2);
    ctx.stroke();
  }
  ctx.globalAlpha = 1;
}

/** Fills a limb as one smooth tapering ribbon and engraves fibres along it. */
function ribbon(ctx: Ctx, limb: Limb, reach: number, girth: number, floor: number, socket: number, fused: number) {
  const n = limb.x.length;
  const ds = limb.length / (n - 1);
  const end = Math.min(n - 1, reach / ds);
  if (end < 0.4) return;
  const whole = Math.floor(end);
  const m = whole + (end > whole + 1e-3 ? 2 : 1);
  const lx = new Float32Array(m), ly = new Float32Array(m), rx = new Float32Array(m), ry = new Float32Array(m);
  const tipLen = Math.min(reach * 0.6, 12);
  // Leave the parent at a width that sits inside it, then settle to our own.
  const seat = Math.min(socket, girth * 1.12);
  const settle = Math.max(3, seat * 2.6);
  for (let j = 0; j < m; j++) {
    const i = Math.min(j, whole);
    const f = j > whole ? end - whole : 0;
    const x = f ? limb.x[i] + (limb.x[i + 1] - limb.x[i]) * f : limb.x[i];
    const y = f ? limb.y[i] + (limb.y[i + 1] - limb.y[i]) * f : limb.y[i];
    const s = (i + f) * ds;
    const point = fused + (1 - fused) * Math.sqrt(clamp01((reach - s) / tipLen));
    const own = girth * limb.taper[i];
    const k = Math.min(1, s / settle);
    const width = seat + (own - seat) * k * k * (3 - 2 * k);
    const r = Math.max(floor, width * (0.12 + 0.88 * point));
    const nx = -Math.sin(limb.a[i]) * r;
    const ny = Math.cos(limb.a[i]) * r;
    lx[j] = x + nx; ly[j] = y + ny; rx[j] = x - nx; ry[j] = y - ny;
  }
  ctx.beginPath();
  ctx.moveTo(lx[0], ly[0]);
  for (let j = 1; j < m - 1; j++) ctx.quadraticCurveTo(lx[j], ly[j], (lx[j] + lx[j + 1]) / 2, (ly[j] + ly[j + 1]) / 2);
  ctx.lineTo(lx[m - 1], ly[m - 1]);
  ctx.lineTo(rx[m - 1], ry[m - 1]);
  for (let j = m - 2; j > 0; j--) ctx.quadraticCurveTo(rx[j], ry[j], (rx[j] + rx[j - 1]) / 2, (ry[j] + ry[j - 1]) / 2);
  ctx.lineTo(rx[0], ry[0]);
  ctx.fill();
  const cap = Math.hypot(lx[0] - rx[0], ly[0] - ry[0]) / 2;
  ctx.beginPath();
  dotPath(ctx, limb.x[0], limb.y[0], cap);
  const e = m - 1;
  dotPath(ctx, (lx[e] + rx[e]) / 2, (ly[e] + ry[e]) / 2, Math.hypot(lx[e] - rx[e], ly[e] - ry[e]) / 2);
  ctx.fill();
  return { lx, ly, rx, ry, m };
}

/** Parent's radius at the point where this limb leaves it. */
function socketOf(o: Organism, limb: Limb, time: number) {
  const p = limb.parent!;
  if (!p.parent) return girthAt(o, limb, time) * 1.15;
  const i = Math.round((limb.slot / p.length) * (p.x.length - 1));
  return girthAt(o, p, time) * p.taper[Math.max(0, Math.min(p.x.length - 1, i))];
}

/** Near 1 while a limb ends in another limb, so the two read as one stem. */
function fusedAt(limb: Limb, time: number, reach: number) {
  const i = upto(limb.reachT, time) - 1;
  const bud = i >= 0 ? limb.buds[i] : undefined;
  if (!bud?.limb) return 0;
  const grownPast = i === limb.buds.length - 1 ? 0 : clamp01((reach - bud.limb.slot) / 6);
  return clamp01((time - bud.limb.start) / 0.8) * (1 - grownPast);
}

function drawLimbs(ctx: Ctx, o: Organism, { view, time, theme, px }: DrawOptions, seen: Seen) {
  const hair = px / view.k;
  let hub = 0;
  for (const limb of o.paint) {
    if (time <= limb.start) continue;
    const reach = reachAt(limb, time, o.speed);
    const last = limb.x.length - 1;
    const pad = limb.length;
    if (limb.x[0] + pad < seen.x0 || limb.x[0] - pad > seen.x1 || limb.y[0] + pad < seen.y0 || limb.y[0] - pad > seen.y1) {
      if (limb.x[last] < seen.x0 || limb.x[last] > seen.x1) continue;
    }
    const girth = girthAt(o, limb, time);
    const dead = time > limb.deathTime ? clamp01((time - limb.deathTime) / 1.6) : 0;
    ctx.globalAlpha = 1;
    ctx.fillStyle = dead ? mix(theme.ink, theme.paper, Math.round(dead * 16) / 20) : theme.ink;
    const edge = ribbon(ctx, limb, reach, girth * (1 - 0.6 * dead), Math.max(0.36 * hair, 0.32), socketOf(o, limb, time) * (1 - 0.6 * dead), fusedAt(limb, time, reach));
    if (limb.parent!.parent === null) hub = Math.max(hub, girth);
    if (!edge || dead) continue;
    // Vascular strands: visible only where the limb is wide enough to hold them.
    const strands = Math.min(7, Math.floor((girth * 2) / (hair * 3.2)));
    if (strands < 1 || girth < 1.1) continue;
    ctx.strokeStyle = theme.paper;
    ctx.lineWidth = Math.max(hair * 0.55, girth * 0.045);
    ctx.globalAlpha = theme.mode === "light" ? 0.5 : 0.62;
    ctx.beginPath();
    for (let q = 1; q <= strands; q++) {
      const u = q / (strands + 1);
      const stop = Math.floor(edge.m * (0.97 - 0.5 * Math.abs(u * 2 - 1) - 0.11 * ((q * 7) % 3)));
      for (let j = 1; j < stop; j++) {
        const x = edge.lx[j] + (edge.rx[j] - edge.lx[j]) * u;
        const y = edge.ly[j] + (edge.ry[j] - edge.ly[j]) * u;
        if (Math.hypot(edge.rx[j] - edge.lx[j], edge.ry[j] - edge.ly[j]) < hair * 3.4) break;
        if (j === 1) ctx.moveTo(x, y);
        else ctx.lineTo(x, y);
      }
    }
    ctx.stroke();
  }
  ctx.globalAlpha = 1;
  if (time > 0) {
    const r = Math.max(hub * 1.25, 1.4) * outCubic(clamp01(time / 0.5));
    ctx.fillStyle = theme.ink;
    ctx.beginPath();
    ctx.arc(0, 0, r, 0, Math.PI * 2);
    ctx.fill();
  }
}

function dotPath(ctx: Ctx, x: number, y: number, r: number) {
  ctx.moveTo(x + r, y);
  ctx.arc(x, y, r, 0, Math.PI * 2);
}

function drawTips(ctx: Ctx, o: Organism, { view, time, theme, px }: DrawOptions, seen: Seen) {
  const hair = px / view.k;
  const frame = frameAt(o, time);
  const line = Math.max(0.6 * hair, 0.14);
  for (const { lang, leaves } of o.byLanguage) {
    const blooms: { l: Leaf; r: number; n: number }[] = [];
    ctx.fillStyle = theme.pigment(lang);
    ctx.strokeStyle = theme.pigment(lang);
    ctx.lineWidth = line;
    const hollow = lang.form === "ring";
    ctx.beginPath();
    for (const l of leaves) {
      const age = time - l.start - 0.55;
      if (age <= 0 || time > l.deathTime || hidden(l, seen)) continue;
      const g = outCubic(clamp01(age / 0.7));
      const n = touchesAt(l, frame);
      const r = Math.max(tipRadius(n), 0.8 * hair) * g;
      if (isBloom(n)) {
        blooms.push({ l, r, n });
        continue;
      }
      if (lang.form === "disc") dotPath(ctx, l.tx, l.ty, r);
      else if (lang.form === "dot") dotPath(ctx, l.tx, l.ty, r * 0.72);
      else if (lang.form === "ring") dotPath(ctx, l.tx, l.ty, r * 0.95);
      else {
        const a = Math.atan2(l.ty - l.cy, l.tx - l.cx);
        if (lang.form === "seed") {
          ctx.moveTo(l.tx + Math.cos(a) * r * 1.55, l.ty + Math.sin(a) * r * 1.55);
          ctx.ellipse(l.tx, l.ty, r * 1.55, r * 0.68, a, 0, Math.PI * 2);
        } else {
          dotPath(ctx, l.tx, l.ty, r * 0.45);
          for (let q = 0; q < 6; q++) {
            const b = a + (q * Math.PI) / 3;
            const c = Math.cos(b) * r * 1.5, s = Math.sin(b) * r * 1.5;
            const w = 0.12 * r;
            ctx.moveTo(l.tx - s * w, l.ty + c * w);
            ctx.lineTo(l.tx + c, l.ty + s);
            ctx.lineTo(l.tx + s * w, l.ty - c * w);
          }
        }
      }
    }
    if (hollow) ctx.stroke();
    else ctx.fill();

    // Files that keep being worked on open: one stamen per commit.
    if (!blooms.length) continue;
    ctx.beginPath();
    for (const { l, r, n } of blooms) {
      const count = Math.min(n, 44, Math.max(6, Math.floor((r * 2.4) / hair)));
      const a0 = Math.atan2(l.ty - l.cy, l.tx - l.cx);
      for (let q = 0; q < count; q++) {
        const a = a0 + (q / count) * Math.PI * 2;
        const far = r * (q % 3 === 0 ? 1.12 : q % 3 === 1 ? 0.9 : 0.98);
        const near = r * (n < 12 ? 0.3 : 0.46);
        ctx.moveTo(l.tx + Math.cos(a) * near, l.ty + Math.sin(a) * near);
        ctx.lineTo(l.tx + Math.cos(a) * far, l.ty + Math.sin(a) * far);
      }
    }
    ctx.lineWidth = Math.max(0.5 * hair, 0.11);
    ctx.stroke();
    ctx.fillStyle = theme.pigment(lang);
    ctx.beginPath();
    for (const { l, r, n } of blooms) {
      dotPath(ctx, l.tx, l.ty, r * 0.34);
      if (r < 4 * hair) continue;
      const count = Math.min(n, 44, Math.max(6, Math.floor((r * 2.4) / hair)));
      const a0 = Math.atan2(l.ty - l.cy, l.tx - l.cx);
      for (let q = 0; q < count; q += 3) {
        const a = a0 + (q / count) * Math.PI * 2;
        dotPath(ctx, l.tx + Math.cos(a) * r * 1.12, l.ty + Math.sin(a) * r * 1.12, Math.max(0.12 * r ** 0.6, 0.45 * hair));
      }
    }
    ctx.fill();
  }
}

/** Root-to-tip polyline: x, y, distance triples. */
const routes = new WeakMap<Leaf, Float32Array>();
export function route(leaf: Leaf): Float32Array {
  const hit = routes.get(leaf);
  if (hit) return hit;
  const chain: { limb: Limb; until: number }[] = [];
  let until = leaf.slot;
  for (let limb: Limb | null = leaf.limb; limb && limb.parent; limb = limb.parent) {
    chain.unshift({ limb, until });
    until = limb.slot;
  }
  const pts: number[] = [];
  let d = 0;
  const push = (x: number, y: number) => {
    const n = pts.length;
    if (n) d += Math.hypot(x - pts[n - 3], y - pts[n - 2]);
    pts.push(x, y, d);
  };
  push(0, 0);
  for (const { limb, until: s } of chain) {
    const ds = limb.length / (limb.x.length - 1);
    for (let i = 0; i * ds < s; i += 2) push(limb.x[i], limb.y[i]);
    const [x, y] = at(limb, s);
    push(x, y);
  }
  for (let i = 1; i <= 6; i++) {
    const u = i / 6, v = 1 - u;
    push(v * v * leaf.bx + 2 * v * u * leaf.cx + u * u * leaf.tx, v * v * leaf.by + 2 * v * u * leaf.cy + u * u * leaf.ty);
  }
  const out = new Float32Array(pts);
  routes.set(leaf, out);
  return out;
}

function trace(ctx: Ctx, r: Float32Array, from: number, to: number) {
  let started = false;
  for (let i = 3; i < r.length; i += 3) {
    const d0 = r[i - 1], d1 = r[i + 2];
    if (d1 < from || d0 > to || d1 === d0) continue;
    if (!started) {
      const f = clamp01((from - d0) / (d1 - d0));
      ctx.moveTo(r[i - 3] + (r[i] - r[i - 3]) * f, r[i - 2] + (r[i + 1] - r[i - 2]) * f);
      started = true;
    }
    const f = clamp01((to - d0) / (d1 - d0));
    ctx.lineTo(r[i - 3] + (r[i] - r[i - 3]) * f, r[i - 2] + (r[i + 1] - r[i - 2]) * f);
  }
}

/** Commits travel from the root to the files they changed. */
function drawPulses(ctx: Ctx, o: Organism, { view, time, theme, px }: DrawOptions) {
  const hair = px / view.k;
  const last = upto(o.frameTime, time);
  const heads: { r: Float32Array; u: number }[] = [];
  const flares: { leaf: Leaf; u: number }[] = [];
  for (let i = last; i > 0 && time - o.frameTime[i] < PULSE + 0.6; i--) {
    const age = time - o.frameTime[i];
    const changes = o.data.frames[i].c;
    const top = changes.length > 14 ? [...changes].sort((a, b) => b[2] + b[3] - a[2] - a[3]).slice(0, 14) : changes;
    for (const [f] of top) {
      const leaf = o.leafOf.get(f);
      if (!leaf || leaf.start > time) continue;
      if (age < PULSE) heads.push({ r: route(leaf), u: age / PULSE });
      else flares.push({ leaf, u: (age - PULSE) / 0.6 });
    }
  }
  const pass = (width: number, alpha: number, tail: number) => {
    ctx.lineWidth = Math.max(width * hair, width * 0.2);
    ctx.globalAlpha = alpha;
    ctx.beginPath();
    for (const { r, u } of heads) {
      const total = r[r.length - 1];
      const e = u * u * (3 - 2 * u);
      const head = total * e * 1.02;
      trace(ctx, r, Math.max(0, head - tail * Math.min(total, 220)), Math.min(total, head));
    }
    ctx.stroke();
  };
  if (heads.length) {
    ctx.strokeStyle = theme.pulse;
    if (theme.mode === "dark") pass(5, 0.12, 0.14);
    pass(0.7, 0.5, 0.42);
    pass(1.2, 0.9, 0.22);
    pass(2, 1, 0.05);
  }
  ctx.strokeStyle = theme.pulse;
  ctx.lineWidth = Math.max(hair, 0.2);
  for (const { leaf, u } of flares) {
    ctx.globalAlpha = (1 - u) * 0.9;
    ctx.beginPath();
    dotPath(ctx, leaf.tx, leaf.ty, 1.6 + 5 * outCubic(clamp01(u)));
    ctx.stroke();
  }
  ctx.globalAlpha = 1;
}

function drawFocus(ctx: Ctx, o: Organism, { view, time, theme, px }: DrawOptions, focus: Target) {
  const hair = px / view.k;
  ctx.fillStyle = theme.ink;
  const chain: Limb[] = [];
  let limb: Limb | null = focus.leaf ? focus.leaf.limb : focus.limb;
  let until = focus.leaf ? focus.leaf.slot : Infinity;
  for (; limb && limb.parent; limb = limb.parent) {
    chain.push(limb);
    ribbon(ctx, limb, Math.min(until, reachAt(limb, time, o.speed)), girthAt(o, limb, time), 0.6 * hair, socketOf(o, limb, time), until < limb.length ? 1 : fusedAt(limb, time, limb.length));
    until = limb.slot;
  }
  ctx.beginPath();
  ctx.arc(0, 0, Math.max(1.4, girthAt(o, chain[chain.length - 1] ?? o.limbs[0], time) * 1.2), 0, Math.PI * 2);
  ctx.fill();

  const shown: Leaf[] = [];
  if (focus.leaf) shown.push(focus.leaf);
  else {
    const walk = (l: Limb) => {
      for (const b of l.buds) {
        if (b.leaf) shown.push(b.leaf);
        else if (time > b.limb.start) {
          ribbon(ctx, b.limb, reachAt(b.limb, time, o.speed), girthAt(o, b.limb, time), 0.36 * hair, socketOf(o, b.limb, time), fusedAt(b.limb, time, reachAt(b.limb, time, o.speed)));
          walk(b.limb);
        }
      }
    };
    ctx.fillStyle = theme.ink;
    walk(focus.limb);
  }
  const base = Math.max(0.42 * hair, 0.4);
  const frame = frameAt(o, time);
  for (const l of shown) {
    if (time <= l.start || time > l.deathTime) continue;
    ctx.fillStyle = theme.pigment(l.lang);
    ctx.beginPath();
    sliver(ctx, l, growth(l, time), base, base * 0.5);
    dotPath(ctx, l.tx, l.ty, Math.max(tipRadius(touchesAt(l, frame)) * 0.6, 1.3 * hair));
    ctx.fill();
  }
  if (focus.leaf) {
    ctx.strokeStyle = theme.pigment(focus.leaf.lang);
    ctx.lineWidth = Math.max(hair, 0.18);
    ctx.beginPath();
    dotPath(ctx, focus.leaf.tx, focus.leaf.ty, tipRadius(touchesAt(focus.leaf, frame)) + 3.5 * hair);
    ctx.stroke();
  }
}

/** Point quadtree over tips and limb samples, for hover. */
interface Node { x: number; y: number; h: number; items: number[]; kids: Node[] | null }
export class HitIndex {
  private pts: { x: number; y: number; target: Target }[] = [];
  private root: Node;
  constructor(private o: Organism) {
    const e = o.extent;
    const h = Math.max(e.x1 - e.x0, e.y1 - e.y0) / 2 + 10;
    this.root = { x: (e.x0 + e.x1) / 2, y: (e.y0 + e.y1) / 2, h, items: [], kids: null };
    for (const leaf of o.leaves) {
      this.add(leaf.tx, leaf.ty, { leaf });
      this.add((leaf.cx + leaf.tx) / 2, (leaf.cy + leaf.ty) / 2, { leaf });
    }
    for (const limb of o.limbs) {
      if (limb.twig || !limb.parent) continue;
      for (let i = 0; i < limb.x.length; i++) this.add(limb.x[i], limb.y[i], { limb });
    }
  }
  private add(x: number, y: number, target: Target) {
    const id = this.pts.push({ x, y, target }) - 1;
    let node = this.root;
    for (let depth = 0; ; depth++) {
      if (!node.kids) {
        node.items.push(id);
        if (node.items.length > 12 && depth < 14) this.split(node);
        return;
      }
      node = node.kids[(x > node.x ? 1 : 0) + (y > node.y ? 2 : 0)];
    }
  }
  private split(n: Node) {
    const h = n.h / 2;
    n.kids = [[-1, -1], [1, -1], [-1, 1], [1, 1]].map(([i, j]) => ({ x: n.x + i * h, y: n.y + j * h, h, items: [], kids: null }));
    for (const id of n.items) {
      const p = this.pts[id];
      n.kids[(p.x > n.x ? 1 : 0) + (p.y > n.y ? 2 : 0)].items.push(id);
    }
    n.items = [];
  }
  /** Nearest grown thing to a world point, within `radius` world units. */
  find(x: number, y: number, radius: number, t: number): Target | null {
    let best: Target | null = null;
    let bestD = radius;
    const visit = (n: Node) => {
      const dx = Math.max(0, Math.abs(x - n.x) - n.h);
      const dy = Math.max(0, Math.abs(y - n.y) - n.h);
      if (Math.hypot(dx, dy) > bestD) return;
      n.kids?.forEach(visit);
      for (const id of n.items) {
        const p = this.pts[id];
        let d = Math.hypot(p.x - x, p.y - y);
        const { leaf, limb } = p.target;
        if (leaf) {
          if (t < leaf.start + 0.4) continue;
        } else {
          if (t < limb.start) continue;
          if (t < limb.reachT[limb.reachT.length - 1] && Math.hypot(p.x - limb.x[0], p.y - limb.y[0]) > reachAt(limb, t, this.o.speed)) continue;
          d = Math.max(0, d - girthAt(this.o, limb, t) * 0.6) + radius * 0.12;
        }
        if (d < bestD) {
          bestD = d;
          best = p.target;
        }
      }
    };
    visit(this.root);
    return best;
  }
}

