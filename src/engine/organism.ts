/**
 * Morphogenesis. Turns a history into a fixed anatomy plus a growth schedule.
 *
 * Every directory is a limb. Whatever was added to it (a file, a batch of files
 * from one commit, a subdirectory) buds along the limb in order of birth, so
 * position along a limb is age and limb length is how much was ever put there.
 * Files that arrived together share a twig. Limbs then turn toward open space
 * until crowding settles. Nothing here is random: the same history always grows
 * the same shape.
 */
import { slotOf, stepFor } from "../data/calendar";
import type { Dataset } from "./types";
import { languageOf, type Language } from "./languages";

const TAU = Math.PI * 2;
const UP = -Math.PI / 2;
const STEP = 2.5;
const RAD = Math.PI / 180;
/** Pipe-model exponent: how cross-section shrinks as downstream weight leaves. */
const PIPE = 0.44;
export const DRAW_LIMIT = 5200;

export interface Leaf {
  file: number;
  path: string;
  lang: Language;
  limb: Limb;
  born: number;
  died: number;
  /** Frames that touched this file, and running commit count after each. */
  touchFrames: number[];
  touchCount: number[];
  slot: number;
  side: number;
  angle: number;
  len: number;
  /** Bézier: base, control, tip. */
  bx: number; by: number; cx: number; cy: number; tx: number; ty: number;
  start: number;
  deathTime: number;
  /** Total churn this file sent through its limb. */
  flow: number;
  tipR: number;
}

type Bud = { leaf: Leaf; limb?: undefined } | { limb: Limb; leaf?: undefined };

export interface Limb {
  id: number;
  /** Repo path of the directory; twigs carry their directory's path. */
  path: string;
  twig: boolean;
  parent: Limb | null;
  depth: number;
  buds: Bud[];
  slots: number[];
  slot: number;
  side: number;
  phi: number;
  phi0: number;
  bend: number;
  length: number;
  weight: number;
  leafCount: number;
  deflect: Float32Array;
  x: Float32Array;
  y: Float32Array;
  a: Float32Array;
  /** Share of cross-section left at each sample. */
  taper: Float32Array;
  /** Growth schedule: the limb reaches slot `reachS[i]` at `reachT[i]`. */
  reachT: number[];
  reachS: number[];
  start: number;
  /** Running churn at each touched frame time. */
  flowT: number[];
  flowW: number[];
  /** How far along the limb that frame's changes reached. */
  flowS: number[];
  deathTime: number;
  born: number;
}

/** A history and the clock it plays on. */
export interface Story { data: Dataset; frameTime: Float64Array; duration: number }
/** Set when a tree is one of several: they share a clock, and each has a colour of its own. */
export interface Shared { clock: { frameTime: Float64Array; duration: number }; color: Language; flowers?: boolean }

export interface Organism extends Story {
  data: Dataset;
  limbs: Limb[];
  /** Thin to thick, so forks tuck beneath their parent. */
  paint: Limb[];
  leaves: Leaf[];
  byLanguage: { lang: Language; leaves: Leaf[] }[];
  frameTime: Float64Array;
  duration: number;
  speed: number;
  girth: number;
  totalFlow: number;
  extent: { x0: number; y0: number; x1: number; y1: number };
  /** Camera boxes sampled evenly over the duration. */
  boxes: Float32Array;
  boxCount: number;
  leafOf: Map<number, Leaf>;
  sampledFrom: number;
}

const smooth = (t: number) => (t <= 0 ? 0 : t >= 1 ? 1 : t * t * (3 - 2 * t));
const clamp = (v: number, a: number, b: number) => (v < a ? a : v > b ? b : v);

interface Dir { path: string; dirs: Map<string, Dir>; leaves: Leaf[]; count: number; born: number }

