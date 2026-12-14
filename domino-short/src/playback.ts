// Plays back the baked Rapier run: transforms by sim time, the video-time ->
// sim-time map (with the slow-motion stretches) and the wavefront.
import type { Layout } from "./layout";
import { DURATION, FPS } from "./config";

export interface Bake {
  meta: { physHz: number; sampleHz: number; gravity: number; samples: number; bodies: number; dominoes: number; bellHit: number };
  tracks: number[][];
  events: { t: number; a: string; b: string; x: number; y: number; z: number; impulse: number; speed: number }[];
  fall: number[];
}

export interface Track {
  k: Int32Array;
  v: Float32Array; // 7 per record: x y z qx qy qz qw
}

export class Playback {
  tracks: Track[];
  sampleHz: number;
  constructor(public bake: Bake) {
    this.sampleHz = bake.meta.sampleHz;
    this.tracks = bake.tracks.map((flat) => {
      const n = flat.length / 8;
      const k = new Int32Array(n);
      const v = new Float32Array(n * 7);
      for (let i = 0; i < n; i++) {
        k[i] = flat[i * 8];
        for (let j = 0; j < 7; j++) v[i * 7 + j] = flat[i * 8 + 1 + j];
      }
      return { k, v };
    });
  }

  /** writes x y z qx qy qz qw of body b at sim time s into out */
  sample(b: number, s: number, out: Float32Array | number[]) {
    const tr = this.tracks[b];
    const kf = Math.max(0, s * this.sampleHz);
    const k0 = Math.floor(kf);
    // last record with k <= k0
    let lo = 0;
    let hi = tr.k.length - 1;
    while (lo < hi) {
      const mid = (lo + hi + 1) >> 1;
      if (tr.k[mid] <= k0) lo = mid;
      else hi = mid - 1;
    }
    const i = lo;
    const f = kf - k0;
    const j = i + 1 < tr.k.length && tr.k[i + 1] === k0 + 1 && tr.k[i] === k0 ? i + 1 : -1;
    const a = i * 7;
    if (j < 0 || f === 0) {
      for (let c = 0; c < 7; c++) out[c] = tr.v[a + c];
      return out;
    }
    const bb = j * 7;
    for (let c = 0; c < 3; c++) out[c] = tr.v[a + c] + (tr.v[bb + c] - tr.v[a + c]) * f;
    // nlerp the quaternion (records are 1/120 s apart, so this is close to slerp)
    let dot = 0;
    for (let c = 3; c < 7; c++) dot += tr.v[a + c] * tr.v[bb + c];
    const sg = dot < 0 ? -1 : 1;
    let len = 0;
    for (let c = 3; c < 7; c++) {
      out[c] = tr.v[a + c] + (sg * tr.v[bb + c] - tr.v[a + c]) * f;
      len += out[c] * out[c];
    }
    len = Math.sqrt(len);
    for (let c = 3; c < 7; c++) out[c] /= len;
    return out;
  }
}

/** Piecewise-linear map from video time to sim time, as [video, sim] knots. */
export type Knots = [number, number][];

export function sectionRanges(layout: Layout, bake: Bake) {
  const r: Record<string, [number, number]> = {};
  for (const [name, ids] of Object.entries(layout.sections)) {
    const f = ids.map((i) => bake.fall[i]).filter((x) => x >= 0);
    r[name] = [Math.min(...f), Math.max(...f)];
  }
  return r;
}

/**
 * Real time everywhere except: a faster middle of the long spiral, half speed
 * while the word is revealed, and 0.25x around the bell strike.
 */
export function makeTimeline(layout: Layout, bake: Bake): Knots {
  const r = sectionRanges(layout, bake);
  const bell = bake.meta.bellHit;
  const segs: { until: number; rate: number }[] = [];
  const spiralFast = { from: r.spiral[0] + 2.0, to: r.spiral[1] - 2.0 };
  const word = { from: r.word[0] - 0.4, to: r.word[1] + 0.3 };
  const slow = { from: bell - 0.5, to: bell + 0.5 };
  // rates are ramped over short stretches so speed changes are not abrupt
  const ramp = (from: number, to: number, r0: number, r1: number, steps = 6) => {
    for (let i = 1; i <= steps; i++) segs.push({ until: from + ((to - from) * i) / steps, rate: r0 + ((r1 - r0) * (i - 0.5)) / steps });
  };
  let spiralRate = 1.2;
  for (let attempt = 0; attempt < 20; attempt++) {
    segs.length = 0;
    segs.push({ until: spiralFast.from, rate: 1 });
    ramp(spiralFast.from, spiralFast.from + 1, 1, spiralRate);
    segs.push({ until: spiralFast.to - 1, rate: spiralRate });
    ramp(spiralFast.to - 1, spiralFast.to, spiralRate, 1);
    segs.push({ until: word.from - 0.6, rate: 1 });
    ramp(word.from - 0.6, word.from, 1, 0.5);
    segs.push({ until: word.to, rate: 0.5 });
    ramp(word.to, word.to + 0.5, 0.5, 1);
    segs.push({ until: slow.from - 0.5, rate: 1 });
    ramp(slow.from - 0.5, slow.from, 1, 0.25);
    segs.push({ until: slow.to, rate: 0.25 });
    ramp(slow.to, slow.to + 0.6, 0.25, 1);
    // video used so far
    let T = 0;
    let S = 0;
    for (const s of segs) {
      T += (s.until - S) / s.rate;
      S = s.until;
    }
    if (DURATION - T >= 3.6) break;
    spiralRate += 0.1;
  }
  const knots: Knots = [[0, 0]];
  let T = 0;
  let S = 0;
  for (const s of segs) {
    T += (s.until - S) / s.rate;
    S = s.until;
    knots.push([T, S]);
  }
  knots.push([DURATION, S + (DURATION - T)]);
  return knots.map(([a, b]) => [Math.round(a * 1e4) / 1e4, Math.round(b * 1e4) / 1e4]);
}

export function videoToSim(knots: Knots, T: number) {
  if (T <= knots[0][0]) return knots[0][1];
  for (let i = 1; i < knots.length; i++) {
    if (T <= knots[i][0]) {
      const [t0, s0] = knots[i - 1];
      const [t1, s1] = knots[i];
      return s0 + ((T - t0) / (t1 - t0)) * (s1 - s0);
    }
  }
  return knots[knots.length - 1][1];
}

export const TOTAL_FRAMES = Math.round(DURATION * FPS);
