/**
 * Each garden's own tune: a key, a pace, a run of chords and a few small phrases, all from one number.
 * What happens in the garden decides how much of it is played, by whom, and from where.
 */
import { dice } from "./place";

/** Semitones above the tonic, bass first. `bend` moves notes of the scale that would rub against it. */
interface Chord { bass: number; tones: number[]; bend?: Record<number, number> }
const I: Chord = { bass: 0, tones: [4, 7, 11, 14] }, HOME: Chord = { bass: 0, tones: [4, 7, 9, 14] }, II: Chord = { bass: 2, tones: [5, 9, 12, 16] }, III: Chord = { bass: 4, tones: [7, 11, 14, 16] };
const IV: Chord = { bass: 5, tones: [9, 12, 16, 19] }, V: Chord = { bass: 7, tones: [12, 14, 17, 21], bend: { 11: 12 } }, VI: Chord = { bass: 9, tones: [12, 16, 19, 23] };
/** Two borrowed ones, for a little ache. */
const WARM: Chord = { bass: 4, tones: [8, 11, 14, 16], bend: { 7: 8 } }, DUSK: Chord = { bass: 5, tones: [8, 12, 14, 19], bend: { 9: 8, 11: 12 } };
const RUNS: Chord[][] = [
  [IV, V, III, VI, II, V, I, HOME], [I, III, VI, IV, II, DUSK, I, V], [VI, IV, I, V, IV, WARM, VI, V],
  [I, IV, III, VI, II, V, WARM, VI], [IV, III, II, I, IV, DUSK, III, VI], [I, VI, II, V, III, VI, IV, V],
];
/** Where a phrase of two bars puts its notes, in eighths. */
const RHYTHMS = [[0, 3, 4, 6, 8, 11, 12], [0, 2, 3, 4, 7, 8, 12], [2, 3, 4, 6, 8, 10, 11, 12], [0, 4, 5, 6, 8, 14], [0, 3, 6, 8, 10, 12], [1, 2, 4, 7, 8, 11, 12]];
/** Which of the chord's notes the left hand rocks through: 0 is the bass. */
const ROCKS = [[0, 2, 3, 4, 3, 2, 4, 3], [0, 1, 3, 2, 4, 2, 3, 1], [0, 3, 2, 4, 1, 3, 2, 4], [0, 2, 4, 3, 1, 2, 4, 2]];
const MAJOR = [0, 2, 4, 5, 7, 9, 11];

export interface Bar { bass: number; /** Four notes in the middle of the keyboard, low to high. */ tones: number[]; /** The scale while this chord lasts, as pitch classes. */ scale: number[]; rock: number[] }
export interface Song {
  /** Seconds for an eighth. */
  eighth: number;
  bar(i: number): Bar;
  /** The melody's note at an eighth, or null. `weight` is how much it matters, 1 for the ones that carry the tune. */
  tune(step: number): { note: number; weight: number } | null;
  /** The nearest note that fits, to one `up` steps up a five-note scale. */
  near(up: number, bar: number): number;
  end: number[];
}

