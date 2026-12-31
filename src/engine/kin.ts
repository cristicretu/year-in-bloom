/** Forms a repo can take besides a tree, and the small folk who look after them. Each commit is still one tuft of leaves. */
import * as THREE from "three";
import { DYED, EYE, FLESH, Kit, LAMP, ROPE, dim } from "./kit";
import type { Leaf, Organism } from "./organism";
import { dice } from "./place";
import type { Space } from "./space";

export type Form = "tree" | "calf" | "shellback" | "bird" | "curl" | "balloon";
export const KIN: Form[] = ["calf", "shellback", "bird", "curl"];

/** One rounded part of a body: centre and radii. `bare` parts have no leaves. */
export interface Part { c: [number, number, number]; r: [number, number, number]; bare?: boolean }

/** Points spread evenly over the outside of some parts, leaving out what `keep` rejects. */
export function coat(parts: Part[], count: number, keep: (p: THREE.Vector3, n: THREE.Vector3) => boolean, seed: number) {
  const area = ({ r: [a, b, c] }: Part) => 4 * Math.PI * (((a * b) ** 1.6 + (a * c) ** 1.6 + (b * c) ** 1.6) / 3) ** (1 / 1.6);
  const furry = parts.filter((p) => !p.bare), total = furry.reduce((n, p) => n + area(p), 0), found: { p: THREE.Vector3; n: THREE.Vector3 }[] = [], want = Math.max(900, count * 4);
  let open = 0;
  for (const part of furry) {
    const n = Math.round((want * area(part)) / total);
    for (let i = 0; i < n; i++) {
      const y = 1 - (2 * (i + 0.5)) / n, a = i * 2.39996, w = Math.sqrt(1 - y * y), d = [Math.cos(a) * w, y, Math.sin(a) * w];
      const p = new THREE.Vector3(...d.map((v, k) => part.c[k] + v * part.r[k])), at = new THREE.Vector3(...d.map((v, k) => v / part.r[k])).normalize();
      if (p.y < 0.02 || parts.some((q) => q !== part && ((p.x - q.c[0]) / q.r[0]) ** 2 + ((p.y - q.c[1]) / q.r[1]) ** 2 + ((p.z - q.c[2]) / q.r[2]) ** 2 < 0.92) || !keep(p, at)) continue;
      open++;
      found.push({ p, n: at });
    }
  }
  // Dealt so the coat fills in everywhere at once.
  const roll = dice(seed), out = Array.from({ length: count }, (_, i) => found[Math.floor(((i + 0.5) * found.length) / count) % found.length]);
  for (let i = out.length - 1; i > 0; i--) { const j = Math.floor(roll() * (i + 1)); [out[i], out[j]] = [out[j], out[i]]; }
  return { spots: out, area: (total * open) / want };
}

const DARK = "#2c2530";
/** Two eyes that blink, set on a head looking along x. */
function eyes(kit: Kit, x: number, y: number, apart: number, size: number, born: number, cheek?: string) {
  for (const f of [-1, 1]) {
    const w = kit.world(x, y, apart * f);
    kit.born(born, w.x, w.y, w.z);
    kit.ball(x, y, apart * f, size * 0.7, size * 1.15, size, DARK, EYE);
    kit.ball(x + size * 0.55, y + size * 0.42, apart * f + size * 0.22, size * 0.3, size * 0.34, size * 0.3, "#ffffff", EYE, 1);
    if (cheek) kit.ball(x - size * 0.35, y - size * 2.1, apart * f * 1.28, size * 0.45, size * 0.6, size * 0.95, cheek, 0, 1);
  }
}

