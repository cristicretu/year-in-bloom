/** Every surface in the scene is lit the same way: a warm lit tone, a cool shaded tone, a soft edge between. */
import { Color } from "three";
import { LAND } from "./land";

export const TEX = 256;
/** A hex colour as a linear GLSL vec3. */
const c = (hex: string) => {
  const k = new Color(hex);
  return `vec3(${k.r.toFixed(4)}, ${k.g.toFixed(4)}, ${k.b.toFixed(4)})`;
};

const NOISE = /* glsl */ `
float hash(vec2 p) { vec3 q = fract(vec3(p.xyx) * 0.1031); q += dot(q, q.yzx + 33.33); return fract((q.x + q.y) * q.z); }
float noise(vec2 p) {
  vec2 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f);
  return mix(mix(hash(i), hash(i + vec2(1, 0)), f.x), mix(hash(i + vec2(0, 1)), hash(i + vec2(1, 1)), f.x), f.y);
}
float fbm(vec2 p) { return noise(p) * 0.55 + noise(p * 2.1 + 7.3) * 0.28 + noise(p * 4.3 + 3.1) * 0.17; }
`;

const COMMON = /* glsl */ `
precision highp float; precision highp sampler2D;
uniform float uTime, uSpeed, uDim, uScale, uLift, uBole, uNight, uClock, uHaze, uSnow, uTall, uGrow, uPop, uGale, uBlow, uLean;
uniform vec3 uGrass[4]; uniform vec3 uPath;
uniform vec3 uSun, uLit, uShade, uAir, uPulse, uEye, uCrown;
/** Where this tree stands. */
uniform vec3 uRoot;
uniform mat4 viewMatrix, projectionMatrix, uShadowMat;
uniform sampler2D uShadow;
${NOISE}
${LAND}
/** Squash and stretch about the foot: above zero is taller and thinner. */
vec3 bounce(vec3 w) {
  vec3 d = (w - uRoot) * vec3(1.0 - 0.55 * uPop, 1.0 + uPop, 1.0 - 0.55 * uPop);
  d.xz += vec2(1.0, 0.3) * uLean * d.y * max(d.y, 0.0); // the wind bends it, most at the top
  return uRoot + d;
}
float wave(float t0, float d) {
  float x = uSpeed * (uTime - t0) - d;
  float on = step(0.0, x) * step(0.0, t0);
  return on * (exp(-x / (uSpeed * 0.10)) + 0.22 * exp(-x / (uSpeed * 0.34)));
}
/**
 * Gusts that cross the hill, shared by grass, leaves and lanterns. uBlow is a clock that runs faster in a
 * stronger wind, and uGale is how strong it is, 0 to 1.
 */
float gust(vec2 p) { return noise(p / uScale * 1.7 - vec2(uBlow * 0.42, uBlow * 0.16)); }
float sunlit(vec3 w) {
  vec3 q = (uShadowMat * vec4(w, 1.0)).xyz * 0.5 + 0.5;
  if (any(lessThan(q, vec3(0.0))) || any(greaterThan(q, vec3(1.0)))) return 1.0;
  float s = 0.0;
  for (int i = 0; i < 6; i++) {
    float r = sqrt((float(i) + 0.5) / 6.0) * 0.0032, a = float(i) * 2.39996;
    s += step(q.z - 0.0025, texture(uShadow, q.xy + vec2(cos(a), sin(a)) * r).r);
  }
  return s / 6.0;
}
float clouds(vec2 p) { return smoothstep(0.42, 0.62, fbm(p / uScale * 0.55 - vec2(uBlow * 0.03, 0.0))); }
vec3 tone(vec3 base, float lit, float drain) {
  // Moonlight drains colour toward blue.
  base = mix(base, dot(base, vec3(0.3, 0.55, 0.15)) * vec3(0.72, 0.95, 1.3), uNight * drain);
  return base * mix(uShade, uLit, lit);
}
vec3 tone(vec3 base, float lit) { return tone(base, lit, 0.42); }
/** Scenery thins out rather than standing between the viewer and the tree. */
float aside(vec3 p) { return smoothstep(0.98, 1.25, distance(p, uEye) / length(uEye)); }
vec3 air(vec3 col, float z) { return mix(col, uAir, (1.0 - exp(-max(0.0, z - uHaze) / (uScale * 13.0))) * 0.92); }
/** The lanterns warm whatever is near the tree at night. */
vec3 warmth(vec3 base, vec3 w) { vec2 d = w.xz / uScale; return base * vec3(1.0, 0.5, 0.17) * uNight * 0.3 * exp(-dot(d, d) * 2.6); }
vec3 meadow(vec2 p) {
  vec2 u = p / uScale;
  float a = fbm(u * 1.3 + 4.0), b = noise(u * 7.0), d = fbm(u * 0.35 - 2.0);
  vec3 g = mix(uGrass[0], uGrass[1], smoothstep(0.25, 0.72, a));
  g = mix(g, uGrass[2], smoothstep(0.52, 0.8, d) * 0.65);
  return g * (0.9 + 0.2 * b);
}
float trodden(vec2 p) { return 1.0 - smoothstep(0.045, 0.075, path(p) + (noise(p / uScale * 22.0) - 0.5) * 0.035); }
`;

