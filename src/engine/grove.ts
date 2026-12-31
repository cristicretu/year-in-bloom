/** Finds each tree of a grove a place to stand. */
import { Vector3 } from "three";
import { land, pathAt } from "./land";
import { dice, type Terrain } from "./place";

export interface Size { wide: number; high: number; wood?: boolean }

/**
 * The first tree takes the hilltop. The others, largest first, look for the spot nearest to it
 * where they neither touch nor hide another tree, seen from where the viewer starts.
 * The wood comes last, in the order it grew.
 */
export function plantAll(sizes: Size[], s: number, ground: Terrain, aspect: number, seed: number): Vector3[] {
  const roll = dice(seed + 101), out: Vector3[] = [], yaw = 0.12, cs = Math.cos(yaw), sn = Math.sin(yaw);
  const { home } = ground, across = aspect > 1.25 ? 1.2 : aspect > 0.8 ? 0.8 : 0.5, edge = aspect > 1.25 ? 2.3 : aspect > 0.8 ? 1.25 : 0.9;
  const crowded = sizes.some((d) => d.wood);
  sizes.forEach((me, i) => {
    if (!i) return void out.push(new Vector3());
    const wide = me.wide / s;
    let best = new Vector3(), least = Infinity;
    for (let c = 0; c < 700; c++) {
      if (me.wood) {
        const a = roll() * Math.PI * 2, r = 7.5 * Math.sqrt(roll()), x = Math.cos(a) * r, z = Math.sin(a) * r;
        // The wood spreads outward from behind the hilltop, and leaves the near slope and the cottage in view.
        let cost = Math.hypot(x / (0.85 * across), (z + 1.5) / (aspect > 1.25 ? 1.15 : aspect > 0.8 ? 1.75 : 2.1)) + 0.3 * roll();
        cost += 6 * Math.max(0, z + 0.5 - (aspect > 1.25 ? 0.5 : 0.9) * Math.max(0, Math.abs(x) - 1.25 * across)) + 6 * Math.max(0, z - 1.1);
        cost += 5 * Math.max(0, 0.45 + wide * 0.8 - Math.hypot(x - home.x, z - home.z));
        if (z > home.z) cost += 4 * Math.max(0, 0.25 + wide * 0.85 - Math.abs((x - home.x) * cs - (z - home.z) * sn));
        out.forEach((at, j) => (cost += 12 * Math.max(0, 1 - Math.hypot(x - at.x / s, z - at.z / s) / ((wide + sizes[j].wide / s) * 0.74))));
        if (cost < least) { least = cost; best = new Vector3(x * s, 0, z * s); }
        continue;
      }
      const a = roll() * Math.PI * 2, r = 0.5 + 3.6 * roll(), x = Math.cos(a) * r, z = Math.sin(a) * r;
      let cost = Math.hypot(x / across, z / 0.9) + 0.25 * roll();
      if (crowded) cost += 1.5 * Math.max(0, -0.5 - z);
      cost += 5 * Math.max(0, z - 0.95) + 1.2 * Math.max(0, -2.4 - z) + 4 * Math.max(0, Math.abs(x) - edge);
      cost += 6 * Math.max(0, 0.6 + wide * 0.75 - Math.hypot(x - home.x, z - home.z));
      if (pathAt(x * s, z * s, s, ground) < 0.17) cost += 4;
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
    if (pathAt(x, z, s, ground) < 0.1 || trunks.some((t) => Math.hypot(t.x - x, t.z - z) < s * 0.13)) continue;
    out.push(new Vector3(x, land(x, z, s, ground), z));
  }
  while (out.length < n) out.push(new Vector3(0, land(0, s, s, ground), s));
  return out;
}
