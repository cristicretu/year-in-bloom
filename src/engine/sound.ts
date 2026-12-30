/**
 * The score. Weather and a slow chord progression run underneath, and every commit plays a note:
 * its directory picks the pitch, its size the weight. Everything is synthesised, so nothing is downloaded.
 */
import type { Mode } from "./theme";

/** One bar each: F, G, E minor, A minor, D minor, G, C, C. Bass first, then the voicing. */
const BARS = [
  [41, 57, 60, 64, 67], [43, 55, 59, 62, 69], [40, 55, 59, 62, 67], [45, 57, 60, 64, 67],
  [38, 57, 60, 65, 69], [43, 57, 60, 62, 67], [36, 55, 59, 64, 67], [36, 55, 60, 62, 67],
];
const SCALE = [0, 2, 4, 7, 9];
const EIGHTH = 60 / 76 / 2;
const hz = (n: number) => 440 * 2 ** ((n - 69) / 12);

export class Sound {
  readonly ctx: AudioContext;
  /** Present when recording: the mix as a stream instead of through the speakers. */
  readonly stream?: MediaStream;
  private out: GainNode;
  private dry: GainNode;
  private hall: GainNode;
  private day: GainNode;
  private night: GainNode;
  private noise: AudioBuffer;
  private slot = 0;
  private next = 0;
  private timer = 0;
  private waiting: { seed: number; size: number }[] = [];
  private nextCall = 0;
  private mode: Mode = "light";
  private birds: { at: number; pitch: number; pan: number } = { at: 0, pitch: 3000, pan: 0 };

  constructor(tape = false) {
    const c = (this.ctx = new AudioContext());
    this.out = c.createGain();
    this.out.gain.value = 0;
    const glue = c.createDynamicsCompressor();
    glue.threshold.value = -16;
    glue.ratio.value = 3;
    this.out.connect(glue);
    if (tape) {
      const dest = c.createMediaStreamDestination();
      glue.connect(dest);
      this.stream = dest.stream;
    } else glue.connect(c.destination);

    this.noise = c.createBuffer(2, c.sampleRate * 6, c.sampleRate);
    for (let ch = 0; ch < 2; ch++) {
      // Paul Kellet's pink noise, crossfaded so the loop has no seam.
      const d = this.noise.getChannelData(ch);
      let a = 0, b = 0, e = 0;
      for (let i = 0; i < d.length; i++) {
        const w = Math.random() * 2 - 1;
        a = 0.99765 * a + w * 0.099; b = 0.963 * b + w * 0.2965; e = 0.57 * e + w * 1.0527;
        d[i] = (a + b + e + w * 0.1848) * 0.16;
      }
      const n = c.sampleRate / 2;
      for (let i = 0; i < n; i++) d[i] = d[i] * (i / n) + d[d.length - n + i] * (1 - i / n);
    }

    this.dry = c.createGain();
    this.dry.connect(this.out);
    const room = c.createConvolver();
    const len = Math.floor(c.sampleRate * 3.4), tail = c.createBuffer(2, len, c.sampleRate);
    for (let ch = 0; ch < 2; ch++) {
      const d = tail.getChannelData(ch);
      let low = 0;
      for (let i = 0; i < len; i++) {
        const u = i / len;
        // Highs die first, as they do in a wooden room.
        low += (Math.random() * 2 - 1 - low) * (0.62 * (1 - u) ** 2 + 0.06);
        d[i] = low * (1 - u) ** 2.6 * Math.min(1, i / 500);
      }
    }
    room.buffer = tail;
    this.hall = c.createGain();
    this.hall.gain.value = 0.85;
    this.hall.connect(room);
    room.connect(this.out);

    // Wind: two bands of the same noise, breathing at different rates.
    this.wind(320, 0.5, 0.15, 0.07);
    this.wind(1500, 0.7, 0.022, 0.11);
    this.day = c.createGain();
    this.night = c.createGain();
    this.day.connect(this.out);
    this.night.connect(this.out);
    this.crickets();
    this.setMode("light");
  }

  private wind(freq: number, q: number, level: number, rate: number) {
    const c = this.ctx, src = c.createBufferSource(), band = c.createBiquadFilter(), g = c.createGain(), lfo = c.createOscillator(), depth = c.createGain(), sweep = c.createGain();
    src.buffer = this.noise;
    src.loop = true;
    src.loopEnd = 5.5;
    band.type = "bandpass";
    band.frequency.value = freq;
    band.Q.value = q;
    g.gain.value = level;
    lfo.frequency.value = rate;
    depth.gain.value = level * 0.6;
    sweep.gain.value = freq * 0.3;
    lfo.connect(depth).connect(g.gain);
    lfo.connect(sweep).connect(band.frequency);
    src.connect(band).connect(g).connect(this.out);
    src.start();
    lfo.start();
  }