export const LIMB_VERT = /* glsl */ `
${COMMON}
uniform sampler2D uLimbs;
in vec3 aCenter; in vec3 aSide; in vec4 aData; in float aRing; in vec3 aTan;
out vec3 vN, vW; out float vGlow, vDead, vTurn, vFocus, vR, vS;
void main() {
  int id = int(aData.x);
  ivec2 at = ivec2(id % ${TEX}, (id / ${TEX}) * 4);
  vec4 a = texelFetch(uLimbs, at, 0), p = texelFetch(uLimbs, at + ivec2(0, 1), 0);
  vec4 e = texelFetch(uLimbs, at + ivec2(0, 2), 0), far = texelFetch(uLimbs, at + ivec2(0, 3), 0);
  float s = aData.y, reach = a.x;
  float point = step(0.001, reach) * sqrt(clamp((reach - s + 0.02) / (a.w + 0.02), 0.0, 1.0)); // a.w: how much of the tip still tapers
  float bole = 1.0 - step(0.5, float(id));
  // Leave the parent at the parent's width, then settle to our own, which is never wider.
  float own = max(0.26, min(a.y * aData.z, mix(e.x, 1e3, bole)));
  float r = mix(mix(min(e.x, own * 1.25), own, bole), own, smoothstep(0.0, max(4.0, e.x * 3.0), s)) * point * (1.0 - 0.45 * a.z);
  vFocus = step(0.001, e.y) * (1.0 - smoothstep(e.y, e.y + 1.0 + r, s));
  // Ribs: bark follows the vessels underneath.
  float deep = 0.13 * smoothstep(0.5, 2.6, r), turn = aRing * 5.0 + s * 0.05;
  float ribs = 1.0 - deep + deep * abs(cos(turn * 0.5)) * 2.0;
  vec3 mid = aCenter + vec3(0.0, uLift, 0.0);
  if (bole > 0.5) { mid = vec3(aCenter.x, aCenter.y * (uLift + 2.0) / uBole - 1.0, aCenter.z); ribs *= 1.0 + 0.28 * exp(-aCenter.y / uBole * 7.0) * cos(aRing * 5.0); }
  vec3 w = bounce(uRoot + mid + aSide * r * ribs);
  float slope = -deep * 5.0 * sin(turn * 0.5) * sign(cos(turn * 0.5));
  vN = normalize(aSide * ribs - aTan * slope); vTurn = turn; vW = w; vDead = a.z; vR = r; vS = s;
  float d = aData.w;
  // Light leaves the limb at the last fork the commit used.
  vec4 g = vec4(wave(p.x, d), wave(p.y, d), wave(p.z, d), wave(p.w, d)) * (1.0 - smoothstep(far, far + 1.0 + r, vec4(s)));
  vGlow = max(max(g.x, g.y), max(g.z, g.w)) * mix(1.0, 0.38, bole); // every commit passes here, so the trunk only warms
  gl_Position = projectionMatrix * viewMatrix * vec4(w, 1.0);
}`;
export const LIMB_FRAG = /* glsl */ `
${COMMON}
uniform vec3 uBark[3]; uniform float uBands;
in vec3 vN, vW; in float vGlow, vDead, vTurn, vFocus, vR, vS; out vec4 o;
void main() {
  vec3 n = normalize(vN), v = normalize(uEye - vW);
  float big = smoothstep(0.6, 2.6, vR);
  float seam = pow(1.0 - abs(cos(vTurn * 0.5)), 3.0) * big * (1.0 - 0.8 * uBands);
  float mottle = noise(vec2(vTurn * 1.7, vW.y * 0.35 + vW.x * 0.2));
  vec3 base = mix(uBark[0], uBark[1], mottle) * (1.0 - 0.6 * seam);
  // Long fissures, then a few knots where limbs were lost.
  float grain = noise(vec2(vTurn * 1.6, vS * 0.11)) * 0.6 + noise(vec2(vTurn * 4.1, vS * 0.3)) * 0.4;
  base *= 1.0 - (0.42 * smoothstep(0.52, 0.74, grain) - 0.12 * smoothstep(0.42, 0.25, grain)) * big * (1.0 - 0.75 * uBands);
  vec2 cell = vec2(vTurn * 0.21, vS * 0.05), knot = fract(cell) - 0.5;
  float ring = length(knot * vec2(1.0, 1.5)) * step(0.8, hash(floor(cell) + 5.0)) + step(hash(floor(cell) + 5.0), 0.8);
  base *= 1.0 - smoothstep(0.34, 0.1, ring) * (0.4 + 0.2 * cos(ring * 70.0)) * big;
  // Birch: dark dashes around a pale trunk.
  float dash = smoothstep(0.66, 0.74, noise(vec2(vS * 0.55, vTurn * 0.34))) * smoothstep(0.3, 0.55, noise(vec2(vS * 0.07, vTurn * 0.2 + 9.0)));
  base = mix(base, ${c("#4b4039")}, dash * uBands * smoothstep(0.3, 1.4, vR) * 0.85);
  // Young wood is brown, whatever the trunk becomes.
  base = mix(${c("#8a6242")} * (0.8 + 0.4 * mottle), base, smoothstep(0.45, 1.7, vR));
  // Moss keeps to the shaded side and the foot.
  float foot = exp(-max(0.0, vW.y - land(vW.xz)) / uScale * 9.0);
  base = mix(base, uBark[2], smoothstep(0.55, 0.8, mottle + 0.22 * foot - 0.12 * dot(n, uSun)) * big * 0.55);
  base = mix(base, vec3(0.9, 0.94, 1.0), uSnow * smoothstep(0.45, 0.8, n.y + 0.2 * (mottle - 0.5)) * smoothstep(0.25, 1.0, vR));
  base = mix(base, ${c("#8d8478")}, vDead * 0.7);
  float lit = smoothstep(0.38, 0.62, dot(n, uSun) * 0.5 + 0.5) * sunlit(vW + n * 1.2);
  vec3 col = tone(base, lit) + warmth(base, vW);
  col += uPulse * vGlow * (0.25 + 0.9 * pow(max(0.0, dot(n, v)), 1.4)) * (1.0 - 0.5 * seam);
  col = mix(col, vec3(dot(col, vec3(0.3, 0.6, 0.1))) * 0.75, uDim * (1.0 - vFocus) * 0.6);
  col += uPulse * uDim * vFocus * 0.22;
  o = vec4(air(col, distance(uEye, vW)), 1.0);
}`;

export const STEM_VERT = /* glsl */ `
${COMMON}
in vec3 position; in vec3 iBase, iCtrl, iTip; in vec4 iLife; in vec2 iKind; in float iFocus;
out vec3 vN, vW; out float vGlow, vDead, vFocus, vGreen;
void main() {
  float g = 1.0 - pow(1.0 - clamp((uTime - iLife.x) / 1.05, 0.0, 1.0), 3.0);
  float u = position.y * g;
  vec3 p = mix(mix(iBase, iCtrl, u), mix(iCtrl, iTip, u), u);
  vec3 t = normalize(mix(iCtrl - iBase, iTip - iCtrl, u) + 1e-5);
  vec3 a = normalize(cross(t, abs(t.y) < 0.9 ? vec3(0, 1, 0) : vec3(1, 0, 0))), b = cross(t, a);
  vDead = clamp((uTime - iLife.y) / 1.4, 0.0, 1.0);
  float r = mix(0.34, 0.16, position.y) * iKind.y * step(0.001, g) * (1.0 - 0.6 * vDead);
  if (iLife.x < -10.0) r *= aside(iTip); // a hillside tree, not a file
  vN = a * position.x + b * position.z;
  vW = bounce(uRoot + p + vN * r + vec3(0.0, uLift * iKind.x, 0.0)); vFocus = iFocus; vGreen = 1.0 - iKind.x;
  vGlow = wave(iLife.z, iLife.w - (1.0 - position.y) * distance(iBase, iTip));
  gl_Position = projectionMatrix * viewMatrix * vec4(vW, 1.0);
}`;
export const STEM_FRAG = /* glsl */ `
${COMMON}
in vec3 vN, vW; in float vGlow, vDead, vFocus, vGreen; out vec4 o;
void main() {
  vec3 base = mix(mix(${c("#8a6242")}, ${c("#5f9a45")}, vGreen), ${c("#8d8478")}, vDead * 0.7);
  vec3 n = normalize(vN);
  vec3 col = tone(base, smoothstep(0.35, 0.65, dot(n, uSun) * 0.5 + 0.5) * sunlit(vW)) + warmth(base, vW) + uPulse * vGlow * 1.2;
  col = mix(col, vec3(dot(col, vec3(0.3, 0.6, 0.1))) * 0.75, uDim * (1.0 - vFocus) * 0.6);
  o = vec4(air(col, distance(uEye, vW)), 1.0);
}`;