export function songOf(seed: number): Song {
  const roll = dice((Math.imul(seed ^ (seed >>> 15), 0x2c1b3c6d) ^ (seed >>> 9)) >>> 0), any = <T,>(list: T[]) => list[Math.floor(roll() * list.length)];
  roll(); roll();
  const tonic = any([48, 50, 51, 53, 55, 57, 58]), eighth = 60 / (68 + 12 * roll()) / 2, first = Math.floor(roll() * RUNS.length), hop = 1 + Math.floor(roll() * (RUNS.length - 1)), rock = Math.floor(roll() * ROCKS.length);
  const phrase = () => {
    const rhythm = any(RHYTHMS), peak = 0.3 + 0.4 * roll(), rise = 2 + Math.floor(roll() * 3), start = Math.floor(roll() * 3);
    let last = start;
    return rhythm.map((at, i) => {
      const u = i / (rhythm.length - 1), arch = start + rise * (u < peak ? u / peak : 1 - (u - peak) / (1 - peak)), want = Math.round(arch + (roll() - 0.5) * 2.4);
      last = Math.max(last - 3, Math.min(last + 3, want === last ? want + (roll() < 0.5 ? 1 : -1) : want));
      return { at, up: last };
    });
  };
  const phrases = Array.from({ length: 6 }, phrase);
  const fold = (n: number, low: number) => low + ((((n - low) % 12) + 12) % 12);
  const chordAt = (i: number) => RUNS[(first + Math.floor(i / 8) * hop) % RUNS.length][i % 8];
  /** Four notes close together, but never two a semitone apart: the lower one moves up out of the way. */
  const voice = (notes: number[]) => {
    const out = notes.map((n) => fold(n, 55)).sort((a, b) => a - b);
    for (let k = 0; k < 4; k++) { const i = out.findIndex((n, j) => out[j + 1] - n === 1); if (i < 0) break; out[i] += 12; out.sort((a, b) => a - b); }
    return out;
  };
  const bars = new Map<number, Bar>();
  const bar = (i: number): Bar => {
    const had = bars.get(i);
    if (had) return had;
    const c = chordAt(i), pcs = (n: number) => (tonic + n) % 12;
    const out = { bass: fold(tonic + c.bass, 34), tones: voice(c.tones.map((n) => tonic + n)), scale: MAJOR.map((n) => pcs(c.bend?.[n] ?? n)), rock: ROCKS[(rock + Math.floor(i / 2)) % ROCKS.length] };
    bars.set(i, out);
    return out;
  };
  /** The closest note to `n` whose pitch class is allowed. */
  const snap = (n: number, allowed: number[]) => {
    for (let d = 0; d < 7; d++) for (const s of [-d, d]) if (allowed.includes((((n + s) % 12) + 12) % 12)) return n + s;
    return n;
  };
  /** A step of the major scale as a note, counted from the tonic nearest the middle of the melody. */
  const top = fold(tonic, 62), degree = (k: number) => top + 12 * Math.floor(k / 7) + MAJOR[((k % 7) + 7) % 7];
  const lines = new Map<number, Map<number, { note: number; weight: number }>>();
  /** Two bars of tune. The second phrase answers the first: same rhythm, a little higher, then home. */
  const line = (pair: number) => {
    const had = lines.get(pair);
    if (had) return had;
    const section = Math.floor(pair / 4), form = [0, 1, 2, 0][pair % 4], base = phrases[(section * 2 + (form === 2 ? 1 : 0)) % phrases.length], out = new Map<number, { note: number; weight: number }>();
    let was = 0;
    base.forEach(({ at, up }, i) => {
      const b = bar(pair * 2 + (at >> 3)), end = i === base.length - 1, strong = at % 4 === 0 || end, chord = b.tones.map((n) => n % 12), k = up + (form === 1 ? 1 : 0) + (section % 2 ? 1 : 0) - (form === 1 && i > base.length - 3 ? 2 : 0);
      let note = snap(degree(k), strong ? chord : b.scale);
      // It keeps moving, the way its shape was already going.
      if (note === was) { const way = i && up < base[i - 1].up ? -1 : 1; note = snap(note + 2 * way, b.scale); if (note === was) note = snap(note + 3 * way, b.scale); }
      was = note;
      out.set(at, { note, weight: at % 8 === 0 ? 1 : strong ? 0.8 : at % 2 ? 0.45 : 0.6 });
    });
    lines.set(pair, out);
    return out;
  };
  return {
    eighth, bar,
    tune: (step) => line(Math.floor(step / 16)).get(step % 16) ?? null,
    near(up, i) {
      const b = bar(i), five = [0, 1, 2, 4, 5];
      return snap(degree(five[((up % 5) + 5) % 5] + 7 * Math.floor(up / 5)), up % 2 ? b.scale : b.tones.map((n) => n % 12));
    },
    end: [tonic - 12, tonic - 5, tonic + 4, tonic + 7, tonic + 14, tonic + 19, tonic + 28].map((n) => n + (tonic > 54 ? -12 : 0) + 12),
  };
}
