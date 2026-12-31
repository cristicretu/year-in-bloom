/** Where a tree stands and how it carries itself. One seed decides everything here; none of it is data. */
export function dice(seed: number) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
export const seedOf = (text: string) => {
  let h = 2166136261;
  for (const ch of text.toLowerCase()) h = Math.imul(h ^ ch.charCodeAt(0), 16777619) >>> 0;
  return h;
};

type Three = [number, number, number];
export interface Season {
  /** Meadow: dark, middle, light, then the sheen the wind raises. */
  grass: [string, string, string, string];
  bushes: string[];
  blooms: string[];
  /** Share of the usual wild flowers. */
  flowers: number;
  path: string;
  /** The nearest and farthest mountain range. */
  near: string; far: string;
  /** What drifts through the air by day. */
  drift: "pollen" | "petals" | "leaves" | "snow";
  mote: string;
  snow: number;
  /** Blade height. */
  tall: number;
}
export interface Hour {
  sun: Three; lit: Three; shade: Three; air: string;
  /** Sky from the horizon up. */
  sky: [string, string, string, string];
  /** Cloud shade, body, sunlit edge, and haze near the ground. */
  cloud: [string, string, string, string];
}

export const SEASONS: Record<string, Season> = {
  spring: {
    grass: ["#5a9f4a", "#97cf5c", "#d6e680", "#f1f5a8"], bushes: ["#f2b0ca", "#f8d2de", "#7fb552", "#9cc75c", "#eaa0be"],
    blooms: ["#fdfbf2", "#f9b7cf", "#f7d4e2", "#ffe066", "#c5b0f2"], flowers: 1.5, path: "#dcc393",
    near: "#84bd97", far: "#b0d3ea", drift: "petals", mote: "#fbc7da", snow: 0, tall: 1,
  },
  summer: {
    grass: ["#4f9440", "#8cc64c", "#c2d95f", "#e6ee8c"], bushes: ["#5fa04a", "#4f9150", "#79b14c", "#6aa65a", "#94bb4e"],
    blooms: ["#fdfbf2", "#fdfbf2", "#ffd84f", "#f6a9c4", "#b9a5ef"], flowers: 1, path: "#d9bd86",
    near: "#73b096", far: "#a5cfe6", drift: "pollen", mote: "#fffadb", snow: 0, tall: 1.1,
  },
  autumn: {
    grass: ["#93903f", "#c4b04e", "#e6cb6a", "#f8e5a2"], bushes: ["#cf7f3c", "#dda244", "#b05c3c", "#98a04a", "#e0b657"],
    blooms: ["#b592dd", "#8f7fd0", "#fdf3dc", "#e9824e"], flowers: 0.55, path: "#cfa877",
    near: "#a9a676", far: "#b7c7dc", drift: "leaves", mote: "#dd8638", snow: 0, tall: 1.25,
  },
  winter: {
    grass: ["#c3d4e6", "#e0eaf4", "#f5f9fc", "#ffffff"], bushes: ["#dfe9f0", "#6f9488", "#8fb0a6", "#eef4f8", "#5d8577"],
    blooms: ["#ffffff", "#e8f0ff"], flowers: 0.15, path: "#c8bcae",
    near: "#b9d0dd", far: "#cddcec", drift: "snow", mote: "#ffffff", snow: 1, tall: 0.55,
  },
};
export const HOURS: Record<string, Hour> = {
  noon: {
    sun: [0.72, 0.66, 0.34], lit: [1.2, 1.12, 0.94], shade: [0.4, 0.5, 0.68], air: "#c4e4ee",
    sky: ["#d3eef2", "#8fd0ee", "#3f97dd", "#2a72c4"], cloud: ["#9dbbe0", "#d9e5f4", "#fffbf2", "#d7ebf3"],
  },
  morning: {
    sun: [-0.78, 0.5, 0.36], lit: [1.24, 1.08, 0.92], shade: [0.44, 0.48, 0.7], air: "#e4e3ea",
    sky: ["#fdeadb", "#c7e2ee", "#79b8e3", "#4c90cf"], cloud: ["#a9b5dc", "#efdfe6", "#fff6ea", "#f6e6e2"],
  },
  golden: {
    sun: [0.84, 0.4, 0.3], lit: [1.32, 1.06, 0.76], shade: [0.44, 0.46, 0.68], air: "#f0dfd6",
    sky: ["#ffe6b8", "#f0d6cc", "#8dbbe6", "#5287cc"], cloud: ["#b3a8d2", "#f4dccf", "#fff3da", "#fbe2c8"],
  },
  rose: {
    sun: [-0.8, 0.42, 0.3], lit: [1.34, 1.02, 0.84], shade: [0.47, 0.42, 0.7], air: "#f0cfd6",
    sky: ["#ffd2b0", "#f6b9bf", "#b69fdc", "#6a7cc9"], cloud: ["#a58fcb", "#f0bccb", "#fff0dc", "#fbd0c4"],
  },
  jade: {
    sun: [0.66, 0.58, 0.42], lit: [1.24, 1.12, 0.86], shade: [0.36, 0.5, 0.6], air: "#cfe9dc",
    sky: ["#f4f3cf", "#bfe6d3", "#62bcc8", "#2f83b0"], cloud: ["#8fb8c4", "#dcefe2", "#fffdea", "#e6f3dc"],
  },
};

