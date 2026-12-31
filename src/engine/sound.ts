/**
 * What the garden sounds like: a ukulele, a marimba, someone whistling and a few hands and feet, playing the
 * garden's own tune (see song.ts). Things that happen are held until the next eighth and played as notes of the
 * chord underneath, so whatever coincides belongs together, and each is heard from where it happened.
 * Everything is synthesised, so nothing is downloaded.
 */
import type { Mode } from "./theme";
import { songOf, type Song } from "./song";

/** tink: a commit. tock: work without a name. bud: a flower. bell: a very busy day. */
export type Strike = "tink" | "tock" | "bud" | "bell";
/** Something showing itself. `voice` is its place in the choir, `home` a house going up, `small` one of the little ones. */
export interface Pop { voice: number; first: boolean; home?: boolean; small?: boolean; pan: number }
/** How each voice says hello, in steps up the chord from its own note. */
const CALLS = [[0, 2], [0, 1, 3], [0, -1, 2], [0, 3], [0, 2, 1], [0, 1], [0, 0, 2]];
export interface Note { kind: Strike; /** Steps up a five-note scale, for things under the pointer. */ step: number; /** Commits or lines, for the weight. */ size: number; /** -1 left to 1 right. */ pan: number }
export type Drift = "pollen" | "petals" | "leaves" | "snow";

const MASTER = 1.32;
/** How fully each bar of eight is played, so the music breathes. */
const SWELL = [0.7, 0.76, 0.86, 0.94, 0.78, 0.88, 1, 0.94];
/** The strum: down on the beat, up between. */
const STRUM = [1, 0, 0.8, -0.6, 0, -0.75, 0.85, -0.55];
const clamp = (v: number, a: number, b: number) => Math.max(a, Math.min(b, v));
const rnd = (a: number, b: number) => a + Math.random() * (b - a);
const vary = (v: number, by: number) => v * (1 + rnd(-by, by));
const midi = (n: number) => 440 * 2 ** ((n - 69) / 12);

type Tool = "piano" | "box" | "thumb" | "bass" | "pop" | "uke" | "wood";
/** Partials as multiple, level and seconds to fade by two thirds, at middle C. */
const TOOLS: Record<Exclude<Tool, "piano">, { parts: [number, number, number][]; long: number; attack: number }> = {
  box: { parts: [[1, 1, 0.85], [2.004, 0.22, 0.5], [3.98, 0.16, 0.16], [6.1, 0.05, 0.06]], long: 2.6, attack: 0.002 },
  thumb: { parts: [[1, 1, 0.42], [2.01, 0.12, 0.2], [5.42, 0.09, 0.05], [8.9, 0.03, 0.025]], long: 1.6, attack: 0.003 },
  // Nylon strings plucked near the middle, and a wooden bar under a soft mallet.
  uke: { parts: [[1, 1, 0.34], [2, 0.62, 0.22], [3, 0.3, 0.14], [4, 0.07, 0.1], [5, 0.12, 0.07], [6, 0.08, 0.05]], long: 1.1, attack: 0.0015 },
  wood: { parts: [[1, 1, 0.3], [3.93, 0.24, 0.07], [9.2, 0.07, 0.02]], long: 1.2, attack: 0.0015 },
  // A bubble: one round tone that slides up into its note and is gone.
  pop: { parts: [[1, 1, 0.085], [2, 0.3, 0.03], [3, 0.12, 0.014]], long: 0.6, attack: 0.0015 },
  bass: { parts: [[1, 1, 0.42], [2, 0.4, 0.22], [3, 0.14, 0.1]], long: 1.6, attack: 0.006 },
};

