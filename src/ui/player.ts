import type { Garden } from "../engine/garden";
import { frameAt, type Story } from "../engine/organism";
import { homeCamera, Scene, type Camera, type Target } from "../engine/scene";
import type { Place } from "../engine/place";
import type { Mode } from "../engine/theme";

export interface Hover { target: Target; x: number; y: number }
interface Events {
  tick(time: number, frame: number): void;
  playing(on: boolean): void;
  hover(h: Hover | null): void;
  moved(away: boolean): void;
}
/** More than this many pixels is only ever seen as heat. */
const MOST = 6e6;
/** How sharp the picture is drawn, from full to the least a slow device falls back to. */
const SHARP = [1, 0.8, 0.64];
const calm = () => matchMedia("(prefers-reduced-motion: reduce)").matches;

/** Owns the clock and the camera. React only hears about changes. */
export class Player {
  story: Story | null = null;
  time = 0;
  playing = false;
  speed = 1;
  private art: Scene;
  private w = 1;
  private h = 1;
  private cam: Camera = homeCamera();
  private goal: Camera = homeCamera();
  private idle = 0;
  /** Seconds since the last commit landed, so late leaves still reach the ground. */
  private after = 0;
  private turned = 0;
  private away = false;
  private dirty = true;
  private raf = 0;
  /** Set while a video records, so the recording has the graphics card to itself. */
  resting = false;
  private last = 0;
  private focus: Target | null = null;
  private dim = 0;
  private pointers = new Map<number, { x: number; y: number }>();
  private trail: { x: number; y: number; t: number }[] = [];
  private cursor: { x: number; y: number } | null = null;
  private off = new AbortController();
  private resize: ResizeObserver;
  private sharp = 0;
  private pace: number[] = [];
  /** What a frame took before the last step down. Zero while nothing is being tried, below zero once settled. */
  private before = 0;

  constructor(private canvas: HTMLCanvasElement, private on: Events) {
    this.art = new Scene(canvas);
    // Safari colours its own bars from what is fixed to the edges of the page.
    if ("GestureEvent" in window) this.art.onEdges = (top, bottom) => { const { style } = document.documentElement; style.setProperty("--top", top); style.setProperty("--foot", bottom); };
    this.resize = new ResizeObserver(() => this.measure());
    this.resize.observe(canvas);
    this.measure();
    const o = { signal: this.off.signal };
    canvas.addEventListener("pointerdown", this.down, o);
    canvas.addEventListener("pointermove", this.move, o);
    canvas.addEventListener("pointerup", this.up, o);
    canvas.addEventListener("pointercancel", this.up, o);
    canvas.addEventListener("pointerleave", () => { this.cursor = null; this.setFocus(null); }, o);
    canvas.addEventListener("contextmenu", (e) => e.preventDefault(), o);
    canvas.addEventListener("wheel", this.wheel, { ...o, passive: false });
    this.raf = requestAnimationFrame(this.loop);
  }

  destroy() {
    cancelAnimationFrame(this.raf);
    this.off.abort();
    this.resize.disconnect();
    this.art.dispose();
  }

  private measure() {
    this.w = Math.max(1, this.canvas.clientWidth);
    this.h = Math.max(1, this.canvas.clientHeight);
    const dpr = Math.min(2, window.devicePixelRatio || 1);
    const by = dpr * Math.min(1, Math.sqrt(MOST / (this.w * this.h * dpr * dpr))) * SHARP[this.sharp];
    this.art.setSize(Math.round(this.w * by), Math.round(this.h * by));
    this.dirty = true;
  }
  /** Draws a little less sharply when the device can't keep up, unless that turns out not to help. */
  private watch(ms: number) {
    // A gap this long is the tab coming back or a garden being planted, not a slow frame.
    if (this.before < 0 || ms > 250 || this.pace.push(ms) < 45) return;
    const typical = this.pace.sort((a, b) => a - b)[22];
    this.pace = [];
    // Some devices hold every page to 30 frames a second to save power. Fewer pixels won't change that.
    if (this.before && typical > this.before * 0.88) { this.sharp--; this.before = -1; }
    else if (typical > 21 && this.sharp < SHARP.length - 1) { this.sharp++; this.before = typical; }
    else { if (this.before) this.before = -1; return; }
    this.measure();
  }

