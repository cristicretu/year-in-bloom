/** Draws an organism as a lit three-dimensional specimen. Growth runs on the GPU. */
import * as THREE from "three";
import { frameAt, girthAt, reachAt, touchesAt, upto, type Leaf, type Limb, type Organism } from "./organism";
import { embed, type Space } from "./space";
import type { Mode } from "./theme";

const TEX = 256;
const SPINES = 40;

const LOOK = {
  dark: { back: "#040506", glow: "#161c20", limb: "#d9cdb6", soft: "#8d3a24", pulse: "#ffb469", key: 0.85, fill: 0.2, rim: 0.6, bloom: 0.5 },
  light: { back: "#e9e7e0", glow: "#fbfaf7", limb: "#1b1a18", soft: "#5a2414", pulse: "#ff4a12", key: 1.55, fill: 0.62, rim: 0.4, bloom: 0.0 },
};

const COMMON = /* glsl */ `
precision highp float; precision highp sampler2D;
uniform float uTime, uSpeed, uFogNear, uFogFar, uKey, uFill, uRim, uDim;
uniform vec3 uBack, uPulse, uEye; uniform mat4 viewMatrix, projectionMatrix;
float wave(float t0, float d) {
  float x = uSpeed * (uTime - t0) - d;
  float on = step(0.0, x) * step(0.0, t0);
  return on * (exp(-x / (uSpeed * 0.10)) + 0.22 * exp(-x / (uSpeed * 0.34)));
}
vec3 light(vec3 n, vec3 v, vec3 base, float occ, float gloss, float thin) {
  vec3 k = normalize(vec3(0.55, 0.85, 0.5)), f = normalize(vec3(-0.7, 0.1, -0.45));
  float wrap = max(0.0, (dot(n, k) + 0.28) / 1.28);
  float back = max(0.0, (dot(-n, k) + 0.35) / 1.35) * thin;
  float sky = 0.5 + 0.5 * n.y;
  float fres = pow(1.0 - max(0.0, dot(n, v)), 3.2);
  vec3 h = normalize(k + v);
  float sharp = pow(max(0.0, dot(n, h)), 90.0) * gloss;
  float broad = pow(max(0.0, dot(n, h)), 14.0) * gloss * 0.18;
  vec3 warm = vec3(1.0, 0.95, 0.87), cool = vec3(0.72, 0.82, 1.0);
  vec3 c = base * (warm * wrap * uKey + cool * (sky * 0.75 + max(0.0, dot(n, f)) * 0.6) * uFill);
  c += base * sqrt(base) * back * uKey * 0.9;
  c *= mix(1.0, 0.24, occ);
  c += (warm * (sharp + broad) + cool * fres * uRim * 0.55) * mix(1.0, 0.45, occ);
  return c;
}
vec3 fog(vec3 c, float z) { return mix(c, uBack, smoothstep(uFogNear, uFogFar, z) * 0.86); }
`;