export type LeafShape = "pointed" | "round" | "fan" | "maple" | "slender";
export type Extra = "windmill" | "fence" | "stones" | "mushrooms" | "lamps" | "sheep" | "hay" | "swing";
/** The lie of the land. */
export type Lay = "knoll" | "lake" | "terraces" | "peaks" | "coast" | "vale";
export interface Terrain {
  lay: Lay;
  home: { x: number; z: number }; a: number; b: number; amp: number;
  /** The hill the garden stands on: its height, its reach along and across, and which way it runs. */
  hill: { tall: number; long: number; wide: number; turn: number };
  /** Hills of their own: x, z, height, width. */
  peaks: [number, number, number, number][];
  /** Which way the land falls to the sea, and how far. */
  tilt: { x: number; z: number; drop: number };
  /** Height of one terrace, or 0. */
  step: number;
  /** Water level. Far below everything where there is none. */
  water: number;
}
/** What unnamed work is kept in: a town on a floating island, up a crag, or on the back of something asleep. */
export type Hold = "isle" | "crag" | "giant";
/** Who passes by in the distance. */
export type Guest = "whale" | "train" | "koi";
/** How a grove is laid out around its largest tree. */
export type Layout = "round" | "ring" | "arc" | "drift";
export interface Place {
  seed: number;
  season: Season; hour: Hour;
  ground: Terrain;
  house: { wall: string; roof: string; door: string };
  extras: Set<Extra>;
  hold: Hold; guest: Guest; layout: Layout;
  /** Shifts the mountains and clouds. */
  sky: number;
  bark: { dark: string; light: string; moss: string; bands: number };
  tree: {
    leaf: LeafShape;
    /** Turns the whole branching order around the trunk. */
    turn: number;
    /** How wide forks open, how much limbs curl, how strongly they reach up. */
    open: number; curl: number; rise: number;
    bole: number; sway: number;
    /** Preferred width against height. */
    wide: number;
  };
}