export class Sound {
  readonly ctx: BaseAudioContext;
  /** Present when recording: the mix as a stream instead of through the speakers. */
  readonly stream?: MediaStream;
  private master: GainNode;
  private bus: GainNode;
  /** Everything that plays the tune, so it can make room for a pop. */
  private band: GainNode;
  private wind: GainNode;
  /** How fast the work is going, 0 to 1, and how much longer than written each eighth lasts because of it. */
  private pace = 0;
  private slow = 1;
  private get eighth() { return this.song.eighth * this.slow; }
  private room: GainNode;
  private echo: GainNode;
  private outside: GainNode;
  private night: GainNode;
  private noise: AudioBuffer;
  private timer = 0;
  private mode: Mode = "light";
  private drift: Drift = "pollen";
  private nextCall = 0;
  private bird = { pitch: 3000, pan: 0 };
  private song: Song = songOf(1);
  /** The next eighth to write, and when it falls. Below zero while the story stands still. */
  private step = -1;
  private due = 0;
  /** How lively the garden is, 0 to 1, eased. */
  private heat = 0;
  private want = 0;
  private waiting: Note[] = [];
  private far = 0;
  private strings: { stop: (at: number, fade: number) => void } | null = null;
  private cut = new Map<string, AudioBuffer>();
  private ends: number[] = [];
  private lastHover = 0;
  /** When the next pop may fall. */
  private free = 0;

  /** Set when the sound is written ahead for a video and worked out afterwards, on a clock moved by `advance`. */
  private ahead: OfflineAudioContext | null = null;
  private out: AudioContext | null = null;
  private clock = 0;
  private get now() { return this.ahead ? this.clock : this.ctx.currentTime; }
  private get live() { return !!this.ahead || this.ctx.state === "running"; }

  /** `tape` is true to play into a stream, or the seconds to write ahead. */
  constructor(tape: boolean | number = false) {
    if (typeof tape === "number") this.ahead = new OfflineAudioContext(2, Math.ceil(tape * 48000), 48000);
    else this.out = new AudioContext({ latencyHint: tape ? "playback" : "interactive" });
    const c = (this.ctx = this.ahead ?? this.out!);
    this.noise = c.createBuffer(1, c.sampleRate * 4, c.sampleRate);
    const d = this.noise.getChannelData(0);
    for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;

    const filter = (type: BiquadFilterType, freq: number, q: number, gain = 0) => {
      const f = c.createBiquadFilter();
      f.type = type; f.frequency.value = freq; f.Q.value = q; f.gain.value = gain;
      return f;
    };
    // Warm: a little body, a dip where the ear is most easily hurt, nothing sharp on top.
    this.bus = c.createGain();
    const glue = c.createDynamicsCompressor();
    glue.threshold.value = -22; glue.knee.value = 18; glue.ratio.value = 2.5; glue.attack.value = 0.012; glue.release.value = 0.3;
    this.band = c.createGain();
    this.band.connect(this.bus);
    this.master = c.createGain();
    this.master.gain.value = 0;
    this.bus.connect(filter("highpass", 38, 0.6)).connect(filter("peaking", 260, 0.7, 1.5)).connect(filter("peaking", 3000, 0.8, -2.5)).connect(filter("highshelf", 6500, 0.7, -3)).connect(glue).connect(this.master);
    // Straight up to two thirds, then bending, so a pile of notes never crackles.
    const lid = c.createWaveShaper();
    lid.curve = Float32Array.from({ length: 2049 }, (_, i) => { const x = i / 1024 - 1, a = Math.abs(x); return Math.sign(x) * (a < 0.65 ? a : 0.65 + 0.2 * Math.tanh((a - 0.65) / 0.2)); });
    this.master.connect(lid);
    if (tape === true) {
      const dest = this.out!.createMediaStreamDestination();
      lid.connect(dest);
      this.stream = dest.stream;
    } else lid.connect(c.destination);

    // A wooden room with the window open: a tail that darkens as it fades.
    const len = Math.floor(c.sampleRate * 3.2), tail = c.createBuffer(2, len, c.sampleRate), verb = c.createConvolver(), back = c.createGain();
    for (let ch = 0; ch < 2; ch++) {
      const w = tail.getChannelData(ch);
      let low = 0;
      for (let i = Math.floor(c.sampleRate * 0.018); i < len; i++) {
        const t = i / c.sampleRate;
        low += (0.42 * Math.exp(-t * 1.5) + 0.04) * (Math.random() * 2 - 1 - low);
        w[i] = low * Math.exp(-t / 0.78);
      }
    }
    verb.buffer = tail;
    back.gain.value = 0.5;
    this.room = c.createGain();
    this.room.connect(filter("highpass", 220, 0.7)).connect(verb).connect(back).connect(this.bus);
    // A worn tape echo, for the music box.
    this.echo = c.createGain();
    const delay = c.createDelay(2), dull = filter("lowpass", 1700, 0.5), again = c.createGain();
    delay.delayTime.value = this.song.eighth * 3; again.gain.value = 0.34;
    this.delay = delay;
    this.echo.connect(delay).connect(dull).connect(again).connect(delay);
    dull.connect(this.room);
    dull.connect(this.bus);

    this.outside = c.createGain();
    this.outside.connect(this.bus);
    // Two bands of wind that breathe at rates with no common beat.
    this.wind = c.createGain();
    this.wind.gain.value = 0.8;
    this.wind.connect(this.outside);
    for (const [freq, q, level, rate] of [[300, 0.6, 0.011, 0.071], [1100, 0.8, 0.0024, 0.113]]) {
      const src = c.createBufferSource(), band = filter("bandpass", freq, q), g = c.createGain(), a = c.createOscillator(), b = c.createOscillator(), ga = c.createGain(), gb = c.createGain(), sweep = c.createGain();
      src.buffer = this.noise; src.loop = true;
      g.gain.value = level;
      a.frequency.value = rate; b.frequency.value = rate * 2.63;
      ga.gain.value = level * 0.5; gb.gain.value = level * 0.3; sweep.gain.value = freq * 0.3;
      a.connect(ga).connect(g.gain); b.connect(gb).connect(g.gain); a.connect(sweep).connect(band.frequency);
      src.connect(band).connect(g).connect(this.wind);
      src.start(); a.start(); b.start();
    }
    this.night = c.createGain();
    this.night.gain.value = 0;
    this.night.connect(this.bus);
    for (const [freq, rate, slow, side, level] of [[4150, 27, 0.9, -0.6, 0.007], [4520, 31, 1.27, 0.55, 0.005], [3880, 24, 0.53, 0.1, 0.004]]) {
      const tone = c.createOscillator(), trill = c.createOscillator(), beat = c.createOscillator(), a = c.createGain(), b = c.createGain(), p = c.createStereoPanner(), ta = c.createGain(), tb = c.createGain();
      tone.frequency.value = freq; trill.frequency.value = rate; beat.frequency.value = slow; p.pan.value = side;
      a.gain.value = ta.gain.value = 0.5; b.gain.value = tb.gain.value = level * 0.5;
      trill.connect(ta).connect(a.gain); beat.connect(tb).connect(b.gain);
      tone.connect(a).connect(b).connect(p).connect(this.night);
      tone.start(); trill.start(); beat.start();
    }
  }
  private delay: DelayNode;

