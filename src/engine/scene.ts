/** Draws a garden as painted trees on a hill. Growth, wind and falling leaves run on the GPU. */
import * as THREE from "three";
import { floor, PEAKS } from "./land";
import type { Garden, Lot } from "./garden";
import { bedSpots, haunts, plantAll } from "./grove";
import { keepOf, siteOf, type Keep } from "./keep";
import { embody, KIN, koi, seedling, train, whale, type Form } from "./kin";
import { dateAt, flowAt, frameAt, girthAt, reachAt, touchesAt, upto, type Leaf, type Limb, type Organism } from "./organism";
import { giveRoom } from "./room";
import { dice, placeOf, seasonOn, seedOf, type Place, type Season } from "./place";
import { copse, grass, ground, homestead, spray, swing, viaduct, wild } from "./props";
import * as S from "./shaders";
import { LIMB_FRAG, LIMB_VERT, TEX } from "./shaders";
import { embed, type Space } from "./space";
import type { Mode } from "./theme";

const both = { side: THREE.DoubleSide }, clear = { transparent: true, depthWrite: false };
/** Every material a garden can need, so that they can be made ready while its data is still on the way. */
const MATERIALS: [string, string, Partial<THREE.ShaderMaterialParameters>][] = [
  [S.LEAF_VERT, S.LEAF_FRAG, both], [LIMB_VERT, LIMB_FRAG, both], [S.ROOT_VERT, LIMB_FRAG, both], [S.STEM_VERT, S.STEM_FRAG, both], [S.TOWN_VERT, S.HOUSE_FRAG, both], [S.FOLK_VERT, S.HOUSE_FRAG, both],
  [S.LAND_VERT, S.LAND_FRAG, both], [S.GRASS_VERT, S.FLAT_FRAG, both], [S.WATER_VERT, S.WATER_FRAG, both], [S.FLOWER_VERT, S.FLOWER_FRAG, both], [S.HOUSE_VERT, S.HOUSE_FRAG, both], [S.GUEST_VERT, S.HOUSE_FRAG, both],
  [S.LAMP_VERT, S.LAMP_FRAG, both], [S.SWING_VERT, S.HOUSE_FRAG, both], [S.BIRD_VERT, S.FLAT_FRAG, both], [S.SMOKE_VERT, S.SMOKE_FRAG, clear], [S.MOTE_VERT, S.MOTE_FRAG, clear], [S.STREAK_VERT, S.STREAK_FRAG, { ...clear, ...both, forceSinglePass: true }],
];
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

