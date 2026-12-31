/** Geometry that is not data: the hill, grass, wild flowers, far trees, the cottage and what stands around it. */
import * as THREE from "three";
import { along, land, pathAt } from "./land";
import { dice, type LeafShape, type Place } from "./place";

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

export function grass(s: number, count: number, reach: number, { seed, ground: G }: Place) {
  const HOME = G.home;
  const g = new THREE.InstancedBufferGeometry();
  g.setAttribute("position", new THREE.BufferAttribute(new Float32Array([-1, 0, 1, 0, -0.86, 0.36, 0.86, 0.36, -0.56, 0.7, 0.56, 0.7, 0, 1]), 2));
  g.setIndex([0, 1, 2, 1, 3, 2, 2, 3, 4, 3, 5, 4, 4, 5, 6]);
  const roll = dice(seed + 11);
  const pos: number[] = [], rnd: number[] = [];
  for (let i = 0; i < count; i++) {
    const a = roll() * Math.PI * 2, r = s * (0.015 + reach * roll() ** 0.78);
    const x = Math.cos(a) * r, z = Math.sin(a) * r, keep = roll();
    const way = pathAt(x, z, s, G);
    if (way < 0.05 + keep * 0.025 || Math.hypot(x / s - HOME.x, z / s - HOME.z) < 0.27) continue;
    pos.push(x, land(x, z, s, G) - s * 0.002, z);
    rnd.push(roll(), (0.55 + 0.75 * roll()) * (way < 0.11 ? 0.6 : 1) * (1 + (0.25 * r) / s), roll(), roll());
  }
  g.instanceCount = pos.length / 3;
  g.setAttribute("iPos", new THREE.InstancedBufferAttribute(new Float32Array(pos), 3));
  g.setAttribute("iRnd", new THREE.InstancedBufferAttribute(new Float32Array(rnd), 4));
  return g;
}

export interface Bloom { tip: THREE.Vector3; color: number; size: number; seed: number }
/** Daisies, buttercups and clover, in drifts. */
export function wild(s: number, { seed, season, ground: G }: Place): Bloom[] {
  const roll = dice(seed + 29), out: Bloom[] = [];
  const kinds = season.blooms;
  for (let d = 0; d < 90 * season.flowers; d++) {
    const a = roll() * Math.PI * 2, r = s * (0.3 + 2.9 * roll() ** 0.8), color = Math.floor(roll() * kinds.length);
    const cx = Math.cos(a) * r, cz = Math.sin(a) * r, n = 7 + Math.floor(roll() * 16);
    for (let i = 0; i < n; i++) {
      const b = roll() * Math.PI * 2, q = s * 0.17 * Math.sqrt(roll());
      const x = cx + Math.cos(b) * q, z = cz + Math.sin(b) * q;
      if (pathAt(x, z, s, G) < 0.08) continue;
      out.push({ tip: new THREE.Vector3(x, land(x, z, s, G) + s * (0.028 + 0.022 * roll()), z), color, size: s * (0.0075 + 0.005 * roll()), seed: roll() });
    }
  }
  return out;
}