const LIMB_VERT = /* glsl */ `
${COMMON}
uniform sampler2D uLimbs;
in vec3 aCenter; in vec3 aSide; in vec4 aData; in float aRing; in float aOcc; in vec3 aTan;
out vec3 vN, vW; out float vZ, vAng, vOcc, vGlow, vDead, vR, vTurn, vFocus;
void main() {
  int id = int(aData.x);
  vec4 a = texelFetch(uLimbs, ivec2(id % ${TEX}, (id / ${TEX}) * 4), 0);
  vec4 p = texelFetch(uLimbs, ivec2(id % ${TEX}, (id / ${TEX}) * 4 + 1), 0);
  vec4 e = texelFetch(uLimbs, ivec2(id % ${TEX}, (id / ${TEX}) * 4 + 2), 0);
  vec4 far = texelFetch(uLimbs, ivec2(id % ${TEX}, (id / ${TEX}) * 4 + 3), 0);
  float s = aData.y, reach = a.x;
  float point = step(0.001, reach) * sqrt(clamp((reach - s + 0.02) / (a.w + 0.02), 0.0, 1.0)); // a.w: how much of the tip still tapers
  float own = max(0.3, a.y * aData.z);
  // Leave the parent at the parent's width, then settle to our own; the foot is rounded.
  float r = mix(min(e.x, own * 1.25), own, smoothstep(0.0, max(4.0, e.x * 3.0), s)) * point * (1.0 - 0.55 * a.z);
  float foot = clamp(aData.w / max(r, 0.01), 0.0, 1.0);
  r *= sqrt(1.0 - (1.0 - foot) * (1.0 - foot)); vFocus = step(0.001, e.y) * (1.0 - smoothstep(e.y, e.y + 1.0 + r, s));
  // Ribs: the limb is a bundle of vessels, not a pipe.
  float deep = 0.17 * smoothstep(0.5, 2.6, r), turn = aRing * 5.0 + s * 0.085;
  float ribs = 1.0 - deep + deep * abs(cos(turn * 0.5)) * 2.0;
  vec3 w = aCenter + aSide * r * ribs;
  // Tilt the normal by the slope of the rib so each strand catches its own light.
  float slope = -deep * 5.0 * sin(turn * 0.5) * sign(cos(turn * 0.5));
  vN = normalize(aSide * ribs - aTan * slope); vTurn = turn; vW = w; vAng = aRing; vOcc = aOcc; vDead = a.z; vR = r;
  float d = aData.w;
  // Light leaves the limb at the last fork the commit used.
  vec4 g = vec4(wave(p.x, d), wave(p.y, d), wave(p.z, d), wave(p.w, d)) * (1.0 - smoothstep(far, far + 1.0 + r, vec4(s)));
  vGlow = max(max(g.x, g.y), max(g.z, g.w));
  vec4 q = viewMatrix * vec4(w, 1.0); vZ = -q.z;
  gl_Position = projectionMatrix * q;
}`;
const LIMB_FRAG = /* glsl */ `
${COMMON}
uniform vec3 uLimb;
in vec3 vN, vW; in float vZ, vAng, vOcc, vGlow, vDead, vR, vTurn, vFocus; out vec4 o;
void main() {
  vec3 v = normalize(uEye - vW), n = normalize(vN);
  float big = smoothstep(0.6, 2.6, vR);
  float seam = pow(1.0 - abs(cos(vTurn * 0.5)), 3.0) * big;
  float grain = (0.5 + 0.5 * cos(vTurn * 6.0)) * big;
  vec3 base = uLimb * (1.0 - 0.72 * seam - 0.16 * grain);
  vec3 c = light(n, v, base, vOcc, 0.75 * (1.0 - vDead), 0.12);
  float core = pow(max(0.0, dot(n, v)), 1.6);
  c += uPulse * vGlow * (0.25 + 1.5 * core) * (1.0 - 0.6 * seam);
  c = fog(c, vZ);
  c = mix(c, uBack, max(vDead * 0.74, uDim * (1.0 - vFocus)));
  o = vec4(c, vZ);
}`;

const STEM_VERT = /* glsl */ `
${COMMON}
in vec3 position; in vec3 iBase, iCtrl, iTip, iColor; in vec4 iLife; in float iOcc, iFocus;
out vec3 vN, vW, vC; out float vZ, vOcc, vGlow, vDead, vFocus;
void main() {
  float g = 1.0 - pow(1.0 - clamp((uTime - iLife.x) / 1.05, 0.0, 1.0), 3.0);
  float u = position.y * g;
  vec3 p = mix(mix(iBase, iCtrl, u), mix(iCtrl, iTip, u), u);
  vec3 t = normalize(mix(iCtrl - iBase, iTip - iCtrl, u) + 1e-5);
  vec3 a = normalize(cross(t, abs(t.y) < 0.9 ? vec3(0, 1, 0) : vec3(1, 0, 0))), b = cross(t, a);
  vDead = clamp((uTime - iLife.y) / 1.4, 0.0, 1.0);
  float r = mix(0.32, 0.13, position.y) * step(0.001, g) * (1.0 - 0.5 * vDead);
  vN = a * position.x + b * position.z;
  vW = p + vN * r; vFocus = iFocus; vC = iColor; vOcc = iOcc;
  vGlow = wave(iLife.z, iLife.w - (1.0 - position.y) * distance(iBase, iTip));
  vec4 q = viewMatrix * vec4(vW, 1.0); vZ = -q.z;
  gl_Position = projectionMatrix * q;
}`;
const STEM_FRAG = /* glsl */ `
${COMMON}
uniform vec3 uLimb;
in vec3 vN, vW, vC; in float vZ, vOcc, vGlow, vDead, vFocus; out vec4 o;
void main() {
  vec3 v = normalize(uEye - vW);
  vec3 c = light(normalize(vN), v, mix(uLimb, vC, 0.5), vOcc, 0.3, 0.4) + uPulse * vGlow * 2.0;
  c = mix(fog(c, vZ), uBack, max(vDead * 0.82, uDim * (1.0 - vFocus)));
  o = vec4(c, vZ);
}`;

