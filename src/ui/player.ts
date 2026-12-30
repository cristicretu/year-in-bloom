import { frameAt, type Organism } from "../engine/organism";
import { draw, frameView, HitIndex, themes, type Mode, type Rect, type Target, type View } from "../engine/render";

export interface Hover { target: Target; x: number; y: number }
interface Events {
  tick(time: number, frame: number): void;
  playing(on: boolean): void;
  hover(h: Hover | null): void;
  moved(away: boolean): void;
}
interface Pan { z: number; x: number; y: number }

const home = (): Pan => ({ z: 1, x: 0, y: 0 });

/** Owns the canvas, the clock and the camera. React only hears about changes. */
export class Player {
  organism: Organism | null = null;
  time = 0;
  playing = false;
  speed = 1;
  private hits: HitIndex | null = null;
  private mode: Mode = "light";
  private ctx: CanvasRenderingContext2D;
  private w = 0;
  private h = 0;
  private dpr = 1;
  private pan = home();
  private goal = home();
  private away = false;
  private dirty = true;
  private raf = 0;
  private last = 0;
  private focus: Target | null = null;
  private focusShown: Target | null = null;
  private focusAmount = 0;
  private pointers = new Map<number, { x: number; y: number }>();
  private trail: { x: number; y: number; t: number }[] = [];
  private cursor: { x: number; y: number } | null = null;
  private off = new AbortController();
  private resize: ResizeObserver;

  constructor(private canvas: HTMLCanvasElement, private on: Events) {
    this.ctx = canvas.getContext("2d", { alpha: false })!;
    this.resize = new ResizeObserver(() => this.measure());
    this.resize.observe(canvas);
    this.measure();
    const o = { signal: this.off.signal };
    canvas.addEventListener("pointerdown", this.down, o);
    canvas.addEventListener("pointermove", this.move, o);
    canvas.addEventListener("pointerup", this.up, o);
    canvas.addEventListener("pointercancel", this.up, o);
    canvas.addEventListener("pointerleave", () => { this.cursor = null; this.setFocus(null); }, o);
    canvas.addEventListener("wheel", this.wheel, { ...o, passive: false });
    this.raf = requestAnimationFrame(this.loop);
  }

  destroy() {
    cancelAnimationFrame(this.raf);
    this.off.abort();
    this.resize.disconnect();
  }

  private measure() {
    this.w = this.canvas.clientWidth;
    this.h = this.canvas.clientHeight;
    this.dpr = Math.min(3, window.devicePixelRatio || 1);
    this.canvas.width = Math.round(this.w * this.dpr);
    this.canvas.height = Math.round(this.h * this.dpr);
    this.dirty = true;
  }

  show(o: Organism, autoplay: boolean) {
    this.organism = o;
    this.hits = new HitIndex(o);
    this.setFocus(null);
    this.focusShown = null;
    this.pan = home();
    this.goal = home();
    this.time = autoplay ? 0 : o.duration;
    this.setPlaying(autoplay);
    this.dirty = true;
  }
  setMode(m: Mode) { this.mode = m; this.dirty = true; }
  setPlaying(on: boolean) {
    if (!this.organism) return;
    if (on && this.time >= this.organism.duration) this.time = 0;
    this.playing = on;
    this.dirty = true;
    this.on.playing(on);
  }
  seek(t: number) {
    if (!this.organism) return;
    this.time = Math.max(0, Math.min(this.organism.duration, t));
    this.dirty = true;
  }
  /** Moves to the fully grown state of a neighbouring commit. */
  step(by: number) {
    const o = this.organism;
    if (!o) return;
    this.setPlaying(false);
    const i = Math.max(0, Math.min(o.frameTime.length - 1, frameAt(o, this.time) + by));
    this.seek(i === o.frameTime.length - 1 ? o.duration : o.frameTime[i + 1] - 0.004);
  }
  home() { this.goal = home(); this.dirty = true; }

  /** The largest clear area: under the header at full width, or tall between the corner text. */
  private area(): Rect {
    const { w, h } = this;
    const narrow = w < 720;
    const wide: Rect = { x: 32, y: narrow ? 128 : 84, w: w - 64, h: h - (narrow ? 330 : 238) };
    if (narrow || !this.organism) return wide;
    const side = Math.min(360, w * 0.27);
    const tall: Rect = { x: side, y: 72, w: w - side * 2, h: h - 72 - 84 };
    const e = this.organism.extent;
    const fit = (r: Rect) => Math.min(r.w / (e.x1 - e.x0), r.h / (e.y1 - e.y0));
    return fit(tall) > fit(wide) ? tall : wide;
  }
  private view(): View {
    const v = frameView(this.organism!, this.time, this.area());
    const { z, x, y } = this.pan;
    return { k: v.k * z, ox: v.ox * z + x, oy: v.oy * z + y };
  }