/** Colours are places in the season's lists, so a tree can turn with the year. */
export interface Puff { tip: THREE.Vector3; color: number; size: number; seed: number }
/** Hedges and round trees out on the hills. */
export function copse(s: number, { seed, season, ground: G }: Place): { puffs: Puff[]; stems: { base: THREE.Vector3; tip: THREE.Vector3; girth: number }[] } {
  const HOME = G.home;
  const roll = dice(seed + 47), puffs: Puff[] = [], stems: { base: THREE.Vector3; tip: THREE.Vector3; girth: number }[] = [];
  const greens = season.bushes;
  const plant = (x: number, z: number, h: number, color: number, hidden = false) => {
    if (hidden) return void Array.from({ length: 9 }, roll);
    const y = land(x, z, s, G), top = new THREE.Vector3(x, y + h, z);
    stems.push({ base: new THREE.Vector3(x, y - 1, z), tip: top, girth: h * 0.07 / 0.3 });
    const n = 9;
    for (let i = 0; i < n; i++) {
      const u = (i + 0.5) / n, a = i * 2.39996 + x, w = Math.sin(Math.PI * (0.18 + 0.72 * u)) * h * 0.42;
      puffs.push({ tip: new THREE.Vector3(x + Math.cos(a) * w, y + h * (0.42 + 0.72 * u), z + Math.sin(a) * w), color, size: h * 0.34, seed: roll() });
    }
  };
  for (let i = 0; i < 54; i++) {
    const a = (i / 46) * Math.PI * 2 + roll() * 0.2, r = s * (3.2 + 9 * roll());
    const x = Math.cos(a) * r, z = Math.sin(a) * r;
    if (Math.hypot(x / s - HOME.x, z / s - HOME.z) < 1.1 || pathAt(x, z, s, G) < 0.3) continue;
    // The date and commit are written over the near left, so nothing dark grows there.
    plant(x, z, s * (0.3 + 0.35 * roll()), Math.floor(roll() * greens.length), x < -0.8 * s && x > -5 * s && z > -s);
  }
  // Two that shelter the cottage.
  plant((HOME.x + 0.5) * s, (HOME.z - 0.42) * s, s * 0.6, 1);
  plant((HOME.x - 0.3) * s, (HOME.z - 0.55) * s, s * 0.44, 2);
  return { puffs, stems };
}

/** Collects flat-coloured triangles, drawn in the frame of whatever is being built. */
class Kit {
  private pos: number[] = []; private nor: number[] = []; private col: number[] = []; private lamp: number[] = []; private spin: number[] = [];
  private at = new THREE.Vector3(); private cs = 1; private sn = 0; private u = 1;
  /** Marks what follows as turning with the windmill's sails. */
  turning = 0;
  place(x: number, y: number, z: number, turn: number, unit: number) {
    this.at.set(x, y, z); this.cs = Math.cos(turn); this.sn = Math.sin(turn); this.u = unit;
  }
  world(x: number, y: number, z: number) {
    return new THREE.Vector3(x * this.cs + z * this.sn, y, -x * this.sn + z * this.cs).multiplyScalar(this.u).add(this.at);
  }
  tri(pts: number[][], color: string, glow = 0) {
    const c = new THREE.Color(color), [a, b, d] = pts.map((p) => this.world(p[0], p[1], p[2]));
    const n = new THREE.Vector3().crossVectors(b.clone().sub(a), d.clone().sub(a)).normalize();
    for (const p of [a, b, d]) { this.pos.push(p.x, p.y, p.z); this.nor.push(n.x, n.y, n.z); this.col.push(c.r, c.g, c.b); this.lamp.push(glow); this.spin.push(this.turning); }
  }
  quad(a: number[], b: number[], c: number[], d: number[], color: string, glow = 0) { this.tri([a, b, c], color, glow); this.tri([a, c, d], color, glow); }
  box(x: number, y: number, z: number, w: number, h: number, d: number, color: string, glow = 0) {
    const X = x + w, Y = y + h, Z = z + d;
    this.quad([x, y, Z], [X, y, Z], [X, Y, Z], [x, Y, Z], color, glow);
    this.quad([X, y, z], [x, y, z], [x, Y, z], [X, Y, z], color, glow);
    this.quad([X, y, Z], [X, y, z], [X, Y, z], [X, Y, Z], color, glow);
    this.quad([x, y, z], [x, y, Z], [x, Y, Z], [x, Y, z], color, glow);
    this.quad([x, Y, Z], [X, Y, Z], [X, Y, z], [x, Y, z], color, glow);
  }
  /** A turned shape: radius and height pairs from the bottom up, coloured per band. */
  lathe(x: number, z: number, profile: [number, number][], colors: string[], sides = 12) {
    for (let i = 0; i + 1 < profile.length; i++) {
      const [r, y] = profile[i], [R, Y] = profile[i + 1], color = colors[Math.min(i, colors.length - 1)];
      for (let j = 0; j < sides; j++) {
        const a = (j / sides) * Math.PI * 2, b = ((j + 1) / sides) * Math.PI * 2;
        const p = (q: number, t: number, h: number) => [x + Math.sin(t) * q, h, z + Math.cos(t) * q];
        this.quad(p(r, a, y), p(r, b, y), p(R, b, Y), p(R, a, Y), color);
      }
    }
  }
  /** A lumpy ball: boulders, fleece. */
  lump(x: number, y: number, z: number, w: number, h: number, d: number, color: string, rough: number, roll: () => number) {
    const g = new THREE.IcosahedronGeometry(1, 1), p = g.getAttribute("position"), seen = new Map<string, number>();
    const pts: number[][] = [];
    for (let i = 0; i < p.count; i++) {
      const key = [p.getX(i), p.getY(i), p.getZ(i)].map((v) => v.toFixed(2)).join();
      if (!seen.has(key)) seen.set(key, 1 - rough * roll());
      const k = seen.get(key)!;
      pts.push([x + p.getX(i) * w * k, y + p.getY(i) * h * k, z + p.getZ(i) * d * k]);
    }
    for (let i = 0; i < pts.length; i += 3) this.tri(pts.slice(i, i + 3), color);
    g.dispose();
  }
  geometry() {
    const g = new THREE.BufferGeometry();
    g.setAttribute("position", new THREE.Float32BufferAttribute(this.pos, 3));
    g.setAttribute("normal", new THREE.Float32BufferAttribute(this.nor, 3));
    g.setAttribute("color", new THREE.Float32BufferAttribute(this.col, 3));
    g.setAttribute("aLamp", new THREE.Float32BufferAttribute(this.lamp, 1));
    g.setAttribute("aSpin", new THREE.Float32BufferAttribute(this.spin, 1));
    return g;
  }
}
const dim = (hex: string, k: number) => `#${new THREE.Color(hex).multiplyScalar(k).getHexString()}`;

