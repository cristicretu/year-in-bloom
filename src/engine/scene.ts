/** Draws a garden as painted trees on a hill. Growth, wind and falling leaves run on the GPU. */
import * as THREE from "three";
import { land } from "./land";
import type { Garden } from "./garden";
import { bedSpots, plantAll } from "./grove";
import { dateAt, flowAt, frameAt, girthAt, reachAt, touchesAt, upto, type Leaf, type Limb, type Organism } from "./organism";
import { dice, placeOf, seasonOn, seedOf, type Place, type Season } from "./place";
import { copse, grass, ground, homestead, spray, swing, wild } from "./props";
import * as S from "./shaders";
import { LIMB_FRAG, LIMB_VERT, TEX } from "./shaders";
import { embed, type Space } from "./space";
import type { Mode } from "./theme";

const LOOK = {
  light: { pulse: "#ffcf5e", bloom: 0.35, cut: 0.95 },
  dark: { sun: [-0.62, 0.66, 0.3], lit: [0.34, 0.43, 0.72], shade: [0.11, 0.15, 0.32], air: "#46639b", pulse: "#ffb14a", bloom: 0.9, cut: 0.7 },
};
/** How many files, at most, are hung with a lantern, and the fewest commits that earn one. */
const LAMPS = 26, EARN = 8;
/** The panorama's lowest and highest elevation, in radians. */
const SPAN = new THREE.Vector2(-0.03, 1.2);

export interface Camera { yaw: number; pitch: number; zoom: number; panX: number; panY: number }
export const homeCamera = (): Camera => ({ yaw: 0.12, pitch: 0.055, zoom: 1, panX: 0, panY: 0 });

const raw = (vertexShader: string, fragmentShader: string, uniforms: Record<string, THREE.IUniform>, extra: Partial<THREE.ShaderMaterialParameters> = {}) =>
  new THREE.RawShaderMaterial({ glslVersion: THREE.GLSL3, vertexShader, fragmentShader, uniforms, ...extra });
const colors = (n: number) => Array.from({ length: n }, () => new THREE.Color());
const flat = { depthTest: false, depthWrite: false };

export type Target = { of: Organism } & ({ leaf: Leaf; limb?: undefined } | { limb: Limb; leaf?: undefined });
type Live = { attr: THREE.InstancedBufferAttribute; leaves: Leaf[]; of: Organism }[];
/** One tree, where it stands, and the uniforms that are its own. */
interface Stand {
  o: Organism;
  space: Space;
  place: Place;
  at: THREE.Vector3;
  /** When its first commit lands. */
  born: number;
  u: Record<string, THREE.IUniform>;
  data: Float32Array;
  tex: THREE.DataTexture;
  girth: number;
  /** Radius of one leaf cluster. */
  puff: number;
  /** Height of the crown above the top of the trunk, and reach to the sides. */
  top: number;
  wide: number;
}

export class Scene {
  readonly renderer: THREE.WebGLRenderer;
  readonly camera = new THREE.PerspectiveCamera(36, 1, 1, 20000);
  private sun = new THREE.OrthographicCamera(-1, 1, 1, -1, 1, 10);
  /** The tree casts shadows; the world only receives them. */
  private tree = new THREE.Scene();
  private world = new THREE.Scene();
  private quad = new THREE.Mesh(new THREE.PlaneGeometry(2, 2));
  private quadScene = new THREE.Scene();
  private bare = new THREE.DataTexture(new Uint8Array([255, 255, 255, 255]), 1, 1);
  private u: Record<string, THREE.IUniform> = {
    uTime: { value: 0 }, uSpeed: { value: 1 }, uDim: { value: 0 }, uScale: { value: 1 }, uLift: { value: 0 }, uBole: { value: 1 }, uNight: { value: 0 },
    uClock: { value: 0 }, uHaze: { value: 0 }, uSun: { value: new THREE.Vector3() }, uLit: { value: new THREE.Vector3() }, uShade: { value: new THREE.Vector3() },
    uAir: { value: new THREE.Color() }, uPulse: { value: new THREE.Color() }, uEye: { value: new THREE.Vector3() }, uCrown: { value: new THREE.Vector3() }, uRoot: { value: new THREE.Vector3() }, uShare: { value: 1 },
    uShadow: { value: this.bare }, uShadowMat: { value: new THREE.Matrix4() }, uLimbs: { value: null }, uSpray: { value: spray(15, 34) }, uFlue: { value: new THREE.Vector3() },
    /** Where the sun or moon hangs. The moon is seen ahead while its light falls from the side, as a painter would cheat it. */
    uDisc: { value: new THREE.Vector3() },
    uRight: { value: new THREE.Vector3() }, uUp: { value: new THREE.Vector3() }, uAhead: { value: new THREE.Vector3() }, uSpan: { value: SPAN },
    uBank: { value: null }, uLoose: { value: null },
    uGrass: { value: colors(4) }, uSky: { value: colors(4) }, uCloud: { value: colors(4) }, uBark: { value: colors(3) }, uBands: { value: 0 },
    uPath: { value: new THREE.Color() }, uNear: { value: new THREE.Color() }, uFar: { value: new THREE.Color() }, uMote: { value: new THREE.Color() },
    uDrift: { value: 0 }, uSnow: { value: 0 }, uTall: { value: 1 }, uSeed: { value: 0 }, uHome: { value: new THREE.Vector2(1, -2) }, uRoll: { value: new THREE.Vector3() },
    uHub: { value: new THREE.Vector3() }, uFace: { value: 0 }, uFoot: { value: 0 }, uSwing: { value: new THREE.Vector4(0, 0, 0, 1e6) },
  };
  private sky = raw(S.QUAD_VERT, S.SKY_FRAG, this.u, flat);
  private cloud = raw(S.QUAD_VERT, S.CLOUD_FRAG, { uNight: this.u.uNight, uSpan: this.u.uSpan, uSeed: this.u.uSeed, uCloud: this.u.uCloud, uLayer: { value: 0 } }, flat);
  private brush = raw(S.QUAD_VERT, S.BRUSH_FRAG, { uImage: { value: null }, uPixel: { value: new THREE.Vector2() } }, flat);
  private glow = raw(S.QUAD_VERT, S.GLOW_FRAG, { uImage: { value: null }, uStep: { value: new THREE.Vector2() }, uCut: { value: 0.9 } }, flat);
  private final = raw(S.QUAD_VERT, S.FINAL_FRAG, { uImage: { value: null }, uGlow: { value: null }, uBloom: { value: 0 }, uNight: this.u.uNight, uSize: { value: new THREE.Vector2(1, 1) } }, flat);
  private shadow = new THREE.WebGLRenderTarget(2048, 2048, { depthTexture: new THREE.DepthTexture(2048, 2048) });
  private panorama: THREE.WebGLRenderTarget[] = [];
  private targets: THREE.WebGLRenderTarget[] = [];
  private garden: Garden | null = null;
  private stands: Stand[] = [];
  /** One unit of scenery, and how far the trees reach in it. */
  private unit = 1;
  private reach = 1;
  private life: Live = [];
  private touch: Live = [];
  private focusAttrs: Live = [];
  /** Fewer, larger leaves, so they still read as leaves at the size of a crown. One sheet for each leaf shape. */
  private bold = new Map<string, THREE.Texture>();
  /** Scenery that turns with the season. */
  private turning: { attr: THREE.InstancedBufferAttribute; list: { color: number }[]; from: "blooms" | "bushes" }[] = [];
  private thinning: { attr: THREE.InstancedBufferAttribute; list: { size: number; seed: number }[] } | null = null;
  private day = -1;
  private place: Place = placeOf(1);
  private mode: Mode = "light";
  private frame = -1;
  private spheres = new Float32Array(0);
  /** Focused limbs, and how far along each the light goes. */
  private lit = new Map<Limb, number>();

