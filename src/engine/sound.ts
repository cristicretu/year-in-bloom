/**
 * What the garden sounds like. Nothing loops: every sound answers something that just happened, and is
 * heard from where it happened. All notes come from A major pentatonic, so any overlap is in tune, and
 * each is struck a little differently. Under them one soft chord moves on with the year and never
 * comes round again. Everything is synthesised, so nothing is downloaded.
 */
import type { Mode } from "./theme";

/** tink: a commit. tock: work without a name. bud: a flower. bell: a very busy day. sprout: a new tree. */
export type Strike = "tink" | "tock" | "bud" | "bell" | "sprout";
export interface Note { kind: Strike; /** Steps of the scale above A4. */ step: number; /** Commits or lines, for the weight. */ size: number; /** -1 left to 1 right. */ pan: number }
export type Drift = "pollen" | "petals" | "leaves" | "snow";

const SCALE = [0, 2, 4, 7, 9];
const MASTER = 2.1;
/** One for each twelfth of the story, as MIDI notes, bass first. */
const CHORDS = [
  [42, 57, 61, 64], [38, 57, 61, 66], [45, 59, 61, 64], [40, 59, 64, 66], [47, 57, 61, 66], [38, 59, 64, 66],
  [45, 61, 64, 69], [37, 59, 64, 66], [42, 61, 64, 69], [38, 61, 66, 69], [40, 57, 59, 66], [33, 57, 61, 64],
];
const clamp = (v: number, a: number, b: number) => Math.max(a, Math.min(b, v));
const rnd = (a: number, b: number) => a + Math.random() * (b - a);
const vary = (v: number, by: number) => v * (1 + rnd(-by, by));
const midi = (n: number) => 440 * 2 ** ((n - 69) / 12);
/** The pitch of a step of the scale, a few cents off, as anything struck by hand is. */
const pitch = (step: number) => {
  const oct = Math.floor(step / 5);
  return 440 * 2 ** ((12 * oct + SCALE[step - oct * 5] + rnd(-0.06, 0.06)) / 12);
};

interface Limit { max: number; gap: number; next: number; ends: number[] }
const limit = (max: number, gap: number): Limit => ({ max, gap, next: 0, ends: [] });

export class Sound {
  readonly ctx: AudioContext;
  /** Present when recording: the mix as a stream instead of through the speakers. */
  readonly stream?: MediaStream;
  private master: GainNode;
  private bus: GainNode;
  private room: GainNode;
  private outside: GainNode;
  private night: GainNode;
  private noise: AudioBuffer;
  private timer = 0;
  private mode: Mode = "light";
  private drift: Drift = "pollen";
  private chord = -1;
  private pad: { g: GainNode; stop: (t: number) => void } | null = null;
  private nextCall = 0;
  private bird = { pitch: 3000, pan: 0 };
  /** Playing comes in phrases: this rises and falls slowly, and few notes get through when it is low. */
  private phase = rnd(0, 100);
  private limits = { note: limit(9, 0.085), bell: limit(2, 0.5), sprout: limit(3, 0.16), hover: limit(6, 0.03), fall: limit(3, 0.5) };
  private all = limit(26, 0);