/** One instance is one file: a puff of leaf sprays that always face the eye, lit as if it were round. */
export const LEAF_VERT = /* glsl */ `
${COMMON}
in vec2 position; in vec3 aOff; in vec3 aRnd;
in vec3 iTip, iColor; in vec4 iLife; in vec3 iKind; in float iTouch, iFocus;
out vec2 vUv; out vec3 vN, vW, vC; out float vGlow, vFocus, vTone;
void main() {
  float age = clamp((uTime - iLife.x - 0.35 - aRnd.x * 0.6) / 0.95, 0.0, 1.0);
  float g = 1.0 - pow(1.0 - age, 3.0); g *= 1.0 + 0.18 * sin(age * 3.14159);
  float hit = uTime - iLife.z - iLife.w / uSpeed;
  float kick = step(0.0, iLife.z) * step(0.0, hit) * exp(-hit * 2.6);
  vec3 mid = uRoot + iTip * uGrow + vec3(0.0, uLift * iKind.x, 0.0);
  float near = mix(aside(mid), 1.0, iKind.x);
  float R = near * uGrow * iKind.y * (1.0 + 0.1 * log2(1.0 + iTouch)) * (1.0 + 0.14 * kick) * (1.0 - 0.42 * uDim * (1.0 - iFocus) * iKind.x);
  float turn = iKind.z * 6.2832, cs = cos(turn), sn = sin(turn);
  vec3 off = vec3(aOff.x * cs - aOff.z * sn, aOff.y * 0.86, aOff.x * sn + aOff.z * cs);
  vec3 p = bounce(mid + off * R * g);
  float blow = (gust(p.xz + p.y * 0.4) - 0.35) * (0.65 + 0.9 * uGale) + 0.25 * uGale;
  p += vec3(1.0, 0.12, 0.4) * blow * R * 0.42 + vec3(sin(uBlow * 2.3 + aRnd.y * 40.0), cos(uBlow * 1.9 + aRnd.x * 40.0), 0.0) * R * (0.03 + 0.03 * uGale);
  // Deleted files let go: leaves drift down and stay in the grass.
  float fall = max(0.0, uTime - iLife.y - aRnd.y * 1.3);
  float rest = land(p.xz);
  float k = clamp(fall / (1.6 + aRnd.z * 1.8), 0.0, 1.0);
  float down = k * k * (3.0 - 2.0 * k);
  p.x += (aRnd.z - 0.3) * uScale * 0.8 * down + sin(fall * 2.6 + aRnd.x * 6.0) * 2.2 * k * (1.0 - k) * 4.0;
  p.z += (aRnd.x - 0.5) * uScale * 0.8 * down;
  p.y = mix(p.y, land(p.xz) + uScale * 0.02 + aRnd.x * 0.3, down);
  float size = R * (0.5 + 0.34 * aRnd.z) * g * (1.0 - 0.68 * down) * (1.0 - step(0.3, aRnd.y) * smoothstep(0.75, 1.0, k));
  vec3 right = vec3(viewMatrix[0][0], viewMatrix[1][0], viewMatrix[2][0]), up = vec3(viewMatrix[0][1], viewMatrix[1][1], viewMatrix[2][1]);
  right = normalize(mix(right, vec3(1, 0, 0), down)); up = normalize(mix(up, vec3(0, 0.25, -1), down));
  float roll = aRnd.x * 6.2832 + blow * 0.7 + fall * (1.0 - k) * 3.0;
  vec2 q = mat2(cos(roll), sin(roll), -sin(roll), cos(roll)) * position;
  p += (right * q.x + up * q.y) * size;
  vUv = position * 0.5 + 0.5;
  vN = normalize(normalize(off + 1e-4) * 0.75 + normalize(mid - uCrown + 1e-4) * 0.62 * iKind.x + vec3(0.0, 0.2, 0.0));
  vN = mix(vN, vec3(0, 1, 0), down);
  vW = p; vC = mix(iColor, iColor * vec3(0.78, 0.62, 0.5), down); vGlow = kick; vTone = aRnd.y;
  vFocus = max(iFocus, 1.0 - iKind.x);
  gl_Position = projectionMatrix * viewMatrix * vec4(p, 1.0);
}`;
export const LEAF_FRAG = /* glsl */ `
${COMMON}
uniform sampler2D uSpray;
in vec2 vUv; in vec3 vN, vW, vC; in float vGlow, vFocus, vTone; out vec4 o;
void main() {
  vec4 t = texture(uSpray, vUv);
  if (t.a < 0.42) discard;
  vec3 n = normalize(vN);
  float form = dot(n, uSun) * 0.5 + 0.5 + (t.r - 0.62) * 0.55 + (vTone - 0.5) * 0.26;
  float shadow = sunlit(vW + n * 2.4);
  float lit = smoothstep(0.42, 0.74, form) * mix(0.25, 1.0, shadow);
  // Three washes: a deep one inside, the leaf's own, and a sunlit one that leans yellow.
  vec3 deep = vC * vC * 0.55 + vC * vec3(0.1, 0.12, 0.2);
  vec3 sun = mix(vC, vC * vec3(1.06, 1.12, 0.8) + vec3(0.08, 0.075, 0.02), 0.75);
  vec3 base = mix(deep, vC, smoothstep(0.26, 0.62, form));
  base = mix(base, sun, smoothstep(0.62, 0.86, form) * shadow);
  base *= 0.84 + 0.27 * smoothstep(0.3, 0.9, t.r); // leaves stay apart, and keep their veins, in full sun
  base = mix(base, vec3(0.88, 0.93, 1.0), uSnow * smoothstep(0.7, 0.98, n.y + (t.r - 0.6) * 0.3) * 0.62);
  vec3 col = tone(base, max(lit, 0.22), 0.24) + warmth(vC, vW) * 0.9;
  // Sun through the leaves, seen from the shaded side.
  col += vC * uLit * 0.3 * pow(max(0.0, dot(normalize(vW - uEye), uSun)), 3.0) * shadow;
  col += (uPulse * 0.45 + vC * 0.8) * vGlow;
  col = mix(col, vec3(dot(col, vec3(0.3, 0.6, 0.1))) * 0.75, uDim * (1.0 - vFocus) * 0.7);
  o = vec4(air(col, distance(uEye, vW)), 1.0);
}`;

/** Paper lanterns on the files that changed most. */
export const LAMP_VERT = /* glsl */ `
${COMMON}
in vec3 position, normal; in vec3 iTip; in vec4 iLife; in float iTouch, iNeed, iFocus;
out vec3 vN, vW, vL; out float vGlow, vOn;
void main() {
  float hit = uTime - iLife.z - iLife.w / uSpeed;
  vGlow = step(0.0, iLife.z) * step(0.0, hit) * exp(-hit * 2.0);
  float grown = step(iNeed, iTouch) * (1.0 - clamp((uTime - iLife.y) / 1.0, 0.0, 1.0));
  vec3 hang = uRoot + iTip + vec3(0.0, uLift - 9.0, 0.0);
  float swing = (gust(hang.xz) - 0.4) * 0.5 * (0.7 + uGale) - 0.35 * uGale + 0.06 * sin(uClock * 1.7 + iTip.x);
  vec3 p = position * 2.1 * (uScale / 110.0 * 0.5 + 0.6) * grown;
  float drop = p.y - 4.4;
  p.x += -drop * swing; vL = position; vN = normal; vW = bounce(hang) + p; vOn = grown;
  gl_Position = projectionMatrix * viewMatrix * vec4(vW, 1.0);
}`;
export const LAMP_FRAG = /* glsl */ `
${COMMON}
in vec3 vN, vW, vL; in float vGlow, vOn; out vec4 o;
void main() {
  if (vOn < 0.01) discard;
  vec3 v = normalize(uEye - vW), n = normalize(vN);
  float paper = step(abs(vL.y), 0.98);
  float rib = 0.5 + 0.5 * cos(vL.y * 22.0);
  vec3 base = mix(${c("#4a3024")}, ${c("#fff0cf")} * (0.86 + 0.14 * rib), paper);
  vec3 col = tone(base, smoothstep(0.35, 0.65, dot(n, uSun) * 0.5 + 0.5));
  float core = 0.35 + 0.9 * pow(max(0.0, dot(n, v)), 1.3);
  col += paper * vec3(1.0, 0.52, 0.17) * core * (uNight * 1.9 + vGlow * 1.2 + (1.0 - uNight) * 0.16) * (0.94 + 0.06 * sin(uClock * 5.0 + vW.x));
  o = vec4(air(col, distance(uEye, vW)), 1.0);
}`;

export const LAND_VERT = /* glsl */ `
${COMMON}
in vec3 position; out vec3 vW, vN;
void main() {
  vec2 p = position.xz * uScale; float e = uScale * 0.02 * (1.0 + length(position.xz) * 0.3), y = land(p);
  vN = normalize(vec3(y - land(p + vec2(e, 0)), e, y - land(p + vec2(0, e))));
  vW = vec3(p.x, y, p.y);
  gl_Position = projectionMatrix * viewMatrix * vec4(vW, 1.0);
}`;
export const LAND_FRAG = /* glsl */ `
${COMMON}
in vec3 vW, vN; out vec4 o;
void main() {
  vec3 base = meadow(vW.xz) * 0.86;
  base = mix(base, uPath * (0.85 + 0.3 * noise(vW.xz / uScale * 30.0)), max(trodden(vW.xz), 0.9 * smoothstep(0.075, 0.02, vW.y / uScale - uWater + 0.03 * (noise(vW.xz / uScale * 5.0) - 0.5))));
  // Steep ground shows its rock.
  base = mix(base, mix(${c("#a5957f")}, ${c("#8c7f70")}, noise(vec2(vW.x + vW.z, vW.y * 3.0) / uScale * 6.0)), smoothstep(0.72, 0.5, normalize(vN).y) * 0.8);
  float lit = smoothstep(0.3, 0.75, dot(normalize(vN), uSun)) * sunlit(vW) * (1.0 - 0.62 * clouds(vW.xz));
  o = vec4(air(tone(base, lit) + warmth(base, vW), distance(uEye, vW)), 1.0);
}`;