export function grow(data: Dataset, shared?: Shared): Organism {
  const { frames } = data;
  const F = data.files.length;

  // --- what happened to each file
  const born = new Int32Array(F).fill(-1);
  const died = new Int32Array(F).fill(-1);
  const churn = new Float64Array(F);
  const frameLists: number[][] = Array.from({ length: F }, () => []);
  const countLists: number[][] = Array.from({ length: F }, () => []);
  frames.forEach((frame, i) => {
    for (const [f, kind, add, del, times = 1] of frame.c) {
      if (born[f] < 0) born[f] = i;
      died[f] = kind === 2 ? i : -1;
      churn[f] += add + del;
      frameLists[f].push(i);
      const counts = countLists[f];
      counts.push((counts.length ? counts[counts.length - 1] : 0) + times);
    }
  });

  let ids: number[] = [];
  for (let f = 0; f < F; f++) if (born[f] >= 0) ids.push(f);
  const sampledFrom = ids.length;
  if (ids.length > DRAW_LIMIT) ids = thin(ids, data.files, DRAW_LIMIT);

  const leaves: Leaf[] = ids.map((f) => ({
    file: f, path: data.files[f], lang: shared?.color ?? languageOf(data.files[f]), limb: null as unknown as Limb,
    born: born[f], died: died[f], touchFrames: frameLists[f], touchCount: countLists[f],
    slot: 0, side: 1, angle: 0,
    len: 6.5 + 1.75 * Math.log2(1 + churn[f] / 24),
    bx: 0, by: 0, cx: 0, cy: 0, tx: 0, ty: 0, start: 0, deathTime: Infinity, flow: 0,
    tipR: tipRadius(countLists[f][countLists[f].length - 1]),
  }));

  const { frameTime, tail } = shared ? { frameTime: shared.clock.frameTime, tail: 0 } : schedule(data);

  // --- directory tree
  const rootDir: Dir = { path: "", dirs: new Map(), leaves: [], count: 0, born: 0 };
  for (const leaf of leaves) {
    const parts = leaf.path.split("/");
    let dir = rootDir;
    dir.count++;
    for (let i = 0; i < parts.length - 1; i++) {
      let next = dir.dirs.get(parts[i]);
      if (!next) {
        next = { path: parts.slice(0, i + 1).join("/"), dirs: new Map(), leaves: [], count: 0, born: leaf.born };
        dir.dirs.set(parts[i], next);
      }
      next.count++;
      next.born = Math.min(next.born, leaf.born);
      dir = next;
    }
    dir.leaves.push(leaf);
  }
  // Files at the root are flowers, unless they are most of the repo. Then they are the crown, on boughs in order of arrival.
  const loose = rootDir.leaves;
  if (loose.length > leaves.length / 2 && !shared?.flowers) {
    loose.sort((a, b) => a.born - b.born || (a.path < b.path ? -1 : 1));
    const boughs = Math.min(loose.length, Math.ceil(1.3 * Math.sqrt(loose.length)));
    for (let i = 0; i < boughs; i++) {
      const own = loose.slice(Math.round((i * loose.length) / boughs), Math.round(((i + 1) * loose.length) / boughs));
      rootDir.dirs.set(`/${i}`, { path: "", dirs: new Map(), leaves: own, count: own.length, born: own[0].born });
    }
    rootDir.leaves = [];
  }

  const limbs: Limb[] = [];
  const makeLimb = (path: string, twig: boolean, parent: Limb | null, birth: number): Limb => {
    const limb: Limb = {
      id: limbs.length, path, twig, parent, depth: parent ? parent.depth + 1 : 0,
      buds: [], slots: [], slot: 0, side: 1, phi: 0, phi0: 0, bend: 0, length: 0, weight: 0, leafCount: 0,
      deflect: new Float32Array(0), x: new Float32Array(0), y: new Float32Array(0), a: new Float32Array(0),
      taper: new Float32Array(0), reachT: [], reachS: [], start: 0, flowT: [], flowW: [], flowS: [], deathTime: Infinity, born: birth,
    };
    limbs.push(limb);
    return limb;
  };

  const buildLimb = (dir: Dir, parent: Limb | null): Limb => {
    // A chain of single directories is one internode, not several.
    while (parent && dir.leaves.length === 0 && dir.dirs.size === 1) dir = [...dir.dirs.values()][0];
    const limb = makeLimb(dir.path, false, parent, dir.born);
    limb.leafCount = dir.count;
    const buds: { at: number; size: number; key: string; bud: Bud }[] = [];
    for (const sub of dir.dirs.values()) {
      buds.push({ at: sub.born, size: sub.count, key: sub.path, bud: { limb: buildLimb(sub, limb) } });
    }
    // Files that arrived in the same commit grow on a shared twig.
    const cohorts = new Map<number, Leaf[]>();
    for (const leaf of dir.leaves) {
      const cohort = cohorts.get(leaf.born);
      if (cohort) cohort.push(leaf);
      else cohorts.set(leaf.born, [leaf]);
    }
    const loner = parent ? 4 : 26;
    for (const [at, cohort] of cohorts) {
      if (cohort.length <= loner) {
        for (const leaf of cohort) {
          leaf.limb = limb;
          buds.push({ at, size: 1, key: leaf.path, bud: { leaf } });
        }
        continue;
      }
      const per = clamp(Math.round(Math.sqrt(cohort.length) * 2.1), 5, 24);
      const parts = Math.max(1, Math.round(cohort.length / per));
      for (let p = 0; p < parts; p++) {
        const slice = cohort.slice(
          Math.round((p * cohort.length) / parts), Math.round(((p + 1) * cohort.length) / parts));
        const twig = makeLimb(dir.path, true, limb, at);
        twig.leafCount = slice.length;
        for (const leaf of slice) {
          leaf.limb = twig;
          twig.buds.push({ leaf });
        }
        buds.push({ at, size: slice.length, key: slice[0].path, bud: { limb: twig } });
      }
    }
    buds.sort((a, b) => a.at - b.at || a.size - b.size || (a.key < b.key ? -1 : 1));
    // Crowded directories ramify: consecutive arrivals share a bough.
    let level = buds;
    while (parent && level.length > 30) {
      const per = clamp(Math.sqrt(level.length) * 1.15, 7, 22);
      const parts = Math.ceil(level.length / per);
      level = Array.from({ length: parts }, (_, p) => {
        const slice = level.slice(
          Math.round((p * level.length) / parts), Math.round(((p + 1) * level.length) / parts));
        const bough = makeLimb(limb.path, false, limb, slice[0].at);
        bough.buds = slice.map((b) => b.bud);
        for (const b of bough.buds) {
          if (b.limb) b.limb.parent = bough;
          else b.leaf.limb = bough;
        }
        bough.leafCount = slice.reduce((n, b) => n + b.size, 0);
        return { at: slice[0].at, size: bough.leafCount, key: slice[0].key, bud: { limb: bough } };
      });
    }
    limb.buds = level.map((b) => b.bud);
    return limb;
  };
  const root = buildLimb(rootDir, null);
  const sink = (limb: Limb) => {
    for (const b of limb.buds) {
      if (!b.limb) continue;
      b.limb.depth = limb.depth + 1;
      sink(b.limb);
    }
  };
  sink(root);

  // --- flow: running churn through each limb
  const leafOf = new Map(leaves.map((l) => [l.file, l]));
  frames.forEach((frame, i) => {
    const t = frameTime[i];
    for (const [f, , add, del] of frame.c) {
      const leaf = leafOf.get(f);
      if (!leaf) continue;
      const w = 1 + Math.min(1500, add + del) / 50;
      leaf.flow += w;
      for (let limb: Limb | null = leaf.limb; limb; limb = limb.parent) {
        const last = limb.flowT.length - 1;
        if (last >= 0 && limb.flowT[last] === t) limb.flowW[last] += w;
        else {
          limb.flowT.push(t);
          limb.flowW.push((last >= 0 ? limb.flowW[last] : 0) + w);
        }
        limb.weight += w;
      }
    }
  });
  const totalFlow = root.weight || 1;

  // --- anatomy
  for (const limb of limbs) if (limb !== root) anatomy(limb);

  const topLimbs = root.buds.flatMap((b) => (b.limb ? [b.limb] : []));
  const topLeaves = root.buds.flatMap((b) => (b.leaf ? [b.leaf] : []));
  const heaviest = Math.max(1, ...topLimbs.map((l) => l.leafCount));
  const inDirs = topLimbs.reduce((n, l) => n + l.leafCount, 0) || 1;
  // One dominant directory grows a trunk; many equal ones grow a radiolarian.
  const spread = topLimbs.length ? clamp((1 - heaviest / inDirs) * 1.55, 0, 1) : 1;
  arrangeRoot(topLimbs, topLeaves, spread);

  const placer = (limb: Limb) => {
    const p = limb.parent;
    if (!p || p === root) place(limb, 0, 0, 0);
    else {
      const [x, y, a] = at(p, limb.slot);
      place(limb, x, y, a);
    }
  };
  for (const limb of topLimbs) placer(limb);
  for (const leaf of topLeaves) placeLeaf(leaf, 0, 0, leaf.angle, 0);
  settle(limbs, topLeaves, leaves.length, spread, placer);
  const girth = girthFor(leaves);
  clear(leaves, limbs, girth, totalFlow);

  // --- where each commit left each limb, now that forks have a place
  frames.forEach((frame, i) => {
    const t = frameTime[i];
    for (const [f] of frame.c) {
      const leaf = leafOf.get(f);
      if (!leaf) continue;
      let slot = leaf.slot;
      for (let limb: Limb | null = leaf.limb; limb; slot = limb.parent === root ? 1 : limb.slot, limb = limb.parent) {
        const k = upto(limb.flowT, t);
        limb.flowS[k] = Math.max(limb.flowS[k] ?? 0, slot);
      }
    }
  });

  // --- growth schedule
  let longest = 1;
  const reachOf = (limb: Limb, base: number) => {
    longest = Math.max(longest, base + limb.length);
    limb.buds.forEach((b, i) => b.limb && reachOf(b.limb, base + (limb === root ? 0 : limb.slots[i])));
  };
  reachOf(root, 0);
  const speed = longest / 3.6;
  let lastStart = 0;
  const wake = (limb: Limb, start: number) => {
    limb.start = start;
    let t = start;
    let s = 0;
    let death = 0;
    limb.reachT.push(start);
    limb.reachS.push(0);
    limb.buds.forEach((bud, i) => {
      const slot = limb === root ? 0 : limb.slots[i];
      const birth = frameTime[bud.leaf ? bud.leaf.born : bud.limb.born];
      t = Math.max(birth, t + (slot - s) / speed);
      s = slot;
      limb.reachT.push(t);
      limb.reachS.push(s);
      if (bud.leaf) {
        bud.leaf.start = t;
        bud.leaf.deathTime = bud.leaf.died < 0 ? Infinity : Math.max(t + 0.6, frameTime[bud.leaf.died]);
        death = Math.max(death, bud.leaf.deathTime);
        lastStart = Math.max(lastStart, t);
      } else {
        wake(bud.limb, t);
        death = Math.max(death, bud.limb.deathTime);
      }
    });
    limb.deathTime = death;
  };
  wake(root, shared ? frameTime[Math.min(...leaves.map((l) => l.born))] : 0);
  const duration = shared?.clock.duration ?? Math.max(frameTime[frames.length - 1] + tail, lastStart + 1.6);

  const extent = { x0: 0, y0: 0, x1: 0, y1: 0 };
  const boxCount = 160;
  const boxes = cameraBoxes(leaves, limbs, duration, boxCount, extent);

  const groups = new Map<string, { lang: Language; leaves: Leaf[] }>();
  for (const leaf of leaves) {
    const g = groups.get(leaf.lang.name);
    if (g) g.leaves.push(leaf);
    else groups.set(leaf.lang.name, { lang: leaf.lang, leaves: [leaf] });
  }

  return {
    data, limbs, leaves, leafOf, frameTime, duration, speed, totalFlow, extent, boxes, boxCount, sampledFrom,
    paint: limbs.slice(1).sort((a, b) => a.weight - b.weight),
    byLanguage: [...groups.values()].sort((a, b) => b.leaves.length - a.leaves.length),
    girth,
  };
}