  /** The tune that belongs to a garden. */
  setSong(seed: number) {
    this.halt(0.5);
    this.song = songOf(seed);
    this.delay.delayTime.value = this.song.eighth * 3;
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
  private crickets() { this.night.gain.setTargetAtTime(this.mode === "dark" && this.drift !== "snow" ? 1 : 0, this.now, 0.8); }

  private open() {
    const t = this.now;
    this.master.gain.cancelScheduledValues(t);
    this.master.gain.setTargetAtTime(MASTER, t, 0.3);
    this.nextCall = t + 3;
  }
  async start() {
    await this.out?.resume();
    this.open();
    clearInterval(this.timer);
    this.timer = window.setInterval(() => { this.write(); this.idle(); }, 60);
  }
  /** Writes everything up to `to` seconds, in small steps, as when it is heard live. */
  advance(to: number) {
    if (!this.clock) this.open();
    while (this.clock < to) {
      this.clock = Math.min(to, this.clock + 0.06);
      this.write();
      this.idle();
    }
  }
  /** What was written, as sound. */
  render() { return this.ahead!.startRendering(); }
  /** `fade` is in seconds, to about a third of the level. */
  stop(fade = 0.12) {
    this.master.gain.cancelScheduledValues(this.now);
    this.master.gain.setTargetAtTime(0, this.now, fade);
    clearInterval(this.timer);
    this.halt(fade * 3);
    const { out } = this;
    if (out) window.setTimeout(() => this.master.gain.value < 0.02 && out.state === "running" && void out.suspend().catch(() => {}), 900);
  }
  close() {
    clearInterval(this.timer);
    void this.out?.close();
  }

  /** One step of the story, `u` of the way through it. `heat` is how busy it was, and `pace` how fast the weeks around it went, 0 to 1. */
  play(notes: Note[], pops: Pop[], u: number, heat: number, pace: number) {
    if (!this.live) return;
    if (this.step < 0) {
      this.step = 0;
      this.slow = 1.08 - 0.22 * pace;
      this.due = this.now + 0.08;
      this.heat = heat;
    }
    this.far = u;
    this.pace = pace;
    this.breeze(0.8 + 7 * pace ** 1.5, 0.8);
    this.want = Math.max(this.want, heat);
    for (const n of notes) if (n.kind !== "tink" && n.kind !== "tock") this.waiting.push(n); else this.last[n.kind] = n;
    for (const p of [...pops].sort((a, b) => Number(b.first) - Number(a.first) || Number(a.small ?? false) - Number(b.small ?? false))) this.pop(p);
  }
  /**
   * These can't wait for the beat, or they come loose from what they belong to. They take the next sixteenth,
   * and a crowd goes twice as fast, like corn in a pan. No new repo or house is left out; the others give way.
   */
  private pop(p: Pop) {
    const now = this.now, half = this.eighth / 2, soon = now + 0.012;
    let t = this.due;
    while (t - half > soon) t -= half;
    while (t < soon) t += half;
    const crowd = this.free > t + 0.01;
    if (crowd) { if (!p.first || (p.small && this.free > now + 0.5)) return; t = this.free; }
    this.free = t + (p.first ? half / 2 : half);
    this.hello(p, t, p.first && !crowd);
  }
  /** `whole` is the full greeting, and otherwise only its first note. */
  private hello({ voice, first, home, small, pan }: Pop, t: number, whole: boolean) {
    const { tones } = this.song.bar(Math.floor(Math.max(0, this.step - (t < this.due ? 1 : 0)) / 8)), at = (k: number) => tones[((k % 4) + 4) % 4] + 12 * Math.floor(k / 4);
    // The tune steps back for a moment.
    const room = this.band.gain, deep = small ? 0.8 : first ? 0.5 : 0.65;
    room.cancelScheduledValues(t);
    room.setTargetAtTime(deep, t, 0.008);
    room.setTargetAtTime(1, t + (whole && !small ? 0.2 : 0.07), 0.16);
    if (home) { this.tap(t, pan); this.sound("pop", at(0), t, 0.6, pan, 0.25); return; }
    const level = (first ? 0.56 : 0.4) * (small ? 0.5 : 1) * 1.03 ** voice; // the high ones are over sooner
    (whole && !small ? CALLS[voice % CALLS.length] : [0]).forEach((up, i) => this.sound("pop", at(voice + 4 + up), t + i * this.eighth * 0.25, vary(level * (i ? 0.8 : 1), 0.08), pan, 0.25));
  }
  /** Someone under the pointer says who they are. */
  greet(voice: number, pan: number) {
    if (this.live) this.hello({ voice, first: true, pan }, this.now + 0.004, true);
  }
  private last: Partial<Record<Strike, Note>> = {};
  /** Something under the pointer. */
  hover(step: number, kind: Strike, pan: number) {
    const now = this.now;
    if (!this.live || now < this.lastHover) return;
    this.lastHover = now + 0.05;
    this.sound(kind === "tock" ? "thumb" : "box", this.song.near(kind === "tock" ? step - 5 : step, Math.floor(Math.max(0, this.step) / 8)), now + 0.004, kind === "tock" ? 0.3 : 0.2, pan, 0.4);
  }
  private breeze(level: number, ease: number) { this.wind.gain.setTargetAtTime(level, this.now, ease); }
  /** The story has stopped. If it got to its end, so does the tune. */
  rest() {
    if (this.step < 0) return;
    const at = this.due;
    this.breeze(1.4, 1.5);
    const done = this.far > 0.97;
    this.halt(done ? 2.4 : 1.1);
    if (!done || !this.live) return;
    this.song.end.forEach((n, i) => this.sound(i > 4 ? "box" : i ? "piano" : "bass", n, at + i * 0.085 + 0.012 * i * i, i > 4 ? 0.2 : i ? 0.34 : 0.42, (i - 3) * 0.12, 0.6));
  }
  private halt(fade: number) {
    this.strings?.stop(this.now, fade);
    this.strings = null;
    this.step = -1;
    this.waiting = [];
    this.last = {};
    this.want = this.heat = this.free = 0;
  }

  /** Writes the eighths that are about to be heard. */
  private write() {
    if (this.step < 0 || !this.live) return;
    const now = this.now;
    // After a stall, carry on from here instead of rushing to catch up.
    if (this.due < now - 0.3) this.due = now + 0.05;
    while (this.due < now + 0.16) {
      this.bar(this.step, this.due);
      this.step++;
      this.slow += (1.08 - 0.22 * this.pace - this.slow) * 0.06;
      this.due += this.eighth * (this.step % 2 ? 1.2 : 0.8); // a skip in its step
    }
  }
  private bar(step: number, t: number) {
    const { song } = this, pos = step % 8, at = Math.floor(step / 8), bar = song.bar(at), all = [bar.bass, ...bar.tones];
    this.heat += (this.want - this.heat) * (this.want > this.heat ? 0.5 : 0.16);
    this.want *= 0.55;
    const h = this.heat * SWELL[at % 8], soft = (v: number) => vary(v, 0.12), late = () => t + rnd(0, 0.014);
    if (pos === 0) {
      this.delay.delayTime.setTargetAtTime(this.eighth * 3, t, 0.4);
      this.chord(bar.tones, bar.bass, t);
    }
    // Root and fifth, stepping along.
    if (pos === 0 || pos === 4) this.sound("bass", bar.bass + (pos ? 7 : 0) + (bar.bass < 38 ? 12 : 0), late(), soft(pos ? 0.2 : 0.27), 0, 0.08);
    const strum = STRUM[pos], strings = bar.tones.map((n) => (n < 60 ? n + 12 : n)).sort((a, b) => a - b);
    if (strum && (pos % 2 === 0 || h > 0.22)) (strum > 0 ? strings : strings.reverse()).forEach((n, i) => this.sound("uke", n, t + i * 0.013, soft(Math.abs(strum) * (0.075 + 0.045 * h)), -0.28, 0.16));
    // Feet, fingers and a shaker join as it gets busier.
    if (h > 0.12) this.shake(t, (pos % 2 ? 0.55 : pos % 4 === 0 ? 0.75 : 1) * (0.35 + 0.65 * h));
    if (h > 0.2 && pos % 4 === 0) this.stomp(t, 0.5 + 0.5 * h);
    if (h > 0.34 && pos % 4 === 2) this.snap(t, 0.4 + 0.6 * h);
    // The tune, for as long as there is work: four bars on wood, four whistled.
    const line = song.tune(step), from = this.last.tink ?? this.last.tock;
    if (line && from && h > 0.04) {
      const pan = from.pan * 0.5, whistled = at % 8 > 3 && h > 0.25, n = line.note;
      if (whistled) { let k = 1; while (k < 4 && !song.tune(step + k)) k++; this.whistle(n + 12, late(), k * this.eighth * 0.86, 0.05 + 0.02 * line.weight, pan); }
      this.sound("wood", n + 12, late(), soft((whistled ? 0.12 : 0.27) + 0.08 * line.weight), pan, 0.24);
      if (!whistled && h > 0.6 && pos % 2 === 0) { const under = [...bar.tones, ...bar.tones.map((k) => k + 12)].filter((k) => n + 12 - k > 2 && n + 12 - k < 10).sort((a, b) => b - a)[0]; if (under) this.sound("wood", under, late(), soft(0.11), -pan, 0.24); }
      if (line.weight > 0.9 && at % 2) this.sound("box", n + 24, late(), soft(0.05), -pan, 0.5);
    }
    // Unnamed work keeps time on a thumb piano, low and off the beat.
    if (this.last.tock && pos % 2 && Math.random() < 0.15 + 0.55 * h) this.sound("thumb", all[1 + ((pos * 3 + at) % 4)], late(), soft(0.13), this.last.tock.pan * 0.8, 0.3);
    if (pos % 4 === 3) this.last = {};

    // Then what was waiting: one thing an eighth, the rarest first.
    const next = this.waiting.sort((a, b) => Number(b.kind === "bell") - Number(a.kind === "bell")).shift();
    this.waiting = this.waiting.filter((n) => n.kind !== "bud").slice(0, 4);
    if (!next) return;
    if (next.kind === "bell") [0, 2, 3].forEach((i) => this.sound("box", bar.tones[i] + (i ? 12 : 24), t + i * 0.03, soft(0.15), next.pan + (i - 1.5) * 0.2, 0.7));
    else this.sound("box", bar.tones[step % 4] + 12, late(), soft(0.05), next.pan, 0.6);
  }

  /** One note, cut once for each pitch and kept. */
  private take(tool: Tool, note: number) {
    const id = `${tool} ${note}`, had = this.cut.get(id);
    if (had) return had;
    const { ctx: c } = this, sr = c.sampleRate, f = midi(note), piano = tool === "piano", kit = piano ? null : TOOLS[tool], long = piano ? 3.6 : kit!.long, n = Math.floor(sr * long), b = c.createBuffer(1, n, sr), out = b.getChannelData(0), low = (261.6 / f) ** 0.45;
    // Felt over the hammers: few overtones, each a little sharp, on two strings not quite in tune.
    const parts: [number, number, number][] = piano ? Array.from({ length: 9 }, (_, i) => { const k = i + 1; return [k * Math.sqrt(1 + 0.0005 * k * k), Math.exp(-(k - 1) * 0.6) * Math.exp((-k * f) / 5200), 1.25 / (1 + 0.45 * (k - 1))]; }) : kit!.parts;
    if (tool === "pop") {
      const lip = 0.6 * low ** 0.2;
      let turn = 0;
      for (let i = 0; i < n; i++) {
        const t = i / sr;
        turn += (2 * Math.PI * f * (1 - lip * Math.exp(-t / 0.013))) / sr;
        for (const [mul, level, ring] of parts) out[i] += level * Math.sin(turn * mul) * Math.exp(-t / (ring * low));
      }
    } else for (const [mul, level, ring] of parts) for (const side of piano ? [-0.35, 0.35] : [0]) {
      const w = (2 * Math.PI * f * mul * 2 ** (side / 1200)) / sr, k = 2 * Math.cos(w);
      if (w > 2.6) continue;
      let y1 = 0, y2 = -Math.sin(w), slow = level * (piano ? 0.36 : 1), fast = piano ? level * 0.64 : 0;
      const ds = Math.exp(-1 / (sr * ring * low * (piano ? 1.3 : 1))), df = Math.exp(-1 / (sr * ring * low * 0.26));
      for (let i = 0; i < n; i++) { out[i] += y1 * (slow + fast); const y = k * y1 - y2; y2 = y1; y1 = y; slow *= ds; fast *= df; }
    }
    const up = Math.floor(sr * (piano ? 0.007 : kit!.attack)), off = Math.floor(sr * 0.25);
    let thud = 0;
    for (let i = 0; i < n; i++) {
      out[i] *= (i < up ? 0.5 - 0.5 * Math.cos((Math.PI * i) / up) : 1) * Math.min(1, (n - i) / off) * (piano ? 0.42 : 0.5);
      if (piano && i < sr * 0.06) { thud += 0.05 * (Math.random() * 2 - 1 - thud); out[i] += thud * 0.35 * Math.exp(-i / (sr * 0.014)); }
    }
    this.cut.set(id, b);
    return b;
  }
  private sound(tool: Tool, note: number, t: number, level: number, pan: number, send: number) {
    const c = this.ctx, { now } = this;
    this.ends = this.ends.filter((e) => e > now);
    if (this.ends.length > 60) return;
    const src = c.createBufferSource(), g = c.createGain(), p = c.createStereoPanner(), s = c.createGain(), dull = c.createBiquadFilter();
    src.buffer = this.take(tool, note);
    src.playbackRate.value = 2 ** (rnd(-3, 3) / 1200);
    // Softer notes are darker ones.
    dull.type = "lowpass"; dull.Q.value = 0.3; dull.frequency.value = tool === "piano" ? 1000 + 6400 * level : tool === "pop" ? 9000 : tool === "uke" ? 3400 + 9000 * level : 5200;
    g.gain.value = level;
    p.pan.value = clamp(pan, -1, 1) * 0.7;
    s.gain.value = send;
    src.connect(dull).connect(g).connect(p).connect(tool === "pop" ? this.bus : this.band);
    p.connect(s).connect(this.room);
    if (tool === "box") s.connect(this.echo);
    src.onended = () => [src, dull, g, p, s].forEach((n) => n.disconnect());
    this.ends.push(t + (tool === "uke" || tool === "wood" ? 0.6 : 1.4));
    src.start(Math.max(now, t));
  }
  private shake(t: number, level: number) {
    const v = this.voice(0.32, 0.08), w = this.hiss(v, t, 0.09, "highpass", 5200, 0.7).g;
    w.setValueAtTime(0, t); w.linearRampToValueAtTime(0.03 * vary(level, 0.15), t + 0.012); w.setTargetAtTime(0, t + 0.014, 0.018);
  }
  private snap(t: number, level: number) {
    const v = this.voice(-0.15, 0.3);
    for (const [at, k] of [[0, 0.6], [0.011, 1]]) { const w = this.hiss(v, t + at, 0.12, "bandpass", vary(1900, 0.06), 1.6).g; w.setValueAtTime(0, t + at); w.linearRampToValueAtTime(0.085 * level * k, t + at + 0.0015); w.setTargetAtTime(0, t + at + 0.003, k < 1 ? 0.004 : 0.022); }
  }
  /** A foot on a wooden floor. */
  private stomp(t: number, level: number) {
    const v = this.voice(0, 0.06), o = this.ctx.createOscillator(), g = this.ctx.createGain();
    o.frequency.setValueAtTime(118, t); o.frequency.exponentialRampToValueAtTime(58, t + 0.07);
    g.gain.setValueAtTime(0, t); g.gain.linearRampToValueAtTime(0.24 * level, t + 0.004); g.gain.setTargetAtTime(0, t + 0.02, 0.045);
    o.connect(g).connect(v.out); v.nodes.push(g); v.own(o, t, t + 0.35);
  }
  /** Someone whistling along: it slides into the note and wavers once it is there. */
  private whistle(note: number, t: number, long: number, level: number, pan: number) {
    const c = this.ctx, v = this.voice(pan, 0.4), o = c.createOscillator(), g = c.createGain(), waver = c.createOscillator(), deep = c.createGain(), f = midi(note), from = this.lips || f;
    o.frequency.setValueAtTime(f * Math.max(0.94, Math.min(1.06, from / f)), t); o.frequency.setTargetAtTime(f, t, 0.018);
    waver.frequency.value = 5.6; deep.gain.setValueAtTime(0, t); deep.gain.linearRampToValueAtTime(f * 0.007, t + 0.22);
    waver.connect(deep).connect(o.frequency);
    g.gain.setValueAtTime(0, t); g.gain.linearRampToValueAtTime(level, t + 0.035); g.gain.setValueAtTime(level, t + Math.max(0.04, long - 0.05)); g.gain.linearRampToValueAtTime(0, t + long + 0.03);
    o.connect(g).connect(v.out); v.nodes.push(g, deep);
    v.own(o, t, t + long + 0.05); v.own(waver, t, t + long + 0.05);
    const air = this.hiss(v, t, long + 0.05, "bandpass", f, 5).g; air.setValueAtTime(0, t); air.linearRampToValueAtTime(level * 0.09, t + 0.03); air.setTargetAtTime(0, t + long - 0.03, 0.02);
    this.lips = f;
  }
  private lips = 0;
  /** Knuckles on a wooden door. */
  private tap(t: number, pan: number) {
    const v = this.voice(pan, 0.3);
    for (const [at, level] of [[0, 0.05], [0.09, 0.035]]) {
      const w = this.hiss(v, t + at, 0.09, "bandpass", vary(420, 0.12), 2.2).g;
      w.setValueAtTime(0, t + at);
      w.linearRampToValueAtTime(level, t + at + 0.002);
      w.setTargetAtTime(0, t + at + 0.003, 0.014);
    }
  }
  /** Strings under everything: the new chord swells while the old one leaves. */
  private chord(tones: number[], bass: number, t: number) {
    this.strings?.stop(t, 1.5);
    const c = this.ctx, g = c.createGain(), low = c.createBiquadFilter(), sway = c.createOscillator(), depth = c.createGain(), send = c.createGain(), list: OscillatorNode[] = [sway], level = 0.55 + 0.45 * this.heat;
    low.type = "lowpass"; low.frequency.value = 620 + 420 * this.heat; low.Q.value = 0.2;
    sway.frequency.value = rnd(0.13, 0.22); depth.gain.value = 130;
    sway.connect(depth).connect(low.frequency);
    [bass + 12, ...tones].forEach((n, k) => {
      for (const side of [-1, 1]) {
        const o = c.createOscillator(), a = c.createGain(), p = c.createStereoPanner();
        o.type = "sawtooth";
        o.frequency.value = midi(n);
        o.detune.value = side * rnd(3, 7);
        a.gain.value = (k ? 0.006 : 0.007) * level;
        p.pan.value = side * (0.25 + 0.12 * k);
        o.connect(a).connect(p).connect(low);
        list.push(o);
      }
    });
    g.gain.setValueAtTime(0, t);
    g.gain.setTargetAtTime(1, t, 0.55);
    send.gain.value = 0.55;
    low.connect(g).connect(this.band);
    g.connect(send).connect(this.room);
    list.forEach((o) => o.start(t));
    list[1].onended = () => [g, low, depth, send].forEach((n) => n.disconnect());
    this.strings = { stop: (at, fade) => {
      g.gain.cancelScheduledValues(at);
      g.gain.setTargetAtTime(0, at, fade / 3);
      list.forEach((o) => o.stop(at + fade * 2.2));
    } };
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

  private idle() {
    const now = this.now;
    if (now < this.nextCall) return;
    this.nextCall = now + rnd(4, 12);
    if (this.drift === "leaves" && Math.random() < 0.6) this.fall();
    else if (this.mode === "light" && this.drift !== "snow") this.call(now + 0.05);
  }
  /** A leaf snaps loose and side-slips down. */
  private fall() {
    const t = this.now + 0.02, dur = rnd(0.7, 1.2), v = this.voice(rnd(-0.9, 0.9), 0.3), w = this.hiss(v, t, dur + 0.3, "bandpass", 900, 1.1), hz = rnd(5, 9), n = 24, peak = rnd(0.007, 0.013);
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
    if (Math.random() < 0.55) this.bird = { pitch: midi(this.song.near(10 + Math.floor(rnd(0, 5)), Math.floor(Math.max(0, this.step) / 8)) + 12), pan: rnd(-0.9, 0.9) };
    const c = this.ctx, { pan } = this.bird, v = this.voice(pan, 0.6), n = 1 + Math.floor(Math.random() * 5), quick = rnd(0.07, 0.15), bend = rnd(-0.12, 0.16);
    let t = at;
    for (let i = 0; i < n; i++) {
      const o = c.createOscillator(), g = c.createGain(), f = this.bird.pitch * (1 + bend * Math.sin(i * 2.1)), long = quick * rnd(0.7, 1.3);
      o.frequency.setValueAtTime(f * 0.92, t);
      o.frequency.exponentialRampToValueAtTime(f * rnd(1.04, 1.2), t + long * 0.35);
      o.frequency.exponentialRampToValueAtTime(f * 0.84, t + long);
      g.gain.setValueAtTime(0, t);
      g.gain.linearRampToValueAtTime(rnd(0.0035, 0.007), t + long * 0.25);
      g.gain.exponentialRampToValueAtTime(0.0001, t + long);
      o.connect(g).connect(v.out);
      v.nodes.push(g);
      v.own(o, t, t + long + 0.02);
      t += long * rnd(1.15, 1.7);
    }
  }
}
