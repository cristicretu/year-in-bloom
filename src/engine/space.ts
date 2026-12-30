/**
 * Embeds an organism in three dimensions.
 *
 * Buds spiral around their limb by the golden angle, in order of birth, the way
 * leaves do on a stem. Each limb then picks the direction with the most room.
 */
import { Vector3 } from "three";
import type { Leaf, Limb, Organism } from "./organism";

const GOLDEN = Math.PI * (3 - Math.sqrt(5));
const UP = new Vector3(0, 1, 0);

export interface LimbPath {
  /** xyz per sample */
  p: Float32Array;
  /** unit tangent per sample */
  t: Float32Array;
  /** distance from the root per sample */
  d: Float32Array;
  n: number;
}
export interface LeafPath { base: Vector3; ctrl: Vector3; tip: Vector3; dist: number }
export interface Space {
  limbs: Map<Limb, LimbPath>;
  leaves: Map<Leaf, LeafPath>;
  /** Longest root-to-tip distance. */
  longest: number;
  center: Vector3;
  radius: number;
  /** 0 open air, 1 buried, for ambient occlusion. */
  crowd(x: number, y: number, z: number): number;
}

const smooth = (t: number) => (t <= 0 ? 0 : t >= 1 ? 1 : t * t * (3 - 2 * t));

function perpendicular(t: Vector3) {
  const a = Math.abs(t.y) < 0.9 ? UP : new Vector3(1, 0, 0);
  return new Vector3().crossVectors(t, a).normalize();
}
/** `t` tilted by `angle` toward azimuth `around`. */
function tilt(t: Vector3, angle: number, around: number) {
  const n = perpendicular(t);
  const b = new Vector3().crossVectors(t, n);
  return t.clone().multiplyScalar(Math.cos(angle))
    .addScaledVector(n, Math.sin(angle) * Math.cos(around))
    .addScaledVector(b, Math.sin(angle) * Math.sin(around)).normalize();
}

