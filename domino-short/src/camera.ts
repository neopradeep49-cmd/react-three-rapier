// Precomputes the camera for every video frame from the bake, so any frame can
// be rendered on its own (and by any worker) with exactly the same result.
//
// Each frame picks a shot from where the wavefront is (the dominoes that fell in
// the last 0.4 s), then a critically damped spring smooths position, target and
// the up vector in video time.
import type { Layout } from "./layout";
import { DURATION, FPS } from "./config";
import { sectionRanges, videoToSim, type Bake, type Knots, type Playback } from "./playback";

type V = [number, number, number];
export interface CamFrame {
  pos: V;
  target: V;
  up: V;
  fov: number;
  sim: number;
  wave: V;
}

const add = (a: V, b: V): V => [a[0] + b[0], a[1] + b[1], a[2] + b[2]];
const sub = (a: V, b: V): V => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
const mul = (a: V, s: number): V => [a[0] * s, a[1] * s, a[2] * s];
const len = (a: V) => Math.hypot(a[0], a[1], a[2]);
const norm = (a: V): V => mul(a, 1 / (len(a) || 1));
const mix = (a: V, b: V, t: number): V => add(a, mul(sub(b, a), t));
const smooth = (x: number) => (x <= 0 ? 0 : x >= 1 ? 1 : x * x * (3 - 2 * x));