  /** The same tree data, grown somewhere else, at the same moment. */
  replant(garden: Garden, place: Place) {
    if (!this.story) return;
    this.setFocus(null);
    this.art.show(garden, place);
    this.story = garden.story;
    this.dirty = true;
  }
  show(garden: Garden, place: Place, autoplay: boolean) {
    const o = garden.story;
    this.setFocus(null);
    this.art.show(garden, place);
    this.story = o;
    this.cam = homeCamera();
    this.goal = homeCamera();
    this.turned = 0;
    this.time = autoplay ? 0 : o.duration;
    this.setPlaying(autoplay);
    this.dirty = true;
  }
  /** Draws and reports once more, even when nothing moves. */
  refresh() { this.dirty = true; }
  panOf = (tree: number) => this.art.panOf(tree);
  setMode(m: Mode) { this.art.setMode(m); this.dirty = true; }
  get view(): Camera { return { ...this.cam, yaw: this.cam.yaw + 0.22 * Math.sin(this.idle * 0.09) }; }
  setPlaying(on: boolean) {
    if (!this.story) return;
    if (on && this.time >= this.story.duration) this.seek(0);
    this.playing = on;
    this.dirty = true;
    this.on.playing(on);
  }
  seek(t: number) {
    if (!this.story) return;
    this.time = Math.max(0, Math.min(this.story.duration, t));
    this.dirty = this.art.fresh = true;
  }
  /** Moves to the fully grown state of a neighbouring commit. */
  step(by: number) {
    const o = this.story;
    if (!o) return;
    this.setPlaying(false);
    const i = Math.max(0, Math.min(o.frameTime.length - 1, frameAt(o, this.time) + by));
    this.seek(i === o.frameTime.length - 1 ? o.duration : o.frameTime[i + 1] - 0.004);
  }
  home() {
    this.goal = homeCamera();
    this.turned = 0;
    this.dirty = true;
  }

  private inset() {
    return this.w < 720 ? { top: 0.15, bottom: 0.27 } : { top: 0.05, bottom: 0.1 };
  }

  private loop = (now: number) => {
    this.raf = requestAnimationFrame(this.loop);
    const gap = now - this.last, dt = Math.min(0.1, gap / 1000 || 0);
    this.last = now;
    if (this.resting) return;
    const o = this.story;
    if (!o) return;
    if (!calm()) this.watch(gap);
    else this.art.fresh = true;
    if (this.playing) {
      this.time += dt * this.speed;
      if (this.time >= o.duration) {
        this.time = o.duration;
        this.setPlaying(false);
      }
      this.dirty = true;
    }
    this.after = this.time >= o.duration ? Math.min(8, this.after + dt) : 0;
    // The viewer drifts a little to either side, as if standing there. It holds still while something is inspected.
    if (!calm()) {
      if (!this.focus && !this.pointers.size) this.idle += dt * (0.7 + 0.9 * this.art.gale);
      this.dirty = true;
    }
    const { cam, goal } = this;
    const ease = 1 - Math.exp(-dt * 11);
    for (const k of ["yaw", "pitch", "zoom", "panX", "panY"] as const) {
      const d = goal[k] - cam[k];
      if (Math.abs(d) > 1e-5) {
        cam[k] += d * ease;
        this.dirty = true;
      }
    }
    const away = Math.abs(goal.zoom - 1) > 0.02 || Math.hypot(goal.panX, goal.panY) > 0.01 || this.turned > 0.05;
    if (away !== this.away) this.on.moved((this.away = away));
    const want = this.focus ? 0.8 : 0;
    if (this.dim !== want) {
      const s = dt / 0.18;
      this.dim += Math.max(-s, Math.min(s, want - this.dim));
      this.art.setDim(this.dim);
      this.dirty = true;
    }
    if (!this.dirty) return;
    this.dirty = false;
    this.art.aim(this.time, { ...cam, yaw: cam.yaw + 0.22 * Math.sin(this.idle * 0.09) }, this.inset());
    this.art.render(this.time + (calm() ? (this.time >= o.duration ? 8 : 0) : this.after), calm() ? 8 : now / 1000);
    if (this.playing && this.cursor && !this.pointers.size) this.probe();
    this.on.tick(this.time, frameAt(o, this.time));
  };

