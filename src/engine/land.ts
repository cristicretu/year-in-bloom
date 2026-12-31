/** The land, once for the processor and once for the graphics card. Both must agree. */
import type { Terrain } from "./place";

const step = (a: number, b: number, x: number) => {
  const t = Math.max(0, Math.min(1, (x - a) / (b - a)));
  return t * t * (3 - 2 * t);
};
/** Peaks a place can have. The graphics card always gets this many. */
export const PEAKS = 6;
/** Ground height. `s` is one unit of scenery: the hilltop is about that wide. */
export function land(x: number, z: number, s: number, g: Terrain) {
  const u = x / s, v = z / s, r = Math.hypot(u, v), { hill, tilt } = g, cs = Math.cos(hill.turn), sn = Math.sin(hill.turn);
  const p = (cs * u + sn * v) / hill.long, q = (cs * v - sn * u) / hill.wide;
  const roll = 0.16 * Math.sin(u * 1.1 + g.a) * Math.cos(v * 0.9 - g.b) + 0.12 * Math.sin(u * 0.43 - v * 0.61 + g.a + g.b);
  let h = hill.tall * (Math.exp(-(p * p + q * q) * 0.22) - 1) + step(0.9, 4, r) * roll * g.amp * (1 + 0.16 * Math.min(r, 12));
  for (const [X, Z, H, W] of g.peaks) h += H * Math.exp(-((u - X) ** 2 + (v - Z) ** 2) / (W * W));
  h -= tilt.drop * step(1, 5.5, u * tilt.x + v * tilt.z);
  if (g.step) {
    const f = h / g.step, n = Math.floor(f);
    h += (g.step * (n + step(0.55, 1, f - n)) - h) * step(0.8, 1.7, r);
  }
  return s * (h + 0.012 * Math.sin(u * 5.1) * Math.sin(v * 4.3) + 0.4 * Math.exp(-((u - g.home.x) ** 2 + (v - g.home.z) ** 2) * 1.6));
}
/** True where it is dry enough to stand. */
export const dry = (x: number, z: number, s: number, g: Terrain, by = 0.03) => land(x, z, s, g) > (g.water + by) * s;
/** The ground, or the water over it. */
export const floor = (x: number, z: number, s: number, g: Terrain) => Math.max(land(x, z, s, g), g.water * s);
/** Distance from the path between tree and cottage. */
export function pathAt(x: number, z: number, s: number, { home }: Terrain) {
  const u = x / s, v = z / s, d2 = home.x * home.x + home.z * home.z;
  const k = Math.max(0.05, Math.min(1, (u * home.x + v * home.z) / d2));
  const l = Math.sqrt(d2), side = Math.sin(k * 7) * 0.2 * Math.sin(k * Math.PI);
  return Math.hypot(u - home.x * k + (home.z / l) * side, v - home.z * k - (home.x / l) * side);
}
/** A point on that path, `k` from tree to door. */
export function along(k: number, { home }: Terrain): [number, number] {
  const l = Math.hypot(home.x, home.z), side = Math.sin(k * 7) * 0.2 * Math.sin(k * Math.PI);
  return [home.x * k - (home.z / l) * side, home.z * k + (home.x / l) * side];
}
export const LAND = /* glsl */ `
uniform vec2 uHome; uniform vec3 uRoll; uniform vec4 uHill, uTilt, uPeaks[${PEAKS}]; uniform float uWater;
float land(vec2 p) {
  vec2 u = p / uScale; float r = length(u), cs = cos(uHill.w), sn = sin(uHill.w);
  vec2 q = vec2(cs * u.x + sn * u.y, cs * u.y - sn * u.x) / uHill.yz;
  float roll = 0.16 * sin(u.x * 1.1 + uRoll.x) * cos(u.y * 0.9 - uRoll.y) + 0.12 * sin(u.x * 0.43 - u.y * 0.61 + uRoll.x + uRoll.y);
  float h = uHill.x * (exp(-dot(q, q) * 0.22) - 1.0) + smoothstep(0.9, 4.0, r) * roll * uRoll.z * (1.0 + 0.16 * min(r, 12.0));
  for (int i = 0; i < ${PEAKS}; i++) { vec2 d = u - uPeaks[i].xy; h += uPeaks[i].z * exp(-dot(d, d) / (uPeaks[i].w * uPeaks[i].w)); }
  h -= uTilt.z * smoothstep(1.0, 5.5, dot(u, uTilt.xy));
  if (uTilt.w > 0.0) { float f = h / uTilt.w; h = mix(h, uTilt.w * (floor(f) + smoothstep(0.55, 1.0, fract(f))), smoothstep(0.8, 1.7, r)); }
  return uScale * (h + 0.012 * sin(u.x * 5.1) * sin(u.y * 4.3) + 0.4 * exp(-dot(u - uHome, u - uHome) * 1.6));
}
float path(vec2 p) {
  vec2 u = p / uScale; float l = length(uHome), k = clamp(dot(u, uHome) / (l * l), 0.05, 1.0);
  float side = sin(k * 7.0) * 0.2 * sin(k * 3.14159);
  return length(u - uHome * k + vec2(uHome.y, -uHome.x) / l * side);
}`;