  constructor(tape = false) {
    const c = (this.ctx = new AudioContext({ latencyHint: tape ? "playback" : "interactive" }));
    this.noise = c.createBuffer(1, c.sampleRate * 4, c.sampleRate);
    const d = this.noise.getChannelData(0);
    for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;

    const filter = (type: BiquadFilterType, freq: number, q: number, gain = 0) => {
      const f = c.createBiquadFilter();
      f.type = type; f.frequency.value = freq; f.Q.value = q; f.gain.value = gain;
      return f;
    };
    // No rumble, a dip where the ear is most easily hurt, and a gentle squeeze so overlaps blend.
    this.bus = c.createGain();
    const glue = c.createDynamicsCompressor();
    glue.threshold.value = -26; glue.knee.value = 14; glue.ratio.value = 4; glue.attack.value = 0.004; glue.release.value = 0.25;
    this.master = c.createGain();
    this.master.gain.value = 0;
    this.bus.connect(filter("highpass", 45, 0.6)).connect(filter("peaking", 3200, 0.8, -5)).connect(filter("highshelf", 7000, 0.7, -6)).connect(glue).connect(this.master);
    // Straight up to two thirds, then bending, so a pile of notes never crackles.
    const lid = c.createWaveShaper();
    lid.curve = Float32Array.from({ length: 2049 }, (_, i) => { const x = i / 1024 - 1, a = Math.abs(x); return Math.sign(x) * (a < 0.65 ? a : 0.65 + 0.2 * Math.tanh((a - 0.65) / 0.2)); });
    this.master.connect(lid);
    if (tape) {
      const dest = c.createMediaStreamDestination();
      lid.connect(dest);
      this.stream = dest.stream;
    } else lid.connect(c.destination);

    // Open air at the edge of a wood: a short tail that darkens as it fades.
    const len = Math.floor(c.sampleRate * 2.6), tail = c.createBuffer(2, len, c.sampleRate), verb = c.createConvolver(), back = c.createGain();
    for (let ch = 0; ch < 2; ch++) {
      const w = tail.getChannelData(ch);
      let low = 0;
      for (let i = Math.floor(c.sampleRate * 0.014); i < len; i++) {
        const t = i / c.sampleRate;
        low += (0.55 * Math.exp(-t * 1.8) + 0.05) * (Math.random() * 2 - 1 - low);
        w[i] = low * Math.exp(-t / 0.6);
      }
    }
    verb.buffer = tail;
    back.gain.value = 0.6;
    this.room = c.createGain();
    this.room.connect(filter("highpass", 240, 0.7)).connect(verb).connect(back).connect(this.bus);

    this.outside = c.createGain();
    this.outside.connect(this.bus);
    // Two bands of wind that breathe at rates with no common beat.
    for (const [freq, q, level, rate] of [[300, 0.6, 0.012, 0.071], [1350, 0.8, 0.0032, 0.113]]) {
      const src = c.createBufferSource(), band = filter("bandpass", freq, q), g = c.createGain(), a = c.createOscillator(), b = c.createOscillator(), ga = c.createGain(), gb = c.createGain(), sweep = c.createGain();
      src.buffer = this.noise; src.loop = true;
      g.gain.value = level;
      a.frequency.value = rate; b.frequency.value = rate * 2.63;
      ga.gain.value = level * 0.5; gb.gain.value = level * 0.3; sweep.gain.value = freq * 0.3;
      a.connect(ga).connect(g.gain); b.connect(gb).connect(g.gain); a.connect(sweep).connect(band.frequency);
      src.connect(band).connect(g).connect(this.outside);
      src.start(); a.start(); b.start();
    }
    this.night = c.createGain();
    this.night.gain.value = 0;
    this.night.connect(this.bus);
    for (const [freq, rate, slow, side, level] of [[4150, 27, 0.9, -0.6, 0.012], [4520, 31, 1.27, 0.55, 0.009], [3880, 24, 0.53, 0.1, 0.007]]) {
      const tone = c.createOscillator(), trill = c.createOscillator(), beat = c.createOscillator(), a = c.createGain(), b = c.createGain(), p = c.createStereoPanner(), ta = c.createGain(), tb = c.createGain();
      tone.frequency.value = freq; trill.frequency.value = rate; beat.frequency.value = slow; p.pan.value = side;
      a.gain.value = ta.gain.value = 0.5; b.gain.value = tb.gain.value = level * 0.5;
      trill.connect(ta).connect(a.gain); beat.connect(tb).connect(b.gain);
      tone.connect(a).connect(b).connect(p).connect(this.night);
      tone.start(); trill.start(); beat.start();
    }
  }

  setMode(mode: Mode) {
    this.mode = mode;
    this.crickets();
  }
  /** What is in the air decides who else is out: birds in the warm months, falling leaves in autumn, nobody in snow. */
  setAir(drift: Drift) {
    if (drift === this.drift) return;
    this.drift = drift;
    this.crickets();
  }
  private crickets() { this.night.gain.setTargetAtTime(this.mode === "dark" && this.drift !== "snow" ? 1 : 0, this.ctx.currentTime, 0.8); }

