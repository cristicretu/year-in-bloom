/**
 * Where a year keeps the work it won't name: a town with lit windows and shut doors. Each house stands for
 * so many contributions. It floats on an island, climbs a crag, or rides on the back of something asleep.
 */
import * as THREE from "three";
import type { Lot } from "./garden";
import { asleep, coat, curled, faceOf } from "./kin";
import { FALLS, Kit, LAMP, TURF, dim } from "./kit";
import { land } from "./land";
import { dice, type Hold, type Place } from "./place";
import type { Puff } from "./props";

export interface Sprig extends Puff { /** Seconds into the story. */ born: number; /** A colour of its own instead of the season's. */ tint?: string }
export interface Keep {
  hold: Hold;
  solid: THREE.BufferGeometry;
  sprigs: Sprig[];
  /** The middle of each house, in the order they were built. */
  homes: THREE.Vector3[];
  /** What each house stands on. */
  seats: THREE.Vector3[];
  flues: THREE.Vector3[];
  at: THREE.Vector3;
  /** Half its width, and how far it reaches up and down from `at`. */
  wide: number; high: number;
}
/** How large it ends up, in scenery units, for so many houses. */
export const spanOf = (hold: Hold, n: number) => (hold === "giant" ? 0.6 + 0.1 * Math.sqrt(n) : hold === "isle" ? 0.42 + 0.12 * Math.sqrt(n) : 0.45 + 0.12 * Math.sqrt(n));

/** Where it stands, so that it neither hides the largest tree nor is hidden by it. */
export function siteOf(place: Place, n: number, aspect: number): { x: number; y: number; z: number; r: number } {
  const { hold, ground } = place, r = spanOf(hold, n), side = -Math.sign(ground.home.x), roll = dice(place.seed + 401), loose = 0.9 + 0.2 * roll();
  const k = aspect > 1.25 ? 1 : aspect > 0.8 ? 0.66 : 0.3;
  if (hold === "isle") return { x: side * (1.5 + 0.55 * r) * k * loose, y: aspect > 1.25 ? 1.75 + 0.45 * r : 2.35 + 0.6 * r, z: -1.7 - 0.5 * r, r };
  const x = side * (hold === "crag" ? 1.35 + 0.72 * r : 1.15 + 0.62 * r) * k * loose, z = -(hold === "crag" ? 1.5 + 0.95 * r : 1.35 + 0.8 * r) - (1 - k) * 0.8;
  const around = Array.from({ length: 12 }, (_, i) => land(x + Math.cos(i * 0.5236) * r * 0.75, z + Math.sin(i * 0.5236) * r * 0.6, 1, ground)).sort((a, b) => a - b);
  return { x, y: Math.max(around[hold === "giant" ? 6 : 3], ground.water - 0.04 * r, hold === "giant" ? -0.55 : -9) - 0.05 * r, z, r };
}

/** Roofs in the colours of the month each house was built. */
const ROOFS = ["#6f8fb8", "#8b8fc4", "#c98fb4", "#e39aa6", "#8fae6a", "#5fa08a", "#d8a94a", "#d9764a", "#c4573a", "#b8643c", "#8a5a6c", "#58749c"];
const WALLS = ["#f7efe0", "#f4e2c4", "#f6dfd4", "#e9ecdf", "#fbf4e6", "#ecd6b4"];
const TIMBER = "#7b4f34", PANE = "#ffd98a", STONE = "#b3a894";