export const GRASS_VERT = /* glsl */ `
${COMMON}
in vec2 position; in vec3 iPos; in vec4 iRnd; out vec3 vCol;
void main() {
  float h = position.y, H = uScale * 0.043 * iRnd.y * uTall;
  float g = gust(iPos.xz), a = iRnd.x * 6.2832;
  vec2 side = vec2(cos(a), sin(a));
  vec2 lean = (vec2(-side.y, side.x) * (iRnd.w - 0.4) * 0.7 + vec2(1.0, 0.4) * ((g * 1.1 - 0.1) * (0.7 + 0.9 * uGale) + 0.35 * uGale) + 0.05 * sin(uBlow * 3.0 + iRnd.z * 30.0)) * h * h * H;
  vec3 p = iPos + vec3(side.x * position.x * H * 0.085 + lean.x, h * H * (1.0 - 0.25 * g * h), side.y * position.x * H * 0.085 + lean.y);
  vec3 base = meadow(iPos.xz) * (0.72 + 0.52 * h) * (0.88 + 0.24 * iRnd.z);
  base += uGrass[3] * smoothstep(0.55, 0.85, g) * h * 0.34;
  float lit = sunlit(iPos + vec3(0.0, H * 0.5, 0.0)) * (1.0 - 0.62 * clouds(iPos.xz)) * 0.92;
  vCol = air(tone(base, lit) + warmth(base, p) * (0.5 + 0.6 * h), distance(uEye, p));
  gl_Position = projectionMatrix * viewMatrix * vec4(p, 1.0);
}`;
export const FLAT_FRAG = /* glsl */ `precision highp float; in vec3 vCol; out vec4 o; void main() { o = vec4(vCol, 1.0); }`;

/** Wild flowers, and the larger ones that are files at the repo root. */
export const FLOWER_VERT = /* glsl */ `
${COMMON}
in vec2 position; in vec3 iTip, iColor; in vec4 iLife; in vec3 iKind; in float iFocus;
out vec2 vP; out vec3 vC, vW; out float vGlow, vFocus, vSeed;
void main() {
  float g = 1.0 - pow(1.0 - clamp((uTime - iLife.x - 0.7) / 0.8, 0.0, 1.0), 3.0);
  float hit = uTime - iLife.z; vGlow = step(0.0, iLife.z) * step(0.0, hit) * exp(-hit * 2.6);
  float gone = clamp((uTime - iLife.y) / 1.2, 0.0, 1.0);
  vec3 right = vec3(viewMatrix[0][0], viewMatrix[1][0], viewMatrix[2][0]), up = vec3(viewMatrix[0][1], viewMatrix[1][1], viewMatrix[2][1]);
  float size = iKind.y * g * (1.0 - gone) * (1.0 + 0.2 * vGlow);
  vW = iTip + vec3(1.0, 0.0, 0.4) * ((gust(iTip.xz) - 0.35) * (0.7 + uGale) + 0.4 * uGale) * uScale * 0.012 * iKind.x + (right * position.x + up * position.y * 0.86) * size;
  vP = position; vC = iColor; vFocus = iFocus; vSeed = iKind.z;
  gl_Position = projectionMatrix * viewMatrix * vec4(vW, 1.0);
}`;
export const FLOWER_FRAG = /* glsl */ `
${COMMON}
in vec2 vP; in vec3 vC, vW; in float vGlow, vFocus, vSeed; out vec4 o;
void main() {
  float r = length(vP), a = atan(vP.y, vP.x) + vSeed * 6.0;
  float edge = 0.62 + 0.34 * abs(cos(a * 2.5));
  if (r > edge) discard;
  vec3 base = r < 0.26 ? mix(${c("#f3b431")}, ${c("#c97a1e")}, smoothstep(0.1, 0.26, r)) : vC * (0.78 + 0.34 * smoothstep(0.2, 0.9, r));
  vec3 col = tone(base, sunlit(vW) * 0.95 * (1.0 - 0.5 * clouds(vW.xz))) + warmth(base, vW) + (uPulse * 0.5 + vC * 0.5) * vGlow;
  col = mix(col, vec3(dot(col, vec3(0.3, 0.6, 0.1))) * 0.75, uDim * (1.0 - vFocus) * 0.6);
  o = vec4(air(col, distance(uEye, vW)), 1.0);
}`;

export const HOUSE_VERT = /* glsl */ `
${COMMON}
uniform vec3 uHub; uniform float uFace;
in vec3 position, normal, color; in float aLamp, aSpin; out vec3 vW, vN, vC; out float vLamp, vHot;
void main() {
  vW = position; vN = normal; vC = color; vLamp = aLamp; vHot = 0.0;
  if (aSpin > 0.5) {
    // Sails turn in the plane they face.
    vec3 across = vec3(cos(uFace), 0.0, -sin(uFace)), d = position - uHub; float a = uBlow * 0.32, x = dot(d, across), out_ = dot(d, vec3(sin(uFace), 0.0, cos(uFace)));
    vW = uHub + across * (x * cos(a) - d.y * sin(a)) + vec3(0.0, x * sin(a) + d.y * cos(a), 0.0) + vec3(sin(uFace), 0.0, cos(uFace)) * out_;
  }
  gl_Position = projectionMatrix * viewMatrix * vec4(vW, 1.0);
}`;
export const HOUSE_FRAG = /* glsl */ `
${COMMON}
in vec3 vW, vN, vC; in float vLamp, vHot; out vec4 o;
void main() {
  vec3 base = vC * (0.9 + 0.2 * noise(vW.xy * 90.0 / uScale + vW.z * 40.0 / uScale));
  vec3 n = normalize(vN); if (dot(n, uEye - vW) < 0.0) n = -n;
  float lamp = step(0.5, vLamp) * step(vLamp, 1.5), falls = step(1.5, vLamp) * step(vLamp, 2.5), eye = step(2.5, vLamp) * step(vLamp, 3.5) + step(5.5, vLamp);
  if (vLamp < -0.5) base = meadow(vW.xz - uRoot.xz + uScale * 3.0) * 0.92;
  if (falls > 0.5) base = mix(vec3(0.62, 0.82, 0.92), vec3(1.0), smoothstep(0.4, 0.7, noise(vec2(vW.x * 60.0, vW.y * 7.0) / uScale + vec2(0.0, uClock * 3.2))));
  base = mix(base, vec3(0.9, 0.94, 1.0), uSnow * smoothstep(0.42, 0.62, n.y) * (1.0 - lamp) * (1.0 - eye));
  vec3 col = tone(base, max(smoothstep(0.42, 0.6, dot(n, uSun) * 0.5 + 0.5) * sunlit(vW + n * uScale * 0.006), falls * 0.6)) + warmth(base, vW) * 0.6;
  col = air(col, distance(uEye, vW));
  // Windows and lanterns. They are lit earlier in the short days.
  float dusk = max(uNight, uSnow * 0.5);
  col = mix(col, vec3(1.0, 0.6, 0.22) * mix(0.85, 1.9, dusk), lamp * mix(0.6, 1.0, dusk));
  col += uPulse * vHot * (0.35 + lamp);
  o = vec4(col, 1.0);
}`;

/** Anything built that grows, floats or breathes: it stands at uRoot, and each part springs up from its own seat. */
export const TOWN_VERT = /* glsl */ `
${COMMON}
uniform vec4 uPick;
in vec3 position, normal, color; in float aLamp; in vec4 aSeat; out vec3 vW, vN, vC; out float vLamp, vHot;
void main() {
  float k = clamp((uTime - aSeat.w) / 0.8, 0.0, 1.0), up = 1.0 - pow(1.0 - k, 3.0);
  vec3 d = (position - aSeat.xyz) * vec3(up * (1.0 + 0.2 * sin(k * 3.14159)), up * (1.0 + 0.45 * sin(k * 3.14159)), up * (1.0 + 0.2 * sin(k * 3.14159)));
  if (abs(aLamp - 3.0) < 0.5) d.y *= mix(1.0, 0.1, step(0.965, fract(uClock * 0.23 + uRoot.x * 0.37 + uRoot.z * 0.11)));
  vW = uRoot + vec3(0.0, uLift, 0.0) + (aSeat.xyz + d) * uGrow;
  vW = bounce(vW);
  if (abs(aLamp - 4.0) < 0.5) vW.y = max(vW.y, land(vW.xz));
  vN = normal; vC = color; vLamp = aLamp; vHot = uPick.w * step(distance(aSeat.xyz, uPick.xyz), uScale * 0.001);
  gl_Position = projectionMatrix * viewMatrix * vec4(vW, 1.0);
}`;