/** Bulbs, rings and spined shells share one shader; spines carry an index to appear one per commit. */
const TIP_VERT = /* glsl */ `
${COMMON}
in vec3 position, normal; in float aSpine;
in vec3 iTip, iDir, iColor, iShape; in vec4 iLife; in float iOcc, iTouch, iFocus;
out vec3 vN, vW, vC, vL; out float vZ, vOcc, vGlow, vDead, vSpine, vFocus;
void main() {
  float age = clamp((uTime - iLife.x - 0.5) / 0.8, 0.0, 1.0);
  float g = 1.0 - pow(1.0 - age, 3.0);
  vDead = clamp((uTime - iLife.y) / 1.4, 0.0, 1.0);
  vec3 d = normalize(iDir), a = normalize(cross(d, abs(d.y) < 0.9 ? vec3(0, 1, 0) : vec3(1, 0, 0))), b = cross(a, d);
  mat3 m = mat3(a, d, b);
  float hit = uTime - iLife.z - iLife.w / uSpeed;
  float kick = step(0.0, iLife.z) * step(0.0, hit) * exp(-hit * 3.2);
  float size = iShape.x + 0.42 * log2(1.0 + iTouch);
  float show = aSpine < 0.0 ? 1.0 : step(aSpine, iTouch - 0.5);
  vec3 q = position * vec3(iShape.y, iShape.z, iShape.y);
  float spine = step(0.0, aSpine);
  q = mix(q, position, spine) * mix(1.0, show, spine);
  vW = iTip + m * q * size * g * (1.0 + 0.35 * kick) * (1.0 - 0.45 * vDead);
  vN = m * normalize(normal / mix(vec3(iShape.y, iShape.z, iShape.y), vec3(1.0), spine));
  vC = iColor; vOcc = iOcc; vGlow = kick; vSpine = spine; vFocus = iFocus; vL = position;
  vec4 e = viewMatrix * vec4(vW, 1.0); vZ = -e.z;
  gl_Position = projectionMatrix * e;
}`;
const TIP_FRAG = /* glsl */ `
${COMMON}
in vec3 vN, vW, vC, vL; in float vZ, vOcc, vGlow, vDead, vSpine, vFocus; out vec4 o;
void main() {
  vec3 v = normalize(uEye - vW), n = normalize(vN);
  float edge = pow(1.0 - max(0.0, dot(n, v)), 1.8);
  // Blown glass: saturated where the wall is thick, pale where light passes.
  vec3 base = vC * mix(0.42, 1.25, edge);
  vec3 c = light(n, v, base, vOcc * 0.6, 1.6, 1.0);
  // Light gathered on the far wall.
  vec3 k = normalize(vec3(0.55, 0.85, 0.5));
  c += vC * vC * 1.3 * pow(max(0.0, dot(n, normalize(v * 0.4 - k))), 2.0) * uKey;
  c += uPulse * vGlow * (0.35 + 1.2 * edge);
  c = mix(fog(c, vZ), uBack, max(vDead * 0.86, uDim * (1.0 - vFocus)));
  o = vec4(c, vZ);
}`;

const QUAD_VERT = /* glsl */ `in vec3 position; out vec2 vUv; void main() { vUv = position.xy * 0.5 + 0.5; gl_Position = vec4(position.xy, 0.0, 1.0); }`;
/** Lens: a golden-spiral gather. Only samples whose own blur reaches this pixel count, so edges stay crisp. */
const LENS_FRAG = /* glsl */ `
precision highp float; precision highp sampler2D;
uniform sampler2D uImage; uniform vec2 uPixel; uniform float uFocus, uRange, uMax; in vec2 vUv; out vec4 o;
float coc(float z) { return clamp((abs(z - uFocus) - uRange * 0.32) / uRange, 0.0, 1.0) * uMax; }
void main() {
  vec4 c = texture(uImage, vUv);
  float mine = coc(c.a);
  vec3 sum = c.rgb; float w = 1.0;
  for (int i = 1; i < 44; i++) {
    float r = sqrt(float(i) / 44.0) * uMax, a = float(i) * 2.39996;
    vec4 s = texture(uImage, vUv + vec2(cos(a), sin(a)) * r * uPixel);
    float his = coc(s.a);
    if (s.a > c.a) his = min(his, mine * 1.5);
    float k = smoothstep(r - 1.0, r + 1.0, his);
    k *= 1.0 + dot(s.rgb, vec3(0.6));
    sum += s.rgb * k; w += k;
  }
  o = vec4(sum / w, c.a);
}`;
const GLOW_FRAG = /* glsl */ `
precision highp float; precision highp sampler2D;
uniform sampler2D uImage; uniform vec2 uStep; uniform float uCut; in vec2 vUv; out vec4 o;
void main() {
  vec3 sum = vec3(0.0); float w = 0.0;
  for (int i = -9; i <= 9; i++) {
    float k = exp(-float(i * i) / 32.0);
    vec3 s = texture(uImage, vUv + uStep * float(i)).rgb;
    float top = max(s.r, max(s.g, s.b));
    sum += s * max(0.0, top - uCut) / max(top, 1e-4) * k; // cut by brightness, keep the hue
    w += k;
  }
  o = vec4(sum / w, 1.0);
}`;
const FINAL_FRAG = /* glsl */ `
precision highp float; precision highp sampler2D;
uniform sampler2D uImage, uGlow; uniform float uBloom, uFilm; in vec2 vUv; out vec4 o;
void main() {
  vec3 c = texture(uImage, vUv).rgb + texture(uGlow, vUv).rgb * uBloom;
  c = mix(c, clamp((c * (2.51 * c + 0.03)) / (c * (2.43 * c + 0.59) + 0.14), 0.0, 1.0), uFilm);
  c = pow(clamp(c, 0.0, 1.0), vec3(1.0 / 2.2));
  float n = fract(sin(dot(gl_FragCoord.xy, vec2(12.9898, 78.233))) * 43758.5453);
  o = vec4(c + (n - 0.5) / 255.0, 1.0);
}`;
const BACK_FRAG = /* glsl */ `
precision highp float; uniform vec3 uBack, uHalo; uniform float uAspect, uFocus; in vec2 vUv; out vec4 o;
void main() {
  vec2 p = (vUv - vec2(0.5, 0.54)) * vec2(uAspect, 1.0);
  o = vec4(mix(uBack, uHalo, exp(-dot(p, p) * 3.0)), uFocus);
}`;