/** A sleeper curled on the ground, its head at `f` and turned to the viewer. Sizes are in body lengths. */
export const curled = (f: number): Part[] => [
  { c: [0, 0.42, 0], r: [1, 0.6, 0.68] }, { c: [-0.52 * f, 0.36, 0.1], r: [0.56, 0.47, 0.62] }, { c: [0.48 * f, 0.38, 0.2], r: [0.5, 0.45, 0.5] },
  { c: [0.6 * f, 0.33, 0.84], r: [0.4, 0.33, 0.36] },
  ...Array.from({ length: 8 }, (_, i): Part => { const u = i / 7, a = 2.9 - u * 1.75; return { c: [f * Math.cos(a) * 1.02, 0.17 - 0.03 * u, Math.sin(a) * 1.02 + 0.02], r: [0.2 - 0.05 * u, 0.17 - 0.03 * u, 0.2 - 0.05 * u] }; }),
];
/** Its face, ears, paws and the twigs on its brow. */
export function asleep(kit: Kit, f: number, fur: string, twigs: string) {
  const [x, y, z] = [0.6 * f, 0.33, 0.84], cream = "#f3e3c6";
  kit.usual = FLESH;
  for (const { c, r } of curled(f)) kit.ball(c[0], c[1], c[2], r[0] * 0.95, r[1] * 0.95, r[2] * 0.95, dim(fur, 0.62));
  kit.ball(x, y + 0.01, z + 0.045, 0.37, 0.29, 0.325, dim(fur, 1.12), 0, 3);
  kit.ball(x, y - 0.09, z + 0.27, 0.19, 0.13, 0.16, cream, 0, 3);
  kit.ball(x, y - 0.025, z + 0.42, 0.055, 0.038, 0.035, DARK);
  for (const side of [-1, 1]) kit.twig([[x, y - 0.06, z + 0.43], [x + side * 0.02, y - 0.115, z + 0.425], [x + side * 0.06, y - 0.12, z + 0.415]], 0.011, DARK);
  for (const side of [-1, 1]) {
    // Shut eyes: two quiet arcs.
    kit.twig(Array.from({ length: 6 }, (_, i) => { const a = Math.PI * (0.08 + 0.84 * (i / 5)), X = side * 0.19 - Math.cos(a) * 0.08, Y = 0.085 - Math.sin(a) * 0.05; return [x + X, y + Y, z + 0.052 + 0.325 * Math.sqrt(Math.max(0, 1 - (X / 0.37) ** 2 - (Y / 0.29) ** 2))] as [number, number, number]; }), 0.02, DARK);
    kit.ball(x + side * 0.265, y - 0.045, z + 0.265, 0.055, 0.036, 0.03, "#e79a92", 0, 1);
    kit.ball(x + side * 0.27, y + 0.24, z - 0.02, 0.075, 0.17, 0.05, fur);
    kit.ball(x + side * 0.275, y + 0.23, z + 0.02, 0.04, 0.12, 0.03, "#eeb7a6");
    const horn: [number, number, number][] = [[x + side * 0.12, y + 0.24, z], [x + side * 0.17, y + 0.42, z - 0.03], [x + side * 0.3, y + 0.55, z - 0.02], [x + side * 0.33, y + 0.72, z + 0.02]];
    kit.twig(horn, 0.032, twigs);
    kit.twig([horn[1], [x + side * 0.08, y + 0.55, z + 0.03], [x + side * 0.09, y + 0.66, z + 0.05]], 0.02, twigs);
    kit.twig([horn[2], [x + side * 0.44, y + 0.6, z + 0.01]], 0.017, twigs);
  }
  kit.ball(x - 0.28 * f, 0.075, z + 0.13, 0.2, 0.08, 0.1, cream);
  kit.ball(x - 0.22 * f, 0.07, z - 0.08, 0.2, 0.08, 0.1, cream);
  kit.usual = 0;
}
/** Where leaves must not cover that face. */
export const faceOf = (f: number) => (p: THREE.Vector3) => !(p.z > 0.9 && Math.abs(p.x - 0.6 * f) < 0.36 && p.y < 0.53);