export type Target = ({ of: Organism; lot?: undefined } & ({ leaf: Leaf; limb?: undefined } | { limb: Limb; leaf?: undefined })) | { lot: Lot; of?: undefined; leaf?: undefined; limb?: undefined };
type Live = { attr: THREE.InstancedBufferAttribute; leaves: Leaf[]; of: Organism }[];
/** One tree, where it stands, and the uniforms that are its own. */
interface Stand {
  o: Organism;
  space: Space;
  place: Place;
  at: THREE.Vector3;
  form: Form;
  /** Set when it is not a tree: the body its leaves cover. */
  skin?: THREE.BufferGeometry;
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
  private tree = new THREE.Group();
  private world = new THREE.Group();
  /** Everything at once. Each call to render copies the whole smoothed picture out, so the frame is drawn in one. */
  private stage = new THREE.Scene();
  private quad = new THREE.Mesh(new THREE.PlaneGeometry(2, 2));
  private quadScene = new THREE.Scene();
  private bare = new THREE.DataTexture(new Uint8Array([255, 255, 255, 255]), 1, 1);
  private u: Record<string, THREE.IUniform> = {
    uTime: { value: 0 }, uSpeed: { value: 1 }, uDim: { value: 0 }, uScale: { value: 1 }, uLift: { value: 0 }, uBole: { value: 1 }, uNight: { value: 0 },
    uClock: { value: 0 }, uHaze: { value: 0 }, uSun: { value: new THREE.Vector3() }, uLit: { value: new THREE.Vector3() }, uShade: { value: new THREE.Vector3() },
    uAir: { value: new THREE.Color() }, uPulse: { value: new THREE.Color() }, uEye: { value: new THREE.Vector3() }, uCrown: { value: new THREE.Vector3() }, uRoot: { value: new THREE.Vector3() }, uGrow: { value: 1 }, uPop: { value: 0 }, uLean: { value: 0 }, uGale: { value: 0 }, uBlow: { value: 0 }, uShare: { value: 1 },
    uShadow: { value: this.bare }, uShadowMat: { value: new THREE.Matrix4() }, uLimbs: { value: null }, uSpray: { value: spray(15, 34) }, uFlue: { value: new THREE.Vector3() },
    /** Where the sun or moon hangs. The moon is seen ahead while its light falls from the side, as a painter would cheat it. */
    uDisc: { value: new THREE.Vector3() },
    uRight: { value: new THREE.Vector3() }, uUp: { value: new THREE.Vector3() }, uAhead: { value: new THREE.Vector3() }, uSpan: { value: SPAN },
    uBank: { value: null }, uLoose: { value: null },
    uGrass: { value: colors(4) }, uSky: { value: colors(4) }, uCloud: { value: colors(4) }, uBark: { value: colors(3) }, uBands: { value: 0 },
    uPath: { value: new THREE.Color() }, uNear: { value: new THREE.Color() }, uFar: { value: new THREE.Color() }, uMote: { value: new THREE.Color() },
    uDrift: { value: 0 }, uSnow: { value: 0 }, uTall: { value: 1 }, uSeed: { value: 0 }, uHome: { value: new THREE.Vector2(1, -2) }, uHill: { value: new THREE.Vector4(0.6, 1, 1, 0) }, uTilt: { value: new THREE.Vector4(1, 0, 0, 0) }, uPeaks: { value: Array.from({ length: PEAKS }, () => new THREE.Vector4(0, 0, 0, 1)) }, uWater: { value: -99 }, uMirror: { value: null }, uFrame: { value: new THREE.Vector2(1, 1) }, uRoll: { value: new THREE.Vector3() },
    uHub: { value: new THREE.Vector3() }, uFace: { value: 0 }, uFoot: { value: 0 }, uSwing: { value: new THREE.Vector4(0, 0, 0, 1e6) },
  };
  private sky = raw(S.QUAD_VERT, S.SKY_FRAG, this.u, flat);
  /** The same sky behind everything, painted last and only where nothing covers it. */
  private backdrop = raw(S.FAR_VERT, S.SKY_FRAG, this.u, { depthWrite: false });
  private cloud = raw(S.QUAD_VERT, S.CLOUD_FRAG, { uNight: this.u.uNight, uSpan: this.u.uSpan, uSeed: this.u.uSeed, uCloud: this.u.uCloud, uLayer: { value: 0 } }, flat);
  private brush = raw(S.QUAD_VERT, S.BRUSH_FRAG, { uImage: { value: null }, uPixel: { value: new THREE.Vector2() } }, flat);
  private glow = raw(S.QUAD_VERT, S.GLOW_FRAG, { uImage: { value: null }, uStep: { value: new THREE.Vector2() }, uCut: { value: 0.9 } }, flat);
  private final = raw(S.QUAD_VERT, S.FINAL_FRAG, { uImage: { value: null }, uGlow: { value: null }, uBloom: { value: 0 }, uNight: this.u.uNight, uSize: { value: new THREE.Vector2(1, 1) } }, flat);
  private shadow = new THREE.WebGLRenderTarget(2048, 2048, { depthTexture: new THREE.DepthTexture(2048, 2048) });
  private panorama: THREE.WebGLRenderTarget[] = [];
  private targets: THREE.WebGLRenderTarget[] = [];
  /** What the water sees: the same view from below its surface. */
  private mirror: THREE.WebGLRenderTarget | null = null;
  private twin = new THREE.PerspectiveCamera();
  private keep: { k: Keep; root: THREE.Vector3; u: Record<string, THREE.IUniform>; flues: { at: THREE.Vector3; u: Record<string, THREE.IUniform> }[] } | null = null;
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
  private turning: { attr: THREE.InstancedBufferAttribute; list: { color: number; tint?: string }[]; from: "blooms" | "bushes" }[] = [];
  private thinning: { attr: THREE.InstancedBufferAttribute; list: { size: number; seed: number }[] } | null = null;
  private day = -1;
  private place: Place = placeOf(1);
  private mode: Mode = "light";
  private frame = -1;
  private spheres = new Float32Array(0);
  /** Focused limbs, and how far along each the light goes. */
  private lit = new Map<Limb, number>();

  constructor(canvas: HTMLCanvasElement) {
    this.renderer = new THREE.WebGLRenderer({ canvas, antialias: false, alpha: false, depth: false, powerPreference: "high-performance" });
    this.renderer.autoClear = false;
    this.renderer.debug.checkShaderErrors = import.meta.env.DEV; // asking makes the browser wait for each one
    this.bare.needsUpdate = true;
    this.quad.frustumCulled = false;
    this.quadScene.add(this.quad);
    const behind = new THREE.Group(), far = new THREE.Mesh(this.quad.geometry, this.backdrop);
    far.frustumCulled = false;
    behind.add(far);
    [this.tree, this.world, behind].forEach((g, i) => { g.renderOrder = i; this.stage.add(g); });
    this.camera.layers.enable(1); // what the water does not mirror
    this.twin.matrixAutoUpdate = this.twin.matrixWorldAutoUpdate = false;
    const wide = Math.min(8192, this.renderer.capabilities.maxTextureSize, matchMedia("(max-width: 720px)").matches ? 4096 : 8192);
    const high = Math.round((wide * (SPAN.y - SPAN.x)) / (Math.PI * 2));
    this.panorama = [0, 1].map(() => new THREE.WebGLRenderTarget(wide, high, { depthBuffer: false, wrapS: THREE.RepeatWrapping, colorSpace: THREE.NoColorSpace }));
    // The browser compiles these side by side, and out of the way.
    const { kit } = this, quads = new THREE.Group(), geometry = this.quad.geometry;
    kit.add(...MATERIALS.map(([v, f, extra]) => new THREE.Mesh(geometry, raw(v, f, this.u, extra))), new THREE.Mesh(geometry, this.backdrop));
    quads.add(...[this.sky, this.cloud, this.brush, this.glow].map((m) => new THREE.Mesh(geometry, m)));
    this.renderer.setRenderTarget(this.shadow);
    this.renderer.compile(kit, this.camera); this.renderer.compile(quads, this.camera);
    this.renderer.setRenderTarget(null);
    this.renderer.compile(new THREE.Mesh(geometry, this.final), this.camera);
    this.u.uBank.value = this.panorama[0].texture;
    this.u.uLoose.value = this.panorama[1].texture;
  }