  private crickets() {
    const c = this.ctx;
    for (const [freq, rate, slow, pan, level] of [[4150, 27, 0.9, -0.6, 0.011], [4520, 31, 1.25, 0.55, 0.008], [3880, 24, 0.55, 0.1, 0.006]]) {
      const tone = c.createOscillator(), trill = c.createOscillator(), beat = c.createOscillator(), a = c.createGain(), b = c.createGain(), p = c.createStereoPanner(), ta = c.createGain(), tb = c.createGain();
      tone.frequency.value = freq;
      trill.frequency.value = rate;
      beat.frequency.value = slow;
      a.gain.value = 0.5; ta.gain.value = 0.5;
      b.gain.value = level * 0.5; tb.gain.value = level * 0.5;
      p.pan.value = pan;
      trill.connect(ta).connect(a.gain);
      beat.connect(tb).connect(b.gain);
      tone.connect(a).connect(b).connect(p).connect(this.night);
      tone.start(); trill.start(); beat.start();
    }
  }

  setMode(mode: Mode) {
    this.mode = mode;
    const t = this.ctx.currentTime;
    this.day.gain.setTargetAtTime(mode === "light" ? 1 : 0, t, 0.6);
    this.night.gain.setTargetAtTime(mode === "dark" ? 1 : 0, t, 0.6);
  }

  async start() {
    await this.ctx.resume();
    const t = this.ctx.currentTime;
    this.out.gain.cancelScheduledValues(t);
    this.out.gain.setTargetAtTime(0.68, t, 0.5);
    this.next = Math.max(this.next, t + 0.15);
    this.nextCall = t + 1.5;
    clearInterval(this.timer);
    this.timer = window.setInterval(() => this.pump(), 60);
  }
  /** `fade` is in seconds, to about a third of the level. */
  stop(fade = 0.12) {
    const t = this.ctx.currentTime;
    this.out.gain.cancelScheduledValues(t);
    this.out.gain.setTargetAtTime(0, t, fade);
    clearInterval(this.timer);
    this.waiting = [];
    window.setTimeout(() => this.timer && this.out.gain.value < 0.02 && void this.ctx.suspend().catch(() => {}), 900);
  }
  close() {
    clearInterval(this.timer);
    void this.ctx.close();
  }

  /** `seed` places the note, `size` is lines changed. */
  commit(seed: number, size: number) {
    this.waiting.push({ seed, size });
    // A rush of commits becomes a flurry, not a queue.
    if (this.waiting.length > 3) this.waiting.shift();
  }

  private pump() {
    const c = this.ctx;
    // After a stall, rejoin the beat rather than rushing to catch up.
    if (this.next < c.currentTime - 0.2) this.next = c.currentTime + 0.05;
    while (this.next < c.currentTime + 0.2) {
      this.beat(this.next);
      this.next += EIGHTH;
      this.slot++;
    }
    if (c.currentTime > this.nextCall && this.mode === "light") {
      this.bird(c.currentTime + 0.05);
      this.nextCall = c.currentTime + 1.6 + Math.random() * 5.5;
    }
  }

  private beat(at: number) {
    const bar = BARS[Math.floor(this.slot / 8) % BARS.length], k = this.slot % 8;
    if (k === 0) {
      this.pad(bar.slice(1), at);
      this.key(bar[0], at, 0.3, 4.5);
    }
    if (k === 4) this.key(bar[0] + 12, at, 0.13, 3);
    // A left hand that rocks through the chord, a little late and never quite even.
    const hand = [0, 1, 2, 3, 4, 3, 2, 3][k];
    if (hand) this.key(bar[hand], at + 0.012 * Math.random(), 0.1 + 0.05 * Math.random(), 2.4);
    const n = this.waiting.splice(0, 2);
    n.forEach((w, i) => {
      // Snap to the chord on the beat; wander the scale between.
      const notes = k % 4 === 0 ? bar.slice(1).map((v) => (v % 12) + 72) : SCALE.map((v) => v + 72);
      const note = notes[w.seed % notes.length] + (w.seed % 7 > 4 ? 12 : 0);
      const force = Math.min(0.5, 0.15 + Math.log1p(w.size) * 0.036);
      this.key(note, at + i * (EIGHTH / 2), force, 3.2, true);
      if (w.size > 1500 && i === 0) this.key(note - 12, at + 0.02, force * 0.7, 3.2);
    });
  }