function build(form: Form, tint: string, seed: number, born: number) {
  const kit = new Kit(), roll = dice(seed + 3), f = roll() < 0.5 ? -1 : 1, fur = tint, skin = "#f3e3c6", twig = "#8a6242";
  // Turned three quarters toward the viewer.
  const turn = form === "curl" || form === "balloon" ? 0 : -Math.PI / 2 + f * (0.45 + 0.45 * roll());
  kit.place(0, 0, 0, turn, 1);
  kit.born(born, 0, 0, 0);
  kit.usual = FLESH;
  const solid = (parts: Part[]) => parts.forEach(({ c, r, bare }) => bare || kit.ball(c[0], c[1], c[2], r[0] * 0.95, r[1] * 0.95, r[2] * 0.95, dim(fur, 0.66)));
  const spin = (p: THREE.Vector3) => kit.world(p.x, p.y, p.z);
  let parts: Part[] = [], keep = (_: THREE.Vector3) => true;
  if (form === "calf") {
    parts = [
      { c: [0, 0.98, 0], r: [0.78, 0.52, 0.5] }, { c: [0.56, 1.28, 0], r: [0.3, 0.42, 0.3] }, { c: [0.8, 1.72, 0], r: [0.38, 0.33, 0.35] },
      { c: [-0.8, 1.18, 0], r: [0.17, 0.2, 0.15] }, { c: [0.7, 2.02, 0.36], r: [0.09, 0.2, 0.13] }, { c: [0.7, 2.02, -0.36], r: [0.09, 0.2, 0.13] },
    ];
    keep = (p) => !(p.x > 0.8 && p.y > 1.36 && p.y < 1.98);
    solid(parts);
    kit.ball(0.84, 1.72, 0, 0.35, 0.3, 0.33, dim(fur, 1.1));
    for (const [x, z] of [[-0.48, -0.26], [-0.48, 0.26], [0.42, -0.26], [0.42, 0.26]]) kit.lathe(x, z, [[0.13, -0.06], [0.11, 0.1], [0.115, 0.4], [0.16, 0.85]], [dim(twig, 0.8), skin, dim(fur, 0.8)], 9);
    kit.ball(1.12, 1.62, 0, 0.19, 0.16, 0.2, skin);
    kit.ball(1.29, 1.68, 0, 0.05, 0.05, 0.07, DARK, 0, 1);
    for (const side of [-1, 1]) {
      const horn: [number, number, number][] = [[0.72, 2, 0.13 * side], [0.66, 2.26, 0.2 * side], [0.72, 2.46, 0.36 * side], [0.66, 2.66, 0.38 * side]];
      kit.twig(horn, 0.045, twig); kit.twig([horn[1], [0.84, 2.42, 0.16 * side]], 0.026, twig);
    }
    eyes(kit, 1.11, 1.8, 0.2, 0.066, born, "#eda49b");
  } else if (form === "shellback") {
    parts = [{ c: [0, 0.42, 0], r: [0.98, 0.86, 0.88] }];
    keep = (p) => p.y > 0.28;
    solid(parts);
    kit.lathe(0, 0, [[0.9, 0.1], [1.05, 0.26], [0.95, 0.36]], [skin, dim(skin, 0.9)], 22);
    kit.loft([{ c: [0.6, 0.32, 0], h: 0.24, d: 0.26 }, { c: [1.05, 0.5, 0], h: 0.2, d: 0.21 }, { c: [1.3, 0.78, 0], h: 0.17, d: 0.19 }], skin, 14);
    kit.ball(1.38, 0.95, 0, 0.31, 0.27, 0.3, skin);
    for (const [x, z] of [[0.6, 0.62], [0.6, -0.62], [-0.62, 0.58], [-0.62, -0.58]]) kit.ball(x, 0.1, z, 0.25, 0.18, 0.2, skin);
    kit.ball(-1.02, 0.16, 0, 0.2, 0.09, 0.09, skin);
    // Something is always growing on the crown of its head.
    kit.twig([[1.33, 1.2, 0], [1.3, 1.36, 0.02], [1.36, 1.48, 0]], 0.03, "#6f9a4a");
    for (const side of [-1, 1]) kit.ball(1.36 + 0.02 * side, 1.5, 0.12 * side, 0.09, 0.035, 0.13, "#8cc152", 0, 1);
    eyes(kit, 1.61, 1.0, 0.16, 0.052, born, "#eda49b");
  } else if (form === "bird") {
    parts = [
      { c: [0, 0.76, 0], r: [0.74, 0.62, 0.62] }, { c: [0.42, 1.38, 0], r: [0.42, 0.4, 0.4] }, { c: [-0.76, 0.98, 0], r: [0.36, 0.13, 0.26] },
      { c: [-0.08, 0.82, 0.56], r: [0.46, 0.32, 0.13] }, { c: [-0.08, 0.82, -0.56], r: [0.46, 0.32, 0.13] },
    ];
    keep = (p) => !(p.x > 0.44 && p.y > 1.06 && p.y < 1.7 && Math.abs(p.z) < 0.4);
    solid(parts);
    kit.ball(0.5, 1.37, 0, 0.37, 0.35, 0.37, skin);
    kit.loft([{ c: [0.82, 1.33, 0], h: 0.085, d: 0.12 }, { c: [1.0, 1.3, 0], h: 0.045, d: 0.07 }, { c: [1.09, 1.26, 0], h: 0.008, d: 0.01 }], "#e79a3c", 10);
    for (const side of [-1, 1]) { kit.twig([[0.02, 0.3, 0.2 * side], [0.04, 0, 0.2 * side]], 0.05, "#d98a3a"); kit.ball(0.14, 0.03, 0.2 * side, 0.18, 0.035, 0.11, "#d98a3a", 0, 1); }
    kit.twig([[0.4, 1.74, 0], [0.3, 1.94, 0.03], [0.36, 2.08, 0]], 0.03, twig);
    eyes(kit, 0.82, 1.47, 0.17, 0.062, born, "#eda49b");
  } else if (form === "curl") {
    parts = curled(f);
    keep = faceOf(f);
    asleep(kit, f, fur, twig);
  } else {
    parts = [{ c: [0, 0, 0], r: [1, 1.04, 1] }];
    kit.ball(0, 0, 0, 0.94, 0.98, 0.94, dim(fur, 0.66));
    kit.lathe(0, 0, [[0.2, -1.24], [0.62, -0.8]], ["#f6ead2"], 14);
    kit.lathe(0, 0, [[0.24, -1.92], [0.3, -1.62], [0.32, -1.58]], ["#b98a58", "#8f6540"], 10);
    kit.lathe(0, 0, [[0, -1.9], [0.24, -1.92]], ["#8f6540"], 10);
    for (let i = 0; i < 4; i++) { const a = (i / 4) * Math.PI * 2 + 0.4; kit.twig([[Math.cos(a) * 0.29, -1.6, Math.sin(a) * 0.29], [Math.cos(a) * 0.34, -1.1, Math.sin(a) * 0.34]], 0.014, "#8a6a48"); }
    kit.ball(0, -1.36, 0, 0.07, 0.09, 0.07, "#ffd98a", LAMP, 1);
    for (const [a, b] of [[0, 1], [1, 2], [2, 3], [3, 0]]) { // a rope down to the grass
      const at = (k: number, y: number) => [Math.cos((k / 4) * 6.2832) * 0.012, y, Math.sin((k / 4) * 6.2832) * 0.012];
      kit.quad(at(a, -1.9), at(b, -1.9), at(b, -9), at(a, -9), "#a98c62", ROPE);
    }
  }
  return { kit, parts, keep: form === "curl" ? keep : keep, spin };
}