  constructor(canvas: HTMLCanvasElement) {
    this.renderer = new THREE.WebGLRenderer({ canvas, antialias: false, alpha: false, powerPreference: "high-performance", preserveDrawingBuffer: true });
    this.renderer.autoClear = false;
    this.bare.needsUpdate = true;
    this.quad.frustumCulled = false;
    this.quadScene.add(this.quad);
    const wide = Math.min(8192, this.renderer.capabilities.maxTextureSize, matchMedia("(max-width: 720px)").matches ? 4096 : 8192);
    const high = Math.round((wide * (SPAN.y - SPAN.x)) / (Math.PI * 2));
    this.panorama = [0, 1].map(() => new THREE.WebGLRenderTarget(wide, high, { depthBuffer: false, wrapS: THREE.RepeatWrapping, colorSpace: THREE.NoColorSpace }));
    this.u.uBank.value = this.panorama[0].texture;
    this.u.uLoose.value = this.panorama[1].texture;
  }

  setMode(mode: Mode) {
    this.mode = mode;
    if (this.garden) this.light();
  }
  /** Colours everything for the season, the hour and day or night, and paints the clouds. */
  private light() {
    const { mode, place } = this, { season, hour } = place;
    const l = mode === "dark" ? LOOK.dark : { ...LOOK.light, ...hour };
    const set = (name: string, hex: string[]) => hex.forEach((h, i) => this.u[name].value[i].set(h));
    set("uSky", hour.sky); set("uCloud", hour.cloud);
    if (!this.garden?.year) this.turn(season);
    this.u.uSeed.value = place.sky;
    this.u.uHome.value.set(place.ground.home.x, place.ground.home.z);
    this.u.uRoll.value.set(place.ground.a, place.ground.b, place.ground.amp);
    this.u.uNight.value = mode === "dark" ? 1 : 0;
    this.u.uSun.value.set(...(l.sun as [number, number, number])).normalize();
    this.u.uDisc.value.copy(mode === "dark" ? new THREE.Vector3(0.07, 0.155, -1).normalize() : this.u.uSun.value);
    this.u.uLit.value.set(...(l.lit as [number, number, number]));
    this.u.uShade.value.set(...(l.shade as [number, number, number]));
    this.u.uAir.value.set(l.air);
    this.u.uPulse.value.set(l.pulse);
    this.final.uniforms.uBloom.value = l.bloom;
    this.cut = l.cut;
    this.panorama.forEach((t, i) => {
      this.cloud.uniforms.uLayer.value = i;
      this.pass(this.cloud, t);
    });
  }
  /** Dresses the hill for a season, or for the moment between two. */
  private turn(season: Season) {
    const { hour } = this.place;
    season.grass.forEach((h, i) => this.u.uGrass.value[i].set(h));
    this.u.uPath.value.set(season.path); this.u.uNear.value.set(season.near).lerp(new THREE.Color(hour.sky[0]), 0.16); this.u.uFar.value.set(season.far).lerp(new THREE.Color(hour.sky[1]), 0.3); this.u.uMote.value.set(season.mote);
    this.u.uDrift.value = ["pollen", "snow", "petals", "leaves"].indexOf(season.drift);
    this.u.uSnow.value = season.snow; this.u.uTall.value = season.tall;
  }
  /** The weather of a date, for a garden that spans a year. */
  private weather(unix: number) {
    const day = (unix - Date.UTC(this.garden!.year!.year, 0, 1) / 1000) / 86400;
    if (Math.abs(day - this.day) < 0.4) return;
    this.day = day;
    const season = seasonOn(day);
    this.turn(season);
    this.u.uShare.value = season.share;
    for (const { attr, list, from } of this.turning) {
      const tints = season[from].map((h) => new THREE.Color(h));
      list.forEach((p, i) => { const c = tints[p.color % tints.length]; attr.setXYZ(i, c.r, c.g, c.b); });
      attr.needsUpdate = true;
    }
    // Wild flowers open and close one by one.
    const open = season.flowers / 1.5, { attr, list } = this.thinning!;
    list.forEach((b, i) => attr.setY(i, b.size * Math.max(0, Math.min(1, (open - ((b.seed * 7.31) % 1)) * 8 + 0.5))));
    attr.needsUpdate = true;
  }
  private cut = 0.9;

  setSize(w: number, h: number) {
    this.renderer.setPixelRatio(1);
    this.renderer.setSize(w, h, false);
    this.targets.forEach((t) => t.dispose());
    const make = (tw: number, th: number, samples = 0, depth = false) =>
      new THREE.WebGLRenderTarget(tw, th, { type: THREE.HalfFloatType, samples, depthBuffer: depth, minFilter: THREE.LinearFilter, magFilter: THREE.LinearFilter });
    const q = 4;
    this.targets = [make(w, h, 4, true), make(w, h), make(Math.ceil(w / q), Math.ceil(h / q)), make(Math.ceil(w / q), Math.ceil(h / q))];
    this.camera.aspect = w / h;
    this.final.uniforms.uSize.value.set(w, h);
  }