  private setFocus(target: Target | null) {
    const same = target?.leaf === this.focus?.leaf && target?.limb === this.focus?.limb;
    if (!same) {
      this.focus = target;
      this.art.setFocus(target);
      this.dirty = true;
    }
    this.canvas.style.cursor = this.pointers.size ? "grabbing" : target ? "crosshair" : "grab";
    this.on.hover(target && this.cursor ? { target, ...this.cursor } : null);
  }
  private probe() {
    if (!this.cursor) return;
    this.setFocus(this.art.pick(this.cursor.x / this.w, this.cursor.y / this.h, this.time, 14 / this.h));
  }

  private at(e: PointerEvent | WheelEvent) {
    const r = this.canvas.getBoundingClientRect();
    return { x: e.clientX - r.left, y: e.clientY - r.top };
  }
  private zoomAt(x: number, y: number, factor: number) {
    const g = this.goal;
    const zoom = Math.max(0.55, Math.min(6, g.zoom * factor));
    const f = zoom / g.zoom;
    const cx = (x - this.w / 2) / this.h, cy = (y - this.h / 2) / this.h;
    g.panX = cx - (cx - g.panX) * f;
    g.panY = cy - (cy - g.panY) * f;
    g.zoom = zoom;
  }
  private spin(dx: number, dy: number) {
    this.goal.yaw -= dx * 0.0055;
    this.goal.pitch = Math.max(-0.12, Math.min(1.2, this.goal.pitch + dy * 0.0045));
    this.turned += (Math.abs(dx) + Math.abs(dy)) * 0.005;
  }
  private down = (e: PointerEvent) => {
    this.canvas.setPointerCapture(e.pointerId);
    this.pointers.set(e.pointerId, this.at(e));
    this.trail = [];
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
    const dx = p.x - was.x, dy = p.y - was.y;
    if (other) {
      this.zoomAt((p.x + other.x) / 2, (p.y + other.y) / 2,
        Math.hypot(p.x - other.x, p.y - other.y) / Math.max(1, Math.hypot(was.x - other.x, was.y - other.y)));
      this.goal.panX += dx / 2 / this.h;
      this.goal.panY += dy / 2 / this.h;
    } else if (e.shiftKey || e.buttons & 6) {
      this.goal.panX += dx / this.h;
      this.goal.panY += dy / this.h;
    } else {
      this.spin(dx, dy);
      this.trail.push({ ...p, t: e.timeStamp });
      if (this.trail.length > 6) this.trail.shift();
    }
    if (this.focus) this.setFocus(null);
    this.pointers.set(e.pointerId, p);
  };
  private up = (e: PointerEvent) => {
    if (!this.pointers.delete(e.pointerId)) return;
    const a = this.trail[0], b = this.trail[this.trail.length - 1];
    if (!this.pointers.size && a && b && b.t > a.t && e.timeStamp - b.t < 60) {
      // Let go mid-turn: keep turning, and settle.
      const glide = 190 / (b.t - a.t);
      this.spin((b.x - a.x) * glide, (b.y - a.y) * glide * 0.5);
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