function pane(kit: Kit, x: number, y: number, z: number, side: 0 | 1, w = 0.3, h = 0.36) {
  if (side) { kit.box(x - 0.02, y - 0.05, z - w / 2 - 0.05, 0.05, h + 0.1, w + 0.1, TIMBER); kit.box(x - 0.03, y, z - w / 2, 0.08, h, w, PANE, LAMP); }
  else { kit.box(x - w / 2 - 0.05, y - 0.05, z - 0.02, w + 0.1, h + 0.1, 0.05, TIMBER); kit.box(x - w / 2, y, z - 0.03, w, h, 0.08, PANE, LAMP); }
}
function gable(kit: Kit, w: number, d: number, y: number, rise: number, roof: string, wall: string) {
  const W = w / 2, D = d / 2, o = 0.2, drop = (rise * o) / D, t = 0.09;
  kit.tri([[W, y, D], [W, y, -D], [W, y + rise, 0]], wall); kit.tri([[-W, y, -D], [-W, y, D], [-W, y + rise, 0]], wall);
  for (const f of [1, -1]) {
    const a = [-W - o, y - drop, (D + o) * f], b = [W + o, y - drop, (D + o) * f], c = [W + o, y + rise, 0], e = [-W - o, y + rise, 0], up = (p: number[]) => [p[0], p[1] + t, p[2]];
    if (f > 0) { kit.quad(up(a), up(b), up(c), up(e), roof); kit.quad(b, a, e, c, dim(roof, 0.5)); kit.quad(a, b, up(b), up(a), dim(roof, 0.7)); }
    else { kit.quad(up(b), up(a), up(e), up(c), roof); kit.quad(a, b, c, e, dim(roof, 0.5)); kit.quad(b, a, up(a), up(b), dim(roof, 0.7)); }
    for (const [p, q] of [[a, e], [b, c]]) { kit.quad(p, up(p), up(q), q, dim(roof, 0.7)); kit.quad(q, up(q), up(p), p, dim(roof, 0.7)); }
  }
}
/** A house about two units wide, on a footing deep enough for a slope. Returns its height. */
function dwelling(kit: Kit, kind: number, roof: string, roll: () => number): number {
  const wall = WALLS[Math.floor(roll() * WALLS.length)], door = ["#5f7f58", "#a4513b", "#4c6f9c", "#c98a3c"][Math.floor(roll() * 4)];
  if (kind === 3) { // the hall in the middle of town, with a clock
    kit.box(-1, -2, -1, 2, 5.2, 2, wall);
    kit.box(-1.12, 3.1, -1.12, 2.24, 0.22, 2.24, TIMBER);
    for (const x of [-0.5, 0.5]) for (const y of [0.5, 1.5]) pane(kit, x, y, 1.0, 0, 0.36, 0.5);
    for (const x of [-1, 1]) for (const y of [0.5, 1.5]) pane(kit, x, y, 0, 1, 0.4, 0.5);
    kit.box(-0.72, 3.3, -0.72, 1.44, 1.7, 1.44, wall);
    for (const f of [1, -1]) { kit.lathe(0, 0, [[0, 0]], [wall]); kit.ball(0, 4.2, 0.72 * f, 0.44, 0.44, 0.05, "#fff3d0", f > 0 ? LAMP : 0); kit.box(-0.035, 4.2, f > 0 ? 0.76 : -0.79, 0.07, 0.32, 0.03, "#4a3024"); kit.box(0, 4.17, f > 0 ? 0.76 : -0.79, 0.24, 0.07, 0.03, "#4a3024"); }
    kit.lathe(0, 0, [[1.16, 4.95], [0.62, 5.7], [0.2, 6.9], [0, 7.6]], [roof, dim(roof, 0.94), roof], 4);
    flag(kit, 7.5, "#e0604d");
    return 7.6;
  }
  if (kind === 2) { // a round tower
    const h = 2.6 + 1.4 * roll();
    kit.lathe(0, 0, [[0.86, -2], [0.8, 0.1], [0.68, h]], [STONE, wall], 12);
    kit.lathe(0, 0, [[0.98, h - 0.12], [0.55, h + 0.75], [0.16, h + 1.7], [0, h + 2]], [roof, dim(roof, 0.95), roof], 12);
    for (const y of [0.7, 1.7]) for (const a of [0.1, 1.9, 4.1]) kit.ball(Math.sin(a) * 0.74, y + a * 0.12, Math.cos(a) * 0.74, 0.17, 0.24, 0.17, PANE, LAMP, 1);
    kit.box(-0.2, 0, 0.74, 0.4, 0.62, 0.1, door);
    if (roll() < 0.6) flag(kit, h + 1.95, ["#e0604d", "#f3c443", "#6f9be8"][Math.floor(roll() * 3)]);
    return h + 2;
  }
  const w = kind ? 1.4 : 1.9, d = kind ? 1.35 : 1.5, h = kind ? 2 + 0.5 * roll() : 1.05, rise = kind ? 1.15 : 0.95;
  kit.box(-w / 2 - 0.05, -2, -d / 2 - 0.05, w + 0.1, 2.12, d + 0.1, STONE);
  kit.box(-w / 2, 0, -d / 2, w, h, d, wall);
  if (kind) { kit.box(-w / 2 - 0.1, 1.05, -d / 2 - 0.1, w + 0.2, h - 1.05, d + 0.2, dim(wall, 0.95)); kit.box(-w / 2 - 0.13, 1, -d / 2 - 0.13, w + 0.26, 0.09, d + 0.26, TIMBER); }
  gable(kit, w + (kind ? 0.2 : 0), d + (kind ? 0.2 : 0), h, rise, roof, wall);
  kit.box(-0.2, 0, d / 2, 0.4, 0.68, 0.06, door);
  const D = d / 2 + (kind ? 0.1 : 0), W = w / 2 + (kind ? 0.1 : 0);
  if (kind) for (const x of [-0.36, 0.36]) pane(kit, x, 1.35, D, 0); else for (const x of [-0.6, 0.6]) pane(kit, x, 0.36, D, 0);
  for (const x of [-W, W]) pane(kit, x, kind ? 1.35 : 0.36, 0, 1);
  pane(kit, 0, kind ? 1.35 : 0.36, -D, 0);
  kit.box(w * 0.2, h + 0.2, -0.35, 0.26, rise + 0.25, 0.26, dim(STONE, 0.9));
  return h + rise;
}
function flag(kit: Kit, y: number, color: string) {
  kit.box(-0.025, y, -0.025, 0.05, 0.8, 0.05, TIMBER);
  kit.tri([[0.02, y + 0.78, 0], [0.62, y + 0.6, 0.06], [0.02, y + 0.42, 0]], color); kit.tri([[0.02, y + 0.42, 0], [0.62, y + 0.6, 0.06], [0.02, y + 0.78, 0]], color);
}