  show(garden: Garden, place: Place) {
    this.place = place;
    for (const scene of [this.tree, this.world]) {
      scene.traverse((m) => m instanceof THREE.Mesh && (m.geometry.dispose(), (m.material as THREE.Material).dispose()));
      scene.clear();
    }
    this.stands.forEach((d) => d.tex.dispose());
    this.garden = garden;
    this.frame = -1;
    this.day = -1;
    this.life = [];
    this.touch = [];
    this.focusAttrs = [];
    this.turning = [];
    this.thinning = null;
    this.lit = new Map();
    this.u.uShare.value = 1;
    this.u.uSwing.value.set(0, 0, 0, 1e6);

    const grove = !!garden.year;
    this.stands = garden.trees.map((o, i) => {
      // In a grove each tree is a species of its own, and the largest spreads its crown.
      const kin = grove ? placeOf((place.seed ^ seedOf(o.data.repo)) >>> 0) : place;
      const own = grove ? { ...place, bark: kin.bark, tree: i ? kin.tree : { ...kin.tree, wide: Math.max(1.75, kin.tree.wide), open: Math.max(1.12, kin.tree.open), rise: Math.min(0.6, kin.tree.rise) } } : place;
      const space = embed(o, own), { radius, young } = space;
      const puff = Math.max(radius * 0.036, Math.min(5 + 1.2 * Math.min(1, 500 / o.leaves.length) + 4.5 * young, radius * (0.125 + 0.15 * young))) * (grove ? 1.12 : 1);
      let top = 8, wide = 4;
      for (const [l, p] of space.leaves) if (!space.flowers.has(l)) { top = Math.max(top, p.tip.y); wide = Math.max(wide, Math.hypot(p.tip.x, p.tip.z)); }
      const mine = (value: unknown) => ({ value });
      const u = {
        ...this.u, uSpeed: mine(space.longest / 0.95), uBole: mine(space.bole), uLift: mine(0), uFoot: mine(0), uLimbs: mine(null), uCrown: mine(new THREE.Vector3()), uRoot: mine(new THREE.Vector3()),
        uBark: mine([own.bark.dark, own.bark.light, own.bark.moss].map((h) => new THREE.Color(h))), uBands: mine(own.bark.bands),
      };
      return { o, space, place: own, at: u.uRoot.value as THREE.Vector3, born: grove ? o.limbs[0].start : 0, u, data: new Float32Array(0), tex: null as unknown as THREE.DataTexture, girth: (radius * 0.046) / o.girth, puff, top: top + puff, wide: wide + puff * 0.7 };
    });
    const [big] = this.stands;
    const own = this.stands.slice(0, this.stands.length - garden.wood);
    this.unit = grove ? Math.max(big.wide / 1.25, Math.sqrt(own.reduce((n, d) => n + d.wide ** 2, 0)) / 1.75) : big.space.unit;
    this.u.uScale.value = this.unit;
    if (grove) plantAll(this.stands.map((d, i) => ({ wide: d.wide, high: d.top + d.space.bole, wood: i >= own.length })), this.unit, place.ground, this.camera.aspect, place.seed).forEach((v, i) => this.stands[i].at.copy(v));
    this.reach = grove ? Math.max(...this.stands.map((d) => (Math.hypot(d.at.x, d.at.z) + d.wide * 0.6) / this.unit)) * 0.8 : big.space.radius / this.unit;
    this.stands.forEach((d, i) => {
      this.buildLimbs(d);
      this.buildFoot(d, i === 0);
      this.buildLeaves(d);
    });
    this.bed = null;
    if (garden.bed) this.buildBed(garden.bed);
    this.buildWorld();
    this.buildSpheres();
    this.light();
  }

  private buildLimbs(stand: Stand) {
    const { o, space } = stand;
    const list = [...space.limbs];
    let verts = 0, tris = 0;
    const ringOf = (l: Limb) => (l.weight / o.totalFlow > 0.02 ? 40 : l.weight / o.totalFlow > 0.002 ? 15 : 6);
    for (const [l, p] of list) {
      verts += p.n * (ringOf(l) + 1);
      tris += (p.n - 1) * ringOf(l) * 2;
    }
    const center = new Float32Array(verts * 3), side = new Float32Array(verts * 3), data = new Float32Array(verts * 4);
    const tan = new Float32Array(verts * 3);
    const ring = new Float32Array(verts), index = new Uint32Array(tris * 3);
    let v = 0, k = 0;
    const T = new THREE.Vector3(), N = new THREE.Vector3(), B = new THREE.Vector3();
    for (const [l, p] of list) {
      const m = ringOf(l);
      N.set(0, 0, 0);
      for (let i = 0; i < p.n; i++) {
        T.fromArray(p.t, i * 3);
        // Carry the frame along so the tube never twists.
        if (i === 0) N.crossVectors(T, Math.abs(T.y) < 0.9 ? new THREE.Vector3(0, 1, 0) : new THREE.Vector3(1, 0, 0));
        N.addScaledVector(T, -N.dot(T)).normalize();
        B.crossVectors(T, N);
        const u = i / (p.n - 1);
        // The bole flares where it meets the ground.
        const taper = l.parent ? l.taper[Math.min(l.taper.length - 1, Math.round(u * (l.taper.length - 1)))] : 1 + 0.95 * Math.exp(-u * 6);
        const x = p.p[i * 3], y = p.p[i * 3 + 1], z = p.p[i * 3 + 2];
        for (let j = 0; j <= m; j++) {
          const a = (j / m) * Math.PI * 2;
          const c = Math.cos(a), s = Math.sin(a);
          center.set([x, y, z], v * 3);
          side.set([N.x * c + B.x * s, N.y * c + B.y * s, N.z * c + B.z * s], v * 3);
          tan.set([B.x * c - N.x * s, B.y * c - N.y * s, B.z * c - N.z * s], v * 3);
          data.set([l.id, u * (l.parent ? l.length : space.bole), taper, p.d[i]], v * 4);
          ring[v] = a;
          if (i < p.n - 1 && j < m) {
            index.set([v, v + m + 1, v + 1, v + 1, v + m + 1, v + m + 2], k);
            k += 6;
          }
          v++;
        }
      }
    }
    const g = new THREE.BufferGeometry();
    g.setAttribute("aCenter", new THREE.BufferAttribute(center, 3));
    g.setAttribute("aSide", new THREE.BufferAttribute(side, 3));
    g.setAttribute("aTan", new THREE.BufferAttribute(tan, 3));
    g.setAttribute("aData", new THREE.BufferAttribute(data, 4));
    g.setAttribute("aRing", new THREE.BufferAttribute(ring, 1));
    g.setIndex(new THREE.BufferAttribute(index, 1));
    const rows = Math.ceil(o.limbs.length / TEX) * 4;
    stand.data = new Float32Array(TEX * rows * 4);
    stand.tex = new THREE.DataTexture(stand.data, TEX, rows, THREE.RGBAFormat, THREE.FloatType);
    stand.u.uLimbs.value = stand.tex;
    this.add(this.tree, g, raw(LIMB_VERT, LIMB_FRAG, stand.u, { side: THREE.DoubleSide }));
  }