/** Stratified thinning: every directory keeps a share of its files. */
function thin(ids: number[], paths: string[], limit: number) {
  const dirs = new Map<string, number[]>();
  for (const f of ids) {
    const d = paths[f].slice(0, Math.max(0, paths[f].lastIndexOf("/")));
    const list = dirs.get(d);
    if (list) list.push(f);
    else dirs.set(d, [f]);
  }
  // Very wide trees: fold the smallest directories away first.
  const groups = [...dirs.values()].sort((a, b) => b.length - a.length).slice(0, Math.floor(limit / 3));
  const total = groups.reduce((n, g) => n + g.length ** 0.8, 0);
  const out: number[] = [];
  for (const g of groups) {
    const keep = clamp(Math.round((g.length ** 0.8 / total) * limit), 1, g.length);
    for (let i = 0; i < keep; i++) out.push(g[Math.floor((i * g.length) / keep)]);
  }
  return out.sort((a, b) => a - b);
}

/** Playback seconds at 1x for every step. Busy days hold a little longer; quiet stretches pass, but quickly. */
function schedule({ frames }: Dataset) {
  const n = frames.length;
  const frameTime = new Float64Array(n);
  const unit = stepFor(frames[0].t, frames[n - 1].t);
  const weights = frames.map((f, i) => {
    const quiet = i ? slotOf(f.t, frames[0].t, unit) - slotOf(frames[i - 1].t, frames[0].t, unit) - 1 : 0;
    return 0.45 + Math.min(1, Math.log1p(f.c.length) / 5) + 0.3 * Math.min(8, Math.max(0, quiet));
  });
  const seed = frames[0].c.length > 60 ? 4.2 : 1.6;
  const total = clamp(9 + n * 0.17, 12, 38);
  const sum = weights.reduce((a, b) => a + b, 0) - weights[0] || 1;
  let t = 0;
  for (let i = 0; i < n; i++) {
    if (i === 1) t = seed;
    else if (i > 1) t += (weights[i] / sum) * total;
    frameTime[i] = t;
  }
  return { frameTime, tail: 2.4 };
}

