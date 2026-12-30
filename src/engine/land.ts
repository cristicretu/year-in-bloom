/** The hill, once for the processor and once for the graphics card. Both must agree. */
const step = (a: number, b: number, x: number) => {
  const t = Math.max(0, Math.min(1, (x - a) / (b - a)));
  return t * t * (3 - 2 * t);
};
/** Where the cottage stands, in crown widths. */
export const HOME = { x: 1.16, z: -2.5 };
/** Ground height, for a tree whose crown is `s` across. */
export function land(x: number, z: number, s: number) {
  const u = x / s, v = z / s, r = Math.hypot(u, v);
  const roll = 0.16 * Math.sin(u * 1.1 + 0.6) * Math.cos(v * 0.9 - 0.3) + 0.12 * Math.sin(u * 0.43 - v * 0.61 + 1.7);
  return s * (0.62 * (Math.exp(-r * r * 0.22) - 1) + step(0.9, 4, r) * roll * (1 + 0.16 * Math.min(r, 12)) + 0.012 * Math.sin(u * 5.1) * Math.sin(v * 4.3) + 0.4 * Math.exp(-((u - HOME.x) ** 2 + (v - HOME.z) ** 2) * 1.6));
}
/** Distance from the path between tree and cottage. */
export function pathAt(x: number, z: number, s: number) {
  const u = x / s, v = z / s, d2 = HOME.x * HOME.x + HOME.z * HOME.z;
  const k = Math.max(0.05, Math.min(1, (u * HOME.x + v * HOME.z) / d2));
  const l = Math.sqrt(d2), side = Math.sin(k * 7) * 0.2 * Math.sin(k * Math.PI);
  return Math.hypot(u - HOME.x * k + (HOME.z / l) * side, v - HOME.z * k - (HOME.x / l) * side);
}
export const LAND = /* glsl */ `
const vec2 HOME = vec2(${HOME.x.toFixed(3)}, ${HOME.z.toFixed(3)});
float land(vec2 p) {
  vec2 u = p / uScale; float r = length(u);
  float roll = 0.16 * sin(u.x * 1.1 + 0.6) * cos(u.y * 0.9 - 0.3) + 0.12 * sin(u.x * 0.43 - u.y * 0.61 + 1.7);
  return uScale * (0.62 * (exp(-r * r * 0.22) - 1.0) + smoothstep(0.9, 4.0, r) * roll * (1.0 + 0.16 * min(r, 12.0)) + 0.012 * sin(u.x * 5.1) * sin(u.y * 4.3) + 0.4 * exp(-dot(u - HOME, u - HOME) * 1.6));
}
float path(vec2 p) {
  const vec2 H = HOME;
  vec2 u = p / uScale; float l = length(H), k = clamp(dot(u, H) / (l * l), 0.05, 1.0);
  float side = sin(k * 7.0) * 0.2 * sin(k * 3.14159);
  return length(u - H * k + vec2(H.y, -H.x) / l * side);
}`;