  /** One of each material, kept so its shaders are never thrown away and made again. */
  private kit = new THREE.Group();

  setMode(mode: Mode) {
    this.mode = mode;
    this.fresh = true;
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
      list.forEach((p, i) => { if (p.tint) return; const c = tints[p.color % tints.length]; attr.setXYZ(i, c.r, c.g, c.b); });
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
    this.fresh = true;
    // Bright colours in half the memory, where the card can draw to them. Nothing here needs see-through pixels.
    const light = this.renderer.extensions.has("EXT_color_buffer_float") ? { type: THREE.UnsignedInt101111Type, format: THREE.RGBFormat } : { type: THREE.HalfFloatType };
    const make = (tw: number, th: number, samples = 0, depth = false) =>
      new THREE.WebGLRenderTarget(tw, th, { ...light, samples, depthBuffer: depth, minFilter: THREE.LinearFilter, magFilter: THREE.LinearFilter, resolveDepthBuffer: false });
    const q = 4;
    this.targets = [make(w, h, 4, true), make(w, h), make(Math.ceil(w / q), Math.ceil(h / q)), make(Math.ceil(w / q), Math.ceil(h / q))];
    this.mirror?.dispose();
    this.u.uMirror.value = (this.mirror = make(Math.ceil(w / 2.5), Math.ceil(h / 2.5), 0, true)).texture;
    this.u.uFrame.value.set(w, h);
    this.camera.aspect = w / h;
    this.final.uniforms.uSize.value.set(w, h);
  }

