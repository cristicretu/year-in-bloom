/** Builds things out of flat-coloured triangles. */
import * as THREE from "three";

/** What a surface is, besides its colour. */
export const PLAIN = 0, LAMP = 1, FALLS = 2, EYE = 3, ROPE = 4, DYED = 5, FLESH = 6, TURF = -1;

/** Collects flat-coloured triangles, drawn in the frame of whatever is being built. */
export class Kit {
  private pos: number[] = []; private nor: number[] = []; private col: number[] = []; private lamp: number[] = []; private spin: number[] = []; private seat: number[] = [];
  private at = new THREE.Vector3(); private cs = 1; private sn = 0; private u = 1; private lean = 0;
  /** What follows grows out of this point, from this moment. */
  private root = [0, 0, 0, -20];
  /** Marks what follows as turning with the windmill's sails. */
  turning = 0;
  /** What a surface is when nothing else is said. */
  usual = PLAIN;
  /** `lean` tips it sideways, for houses nobody measured. */
  place(x: number, y: number, z: number, turn: number, unit: number, lean = 0) {
    this.at.set(x, y, z); this.cs = Math.cos(turn); this.sn = Math.sin(turn); this.u = unit; this.lean = lean;
  }
  born(at: number, x = this.at.x, y = this.at.y, z = this.at.z) { this.root = [x, y, z, at]; }
  world(x: number, y: number, z: number) {
    x += this.lean * y;
    return new THREE.Vector3(x * this.cs + z * this.sn, y, -x * this.sn + z * this.cs).multiplyScalar(this.u).add(this.at);
  }
  tri(pts: number[][], color: string, glow = 0) {
    const c = new THREE.Color(color), [a, b, d] = pts.map((p) => this.world(p[0], p[1], p[2]));
    const n = new THREE.Vector3().crossVectors(b.clone().sub(a), d.clone().sub(a)).normalize();
    for (const p of [a, b, d]) { this.pos.push(p.x, p.y, p.z); this.nor.push(n.x, n.y, n.z); this.col.push(c.r, c.g, c.b); this.lamp.push(glow || this.usual); this.spin.push(this.turning); this.seat.push(...this.root); }
  }
  quad(a: number[], b: number[], c: number[], d: number[], color: string, glow = 0) { this.tri([a, b, c], color, glow); this.tri([a, c, d], color, glow); }
  box(x: number, y: number, z: number, w: number, h: number, d: number, color: string, glow = 0) {
    const X = x + w, Y = y + h, Z = z + d;
    this.quad([x, y, Z], [X, y, Z], [X, Y, Z], [x, Y, Z], color, glow);
    this.quad([X, y, z], [x, y, z], [x, Y, z], [X, Y, z], color, glow);
    this.quad([X, y, Z], [X, y, z], [X, Y, z], [X, Y, Z], color, glow);
    this.quad([x, y, z], [x, y, Z], [x, Y, Z], [x, Y, z], color, glow);
    this.quad([x, Y, Z], [X, Y, Z], [X, Y, z], [x, Y, z], color, glow);
  }
  /** A turned shape: radius and height pairs from the bottom up, coloured per band. */
  lathe(x: number, z: number, profile: [number, number][], colors: string[], sides = 12, glow = 0) {
    for (let i = 0; i + 1 < profile.length; i++) {
      const [r, y] = profile[i], [R, Y] = profile[i + 1], color = colors[Math.min(i, colors.length - 1)];
      for (let j = 0; j < sides; j++) {
        const a = (j / sides) * Math.PI * 2, b = ((j + 1) / sides) * Math.PI * 2;
        const p = (q: number, t: number, h: number) => [x + Math.sin(t) * q, h, z + Math.cos(t) * q];
        this.quad(p(r, a, y), p(r, b, y), p(R, b, Y), p(R, a, Y), color, glow);
      }
    }
  }
  /** A lumpy ball: boulders, fleece. */
  lump(x: number, y: number, z: number, w: number, h: number, d: number, color: string, rough: number, roll: () => number, glow = 0, fine = 1) {
    const g = new THREE.IcosahedronGeometry(1, fine), p = g.getAttribute("position"), seen = new Map<string, number>();
    const pts: number[][] = [];
    for (let i = 0; i < p.count; i++) {
      const key = [p.getX(i), p.getY(i), p.getZ(i)].map((v) => v.toFixed(2)).join();
      if (!seen.has(key)) seen.set(key, 1 - rough * roll());
      const k = seen.get(key)!;
      pts.push([x + p.getX(i) * w * k, y + p.getY(i) * h * k, z + p.getZ(i) * d * k]);
    }
    for (let i = 0; i < pts.length; i += 3) this.tri(pts.slice(i, i + 3), color, glow);
    g.dispose();
  }
  private smooth(pts: number[][], normals: number[][], color: THREE.Color, glow: number) {
    const o = this.world(0, 0, 0);
    pts.forEach((p, i) => {
      const w = this.world(p[0], p[1], p[2]), n = this.world(...(normals[i] as [number, number, number])).sub(o).normalize();
      this.pos.push(w.x, w.y, w.z); this.nor.push(n.x, n.y, n.z); this.col.push(color.r, color.g, color.b); this.lamp.push(glow || this.usual); this.spin.push(this.turning); this.seat.push(...this.root);
    });
  }
  /** A round body part, smoothly shaded. */
  ball(x: number, y: number, z: number, w: number, h: number, d: number, color: string, glow = 0, fine = 2) {
    const g = new THREE.IcosahedronGeometry(1, fine), p = g.getAttribute("position"), c = new THREE.Color(color);
    for (let i = 0; i < p.count; i += 3) {
      const at = [i, i + 1, i + 2].map((k) => [p.getX(k), p.getY(k), p.getZ(k)]);
      this.smooth(at.map((q) => [x + q[0] * w, y + q[1] * h, z + q[2] * d]), at.map((q) => [q[0] / w, q[1] / h, q[2] / d]), c, glow);
    }
    g.dispose();
  }
  /** A body drawn through rings: centre, then half height and half depth. `paint` colours by place along it and by angle, 0 at the back and pi at the belly. */
  loft(rings: { c: [number, number, number]; h: number; d: number }[], paint: string | ((u: number, a: number) => string), around = 18, glow = 0) {
    const n = rings.length, at = (i: number, j: number) => { const a = (j / around) * Math.PI * 2, r = rings[i]; return [r.c[0], r.c[1] + Math.cos(a) * r.h, r.c[2] + Math.sin(a) * r.d]; };
    const along = (i: number) => { const p = rings[Math.max(0, i - 1)].c, q = rings[Math.min(n - 1, i + 1)].c; return new THREE.Vector3(q[0] - p[0], q[1] - p[1], q[2] - p[2]).normalize(); };
    const side = (i: number, j: number) => { const a = (j / around) * Math.PI * 2, t = along(i), v = new THREE.Vector3(0, Math.cos(a) / Math.max(1e-3, rings[i].h), Math.sin(a) / Math.max(1e-3, rings[i].d)).normalize(); return v.addScaledVector(t, -v.dot(t)).normalize().toArray(); };
    for (let i = 0; i + 1 < n; i++) for (let j = 0; j < around; j++) {
      const c = new THREE.Color(typeof paint === "string" ? paint : paint((i + 0.5) / (n - 1), Math.abs((((j + 0.5) / around) * 2 + 1) % 2 - 1) * Math.PI));
      const q: [number, number][] = [[i, j], [i + 1, j], [i + 1, j + 1], [i, j], [i + 1, j + 1], [i, j + 1]];
      this.smooth(q.map(([a, b]) => at(a, b)), q.map(([a, b]) => side(a, b)), c, glow);
    }
  }
  /** A tapering twig through points. */
  twig(pts: [number, number, number][], thick: number, color: string) {
    for (let i = 0; i + 1 < pts.length; i++) {
      const a = new THREE.Vector3(...pts[i]), b = new THREE.Vector3(...pts[i + 1]), t = b.clone().sub(a).normalize();
      const n = new THREE.Vector3().crossVectors(t, Math.abs(t.y) < 0.9 ? new THREE.Vector3(0, 1, 0) : new THREE.Vector3(1, 0, 0)).normalize(), m = new THREE.Vector3().crossVectors(t, n);
      const at = (p: THREE.Vector3, k: number, r: number) => p.clone().addScaledVector(n, Math.cos((k / 5) * Math.PI * 2) * r).addScaledVector(m, Math.sin((k / 5) * Math.PI * 2) * r).toArray();
      const r = thick * (1 - (0.8 * i) / (pts.length - 1)), R = thick * (1 - (0.8 * (i + 1)) / (pts.length - 1));
      for (let k = 0; k < 5; k++) this.quad(at(a, k, r), at(a, k + 1, r), at(b, k + 1, R), at(b, k, R), color);
    }
  }
  geometry() {
    const g = new THREE.BufferGeometry();
    g.setAttribute("position", new THREE.Float32BufferAttribute(this.pos, 3));
    g.setAttribute("normal", new THREE.Float32BufferAttribute(this.nor, 3));
    g.setAttribute("color", new THREE.Float32BufferAttribute(this.col, 3));
    g.setAttribute("aLamp", new THREE.Float32BufferAttribute(this.lamp, 1));
    g.setAttribute("aSeat", new THREE.Float32BufferAttribute(this.seat, 4));
    g.setAttribute("aSpin", new THREE.Float32BufferAttribute(this.spin, 1));
    return g;
  }
}
/** A colour made darker, or lighter. */
export const dim = (hex: string, k: number) => `#${new THREE.Color(hex).multiplyScalar(k).getHexString()}`;
