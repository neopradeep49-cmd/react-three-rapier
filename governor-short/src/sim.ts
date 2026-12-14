/**
 * Engineering model that drives every moving part of the Short.
 *
 * One simulation, precomputed once at load, is the single source of truth for
 * load, gate opening, shaft speed, frequency, flyball, pilot valve and servo.
 *
 * Swing equation:   2H dn/dt = P_mech - P_load - D (n - 1)
 * Turbine power:    P_mech = g              (gate opening, per unit)
 * Floating lever:   s = Kn (n - n_ref) + Kn * droop * (g - g0)
 * Servomotor:       dg/dt = -Ks * s * enable(t)
 *
 * Story licence: the servo is held back until 0:30 so the chain of events can
 * be shown one link at a time (a real governor starts moving in well under a
 * second). The video carries a small "slow motion" note for that.
 */

export const FPS = 30;
export const DURATION = 60;
export const TOTAL_FRAMES = FPS * DURATION;

const DT = 1 / 240;
const N = Math.ceil(DURATION / DT) + 2;

const H2 = 8; // 2H, H = 4 s
const D = 12; // load self-regulation (story-scaled so frequency settles visibly)
const DROOP = 0.04; // 4 % permanent droop
const G0 = 0.7; // initial gate opening
const KS = 3.2; // servo gain
const LOAD0 = 0.7;
const LOAD1 = 0.82;

export const smoothstep = (a: number, b: number, x: number) => {
  const t = Math.min(1, Math.max(0, (x - a) / (b - a)));
  return t * t * (3 - 2 * t);
};
export const clamp = (x: number, a: number, b: number) =>
  Math.min(b, Math.max(a, x));
export const lerp = (a: number, b: number, t: number) => a + (b - a) * t;

const loadAt = (t: number) => lerp(LOAD0, LOAD1, smoothstep(5, 14, t));
const enableAt = (t: number) => smoothstep(29.5, 31, t);
// speed setter (secondary control) trims the reference so the unit ends at 50.00 Hz
const nrefAt = (t: number) => 1 + DROOP * (LOAD1 - G0) * smoothstep(45, 51, t);

const arr = () => new Float32Array(N);
const S = {
  n: arr(),
  g: arr(),
  dg: arr(),
  s: arr(),
  nref: arr(),
  load: arr(),
  shaftAngle: arr(),
  flyAngle: arr(),
  flow: arr(),
  flowPhase: arr(),
  pumpPhase: arr()
};

(() => {
  let n = 1;
  let g = G0;
  let shaft = 0;
  let fly = 0;
  let flowPhase = 0;
  let pumpPhase = 0;
  for (let i = 0; i < N; i++) {
    const t = i * DT;
    const load = loadAt(t);
    const nref = nrefAt(t);
    const s = (n - nref) + DROOP * (g - G0);
    const dg = -KS * s * enableAt(t);
    const dn = (g - load - D * (n - 1)) / H2;
    const flow = clamp(Math.abs(dg) / 0.025, 0, 1);

    S.n[i] = n;
    S.g[i] = g;
    S.dg[i] = dg;
    S.s[i] = s;
    S.nref[i] = nref;
    S.load[i] = load;
    S.shaftAngle[i] = shaft;
    S.flyAngle[i] = fly;
    S.flow[i] = flow;
    S.flowPhase[i] = flowPhase;
    S.pumpPhase[i] = pumpPhase;

    n += dn * DT;
    g = clamp(g + dg * DT, 0, 1);
    shaft += 2 * Math.PI * 0.55 * n * DT; // visual speed, slow enough to read at 30 fps
    fly += 2 * Math.PI * 0.45 * n * DT;
    flowPhase += (0.15 + 0.85 * flow) * enableAt(t) * 0.55 * DT;
    pumpPhase += 0.25 * DT;
  }
})();

type Key = keyof typeof S;
const sample = (k: Key, t: number) => {
  const x = clamp(t, 0, DURATION) / DT;
  const i = Math.floor(x);
  const f = x - i;
  const a = S[k];
  return a[i] + (a[Math.min(i + 1, N - 1)] - a[i]) * f;
};

export interface State {
  t: number;
  hz: number; // displayed frequency
  n: number;
  g: number; // gate opening 0..1
  dg: number;
  load: number;
  shaftAngle: number;
  flyAngle: number;
  /** flyball arm angle from vertical (rad) */
  armAngle: number;
  /** collar displacement (world units, negative = down) */
  collar: number;
  /** feedback end of the floating lever (world units) */
  feedback: number;
  /** pilot spool offset (world units, negative = down = opening) */
  spool: number;
  /** 0..1 oil flow through the pilot valve */
  flow: number;
  flowPhase: number;
  pumpPhase: number;
  enable: number;
}

const KV = 12; // lever visual scale

export function stateAt(t: number): State {
  const n = sample("n", t);
  const nref = sample("nref", t);
  const g = sample("g", t);
  let hz = 50 * n;
  // Scene 1 hook: a quick preview of the event, the dip that the governor catches
  if (t < 5) hz = 50 - 0.1 * smoothstep(1.2, 2.0, t) * (1 - smoothstep(2.6, 4.2, t));
  const collar = clamp(KV * (n - nref), -0.16, 0.16);
  const feedback = clamp(KV * DROOP * (g - G0) * 1.0 + 0, -0.16, 0.16);
  const spool = clamp((collar + feedback) / 2, -0.1, 0.1);
  return {
    t,
    hz,
    n,
    g,
    dg: sample("dg", t),
    load: sample("load", t),
    shaftAngle: sample("shaftAngle", t),
    flyAngle: sample("flyAngle", t),
    armAngle: (34 * Math.PI) / 180 + 10 * (n - nref) * (180 / 180) * 1.2,
    collar,
    feedback,
    spool,
    flow: sample("flow", t),
    flowPhase: sample("flowPhase", t),
    pumpPhase: sample("pumpPhase", t),
    enable: enableAt(t)
  };
}

/** Deterministic PRNG so every render is identical. */
export function mulberry32(seed: number) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/** Global clock shared by the 3D scene and the HTML overlay. */
export const clock = { t: 0 };