/** The small folk. Each potters round a spot of its own, and hops. */
export const FOLK_VERT = /* glsl */ `
${COMMON}
in vec3 position, normal, color; in float aLamp; in vec4 iSpot; in vec3 iColor; in float iBorn;
out vec3 vW, vN, vC; out float vLamp, vHot;
void main() {
  float age = clamp((uTime - iBorn - 0.4) / 0.9, 0.0, 1.0), size = uScale * iSpot.w * (1.0 - pow(1.0 - age, 3.0)) * (1.0 + 0.3 * sin(age * 3.14159));
  // It walks a while, then stops to look about.
  float t = uBlow * 0.16 + iSpot.z * 40.0, go = smoothstep(-0.25, 0.35, sin(t * 1.7)), a = t + 0.55 * sin(t * 1.7 + 3.14159) + iSpot.z * 9.0, r = 0.1 + 0.12 * fract(iSpot.z * 7.7);
  vec2 g = (iSpot.xy + vec2(cos(a), sin(a)) * r) * uScale;
  float hop = abs(sin(uBlow * 6.5 + iSpot.z * 20.0)) * go, face = mix(-1.35 + sin(uBlow * 0.5 + iSpot.z * 30.0) * 0.8, -(a + 1.5708), go);
  float cs = cos(face), sn = sin(face); mat3 turn = mat3(cs, 0.0, -sn, 0.0, 1.0, 0.0, sn, 0.0, cs);
  vec3 p = position; p.y *= 1.0 + 0.1 * hop - 0.05 * go; p.z += sin(uBlow * 6.5 * 0.5 + iSpot.z * 20.0) * 0.12 * p.y * go;
  vW = vec3(g.x, land(g) + hop * size * 0.22, g.y) + turn * p * size;
  vN = turn * normal; vC = abs(aLamp - 5.0) < 0.5 ? iColor : color; vLamp = aLamp; vHot = 0.0;
  gl_Position = projectionMatrix * viewMatrix * vec4(vW, 1.0);
}`;

/** Those who pass by: swimmers that wander across the sky, or a train that keeps to its line. */
export const GUEST_VERT = /* glsl */ `
${COMMON}
uniform float uRails;
in vec3 position, normal, color; in float aLamp; in vec4 iWay; in vec4 iSelf; out vec3 vW, vN, vC; out float vLamp, vHot;
void main() {
  vec3 p = position; float t = uBlow * iSelf.y + iSelf.z * 6.2832, size = iSelf.x, yaw = 0.0; vec3 at;
  if (uRails > 0.5) at = vec3(mod(uBlow * 0.42 + iSelf.z * 34.0, 34.0) - 17.0, iWay.yz);
  else {
    // A long slow oval, nose first.
    vec2 dir = vec2(-sin(t) * iWay.w, cos(t) * iWay.w * 0.28);
    at = iWay.xyz + vec3(cos(t) * iWay.w, 0.12 * sin(uClock * 0.35 + iSelf.z * 9.0), sin(t) * iWay.w * 0.28); yaw = atan(-dir.y, dir.x);
    float beat = uBlow * (0.7 + 0.9 / (0.6 + size)), tail = clamp(0.35 - p.x, 0.0, 2.0);
    if (size > 0.45) p.y += sin(beat - p.x * 1.5) * 0.075 * tail * tail + sin(beat + 1.0) * 0.4 * max(0.0, abs(p.z) - 0.3) * step(-0.5, p.x);
    else p.z += sin(beat * 2.6 + p.x * 5.0) * 0.2 * tail * tail;
  }
  float cs = cos(yaw), sn = sin(yaw); mat3 turn = mat3(cs, 0.0, -sn, 0.0, 1.0, 0.0, sn, 0.0, cs);
  vW = (at + turn * p * size) * uScale; vN = turn * normal; vLamp = aLamp; vHot = 0.0;
  vC = abs(aLamp - 5.0) < 0.5 ? mix(vec3(1.0, 0.96, 0.9), vec3(0.93, 0.26, 0.09), smoothstep(0.5, 0.56, noise(position.xz * 5.0 + iSelf.z * 50.0 + position.y * 3.0))) : color;
  gl_Position = projectionMatrix * viewMatrix * vec4(vW, 1.0);
}`;

/** Still water that carries the picture upside down, broken by slow ripples. */
export const WATER_VERT = /* glsl */ `
${COMMON}
in vec3 position; out vec3 vW;
void main() { vW = vec3(position.x, uWater, position.z) * uScale; gl_Position = projectionMatrix * viewMatrix * vec4(vW, 1.0); }`;
export const WATER_FRAG = /* glsl */ `
${COMMON}
uniform sampler2D uMirror; uniform vec2 uFrame; in vec3 vW; out vec4 o;
void main() {
  vec2 u = vW.xz / uScale; float far = distance(uEye, vW) / uScale, ice = smoothstep(0.55, 1.0, uSnow);
  float a = noise(u * vec2(3.0, 9.0) + vec2(uClock * 0.12, uClock * 0.3)) - 0.5, b = noise(u * vec2(9.0, 26.0) - vec2(uClock * 0.2, uClock * 0.42)) - 0.5;
  vec2 bend = vec2(a * 0.35 + b * 0.25, a + b * 0.7) * 0.02 * (1.0 - 0.85 * ice) / (0.6 + 0.12 * far);
  vec3 seen = texture(uMirror, gl_FragCoord.xy / uFrame + bend).rgb;
  float depth = uWater - land(vW.xz) / uScale, look = 1.0 - max(0.0, normalize(uEye - vW).y);
  vec3 deep = mix(mix(${c("#3f9aa6")}, ${c("#2f7396")}, smoothstep(0.05, 0.6, depth)), ${c("#1b2f5c")}, uNight);
  deep *= mix(1.0, 0.75 + 0.5 * sunlit(vW), 1.0 - uNight);
  vec3 col = mix(deep, seen, 0.34 + 0.6 * pow(look, 3.0));
  // Light lies on the ripples in short strokes.
  col += mix(uLit * 0.35, vec3(0.45, 0.55, 0.8) * 0.35, uNight) * smoothstep(0.25, 0.42, b + a * 0.4) * smoothstep(14.0, 3.0, far) * (1.0 - ice);
  col = mix(col, tone(vec3(0.86, 0.92, 0.97) * (0.93 + 0.1 * fbm(u * 2.2)), sunlit(vW)), ice * 0.62);
  // Two soft lines where it laps the shore.
  float lap = depth + 0.012 * sin(uClock * 0.9 + noise(u * 3.0) * 6.0) + 0.02 * a;
  float foam = smoothstep(0.022, 0.012, abs(lap - 0.012)) + 0.45 * smoothstep(0.012, 0.004, abs(lap - 0.062));
  col = mix(col, tone(vec3(1.0, 1.0, 0.97), 0.9), clamp(foam, 0.0, 1.0) * 0.75);
  o = vec4(air(col, distance(uEye, vW)), 1.0);
}`;