/** The cottage and the seed's extras, as one mesh. `flue` is where smoke starts, `hub` where the sails turn. */
export function homestead(s: number, place: Place) {
  const kit = new Kit(), roll = dice(place.seed + 61), G = place.ground, { extras } = place;
  const flue = cottage(kit, s, place);
  const hub = new THREE.Vector3(0, -1e6, 0), side = Math.sign(G.home.x);
  const stand = (x: number, z: number, turn: number, unit: number, sink = 0) => kit.place(x * s, land(x * s, z * s, s, G) - sink * s, z * s, turn, unit * s);
  /** Somewhere on the hill that is not the path, the yard or the trunk. */
  const spot = (near: number, far: number, clear = 0.16): [number, number] => {
    for (;;) {
      const a = roll() * Math.PI * 2, r = near + (far - near) * Math.sqrt(roll()), x = Math.cos(a) * r, z = Math.sin(a) * r;
      if (pathAt(x * s, z * s, s, G) > clear && Math.hypot(x - G.home.x, z - G.home.z) > 0.5) return [x, z];
    }
  };
  if (extras.has("windmill")) {
    const x = -side * (2 + 0.5 * roll()), z = -5.4;
    stand(x, z, side * 0.35, 0.44, 0.05);
    kit.lathe(0, 0, [[0.62, -0.4], [0.55, 0.5], [0.46, 1.4], [0.38, 2.2]], ["#efe4cf", "#f4ead6", "#efe4cf"], 10);
    kit.lathe(0, 0, [[0.47, 2.18], [0.4, 2.38], [0.24, 2.66], [0, 2.84]], [place.house.roof, place.house.roof, dim(place.house.roof, 0.9)], 10);
    kit.box(-0.14, 0, 0.44, 0.28, 0.5, 0.12, place.house.door);
    kit.box(-0.09, 1.35, 0.36, 0.18, 0.24, 0.12, "#ffd98a", 1);
    kit.box(-0.05, 2.25, 0.3, 0.1, 0.1, 0.34, "#7b4f34");
    hub.copy(kit.world(0, 2.3, 0.62));
    kit.turning = 1;
    for (let i = 0; i < 4; i++) {
      const a = (i * Math.PI) / 2, c = Math.cos(a), n = Math.sin(a);
      const at = (u: number, v: number, w = 0.62) => [u * c - v * n, 2.3 + u * n + v * c, w];
      kit.quad(at(0, -0.03), at(1.7, -0.03), at(1.7, 0.03), at(0, 0.03), "#7b4f34");
      kit.quad(at(0.35, 0.05), at(1.66, 0.05), at(1.66, 0.36), at(0.35, 0.3), "#fbf3e2");
      for (let k = 0; k < 5; k++) kit.quad(at(0.5 + k * 0.28, 0.03, 0.63), at(0.53 + k * 0.28, 0.03, 0.63), at(0.53 + k * 0.28, 0.35, 0.63), at(0.5 + k * 0.28, 0.35, 0.63), "#a98563");
    }
    kit.turning = 0;
  }
  if (extras.has("fence")) {
    const l = Math.hypot(G.home.x, G.home.z), off = 0.17 * side;
    const post = (k: number): [number, number] => { const [x, z] = along(k, G); return [x + (G.home.z / l) * off, z - (G.home.x / l) * off]; };
    for (let i = 0; i < 15; i++) {
      const [x, z] = post(0.26 + i * 0.04), [X, Z] = post(0.26 + (i + 1) * 0.04), long = Math.hypot(X - x, Z - z) / 0.1;
      stand(x, z, Math.atan2(-(Z - z), X - x), 0.1, 0.01);
      kit.box(-0.07, 0, -0.07, 0.14, 0.95, 0.14, "#f3e7d2");
      kit.box(-0.1, 0.93, -0.1, 0.2, 0.07, 0.2, "#fff8ea");
      if (i < 14) {
        const rise = (land(X * s, Z * s, s, G) - land(x * s, z * s, s, G)) / (0.1 * s);
        for (const y of [0.32, 0.66]) {
          kit.quad([0, y, 0.03], [long, y + rise, 0.03], [long, y + rise + 0.12, 0.03], [0, y + 0.12, 0.03], "#ead9bd");
          kit.quad([long, y + rise, -0.03], [0, y, -0.03], [0, y + 0.12, -0.03], [long, y + rise + 0.12, -0.03], "#ead9bd");
          kit.quad([0, y + 0.12, 0.03], [long, y + rise + 0.12, 0.03], [long, y + rise + 0.12, -0.03], [0, y + 0.12, -0.03], "#fff3dc");
        }
      }
    }
  }
  if (extras.has("lamps")) for (let i = 0; i < 5; i++) {
    const [x, z] = along(0.17 + i * 0.17, G), l = Math.hypot(G.home.x, G.home.z), off = -0.13 * side;
    stand(x + (G.home.z / l) * off, z - (G.home.x / l) * off, 0.4, 0.135, 0.01);
    kit.box(-0.045, 0, -0.045, 0.09, 1.1, 0.09, "#4d3b32");
    kit.box(-0.13, 1.1, -0.13, 0.26, 0.3, 0.26, "#ffdf9a", 1);
    kit.lathe(0, 0, [[0.24, 1.39], [0.08, 1.55], [0, 1.6]], ["#4d3b32"], 4);
  }
  if (extras.has("stones")) for (let i = 0; i < 17; i++) {
    const [x, z] = spot(0.42, 2.3), k = 0.025 + 0.06 * roll() ** 2;
    stand(x, z, roll() * 6, k, k * 0.25);
    kit.lump(0, 0.35, 0, 1.2, 0.75, 1, ["#a9a79f", "#97968f", "#b8b1a2"][i % 3], 0.3, roll);
    if (roll() < 0.5) kit.lump(1.2, 0.1, 0.4, 0.5, 0.4, 0.45, "#a29f97", 0.3, roll);
  }
  if (extras.has("mushrooms")) for (let i = 0; i < 9; i++) {
    const [x, z] = spot(0.3, 1.2), cap = roll() < 0.6 ? "#d2553c" : "#d79a4c";
    for (let j = 0; j < 3; j++) {
      const k = 0.02 + 0.018 * roll();
      stand(x + (roll() - 0.5) * 0.1, z + (roll() - 0.5) * 0.1, 0, k);
      kit.lathe(0, 0, [[0.3, 0], [0.24, 1.3]], ["#f7ecd9"], 7);
      kit.lathe(0, 0, [[0.95, 1.15], [0.9, 1.4], [0.6, 1.8], [0, 2]], [cap, cap, dim(cap, 1.1)], 9);
    }
  }
  if (extras.has("sheep")) for (let i = 0; i < 6; i++) {
    const [x, z] = spot(1.1, 2.5, 0.25);
    stand(x, z, roll() * 6.28, 0.072);
    for (const [lx, lz] of [[-0.45, -0.22], [0.45, -0.22], [-0.45, 0.22], [0.45, 0.22]]) kit.box(lx - 0.07, -0.1, lz - 0.07, 0.14, 0.6, 0.14, "#4a403c");
    kit.lump(0, 0.86, 0, 0.88, 0.58, 0.56, "#fbf6ea", 0.14, roll);
    kit.lump(-0.35, 1.02, 0, 0.5, 0.5, 0.5, "#fffaf0", 0.14, roll);
    const low = roll() < 0.6 ? 0.45 : 1.05;
    kit.lump(0.92, low, 0, 0.3, 0.24, 0.2, "#51453f", 0.05, roll);
    kit.lump(0.78, low + 0.18, 0, 0.25, 0.2, 0.24, "#fffaf0", 0.1, roll);
  }
  if (extras.has("hay")) for (let i = 0; i < 5; i++) {
    const [x, z] = spot(1.5, 3.4, 0.35), n = 14, r = 0.5, w = 0.42;
    stand(x, z, roll() * 6.28, 0.26);
    for (let j = 0; j < n; j++) {
      const a = (j / n) * Math.PI * 2, b = ((j + 1) / n) * Math.PI * 2, p = (t: number, f: number, q = r) => [f * w, 0.46 + Math.cos(t) * q, Math.sin(t) * q];
      kit.quad(p(a, -1), p(b, -1), p(b, 1), p(a, 1), j % 2 ? "#dcb45f" : "#e6c273");
      for (const f of [-1, 1]) {
        const ring = (q: number, Q: number, color: string) => (f > 0 ? kit.quad(p(a, f, q), p(b, f, q), p(b, f, Q), p(a, f, Q), color) : kit.quad(p(b, f, q), p(a, f, q), p(a, f, Q), p(b, f, Q), color));
        ring(r, 0.34, "#e9cb84"); ring(0.34, 0.17, "#cfa452"); ring(0.17, 0, "#e9cb84");
      }
    }
  }
  return { g: kit.geometry(), flue, hub, face: side * 0.35 };
}