/** Assigns every bud a place along its limb and works out the limb's length. */
function anatomy(limb: Limb) {
  const weightOf = (b: Bud) => (b.limb ? b.limb.weight : b.leaf.flow);
  const n = limb.buds.length;
  const umbel = limb.twig && n <= 9;
  const stem = umbel ? 9 + n * 1.1 : limb.twig ? 6 : 7 + 2.1 * Math.sqrt(limb.leafCount);
  const cursor = [stem, stem + 1.5];
  let s = stem;
  limb.buds.forEach((bud, i) => {
    if (umbel) {
      const leaf = bud.leaf!;
      const u = n === 1 ? 0 : (i / (n - 1)) * 2 - 1;
      leaf.side = u < 0 ? -1 : 1;
      leaf.angle = u * 78 * RAD;
      leaf.slot = stem - Math.abs(u) * 3;
      leaf.len *= 1 - 0.18 * Math.abs(u);
      limb.slots.push(stem - 3 + (i / n) * 3);
      return;
    }
    const k = cursor[0] <= cursor[1] ? 0 : 1;
    const side = k ? 1 : -1;
    s = Math.max(s, cursor[k]);
    limb.slots.push(s);
    if (bud.leaf) {
      bud.leaf.slot = s;
      bud.leaf.side = side;
      bud.leaf.angle = side * (66 - Math.min(26, bud.leaf.len * 1.1)) * RAD;
      cursor[k] = s + 1.7 + bud.leaf.tipR * 1.5;
    } else {
      const child = bud.limb;
      const ratio = child.weight / (limb.weight || 1);
      child.slot = s;
      child.side = side;
      child.phi0 = child.phi = side * (child.twig ? 50 : 62 - 40 * Math.min(1, ratio * 1.3)) * RAD;
      cursor[k] = s + (child.twig ? 5 + child.leafCount * 0.35 : 5 + 3.1 * Math.sqrt(child.leafCount));
    }
  });
  limb.length = Math.max(s, stem) + 0.01;
  // The last bud carries on along the axis rather than leaving a bare stump.
  const last = limb.buds[n - 1];
  if (!umbel && last) {
    if (last.leaf) last.leaf.angle *= 0.2;
    else last.limb.phi0 = last.limb.phi = last.limb.phi * 0.35;
  }

  // Each fork nudges the axis the other way, in proportion to what it takes.
  const count = Math.max(3, Math.ceil(limb.length / STEP) + 1);
  const kick = new Float32Array(count);
  const taper = new Float32Array(count);
  const total = limb.buds.reduce((sum, b) => sum + weightOf(b), 0) || 1;
  let left = total;
  const drop = new Float32Array(count);
  limb.buds.forEach((bud, i) => {
    const j = clamp(Math.round((limb.slots[i] / limb.length) * (count - 1)), 0, count - 1);
    const w = weightOf(bud);
    drop[j] += w;
    if (bud.limb && i < n - 1) kick[j] -= Math.sign(bud.limb.phi) * Math.min(0.62, (w / Math.max(left, 1e-6)) * 0.85);
    left -= w;
  });
  const deflect = new Float32Array(count);
  let turn = 0;
  let remaining = total;
  for (let j = 0; j < count; j++) {
    turn += kick[j];
    deflect[j] = turn;
    taper[j] = Math.max(0.02, remaining / total) ** PIPE;
    remaining -= drop[j];
  }
  limb.deflect = blur(deflect, Math.max(3, Math.round(count * 0.07)));
  limb.taper = blur(taper, 2);
  limb.x = new Float32Array(count);
  limb.y = new Float32Array(count);
  limb.a = new Float32Array(count);
}