export const SMOKE_VERT = /* glsl */ `
${COMMON}
uniform vec3 uFlue; in vec2 position; in float iId; out vec2 vP; out float vA;
void main() {
  float k = fract(iId / 12.0 + uClock * 0.045);
  vec3 p = uFlue + vec3(k * k * 0.42 + 0.05 * sin(k * 9.0 + iId), k * 0.62, 0.12 * k) * uScale;
  vec3 right = vec3(viewMatrix[0][0], viewMatrix[1][0], viewMatrix[2][0]), up = vec3(viewMatrix[0][1], viewMatrix[1][1], viewMatrix[2][1]);
  p += (right * position.x + up * position.y) * uScale * (0.018 + 0.085 * k);
  vP = position; vA = smoothstep(0.0, 0.1, k) * (1.0 - k) * 0.5;
  p = mix(uFlue, p, uGrow);
  gl_Position = projectionMatrix * viewMatrix * vec4(p, 1.0);
}`;
export const SMOKE_FRAG = /* glsl */ `
${COMMON}
in vec2 vP; in float vA; out vec4 o;
void main() { float a = vA * smoothstep(1.0, 0.35, length(vP)); o = vec4(mix(vec3(0.92, 0.93, 0.95), vec3(0.1, 0.13, 0.22), uNight), a); }`;

/** Pollen, petals, leaves or snow by day; fireflies after dark, unless it snows. */
export const MOTE_VERT = /* glsl */ `
${COMMON}
uniform float uDrift, uShare; in vec2 position; in vec4 iRnd; out vec2 vP; out float vA, vFly;
void main() {
  vFly = uNight * (1.0 - uSnow);
  float falls = step(0.5, uDrift) * (1.0 - vFly);
  float a = iRnd.x * 6.2832, r = sqrt(iRnd.y) * mix(1.5, 2.8, falls), t = uBlow * (0.12 + 0.1 * iRnd.z);
  vec2 g = vec2(cos(a), sin(a)) * r + vec2(sin(t * 2.1 + iRnd.w * 9.0), cos(t * 1.7 + iRnd.z * 9.0)) * 0.14;
  float k = fract(iRnd.z * 7.0 + uBlow * (0.035 + 0.03 * iRnd.w));
  g += falls * vec2(k * (0.7 + 3.4 * uGale) - (0.3 + 1.7 * uGale), 0.1 * sin(k * 20.0 + iRnd.x * 9.0));
  float y = mix(0.05 + iRnd.z * mix(1.3, 0.5, uNight) + 0.05 * sin(t * 5.0 + iRnd.x * 20.0), (1.0 - k) * 3.2, falls);
  vec3 p = vec3(g.x, 0.0, g.y) * uScale; p.y = max(land(p.xz), uWater * uScale) + y * uScale;
  vec3 right = vec3(viewMatrix[0][0], viewMatrix[1][0], viewMatrix[2][0]), up = vec3(viewMatrix[0][1], viewMatrix[1][1], viewMatrix[2][1]);
  float turn = (uBlow * (0.6 + iRnd.w) + iRnd.x * 6.0) * step(0.5, uDrift);
  vec2 q = mat2(cos(turn), sin(turn), -sin(turn), cos(turn)) * (position * vec2(1.0, mix(1.0, 0.35 + 0.35 * abs(sin(turn * 1.3)), step(1.5, uDrift) * falls)));
  float size = mix(uDrift < 0.5 ? 0.0055 : uDrift < 1.5 ? 0.009 : 0.0165, 0.017, vFly) * (0.7 + 0.6 * iRnd.y) * step(fract(iRnd.w * 13.7), mix(uShare, 0.2, vFly * step(uShare, 0.999)));
  p += (right * q.x + up * q.y) * uScale * size * smoothstep(0.9, 2.6, distance(p, uEye) / uScale);
  vP = position; vA = mix(uDrift < 0.5 ? 0.55 : smoothstep(0.0, 0.08, k) * 0.95, pow(0.5 + 0.5 * sin(uBlow * (0.7 + iRnd.w) + iRnd.x * 30.0), 3.0), vFly);
  gl_Position = projectionMatrix * viewMatrix * vec4(p, 1.0);
}`;
/** The wind itself, as a painter would draw it: a long thin stroke that sometimes turns a loop. */
export const STREAK_VERT = /* glsl */ `
${COMMON}
in vec2 position; in vec4 iRnd; out vec2 vP; out float vA;
vec3 along(float s) {
  float at = 0.35 + 0.3 * iRnd.z, x = mix(-3.4, 3.4, s), y = 0.09 * sin(s * 9.0 + iRnd.x * 30.0) + 0.05 * sin(s * 21.0 + iRnd.y * 30.0);
  // One turn, for some of them.
  float k = clamp((s - at) / 0.085, 0.0, 1.0), a = k * 6.2832, R = 0.13 + 0.12 * iRnd.y, on = step(0.45, iRnd.w);
  x += on * (sin(a) * R - k * 0.35); y += on * (1.0 - cos(a)) * R;
  vec2 flow = normalize(vec2(1.0, 0.3)), side = vec2(-flow.y, flow.x);
  vec2 g = flow * x + side * mix(-1.9, 1.3, iRnd.y);
  return vec3(g.x, 0.4 + 2.0 * iRnd.z + y, g.y);
}
void main() {
  float turn = uBlow * (0.055 + 0.03 * iRnd.w) + iRnd.x, k = fract(turn), reach = 0.2 + 0.12 * iRnd.y;
  float s = k * (1.0 + reach) - reach * (1.0 - position.x);
  vec3 p = along(s) * uScale, q = along(s + 0.004) * uScale;
  p.y += max(0.0, land(uRoot.xz)); q.y += max(0.0, land(uRoot.xz));
  vec3 away = normalize(p - uEye), dir = normalize(q - p), side = normalize(cross(dir, away));
  float thin = sin(3.14159 * position.x); thin = sqrt(max(0.0, thin)) * (0.35 + 0.65 * position.x);
  p += side * position.y * uScale * 0.0085 * thin * (0.6 + 0.8 * iRnd.y);
  // More of them as it picks up, and none in still air.
  vA = smoothstep(0.0, 0.14, uGale - 0.28 - 0.5 * iRnd.w * iRnd.x) * smoothstep(0.0, 0.12, s) * smoothstep(1.0, 0.86, s) * smoothstep(1.2, 2.4, distance(p, uEye) / uScale);
  vP = vec2(position.x, position.y);
  gl_Position = projectionMatrix * viewMatrix * vec4(p, 1.0);
}`;
export const STREAK_FRAG = /* glsl */ `
${COMMON}
in vec2 vP; in float vA; out vec4 o;
void main() {
  float a = vA * smoothstep(1.0, 0.45, abs(vP.y)) * smoothstep(0.0, 0.35, vP.x);
  if (a < 0.004) discard;
  o = vec4(mix(vec3(1.0, 1.0, 0.98), vec3(0.62, 0.74, 0.95), uNight), a * mix(0.72, 0.4, uNight));
}`;

export const MOTE_FRAG = /* glsl */ `
${COMMON}
uniform vec3 uMote; uniform float uDrift; in vec2 vP; in float vA, vFly; out vec4 o;
void main() {
  float r = length(vP); if (r > 1.0) discard;
  float day = uDrift < 0.5 ? smoothstep(1.0, 0.4, r) * 0.7 : smoothstep(1.0, 0.8, r), night = exp(-r * r * 26.0) * 3.0 + 0.26 * (1.0 - r) * (1.0 - r);
  o = vec4(mix(uMote * mix(1.0, 0.55, uNight), vec3(1.0, 0.86, 0.3), vFly), mix(day, night, vFly) * vA);
}`;

/** Roots that leave the foot of the trunk and dive into the hill. Sizes are in trunk widths. */
export const ROOT_VERT = /* glsl */ `
${COMMON}
uniform float uFoot;
in vec3 aCenter, aSide; in vec3 aData; out vec3 vN, vW; out float vGlow, vDead, vTurn, vFocus, vR, vS;
void main() {
  vec2 p = uRoot.xz + aCenter.xz * uFoot;
  vR = aData.x * uFoot; vTurn = aData.y * 3.0; vS = aData.z * uFoot; vN = aSide; vGlow = 0.0; vDead = 0.0; vFocus = 0.0;
  vW = vec3(p.x, land(p) + aCenter.y * uFoot, p.y) + aSide * vR;
  gl_Position = projectionMatrix * viewMatrix * vec4(vW, 1.0);
}`;