export function computeCamera(layout: Layout, bake: Bake, pb: Playback, knots: Knots): CamFrame[] {
  const D = layout.dominoes;
  const r = sectionRanges(layout, bake);
  const bell = bake.meta.bellHit;
  const N = D.length;
  const frames = Math.round(DURATION * FPS);
  const out: CamFrame[] = [];
  const tmp = new Float32Array(7);

  // bounding box of the run, for the closing top shot
  let minX = Infinity;
  let maxX = -Infinity;
  let minZ = Infinity;
  let maxZ = -Infinity;
  for (const d of D) {
    minX = Math.min(minX, d.pos[0]);
    maxX = Math.max(maxX, d.pos[0]);
    minZ = Math.min(minZ, d.pos[2]);
    maxZ = Math.max(maxZ, d.pos[2]);
  }
  const bp = layout.bell.pivot;
  maxZ = Math.max(maxZ, bp[2] + 2);
  const runCentre: V = [(minX + maxX) / 2, 0, (minZ + maxZ) / 2];
  const F: V = [Math.sin(layout.plateau.yaw), 0, Math.cos(layout.plateau.yaw)];
  const L: V = [F[2], 0, -F[0]];

  let lastWave: V = [...D[0].pos] as V;
  let lastDir: V = [Math.sin(D[0].yaw), 0, Math.cos(D[0].yaw)];
  let lastSec = "start";
  let lastScale = 1;

  const pos: V = [0, 0, 0];
  const tgt: V = [0, 0, 0];
  const up: V = [0, 1, 0];
  const vPos: V = [0, 0, 0];
  const vTgt: V = [0, 0, 0];
  const vUp: V = [0, 0, 0];
  const dt = 1 / FPS;

  for (let f = 0; f < frames; f++) {
    const T = f / FPS;
    const S = videoToSim(knots, T);

    // ---- wavefront: recency-weighted mean of the dominoes that just fell ----
    let wsum = 0;
    let acc: V = [0, 0, 0];
    let dacc: V = [0, 0, 0];
    let newest = -1;
    let newestT = -1;
    for (let i = 0; i < N; i++) {
      const ft = bake.fall[i];
      if (ft < 0 || ft > S || ft < S - 0.4) continue;
      const w = 1 - (S - ft) / 0.4 + 0.05;
      acc = add(acc, mul(D[i].pos as V, w));
      dacc = add(dacc, mul([Math.sin(D[i].yaw), 0, Math.cos(D[i].yaw)], w));
      wsum += w;
      if (ft > newestT) {
        newestT = ft;
        newest = i;
      }
    }
    if (wsum > 0) {
      lastWave = mul(acc, 1 / wsum);
      lastDir = norm(dacc);
      lastSec = D[newest].section;
      lastScale = D[newest].scale;
    }
    const wave = lastWave;
    const dir = lastDir;
    const side: V = [dir[2], 0, -dir[0]];

    // ---- pick the shot ----
    let cPos: V;
    let cTgt: V;
    let cUp: V = [0, 1, 0];
    const fov = 36;
    pb.sample(N, S, tmp);
    const marble: V = [tmp[0], tmp[1], tmp[2]];
    const lip: V = [bp[0], bp[1] - 1.55, bp[2]];

    if (S < r.start[0] + 0.25) {
      // intro: low and close on the finger and the first domino
      const d0 = D[0];
      const f0: V = [Math.sin(d0.yaw), 0, Math.cos(d0.yaw)];
      const s0: V = [f0[2], 0, -f0[0]];
      cTgt = add(add(d0.pos as V, mul(f0, -0.2)), [0, 0.05, 0]);
      cPos = add(add(add(cTgt, mul(s0, 4.4)), mul(f0, -0.3)), [0, 1.1, 0]);
    } else if (S >= r.spiral[0] - 0.6 && S < r.spiral[1] - 0.6) {
      // slow orbit around the double spiral, looking down at about 35 degrees
      const c = layout.spiralCentre;
      const a0 = Math.atan2(wave[0] - c[0], wave[2] - c[2]);
      const k = (S - r.spiral[0]) / (r.spiral[1] - r.spiral[0]);
      const ang = a0 * 0.25 + (0.6 + k * 1.6);
      const rad = 15;
      cTgt = mix([c[0], 0.3, c[2]], [wave[0], 0.4, wave[2]], 0.3);
      cPos = [c[0] + Math.sin(ang) * rad, 11, c[2] + Math.cos(ang) * rad];
    } else if (S >= r.fanout[0] - 0.4 && S < r.fanin[0] + 0.5) {
      // top-down reveal of the word, run direction to the right of the screen:
      // ride with the wave, then rise to show the whole word
      const wc = layout.wordCentre;
      const k = smooth((S - r.word[0]) / (r.word[1] - r.word[0] + 0.3));
      const ahead: V = [wave[0] + F[0] * 2.5, wc[1], wave[2] + F[2] * 2.5];
      cTgt = mix(ahead, [wc[0], wc[1], wc[2]], k);
      cPos = add(add(cTgt, [0, 24 + 40 * k, 0]), mul(L, -0.01));
      cUp = L;
    } else if (lastSec === "laneL" || lastSec === "laneR" || lastSec === "split" || lastSec === "spur" || lastSec === "wall" || lastSec === "merge") {
      // two lanes and the wall: higher and further back to see both lanes
      cTgt = add(wave, add(mul(F, 3), [0, 0.6, 0]));
      cPos = add(add(wave, mul(F, -8.5)), add(mul(L, -3.5), [0, 6.5, 0]));
    } else if (S >= bell - 0.7) {
      // slow-motion close-up on the bell
      cTgt = add(add(lip, mul(F, -0.6)), [0, 0.4, 0]);
      cPos = add(add(lip, mul(F, -3.6)), add(mul(L, -3.4), [0, 0.55, 0]));
    } else if (S >= r.grow[1] + 0.3) {
      // the marble runs under the fallen giant and out of the slot: side view of ramp and bell
      void marble;
      cTgt = add(add(lip, mul(F, -5)), [0, 0.8, 0]);
      cPos = add(add(cTgt, mul(F, -4)), add(mul(L, -8), [0, 2.6, 0]));
    } else if (lastSec === "grow" || S >= r.fanin[1]) {
      // low and ahead of the giant, looking back down the row as the wave comes at us
      const g0 = D[layout.sections.grow[0]].pos as V;
      const g1 = D[layout.sections.grow[layout.sections.grow.length - 1]].pos as V;
      cTgt = add(mix(g0, g1, 0.55), [0, 1.6, 0]);
      cPos = add(add(g1, mul(F, 9)), add(mul(L, -14), [0, 0.6, 0]));
    } else {
      // default: low-angle chase from behind and to the side of the wavefront
      cTgt = add(wave, add(mul(dir, 1.4), [0, 0.35, 0]));
      cPos = add(wave, add(add(mul(dir, -4.2), mul(side, -2.4)), [0, 1.5, 0]));
    }

    // ---- spring (critically damped) ----
    const w = f === 0 ? 0 : 3.2;
    if (f === 0) {
      pos.splice(0, 3, ...cPos);
      tgt.splice(0, 3, ...cTgt);
      up.splice(0, 3, ...cUp);
    } else {
      for (let c = 0; c < 3; c++) {
        vPos[c] += (w * w * (cPos[c] - pos[c]) - 2 * w * vPos[c]) * dt;
        pos[c] += vPos[c] * dt;
        const wt = w * 1.4;
        vTgt[c] += (wt * wt * (cTgt[c] - tgt[c]) - 2 * wt * vTgt[c]) * dt;
        tgt[c] += vTgt[c] * dt;
        vUp[c] += (w * w * (cUp[c] - up[c]) - 2 * w * vUp[c]) * dt;
        up[c] += vUp[c] * dt;
      }
    }
    let fPos: V = [...pos] as V;
    let fTgt: V = [...tgt] as V;
    let fUp: V = norm(up);

    // ---- closing shot: rise straight up over the whole run ----
    const endStart = DURATION - 3.0;
    if (T > endStart) {
      const e = smooth((T - endStart) / 2.6);
      const topTgt = runCentre;
      const h = ((maxZ - minZ) / 2 / Math.tan((fov / 2) * (Math.PI / 180))) * 1.08;
      const topPos: V = add(topTgt, [0, h, -0.01]);
      // ease the height on a log scale so the rise accelerates smoothly
      const lh = Math.exp(Math.log(Math.max(1, fPos[1])) + (Math.log(h) - Math.log(Math.max(1, fPos[1]))) * e);
      const p = mix(fPos, topPos, e);
      p[1] = lh;
      fPos = p;
      fTgt = mix(fTgt, topTgt, smooth(Math.min(1, e * 1.4)));
      fUp = norm(mix(fUp, [0, 0, 1], smooth(Math.min(1, e * 1.6))));
    }
    out.push({ pos: fPos, target: fTgt, up: fUp, fov, sim: S, wave });
  }
  return out;
}