  /** Roots around the trunk, and a swing under the limb that suits one best. */
  private buildFoot(stand: Stand, swings: boolean) {
    const { space, at } = stand;
    const roll = dice(this.place.seed + 5 + Math.round(at.x)), count = 6 + Math.floor(roll() * 3), n = 14, m = 9;
    const center: number[] = [], side: number[] = [], data: number[] = [], index: number[] = [];
    for (let k = 0; k < count; k++) {
      const heading = ((k + 0.7 * roll()) / count) * Math.PI * 2, long = 2.6 + 2.6 * roll(), bend = (roll() - 0.5) * 1.5, thick = 0.42 + 0.22 * roll();
      const pts = Array.from({ length: n }, (_, i) => {
        const u = i / (n - 1), a = heading + bend * u * u, r = 0.55 + long * u;
        return new THREE.Vector3(Math.cos(a) * r, thick * (0.95 - 1.75 * u * u) + 0.07 * Math.sin(u * 9 + k), Math.sin(a) * r);
      });
      pts.forEach((p, i) => {
        const T = pts[Math.min(n - 1, i + 1)].clone().sub(pts[Math.max(0, i - 1)]).normalize(), N = new THREE.Vector3(0, 1, 0).addScaledVector(T, -T.y).normalize(), B = new THREE.Vector3().crossVectors(T, N);
        const at = center.length / 3, u = i / (n - 1);
        for (let j = 0; j <= m; j++) {
          const a = (j / m) * Math.PI * 2, d = N.clone().multiplyScalar(Math.cos(a)).addScaledVector(B, Math.sin(a));
          center.push(p.x, p.y, p.z); side.push(d.x, d.y, d.z); data.push(thick * (1 - 0.72 * u), a, long * u);
          if (i < n - 1 && j < m) index.push(at + j, at + j + 1, at + j + m + 1, at + j + 1, at + j + m + 2, at + j + m + 1);
        }
      });
    }
    const g = new THREE.BufferGeometry();
    g.setAttribute("aCenter", new THREE.Float32BufferAttribute(center, 3));
    g.setAttribute("aSide", new THREE.Float32BufferAttribute(side, 3));
    g.setAttribute("aData", new THREE.Float32BufferAttribute(data, 3));
    g.setIndex(index);
    this.add(this.tree, g, raw(S.ROOT_VERT, LIMB_FRAG, stand.u, { side: THREE.DoubleSide }));
    if (!swings) return;

    const away = Math.sign(this.place.ground.home.x);
    let best = Infinity;
    this.u.uSwing.value.set(0, 0, 0, 1e6);
    for (const [l, p] of space.limbs) {
      if (!l.parent || l.twig || Number.isFinite(l.deathTime) || l.leafCount < 3) continue;
      for (let i = 1; i < p.n; i++) {
        const x = p.p[i * 3], y = p.p[i * 3 + 1], z = p.p[i * 3 + 2], d = Math.hypot(x, z) / space.radius;
        if (d < 0.2 || y < -space.bole * 0.4) continue;
        const cost = y / space.radius + 1.6 * Math.abs(Math.abs(x) / space.radius - 0.42) + (0.35 * away * x) / space.radius + 2.2 * Math.max(0, z / space.radius - 0.22, -0.1 - z / space.radius);
        if (cost >= best) continue;
        best = cost;
        const s = (i / (p.n - 1)) * l.length, k = l.reachS.findIndex((v) => v >= s);
        this.u.uSwing.value.set(x, y, z, (k < 0 ? l.reachT[l.reachT.length - 1] : l.reachT[k]) + 0.5);
      }
    }
    if (best < Infinity) this.add(this.tree, swing(), raw(S.SWING_VERT, S.HOUSE_FRAG, this.u, { side: THREE.DoubleSide }));
  }

  private add(scene: THREE.Scene, g: THREE.BufferGeometry, m: THREE.Material, order = 0) {
    g.boundingSphere = new THREE.Sphere(); // never culled, so never measured
    const mesh = new THREE.Mesh(g, m);
    mesh.frustumCulled = false;
    mesh.renderOrder = order;
    scene.add(mesh);
  }

  private instanced<T>(base: THREE.BufferGeometry, items: T[], attrs: Record<string, [number, (l: T, i: number) => number[]]>) {
    const g = new THREE.InstancedBufferGeometry();
    g.index = base.index;
    for (const name in base.attributes) g.setAttribute(name, base.attributes[name]);
    g.instanceCount = items.length;
    const out: Record<string, THREE.InstancedBufferAttribute> = {};
    for (const [name, [size, get]] of Object.entries(attrs)) {
      const arr = new Float32Array(items.length * size);
      items.forEach((l, i) => arr.set(get(l, i), i * size));
      g.setAttribute(name, (out[name] = new THREE.InstancedBufferAttribute(arr, size)));
    }
    return { g, out };
  }

  private buildLeaves(stand: Stand) {
    const { o, space, puff } = stand;
    const at = (l: Leaf) => space.leaves.get(l)!;
    const life = (l: Leaf): number[] => [l.start, Number.isFinite(l.deathTime) ? l.deathTime : 1e6, -1, at(l).dist];
    const tint = (hex: string) => new THREE.Color(hex).toArray();
    const seed = (i: number) => (i * 0.61803) % 1;
    // Leaves deep in the crown sit in its shade, and no two puffs are quite the same.
    const shade = (l: Leaf, i: number) => {
      const k = 1 - 0.34 * space.crowd(at(l).tip);
      // A repo's tree is one colour, so its months differ a little instead.
      const month = this.garden!.year ? (seedOf(l.path.split("/")[0]) % 97) / 97 - 0.5 : 0;
      return new THREE.Color(l.lang.tint).offsetHSL((seed(i * 3) - 0.5) * 0.035 + month * 0.075, 0, (seed(i * 5) - 0.5) * 0.07 + month * 0.09).multiplyScalar(k).toArray();
    };
    const follow = (out: Record<string, THREE.InstancedBufferAttribute>, leaves: Leaf[]) => {
      this.life.push({ attr: out.iLife, leaves, of: o });
      this.focusAttrs.push({ attr: out.iFocus, leaves, of: o });
      if (out.iTouch) this.touch.push({ attr: out.iTouch, leaves, of: o });
    };

    const stem = new THREE.CylinderGeometry(1, 1, 1, 5, 9, true).translate(0, 0.5, 0);
    const stems = this.instanced(stem, o.leaves, {
      iBase: [3, (l) => at(l).base.toArray()], iCtrl: [3, (l) => at(l).ctrl.toArray()], iTip: [3, (l) => at(l).tip.toArray()],
      iKind: [2, (l) => (space.flowers.has(l) ? [0, space.unit * 0.011] : [1, 1])], iLife: [4, life], iFocus: [1, () => [0]],
    });
    follow(stems.out, o.leaves);
    this.add(this.tree, stems.g, raw(S.STEM_VERT, S.STEM_FRAG, stand.u, { side: THREE.DoubleSide }));

    const crown = o.leaves.filter((l) => !space.flowers.has(l));
    if (crown.length) {
      // Fewer files get fuller puffs, so a young repo still has a crown.
      const total = this.stands.reduce((n, d) => n + d.o.leaves.length, 0);
      const cards = Math.round(Math.max(12, Math.min(60, 42000 / total)));
      const shape = stand.place.tree.leaf;
      if (!this.bold.has(shape)) this.bold.set(shape, spray(8, 54, shape));
      const { g, out } = this.instanced(sprays(cards), crown, {
        iTip: [3, (l) => at(l).tip.toArray()], iColor: [3, shade], iLife: [4, life],
        iKind: [3, (_, i) => [1, puff * (0.72 + 0.5 * seed(i * 7)), seed(i)]], iTouch: [1, () => [1]], iFocus: [1, () => [0]],
      });
      follow(out, crown);
      this.add(this.tree, g, raw(S.LEAF_VERT, S.LEAF_FRAG, { ...stand.u, uSpray: { value: this.bold.get(shape)! } }, { side: THREE.DoubleSide }));
    }

    const last = (l: Leaf) => l.touchCount[l.touchCount.length - 1];
    const busy = crown.filter((l) => last(l) >= EARN).sort((a, b) => last(b) - last(a) || a.file - b.file).slice(0, LAMPS);
    if (busy.length) {
      const need = Math.max(EARN, Math.min(...busy.map(last)));
      const { g, out } = this.instanced(lantern(), busy, {
        iTip: [3, (l) => at(l).tip.toArray()], iLife: [4, life], iTouch: [1, () => [1]], iNeed: [1, () => [need]], iFocus: [1, () => [0]],
      });
      follow(out, busy);
      this.add(this.tree, g, raw(S.LAMP_VERT, S.LAMP_FRAG, stand.u, { side: THREE.DoubleSide }));
    }

    const roots = o.leaves.filter((l) => space.flowers.has(l));
    if (roots.length) {
      const { g, out } = this.instanced(new THREE.PlaneGeometry(2, 2), roots, {
        iTip: [3, (l) => at(l).tip.toArray()], iColor: [3, (l) => tint(l.lang.tint)], iLife: [4, life],
        iKind: [3, (_, i) => [1, space.unit * 0.034, seed(i)]], iFocus: [1, () => [0]],
      });
      follow(out, roots);
      this.add(this.world, g, raw(S.FLOWER_VERT, S.FLOWER_FRAG, this.u, { side: THREE.DoubleSide }));
    }
  }