function blur(src: Float32Array, radius: number) {
  let a = src;
  for (let pass = 0; pass < 2; pass++) {
    const out = new Float32Array(a.length);
    for (let i = 0; i < a.length; i++) {
      let sum = 0;
      for (let k = -radius; k <= radius; k++) sum += a[clamp(i + k, 0, a.length - 1)];
      out[i] = sum / (2 * radius + 1);
    }
    a = out;
  }
  return a;
}

/** Fans the top-level directories around the origin; root files become rootlets. */
function arrangeRoot(limbs: Limb[], leaves: Leaf[], spread: number) {
  const fan = (95 + 265 * spread) * RAD;
  const sorted = [...limbs].sort((a, b) => b.leafCount - a.leafCount);
  const order: Limb[] = [];
  sorted.forEach((l, i) => (i % 2 ? order.push(l) : order.unshift(l)));
  const size = (l: Limb) => Math.sqrt(l.leafCount) + 1.2;
  const total = order.reduce((n, l) => n + size(l), 0) || 1;
  const mainAt = order.indexOf(sorted[0]);
  let a = 0;
  const heads = order.map((l) => {
    const mid = a + size(l) / 2;
    a += size(l);
    return (mid / total) * fan;
  });
  const shift = UP - (heads[mainAt] ?? 0) * 0.5 - fan * 0.25;
  order.forEach((l, i) => {
    l.phi0 = l.phi = heads[i] + shift;
    l.slot = 0;
    l.side = 1;
  });
  // Rootlets take whatever arc the limbs left open, or slip between them.
  const mid = shift + fan / 2;
  const open = TAU - fan;
  const n = leaves.length;
  const wide = open > 60 * RAD;
  leaves.forEach((leaf, i) => {
    const u = n === 1 ? 0.5 : (i + 0.5) / n;
    leaf.angle = wide ? mid + Math.PI + (u - 0.5) * Math.min(open * 0.82, (30 + n * 11) * RAD) : mid + u * TAU;
    leaf.side = Math.cos(leaf.angle) < 0 ? 1 : -1;
    leaf.len = 9 + leaf.len * (1.35 + (i % 3) * 0.28);
    leaf.slot = 0;
  });
}