/** Puts an organism's leaves on a body instead of branches. */
export function embody(o: Organism, form: Form, tint: string, seed: number, grow: number): Space & { skin: THREE.BufferGeometry; tuft: number } {
  const { kit, parts, keep, spin } = build(form, tint, seed, o.limbs[0].start);
  const { spots, area } = coat(parts, o.leaves.length, keep, seed), size = (9 * Math.cbrt(o.leaves.length) + 30) * (form === "balloon" ? 0.32 : form === "curl" ? 0.42 : 0.34) * grow;
  const leaves = new Map<Leaf, { base: THREE.Vector3; ctrl: THREE.Vector3; tip: THREE.Vector3; dist: number }>(), low = new Map<THREE.Vector3, number>();
  let radius = 1;
  o.leaves.forEach((l, i) => {
    const tip = spin(spots[i].p.clone()).multiplyScalar(size);
    leaves.set(l, { base: tip, ctrl: tip, tip, dist: 0 });
    low.set(tip, 0.5 - 0.5 * spots[i].n.y);
    radius = Math.max(radius, tip.length());
  });
  const skin = kit.geometry().scale(size, size, size), seat = skin.getAttribute("aSeat");
  for (let i = 0; i < seat.count; i++) seat.setXYZ(i, seat.getX(i) * size, seat.getY(i) * size, seat.getZ(i) * size);
  return {
    limbs: new Map(), leaves, longest: 1, center: new THREE.Vector3(), radius, young: 0, unit: radius / 1.2, bole: form === "balloon" ? size * 3.1 : 0, flowers: new Set(),
    crowd: (tip) => low.get(tip) ?? 0, skin, tuft: size * Math.max(0.15, Math.min(0.32, 1.05 * Math.sqrt(area / o.leaves.length))),
  };
}