  /** Commits that belong to no tree: one small flower each. */
  private buildBed(o: Organism) {
    const s = this.unit, tips = new Map<Leaf, { base: THREE.Vector3; tip: THREE.Vector3 }>();
    const spots = bedSpots(o.leaves.length, this.stands.map((d) => d.at), s, this.place.ground, this.place.seed);
    o.leaves.forEach((l, i) => tips.set(l, { base: spots[i], tip: spots[i].clone().add(new THREE.Vector3(0.12 * Math.sin(i * 1.7), 1, 0.12 * Math.cos(i * 2.3)).multiplyScalar(s * (0.06 + 0.02 * ((i * 7) % 5) / 5))) }));
    this.bed = { o, tips };
    const at = (l: Leaf) => tips.get(l)!, life = (l: Leaf) => [l.start, 1e6, -1, 0];
    const flowers = this.instanced(new THREE.PlaneGeometry(2, 2), o.leaves, {
      iTip: [3, (l) => at(l).tip.toArray()], iColor: [3, (l) => new THREE.Color(l.lang.tint).toArray()], iLife: [4, life], iKind: [3, (_, i) => [1, s * 0.026, (i * 0.61803) % 1]], iFocus: [1, () => [0]],
    });
    const stems = this.instanced(new THREE.CylinderGeometry(1, 1, 1, 5, 5, true).translate(0, 0.5, 0), o.leaves, {
      iBase: [3, (l) => at(l).base.toArray()], iCtrl: [3, (l) => at(l).base.clone().lerp(at(l).tip, 0.5).toArray()], iTip: [3, (l) => at(l).tip.toArray()], iKind: [2, () => [0, s * 0.009]], iLife: [4, life], iFocus: [1, () => [0]],
    });
    for (const { out } of [flowers, stems]) { this.life.push({ attr: out.iLife, leaves: o.leaves, of: o }); this.focusAttrs.push({ attr: out.iFocus, leaves: o.leaves, of: o }); }
    this.add(this.world, flowers.g, raw(S.FLOWER_VERT, S.FLOWER_FRAG, this.u, { side: THREE.DoubleSide }));
    this.add(this.tree, stems.g, raw(S.STEM_VERT, S.STEM_FRAG, this.u, { side: THREE.DoubleSide }));
  }
  private bed: { o: Organism; tips: Map<Leaf, { base: THREE.Vector3; tip: THREE.Vector3 }> } | null = null;

  private buildWorld() {
    const s = this.unit, { place } = this, wide = this.reach, { season } = place;
    const small = matchMedia("(max-width: 720px)").matches;
    const tint = (hex: string) => new THREE.Color(hex).toArray();
    const always = [-20, 1e6, -1, 0];
    this.add(this.world, ground(), raw(S.LAND_VERT, S.LAND_FRAG, this.u, { side: THREE.DoubleSide }));
    this.add(this.world, grass(s, Math.round((small ? 60000 : 130000) * Math.sqrt(wide)), 2.6 + 0.9 * wide, place), raw(S.GRASS_VERT, S.FLAT_FRAG, this.u, { side: THREE.DoubleSide }));
    const meadow = wild(s, place), blooms = this.instanced(new THREE.PlaneGeometry(2, 2), meadow, {
      iTip: [3, (b) => b.tip.toArray()], iColor: [3, (b) => tint(season.blooms[b.color])], iLife: [4, () => always], iKind: [3, (b) => [1, b.size, b.seed]], iFocus: [1, () => [0]],
    });
    this.add(this.world, blooms.g, raw(S.FLOWER_VERT, S.FLOWER_FRAG, this.u, { side: THREE.DoubleSide }));
    const { puffs, stems } = copse(s, place);
    const far = this.instanced(sprays(30), puffs, {
      iTip: [3, (p) => p.tip.toArray()], iColor: [3, (p) => tint(season.bushes[p.color])], iLife: [4, () => always], iKind: [3, (p) => [0, p.size, p.seed]], iTouch: [1, () => [1]], iFocus: [1, () => [1]],
    });
    if (this.garden!.year) {
      this.turning = [{ attr: blooms.out.iColor, list: meadow, from: "blooms" }, { attr: far.out.iColor, list: puffs, from: "bushes" }];
      this.thinning = { attr: blooms.out.iKind, list: meadow };
    }
    this.add(this.world, far.g, raw(S.LEAF_VERT, S.LEAF_FRAG, this.u, { side: THREE.DoubleSide }));
    const trunks = this.instanced(new THREE.CylinderGeometry(1, 1, 1, 6, 1, true).translate(0, 0.5, 0), stems, {
      iBase: [3, (p) => p.base.toArray()], iCtrl: [3, (p) => p.base.clone().lerp(p.tip, 0.5).toArray()], iTip: [3, (p) => p.tip.toArray()],
      iKind: [2, (p) => [0, p.girth]], iLife: [4, () => always], iFocus: [1, () => [1]],
    });
    this.add(this.world, trunks.g, raw(S.STEM_VERT, S.STEM_FRAG, this.u, { side: THREE.DoubleSide }));
    const { g, flue, hub, face } = homestead(s, place);
    this.u.uFlue.value.copy(flue);
    this.u.uHub.value.copy(hub);
    this.u.uFace.value = face;
    this.add(this.world, g, raw(S.HOUSE_VERT, S.HOUSE_FRAG, this.u, { side: THREE.DoubleSide }));
    const clear = { transparent: true, depthWrite: false };
    const smoke = this.instanced(new THREE.PlaneGeometry(2, 2), [...Array(12).keys()], { iId: [1, (i) => [i]] });
    this.add(this.world, smoke.g, raw(S.SMOKE_VERT, S.SMOKE_FRAG, this.u, clear), 1);
    const roll = dice(place.seed + 83);
    const wings = new THREE.BufferGeometry();
    wings.setAttribute("position", new THREE.Float32BufferAttribute([0.3, 0, 0, -0.25, 0, 0, -0.1, 0, 1, 0.3, 0, 0, -0.1, 0, -1, -0.25, 0, 0], 3));
    const birds = this.instanced(wings, [...Array(13).keys()], { iRnd: [4, () => [roll(), roll(), roll(), roll()]] });
    this.add(this.world, birds.g, raw(S.BIRD_VERT, S.FLAT_FRAG, this.u, { side: THREE.DoubleSide }));
    const motes = this.instanced(new THREE.PlaneGeometry(2, 2), [...Array({ pollen: 110, petals: 240, leaves: 130, snow: 620 }[place.season.drift]).keys()], { iRnd: [4, () => [roll(), roll(), roll(), roll()]] });
    this.add(this.world, motes.g, raw(S.MOTE_VERT, S.MOTE_FRAG, this.u, clear), 2);
  }