export interface Camera { yaw: number; pitch: number; zoom: number; panX: number; panY: number }
export const homeCamera = (): Camera => ({ yaw: 0.5, pitch: 0.1, zoom: 1, panX: 0, panY: 0 });

const raw = (vertexShader: string, fragmentShader: string, uniforms: Record<string, THREE.IUniform>, extra: Partial<THREE.ShaderMaterialParameters> = {}) =>
  new THREE.RawShaderMaterial({ glslVersion: THREE.GLSL3, vertexShader, fragmentShader, uniforms, ...extra });

export type Target = { leaf: Leaf; limb?: undefined } | { limb: Limb; leaf?: undefined };

export class Sculpture {
  readonly renderer: THREE.WebGLRenderer;
  readonly camera = new THREE.PerspectiveCamera(30, 1, 1, 20000);
  private scene = new THREE.Scene();
  private quad = new THREE.Mesh(new THREE.PlaneGeometry(2, 2));
  private quadScene = new THREE.Scene();
  private u: Record<string, THREE.IUniform> = {
    uTime: { value: 0 }, uSpeed: { value: 1 }, uFogNear: { value: 0 }, uFogFar: { value: 1 }, uKey: { value: 1 }, uFill: { value: 1 },
    uRim: { value: 1 }, uDim: { value: 0 }, uBack: { value: new THREE.Color() }, uPulse: { value: new THREE.Color() },
    uEye: { value: new THREE.Vector3() }, uLimb: { value: new THREE.Color() }, uLimbs: { value: null },
  };
  private back = raw(QUAD_VERT, BACK_FRAG, { uBack: this.u.uBack, uHalo: { value: new THREE.Color() }, uAspect: { value: 1 }, uFocus: { value: 1 } }, { depthTest: false, depthWrite: false });
  private lens = raw(QUAD_VERT, LENS_FRAG, { uImage: { value: null }, uPixel: { value: new THREE.Vector2() }, uFocus: { value: 1 }, uRange: { value: 1 }, uMax: { value: 10 } });
  private glow = raw(QUAD_VERT, GLOW_FRAG, { uImage: { value: null }, uStep: { value: new THREE.Vector2() }, uCut: { value: 0.9 } });
  private final = raw(QUAD_VERT, FINAL_FRAG, { uImage: { value: null }, uGlow: { value: null }, uBloom: { value: 0 }, uFilm: { value: 1 } });
  private targets: THREE.WebGLRenderTarget[] = [];
  private o: Organism | null = null;
  space: Space | null = null;
  private mode: Mode = "dark";
  private data = new Float32Array(0);
  private limbTex: THREE.DataTexture | null = null;
  private life: { attr: THREE.InstancedBufferAttribute; leaves: Leaf[] }[] = [];
  private touch: { attr: THREE.InstancedBufferAttribute; leaves: Leaf[] }[] = [];
  private frame = -1;
  private spheres = new Float32Array(0);

  constructor(canvas: HTMLCanvasElement) {
    this.renderer = new THREE.WebGLRenderer({ canvas, antialias: false, alpha: false, powerPreference: "high-performance", preserveDrawingBuffer: true });
    this.renderer.autoClear = false;
    this.quad.frustumCulled = false;
    this.quadScene.add(this.quad);
    this.setMode("dark");
  }

  setMode(mode: Mode) {
    this.mode = mode;
    const l = LOOK[mode];
    this.u.uBack.value.set(l.back);
    this.back.uniforms.uHalo.value.set(l.glow);
    this.u.uLimb.value.set(l.limb);
    this.u.uPulse.value.set(l.pulse);
    this.u.uKey.value = l.key;
    this.u.uFill.value = l.fill;
    this.u.uRim.value = l.rim;
    this.final.uniforms.uBloom.value = l.bloom;
    this.final.uniforms.uFilm.value = mode === "dark" ? 1 : 0;
    if (this.o) this.paint();
  }