/** Where nothing is wet. */
const NONE = -99;
function layOf(seed: number, side: number): Omit<Terrain, "home" | "a" | "b" | "amp"> & { rough: number } {
  const roll = dice(seed + 709), between = (a: number, b: number) => a + (b - a) * roll();
  roll(); roll();
  const lay = (["knoll", "lake", "lake", "terraces", "peaks", "coast", "coast", "vale"] as const)[Math.floor(roll() * 8)];
  const hill = { tall: between(0.5, 0.7), long: between(1, 1.35), wide: between(0.85, 1.05), turn: between(-0.5, 0.5) };
  // Never in front, where the viewer stands.
  const ring = (n: number, near: number, far: number, low: number, high: number, thin: number, thick: number) =>
    Array.from({ length: n }, (_, i): [number, number, number, number] => {
      const a = Math.PI * (1.04 + (0.92 * (i + 0.2 + 0.6 * roll())) / n), r = between(near, far);
      return [Math.cos(a) * r, Math.sin(a) * r, between(low, high), between(thin, thick)];
    });
  const base = { lay, hill, step: 0, water: NONE, tilt: { x: 1, z: 0, drop: 0 }, rough: 1 };
  if (lay === "lake") return { ...base, hill: { ...hill, tall: between(0.76, 0.9), long: between(1.2, 1.5), wide: between(1, 1.15) }, peaks: ring(4, 8, 13, 0.9, 2.2, 1.6, 2.8), water: -0.5, rough: 0.8 };
  if (lay === "terraces") return { ...base, hill: { ...hill, tall: between(0.8, 1.05), long: between(1.2, 1.45) }, peaks: ring(4, 6.5, 10, 1.4, 2.7, 2.2, 3.2), step: between(0.15, 0.21) };
  if (lay === "peaks") return { ...base, peaks: ring(6, 7, 12.5, 1.7, 3.7, 1.1, 1.8) };
  if (lay === "coast") { const a = between(0.15, 0.75); return { ...base, hill: { ...hill, tall: between(0.4, 0.55) }, peaks: ring(2, 8, 11, 0.8, 1.8, 1.8, 2.6), tilt: { x: -side * Math.cos(a), z: -Math.sin(a), drop: between(1.5, 1.9) }, water: -1.15, rough: 0.8 }; }
  if (lay === "vale") return { ...base, peaks: [[-between(5.5, 7), -between(2, 4), between(1.6, 2.6), between(2.2, 2.9)], [between(5.5, 7), -between(2, 4), between(1.6, 2.6), between(2.2, 2.9)], ...ring(3, 9, 13, 1.6, 3, 2.2, 3)] };
  return { ...base, peaks: ring(2, 9, 12, 0.7, 1.6, 2, 3), rough: 1.25 };
}

export function placeOf(seed: number): Place {
  const roll = dice(seed), pick = <T,>(list: T[]) => list[Math.floor(roll() * list.length)], between = (a: number, b: number) => a + (b - a) * roll();
  // Discarded draws keep neighbouring seeds apart.
  roll(); roll();
  const season = pick(["spring", "summer", "summer", "autumn", "winter"]);
  const side = roll() < 0.5 ? -1 : 1;
  const extras = new Set<Extra>(["swing"]);
  const pool: Extra[] = season === "winter" ? ["windmill", "fence", "stones", "lamps", "lamps"] : ["windmill", "fence", "stones", "mushrooms", "lamps", "sheep", ...(season === "spring" ? [] : ["hay" as const])];
  while (extras.size < (season === "winter" ? 4 : 5)) extras.add(pick(pool));
  const { rough, ...lay } = layOf(seed, side), own = dice(seed + 313), any = <T,>(list: T[]) => list[Math.floor(own() * list.length)];
  own(); own();
  const hours = any(["", "", "", "rose", "jade"]);
  return {
    seed, season: SEASONS[season], hour: HOURS[((h) => hours || h)(pick(["noon", "noon", "morning", "golden"]))],
    hold: any<Hold>(["isle", "isle", "crag", "giant", "giant"]), guest: any<Guest>(["whale", "whale", "train", "koi"]), layout: any<Layout>(["round", "ring", "arc", "drift"]),
    ground: { ...lay, home: { x: side * between(1.1, 1.65), z: -between(2.1, 3) }, a: between(0, 6.3), b: between(0, 6.3), amp: between(0.75, 1.35) * rough },
    house: pick([
      { wall: "#f4e6c8", roof: "#c4573a", door: "#5f7f58" }, { wall: "#f7efe0", roof: "#5b7fa6", door: "#c98a3c" }, { wall: "#efd9b4", roof: "#7d8f52", door: "#a4513b" },
      { wall: "#f6e3da", roof: "#8a5a7c", door: "#4f7c86" }, { wall: "#fbf4e6", roof: "#d59a3e", door: "#4c6f9c" },
    ]),
    extras, sky: Math.floor(between(1, 400)),
    bark: pick([
      { dark: "#7a5238", light: "#b08358", moss: "#8a8f58", bands: 0 }, { dark: "#6b4a40", light: "#a87762", moss: "#7f8a55", bands: 0 },
      { dark: "#6f675c", light: "#ada493", moss: "#8fa062", bands: 0 }, { dark: "#cfc4b2", light: "#f6f0e2", moss: "#b9b89c", bands: 1 }, { dark: "#7d3f34", light: "#c27a58", moss: "#8f8a52", bands: 0.35 },
    ]),
    tree: {
      leaf: pick<LeafShape>(["pointed", "round", "fan", "maple", "slender"]), turn: between(0, 6.3), open: between(0.82, 1.22), curl: between(0.6, 1.7),
      rise: between(0.35, 1.05), bole: between(0.34, 0.5), sway: between(-0.055, 0.055), wide: between(0.95, 1.45),
    },
  };
}