  /** Lights one file or directory and its whole path to the root. */
  setFocus(target: Target | null) {
    if (!target) return;
    this.lit = new Map();
    const chosen = new Set<Leaf>();
    if (target.leaf) chosen.add(target.leaf);
    else {
      const walk = (l: Limb) => {
        this.lit.set(l, 1e5);
        for (const b of l.buds) if (b.limb) walk(b.limb); else chosen.add(b.leaf);
      };
      walk(target.limb);
    }
    let slot = target.leaf ? target.leaf.slot : target.limb.slot;
    if (!this.bed || target.of !== this.bed.o) for (let l = target.leaf ? target.leaf.limb : target.limb.parent; l; slot = l.slot, l = l.parent) this.lit.set(l, l.parent ? Math.max(slot, 0.01) : target.leaf?.limb === l ? 0 : 1e5);
    for (const { attr, leaves } of this.focusAttrs) {
      leaves.forEach((l, i) => attr.setX(i, chosen.has(l) ? 1 : 0));
      attr.needsUpdate = true;
    }
  }
  /** Where a tree stands across the frame, from -1 at the left to 1. */
  panOf(tree: number) {
    const stand = this.stands[tree];
    return stand ? Math.max(-1, Math.min(1, stand.at.clone().project(this.camera).x)) : 0;
  }
  setDim(v: number) { this.u.uDim.value = v; }

  /** Nearest grown file, or failing that directory, to a point given in 0..1 of the frame. */
  pick(x: number, y: number, t: number, reach: number): Target | null {
    const m = new THREE.Matrix4().multiplyMatrices(this.camera.projectionMatrix, this.camera.matrixWorldInverse).elements;
    const aspect = this.camera.aspect;
    let best: Target | null = null, least = reach, depth = Infinity;
    const test = (px: number, py: number, pz: number, bias: number) => {
      const w = m[3] * px + m[7] * py + m[11] * pz + m[15];
      const sx = ((m[0] * px + m[4] * py + m[8] * pz + m[12]) / w) * 0.5 + 0.5;
      const sy = 0.5 - ((m[1] * px + m[5] * py + m[9] * pz + m[13]) / w) * 0.5;
      const d = Math.hypot((sx - x) * aspect, sy - y) + bias;
      // Among things under the cursor, the one in front wins.
      if (w <= 0 || d > reach) return false;
      if (d < least * 0.6 || (d < reach * 0.6 && w < depth) || (d < least && depth === Infinity)) {
        least = Math.max(d, reach * 0.35);
        depth = w;
        return true;
      }
      return false;
    };
    for (const { o, space, at, ...stand } of this.stands) {
      const lift = at.y + this.lift({ o, space, at, ...stand }, t);
      for (const [leaf, p] of space.leaves) if (t > leaf.start + 0.5 && t < leaf.deathTime + 0.8 && test(p.tip.x + at.x, p.tip.y + (space.flowers.has(leaf) ? 0 : lift), p.tip.z + at.z, 0)) best = { of: o, leaf };
    }
    if (this.bed) for (const [leaf, { tip }] of this.bed.tips) if (t > leaf.start + 0.5 && test(tip.x, tip.y, tip.z, 0)) best = { of: this.bed.o, leaf };
    if (best) return best;
    for (const stand of this.stands) {
      const { o, space, at } = stand, lift = at.y + this.lift(stand, t);
      for (const [limb, p] of space.limbs) {
        if (limb.twig || !limb.parent || t < limb.start) continue;
        const grown = (reachAt(limb, t, o.speed) / limb.length) * (p.n - 1);
        for (let i = 0; i <= grown; i++) if (test(p.p[i * 3] + at.x, p.p[i * 3 + 1] + lift, p.p[i * 3 + 2] + at.z, reach * 0.2)) best = { of: o, limb };
      }
    }
    return best;
  }
  /** The box around everything grown so far, eased, for the camera pull-back: x, z, top, half width, half depth. */
  private buildSpheres() {
    const grove = !!this.garden!.year, { duration } = this.garden!.story;
    const n = 200, [big] = this.stands, reach = big.puff * (grove ? 1.1 : 1.5 + 0.5 * big.space.young);
    const raw = new Float32Array(n * 5);
    const items: { t: number; p: THREE.Vector3 }[] = [];
    for (const { o, space, at } of this.stands) {
      // One tree is framed as its trunk lengthens; a grove, by where its crowns will end up.
      const up = grove ? at.clone().setY(at.y + space.bole) : new THREE.Vector3();
      for (const l of o.leaves) if (!space.flowers.has(l)) items.push({ t: l.start, p: space.leaves.get(l)!.tip.clone().add(up) });
      for (const [l, p] of space.limbs) if (l.parent) for (let i = 0; i < p.n; i += 3) items.push({ t: l.start, p: new THREE.Vector3().fromArray(p.p, i * 3).add(up) });
    }
    items.sort((a, b) => a.t - b.t);
    const lo = new THREE.Vector3(-8, 0, -8), hi = new THREE.Vector3(8, 8, 8);
    let k = 0;
    for (let i = 0; i < n; i++) {
      const t = (i / (n - 1)) * duration + 0.6;
      for (; k < items.length && items[k].t <= t; k++) { lo.min(items[k].p); hi.max(items[k].p); }
      raw.set([(lo.x + hi.x) / 2, (lo.z + hi.z) / 2, hi.y + reach, (grove ? (hi.x - lo.x) * 0.48 + (hi.z - lo.z) * 0.1 : Math.hypot(hi.x - lo.x, hi.z - lo.z) * 0.45) + reach, (hi.z - lo.z) / 2], i * 5);
    }
    // A sapling stands small in its frame, and the finished tree fills it.
    const full = raw.slice(-5);
    for (let i = 0; i < n; i++) for (const c of [2, 3]) raw[i * 5 + c] = Math.max(raw[i * 5 + c], full[c] * (grove ? 0.66 : 0.4));
    this.spheres = new Float32Array(raw.length);
    for (let i = 0; i < n; i++) for (let c = 0; c < 5; c++) {
      let s = 0;
      for (let d = -9; d <= 9; d++) s += raw[Math.max(0, Math.min(n - 1, i + d)) * 5 + c];
      this.spheres[i * 5 + c] = s / 19;
    }
  }
  private sphereAt(t: number) {
    const n = this.spheres.length / 5;
    const f = Math.max(0, Math.min(1, t / this.garden!.story.duration)) * (n - 1);
    const i = Math.min(n - 2, Math.floor(f));
    return [0, 1, 2, 3, 4].map((c) => this.spheres[i * 5 + c] + (this.spheres[i * 5 + 5 + c] - this.spheres[i * 5 + c]) * (f - i));
  }
  /** Height of the bole: it lengthens as churn passes through it. */
  private lift({ o, space, born }: Stand, t: number) {
    const u = Math.max(0, Math.min(1, (t - born) / 0.9));
    return space.bole * (0.34 + 0.66 * Math.sqrt(flowAt(o.limbs[0], t) / o.totalFlow)) * u * u * (3 - 2 * u);
  }