  setSize(w: number, h: number) {
    this.renderer.setPixelRatio(1);
    this.renderer.setSize(w, h, false);
    this.targets.forEach((t) => t.dispose());
    const make = (tw: number, th: number, samples = 0, depth = false) =>
      new THREE.WebGLRenderTarget(tw, th, { type: THREE.HalfFloatType, samples, depthBuffer: depth, minFilter: THREE.LinearFilter, magFilter: THREE.LinearFilter });
    const q = 4;
    this.targets = [make(w, h, 4, true), make(w, h), make(Math.ceil(w / q), Math.ceil(h / q)), make(Math.ceil(w / q), Math.ceil(h / q))];
    this.camera.aspect = w / h;
    this.back.uniforms.uAspect.value = w / h;
  }

  show(o: Organism) {
    this.scene.traverse((m) => m instanceof THREE.Mesh && (m.geometry.dispose(), (m.material as THREE.Material).dispose()));
    this.scene.clear();
    this.o = o;
    this.frame = -1;
    this.life = [];
    this.touch = [];
    const space = (this.space = embed(o));
    this.u.uSpeed.value = space.longest / 0.95;
    this.girth = Math.min(0.82, (space.radius * 0.027) / o.girth);
    this.lit = new Map();
    this.focusAttrs = [];
    this.buildLimbs(o, space);
    this.buildLeaves(o, space);
    this.buildSpheres(o, space);
    this.paint();
  }

  private buildLimbs(o: Organism, space: Space) {
    const list = [...space.limbs];
    let verts = 0, tris = 0;
    const ringOf = (l: Limb) => (l.weight / o.totalFlow > 0.02 ? 40 : l.weight / o.totalFlow > 0.002 ? 15 : 6);
    for (const [l, p] of list) {
      verts += p.n * (ringOf(l) + 1);
      tris += (p.n - 1) * ringOf(l) * 2;
    }
    const center = new Float32Array(verts * 3), side = new Float32Array(verts * 3), data = new Float32Array(verts * 4);
    const tan = new Float32Array(verts * 3);
    const ring = new Float32Array(verts), occ = new Float32Array(verts), index = new Uint32Array(tris * 3);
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
        const taper = l.taper[Math.min(l.taper.length - 1, Math.round(u * (l.taper.length - 1)))];
        const x = p.p[i * 3], y = p.p[i * 3 + 1], z = p.p[i * 3 + 2];
        const shade = space.crowd(x, y, z);
        for (let j = 0; j <= m; j++) {
          const a = (j / m) * Math.PI * 2;
          const c = Math.cos(a), s = Math.sin(a);
          center.set([x, y, z], v * 3);
          side.set([N.x * c + B.x * s, N.y * c + B.y * s, N.z * c + B.z * s], v * 3);
          tan.set([B.x * c - N.x * s, B.y * c - N.y * s, B.z * c - N.z * s], v * 3);
          data.set([l.id, u * l.length, taper, p.d[i]], v * 4);
          ring[v] = a;
          occ[v] = shade * 0.85;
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
    g.setAttribute("aOcc", new THREE.BufferAttribute(occ, 1));
    g.setIndex(new THREE.BufferAttribute(index, 1));
    const rows = Math.ceil(o.limbs.length / TEX) * 4;
    this.data = new Float32Array(TEX * rows * 4);
    this.limbTex?.dispose();
    this.limbTex = new THREE.DataTexture(this.data, TEX, rows, THREE.RGBAFormat, THREE.FloatType);
    this.u.uLimbs.value = this.limbTex;
    this.add(g, raw(LIMB_VERT, LIMB_FRAG, this.u, { side: THREE.DoubleSide }));
  }

  private add(g: THREE.BufferGeometry, m: THREE.Material) {
    const mesh = new THREE.Mesh(g, m);
    mesh.frustumCulled = false;
    this.scene.add(mesh);
  }

  private buildLeaves(o: Organism, space: Space) {
    const instanced = (base: THREE.BufferGeometry, leaves: Leaf[], attrs: Record<string, [number, (l: Leaf) => number[]]>) => {
      const g = new THREE.InstancedBufferGeometry();
      g.index = base.index;
      for (const name in base.attributes) g.setAttribute(name, base.attributes[name]);
      g.instanceCount = leaves.length;
      const out: Record<string, THREE.InstancedBufferAttribute> = {};
      for (const [name, [size, get]] of Object.entries(attrs)) {
        const arr = new Float32Array(leaves.length * size);
        leaves.forEach((l, i) => arr.set(get(l), i * size));
        g.setAttribute(name, (out[name] = new THREE.InstancedBufferAttribute(arr, size)));
      }
      return { g, out };
    };
    const at = (l: Leaf) => space.leaves.get(l)!;
    const life = (l: Leaf): number[] => [l.start, Number.isFinite(l.deathTime) ? l.deathTime : 1e6, -1, at(l).dist];
    const occ = (l: Leaf) => [space.crowd(at(l).tip.x, at(l).tip.y, at(l).tip.z)];

    const stem = new THREE.CylinderGeometry(1, 1, 1, 5, 9, true).translate(0, 0.5, 0);
    const stems = instanced(stem, o.leaves, {
      iBase: [3, (l) => at(l).base.toArray()], iCtrl: [3, (l) => at(l).ctrl.toArray()], iTip: [3, (l) => at(l).tip.toArray()],
      iColor: [3, () => [0, 0, 0]], iLife: [4, life], iOcc: [1, occ], iFocus: [1, () => [0]],
    });
    this.focusAttrs.push({ attr: stems.out.iFocus, leaves: o.leaves });
    this.add(stems.g, raw(STEM_VERT, STEM_FRAG, this.u, { side: THREE.DoubleSide }));
    this.life.push({ attr: stems.out.iLife, leaves: o.leaves });
    this.colors = [{ attr: stems.out.iColor, leaves: o.leaves }];

    const last = (l: Leaf) => l.touchCount[l.touchCount.length - 1];
    const plain = (g: THREE.BufferGeometry) => {
      g.setAttribute("aSpine", new THREE.BufferAttribute(new Float32Array(g.attributes.position.count).fill(-1), 1));
      return g;
    };
    const shell = o.leaves.filter((l) => last(l) >= 5);
    const ring = o.leaves.filter((l) => last(l) < 5 && l.lang.form === "ring");
    const bulb = o.leaves.filter((l) => last(l) < 5 && l.lang.form !== "ring");
    const detail = o.leaves.length > 2000 ? 1 : 3;
    const sets: [THREE.BufferGeometry, Leaf[]][] = [
      [plain(new THREE.IcosahedronGeometry(1, detail)), bulb],
      [plain(new THREE.TorusGeometry(0.95, 0.26, 8, 22).rotateX(Math.PI / 2)), ring],
      [radiolarian(detail), shell],
    ];
    for (const [geometry, leaves] of sets) {
      if (!leaves.length) continue;
      const { g, out } = instanced(geometry, leaves, {
        iTip: [3, (l) => at(l).tip.toArray()], iDir: [3, (l) => at(l).tip.clone().sub(at(l).ctrl).normalize().toArray()],
        iColor: [3, () => [0, 0, 0]], iLife: [4, life], iOcc: [1, occ], iTouch: [1, () => [1]], iFocus: [1, () => [0]],
        iShape: [3, (l) => (l.lang.form === "seed" ? [0.72, 0.62, 1.7] : l.lang.form === "dot" ? [0.55, 1, 1] : [l.touchCount[l.touchCount.length - 1] >= 5 ? 1.25 : 0.8, 1, 1.12])],
      });
      this.add(g, raw(TIP_VERT, TIP_FRAG, this.u));
      this.life.push({ attr: out.iLife, leaves });
      this.focusAttrs.push({ attr: out.iFocus, leaves });
      this.touch.push({ attr: out.iTouch, leaves });
      this.colors.push({ attr: out.iColor, leaves });
    }
  }
  private girth = 1;
  /** Focused limbs, and how far along each the light goes. */
  private lit = new Map<Limb, number>();
  private focusAttrs: { attr: THREE.InstancedBufferAttribute; leaves: Leaf[] }[] = [];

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
    for (let l = target.leaf ? target.leaf.limb : target.limb.parent; l; slot = l.slot, l = l.parent) this.lit.set(l, Math.max(slot, 0.01));
    for (const { attr, leaves } of this.focusAttrs) {
      leaves.forEach((l, i) => attr.setX(i, chosen.has(l) ? 1 : 0));
      attr.needsUpdate = true;
    }
  }
  setDim(v: number) { this.u.uDim.value = v; }

