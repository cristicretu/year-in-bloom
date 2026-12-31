/**
 * Lays a tree out flat and turns, bends and stretches it until nothing crowds.
 * The drawn tree takes two things from this: how long each leaf's stalk ends up,
 * and how thick a trunk that much ground needs. The same history always gets the
 * same answer, so shortcuts here must not change a single number.
 */
import { blur, clamp, PIPE, RAD, smooth, type Leaf, type Limb, type Organism } from "./organism";

const FINE = 5;
const COARSE = 26;

export function giveRoom(o: Organism) {
  if (o.roomy) return;
  o.roomy = true;
  const { leaves, limbs: [root] } = o;

  // The tree as flat lists, parents first, so any limb and all it carries is one run of `ops`.
  const limbs: Limb[] = [], up: number[] = [], base: number[] = [], from: number[] = [], to: number[] = [], ops: number[] = [], first: number[] = [];
  const at = new Map<Leaf, number>(leaves.map((l, i) => [l, i])), slotI = new Float64Array(leaves.length), slotF = new Float64Array(leaves.length), forkI: number[] = [], forkF: number[] = [];
  let samples = 0, points = 0;
  const seat = (limb: Limb, slot: number): [number, number] => {
    const n = limb.taper.length, u = clamp(slot / limb.length, 0, 1) * (n - 1), i = Math.min(n - 2, Math.floor(u));
    return [i, u - i];
  };
  const list = (limb: Limb, parent: number) => {
    const k = limbs.push(limb) - 1, n = limb.taper.length;
    [forkI[k], forkF[k]] = parent < 0 ? [0, 0] : seat(limbs[parent], limb.slot);
    up[k] = parent;
    base[k] = samples;
    samples += n;
    from[k] = ops.push(k) - 1;
    first.push(points);
    points += Math.ceil((n - 2) / 2);
    for (const bud of limb.buds) {
      if (bud.limb) { list(bud.limb, k); continue; }
      const l = at.get(bud.leaf)!;
      [slotI[l], slotF[l]] = seat(limb, bud.leaf.slot);
      ops.push(~l);
      first.push(points);
      points += bud.leaf.tipR > 2.4 ? 5 : 2;
    }
    to[k] = ops.length;
  };
  for (const bud of root.buds) if (bud.limb) list(bud.limb, -1);
  first.push(points);
  const tops = root.buds.flatMap((b) => (b.leaf ? [at.get(b.leaf)!] : []));

  const X = new Float32Array(samples), Y = new Float32Array(samples), A = new Float32Array(samples);
  const share = new Float64Array(samples), along = new Float64Array(samples), swerve = new Float32Array(samples);
  const phi = limbs.map((l) => l.phi0), bend = limbs.map(() => 0);
  limbs.forEach((limb, k) => {
    const n = limb.taper.length, ds = limb.length / (n - 1), lead = Math.min(limb.length * 0.5, 9 + limb.length * 0.1);
    swerve.set(swerveOf(limb), base[k]);
    for (let i = 0; i < n; i++) {
      const s = i * ds;
      share[base[k] + i] = up[k] < 0 ? 1 : 0.18 + 0.82 * smooth(s / lead);
      along[base[k] + i] = s / limb.length;
    }
  });

  const N = leaves.length, bx = new Float64Array(N), by = new Float64Array(N), tx = new Float64Array(N), ty = new Float64Array(N);
  const hang = (l: number, x: number, y: number, out: number) => {
    const { len } = leaves[l];
    bx[l] = x;
    by[l] = y;
    tx[l] = x + Math.cos(out) * len;
    ty[l] = y + Math.sin(out) * len;
  };

  const inner = limbs.filter((_, k) => up[k] < 0), heaviest = Math.max(1, ...inner.map((l) => l.leafCount)), inDirs = inner.reduce((n, l) => n + l.leafCount, 0) || 1;
  const spread = inner.length ? clamp((1 - heaviest / inDirs) * 1.55, 0, 1) : 1;
  const R = 15 * Math.sqrt(N) + 60, span = R * 5, nf = Math.ceil((span * 2) / FINE), nc = Math.ceil((span * 2) / COARSE);
  const fine = new Float32Array(nf * nf), coarse = new Float32Array(nc * nc), inFine = new Int32Array(points), inCoarse = new Int32Array(points);
  const cell = (v: number, size: number, n: number) => clamp(Math.floor((v + span) / size), 1, n - 2);
  const ground = (1 - spread) * 0.9, lift = R * 0.55 * (1 - spread);
  const PX = new Float64Array(points), PY = new Float64Array(points);

  /** What the crowd around points [a, b) costs, on top of `sum`. */
  const crowd = (a: number, b: number, sum: number) => {
    for (let i = a; i < b; i++) {
      const x = PX[i], y = PY[i];
      const f = (inFine[i] = cell(y, FINE, nf) * nf + cell(x, FINE, nf));
      sum += fine[f] * 1.4 + (fine[f - 1] + fine[f + 1] + fine[f - nf] + fine[f + nf]) * 0.55;
      const c = (inCoarse[i] = cell(y, COARSE, nc) * nc + cell(x, COARSE, nc));
      sum += (coarse[c] * 2 + coarse[c - 1] + coarse[c + 1] + coarse[c - nc] + coarse[c + nc]) * 0.022;
      const dy = (y + lift) / R, dx = x / R;
      sum += (dx * dx + dy * dy) * 0.55;
      if (y > -6) sum += ground * Math.min(4, (y + 6) / 14);
    }
    return sum;
  };
  const splat = (a: number, b: number, sign: number) => {
    for (let i = a; i < b; i++) {
      fine[inFine[i]] += sign;
      coarse[inCoarse[i]] += sign;
    }
  };
  /** Puts a limb and all it carries in place. Every cost is positive, so it can stop once past `limit`. */
  const lay = (root: number, extra: number, limit: number) => {
    let sum = 0;
    for (let q = from[root]; q < to[root]; q++) {
      const k = ops[q];
      let p = first[q];
      if (k >= 0) {
        const limb = limbs[k], n = limb.taper.length, ds = limb.length / (n - 1), b = base[k], turn = phi[k], curl = bend[k];
        let x = 0, y = 0, tangent = 0;
        if (up[k] >= 0) {
          const i = base[up[k]] + forkI[k], f = forkF[k];
          x = X[i] + (X[i + 1] - X[i]) * f;
          y = Y[i] + (Y[i + 1] - Y[i]) * f;
          tangent = A[i];
        }
        for (let i = 0; i < n; i++) {
          const h = tangent + turn * share[b + i] + curl * along[b + i] + swerve[b + i];
          X[b + i] = x;
          Y[b + i] = y;
          A[b + i] = h;
          x += Math.cos(h) * ds;
          y += Math.sin(h) * ds;
        }
        for (let i = 2; i < n; i += 2, p++) {
          PX[p] = X[b + i];
          PY[p] = Y[b + i];
        }
      } else {
        const l = ~k, leaf = leaves[l], i = base[home[l]] + slotI[l], f = slotF[l];
        hang(l, X[i] + (X[i + 1] - X[i]) * f, Y[i] + (Y[i + 1] - Y[i]) * f, A[i] + leaf.angle);
        const x = (PX[p] = tx[l]), y = (PY[p] = ty[l]), r = leaf.tipR;
        if (r > 2.4) {
          PX[p + 1] = PX[p + 3] = x - r;
          PX[p + 2] = PX[p + 4] = x + r;
          PY[p + 1] = PY[p + 2] = y - r;
          PY[p + 3] = PY[p + 4] = y + r;
        } else {
          const early = A[i] + leaf.angle * 0.3;
          PX[p + 1] = (bx[l] + Math.cos(early) * leaf.len * 0.5 + x) / 2;
          PY[p + 1] = (by[l] + Math.sin(early) * leaf.len * 0.5 + y) / 2;
        }
      }
      sum = crowd(first[q], first[q + 1], sum);
      if (sum + extra >= limit) return Infinity;
    }
    return sum + extra;
  };
  const home = new Int32Array(N), index = new Map(limbs.map((l, k) => [l, k]));
  leaves.forEach((l, i) => (home[i] = index.get(l.limb) ?? -1));

  for (const l of tops) {
    const { angle, side, len } = leaves[l], early = angle + side * 0.42;
    hang(l, 0, 0, angle);
    for (const [x, y] of [[tx[l], ty[l]], [Math.cos(early) * len * 0.5, Math.sin(early) * len * 0.5]]) {
      fine[cell(y, FINE, nf) * nf + cell(x, FINE, nf)]++;
      coarse[cell(y, COARSE, nc) * nc + cell(x, COARSE, nc)]++;
    }
  }
  limbs.forEach((_, k) => up[k] < 0 && lay(k, 0, Infinity));
  splat(0, points, 1);

  // Limbs turn and bend toward open space, less each time, until the crowding stops improving.
  const order = o.limbs.slice(1).sort((a, b) => a.depth - b.depth || b.weight - a.weight).map((l) => index.get(l)!);
  const sweeps = N > 2500 ? 9 : 16;
  for (let sweep = 0; sweep < sweeps; sweep++) {
    const heat = 1 - sweep / sweeps, dPhi = (6 + 26 * heat) * RAD, dBend = 0.1 + 0.5 * heat;
    const tries = [[dPhi, 0], [-dPhi, 0], [0, dBend], [0, -dBend], [dPhi, -dBend], [-dPhi, dBend]];
    for (const k of order) {
      const a = first[from[k]], b = first[to[k]], { phi0 } = limbs[k], reach = up[k] < 0 ? 1 : 1.2, was = [phi[k], bend[k]];
      const strain = () => (b - a) * (0.5 * (phi[k] - phi0) ** 2 + 0.32 * bend[k] ** 2);
      splat(a, b, -1);
      let best = crowd(a, b, 0) + strain(), keep = was, laid = true;
      for (const [p, c] of tries) {
        const next = [was[0] + p, was[1] + c];
        if (Math.abs(next[1]) > 1.5 || Math.abs(next[0] - phi0) > reach) continue;
        [phi[k], bend[k]] = next;
        const cost = lay(k, strain(), best);
        laid = cost < best;
        if (laid) [best, keep] = [cost, next];
      }
      [phi[k], bend[k]] = keep;
      if (!laid) lay(k, 0, Infinity);
      splat(a, b, 1);
    }
  }

  let x0 = 0, y0 = 0, x1 = 0, y1 = 0;
  for (let l = 0; l < N; l++) {
    x0 = Math.min(x0, tx[l]);
    x1 = Math.max(x1, tx[l]);
    y0 = Math.min(y0, ty[l]);
    y1 = Math.max(y1, ty[l]);
  }
  const girth = (o.girth = clamp(Math.sqrt((x1 - x0) * (y1 - y0)) * 0.0155, 1.8, 16));

  // Each file leans or stretches until its tip has clear paper around it.
  const CELL = 1.5, far = 40 + Math.max(16 * 1.4, ...leaves.map((l) => l.len * 1.8 + l.tipR));
  let l0 = 0, l1 = 0, t0 = 0, t1 = 0;
  for (let i = 0; i < samples; i++) {
    l0 = Math.min(l0, X[i]);
    l1 = Math.max(l1, X[i]);
    t0 = Math.min(t0, Y[i]);
    t1 = Math.max(t1, Y[i]);
  }
  const left = Math.floor((l0 - far) / CELL), top = Math.floor((t0 - far) / CELL), wide = Math.ceil((l1 + far) / CELL) - left + 1;
  const taken = new Float32Array(wide * (Math.ceil((t1 + far) / CELL) - top + 1));
  const put = (x: number, y: number, r: number, w: number) => {
    const i0 = Math.floor((x - r) / CELL), i1 = Math.floor((x + r) / CELL), j1 = Math.floor((y + r) / CELL), edge = (r + 0.75) ** 2;
    for (let j = Math.floor((y - r) / CELL); j <= j1; j++) for (let i = i0; i <= i1; i++) {
      const dx = (i + 0.5) * CELL - x, dy = (j + 0.5) * CELL - y;
      if (dx * dx + dy * dy <= edge) taken[(j - top) * wide + i - left] += w;
    }
  };
  const load = (x: number, y: number, r: number) => {
    const i0 = Math.floor((x - r) / CELL), i1 = Math.floor((x + r) / CELL), j1 = Math.floor((y + r) / CELL), edge = (r + 0.75) ** 2;
    let sum = 0;
    for (let j = Math.floor((y - r) / CELL); j <= j1; j++) for (let i = i0; i <= i1; i++) {
      const dx = (i + 0.5) * CELL - x, dy = (j + 0.5) * CELL - y;
      if (dx * dx + dy * dy <= edge) sum += taken[(j - top) * wide + i - left];
    }
    return sum;
  };
  put(0, 0, girth * 1.4, 3);
  limbs.forEach((limb, k) => {
    const g = girth * (limb.weight / o.totalFlow) ** PIPE;
    for (let i = 0; i < limb.taper.length; i++) put(X[base[k] + i], Y[base[k] + i], Math.max(0.4, g * limb.taper[i]), 2);
  });
  for (let l = 0; l < N; l++) put(tx[l], ty[l], leaves[l].tipR + 0.5, 1);
  const turns = [0, 0.22, -0.22, 0.45, -0.45, 0.75, -0.75, 1.1, -1.1], stretch = [1, 1.25, 0.8, 1.5, 1.8];
  for (const l of leaves.map((_, i) => i).sort((a, b) => leaves[b].tipR - leaves[a].tipR)) {
    const leaf = leaves[l], { len } = leaf, r = leaf.tipR + 0.5, start = Math.atan2(ty[l] - by[l], tx[l] - bx[l]);
    put(tx[l], ty[l], r, -1);
    let best = Infinity, turn = 0, much = 1;
    for (const m of stretch) for (const d of turns) {
      if (best <= Math.abs(d) * 1.2 + Math.abs(m - 1) * 2) continue;
      const c = load(bx[l] + Math.cos(start + d) * len * m, by[l] + Math.sin(start + d) * len * m, r) + Math.abs(d) * 1.2 + Math.abs(m - 1) * 2;
      if (c < best) [best, turn, much] = [c, d, m];
    }
    leaf.len = len * much;
    put(bx[l] + Math.cos(start + turn) * leaf.len, by[l] + Math.sin(start + turn) * leaf.len, r, 1);
  }
}

/** Each fork nudges the axis the other way, in proportion to what it takes. */
function swerveOf(limb: Limb) {
  const n = limb.taper.length, kick = new Float32Array(n), weigh = (b: Limb["buds"][number]) => (b.limb ? b.limb.weight : b.leaf.flow);
  let left = limb.buds.reduce((sum, b) => sum + weigh(b), 0) || 1, turn = 0;
  limb.buds.forEach((bud, i) => {
    const w = weigh(bud);
    if (bud.limb && i < limb.buds.length - 1) kick[clamp(Math.round((limb.slots[i] / limb.length) * (n - 1)), 0, n - 1)] -= Math.sign(bud.limb.phi0) * Math.min(0.62, (w / Math.max(left, 1e-6)) * 0.85);
    left -= w;
  });
  return blur(Float32Array.from(kick, (k) => (turn += k)), Math.max(3, Math.round(n * 0.07)));
}