  async start() {
    await this.ctx.resume();
    const t = this.ctx.currentTime;
    this.master.gain.cancelScheduledValues(t);
    this.master.gain.setTargetAtTime(MASTER, t, 0.4);
    this.nextCall = t + 1.2;
    clearInterval(this.timer);
    this.timer = window.setInterval(() => this.idle(), 150);
  }
  /** `fade` is in seconds, to about a third of the level. */
  stop(fade = 0.12) {
    this.master.gain.cancelScheduledValues(this.ctx.currentTime);
    this.master.gain.setTargetAtTime(0, this.ctx.currentTime, fade);
    clearInterval(this.timer);
    this.rest();
    window.setTimeout(() => this.master.gain.value < 0.02 && this.ctx.state === "running" && void this.ctx.suspend().catch(() => {}), 900);
  }
  close() {
    clearInterval(this.timer);
    void this.ctx.close();
  }

  /** One step of the story, `u` of the way through it. */
  play(notes: Note[], u: number) {
    if (this.ctx.state !== "running") return;
    const now = this.ctx.currentTime;
    if (this.chord < 0) this.phase = 1.7 - now; // begin on a full breath
    this.turn(clamp(Math.floor(u * CHORDS.length), 0, CHORDS.length - 1));
    const breath = 0.5 + 0.32 * Math.sin((now + this.phase) * 0.83) + 0.26 * Math.sin((now + this.phase) * 1.97 + 1);
    let k = 0;
    for (const n of notes) {
      const always = n.kind === "bell" || n.kind === "sprout";
      if (!always && Math.random() > clamp(breath, 0.08, 1) * (0.45 + 0.13 * Math.log2(1 + n.size))) continue;
      if (this.strike(n, now + 0.01 + k * rnd(0.05, 0.09), n.kind === "bell" ? this.limits.bell : n.kind === "sprout" ? this.limits.sprout : this.limits.note)) k++;
    }
  }
  /** Something under the pointer. */
  hover(step: number, kind: Strike, pan: number) {
    if (this.ctx.state === "running") this.strike({ kind, step, size: 3, pan }, this.ctx.currentTime + rnd(0, 0.006), this.limits.hover);
  }
  /** The story has stopped, so the chord lets go. */
  rest() {
    this.pad?.stop(1.1);
    this.pad = null;
    this.chord = -1;
  }

  /** A slot for a voice, or false if there is already enough going on. */
  private take(l: Limit, dur: number) {
    const now = this.ctx.currentTime;
    l.ends = l.ends.filter((e) => e > now);
    this.all.ends = this.all.ends.filter((e) => e > now);
    if (now < l.next || l.ends.length >= l.max || this.all.ends.length >= this.all.max) return false;
    // The gap is never the same twice, so a steady stream doesn't become a beat.
    l.next = now + l.gap * rnd(0.6, 1.9);
    l.ends.push(now + dur);
    this.all.ends.push(now + dur);
    return true;
  }
  private voice(pan: number, send: number) {
    const c = this.ctx, out = c.createGain(), p = c.createStereoPanner(), s = c.createGain(), nodes: AudioNode[] = [out, p, s];
    p.pan.value = clamp(pan, -1, 1) * 0.65;
    s.gain.value = send;
    out.connect(p).connect(this.bus);
    p.connect(s).connect(this.room);
    let live = 0;
    const own = (src: AudioScheduledSourceNode, from: number, to: number) => {
      nodes.push(src);
      live++;
      src.onended = () => { if (!--live) for (const n of nodes) n.disconnect(); };
      if (src instanceof AudioBufferSourceNode) src.start(from, rnd(0, 2.5)); else src.start(from);
      src.stop(to);
    };
    return { out, nodes, own };
  }
  private partial(v: ReturnType<Sound["voice"]>, freq: number, t: number, peak: number, ring: number, type: OscillatorType = "sine", attack = 0.003) {
    const o = this.ctx.createOscillator(), g = this.ctx.createGain();
    o.type = type;
    o.frequency.value = freq;
    g.gain.setValueAtTime(0, t);
    g.gain.linearRampToValueAtTime(peak, t + attack);
    g.gain.setTargetAtTime(0, t + attack, ring);
    o.connect(g).connect(v.out);
    v.nodes.push(g);
    v.own(o, t, t + attack + ring * 7);
    return o;
  }
  /** Filtered noise, brought to about the same loudness whatever the band. The caller shapes it. */
  private hiss(v: ReturnType<Sound["voice"]>, t: number, dur: number, type: BiquadFilterType, freq: number, q: number) {
    const c = this.ctx, src = c.createBufferSource(), f = c.createBiquadFilter(), g = c.createGain(), up = c.createGain();
    src.buffer = this.noise;
    f.type = type; f.frequency.value = freq; f.Q.value = q;
    up.gain.value = clamp(0.5 / (0.577 * Math.sqrt((type === "bandpass" ? freq / q : freq) / (c.sampleRate / 2))), 1, 10);
    g.gain.value = 0;
    src.connect(f).connect(up).connect(g).connect(v.out);
    v.nodes.push(f, up, g);
    v.own(src, t, t + dur);
    return { f, g: g.gain };
  }