  /** Nearest grown file, or failing that directory, to a point given in 0..1 of the frame. */
  pick(x: number, y: number, t: number, reach: number): Target | null {
    const o = this.o, space = this.space;
    if (!o || !space) return null;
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
    for (const [leaf, p] of space.leaves) if (t > leaf.start + 0.5 && test(p.tip.x, p.tip.y, p.tip.z, 0)) best = { leaf };
    if (best) return best;
    for (const [limb, p] of space.limbs) {
      if (limb.twig || t < limb.start) continue;
      const grown = (reachAt(limb, t, o.speed) / limb.length) * (p.n - 1);
      for (let i = 0; i <= grown; i++) if (test(p.p[i * 3], p.p[i * 3 + 1], p.p[i * 3 + 2], reach * 0.2)) best = { limb };
    }
    return best;
  }
  private colors: { attr: THREE.InstancedBufferAttribute; leaves: Leaf[] }[] = [];

  private paint() {
    const c = new THREE.Color();
    for (const { attr, leaves } of this.colors) {
      leaves.forEach((l, i) => attr.setXYZ(i, ...(c.set(this.mode === "light" ? l.lang.light : l.lang.dark).offsetHSL(0, this.mode === "light" ? 0.08 : 0.16, this.mode === "light" ? 0 : -0.1).toArray() as [number, number, number])));
      attr.needsUpdate = true;
    }
  }