function place(limb: Limb, x: number, y: number, tangent: number) {
  const n = limb.x.length;
  const ds = limb.length / (n - 1);
  const free = limb.parent !== null && limb.parent.parent === null;
  const lead = Math.min(limb.length * 0.5, 9 + limb.length * 0.1);
  for (let i = 0; i < n; i++) {
    const s = i * ds;
    const h = tangent + limb.phi * (free ? 1 : 0.18 + 0.82 * smooth(s / lead)) + limb.bend * (s / limb.length) + limb.deflect[i];
    limb.x[i] = x;
    limb.y[i] = y;
    limb.a[i] = h;
    x += Math.cos(h) * ds;
    y += Math.sin(h) * ds;
  }
  for (const bud of limb.buds) {
    const slot = bud.leaf ? bud.leaf.slot : bud.limb.slot;
    const u = clamp(slot / limb.length, 0, 1) * (n - 1);
    const i = Math.min(n - 2, Math.floor(u));
    const f = u - i;
    const px = limb.x[i] + (limb.x[i + 1] - limb.x[i]) * f;
    const py = limb.y[i] + (limb.y[i + 1] - limb.y[i]) * f;
    if (bud.leaf) placeLeaf(bud.leaf, px, py, limb.a[i], 0.3);
    else place(bud.limb, px, py, limb.a[i]);
  }
}

function placeLeaf(leaf: Leaf, x: number, y: number, tangent: number, peel: number) {
  const free = peel === 0;
  const out = free ? tangent : tangent + leaf.angle;
  const early = free ? out + leaf.side * 0.42 : tangent + leaf.angle * peel;
  leaf.bx = x;
  leaf.by = y;
  leaf.cx = x + Math.cos(early) * leaf.len * 0.5;
  leaf.cy = y + Math.sin(early) * leaf.len * 0.5;
  leaf.tx = x + Math.cos(out) * leaf.len;
  leaf.ty = y + Math.sin(out) * leaf.len;
}

export function at(limb: Limb, slot: number): [number, number, number] {
  const n = limb.x.length;
  if (!n) return [0, 0, UP];
  const u = clamp(slot / limb.length, 0, 1) * (n - 1);
  const i = Math.min(n - 2, Math.floor(u));
  const f = u - i;
  return [limb.x[i] + (limb.x[i + 1] - limb.x[i]) * f, limb.y[i] + (limb.y[i + 1] - limb.y[i]) * f, limb.a[i]];
}

/** Limbs turn and bend toward open space until the crowding stops improving. */
function settle(limbs: Limb[], topLeaves: Leaf[], leafTotal: number, spread: number, placer: (l: Limb) => void) {
  const R = 15 * Math.sqrt(leafTotal) + 60;
  const FINE = 5;
  const COARSE = 26;
  const span = R * 5;
  const nf = Math.ceil((span * 2) / FINE);
  const nc = Math.ceil((span * 2) / COARSE);
  const fine = new Float32Array(nf * nf);
  const coarse = new Float32Array(nc * nc);
  const cell = (v: number, size: number, n: number) => clamp(Math.floor((v + span) / size), 1, n - 2);

  let pts: number[] = [];
  const collect = (limb: Limb) => {
    for (let i = 2; i < limb.x.length; i += 2) pts.push(limb.x[i], limb.y[i]);
    for (const b of limb.buds) {
      if (b.limb) collect(b.limb);
      else if (b.leaf.tipR > 2.4) {
        const { tx, ty, tipR: q } = b.leaf;
        pts.push(tx, ty, tx - q, ty - q, tx + q, ty - q, tx - q, ty + q, tx + q, ty + q);
      } else pts.push(b.leaf.tx, b.leaf.ty, (b.leaf.cx + b.leaf.tx) / 2, (b.leaf.cy + b.leaf.ty) / 2);
    }
  };
  const splat = (sign: number) => {
    for (let i = 0; i < pts.length; i += 2) {
      fine[cell(pts[i + 1], FINE, nf) * nf + cell(pts[i], FINE, nf)] += sign;
      coarse[cell(pts[i + 1], COARSE, nc) * nc + cell(pts[i], COARSE, nc)] += sign;
    }
  };
  const ground = (1 - spread) * 0.9;
  const lift = R * 0.55 * (1 - spread);
  const cost = () => {
    let sum = 0;
    for (let i = 0; i < pts.length; i += 2) {
      const x = pts[i];
      const y = pts[i + 1];
      const f = cell(y, FINE, nf) * nf + cell(x, FINE, nf);
      sum += fine[f] * 1.4 + (fine[f - 1] + fine[f + 1] + fine[f - nf] + fine[f + nf]) * 0.55;
      const c = cell(y, COARSE, nc) * nc + cell(x, COARSE, nc);
      sum += (coarse[c] * 2 + coarse[c - 1] + coarse[c + 1] + coarse[c - nc] + coarse[c + nc]) * 0.022;
      const dy = (y + lift) / R;
      const dx = x / R;
      sum += (dx * dx + dy * dy) * 0.55;
      if (y > -6) sum += ground * Math.min(4, (y + 6) / 14);
    }
    return sum;
  };

  for (const leaf of topLeaves) pts.push(leaf.tx, leaf.ty, leaf.cx, leaf.cy);
  for (const l of limbs) if (l.parent && !l.parent.parent) collect(l);
  splat(1);

  const order = limbs.slice(1).sort((a, b) => a.depth - b.depth || b.weight - a.weight);
  const sweeps = leafTotal > 2500 ? 9 : 16;
  for (let sweep = 0; sweep < sweeps; sweep++) {
    const heat = 1 - sweep / sweeps;
    for (const limb of order) {
      const top = limb.parent!.parent === null;
      pts = [];
      collect(limb);
      splat(-1);
      const size = pts.length / 2;
      const strain = () => size * (0.5 * (limb.phi - limb.phi0) ** 2 + 0.32 * limb.bend ** 2);
      let best = cost() + strain();
      const from = { phi: limb.phi, bend: limb.bend };
      let keep = { ...from };
      const dPhi = (6 + 26 * heat) * RAD;
      const dBend = 0.1 + 0.5 * heat;
      const tries: [number, number][] = [
        [dPhi, 0], [-dPhi, 0], [0, dBend], [0, -dBend], [dPhi, -dBend], [-dPhi, dBend],
      ];
      for (const [p, b] of tries) {
        const phi = from.phi + p;
        const bend = from.bend + b;
        if (Math.abs(bend) > 1.5 || Math.abs(phi - limb.phi0) > (top ? 1 : 1.2)) continue;
        limb.phi = phi;
        limb.bend = bend;
        placer(limb);
        pts = [];
        collect(limb);
        const c = cost() + strain();
        if (c < best) {
          best = c;
          keep = { phi, bend };
        }
      }
      limb.phi = keep.phi;
      limb.bend = keep.bend;
      placer(limb);
      pts = [];
      collect(limb);
      splat(1);
    }
  }
}