/** The swing hangs from a real limb, and appears once that limb has grown out. */
export const SWING_VERT = /* glsl */ `
${COMMON}
uniform vec4 uSwing; in vec3 position, normal, color; in float aLamp; out vec3 vW, vN, vC; out float vLamp, vHot;
void main() {
  vec3 top = uRoot + vec3(uSwing.x, uSwing.y + uLift, uSwing.z);
  float seat = land(top.xz) + uScale * 0.1, drop = top.y - seat;
  float on = smoothstep(0.0, 0.8, uTime - uSwing.w) * step(uScale * 0.25, drop), a = 0.11 * sin(uClock * 1.15) + (0.05 + 0.3 * uGale) * (gust(top.xz) - 0.4), k = 1.0 - position.y;
  vW = vec3(top.x, mix(seat, top.y, position.y), top.z) + vec3(position.x, 0.0, position.z) * uScale * 0.05 * on;
  vW += vec3(0.35, 0.0, 1.0) * sin(a) * drop * k * on; vW.y += (1.0 - cos(a)) * drop * k + (1.0 - on) * drop * k;
  vN = normal; vC = color; vLamp = 0.0; vHot = 0.0;
  gl_Position = projectionMatrix * viewMatrix * vec4(vW, 1.0);
}`;

/** A few birds crossing far behind the tree, by day. */
export const BIRD_VERT = /* glsl */ `
${COMMON}
in vec3 position; in vec4 iRnd; out vec3 vCol;
void main() {
  float flock = floor(iRnd.w * 2.0), k = fract(uClock * 0.011 + flock * 0.5);
  float flap = sin(uClock * (7.0 + iRnd.z * 2.0) + iRnd.x * 6.0) * (0.55 + 0.45 * sin(uClock * 0.6 + iRnd.y * 9.0));
  vec3 p = vec3(mix(-11.0, 11.0, k) + iRnd.x * 1.5, 3.1 + flock * 0.9 + iRnd.y * 0.7 + 0.25 * sin(k * 9.0 + iRnd.z), -9.0 + iRnd.z * 1.2) * uScale;
  p += vec3(position.x, abs(position.z) * flap * 0.8, position.z) * uScale * 0.12 * (1.0 - uNight) * (1.0 - smoothstep(0.4, 0.8, uSnow));
  vCol = air(vec3(0.12, 0.15, 0.2), distance(uEye, p) * 0.6);
  gl_Position = projectionMatrix * viewMatrix * vec4(p, 1.0);
}`;

export const QUAD_VERT = /* glsl */ `in vec3 position; out vec2 vUv; void main() { vUv = position.xy * 0.5 + 0.5; gl_Position = vec4(position.xy, 0.0, 1.0); }`;
/** The same, at the far end of the scene. */
export const FAR_VERT = QUAD_VERT.replace("0.0, 1.0); }", "1.0, 1.0); }");

/** Cumulus, painted once into a panorama. Billows come from cells, so edges scallop like cauliflower. */
export const CLOUD_FRAG = /* glsl */ `
precision highp float; in vec2 vUv; out vec4 o;
uniform float uNight, uLayer, uSeed; uniform vec2 uSpan; uniform vec3 uCloud[4];
${NOISE}
float wrap(vec2 p, float n) { p.x = mod(p.x, n); return hash(p + uLayer * 17.0 + uSeed); }
float rolling(vec2 p, float n) {
  vec2 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f);
  return mix(mix(wrap(i, n), wrap(i + vec2(1, 0), n), f.x), mix(wrap(i + vec2(0, 1), n), wrap(i + vec2(1, 1), n), f.x), f.y);
}
float billow(vec2 p, float n) {
  vec2 i = floor(p), f = fract(p); float sum = 0.0;
  for (int x = -1; x <= 1; x++) for (int y = -1; y <= 1; y++) {
    vec2 g = vec2(x, y), q = i + g;
    vec2 at = g + vec2(wrap(q, n), wrap(q + 41.0, n)) * 0.8 - f;
    sum += exp(-7.0 * dot(at, at) / (0.6 + 0.6 * wrap(q + 73.0, n)));
  }
  return clamp(1.0 + log(sum + 1e-4) / 7.0, 0.0, 1.0); // lobes melt into each other instead of creasing
}
/** Height of cloud above the paper; below zero is sky. Fine lobes shape the edge; coarse ones carry the light. */
float body(vec2 uv, float fine) {
  float el = uv.y * 6.2832;
  vec2 w = uv + (vec2(rolling(uv * 90.0, 90.0), rolling(uv * 90.0 + 30.5, 90.0)) - 0.5) * 0.006;
  float p = billow(w * 46.0, 46.0) * 0.46 + billow(w * 112.0, 112.0) * 0.3 + (billow(w * 260.0, 260.0) * 0.16 + billow(w * 560.0, 560.0) * 0.08) * fine;
  if (uLayer < 0.5) {
    // Towers standing on the horizon, with open sky between.
    float tower = rolling(vec2(uv.x * 9.0, 3.0), 9.0) * 0.62 + rolling(vec2(uv.x * 26.0, 8.0), 26.0) * 0.38;
    float top = 0.03 + 0.25 * smoothstep(0.42, 0.82, tower);
    return (top - el) * 4.4 + (p - 0.58) * 1.15;
  }
  // Loose clouds with flat undersides.
  float lane = floor(el / 0.15), y = fract(el / 0.15);
  float patchy = rolling(vec2(uv.x * 17.0, lane * 5.0 + 1.0), 17.0) * 0.7 + rolling(vec2(uv.x * 43.0, lane * 9.0 + 4.0), 43.0) * 0.3;
  float arch = 1.0 - abs(y - 0.3) / mix(0.2, 0.62, step(0.3, y));
  return (patchy - 0.75) * 3.0 + arch * 0.7 - 0.5 + (p - 0.55) * 0.9 - smoothstep(0.9, 1.15, el) - (1.0 - smoothstep(0.16, 0.24, el));
}
void main() {
  vec2 uv = vec2(vUv.x, mix(uSpan.x, uSpan.y, vUv.y) / 6.2832);
  float a = smoothstep(0.0, 0.05, body(uv, 1.0));
  if (a <= 0.0) { o = vec4(0.0); return; }
  float el = uv.y * 6.2832, e = 0.0012, h = body(uv, 0.25);
  vec2 slope = vec2(h - body(uv + vec2(e, 0.0), 0.25), h - body(uv + vec2(0.0, e), 0.25)) / e * 0.0034;
  float lit = dot(normalize(vec3(slope, 0.55)), normalize(vec3(0.6, 0.72, 0.35)));
  // Thin near the crown and thick below, so tops glow and undersides settle into blue.
  lit = lit * 0.75 + 0.42 * exp(-max(0.0, h) * 1.5) - 0.08;
  vec3 shade = uCloud[0], mid = uCloud[1], sun = uCloud[2];
  vec3 day = mix(shade, mid, smoothstep(-0.15, 0.3, lit)); day = mix(day, sun, smoothstep(0.25, 0.6, lit));
  day = mix(day, uCloud[3], (1.0 - smoothstep(0.02, 0.14, el)) * 0.75);
  vec3 dusk = mix(${c("#22305f")}, ${c("#3c4f88")}, smoothstep(-0.1, 0.35, lit)); dusk = mix(dusk, ${c("#8496cd")}, smoothstep(0.4, 0.8, lit) * 0.7);
  dusk = mix(dusk, ${c("#33497f")}, (1.0 - smoothstep(0.02, 0.14, el)) * 0.75);
  o = vec4(mix(day, dusk, uNight), a);
}`;