  /** A felted upright: soft hammer, a few partials, the high ones gone first. */
  private key(note: number, at: number, force: number, hold: number, bright = false) {
    const c = this.ctx, f = hz(note), sum = c.createGain(), soft = c.createBiquadFilter(), p = c.createStereoPanner();
    soft.type = "lowpass";
    soft.frequency.setValueAtTime(Math.min(9000, f * (bright ? 7 : 4) + 500), at);
    soft.frequency.exponentialRampToValueAtTime(Math.max(300, f * 1.6), at + hold * 0.7);
    p.pan.value = Math.max(-0.45, Math.min(0.45, (note - 64) / 45));
    const partials = bright ? [1, 0.34, 0.16, 0.07] : [1, 0.42, 0.14, 0.05];
    partials.forEach((level, i) => {
      const o = c.createOscillator(), g = c.createGain(), end = at + hold / (1 + i * 0.7);
      o.frequency.value = f * (i + 1) * (1 + 0.0004 * i * i);
      o.detune.value = (Math.random() - 0.5) * 5;
      g.gain.setValueAtTime(0, at);
      g.gain.linearRampToValueAtTime(level * force * 0.5, at + 0.006 + 0.004 * i);
      g.gain.exponentialRampToValueAtTime(level * force * 0.17, at + 0.35 / (1 + i * 0.5));
      g.gain.exponentialRampToValueAtTime(0.0001, end);
      o.connect(g).connect(sum);
      o.start(at);
      o.stop(end + 0.02);
    });
    const hammer = c.createBufferSource(), thud = c.createBiquadFilter(), hg = c.createGain();
    hammer.buffer = this.noise;
    thud.type = "lowpass";
    thud.frequency.value = 900;
    hg.gain.setValueAtTime(force * 0.18, at);
    hg.gain.exponentialRampToValueAtTime(0.0001, at + 0.05);
    hammer.connect(thud).connect(hg).connect(sum);
    hammer.start(at, 1 + Math.random() * 3, 0.07);
    sum.connect(soft).connect(p);
    p.connect(this.dry);
    p.connect(this.hall);
  }

  private pad(notes: number[], at: number) {
    const c = this.ctx, long = EIGHTH * 8, g = c.createGain(), low = c.createBiquadFilter();
    low.type = "lowpass";
    low.frequency.setValueAtTime(420, at);
    low.frequency.linearRampToValueAtTime(880, at + long * 0.6);
    low.frequency.linearRampToValueAtTime(420, at + long * 1.4);
    g.gain.setValueAtTime(0, at);
    g.gain.linearRampToValueAtTime(0.034, at + long * 0.45);
    g.gain.linearRampToValueAtTime(0, at + long * 1.45);
    for (const n of notes) for (const d of [-6, 5]) {
      const o = c.createOscillator();
      o.type = "triangle";
      o.frequency.value = hz(n);
      o.detune.value = d;
      o.connect(low);
      o.start(at);
      o.stop(at + long * 1.5);
    }
    low.connect(g);
    g.connect(this.dry);
    g.connect(this.hall);
  }

  /** Two or three whistled syllables; often the same bird again. */
  private bird(at: number) {
    const c = this.ctx;
    if (Math.random() < 0.45) this.birds = { at, pitch: 2300 + Math.random() * 2100, pan: Math.random() * 1.6 - 0.8 };
    const { pitch, pan } = this.birds, p = c.createStereoPanner();
    p.pan.value = pan;
    const n = 2 + Math.floor(Math.random() * 4), quick = 0.09 + Math.random() * 0.07;
    for (let i = 0; i < n; i++) {
      const o = c.createOscillator(), g = c.createGain(), t = at + i * quick * 1.35, f = pitch * (1 + 0.1 * Math.sin(i * 2.1));
      o.frequency.setValueAtTime(f * 0.92, t);
      o.frequency.exponentialRampToValueAtTime(f * (i % 2 ? 1.18 : 1.08), t + quick * 0.35);
      o.frequency.exponentialRampToValueAtTime(f * 0.84, t + quick);
      g.gain.setValueAtTime(0, t);
      g.gain.linearRampToValueAtTime(0.017, t + quick * 0.25);
      g.gain.exponentialRampToValueAtTime(0.0001, t + quick);
      o.connect(g).connect(p);
      o.start(t);
      o.stop(t + quick + 0.02);
    }
    p.connect(this.day);
    const far = c.createGain();
    far.gain.value = 0.5;
    p.connect(far).connect(this.hall);
  }
}