const FURS = [["#6fa07a", "#86b487", "#5c8f78"], ["#c4a171", "#d8b988", "#b08a5e"], ["#8a9cc8", "#a3b2d8", "#7486b4"], ["#b98aa8", "#cfa3bd", "#a07494"]];

export function keepOf(lots: Lot[], s: number, place: Place, aspect: number): Keep {
  const { hold } = place, n = lots.length, site = siteOf(place, n, aspect), R = site.r, roll = dice(place.seed + 433), kit = new Kit(), first = lots[0].start;
  const wave = (a: number) => 1 + 0.09 * Math.sin(3 * a + place.seed % 6) + 0.05 * Math.sin(5 * a + place.seed % 5), f = -Math.sign(site.x) || 1;
  const parts = curled(-f), H = hold === "crag" ? R * 1.05 : R * 0.11, sprigs: Sprig[] = [];
  /** Height of the surface people build on. */
  const top = (x: number, z: number) => {
    if (hold === "giant") return R * Math.max(...parts.slice(0, 3).map(({ c, r }) => { const k = 1 - ((x / R - c[0]) / r[0]) ** 2 - ((z / R - c[2]) / r[2]) ** 2; return k > 0 ? c[1] + r[1] * Math.sqrt(k) : 0; }));
    const k = Math.min(1, Math.hypot(x, z) / (R * wave(Math.atan2(z, x))));
    if (hold === "isle") return H * (1 - k * k);
    const y = H * (1 - k) ** 0.9, t = 0.2, g = y / t, m = Math.floor(g), u = Math.max(0, Math.min(1, (g - m - 0.45) / 0.55));
    return t * (m + u * u * (3 - 2 * u));
  };
  const spot = (k: number, a: number): [number, number] => (hold === "giant" ? [Math.cos(a) * R * 0.72 * k - 0.06 * R * -f, (Math.sin(a) * 0.36 * k + 0.13) * R] : [Math.cos(a) * R * 0.86 * k * wave(a), Math.sin(a) * R * 0.86 * k * wave(a)]);
  const seatAt = (i: number): [number, number] => [i === 0 && n > 7 ? 0 : Math.sqrt((i + (n > 7 ? 0.9 : 0.35)) / (n + 0.6)), i * 2.39996 + place.seed];
  kit.place(0, 0, 0, 0, s);
  kit.born(first, 0, 0, 0);
  if (hold === "giant") {
    const fur = FURS[place.seed % FURS.length];
    kit.place(0, 0, 0, 0, R * s);
    asleep(kit, -f, fur[1], "#8a6242");
    const head = faceOf(-f), { spots } = coat(parts, 620, (p) => head(p), place.seed + 9);
    const roofed = lots.map((_, i) => spot(...seatAt(i)));
    spots.forEach(({ p }, i) => p.y > 0.6 && roofed.some(([x, z]) => Math.hypot(x / R - p.x, z / R - p.z) < 0.055) ? 0 : sprigs.push({ tip: p.clone().multiplyScalar(R * s), color: i % 3, size: R * s * (0.085 + 0.035 * roll()), seed: roll(), born: first, tint: fur[i % 3] }));
    // Blossom on its brow.
    for (const side of [-1, 1]) for (const [x, y] of [[0.33, 1.06], [0.44, 0.94], [0.09, 1.0]]) sprigs.push({ tip: new THREE.Vector3(-f * 0.6 + side * x, y, 0.87).multiplyScalar(R * s), color: 0, size: R * s * 0.055, seed: roll(), born: first, tint: "#f6b7cd" });
  } else {
    const around = 44, rings = 26, at = (i: number, j: number) => { const a = (j / around) * Math.PI * 2, r = (i / rings) * R * wave(a), x = Math.cos(a) * r, z = Math.sin(a) * r; return [x, top(x, z), z]; };
    for (let i = 0; i < rings; i++) for (let j = 0; j < around; j++) {
      const a = at(i, j), b = at(i, j + 1), c = at(i + 1, j + 1), d = at(i + 1, j), steep = (a[1] - d[1]) / (R / rings);
      if (steep > 1.3) kit.quad(a, b, c, d, dim(["#b7a88f", "#a99a84", "#c2b49b"][(i * 7 + j) % 3], 1)); else kit.quad(a, b, c, d, "#8cc152", TURF);
    }
    // Below the turf: a skirt of rock into the ground, or the ragged root of an island.
    const deep = hold === "crag" ? 0.9 : R * 0.95, rows = 9, rag = Array.from({ length: around }, () => roll());
    const under = (i: number, j: number) => {
      const k = i / rows, a = ((j % around) / around) * Math.PI * 2, w = wave(a), rough = 0.8 + 0.28 * Math.sin(a * 4 + i * 0.7 + place.seed) * k + 0.24 * rag[j % around];
      const r = hold === "crag" ? R * w * (1 + 0.22 * k) : R * w * (i ? 0.97 * (1 - k) ** 0.62 * (k < 0.12 ? 1 : 0.86 + 0.3 * (rough - 0.8)) : 1.03);
      return [Math.cos(a) * r, -deep * k * (hold === "crag" ? 1 : rough) - 0.01, Math.sin(a) * r];
    };
    for (let i = 0; i < rows; i++) for (let j = 0; j < around; j++) {
      const color = i === 0 && hold === "isle" ? "#8cc152" : dim(["#a38d74", "#93806b", "#b59e82", "#84746a"][(i + (j >> 2)) % 4], 0.92 + 0.16 * rag[(i * 13 + j) % around]);
      kit.quad(under(i, j + 1), under(i + 1, j + 1), under(i + 1, j), under(i, j), color, i === 0 && hold === "isle" ? TURF : 0);
    }
    if (hold === "isle") {
      // Water over the edge, thinning to nothing.
      const a = Math.PI * (0.5 + f * 0.17), w = wave(a), out = (r: number, side: number, y: number) => { const b = a + side; return [Math.cos(b) * r, y, Math.sin(b) * r]; };
      const run = Array.from({ length: 12 }, (_, i) => { const u = i / 11; return { r: R * w * (u < 0.1 ? 0.9 + u : 1.03 + 0.12 * Math.sqrt(u)), y: u < 0.1 ? 0.03 : 0.03 - (u - 0.05) * R * 1.35, half: (0.055 * (1 - u) ** 0.6) / Math.sqrt(R) }; });
      for (let i = 0; i < 11; i++) { const p = run[i], q = run[i + 1]; kit.quad(out(q.r, q.half, q.y), out(q.r, -q.half, q.y), out(p.r, -p.half, p.y), out(p.r, p.half, p.y), "#dff1f6", FALLS); }
      for (let i = 0; i < 34; i++) { const b = i * 0.1848 + roll() * 0.1, r = R * wave(b) * (0.96 + 0.05 * roll()); if (Math.abs(b - a) > 0.16) for (let k = 0; k < 1 + (i % 3); k++) sprigs.push({ tip: new THREE.Vector3(Math.cos(b) * r, -0.01 - k * 0.085, Math.sin(b) * r).multiplyScalar(s), color: i % 5, size: s * (0.09 - 0.017 * k), seed: roll(), born: first }); }
    }
  }

  const homes: THREE.Vector3[] = [], seats: THREE.Vector3[] = [], roofs: THREE.Vector3[] = [], flues: THREE.Vector3[] = [], unit = hold === "giant" ? 0.098 : 0.1;
  lots.forEach((lot, i) => {
    const hall = i === 0 && n > 7, [k, a] = seatAt(i), [x, z] = spot(k, a), y = top(x, z);
    const kind = hall ? 3 : (i * 7 + place.seed) % 9 === 0 ? 2 : roll() < 0.45 ? 1 : 0, month = new Date(((lot.from + lot.to) / 2) * 1000).getUTCMonth();
    // Doors look outward and a little toward whoever is watching.
    const turn = Math.atan2(x, z + R * 0.55) * 0.8 + (roll() - 0.5) * 0.5, size = unit * (0.9 + 0.22 * roll());
    kit.place(x * s, y * s, z * s, turn, size * s, (roll() - 0.5) * 0.07);
    kit.born(lot.start);
    const high = dwelling(kit, kind, ROOFS[month], roll);
    seats.push(new THREE.Vector3(x, y, z).multiplyScalar(s));
    homes.push(new THREE.Vector3(x, y + size * high * 0.4, z).multiplyScalar(s));
    roofs.push(new THREE.Vector3(x, y + size * high * 0.8, z));
    if (kind < 2 && flues.length < 3 && z > -R * 0.2) flues.push(new THREE.Vector3(x, y + size * (high + 0.1), z).multiplyScalar(s));
    // A tree beside it.
    if (i % 3 === 1) {
      const [tx, tz] = spot(Math.sqrt((i + 0.6) / (n + 0.6)), a + 1.2 / Math.sqrt(i + 1)), h = 0.12 + 0.09 * roll(), ty = top(tx, tz), c = Math.floor(roll() * 5);
      kit.place(tx * s, ty * s, tz * s, 0, s); kit.lathe(0, 0, [[0.02, -0.05], [0.014, h]], ["#8a6242"], 5);
      for (let q = 0; q < 4; q++) sprigs.push({ tip: new THREE.Vector3(tx + Math.cos(q * 2.4) * h * 0.24, ty + h * (0.75 + q * 0.17), tz + Math.sin(q * 2.4) * h * 0.24).multiplyScalar(s), color: c, size: h * s * 0.42, seed: roll(), born: lot.start });
    }
    // Lights strung to a neighbour that is already there.
    if (i > 1 && i % 2) {
      let near = -1, least = 0.75;
      roofs.slice(0, i).forEach((r, j) => { const d = r.distanceTo(roofs[i]); if (d < least && d > 0.22) { least = d; near = j; } });
      if (near >= 0) {
        kit.place(0, 0, 0, 0, s); kit.born(lot.start, roofs[i].x * s, roofs[i].y * s, roofs[i].z * s);
        for (let q = 1; q < 8; q++) { const u = q / 8, p = roofs[i].clone().lerp(roofs[near], u); p.y -= 0.3 * least * (1 - (2 * u - 1) ** 2); kit.ball(p.x, p.y, p.z, 0.0105, 0.0125, 0.0105, ["#ffd98a", "#ffc27a", "#fff0c0"][q % 3], LAMP, 0); }
      }
    }
  });
  const high = Math.max(...roofs.map((r) => r.y)) + 0.25;
  return { hold, solid: kit.geometry(), sprigs, homes, seats, flues, at: new THREE.Vector3(site.x * s, site.y * s, site.z * s), wide: R * s, high: high * s };
}