/** One of the folk: a seedling in a coat, with a lantern. One unit tall. */
export function seedling() {
  const kit = new Kit();
  kit.place(0, 0, 0, 0, 1);
  kit.usual = FLESH;
  kit.lathe(0, 0, [[0.2, 0], [0.33, 0.06], [0.32, 0.22], [0.24, 0.42], [0.15, 0.52]], ["#ffffff"], 14, DYED);
  for (const side of [-1, 1]) kit.ball(0.05, 0.02, 0.12 * side, 0.11, 0.05, 0.08, "#7a5238", 0, 1);
  kit.ball(0, 0.66, 0, 0.26, 0.24, 0.27, "#fbefd9");
  kit.twig([[0, 0.88, 0], [-0.02, 1, 0]], 0.025, "#6f9a4a");
  for (const side of [-1, 1]) kit.ball(-0.02, 1.04, 0.13 * side, 0.075, 0.03, 0.14, "#8cc152", 0, 1);
  for (const side of [-1, 1]) kit.ball(0.235, 0.67, 0.1 * side, 0.025, 0.05, 0.035, DARK, 0, 1);
  for (const side of [-1, 1]) kit.ball(0.2, 0.58, 0.17 * side, 0.02, 0.025, 0.04, "#eda49b", 0, 1);
  kit.twig([[0.12, 0.36, 0.22], [0.3, 0.46, 0.34], [0.34, 0.66, 0.36]], 0.02, "#8a6242");
  kit.ball(0.36, 0.53, 0.36, 0.07, 0.085, 0.07, "#ffd98a", LAMP, 1);
  return kit.geometry();
}