  private loop = (now: number) => {
    this.raf = requestAnimationFrame(this.loop);
    const dt = Math.min(0.1, (now - this.last) / 1000 || 0);
    this.last = now;
    const o = this.organism;
    if (!o) {
      if (this.dirty) {
        this.ctx.fillStyle = themes[this.mode].paper;
        this.ctx.fillRect(0, 0, this.canvas.width, this.canvas.height);
        this.dirty = false;
      }
      return;
    }
    if (this.playing) {
      this.time += dt * this.speed;
      if (this.time >= o.duration) {
        this.time = o.duration;
        this.setPlaying(false);
      }
      this.dirty = true;
      if (this.cursor && this.pointers.size === 0) this.probe();
    }
    const ease = 1 - Math.exp(-dt * 13);
    const { pan, goal } = this;
    const gap = Math.abs(goal.z / pan.z - 1) * 400 + Math.abs(goal.x - pan.x) + Math.abs(goal.y - pan.y);
    if (gap > 0.05) {
      pan.z += (goal.z - pan.z) * ease;
      pan.x += (goal.x - pan.x) * ease;
      pan.y += (goal.y - pan.y) * ease;
      this.dirty = true;
    }
    const away = Math.abs(goal.z - 1) > 0.01 || Math.hypot(goal.x, goal.y) > 2;
    if (away !== this.away) this.on.moved((this.away = away));
    const want = this.focus ? 1 : 0;
    if (this.focusAmount !== want) {
      const s = Math.min(1, dt / 0.13);
      this.focusAmount += Math.max(-s, Math.min(s, want - this.focusAmount));
      this.dirty = true;
    }
    if (!this.dirty) return;
    this.dirty = false;
    const v = this.view();
    draw(this.ctx, o, {
      view: { k: v.k * this.dpr, ox: v.ox * this.dpr, oy: v.oy * this.dpr },
      time: this.time, theme: themes[this.mode], px: this.dpr,
      width: this.canvas.width, height: this.canvas.height,
      focus: this.focusShown, focusAmount: this.focusAmount,
    });
    this.on.tick(this.time, frameAt(o, this.time));
  };

  private setFocus(target: Target | null) {
    const same = target?.leaf === this.focus?.leaf && target?.limb === this.focus?.limb;
    if (!same) this.dirty = true;
    this.focus = same ? this.focus : target;
    if (target && !same) this.focusShown = target;
    this.canvas.style.cursor = this.pointers.size ? "grabbing" : target ? "crosshair" : "grab";
    this.on.hover(target && this.cursor ? { target, ...this.cursor } : null);
  }
  private probe() {
    if (!this.organism || !this.hits || !this.cursor) return;
    const v = this.view();
    const { x, y } = this.cursor;
    this.setFocus(this.hits.find((x - v.ox) / v.k, (y - v.oy) / v.k, 13 / v.k, this.time));
  }

  private at(e: PointerEvent | WheelEvent) {
    const r = this.canvas.getBoundingClientRect();
    return { x: e.clientX - r.left, y: e.clientY - r.top };
  }
  private zoomAt(x: number, y: number, factor: number) {
    const g = this.goal;
    const z = Math.max(0.5, Math.min(24, g.z * factor));
    const f = z / g.z;
    this.goal = { z, x: x - (x - g.x) * f, y: y - (y - g.y) * f };
  }
  private down = (e: PointerEvent) => {
    this.canvas.setPointerCapture(e.pointerId);
    this.pointers.set(e.pointerId, this.at(e));
    this.trail = [];
    this.goal = { ...this.pan };
    if (e.pointerType === "touch" && this.pointers.size === 1) {
      this.cursor = this.at(e);
      this.probe();
    } else this.setFocus(null);
  };
  private move = (e: PointerEvent) => {
    const p = this.at(e);
    const was = this.pointers.get(e.pointerId);
    if (!was) {
      this.cursor = p;
      this.probe();
      return;
    }
    const other = [...this.pointers].find(([id]) => id !== e.pointerId)?.[1];
    if (other) {
      this.zoomAt((p.x + other.x) / 2, (p.y + other.y) / 2,
        Math.hypot(p.x - other.x, p.y - other.y) / Math.max(1, Math.hypot(was.x - other.x, was.y - other.y)));
      this.goal.x += (p.x - was.x) / 2;
      this.goal.y += (p.y - was.y) / 2;
    } else {
      this.goal.x += p.x - was.x;
      this.goal.y += p.y - was.y;
      if (this.focus) this.setFocus(null);
    }
    this.pan = { ...this.goal };
    this.dirty = true;
    this.pointers.set(e.pointerId, p);
    this.trail.push({ ...p, t: e.timeStamp });
    if (this.trail.length > 6) this.trail.shift();
  };
  private up = (e: PointerEvent) => {
    if (!this.pointers.delete(e.pointerId)) return;
    const a = this.trail[0];
    const b = this.trail[this.trail.length - 1];
    if (this.pointers.size === 0 && a && b && b.t > a.t && e.timeStamp - b.t < 60) {
      // Let go mid-movement: glide on.
      const glide = 170 / (b.t - a.t);
      this.goal.x += (b.x - a.x) * glide;
      this.goal.y += (b.y - a.y) * glide;
    }
    this.trail = [];
    this.canvas.style.cursor = "grab";
  };
  private wheel = (e: WheelEvent) => {
    e.preventDefault();
    const { x, y } = this.at(e);
    const unit = e.deltaMode === 1 ? 16 : 1;
    this.zoomAt(x, y, Math.exp(-Math.max(-160, Math.min(160, e.deltaY * unit)) * (e.ctrlKey ? 0.011 : 0.0026)));
    this.setFocus(null);
  };
}