export function embed(o: Organism): Space {
  const root = o.limbs[0];
  const limbs = new Map<Limb, LimbPath>();
  const leaves = new Map<Leaf, LeafPath>();
  const CELL = 8;
  const grid = new Map<number, number>();
  const key = (x: number, y: number, z: number) =>
    (Math.floor(x / CELL) + 2048) * 16777216 + (Math.floor(y / CELL) + 2048) * 4096 + (Math.floor(z / CELL) + 2048);
  const put = (v: Vector3, w: number) => {
    const k = key(v.x, v.y, v.z);
    grid.set(k, (grid.get(k) ?? 0) + w);
  };
  const look = (x: number, y: number, z: number) => {
    let sum = 0;
    for (let i = -1; i <= 1; i++) for (let j = -1; j <= 1; j++) for (let k = -1; k <= 1; k++) {
      const w = grid.get(key(x + i * CELL, y + j * CELL, z + k * CELL));
      if (w) sum += w / (1 + i * i + j * j + k * k);
    }
    return sum;
  };
  const R = 9 * Math.cbrt(o.leaves.length) + 30;
  let longest = 1;

  const lengthOf = (l: Limb) => l.length * (l.twig ? 0.85 : 0.66);
  const walk = (limb: Limb, from: Vector3, along: Vector3, want: Vector3, base: number): LimbPath => {
    const n = Math.max(4, Math.min(64, Math.ceil(lengthOf(limb) / (limb.twig ? 3 : 2.4)) + 1));
    const ds = lengthOf(limb) / (n - 1);
    const path: LimbPath = { p: new Float32Array(n * 3), t: new Float32Array(n * 3), d: new Float32Array(n), n };
    const pos = from.clone();
    const dir = along.clone();
    const aim = want.clone();
    // Limbs reach outward from the axis as much as up, which opens the crown.
    const pull = new Vector3(from.x, 0, from.z).normalize().addScaledVector(UP, 0.7).normalize();
    const lead = Math.min(0.5, 7 / Math.max(1, lengthOf(limb)));
    const turn = (limb.twig ? 0.5 : 1.9) * Math.min(1.4, 0.5 + lengthOf(limb) / 90);
    const hand = limb.depth % 2 ? 1 : -1;
    let bud = 0;
    let left = limb.weight;
    for (let i = 0; i < n; i++) {
      const u = i / (n - 1);
      // A fork pushes its parent's axis the other way.
      while (bud < limb.buds.length && limb.slots[bud] / limb.length <= u) {
        const child = limb.buds[bud].limb;
        const w = child ? child.weight : limb.buds[bud].leaf!.flow;
        if (child && bud < limb.buds.length - 1) {
          const kick = Math.min(0.6, (w / Math.max(left, 1e-6)) * 0.8);
          const away = tilt(aim, Math.PI / 2, bud * GOLDEN);
          aim.addScaledVector(away, -kick).normalize();
        }
        left -= w;
        bud++;
      }
      // Tendrils wind as they climb; each generation winds the other way.
      aim.applyAxisAngle(pull, (hand * turn * 2.1) / (n - 1));
      const goal = aim.clone().addScaledVector(pull, 0.22).normalize();
      dir.lerp(goal, i === 0 ? 0 : Math.min(1, 0.16 + 0.5 * smooth(u / lead / 2))).normalize();
      path.p.set([pos.x, pos.y, pos.z], i * 3);
      path.t.set([dir.x, dir.y, dir.z], i * 3);
      path.d[i] = base + i * ds;
      pos.addScaledVector(dir, ds);
    }
    return path;
  };
  const sample = (path: LimbPath, u: number) => {
    const f = Math.max(0, Math.min(1, u)) * (path.n - 1);
    const i = Math.min(path.n - 2, Math.floor(f));
    const k = f - i;
    const a = i * 3;
    const mixAt = (arr: Float32Array, c: number) => arr[a + c] + (arr[a + 3 + c] - arr[a + c]) * k;
    return {
      pos: new Vector3(mixAt(path.p, 0), mixAt(path.p, 1), mixAt(path.p, 2)),
      dir: new Vector3(mixAt(path.t, 0), mixAt(path.t, 1), mixAt(path.t, 2)).normalize(),
      dist: path.d[i] + (path.d[i + 1] - path.d[i]) * k,
    };
  };
  const setLeaf = (leaf: Leaf, base: Vector3, along: Vector3, out: Vector3, len: number, dist: number, peel: number) => {
    const early = along.clone().lerp(out, peel).normalize();
    const tip = base.clone().addScaledVector(out, len);
    leaves.set(leaf, { base, ctrl: base.clone().addScaledVector(early, len * 0.5), tip, dist: dist + len });
    longest = Math.max(longest, dist + len);
    put(tip, 1.2);
  };

  // --- the root: one heavy directory stands up, equals radiate
  const top = root.buds.flatMap((b) => (b.limb ? [b.limb] : [])).sort((a, b) => b.weight - a.weight);
  const most = Math.max(1, ...top.map((l) => l.leafCount));
  const all = top.reduce((n, l) => n + l.leafCount, 0) || 1;
  const spread = top.length ? Math.min(1, (1 - most / all) * 1.55) : 1;
  const mass = new Vector3();
  let placed = 1e-6;
  const queue: { limb: Limb; from: Vector3; along: Vector3; want: Vector3; base: number }[] = [];
  top.forEach((limb, i) => {
    const u = (i + 0.5) / Math.max(1, top.length);
    const polar = i === 0 ? 0.42 + spread * 0.3 : 0.75 + (0.55 + spread * 0.75) * u;
    const want = tilt(UP, polar, i * GOLDEN);
    queue.push({ limb, from: new Vector3(), along: want.clone(), want, base: 0 });
  });
  root.buds.flatMap((b) => (b.leaf ? [b.leaf] : [])).forEach((leaf, i, list) => {
    const u = (i + 0.5) / list.length;
    const polar = spread > 0.85 && !top.length ? Math.acos(1 - 2 * u) : Math.PI - 0.15 - 1.0 * Math.sqrt(u);
    const out = tilt(UP, polar, i * GOLDEN);
    setLeaf(leaf, new Vector3(), UP.clone().negate(), out, 10 + leaf.len * 1.3, 0, top.length ? 0.35 : 1);
  });

  while (queue.length) {
    // Heaviest first, so the great limbs claim their space before twigs fill in.
    let pick = 0;
    for (let i = 1; i < queue.length; i++) if (queue[i].limb.weight > queue[pick].limb.weight) pick = i;
    const { limb, from, along, want, base } = queue[pick];
    queue[pick] = queue[queue.length - 1];
    queue.pop();

    const len = lengthOf(limb);
    const crown = len + 2.2 * Math.cbrt(limb.leafCount) * 3;
    let best = want;
    let least = Infinity;
    if (limb.parent !== root || limb !== top[0]) {
      const opening = Math.acos(Math.max(-1, Math.min(1, along.dot(want))));
      for (let c = 0; c < 18; c++) {
        const angle = c === 0 ? 0 : 0.28 + 0.5 * (c / 18);
        const dir = c === 0 ? want : tilt(want, angle, c * GOLDEN);
        let cost = c === 0 ? 0 : angle * 1.2;
        for (const f of [0.4, 0.7, 1, 1.25]) {
          const x = from.x + dir.x * crown * f, y = from.y + dir.y * crown * f, z = from.z + dir.z * crown * f;
          cost += look(x, y, z) * 1.1;
          const r = Math.hypot(x, y - R * 0.5 * (1 - spread), z) / R;
          cost += r * r * 0.16;
          // Lean away from where the weight already is.
          cost += ((x * mass.x + z * mass.z) / (R * R)) * 1.6;
          if (y < -4) cost += (1 - spread) * 1.4;
        }
        if (Math.acos(Math.max(-1, Math.min(1, along.dot(dir)))) > opening + 0.7) cost += 2;
        if (cost < least) {
          least = cost;
          best = dir;
        }
      }
    }
    const path = walk(limb, from, along, best, base);
    limbs.set(limb, path);
    longest = Math.max(longest, base + len);
    for (let i = 1; i < path.n; i++) put(new Vector3(path.p[i * 3], path.p[i * 3 + 1], path.p[i * 3 + 2]), 0.7);

    const end = new Vector3().fromArray(path.p, (path.n - 1) * 3);
    placed += limb.leafCount;
    mass.lerp(end, limb.leafCount / placed);
    const count = limb.buds.length;
    const umbel = limb.twig && count <= 9;
    limb.buds.forEach((bud, i) => {
      const at = sample(path, (bud.leaf ? bud.leaf.slot : bud.limb.slot) / limb.length);
      const last = i === count - 1 && !umbel;
      if (bud.leaf) {
        const angle = umbel ? 1.25 * Math.sqrt((i + 0.3) / count) : last ? 0.15 : 1.12 - Math.min(0.45, bud.leaf.len * 0.018);
        setLeaf(bud.leaf, at.pos, at.dir, tilt(at.dir, angle, i * GOLDEN), bud.leaf.len * (umbel ? 0.95 : 0.85), at.dist, 0.3);
      } else {
        const angle = last ? 0.55 : Math.max(0.75, Math.abs(bud.limb.phi0) * 1.35);
        queue.push({ limb: bud.limb, from: at.pos, along: at.dir, want: tilt(at.dir, angle, i * GOLDEN), base: at.dist });
      }
    });
  }

  const lo = new Vector3(Infinity, Infinity, Infinity), hi = lo.clone().negate();
  for (const l of leaves.values()) { lo.min(l.tip); hi.max(l.tip); }
  const center = lo.clone().add(hi).multiplyScalar(0.5);
  let radius = 1;
  for (const l of leaves.values()) radius = Math.max(radius, l.tip.distanceTo(center));
  const typical = [...leaves.values()].map((l) => look(l.tip.x, l.tip.y, l.tip.z)).sort((a, b) => a - b);
  const dense = Math.max(4, typical[Math.floor(typical.length * 0.9)] * 1.5);
  return { limbs, leaves, longest, center, radius, crowd: (x, y, z) => Math.min(1, look(x, y, z) / dense) };
}