/** A low house with a deep roof, facing the tree. */
function cottage(kit: Kit, s: number, { ground: G, house }: Place) {
  const u = s * 0.21, x0 = G.home.x * s, z0 = G.home.z * s, y0 = land(x0, z0, s, G) + u * 0.12;
  kit.place(x0, y0, z0, Math.atan2(-G.home.x, -G.home.z) + 0.85 * Math.sign(G.home.x), u);
  const tri = kit.tri.bind(kit), quad = kit.quad.bind(kit), box = kit.box.bind(kit);
  const wall = house.wall, timber = "#7b4f34", roof = house.roof, edge = dim(roof, 0.6), tile = dim(roof, 0.76), pane = "#ffd98a";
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
      if (f > 0) quad(q[0], q[1], q[2], q[3], tile); else quad(q[1], q[0], q[3], q[2], tile);
    }
  }
  box(0.42, 1.3, -0.42, 0.27, 1.02, 0.27, "#b9a58c");
  box(0.38, 2.3, -0.46, 0.35, 0.09, 0.35, "#8c7a66");
  const front = 0.7;
  box(-0.2, 0, front, 0.42, 0.74, 0.04, house.door);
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
  return kit.world(0.55, 2.38, -0.29);
}

/** Two ropes and a plank. Height runs from 0 at the seat to 1 at the limb; the shader hangs it. */
export function swing() {
  const kit = new Kit();
  for (const x of [-1, 1]) kit.box(x - 0.06, 0, -0.06, 0.12, 1, 0.12, "#c9ab7c");
  kit.box(-1.2, 0, -0.42, 2.4, 0.004, 0.84, "#a8703f");
  return kit.geometry();
}