  private strike({ kind, step, size, pan }: Note, t: number, l: Limit) {
    if (!this.take(l, kind === "bell" ? 1.8 : 0.6)) return false;
    const push = 0.75 + 0.09 * Math.log2(1 + size), f = pitch(step), snow = this.drift === "snow";
    if (kind === "tock") {
      // Dry wood, an octave down, with a tap of paper on top.
      const v = this.voice(pan, 0.2), low = this.ctx.createBiquadFilter(), o = this.ctx.createOscillator(), g = this.ctx.createGain();
      low.type = "lowpass"; low.Q.value = 2.2;
      low.frequency.setValueAtTime(vary(1900, 0.2), t);
      low.frequency.setTargetAtTime(480, t, 0.035);
      o.type = "triangle";
      o.frequency.setValueAtTime(f * 0.52, t);
      o.frequency.exponentialRampToValueAtTime(f * 0.5, t + 0.02);
      g.gain.setValueAtTime(0, t);
      g.gain.linearRampToValueAtTime(vary(0.044, 0.2) * push, t + 0.002);
      g.gain.setTargetAtTime(0, t + 0.002, vary(0.06, 0.3));
      o.connect(g).connect(low).connect(v.out);
      v.nodes.push(low, g);
      v.own(o, t, t + 0.6);
      const tap = this.hiss(v, t, 0.06, "bandpass", vary(1300, 0.25), 1.4).g;
      tap.setValueAtTime(vary(0.011, 0.3), t);
      tap.setTargetAtTime(0, t, 0.008);
      return true;
    }
    if (kind === "bud") {
      const v = this.voice(pan, 0.25);
      this.partial(v, f, t, vary(0.028, 0.2), vary(0.07, 0.2));
      this.partial(v, f * 2.005, t, vary(0.005, 0.2), 0.025);
      return true;
    }
    if (kind === "sprout") {
      // A shoot coming up: it drops into its note, and two more climb out of it.
      const v = this.voice(pan, 0.35), o = this.partial(v, f * 0.5, t, 0.034, vary(0.12, 0.15), "sine", 0.004);
      o.frequency.setValueAtTime(f * 0.75, t);
      o.frequency.exponentialRampToValueAtTime(f * 0.5, t + 0.035);
      [1, 3].forEach((up, i) => this.partial(v, pitch(step - 5 + up), t + (i + 1) * rnd(0.075, 0.1), 0.02, vary(0.2, 0.2)));
      return true;
    }
    // Small glass: a pure note, an octave that fades sooner, a glint gone at once, and the touch of the mallet.
    const bell = kind === "bell", v = this.voice(pan, (bell ? 0.45 : 0.28) + (snow ? 0.16 : 0)), ring = vary(bell ? 0.5 : snow ? 0.3 : 0.21, 0.18);
    this.partial(v, f, t, vary(bell ? 0.05 : 0.036, 0.16) * push, ring);
    this.partial(v, f * 2.002, t, vary(0.009, 0.3) * push, ring * 0.4);
    this.partial(v, f * rnd(2.72, 2.8), t, vary(0.0035, 0.4), 0.03);
    const touch = this.hiss(v, t, 0.03, "lowpass", 2400, 0.5).g;
    touch.setValueAtTime(vary(0.006, 0.3), t);
    touch.setTargetAtTime(0, t, 0.004);
    if (bell) {
      this.partial(v, f * 0.5, t, 0.018, ring * 1.3, "sine", 0.012);
      const t2 = t + rnd(0.07, 0.1), up = pitch(step + (Math.random() < 0.5 ? 2 : 3));
      this.partial(v, up, t2, 0.03, ring * 0.9);
      this.partial(v, up * 2.002, t2, 0.005, ring * 0.35);
    }
    return true;
  }

