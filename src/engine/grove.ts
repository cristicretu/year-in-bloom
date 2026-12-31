/** Finds each tree of a grove a place to stand. */
import { Vector3 } from "three";
import { dry, land, pathAt } from "./land";
import { dice, type Place, type Terrain } from "./place";

export interface Size { wide: number; high: number }

/**
 * The first tree takes the hilltop. The others, largest first, look for the spot that suits the place's
 * layout best, where they neither touch nor hide another tree, seen from where the viewer starts.
 * `taken` is ground already built on, and where across it should not be hidden.
 */
export function plantAll(sizes: Size[], s: number, { ground, layout, seed }: Place, aspect: number, taken?: { x: number; z: number; r: number; face: number }): Vector3[] {
  const roll = dice(seed + 101), out: Vector3[] = [], yaw = 0.12, cs = Math.cos(yaw), sn = Math.sin(yaw);
  const { home } = ground, across = aspect > 1.25 ? 1.2 : aspect > 0.8 ? 0.8 : 0.5, edge = aspect > 1.25 ? 2.5 : aspect > 0.8 ? 1.35 : 0.9, side = roll() < 0.5 ? -1 : 1;
  /** How far a spot strays from the layout. */
  const stray = (x: number, z: number) =>
    layout === "ring" ? 2.2 * Math.abs(Math.hypot(x / across, z / 0.95) - 1.45) + 0.5 * Math.max(0, -z)
    : layout === "arc" ? 1.8 * Math.abs(z - 0.95 + 0.42 * (x / across) ** 2) + 0.3 * Math.abs(x / across)
    : layout === "drift" ? 1.1 * Math.hypot((x - side * 1.15 * across) / across, (z - 0.15) / 0.8) + 0.5 * Math.max(0, -side * x)
    : Math.hypot(x / across, z / 0.9);
  sizes.forEach((me, i) => {
    if (!i) return void out.push(new Vector3());
    const wide = me.wide / s;
    let best = new Vector3(), least = Infinity;
    for (let c = 0; c < 700; c++) {
      const a = roll() * Math.PI * 2, r = 0.5 + 3.6 * roll(), x = Math.cos(a) * r, z = Math.sin(a) * r;
      let cost = stray(x, z) + 0.3 * roll();
      cost += 5 * Math.max(0, z - 1.05) + 1.2 * Math.max(0, -2.4 - z) + 4 * Math.max(0, Math.abs(x) + Math.max(0, wide - 0.3) - edge);
      cost += 6 * Math.max(0, 0.6 + wide * 0.75 - Math.hypot(x - home.x, z - home.z));
      if (pathAt(x * s, z * s, s, ground) < 0.17) cost += 4;
      if (!dry(x * s, z * s, s, ground, 0.07)) cost += 9;
      if (taken) cost += 8 * Math.max(0, taken.r + wide * 0.4 - Math.hypot(x - taken.x, z - taken.z));
      if (taken) cost += (z > taken.z ? 7 : 0) * Math.max(0, 0.6 * taken.r + wide * 0.9 - Math.abs(x - taken.face));
      // The corners in front are where the captions go, and the list of repos on the right stands taller.
      cost += 12 * Math.max(0, z + 0.55 * (Math.abs(x) + Math.max(0, wide - 0.3)) + 0.9 * Math.max(0, x + Math.max(0, wide - 0.3) - 1.2) - 1.2);
      out.forEach((at, j) => {
        const you = sizes[j], X = at.x / s, Z = at.z / s, W = you.wide / s;
        cost += 14 * Math.max(0, 1 - Math.hypot(x - X, z - Z) / ((wide + W) * 0.86));
        const apart = Math.abs((x - X) * cs - (z - Z) * sn) / (wide + W), near = (z - Z) * cs + (x - X) * sn > 0;
        const ratio = near ? me.high / you.high : you.high / me.high;
        cost += 2.4 * Math.max(0, 0.92 - apart) * Math.min(1.5, ratio);
      });
      if (cost < least) { least = cost; best = new Vector3(x * s, 0, z * s); }
    }
    best.y = land(best.x, best.z, s, ground);
    out.push(best);
  });
  return out;
}

/** Spots for single flowers, mostly on the near side of the hill, clear of trunks and the path. */
export function bedSpots(n: number, trunks: Vector3[], s: number, ground: Terrain, seed: number): Vector3[] {
  const roll = dice(seed + 131), out: Vector3[] = [];
  for (let tries = 0; out.length < n && tries < n * 40; tries++) {
    const a = Math.PI / 2 + (roll() - 0.5) * Math.PI * 1.5, r = s * (0.35 + 1.7 * Math.sqrt(roll())), x = Math.cos(a) * r, z = Math.sin(a) * r * 0.8;
    if (!dry(x, z, s, ground) || pathAt(x, z, s, ground) < 0.1 || trunks.some((t) => Math.hypot(t.x - x, t.z - z) < s * 0.13)) continue;
    out.push(new Vector3(x, land(x, z, s, ground), z));
  }
  while (out.length < n) out.push(new Vector3(0, land(0, s, s, ground), s));
  return out;
}

/** Where each of the folk potters about, in scenery units: open grass near the trees, mostly in view. */
export function haunts(n: number, trunks: Vector3[], s: number, ground: Terrain, seed: number): [number, number][] {
  const roll = dice(seed + 151), out: [number, number][] = [];
  for (let tries = 0; out.length < n && tries < 4000; tries++) {
    const a = Math.PI * (0.5 + (roll() - 0.5) * 1.25), r = 0.5 + 1.5 * Math.sqrt(roll()), x = Math.cos(a) * r * 1.15, z = Math.sin(a) * r * 0.85;
    if (!dry(x * s, z * s, s, ground, 0.12) || trunks.some((t) => Math.hypot(t.x / s - x, t.z / s - z) < 0.24) || out.some(([X, Z]) => Math.hypot(X - x, Z - z) < 0.2)) continue;
    out.push([x, z]);
  }
  return out;
}