  /** `inset` keeps the tree clear of text: fractions of the frame, top and bottom. */
  aim(t: number, cam: Camera, inset = { top: 0.06, bottom: 0.1 }) {
    const [x, z, crown, wide, deep] = this.sphereAt(t);
    // The viewer climbs as a wood spreads, to see over it: further in a tall frame, which has the room.
    const pitch = cam.pitch + (this.camera.aspect > 1.25 ? 0.115 : this.camera.aspect > 0.8 ? 0.155 : 0.3) * Math.min(1, this.garden!.wood / 24) * Math.min(1, deep / this.unit / 3) ** 2;
    const s = this.unit, c = this.camera, grove = !!this.garden!.year, high = grove ? crown : crown + this.lift(this.stands[0], t);
    if (grove) inset = { ...inset, bottom: inset.bottom + 0.045 + Math.min(this.camera.aspect > 1.25 ? 0.09 : 0.03, 0.65 * (pitch - cam.pitch)) };
    const room = 1 - inset.top - inset.bottom;
    const half = Math.tan((c.fov * Math.PI) / 360);
    const tall = (high / 2 + (grove ? deep * Math.sin(Math.max(0, pitch)) * 0.9 : 0)) / room, broad = wide / (c.aspect * (grove && this.garden!.wood < 12 ? 0.88 : grove && c.aspect <= 1.25 ? 0.95 : grove ? 1 : 0.96)), dist = (Math.max(tall, broad) * 1.04) / half / cam.zoom + (grove ? 0.4 * deep : 0); // what stands nearer looks larger
    // Where the width sets the distance there is height to spare, so a grove can sit lower in its frame.
    const sink = grove ? Math.min(1, tall / broad) ** 2 : 1;
    const target = new THREE.Vector3(x, high / 2, z);
    const dir = new THREE.Vector3(Math.sin(cam.yaw) * Math.cos(pitch), Math.sin(pitch), Math.cos(cam.yaw) * Math.cos(pitch));
    c.position.copy(target).addScaledVector(dir, dist);
    c.up.set(0, 1, 0);
    c.lookAt(target);
    c.updateMatrixWorld();
    const right = new THREE.Vector3().setFromMatrixColumn(c.matrixWorld, 0), up = new THREE.Vector3().setFromMatrixColumn(c.matrixWorld, 1);
    const unit = 2 * half * dist;
    c.position.addScaledVector(right, -cam.panX * unit).addScaledVector(up, (cam.panY + ((inset.top - inset.bottom) / 2) * sink) * unit);
    // Never under the hill.
    c.position.y = Math.max(c.position.y, land(c.position.x, c.position.z, s, this.place.ground) + Math.min(dist * 0.12, s * 0.16));
    c.near = Math.max(0.5, dist * 0.02);
    c.far = s * 60 + dist;
    c.updateMatrixWorld();
    c.updateProjectionMatrix();
    this.u.uEye.value.copy(c.position);
    this.u.uHaze.value = dist * 1.1;
    for (const d of this.stands) d.u.uCrown.value.set(grove ? d.at.x : x, grove ? d.at.y + (d.top + this.lift(d, t)) * 0.52 : high * 0.52, grove ? d.at.z : z);
    c.matrixWorld.extractBasis(this.u.uRight.value, this.u.uUp.value, this.u.uAhead.value);
    this.u.uAhead.value.negate();
    this.u.uRight.value.multiplyScalar(half * c.aspect);
    this.u.uUp.value.multiplyScalar(half);
    // The sun's camera covers the crown and the ground its shadow falls on.
    const r = Math.max(high, wide * 1.3) * 0.86;
    this.sun.left = this.sun.bottom = -r; this.sun.right = this.sun.top = r;
    this.sun.near = 1; this.sun.far = r * 7;
    this.sun.position.set(x, high / 2, z).addScaledVector(this.u.uSun.value, r * 3.5);
    this.sun.lookAt(x, high / 2, z);
    this.sun.updateMatrixWorld();
    this.sun.updateProjectionMatrix();
    this.u.uShadowMat.value.multiplyMatrices(this.sun.projectionMatrix, this.sun.matrixWorldInverse);
  }

