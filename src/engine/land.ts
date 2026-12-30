/** The hill, once for the processor and once for the graphics card. Both must agree. */
import type { Terrain } from "./place";

const step = (a: number, b: number, x: number) => {
  const t = Math.max(0, Math.min(1, (x - a) / (b - a)));
  return t * t * (3 - 2 * t);
};
/** Ground height. `s` is one unit of scenery: the hilltop is about that wide. */
export function land(x: number, z: number, s: number, g: Terrain) {
  const u = x / s, v = z / s, r = Math.hypot(u, v);
  const roll = 0.16 * Math.sin(u * 1.1 + g.a) * Math.cos(v * 0.9 - g.b) + 0.12 * Math.sin(u * 0.43 - v * 0.61 + g.a + g.b);
  return s * (0.62 * (Math.exp(-r * r * 0.22) - 1) + step(0.9, 4, r) * roll * g.amp * (1 + 0.16 * Math.min(r, 12)) + 0.012 * Math.sin(u * 5.1) * Math.sin(v * 4.3) + 0.4 * Math.exp(-((u - g.home.x) ** 2 + (v - g.home.z) ** 2) * 1.6));
}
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
uniform vec2 uHome; uniform vec3 uRoll;
float land(vec2 p) {
  vec2 u = p / uScale; float r = length(u);
  float roll = 0.16 * sin(u.x * 1.1 + uRoll.x) * cos(u.y * 0.9 - uRoll.y) + 0.12 * sin(u.x * 0.43 - u.y * 0.61 + uRoll.x + uRoll.y);
  return uScale * (0.62 * (exp(-r * r * 0.22) - 1.0) + smoothstep(0.9, 4.0, r) * roll * uRoll.z * (1.0 + 0.16 * min(r, 12.0)) + 0.012 * sin(u.x * 5.1) * sin(u.y * 4.3) + 0.4 * exp(-dot(u - uHome, u - uHome) * 1.6));
}
float path(vec2 p) {
  vec2 u = p / uScale; float l = length(uHome), k = clamp(dot(u, uHome) / (l * l), 0.05, 1.0);
  float side = sin(k * 7.0) * 0.2 * sin(k * 3.14159);
  return length(u - uHome * k + vec2(uHome.y, -uHome.x) / l * side);
}`;