export const SKY_FRAG = /* glsl */ `
precision highp float; in vec2 vUv; out vec4 o;
uniform vec3 uRight, uUp, uAhead, uDisc, uAir; uniform float uNight, uClock, uBlow, uSeed; uniform vec3 uSky[4]; uniform vec3 uNear, uFar; uniform vec2 uSpan; uniform sampler2D uBank, uLoose;
${NOISE}
vec4 layer(sampler2D s, float az, float el, float drift) {
  float y = (el - uSpan.x) / (uSpan.y - uSpan.x);
  // Explicit gradients keep the seam behind the viewer from smearing.
  vec2 uv = vec2(az / 6.2832 + drift, y), d = vec2(0.00004);
  return textureGrad(s, vec2(fract(uv.x), clamp(y, 0.0, 1.0)), vec2(d.x, 0), vec2(0, d.y)) * step(0.0, y) * (1.0 - smoothstep(0.9, 1.0, y));
}
float ridge(vec2 d, float f, float seed) { return noise(d * f + seed) * 0.6 + noise(d * f * 2.3 + seed * 2.0) * 0.27 + noise(d * f * 5.7 + seed) * 0.13; }
void main() {
  vec2 p = vUv * 2.0 - 1.0;
  vec3 r = normalize(uAhead + uRight * p.x + uUp * p.y);
  float el = asin(clamp(r.y, -1.0, 1.0)), az = atan(r.x, -r.z) + 3.14159;
  vec2 d = normalize(r.xz);
  vec3 day = mix(uSky[0], uSky[1], smoothstep(0.0, 0.2, el)); day = mix(day, uSky[2], smoothstep(0.12, 0.62, el)); day = mix(day, uSky[3], smoothstep(0.55, 1.3, el));
  vec3 night = mix(${c("#46639b")}, ${c("#22346b")}, smoothstep(0.0, 0.25, el)); night = mix(night, ${c("#101b42")}, smoothstep(0.15, 0.75, el));
  vec3 col = mix(day, night, uNight);
  float s = max(0.0, dot(r, uDisc)), moon = acos(clamp(s, 0.0, 1.0));
  col += mix(vec3(1.0, 0.9, 0.62) * 0.2 * pow(s, 6.0), vec3(0.4, 0.5, 0.8) * 0.22 * pow(s, 14.0), uNight);
  if (uNight > 0.5) {
    vec2 g = vec2(az * cos(el), el) * 95.0, i = floor(g); float h = hash(i);
    vec2 q = fract(g) - 0.5 - (vec2(hash(i + 3.0), hash(i + 9.0)) - 0.5) * 0.6;
    float big = hash(i + 21.0);
    col += step(0.8, h) * vec3(0.85, 0.92, 1.0) * smoothstep(0.05 + 0.1 * big * big, 0.0, length(q)) * (0.6 + 0.4 * sin(uClock * (1.0 + 2.0 * h) + h * 90.0)) * smoothstep(0.03, 0.3, el) * (0.5 + big);
  }
  vec4 loose = layer(uLoose, az, el, uBlow * 0.00042), bank = layer(uBank, az, el, uBlow * 0.00018);
  col = mix(col, bank.rgb, bank.a);
  if (uNight > 0.5) {
    col = mix(col, ${c("#ffeebd")} * 1.02 * (0.86 + 0.14 * noise(r.xy * 60.0)), smoothstep(0.029, 0.0278, moon));
    col += vec3(0.5, 0.6, 0.85) * 0.3 * exp(-moon * 9.0);
  }
  col = mix(col, loose.rgb, loose.a);
  // Three ranges, each paler with distance.
  for (int i = 0; i < 3; i++) {
    float k = float(i), top = mix(0.078, 0.022, k / 2.0) * (0.7 + 0.75 * fract(uSeed * 0.37)) * pow(ridge(d, 3.4 + k * 2.6 + 2.0 * fract(uSeed * 0.61), 4.0 + k * 9.0 + uSeed), 1.5) * mix(2.5, 2.9, k / 2.0);
    vec3 far = mix(mix(uFar, uNear, k / 2.0), mix(${c("#33477d")}, ${c("#1d3358")}, k / 2.0), uNight);
    far = mix(uAir, far, 0.45 + 0.55 * smoothstep(-0.02, top, el));
    far *= 0.95 + 0.1 * noise(vec2(az * 60.0, el * 90.0));
    col = mix(col, far, smoothstep(top + 0.0012, top - 0.0012, el));
  }
  o = vec4(col, 1.0);
}`;

/**
 * The brush. Around each pixel, four overlapping quarters are averaged and the calmest one wins,
 * which lays colour down in flat dabs while keeping edges. (Kuwahara's filter.)
 */
/** Taps of a round brush, sorted into the four quarters between the axes and the four half-axes they share. */
const TAPS = (() => {
  const line = (x: number, y: number, to: string) => `c = min(texture(uImage, vUv + vec2(${x}, ${y}) * uPixel).rgb, 4.0) - o0; ${to} += c; ${to}q += c * c;`;
  const out: string[] = [];
  for (let y = -3; y <= 3; y++) for (let x = -3; x <= 3; x++) if ((x || y) && x * x + y * y <= 12) out.push(line(x, y, x && y ? (y < 0 ? (x < 0 ? "a" : "b") : x < 0 ? "c0" : "d") : x ? (x < 0 ? "l" : "r") : y < 0 ? "u" : "n"));
  return out.join("\n  ");
})();
export const BRUSH_FRAG = /* glsl */ `
precision highp float; precision highp sampler2D;
uniform sampler2D uImage; uniform highp vec2 uPixel; in highp vec2 vUv; out vec4 o;
vec4 quarter(vec3 m, vec3 q) {
  m /= 13.0; vec3 v = abs(q / 13.0 - m * m);
 float k = 900.0 * (v.r + v.g + v.b);
  k = 1.0 / (1.0 + k * k * k) + 1e-5;
  return vec4(m * k, k);
}
void main() {
  vec3 o0 = min(texture(uImage, vUv).rgb, 4.0), c;
  vec3 a = vec3(0), b = a, c0 = a, d = a, l = a, r = a, u = a, n = a, aq = a, bq = a, c0q = a, dq = a, lq = a, rq = a, uq = a, nq = a;
  ${TAPS}
  vec4 s = quarter(a + l + u, aq + lq + uq) + quarter(b + r + u, bq + rq + uq) + quarter(c0 + l + n, c0q + lq + nq) + quarter(d + r + n, dq + rq + nq);
  o = vec4(o0 + s.rgb / s.w, 1.0);
}`;
export const GLOW_FRAG = /* glsl */ `
precision highp float; precision highp sampler2D;
uniform sampler2D uImage; uniform vec2 uStep; uniform float uCut; in vec2 vUv; out vec4 o;
void main() {
  vec3 sum = vec3(0.0); float w = 0.0;
  for (int i = -9; i <= 9; i++) {
    float k = exp(-float(i * i) / 32.0);
    vec3 s = texture(uImage, vUv + uStep * float(i)).rgb;
    float top = max(s.r, max(s.g, s.b));
    sum += s * max(0.0, top - uCut) / max(top, 1e-4) * k; w += k; // cut by brightness, keep the hue
  }
  o = vec4(sum / w, 1.0);
}`;
export const FINAL_FRAG = /* glsl */ `
precision highp float; precision highp sampler2D;
uniform sampler2D uImage, uGlow; uniform float uBloom, uNight; uniform vec2 uSize; in vec2 vUv; out vec4 o;
${NOISE}
void main() {
  vec3 col = texture(uImage, vUv).rgb + texture(uGlow, vUv).rgb * uBloom;
  // Soft shoulder, so highlights turn to cream instead of clipping.
  col = mix(col, 1.0 - exp(-col * 1.25), smoothstep(0.95, 2.0, col));
  col = pow(clamp(col, 0.0, 1.0), vec3(1.0 / 2.2));
  col = mix(col, smoothstep(0.0, 1.0, col), 0.16);
  vec2 g = gl_FragCoord.xy / uSize.y * 1000.0;
  float tooth = noise(g * 0.9) * 0.6 + noise(g * 0.31) * 0.4 - 0.5;
  col *= 1.0 + tooth * 0.045;
  vec2 q = vUv - 0.5; col *= 1.0 - dot(q, q) * mix(0.16, 0.5, uNight);
  col += (hash(gl_FragCoord.xy) - 0.5) / 255.0;
  o = vec4(col, 1.0);
}`;