const BLOOM = 5;
export const isBloom = (touches: number) => touches >= BLOOM;
export function tipRadius(touches: number) {
  return touches < BLOOM ? 0.85 + 0.16 * touches : Math.min(6.5, 1.35 + 0.92 * Math.log2(touches / 2));
}

/** Trunk radius, from how much ground the finished organism covers. */
function girthFor(leaves: Leaf[]) {
  let x0 = 0, y0 = 0, x1 = 0, y1 = 0;
  for (const l of leaves) {
    x0 = Math.min(x0, l.tx); x1 = Math.max(x1, l.tx);
    y0 = Math.min(y0, l.ty); y1 = Math.max(y1, l.ty);
  }
  return clamp(Math.sqrt((x1 - x0) * (y1 - y0)) * 0.0155, 1.8, 16);
}

/** Each file leans or stretches until its tip has clear paper around it. */
function clear(leaves: Leaf[], limbs: Limb[], girth: number, totalFlow: number) {
  const CELL = 1.5;
  const taken = new Map<number, number>();
  const visit = (x: number, y: number, r: number, f: (key: number) => void) => {
    const i0 = Math.floor((x - r) / CELL), i1 = Math.floor((x + r) / CELL);
    const j0 = Math.floor((y - r) / CELL), j1 = Math.floor((y + r) / CELL);
    for (let j = j0; j <= j1; j++) {
      for (let i = i0; i <= i1; i++) {
        const dx = (i + 0.5) * CELL - x, dy = (j + 0.5) * CELL - y;
        if (dx * dx + dy * dy <= (r + 0.75) ** 2) f((j + 20000) * 40000 + i + 20000);
      }
    }
  };
  const put = (x: number, y: number, r: number, w: number) =>
    visit(x, y, r, (k) => taken.set(k, (taken.get(k) ?? 0) + w));
  const load = (x: number, y: number, r: number) => {
    let sum = 0;
    visit(x, y, r, (k) => (sum += taken.get(k) ?? 0));
    return sum;
  };
  put(0, 0, girth * 1.4, 3);
  for (const limb of limbs) {
    const g = girth * (limb.weight / totalFlow) ** PIPE;
    for (let i = 0; i < limb.x.length; i++) put(limb.x[i], limb.y[i], Math.max(0.4, g * limb.taper[i]), 2);
  }
  const tips = (l: Leaf, w: number) => put(l.tx, l.ty, l.tipR + 0.5, w);
  for (const l of leaves) tips(l, 1);
  const turns = [0, 0.22, -0.22, 0.45, -0.45, 0.75, -0.75, 1.1, -1.1];
  const stretch = [1, 1.25, 0.8, 1.5, 1.8];
  for (const l of [...leaves].sort((a, b) => b.tipR - a.tipR)) {
    tips(l, -1);
    const start = Math.atan2(l.ty - l.by, l.tx - l.bx);
    const lean = Math.atan2(l.cy - l.by, l.cx - l.bx) - start;
    const len = l.len;
    let best = Infinity;
    let pick = [0, 1];
    for (const m of stretch) {
      for (const d of turns) {
        if (best <= Math.abs(d) * 1.2 + Math.abs(m - 1) * 2) continue;
        const a = start + d;
        const c = load(l.bx + Math.cos(a) * len * m, l.by + Math.sin(a) * len * m, l.tipR + 0.5)
          + Math.abs(d) * 1.2 + Math.abs(m - 1) * 2;
        if (c < best) {
          best = c;
          pick = [d, m];
        }
      }
    }
    const a = start + pick[0];
    l.len = len * pick[1];
    l.tx = l.bx + Math.cos(a) * l.len;
    l.ty = l.by + Math.sin(a) * l.len;
    const c = start + lean + pick[0] * 0.3;
    l.cx = l.bx + Math.cos(c) * l.len * 0.5;
    l.cy = l.by + Math.sin(c) * l.len * 0.5;
    tips(l, 1);
  }
}