  /** Writes how far, how thick and how lit every limb of one tree is. */
  private grow(stand: Stand, t: number) {
    const { o, data, born, u } = stand;
    u.uLift.value = this.lift(stand, t);
    // A seedling is slender: girth lags behind height for the first moments.
    const slim = stand.girth * (0.16 + 0.84 * Math.min(1, Math.max(0, t - born) / 3.2) ** 1.5);
    u.uFoot.value = t < born ? 0 : girthAt(o, o.limbs[0], t) * slim;
    const all = [...o.paint, o.limbs[0]];
    for (const l of all) {
      const a = ((l.id % TEX) + Math.floor(l.id / TEX) * 4 * TEX) * 4;
      const reach = !l.parent ? (t < born ? 0 : 1e4) : t <= l.start ? 0 : reachAt(l, t, o.speed);
      const i = upto(l.reachT, t) - 1;
      // Only the growing end beyond the last fork tapers, so a fork never hangs off a point.
      let tip = Math.min(reach * 0.6, 11), held = false;
      for (let k = Math.min(i, l.buds.length - 1); k >= 0 && !held; k--) {
        const limb = l.buds[k].limb;
        if (!limb || t < limb.start) continue;
        const fuse = Math.min(1, (t - limb.start) / 0.8);
        tip += (Math.min(tip, Math.max(0, reach - limb.slot)) - tip) * fuse;
        held = fuse === 1;
      }
      data[a] = reach;
      data[a + 1] = girthAt(o, l, t) * slim;
      data[a + 2] = Math.max(0, Math.min(1, (t - l.deathTime) / 1.6));
      data[a + 3] = tip;
      const b = a + TEX * 4;
      const j = upto(l.flowT, t);
      for (let q = 0; q < 4; q++) data[b + q] = j - q >= 0 && l.flowT[j - q] > 0 ? l.flowT[j - q] : -1;
      const e = a + TEX * 12;
      for (let q = 0; q < 4; q++) data[e + q] = (l.flowS[j - q] ?? 0) * (l.parent ? 1 : 1e4);
    }
    for (const l of o.paint) {
      const a = ((l.id % TEX) + Math.floor(l.id / TEX) * 4 * TEX) * 4;
      const up = l.parent!;
      const at = Math.round((l.slot / up.length) * (up.taper.length - 1));
      const c = a + 2 * TEX * 4;
      data[c] = girthAt(o, up, t) * slim * (up.parent ? up.taper[Math.max(0, Math.min(up.taper.length - 1, at))] : 1);
      data[c + 1] = this.lit.get(l) ?? 0;
    }
    stand.tex.needsUpdate = true;
  }

  /** `t` is the moment in the repo's history; `clock` drives the weather. */
  render(t: number, clock: number) {
    if (!this.garden) return;
    const { story, year } = this.garden;
    this.u.uTime.value = t;
    this.u.uClock.value = clock;
    if (year) this.weather(dateAt(story, t));
    for (const stand of this.stands) this.grow(stand, t);
    const f = frameAt(story, t);
    if (f !== this.frame) {
      this.frame = f;
      for (const { attr, leaves, of } of this.life) {
        leaves.forEach((l, i) => {
          const k = upto(l.touchFrames, f);
          attr.setZ(i, k > 0 ? of.frameTime[l.touchFrames[k]] : -1);
        });
        attr.needsUpdate = true;
      }
      for (const { attr, leaves } of this.touch) {
        leaves.forEach((l, i) => attr.setX(i, touchesAt(l, f)));
        attr.needsUpdate = true;
      }
    }
    const r = this.renderer;
    const [main, painted, g1, g2] = this.targets;
    this.u.uShadow.value = this.bare;
    r.setRenderTarget(this.shadow);
    r.clear();
    r.render(this.tree, this.sun);
    this.u.uShadow.value = this.shadow.depthTexture;
    r.setRenderTarget(main);
    r.clear();
    this.pass(this.sky, main);
    r.render(this.tree, this.camera);
    r.render(this.world, this.camera);
    // Brush strokes scale with the picture, not with the screen's pixels.
    const dab = Math.max(0.55, Math.min(main.height, main.width * 1.25) / 1900);
    this.brush.uniforms.uImage.value = main.texture;
    this.brush.uniforms.uPixel.value.set(dab / main.width, dab / main.height);
    this.pass(this.brush, painted);
    this.glow.uniforms.uImage.value = painted.texture;
    this.glow.uniforms.uCut.value = this.cut;
    this.glow.uniforms.uStep.value.set(1 / g1.width, 0);
    this.pass(this.glow, g1);
    this.glow.uniforms.uImage.value = g1.texture;
    this.glow.uniforms.uCut.value = 0;
    this.glow.uniforms.uStep.value.set(0, 1 / g1.height);
    this.pass(this.glow, g2);
    this.final.uniforms.uImage.value = painted.texture;
    this.final.uniforms.uGlow.value = g2.texture;
    this.pass(this.final, null);
  }
  private pass(m: THREE.Material, to: THREE.WebGLRenderTarget | null) {
    this.quad.material = m as never;
    this.renderer.setRenderTarget(to);
    this.renderer.render(this.quadScene, this.camera);
  }
  dispose() {
    [...this.targets, ...this.panorama, this.shadow].forEach((t) => t.dispose());
    this.bold.forEach((t) => t.dispose());
    this.stands.forEach((d) => d.tex.dispose());
    this.renderer.dispose();
  }
}

/** `n` leaf sprays spread through a ball, thicker toward its surface. */
function sprays(n: number) {
  const roll = dice(3 + n);
  const pos: number[] = [], off: number[] = [], rnd: number[] = [], index: number[] = [];
  for (let i = 0; i < n; i++) {
    const y = 1 - (2 * (i + 0.5)) / n, a = i * 2.39996, r = 0.5 + 0.5 * roll() ** 0.6, w = Math.sqrt(1 - y * y) * r;
    const k = [roll(), roll(), roll()];
    for (const [cx, cy] of [[-1, -1], [1, -1], [1, 1], [-1, 1]]) {
      pos.push(cx, cy);
      off.push(Math.cos(a) * w, y * r, Math.sin(a) * w);
      rnd.push(...k);
    }
    index.push(i * 4, i * 4 + 1, i * 4 + 2, i * 4, i * 4 + 2, i * 4 + 3);
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute("position", new THREE.Float32BufferAttribute(pos, 2));
  g.setAttribute("aOff", new THREE.Float32BufferAttribute(off, 3));
  g.setAttribute("aRnd", new THREE.Float32BufferAttribute(rnd, 3));
  g.setIndex(index);
  return g;
}

/** A round paper lantern with a cord, one unit in radius. */
function lantern() {
  const side = [[0.03, 4.6], [0.03, 1.12], [0.36, 1.12], [0.4, 0.96]];
  for (let i = 1; i < 14; i++) {
    const a = 0.42 + (i / 14) * (Math.PI - 0.84);
    side.push([Math.sin(a), Math.cos(a) * 1.05]);
  }
  side.push([0.4, -0.96], [0.36, -1.12], [0, -1.12]);
  return new THREE.LatheGeometry(side.reverse().map(([x, y]) => new THREE.Vector2(x, y)), 18);
}