/** A whale the size of a hill, with a meadow on its back. Looks along x, about two units long. */
export function whale() {
  const kit = new Kit();
  kit.place(0, 0, 0, 0, 1);
  kit.usual = FLESH;
  const back = "#5f8fc4", belly = "#fff3df", n = 34;
  /** Blunt at the nose, deepest a third of the way along, then a long taper. */
  const at = (u: number) => { const w = u < 0.32 ? Math.sqrt(Math.max(0, 1 - ((0.32 - u) / 0.32) ** 2.2)) : Math.max(0, 1 - ((u - 0.32) / 0.7) ** 1.55); return { x: 1 - 2 * u, y: 0.16 * u ** 2.4, h: 0.012 + 0.35 * w, d: 0.012 + 0.4 * w }; };
  kit.loft(Array.from({ length: n }, (_, i) => { const q = at((i / (n - 1)) ** 1.15); return { c: [q.x, q.y, 0] as [number, number, number], h: q.h, d: q.d }; }), (u, a) => (a > 1.82 && u < 0.9 ? (Math.floor(a * 11) % 2 && u < 0.55 ? dim(belly, 0.86) : belly) : back), 44);
  for (const f of [-1, 1]) {
    // Long fins, and flukes that spread flat.
    const fin = [[0.46, -0.16, 0.34 * f], [0.2, -0.2, 0.36 * f], [-0.02, -0.34, 0.9 * f], [0.16, -0.3, 0.8 * f]], fluke = [[-0.8, 0.12, 0], [-0.98, 0.16, 0], [-1.3, 0.2, 0.5 * f], [-1.12, 0.18, 0.42 * f]];
    for (const [q, color] of [[fin, back], [fluke, back]] as [number[][], string][]) { kit.quad(q[0], q[1], q[2], q[3], color); kit.quad(q[3], q[2], q[1], q[0], dim(color, 0.9)); }
    kit.ball(0.7, -0.045, 0.325 * f, 0.034, 0.038, 0.022, DARK, 0, 1);
    kit.ball(0.712, -0.03, 0.343 * f, 0.011, 0.012, 0.008, "#ffffff", 0, 1);
  }
  const roll = dice(9);
  for (let i = 0; i < 30; i++) { // moss, then a little wood
    const u = 0.2 + 0.42 * roll(), q = at(u), z = (roll() - 0.5) * q.d * 0.9, y = q.y + q.h * Math.sqrt(1 - (z / q.d) ** 2);
    if (i < 18) kit.ball(q.x, y - 0.012, z, 0.12, 0.03, 0.09, ["#8cc152", "#79b14c", "#a3cc62"][i % 3], 0, 1);
    else { const h = 0.05 + 0.07 * roll(); kit.twig([[q.x, y - 0.02, z], [q.x, y + h, z]], 0.01, "#8a6242"); kit.ball(q.x, y + h, z, 0.06, 0.055 + 0.03 * roll(), 0.06, ["#7fb455", "#9ac65c", "#f2b0ca", "#6fa552"][i % 4], 0, 1); }
  }
  return kit.geometry();
}
/** A carp for the sky, one unit long. Dyed one by one. */
export function koi() {
  const kit = new Kit();
  kit.place(0, 0, 0, 0, 1);
  const rings = Array.from({ length: 14 }, (_, i) => { const u = i / 13, w = Math.sin(Math.PI * u ** 0.6) ** 0.8; return { c: [0.5 - u * 0.85, 0, 0] as [number, number, number], h: Math.max(0.008, 0.15 * w), d: Math.max(0.006, 0.12 * w) }; });
  kit.loft(rings, "#ffffff", 12, DYED);
  kit.tri([[-0.3, 0, 0], [-0.68, 0.2, 0.02], [-0.56, 0, 0]], "#ffffff", DYED); kit.tri([[-0.3, 0, 0], [-0.56, 0, 0], [-0.68, -0.18, 0.02]], "#ffffff", DYED);
  kit.tri([[0.16, 0.13, 0], [-0.16, 0.11, 0], [-0.08, 0.26, 0]], "#ffffff", DYED);
  for (const f of [-1, 1]) { kit.tri([[0.2, -0.05, 0.1 * f], [0.02, -0.06, 0.1 * f], [-0.02, -0.14, 0.32 * f]], "#ffffff", DYED); kit.ball(0.37, 0.025, 0.07 * f, 0.02, 0.022, 0.014, DARK, 0, 1); }
  return kit.geometry();
}
/** An engine and its wagons, about four units long, looking along x. */
export function train() {
  const kit = new Kit();
  kit.place(0, 0, 0, 0, 1);
  const wheels = (x: number) => { for (const f of [-1, 1]) kit.ball(x, 0.1, 0.2 * f, 0.1, 0.1, 0.03, "#3d3038", 0, 1); };
  kit.loft([{ c: [1.62, 0.44, 0], h: 0.17, d: 0.17 }, { c: [2.2, 0.44, 0], h: 0.17, d: 0.17 }, { c: [2.26, 0.44, 0], h: 0.02, d: 0.02 }], "#3f6f63", 14);
  kit.box(1.26, 0.18, -0.22, 0.42, 0.66, 0.44, "#4c8374"); kit.box(1.2, 0.84, -0.27, 0.54, 0.06, 0.54, "#c4573a"); kit.box(1.2, 0.12, -0.2, 1.06, 0.1, 0.4, "#7a3f34");
  kit.lathe(2.05, 0, [[0.05, 0.58], [0.05, 0.78], [0.09, 0.84]], ["#3d3038"], 8);
  for (const f of [-1, 1]) kit.box(1.36, 0.5, f > 0 ? 0.22 : -0.235, 0.22, 0.2, 0.015, "#ffd98a", LAMP);
  [1.4, 1.75, 2.1].forEach(wheels);
  for (let i = 0; i < 4; i++) {
    const x = 0.24 - i * 1.02, c = ["#e8c56f", "#c4573a", "#e9ddc2", "#6f9dba"][i];
    kit.box(x, 0.16, -0.21, 0.9, 0.5, 0.42, c); kit.box(x - 0.03, 0.66, -0.25, 0.96, 0.06, 0.5, dim(c, 0.6)); kit.box(x + 0.9, 0.2, -0.03, 0.14, 0.05, 0.06, "#3d3038");
    for (const f of [-1, 1]) for (let k = 0; k < 4; k++) kit.box(x + 0.09 + k * 0.2, 0.36, f > 0 ? 0.21 : -0.225, 0.13, 0.19, 0.015, "#ffd98a", LAMP);
    wheels(x + 0.18); wheels(x + 0.72);
  }
  return kit.geometry();
}