  /** Bounding spheres of everything grown so far, for the camera pull-back. */
  private buildSpheres(o: Organism, space: Space) {
    const n = 200;
    const raw = new Float32Array(n * 5);
    const items = o.leaves.map((l) => ({ t: l.start, p: space.leaves.get(l)!.tip }));
    for (const [l, p] of space.limbs) for (let i = 0; i < p.n; i += 3) items.push({ t: l.start, p: new THREE.Vector3().fromArray(p.p, i * 3) });
    items.sort((a, b) => a.t - b.t);
    const lo = new THREE.Vector3(-6, -6, -6), hi = new THREE.Vector3(6, 6, 6);
    let k = 0;
    for (let i = 0; i < n; i++) {
      const t = (i / (n - 1)) * o.duration + 0.6;
      for (; k < items.length && items[k].t <= t; k++) { lo.min(items[k].p); hi.max(items[k].p); }
      raw.set([(lo.x + hi.x) / 2, (lo.y + hi.y) / 2, (lo.z + hi.z) / 2, Math.max(14, (hi.y - lo.y) / 2), Math.max(14, Math.hypot(hi.x - lo.x, hi.z - lo.z) * 0.45)], i * 5);
    }
    this.spheres = new Float32Array(raw.length);
    for (let i = 0; i < n; i++) for (let c = 0; c < 5; c++) {
      let s = 0;
      for (let d = -9; d <= 9; d++) s += raw[Math.max(0, Math.min(n - 1, i + d)) * 5 + c];
      this.spheres[i * 5 + c] = s / 19;
    }
  }

  private sphereAt(t: number) {
    const n = this.spheres.length / 5;
    const f = Math.max(0, Math.min(1, t / this.o!.duration)) * (n - 1);
    const i = Math.min(n - 2, Math.floor(f));
    return [0, 1, 2, 3, 4].map((c) => this.spheres[i * 5 + c] + (this.spheres[i * 5 + 5 + c] - this.spheres[i * 5 + c]) * (f - i));
  }

  /** `inset` keeps the specimen clear of text: fractions of the frame, top and bottom. */
  aim(t: number, cam: Camera, inset = { top: 0.06, bottom: 0.1 }) {
    const [x, y, z, tall, wide] = this.sphereAt(t);
    const r = Math.max(tall, wide);
    const c = this.camera;
    const room = 1 - inset.top - inset.bottom;
    const half = Math.tan((c.fov * Math.PI) / 360);
    const dist = (Math.max(tall / room, wide / (c.aspect * 0.94)) * 1.07) / half / cam.zoom;
    const target = new THREE.Vector3(x, y, z);
    const dir = new THREE.Vector3(Math.sin(cam.yaw) * Math.cos(cam.pitch), Math.sin(cam.pitch), Math.cos(cam.yaw) * Math.cos(cam.pitch));
    c.position.copy(target).addScaledVector(dir, dist);
    c.up.set(0, 1, 0);
    c.lookAt(target);
    c.updateMatrixWorld();
    const right = new THREE.Vector3().setFromMatrixColumn(c.matrixWorld, 0), up = new THREE.Vector3().setFromMatrixColumn(c.matrixWorld, 1);
    const unit = 2 * half * dist;
    c.position.addScaledVector(right, -cam.panX * unit).addScaledVector(up, (cam.panY + (inset.top - inset.bottom) / 2) * unit);
    c.near = Math.max(0.5, dist * 0.02);
    c.far = dist * 12;
    c.updateMatrixWorld();
    c.updateProjectionMatrix();
    this.u.uEye.value.copy(c.position);
    this.u.uFogNear.value = dist + r * 0.05;
    this.u.uFogFar.value = dist + r * 2.6;
    this.lens.uniforms.uFocus.value = Math.max(dist * 0.9, dist - r * 0.45);
    this.back.uniforms.uFocus.value = this.lens.uniforms.uFocus.value;
    this.lens.uniforms.uRange.value = r * 1.35;
  }