  show(garden: Garden, place: Place) {
    // A town is landmark enough.
    if (garden.town.length) { place = { ...place, extras: new Set(place.extras) }; place.extras.delete("windmill"); if (place.hold === "crag" && garden.town.length < 6) place.hold = "isle"; /* A low crag would be lost behind the trees. */ }
    this.place = place;
    const { ground: G } = place;
    this.u.uRoll.value.set(G.a, G.b, G.amp);
    this.u.uHill.value.set(G.hill.tall, G.hill.long, G.hill.wide, G.hill.turn);
    this.u.uTilt.value.set(G.tilt.x, G.tilt.z, G.tilt.drop, G.step);
    this.u.uWater.value = G.water;
    this.u.uPeaks.value.forEach((v: THREE.Vector4, i: number) => v.set(...(G.peaks[i] ?? [0, 0, 0, 1])));
    this.keep = null;
    for (const scene of [this.tree, this.world]) {
      scene.traverse((m) => m instanceof THREE.Mesh && (m.geometry.dispose(), (m.material as THREE.Material).dispose()));
      scene.clear();
    }
    this.stands.forEach((d) => d.tex?.dispose());
    this.garden = garden;
    this.fresh = true;
    this.beats.clear();
    garden.beats.forEach((list, i) => list.forEach(({ tree, first }) => {
      const own = this.beats.get(tree) ?? this.beats.set(tree, { at: [], first: [] }).get(tree)!;
      own.at.push(garden.story.frameTime[i]); own.first.push(first);
    }));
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

    const grove = !!garden.year, deal = dice(place.seed + 211), shuffled = <T,>(list: T[]) => { for (let i = list.length - 1; i > 0; i--) { const j = Math.floor(deal() * (i + 1)); [list[i], list[j]] = [list[j], list[i]]; } return list; };
    // Every place deals its repos a different mix of shapes. The largest is always a tree.
    const kinds = shuffled([...KIN]), forms = shuffled<Form>(["tree", "tree", "tree", "tree", kinds[0], kinds[1], kinds[2], "balloon", ...(deal() < 0.5 ? ["balloon" as const] : [kinds[3]])]);
    this.stands = garden.trees.map((o, i) => {
      // In a grove each tree is a species of its own, and the largest spreads its crown.
      const kin = grove ? placeOf((place.seed ^ seedOf(o.data.repo)) >>> 0) : place;
      const own = grove ? { ...place, bark: kin.bark, tree: i ? kin.tree : { ...kin.tree, wide: Math.max(1.75, kin.tree.wide), open: Math.max(1.12, kin.tree.open), rise: Math.min(0.6, kin.tree.rise) } } : place;
      const form = grove && i ? forms[(i - 1) % forms.length] : "tree";
      if (form === "tree") giveRoom(o);
      const body = form === "tree" ? null : embody(o, form, o.leaves[0].lang.tint, kin.seed, 1), space = body ?? embed(o, own), { radius, young } = space;
      const puff = body ? body.tuft : Math.max(radius * 0.036, Math.min(5 + 1.2 * Math.min(1, 500 / o.leaves.length) + 4.5 * young, radius * (0.125 + 0.15 * young))) * (grove ? 1.12 : 1);
      let top = 8, wide = 4;
      for (const [l, p] of space.leaves) if (!space.flowers.has(l)) { top = Math.max(top, p.tip.y); wide = Math.max(wide, Math.hypot(p.tip.x, p.tip.z)); }
      const mine = (value: unknown) => ({ value });
      const u = {
        ...this.u, uSpeed: mine(space.longest / 0.95), uBole: mine(space.bole), uLift: mine(0), uFoot: mine(0), uGrow: mine(1), uPop: mine(0), uLean: mine(0), uLimbs: mine(null), uCrown: mine(new THREE.Vector3()), uRoot: mine(new THREE.Vector3()),
        uBark: mine([own.bark.dark, own.bark.light, own.bark.moss].map((h) => new THREE.Color(h))), uBands: mine(own.bark.bands),
      };
      return { o, space, form, skin: body?.skin, place: own, at: u.uRoot.value as THREE.Vector3, born: grove ? o.limbs[0].start : 0, u, data: new Float32Array(0), tex: null as unknown as THREE.DataTexture, girth: (radius * 0.046) / o.girth, puff, top: top + puff, wide: wide + puff * 0.7 };
    });
    const [big] = this.stands;
    this.unit = grove ? Math.max(big.wide / 1.25, Math.sqrt(this.stands.reduce((n, d) => n + d.wide ** 2, 0)) / 1.75) : big.space.unit;
    this.u.uScale.value = this.unit;
    const site = garden.town.length ? siteOf(place, garden.town.length, this.camera.aspect) : null;
    if (grove) plantAll(this.stands.map((d) => ({ wide: d.wide, high: d.top + d.space.bole })), this.unit, place, this.camera.aspect, site && place.hold !== "isle" ? { x: site.x, z: site.z, r: site.r * 1.05, face: site.x + (place.hold === "giant" ? Math.sign(site.x) * site.r * 0.6 : 0) } : undefined).forEach((v, i) => this.stands[i].at.copy(v));
    this.reach = grove ? Math.max(...this.stands.map((d) => (Math.hypot(d.at.x, d.at.z) + d.wide * 0.6) / this.unit)) * 0.8 : big.space.radius / this.unit;
    this.stands.forEach((d, i) => {
      if (d.skin) this.add(this.tree, d.skin, raw(S.TOWN_VERT, S.HOUSE_FRAG, { ...d.u, uPick: { value: new THREE.Vector4(0, 0, 0, 0) } }, { side: THREE.DoubleSide }));
      else {
        this.buildLimbs(d);
        this.buildFoot(d, i === 0);
      }
      this.buildLeaves(d);
    });
    this.bed = null;
    if (garden.bed) this.buildBed(garden.bed);
    if (garden.town.length) this.buildKeep(garden.town);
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

  /** The town and what carries it. */
  private buildKeep(town: Lot[]) {
    const k = keepOf(town, this.unit, this.place, this.camera.aspect), root = k.at.clone(), { season } = this.place;
    const u: Record<string, THREE.IUniform> = { ...this.u, uRoot: { value: root }, uGrow: { value: 0 }, uPop: { value: 0 }, uLift: { value: 0 }, uPick: { value: new THREE.Vector4(0, 0, 0, 0) }, uCrown: { value: new THREE.Vector3() } };
    this.add(this.tree, k.solid, raw(S.TOWN_VERT, S.HOUSE_FRAG, u, { side: THREE.DoubleSide }));
    const leaves = this.instanced(sprays(24), k.sprigs, {
      iTip: [3, (p) => p.tip.toArray()], iColor: [3, (p) => new THREE.Color(p.tint ?? season.bushes[p.color]).offsetHSL(0, 0, (p.seed - 0.5) * 0.07).toArray()], iLife: [4, (p) => [p.born, 1e6, -1, 0]], iKind: [3, (p) => [1, p.size, p.seed]], iTouch: [1, () => [1]], iFocus: [1, () => [1]],
    });
    this.turning.push({ attr: leaves.out.iColor, list: k.sprigs, from: "bushes" });
    this.add(this.tree, leaves.g, raw(S.LEAF_VERT, S.LEAF_FRAG, u, { side: THREE.DoubleSide }));
    const flues = k.flues.map((at) => {
      const smoke = this.instanced(new THREE.PlaneGeometry(2, 2), [...Array(12).keys()], { iId: [1, (i) => [i]] }), own = { ...u, uFlue: { value: new THREE.Vector3() } };
      this.add(this.world, smoke.g, raw(S.SMOKE_VERT, S.SMOKE_FRAG, own, clear), 1, 1);
      return { at, u: own };
    });
    this.keep = { k, root, u, flues };
  }
  /** Its size at a moment: it grows with the work it holds. */
  private kept(t: number) {
    const { town, story } = this.garden!;
    if (!town.length || t < town[0].start) return 0;
    let i = 0;
    while (i + 1 < town.length && town[i + 1].start <= t) i++;
    const next = town[i + 1]?.start ?? story.duration, done = (i + Math.min(1, (t - town[i].start) / Math.max(0.01, next - town[i].start))) / town.length, rise = Math.min(1, (t - town[0].start) / 1.1);
    return (0.4 + 0.6 * Math.sqrt(done)) * (1 - (1 - rise) ** 3);
  }
  private tend(t: number) {
    if (!this.keep) return;
    const { k, root, u, flues } = this.keep, clock = this.u.uClock.value as number, g = this.kept(t);
    root.copy(k.at);
    u.uPop.value = 0.3 * this.pop(-1, t);
    if (k.hold === "isle") root.y += Math.sin(clock * 0.42) * this.unit * 0.035;
    u.uGrow.value = g * (k.hold === "giant" ? 1 + 0.007 * Math.sin(clock * 0.9) : 1);
    u.uCrown.value.copy(root).setY(root.y + (k.hold === "giant" ? 0.25 : -0.6) * k.wide * g);
    for (const f of flues) f.u.uFlue.value.copy(f.at).multiplyScalar(g).add(root);
  }

  /** Layer 1 is left out of reflections. */
  private add(scene: THREE.Object3D, g: THREE.BufferGeometry, m: THREE.Material, order = 0, layer = 0) {
    g.boundingSphere = new THREE.Sphere(); // never culled, so never measured
    const mesh = new THREE.Mesh(g, m);
    mesh.frustumCulled = false;
    mesh.renderOrder = order;
    mesh.layers.set(layer);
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

    const stems = this.instanced(new THREE.CylinderGeometry(1, 1, 1, 5, 9, true).translate(0, 0.5, 0), stand.skin ? [] : o.leaves, {
      iBase: [3, (l) => at(l).base.toArray()], iCtrl: [3, (l) => at(l).ctrl.toArray()], iTip: [3, (l) => at(l).tip.toArray()],
      iKind: [2, (l) => (space.flowers.has(l) ? [0, space.unit * 0.011] : [1, 1])], iLife: [4, life], iFocus: [1, () => [0]],
    });
    if (!stand.skin) follow(stems.out, o.leaves);
    if (!stand.skin) this.add(this.tree, stems.g, raw(S.STEM_VERT, S.STEM_FRAG, stand.u, { side: THREE.DoubleSide }));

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
    const busy = (stand.skin ? [] : crown).filter((l) => last(l) >= EARN).sort((a, b) => last(b) - last(a) || a.file - b.file).slice(0, LAMPS);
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
    this.add(this.world, grass(s, Math.round((small ? 60000 : 130000) * Math.sqrt(wide)), 2.6 + 0.9 * wide, place), raw(S.GRASS_VERT, S.FLAT_FRAG, this.u, { side: THREE.DoubleSide }), 0, 1);
    if (place.ground.water > -50) this.add(this.world, ground(), raw(S.WATER_VERT, S.WATER_FRAG, this.u, { side: THREE.DoubleSide }), 0, 1);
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
    this.buildLife();
    const smoke = this.instanced(new THREE.PlaneGeometry(2, 2), [...Array(12).keys()], { iId: [1, (i) => [i]] });
    this.add(this.world, smoke.g, raw(S.SMOKE_VERT, S.SMOKE_FRAG, this.u, clear), 1);
    const roll = dice(place.seed + 83);
    const wings = new THREE.BufferGeometry();
    wings.setAttribute("position", new THREE.Float32BufferAttribute([0.3, 0, 0, -0.25, 0, 0, -0.1, 0, 1, 0.3, 0, 0, -0.1, 0, -1, -0.25, 0, 0], 3));
    const birds = this.instanced(wings, [...Array(13).keys()], { iRnd: [4, () => [roll(), roll(), roll(), roll()]] });
    this.add(this.world, birds.g, raw(S.BIRD_VERT, S.FLAT_FRAG, this.u, { side: THREE.DoubleSide }));
    const motes = this.instanced(new THREE.PlaneGeometry(2, 2), [...Array({ pollen: 110, petals: 240, leaves: 130, snow: 620 }[place.season.drift]).keys()], { iRnd: [4, () => [roll(), roll(), roll(), roll()]] });
    this.add(this.world, motes.g, raw(S.MOTE_VERT, S.MOTE_FRAG, this.u, clear), 2, 1);
    if (this.calm) return;
    const strip = new THREE.PlaneGeometry(1, 2, 90, 2).translate(0.5, 0, 0), streaks = this.instanced(strip, [...Array(small ? 9 : 15).keys()], { iRnd: [4, (i) => [(i * 0.618 + roll() * 0.2) % 1, roll(), roll(), roll()]] });
    this.add(this.world, streaks.g, raw(S.STREAK_VERT, S.STREAK_FRAG, this.u, { ...clear, ...both, forceSinglePass: true }), 2, 1);
  }
  /** The small folk in the grass, and whoever passes in the distance. */
  private buildLife() {
    const s = this.unit, { place } = this, { guest, ground: G, seed } = place, { folk } = this.garden!, roll = dice(seed + 97), side = Math.sign(G.home.x);
    const spots = haunts(folk.length, this.stands.map((d) => d.at), s, G, seed);
    const little = this.instanced(seedling(), spots, {
      iSpot: [4, ([x, z]) => [x, z, roll(), 0.085 + 0.04 * roll()]], iColor: [3, (_, i) => new THREE.Color(folk[i].color).toArray()], iBorn: [1, (_, i) => [folk[i].start]],
    });
    this.add(this.tree, little.g, raw(S.FOLK_VERT, S.HOUSE_FRAG, this.u, { side: THREE.DoubleSide }));
    const far = (g: THREE.BufferGeometry, ways: number[][], selves: number[][], rails = 0) =>
      this.add(this.world, this.instanced(g, ways, { iWay: [4, (w) => w], iSelf: [4, (_, i) => selves[i]] }).g, raw(S.GUEST_VERT, S.HOUSE_FRAG, { ...this.u, uRails: { value: rails } }, { side: THREE.DoubleSide }));
    const high = 3 + 0.5 * roll(), x = side * (1.5 + 0.9 * roll());
    if (guest === "whale") far(whale(), [[x, high, -5.4, 1.5], [x, high - 0.55, -4.7, 1.7]], [[1.05, 0.05, roll(), 0], [0.42, 0.062, roll(), 0]].map((v, i, all) => (i ? [v[0], all[0][1], all[0][2] - 0.13, 0] : v)));
    else if (guest === "koi") far(koi(), Array.from({ length: 11 }, () => [x * 0.6 + (roll() - 0.5) * 1.6, high - 0.9 + 1.1 * roll(), -3.4 - 1.8 * roll(), 1.3 + 0.9 * roll()]), Array.from({ length: 11 }, () => [0.24 + 0.2 * roll(), 0.075 + 0.02 * roll(), roll() * 0.45, 0]));
    else {
      const z = -6.4 + 0.8 * roll(), y = Math.max(...Array.from({ length: 15 }, (_, i) => floor(i - 7, z, 1, G)).sort((a, b) => a - b).slice(0, 10)) + 0.42;
      this.add(this.world, viaduct(s, place, z, y), raw(S.HOUSE_VERT, S.HOUSE_FRAG, this.u, { side: THREE.DoubleSide }));
      far(train(), [[0, y + 0.02, z, 0]], [[0.5, 0, 0.42 + 0.1 * roll(), 0]], 1);
    }
  }

  /** Lights one file or directory and its whole path to the root. */
  setFocus(target: Target | null) {
    if (!target) return;
    this.lit = new Map();
    if (this.keep) { const seat = target.lot && this.keep.k.seats[this.garden!.town.indexOf(target.lot)]; (this.keep.u.uPick.value as THREE.Vector4).set(seat?.x ?? 0, seat?.y ?? 0, seat?.z ?? 0, seat ? 1 : 0); }
    const chosen = new Set<Leaf>();
    if (target.lot) { /* the light in its windows is enough */ }
    else if (target.leaf) chosen.add(target.leaf);
    else {
      const walk = (l: Limb) => {
        this.lit.set(l, 1e5);
        for (const b of l.buds) if (b.limb) walk(b.limb); else chosen.add(b.leaf);
      };
      walk(target.limb);
    }
    if (!target.lot) { let slot = target.leaf ? target.leaf.slot : target.limb.slot; if (!this.bed || target.of !== this.bed.o) for (let l = target.leaf ? target.leaf.limb : target.limb.parent; l; slot = l.slot, l = l.parent) this.lit.set(l, l.parent ? Math.max(slot, 0.01) : target.leaf?.limb === l ? 0 : 1e5); }
    for (const { attr, leaves } of this.focusAttrs) {
      leaves.forEach((l, i) => attr.setX(i, chosen.has(l) ? 1 : 0));
      attr.needsUpdate = true;
    }
  }
  /** Where a tree stands across the frame, from -1 at the left to 1. A negative number asks for the town. */
  panOf(tree: number) {
    const at = tree < 0 ? this.keep?.root : this.stands[tree]?.at;
    return at ? Math.max(-1, Math.min(1, at.clone().project(this.camera).x)) : 0;
  }
  setDim(v: number) { this.u.uDim.value = v; if (this.keep && !v) this.keep.u.uPick.value.w = 0; }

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
    for (const stand of this.stands) {
      const { o, space, at } = stand, up = this.lift(stand, t), lift = at.y + up, g = this.size(stand, t), bend = this.lean(stand);
      for (const [leaf, p] of space.leaves) if (t > leaf.start + 0.5 && t < leaf.deathTime + 0.8 && test(p.tip.x * g + at.x + bend * (p.tip.y * g + up) ** 2, p.tip.y * g + (space.flowers.has(leaf) ? 0 : lift), p.tip.z * g + at.z + 0.3 * bend * (p.tip.y * g + up) ** 2, 0)) best = { of: o, leaf };
    }
    if (this.keep) {
      const { k, root } = this.keep, g = this.kept(t);
      this.garden!.town.forEach((lot, i) => { const h = k.homes[i]; if (t > lot.start + 0.5 && test(root.x + h.x * g, root.y + h.y * g, root.z + h.z * g, 0)) best = { lot }; });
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
    if (this.keep) {
      const { k } = this.keep;
      for (let i = 0; i <= 60; i++) { const t = (i / 60) * duration, g = this.kept(t); if (g > 0) for (const [x, y, z] of [[-1, 0.2, 0], [1, 0.2, 0], [0, 1, 0], [0, 0, 0.6]]) items.push({ t, p: k.at.clone().add(new THREE.Vector3(x * k.wide * g, y * k.high * g, z * k.wide * g)) }); }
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
  private lift({ o, space, born, form, at }: Stand, t: number) {
    const u = Math.max(0, Math.min(1, (t - born) / (form === "balloon" ? 2.6 : 0.9)));
    if (form === "balloon") return space.bole * (0.45 + 0.55 * Math.sqrt(flowAt(o.limbs[0], t) / o.totalFlow)) * u * u * (3 - 2 * u) + Math.sin((this.u.uClock.value as number) * 0.6 + at.x) * this.unit * 0.025;
    return space.bole * (0.34 + 0.66 * Math.sqrt(flowAt(o.limbs[0], t) / o.totalFlow)) * u * u * (3 - 2 * u);
  }

  /** How far one is stretched by the last time it showed itself: down a little, up, and settling. */
  private pop(tree: number, t: number) {
    const list = this.beats.get(tree);
    if (!list || this.calm) return 0;
    const i = upto(list.at, t);
    const x = i < 0 ? 9 : t - list.at[i];
    return x > 1.4 ? 0 : (list.first[i] ? 0.3 : 0.17) * Math.exp(-x * 4.2) * -Math.sin(x * 15);
  }
  private beats = new Map<number, { at: number[]; first: boolean[] }>();
  private calm = matchMedia("(prefers-reduced-motion: reduce)").matches;

  /** How strong the wind is, 0 to 1. */
  gale = 0;
  private blow(t: number, clock: number) {
    const { story, pace: { wind } } = this.garden!, i = frameAt(story, t), next = Math.min(wind.length - 1, i + 1), gap = story.frameTime[next] - story.frameTime[i];
    this.gale = this.u.uGale.value = wind[i] + (wind[next] - wind[i]) * (gap > 0 ? Math.min(1, Math.max(0, (t - story.frameTime[i]) / gap)) : 0);
    // Its clock is added up, so that a change in strength never makes anything jump.
    this.u.uBlow.value = this.clock < 0 ? clock : this.u.uBlow.value + Math.min(0.1, Math.max(0, clock - this.clock)) * (0.55 + 2.1 * this.gale);
    this.clock = clock;
  }
  private clock = -1;
  /** How far the wind bends one, for each unit of height squared. Animals stand their ground. */
  private lean({ form, top, space, at }: Stand) {
    if (form !== "tree" && form !== "balloon") return 0;
    const sway = 0.75 + 0.25 * Math.sin((this.u.uBlow.value as number) * 0.9 + at.x), high = top + space.bole;
    return (this.gale ** 1.3 * (form === "tree" ? 0.17 : 0.36) * sway) / high;
  }

  /** How grown a creature or a balloon is. Trees do this with their limbs. */
  private size({ o, skin }: Stand, t: number) {
    return skin ? 0.5 + 0.5 * Math.sqrt(flowAt(o.limbs[0], t) / o.totalFlow) : 1;
  }

  /** `inset` keeps the tree clear of text: fractions of the frame, top and bottom. */
  aim(t: number, cam: Camera, inset = { top: 0.06, bottom: 0.1 }) {
    const [x, z, crown, wide, deep] = this.sphereAt(t);
    // The viewer climbs a little as a town grows behind the trees.
    const pitch = cam.pitch + (this.place.hold === "isle" ? 0.02 : 0.11) * Math.min(1, this.garden!.town.length / 12) * Math.min(1, deep / this.unit / 2) ** 2;
    const s = this.unit, c = this.camera, grove = !!this.garden!.year, high = grove ? crown : crown + this.lift(this.stands[0], t);
    if (grove) inset = { ...inset, bottom: inset.bottom + 0.045 + Math.min(this.camera.aspect > 1.25 ? 0.09 : 0.03, 0.65 * (pitch - cam.pitch)) };
    const room = 1 - inset.top - inset.bottom;
    const half = Math.tan((c.fov * Math.PI) / 360);
    const tall = (high / 2 + (grove ? deep * Math.sin(Math.max(0, pitch)) * 0.9 : 0)) / room, broad = wide / (c.aspect * (grove ? 0.93 : 0.96)), dist = (Math.max(tall, broad) * 1.04) / half / cam.zoom + (grove ? 0.4 * deep : 0); // what stands nearer looks larger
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
    c.position.y = Math.max(c.position.y, floor(c.position.x, c.position.z, s, this.place.ground) + Math.min(dist * 0.12, s * 0.16));
    c.near = Math.max(0.5, dist * 0.02);
    c.far = s * 60 + dist;
    c.updateMatrixWorld();
    c.updateProjectionMatrix();
    this.u.uEye.value.copy(c.position);
    this.u.uHaze.value = dist * 1.1;
    for (const d of this.stands) d.u.uCrown.value.set(grove ? d.at.x : x, grove ? d.at.y + (d.form === "balloon" ? this.lift(d, t) : (d.top + this.lift(d, t)) * 0.52) : high * 0.52, grove ? d.at.z : z);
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
  }

  /** Writes how far, how thick and how lit every limb of one tree is. */
  private grow(stand: Stand, t: number) {
    const { o, data, born, u } = stand;
    u.uLift.value = this.lift(stand, t);
    u.uGrow.value = this.size(stand, t);
    u.uLean.value = this.lean(stand);
    // Small things bounce, large ones only stir.
    u.uPop.value = this.pop(this.stands.indexOf(stand), t) * Math.min(1, (0.4 * this.unit) / stand.wide);
    if (stand.skin) return;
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

  /** Set when the next frame must be whole: a new garden, a jump in time, a still. */
  fresh = true;
  private turns = 0;
  /** `t` is the moment in the repo's history; `clock` drives the weather. */
  render(t: number, clock: number) {
    if (!this.garden) return;
    const { story, year } = this.garden;
    this.u.uTime.value = t;
    this.u.uClock.value = clock;
    this.blow(t, clock);
    if (year) this.weather(dateAt(story, t));
    for (const stand of this.stands) this.grow(stand, t);
    this.tend(t);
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
    // Shadows and reflections take turns while the picture plays, each a sixtieth of a second behind at most.
    const turn = this.fresh ? -1 : (this.turns = 1 - this.turns);
    this.fresh = false;
    if (turn !== 1) {
      this.u.uShadow.value = this.bare;
      this.u.uShadowMat.value.multiplyMatrices(this.sun.projectionMatrix, this.sun.matrixWorldInverse);
      r.setRenderTarget(this.shadow);
      r.clear();
      r.render(this.tree, this.sun);
      this.u.uShadow.value = this.shadow.depthTexture;
    }
    if (turn !== 0 && this.place.ground.water > -50) this.reflect();
    r.setRenderTarget(main);
    r.clear();
    r.render(this.stage, this.camera);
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
    if (this.onEdges) this.edges();
  }
  /** Told the colour along the top and the bottom of the picture, about twice a second. */
  onEdges: ((top: string, bottom: string) => void) | null = null;
  private asked: { sync: WebGLSync; buffer: WebGLBuffer; wide: number } | null = null;
  private wait = 0;
  /** Reads them back without ever waiting for the graphics card. */
  private edges() {
    const gl = this.renderer.getContext() as WebGL2RenderingContext, w = gl.drawingBufferWidth;
    if (this.asked) {
      const { sync, buffer, wide } = this.asked, state = gl.clientWaitSync(sync, 0, 0);
      if (state === gl.TIMEOUT_EXPIRED) return;
      const px = new Uint8Array(wide * 8);
      gl.bindBuffer(gl.PIXEL_PACK_BUFFER, buffer);
      gl.getBufferSubData(gl.PIXEL_PACK_BUFFER, 0, px);
      gl.bindBuffer(gl.PIXEL_PACK_BUFFER, null);
      gl.deleteBuffer(buffer); gl.deleteSync(sync);
      this.asked = null;
      const mean = (from: number) => `rgb(${[0, 1, 2].map((c) => { let n = 0; for (let i = 0; i < wide; i++) n += px[(from + i) * 4 + c]; return Math.round(n / wide); }).join(" ")})`;
      this.onEdges?.(mean(wide), mean(0));
    } else if (--this.wait < 0) {
      this.wait = 30;
      const buffer = gl.createBuffer()!;
      gl.bindBuffer(gl.PIXEL_PACK_BUFFER, buffer);
      gl.bufferData(gl.PIXEL_PACK_BUFFER, w * 8, gl.STREAM_READ);
      gl.readPixels(0, 0, w, 1, gl.RGBA, gl.UNSIGNED_BYTE, 0);
      gl.readPixels(0, gl.drawingBufferHeight - 1, w, 1, gl.RGBA, gl.UNSIGNED_BYTE, w * 4);
      gl.bindBuffer(gl.PIXEL_PACK_BUFFER, null);
      this.asked = { sync: gl.fenceSync(gl.SYNC_GPU_COMMANDS_COMPLETE, 0)!, buffer, wide: w };
    }
  }
  /** Draws the scene as the water shows it: turned over at the surface, and cut off below it. */
  private reflect() {
    const { camera: c, twin, renderer: r } = this, W = this.place.ground.water * this.unit;
    twin.matrixWorldInverse.multiplyMatrices(c.matrixWorldInverse, new THREE.Matrix4().set(1, 0, 0, 0, 0, -1, 0, 2 * W, 0, 0, 1, 0, 0, 0, 0, 1));
    twin.matrixWorld.copy(twin.matrixWorldInverse).invert();
    twin.projectionMatrix.copy(c.projectionMatrix);
    const cut = new THREE.Plane(new THREE.Vector3(0, 1, 0), -W + this.unit * 0.004).applyMatrix4(twin.matrixWorldInverse), e = twin.projectionMatrix.elements;
    const v = new THREE.Vector4(cut.normal.x, cut.normal.y, cut.normal.z, cut.constant);
    v.multiplyScalar(2 / v.dot(new THREE.Vector4((Math.sign(v.x) + e[8]) / e[0], (Math.sign(v.y) + e[9]) / e[5], -1, (1 + e[10]) / e[14])));
    e[2] = v.x; e[6] = v.y; e[10] = v.z + 1; e[14] = v.w;
    twin.projectionMatrixInverse.copy(twin.projectionMatrix).invert();
    r.setRenderTarget(this.mirror);
    r.clear();
    const look = [this.u.uRight, this.u.uUp, this.u.uAhead].map((x) => x.value as THREE.Vector3), flip = () => look.forEach((x) => (x.y = -x.y));
    flip();
    this.pass(this.sky, this.mirror);
    flip();
    r.render(this.tree, twin);
    r.render(this.world, twin);
  }
  private pass(m: THREE.Material, to: THREE.WebGLRenderTarget | null) {
    this.quad.material = m as never;
    this.renderer.setRenderTarget(to);
    this.renderer.render(this.quadScene, this.camera);
  }
  dispose() {
    [...this.targets, ...this.panorama, this.shadow].forEach((t) => t.dispose());
    this.mirror?.dispose();
    this.kit.traverse((m) => m instanceof THREE.Mesh && (m.material as THREE.Material).dispose());
    this.bold.forEach((t) => t.dispose());
    this.stands.forEach((d) => d.tex?.dispose());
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