function cameraBoxes(
  leaves: Leaf[], limbs: Limb[], duration: number, count: number,
  extent: { x0: number; y0: number; x1: number; y1: number },
) {
  const raw = new Float32Array(count * 4);
  for (let i = 0; i < count; i++) raw.set([-8, -8, 8, 8], i * 4);
  const slotOf = (t: number) => clamp(Math.floor((t / duration) * (count - 1)) - 2, 0, count - 1);
  const add = (t: number, x: number, y: number, pad: number) => {
    const i = slotOf(t) * 4;
    raw[i] = Math.min(raw[i], x - pad);
    raw[i + 1] = Math.min(raw[i + 1], y - pad);
    raw[i + 2] = Math.max(raw[i + 2], x + pad);
    raw[i + 3] = Math.max(raw[i + 3], y + pad);
  };
  for (const l of leaves) add(l.start, l.tx, l.ty, 4);
  for (const l of limbs) {
    for (let i = 0; i < l.x.length; i += 3) add(l.start, l.x[i], l.y[i], 3);
  }
  for (let i = 1; i < count; i++) {
    for (let k = 0; k < 4; k++) {
      const j = i * 4 + k;
      raw[j] = k < 2 ? Math.min(raw[j], raw[j - 4]) : Math.max(raw[j], raw[j - 4]);
    }
  }
  const end = (count - 1) * 4;
  [extent.x0, extent.y0, extent.x1, extent.y1] = [raw[end], raw[end + 1], raw[end + 2], raw[end + 3]];
  const out = new Float32Array(raw.length);
  const r = 7;
  for (let i = 0; i < count; i++) {
    for (let k = 0; k < 4; k++) {
      let sum = 0;
      for (let d = -r; d <= r; d++) sum += raw[clamp(i + d, 0, count - 1) * 4 + k];
      out[i * 4 + k] = sum / (2 * r + 1);
    }
  }
  // Land exactly on the final framing.
  for (let k = 0; k < 4; k++) out[end + k] = raw[end + k];
  return out;
}

// --- pure functions of time, used by the renderer

/** Index of the last entry <= t, or -1. */
export function upto(list: ArrayLike<number>, t: number) {
  let lo = 0;
  let hi = list.length;
  while (lo < hi) {
    const mid = (lo + hi) >> 1;
    if (list[mid] <= t) lo = mid + 1;
    else hi = mid;
  }
  return lo - 1;
}

/** How far along itself a limb has grown. */
export function reachAt(limb: Limb, t: number, speed: number) {
  const { reachT, reachS } = limb;
  const i = upto(reachT, t);
  if (i < 0) return 0;
  if (i === reachT.length - 1) return limb.length;
  const ds = reachS[i + 1] - reachS[i];
  if (ds <= 0) return reachS[i];
  const dur = Math.min(ds / speed, reachT[i + 1] - reachT[i]);
  return reachS[i] + ds * clamp((t - (reachT[i + 1] - dur)) / Math.max(dur, 1e-4), 0, 1);
}

/** Running churn through a limb, eased so girth swells instead of stepping. */
export function flowAt(limb: Limb, t: number) {
  const { flowT, flowW } = limb;
  const i = upto(flowT, t);
  if (i < 0) return flowW[0] * 0.4;
  const prev = i > 0 ? flowW[i - 1] : flowW[0] * 0.4;
  return prev + (flowW[i] - prev) * smooth((t - flowT[i]) / 0.7);
}

export function girthAt(o: Organism, limb: Limb, t: number) {
  return Math.max(0.36, o.girth * (flowAt(limb, t) / o.totalFlow) ** PIPE);
}

/** The calendar date at a moment of playback, running on through quiet stretches. */
export function dateAt(o: Story, t: number) {
  const { frames } = o.data, i = frameAt(o, t), next = frames[i + 1];
  if (!next) return frames[i].t;
  const u = Math.max(0, Math.min(1, (t - o.frameTime[i]) / (o.frameTime[i + 1] - o.frameTime[i])));
  return frames[i].t + (next.t - frames[i].t) * u;
}

export function frameAt(o: Story, t: number) {
  return Math.max(0, upto(o.frameTime, t));
}

export function touchesAt(leaf: Leaf, frame: number) {
  const i = upto(leaf.touchFrames, frame);
  return i < 0 ? 0 : leaf.touchCount[i];
}