  render(t: number) {
    const o = this.o;
    if (!o) return;
    this.u.uTime.value = t;
    for (const l of o.paint) {
      const a = ((l.id % TEX) + Math.floor(l.id / TEX) * 4 * TEX) * 4;
      const reach = t <= l.start ? 0 : reachAt(l, t, o.speed);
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
      this.data[a] = reach;
      this.data[a + 1] = girthAt(o, l, t) * this.girth;
      this.data[a + 2] = Math.max(0, Math.min(1, (t - l.deathTime) / 1.6));
      this.data[a + 3] = tip;
      const b = a + TEX * 4;
      const j = upto(l.flowT, t);
      for (let q = 0; q < 4; q++) this.data[b + q] = j - q >= 0 && l.flowT[j - q] > 0 ? l.flowT[j - q] : -1;
      const e = a + TEX * 12;
      for (let q = 0; q < 4; q++) this.data[e + q] = l.flowS[j - q] ?? 0;
    }
    for (const l of o.paint) {
      const a = ((l.id % TEX) + Math.floor(l.id / TEX) * 4 * TEX) * 4;
      const up = l.parent!;
      const at = Math.round((l.slot / up.length) * (up.taper.length - 1));
      const c = a + 2 * TEX * 4;
      this.data[c] = up.parent ? girthAt(o, up, t) * this.girth * up.taper[Math.max(0, Math.min(up.taper.length - 1, at))] : 1e3;
      this.data[c + 1] = this.lit.get(l) ?? 0;
    }
    this.limbTex!.needsUpdate = true;
    const f = frameAt(o, t);
    if (f !== this.frame) {
      this.frame = f;
      for (const { attr, leaves } of this.life) {
        leaves.forEach((l, i) => {
          const k = upto(l.touchFrames, f);
          attr.setZ(i, k > 0 ? o.frameTime[l.touchFrames[k]] : -1);
        });
        attr.needsUpdate = true;
      }
      for (const { attr, leaves } of this.touch) {
        leaves.forEach((l, i) => attr.setX(i, touchesAt(l, f)));
        attr.needsUpdate = true;
      }
    }
    const r = this.renderer;
    const [main, sharp, g1, g2] = this.targets;
    r.setRenderTarget(main);
    r.clear();
    this.pass(this.back, main);
    r.render(this.scene, this.camera);
    this.lens.uniforms.uImage.value = main.texture;
    this.lens.uniforms.uPixel.value.set(1 / main.width, 1 / main.height);
    this.lens.uniforms.uMax.value = main.height * 0.0085;
    this.pass(this.lens, sharp);
    this.glow.uniforms.uImage.value = sharp.texture;
    this.glow.uniforms.uCut.value = 0.8;
    this.glow.uniforms.uStep.value.set(1 / g1.width, 0);
    this.pass(this.glow, g1);
    this.glow.uniforms.uImage.value = g1.texture;
    this.glow.uniforms.uCut.value = 0;
    this.glow.uniforms.uStep.value.set(0, 1 / g1.height);
    this.pass(this.glow, g2);
    this.final.uniforms.uImage.value = sharp.texture;
    this.final.uniforms.uGlow.value = g2.texture;
    this.pass(this.final, null);
  }
  private pass(m: THREE.Material, to: THREE.WebGLRenderTarget | null) {
    this.quad.material = m as never;
    this.renderer.setRenderTarget(to);
    this.renderer.render(this.quadScene, this.camera);
  }
  dispose() {
    this.targets.forEach((t) => t.dispose());
    this.renderer.dispose();
  }
}

/** A glass core with forty spines on a Fibonacci sphere, each ending in a bead. */
function radiolarian(detail: number) {
  const pos: number[] = [], nor: number[] = [], spine: number[] = [];
  const push = (g: THREE.BufferGeometry, id: number) => {
    const f = g.index ? g.toNonIndexed() : g;
    pos.push(...(f.attributes.position.array as Float32Array));
    nor.push(...(f.attributes.normal.array as Float32Array));
    for (let i = 0; i < f.attributes.position.count; i++) spine.push(id);
  };
  push(new THREE.IcosahedronGeometry(0.62, detail), -1);
  const up = new THREE.Vector3(0, 1, 0);
  for (let i = 0; i < SPINES; i++) {
    const y = 1 - (2 * (i + 0.5)) / SPINES;
    const a = i * Math.PI * (3 - Math.sqrt(5));
    const d = new THREE.Vector3(Math.cos(a) * Math.sqrt(1 - y * y), y, Math.sin(a) * Math.sqrt(1 - y * y));
    const q = new THREE.Quaternion().setFromUnitVectors(up, d);
    const far = 1.7 + 0.35 * ((i * 7) % 3 === 0 ? 1 : 0);
    push(new THREE.CylinderGeometry(0.02, 0.06, far - 0.55, 4, 1, true).translate(0, 0.55 + (far - 0.55) / 2, 0).applyQuaternion(q), i);
    push(new THREE.IcosahedronGeometry(0.085, detail > 1 ? 1 : 0).translate(d.x * far, d.y * far, d.z * far), i);
  }
  // Twelve commits earn the silica lattice.
  const edges = new THREE.EdgesGeometry(new THREE.IcosahedronGeometry(1.08, 1), 1).attributes.position;
  for (let i = 0; i < edges.count; i += 2) {
    const a = new THREE.Vector3().fromBufferAttribute(edges, i), b = new THREE.Vector3().fromBufferAttribute(edges, i + 1);
    const q = new THREE.Quaternion().setFromUnitVectors(up, b.clone().sub(a).normalize());
    const mid = a.clone().add(b).multiplyScalar(0.5);
    push(new THREE.CylinderGeometry(0.034, 0.034, a.distanceTo(b), 4, 1, true).applyQuaternion(q).translate(mid.x, mid.y, mid.z), 12);
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute("position", new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute("normal", new THREE.Float32BufferAttribute(nor, 3));
  g.setAttribute("aSpine", new THREE.Float32BufferAttribute(spine, 1));
  return g;
}