/** Outline of one leaf along x, from stalk to tip, `L` long each way. */
function outline(ctx: CanvasRenderingContext2D, shape: LeafShape, L: number) {
  const star = (pts: [number, number][]) => { pts.forEach(([x, y], i) => (i ? ctx.lineTo(x * L, y * L) : ctx.moveTo(x * L, y * L))); ctx.closePath(); };
  ctx.beginPath();
  if (shape === "round") {
    ctx.moveTo(-L, 0); ctx.bezierCurveTo(-L * 0.7, -L * 0.95, L * 0.75, -L * 0.85, L, 0); ctx.bezierCurveTo(L * 0.75, L * 0.85, -L * 0.7, L * 0.95, -L, 0);
  } else if (shape === "fan") {
    ctx.moveTo(-L, 0); ctx.quadraticCurveTo(-L * 0.1, -L * 0.25, L * 0.45, -L * 0.95); ctx.quadraticCurveTo(L * 0.95, -L * 0.6, L * 0.92, -L * 0.12);
    ctx.lineTo(L * 0.62, 0); ctx.lineTo(L * 0.92, L * 0.12); ctx.quadraticCurveTo(L * 0.95, L * 0.6, L * 0.45, L * 0.95); ctx.quadraticCurveTo(-L * 0.1, L * 0.25, -L, 0);
  } else if (shape === "maple") {
    const half: [number, number][] = [[-1, 0], [-0.52, -0.12], [-0.62, -0.62], [-0.24, -0.42], [0.02, -0.98], [0.2, -0.44], [0.56, -0.5], [0.5, -0.2], [1.05, 0]];
    star([...half, ...half.slice(1, -1).reverse().map(([x, y]) => [x, -y] as [number, number])]);
  } else {
    const w = shape === "slender" ? 0.36 : 0.62;
    ctx.moveTo(-L, 0); ctx.quadraticCurveTo(-L * 0.2, -L * w, L, 0); ctx.quadraticCurveTo(-L * 0.2, L * w, -L, 0);
  }
}