const mixHex = (a: string, b: string, k: number) => {
  const p = parseInt(a.slice(1), 16), q = parseInt(b.slice(1), 16);
  const part = (s: number) => Math.round(((p >> s) & 255) + (((q >> s) & 255) - ((p >> s) & 255)) * k);
  return `#${((1 << 24) | (part(16) << 16) | (part(8) << 8) | part(0)).toString(16).slice(1)}`;
};
/** Day of the year on which each season is fully here, and the day it begins to turn. */
const TURNS: [season: string, from: number, until: number][] = [["winter", -30, 45], ["spring", 85, 135], ["summer", 165, 235], ["autumn", 270, 312], ["winter", 341, 420]];

/** The season on a day of the year, blended while one turns into the next. `drift` is how thick its petals, leaves or snow fly. */
export function seasonOn(day: number): Season & { share: number } {
  const i = Math.max(0, TURNS.findIndex(([, , until], n) => day <= until || day < TURNS[n + 1]?.[1]));
  const [name, , until] = TURNS[i], next = TURNS[i + 1] ?? TURNS[i], u = Math.max(0, Math.min(1, (day - until) / Math.max(1, next[1] - until))), k = u * u * (3 - 2 * u);
  const a = SEASONS[name], b = SEASONS[next[0]], main = k < 0.5 ? a : b, mix = (p: number, q: number) => p + (q - p) * k;
  const each = (p: string[], q: string[]) => Array.from({ length: 5 }, (_, n) => mixHex(p[n % p.length], q[n % q.length], k));
  return {
    grass: each(a.grass, b.grass).slice(0, 4) as Season["grass"], bushes: each(a.bushes, b.bushes), blooms: each(a.blooms, b.blooms), flowers: mix(a.flowers, b.flowers),
    path: mixHex(a.path, b.path, k), near: mixHex(a.near, b.near, k), far: mixHex(a.far, b.far, k), mote: main.mote, drift: main.drift, snow: mix(a.snow, b.snow), tall: mix(a.tall, b.tall),
    share: THICK[main.drift] * Math.min(1, Math.abs(k - 0.5) * 3),
  };
}
const THICK = { pollen: 0.18, petals: 0.39, leaves: 0.24, snow: 1 };

/** A place that will see all four seasons, so nothing in it belongs to only one. */
export function yearPlaceOf(seed: number): Place {
  const place = placeOf(seed), roll = dice(seed + 5);
  const pool: Extra[] = ["windmill", "fence", "stones", "sheep", "lamps"];
  const extras = new Set<Extra>(["swing", "lamps"]);
  while (extras.size < 5) extras.add(pool[Math.floor(roll() * pool.length)]);
  return { ...place, season: { ...SEASONS.spring, drift: "snow" }, extras };
}
