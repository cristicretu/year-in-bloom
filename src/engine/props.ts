/** Geometry that is not data: the hill, grass, wild flowers, far trees and the cottage. */
import * as THREE from "three";
import { HOME, land, pathAt } from "./land";

/** A small repeatable random stream, so the same place is grown every time. */
export function dice(seed: number) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/** Rings that widen with distance, in crown widths. */
export function ground() {
  const rings = 110, around = 168;
  const pos = new Float32Array((rings + 1) * around * 3);
  const index: number[] = [];
  for (let i = 0; i <= rings; i++) {
    const r = 0.03 * i + 42 * (i / rings) ** 4;
    for (let j = 0; j < around; j++) {
      const a = (j / around) * Math.PI * 2;
      pos.set([Math.cos(a) * r, 0, Math.sin(a) * r], (i * around + j) * 3);
      if (i < rings) {
        const p = i * around + j, q = i * around + ((j + 1) % around);
        index.push(p, q, p + around, q, q + around, p + around);
      }
    }
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute("position", new THREE.BufferAttribute(pos, 3));
  g.setIndex(index);
  return g;
}

export function grass(s: number, count: number) {
  const g = new THREE.InstancedBufferGeometry();
  g.setAttribute("position", new THREE.BufferAttribute(new Float32Array([-1, 0, 1, 0, -0.86, 0.36, 0.86, 0.36, -0.56, 0.7, 0.56, 0.7, 0, 1]), 2));
  g.setIndex([0, 1, 2, 1, 3, 2, 2, 3, 4, 3, 5, 4, 4, 5, 6]);
  const roll = dice(11);
  const pos: number[] = [], rnd: number[] = [];
  for (let i = 0; i < count; i++) {
    const a = roll() * Math.PI * 2, r = s * (0.015 + 3.1 * roll() ** 0.78);
    const x = Math.cos(a) * r, z = Math.sin(a) * r, keep = roll();
    const way = pathAt(x, z, s);
    if (way < 0.05 + keep * 0.025 || Math.hypot(x / s - HOME.x, z / s - HOME.z) < 0.27) continue;
    pos.push(x, land(x, z, s) - s * 0.002, z);
    rnd.push(roll(), (0.55 + 0.75 * roll()) * (way < 0.11 ? 0.6 : 1) * (1 + (0.25 * r) / s), roll(), roll());
  }
  g.instanceCount = pos.length / 3;
  g.setAttribute("iPos", new THREE.InstancedBufferAttribute(new Float32Array(pos), 3));
  g.setAttribute("iRnd", new THREE.InstancedBufferAttribute(new Float32Array(rnd), 4));
  return g;
}

export interface Bloom { tip: THREE.Vector3; color: string; size: number; seed: number }
/** Daisies, buttercups and clover, in drifts. */
export function wild(s: number): Bloom[] {
  const roll = dice(29), out: Bloom[] = [];
  const kinds = ["#fdfbf2", "#fdfbf2", "#ffd84f", "#f6a9c4", "#b9a5ef"];
  for (let d = 0; d < 64; d++) {
    const a = roll() * Math.PI * 2, r = s * (0.3 + 2.1 * roll() ** 0.8), color = kinds[Math.floor(roll() * kinds.length)];
    const cx = Math.cos(a) * r, cz = Math.sin(a) * r, n = 7 + Math.floor(roll() * 16);
    for (let i = 0; i < n; i++) {
      const b = roll() * Math.PI * 2, q = s * 0.17 * Math.sqrt(roll());
      const x = cx + Math.cos(b) * q, z = cz + Math.sin(b) * q;
      if (pathAt(x, z, s) < 0.08) continue;
      out.push({ tip: new THREE.Vector3(x, land(x, z, s) + s * (0.028 + 0.022 * roll()), z), color, size: s * (0.0075 + 0.005 * roll()), seed: roll() });
    }
  }
  return out;
}

export interface Puff { tip: THREE.Vector3; color: string; size: number; seed: number }
/** Hedges and round trees out on the hills. */
export function copse(s: number): { puffs: Puff[]; stems: { base: THREE.Vector3; tip: THREE.Vector3; girth: number }[] } {
  const roll = dice(47), puffs: Puff[] = [], stems: { base: THREE.Vector3; tip: THREE.Vector3; girth: number }[] = [];
  const greens = ["#5fa04a", "#4f9150", "#79b14c", "#6aa65a", "#94bb4e"];
  const plant = (x: number, z: number, h: number, color: string) => {
    const y = land(x, z, s), top = new THREE.Vector3(x, y + h, z);
    stems.push({ base: new THREE.Vector3(x, y - 1, z), tip: top, girth: h * 0.07 / 0.3 });
    const n = 9;
    for (let i = 0; i < n; i++) {
      const u = (i + 0.5) / n, a = i * 2.39996 + x, w = Math.sin(Math.PI * (0.18 + 0.72 * u)) * h * 0.42;
      puffs.push({ tip: new THREE.Vector3(x + Math.cos(a) * w, y + h * (0.42 + 0.72 * u), z + Math.sin(a) * w), color, size: h * 0.34, seed: roll() });
    }
  };
  for (let i = 0; i < 46; i++) {
    const a = (i / 46) * Math.PI * 2 + roll() * 0.2, r = s * (3.2 + 8 * roll());
    const x = Math.cos(a) * r, z = Math.sin(a) * r;
    if (Math.hypot(x / s - HOME.x, z / s - HOME.z) < 1.1 || pathAt(x, z, s) < 0.3) continue;
    plant(x, z, s * (0.3 + 0.35 * roll()), greens[Math.floor(roll() * greens.length)]);
  }
  // Two that shelter the cottage.
  plant((HOME.x + 0.5) * s, (HOME.z - 0.42) * s, s * 0.6, greens[1]);
  plant((HOME.x - 0.3) * s, (HOME.z - 0.55) * s, s * 0.44, greens[2]);
  return { puffs, stems };
}

/** A low house with a deep roof, facing the tree. */
export function cottage(s: number) {
  const pos: number[] = [], nor: number[] = [], col: number[] = [], lamp: number[] = [];
  const u = s * 0.21, x0 = HOME.x * s, z0 = HOME.z * s, y0 = land(x0, z0, s) + u * 0.12;
  const turn = Math.atan2(-HOME.x, -HOME.z) + 0.85, cs = Math.cos(turn), sn = Math.sin(turn);
  const tri = (pts: number[][], color: string, glow = 0) => {
    const c = new THREE.Color(color);
    const [a, b, d] = pts.map((p) => new THREE.Vector3(p[0] * cs + p[2] * sn, p[1], -p[0] * sn + p[2] * cs).multiplyScalar(u).add(new THREE.Vector3(x0, y0, z0)));
    const n = new THREE.Vector3().crossVectors(b.clone().sub(a), d.clone().sub(a)).normalize();
    for (const p of [a, b, d]) { pos.push(p.x, p.y, p.z); nor.push(n.x, n.y, n.z); col.push(c.r, c.g, c.b); lamp.push(glow); }
  };
  const quad = (a: number[], b: number[], c: number[], d: number[], color: string, glow = 0) => { tri([a, b, c], color, glow); tri([a, c, d], color, glow); };
  const box = (x: number, y: number, z: number, w: number, h: number, d: number, color: string, glow = 0) => {
    const X = x + w, Y = y + h, Z = z + d;
    quad([x, y, Z], [X, y, Z], [X, Y, Z], [x, Y, Z], color, glow);
    quad([X, y, z], [x, y, z], [x, Y, z], [X, Y, z], color, glow);
    quad([X, y, Z], [X, y, z], [X, Y, z], [X, Y, Z], color, glow);
    quad([x, y, z], [x, y, Z], [x, Y, Z], [x, Y, z], color, glow);
    quad([x, Y, Z], [X, Y, Z], [X, Y, z], [x, Y, z], color, glow);
  };
  const wall = "#f4e6c8", timber = "#7b4f34", roof = "#c4573a", edge = "#8f3a29", pane = "#ffd98a";
  box(-1, 0, -0.7, 2, 1.15, 1.4, wall);
  box(-1.03, -0.9, -0.73, 2.06, 1.0, 1.46, "#a79c8a");
  // Gables, then a roof that overhangs them.
  for (const x of [-1, 1]) tri(x < 0 ? [[x, 1.15, -0.7], [x, 1.15, 0.7], [x, 1.85, 0]] : [[x, 1.15, 0.7], [x, 1.15, -0.7], [x, 1.85, 0]], wall);
  const R = 1.24, eave = 0.98, low = 0.93, high = 1.98, t = 0.09;
  for (const f of [1, -1]) {
    const A = [-R, low, eave * f], B = [R, low, eave * f], C = [R, high, 0], D = [-R, high, 0];
    const dn = (p: number[]) => [p[0], p[1] - t, p[2]];
    if (f > 0) { quad(A, B, C, D, roof); quad(dn(B), dn(A), dn(D), dn(C), timber); quad(dn(A), dn(B), B, A, edge); }
    else { quad(B, A, D, C, roof); quad(dn(A), dn(B), dn(C), dn(D), timber); quad(dn(B), dn(A), A, B, edge); }
    for (const p of [[A, D], [B, C]]) { quad(dn(p[0]), p[0], p[1], dn(p[1]), edge); quad(dn(p[1]), p[1], p[0], dn(p[0]), edge); }
    // Courses of tile.
    for (let i = 1; i < 6; i++) {
      const k = i / 6, y = low + (high - low) * k + 0.012, z = eave * (1 - k) * f, y2 = y + 0.035, z2 = z - 0.03 * f;
      const q = [[-R, y, z], [R, y, z], [R, y2, z2], [-R, y2, z2]];
      if (f > 0) quad(q[0], q[1], q[2], q[3], "#a9452f"); else quad(q[1], q[0], q[3], q[2], "#a9452f");
    }
  }
  box(0.42, 1.3, -0.42, 0.27, 1.02, 0.27, "#b9a58c");
  box(0.38, 2.3, -0.46, 0.35, 0.09, 0.35, "#8c7a66");
  const front = 0.7;
  box(-0.2, 0, front, 0.42, 0.74, 0.04, "#5f7f58");
  box(-0.25, 0, front, 0.05, 0.8, 0.06, timber); box(0.22, 0, front, 0.05, 0.8, 0.06, timber); box(-0.25, 0.75, front, 0.52, 0.05, 0.06, timber);
  const window_ = (x: number, y: number) => {
    box(x - 0.2, y - 0.17, front, 0.4, 0.34, 0.03, timber);
    for (const dx of [-0.17, 0.015]) for (const dy of [-0.14, 0.015]) box(x + dx, y + dy, front, 0.155, 0.125, 0.045, pane, 1);
    box(x - 0.24, y - 0.24, front, 0.48, 0.07, 0.12, timber);
  };
  window_(-0.63, 0.5); window_(0.63, 0.5);
  for (const f of [-1, 1]) {
    const q = [[f * 1.012, 0.42, -0.2 * -f], [f * 1.012, 0.42, 0.2 * -f], [f * 1.012, 0.74, 0.2 * -f], [f * 1.012, 0.74, -0.2 * -f]];
    quad(q[0], q[1], q[2], q[3], pane, 1);
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute("position", new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute("normal", new THREE.Float32BufferAttribute(nor, 3));
  g.setAttribute("color", new THREE.Float32BufferAttribute(col, 3));
  g.setAttribute("aLamp", new THREE.Float32BufferAttribute(lamp, 1));
  const fx = 0.55, fz = -0.29;
  return { g, flue: new THREE.Vector3(x0 + (fx * cs + fz * sn) * u, y0 + 2.38 * u, z0 + (-fx * sn + fz * cs) * u) };
}

/** A few painted leaves on clear ground. Red carries tone, alpha the outline. */
export function spray(count: number, long: number) {
  const S = 256, canvas = document.createElement("canvas");
  canvas.width = canvas.height = S;
  const ctx = canvas.getContext("2d")!;
  const roll = dice(5);
  ctx.translate(S / 2, S / 2);
  for (let i = 0; i < count; i++) {
    const a = i * 2.39996, d = 16 + (86 - long * 0.7) * Math.sqrt((i + 0.4) / count), v = 108 + Math.floor(roll() * 118), L = long + roll() * 9;
    ctx.save();
    ctx.rotate(a); ctx.translate(d - 14, 0); ctx.rotate((roll() - 0.5) * 1.3);
    ctx.fillStyle = `rgb(${v},${v},${v})`;
    ctx.beginPath();
    ctx.moveTo(-L, 0); ctx.quadraticCurveTo(-L * 0.2, -L * 0.62, L, 0); ctx.quadraticCurveTo(-L * 0.2, L * 0.62, -L, 0);
    ctx.fill();
    ctx.restore();
  }
  const t = new THREE.CanvasTexture(canvas);
  t.generateMipmaps = true;
  t.minFilter = THREE.LinearMipmapLinearFilter;
  t.anisotropy = 4;
  return t;
}