/** A few painted leaves on clear ground. Red carries tone, alpha the outline. */
export function spray(count: number, long: number, shape: LeafShape = "pointed") {
  const S = 512, canvas = document.createElement("canvas");
  canvas.width = canvas.height = S;
  const ctx = canvas.getContext("2d")!;
  const roll = dice(5);
  ctx.scale(2, 2);
  ctx.translate(128, 128);
  for (let i = 0; i < count; i++) {
    const a = i * 2.39996, d = 16 + (86 - long * 0.7) * Math.sqrt((i + 0.4) / count), v = 108 + Math.floor(roll() * 118), L = long * (shape === "slender" ? 1.12 : shape === "pointed" || shape === "maple" ? 1 : 0.86) + roll() * 9;
    const tone = (k: number) => { const q = Math.max(0, Math.min(255, Math.round(v + k))); return `rgb(${q},${q},${q})`; };
    ctx.save();
    ctx.rotate(a); ctx.translate(d - 14, 0); ctx.rotate((roll() - 0.5) * 1.3);
    ctx.fillStyle = tone(0);
    outline(ctx, shape, L);
    ctx.fill();
    ctx.clip();
    // One half catches less light, and the veins show.
    ctx.fillStyle = tone(-20);
    ctx.fillRect(-L * 1.2, 0, L * 2.4, L * 1.2);
    ctx.strokeStyle = tone(-52);
    ctx.lineWidth = 1.7;
    ctx.beginPath();
    ctx.moveTo(-L, 0); ctx.lineTo(L * 0.86, 0);
    ctx.stroke();
    ctx.lineWidth = 0.9;
    ctx.beginPath();
    for (let k = -2; k <= 2; k++) for (const f of [-1, 1]) { ctx.moveTo(k * L * 0.26, 0); ctx.lineTo(k * L * 0.26 + L * 0.3, f * L * 0.42); }
    ctx.stroke();
    ctx.restore();
  }
  const t = new THREE.CanvasTexture(canvas);
  t.generateMipmaps = true;
  t.minFilter = THREE.LinearMipmapLinearFilter;
  t.anisotropy = 4;
  return t;
}