  /** Moves the chord on, the old one fading under the new. */
  private turn(i: number) {
    if (i === this.chord) return;
    this.chord = i;
    this.pad?.stop(1.4);
    const c = this.ctx, t = c.currentTime, g = c.createGain(), low = c.createBiquadFilter(), sway = c.createOscillator(), depth = c.createGain(), send = c.createGain(), list: OscillatorNode[] = [sway];
    low.type = "lowpass";
    low.frequency.value = 700;
    sway.frequency.value = rnd(0.11, 0.19);
    depth.gain.value = 190;
    sway.connect(depth).connect(low.frequency);
    CHORDS[i].forEach((n, k) => {
      for (const side of k ? [-1, 1] : [0]) { // two basses would beat against each other
        const o = c.createOscillator(), a = c.createGain(), p = c.createStereoPanner();
        o.type = k ? "triangle" : "sine";
        o.frequency.value = midi(n);
        o.detune.value = side * rnd(2, 6);
        a.gain.value = k ? 0.0042 : 0.011;
        p.pan.value = side * 0.45;
        o.connect(a).connect(p).connect(low);
        list.push(o);
      }
    });
    g.gain.setValueAtTime(0, t);
    g.gain.setTargetAtTime(1, t, 0.7);
    send.gain.value = 0.3;
    low.connect(g).connect(this.bus);
    g.connect(send).connect(this.room);
    list.forEach((o) => o.start(t));
    list[1].onended = () => [g, low, depth, send].forEach((n) => n.disconnect());
    this.pad = { g, stop: (fade) => {
      const at = c.currentTime;
      g.gain.cancelScheduledValues(at);
      g.gain.setTargetAtTime(0, at, fade / 3);
      list.forEach((o) => o.stop(at + fade * 2.5));
    } };
  }

  private idle() {
    const now = this.ctx.currentTime;
    if (now < this.nextCall) return;
    this.nextCall = now + rnd(2.2, 8);
    if (this.drift === "leaves" && Math.random() < 0.6) this.fall();
    else if (this.mode === "light" && this.drift !== "snow") this.call(now + 0.05);
  }
  /** A leaf snaps loose and side-slips down. */
  private fall() {
    if (!this.take(this.limits.fall, 1.2)) return;
    const t = this.ctx.currentTime + 0.02, dur = rnd(0.7, 1.2), v = this.voice(rnd(-0.9, 0.9), 0.3), w = this.hiss(v, t, dur + 0.3, "bandpass", 900, 1.1), hz = rnd(5, 9), n = 24, peak = rnd(0.01, 0.018);
    const level = new Float32Array(n), band = new Float32Array(n);
    for (let i = 0; i < n; i++) {
      const u = i / (n - 1), sway = Math.sin(u * dur * hz * 2 * Math.PI);
      level[i] = i === n - 1 ? 0 : peak * Math.sin(Math.PI * u ** 0.7) * (0.65 + 0.35 * sway);
      band[i] = 950 * 0.45 ** u + 150 * sway;
    }
    w.g.setValueCurveAtTime(level, t, dur);
    w.f.frequency.setValueCurveAtTime(band, t, dur);
  }
  /** A few whistled syllables; sometimes the same bird again. */
  private call(at: number) {
    if (Math.random() < 0.55) this.bird = { pitch: rnd(2300, 4300), pan: rnd(-0.9, 0.9) };
    const c = this.ctx, { pan } = this.bird, v = this.voice(pan, 0.6), n = 1 + Math.floor(Math.random() * 5), quick = rnd(0.07, 0.15), bend = rnd(-0.12, 0.16);
    let t = at;
    for (let i = 0; i < n; i++) {
      const o = c.createOscillator(), g = c.createGain(), f = this.bird.pitch * (1 + bend * Math.sin(i * 2.1)), long = quick * rnd(0.7, 1.3);
      o.frequency.setValueAtTime(f * 0.92, t);
      o.frequency.exponentialRampToValueAtTime(f * rnd(1.04, 1.2), t + long * 0.35);
      o.frequency.exponentialRampToValueAtTime(f * 0.84, t + long);
      g.gain.setValueAtTime(0, t);
      g.gain.linearRampToValueAtTime(rnd(0.008, 0.015), t + long * 0.25);
      g.gain.exponentialRampToValueAtTime(0.0001, t + long);
      o.connect(g).connect(v.out);
      v.nodes.push(g);
      v.own(o, t, t + long + 0.02);
      t += long * rnd(1.15, 1.7);
    }
  }
}
