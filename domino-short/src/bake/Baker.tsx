// Steps the Rapier world at a fixed 1/240 s and records:
//  - every moving body's transform at 120 Hz (only when it changed)
//  - every collision start, with the impulse summed from Rapier's contact-force
//    events over the next few steps (force x dt)
//  - when each domino fell (its up axis tipped past 45 degrees or it slid away)
// The result is left on window.__bake for scripts/bake.mjs to save.
import { useCallback, useMemo } from "react";
import { useRapier, type RapierRigidBody } from "@react-three/rapier";
import type { Layout } from "../layout";
import { GRAVITY, PHYS_HZ, SAMPLE_HZ } from "../config";
import { BakeWorld, makeRefs, type CollisionLog, type Tag } from "./BakeWorld";

export interface BakeEvent {
  t: number;
  a: string;
  b: string;
  x: number;
  y: number;
  z: number;
  impulse: number;
  speed: number;
}

export interface BakeResult {
  meta: { physHz: number; sampleHz: number; gravity: number; samples: number; bodies: number; dominoes: number; bellHit: number; wallClockS: number };
  tracks: number[][];
  events: BakeEvent[];
  fall: number[];
  stalledAt: number;
}

declare global {
  interface Window {
    __bake?: BakeResult;
    __bakeProgress?: number;
  }
}

const tagName = (t: Tag) => (t.kind === "domino" ? `d${t.id}` : t.kind);
const IMPULSE_WINDOW = 4; // steps

export function Baker({ layout, maxTime = 70 }: { layout: Layout; maxTime?: number }) {
  const { step } = useRapier();
  const refs = useMemo(() => makeRefs(layout.dominoes.length), [layout]);
  const N = layout.dominoes.length;

  const state = useMemo(() => {
    const pending = new Map<string, { ev: BakeEvent; stepsLeft: number; lastStep: number }>();
    const events: BakeEvent[] = [];
    return { pending, events, stepIndex: 0 };
  }, []);

  const log: CollisionLog = useMemo(
    () => ({
      onEnter(self: Tag, other: Tag, body: RapierRigidBody) {
        const a = tagName(self);
        const b = tagName(other);
        const key = a < b ? `${a}|${b}` : `${b}|${a}`;
        const p = state.pending.get(key);
        if (p && p.ev.t === refs.simTime.t) return; // the other body's callback for the same contact
        const v = body.linvel();
        const tr = body.translation();
        const ev: BakeEvent = { t: refs.simTime.t, a: key.split("|")[0], b: key.split("|")[1], x: tr.x, y: tr.y, z: tr.z, impulse: 0, speed: Math.hypot(v.x, v.y, v.z) };
        state.events.push(ev);
        state.pending.set(key, { ev, stepsLeft: IMPULSE_WINDOW, lastStep: -1 });
      },
      onForce(self: Tag, other: Tag, force: number) {
        const a = tagName(self);
        const b = tagName(other);
        const key = a < b ? `${a}|${b}` : `${b}|${a}`;
        const p = state.pending.get(key);
        if (!p || p.stepsLeft <= 0 || p.lastStep === state.stepIndex) return;
        p.lastStep = state.stepIndex;
        p.ev.impulse += force / PHYS_HZ;
      }
    }),
    [state, refs]
  );

  const run = useCallback(async () => {
    const t0 = performance.now();
    const dt = 1 / PHYS_HZ;
    const perSample = PHYS_HZ / SAMPLE_HZ;
    const bodies = [...refs.dominoes, refs.marble, refs.bell];
    const tracks: number[][] = bodies.map(() => []);
    const last: number[][] = bodies.map(() => []);
    const init = bodies.map((r) => {
      const q = r.current!.rotation();
      const p = r.current!.translation();
      return { up: upOf(q), p };
    });
    const fall = new Array(N).fill(-1);
    let lastFall = 0;
    let bellHit = -1;
    let stalledAt = -1;
    const record = (k: number) => {
      bodies.forEach((r, i) => {
        const rb = r.current!;
        if (k > 0 && rb.isSleeping()) return;
        const p = rb.translation();
        const q = rb.rotation();
        const v = [p.x, p.y, p.z, q.x, q.y, q.z, q.w];
        const l = last[i];
        if (k > 0 && l.length && Math.max(...v.map((x, j) => Math.abs(x - l[j]))) < 2e-4) return;
        last[i] = v;
        tracks[i].push(k, ...v.map((x) => Math.round(x * 1e5) / 1e5));
        if (i < N && fall[i] < 0) {
          const u = upOf(q);
          const cos = u.x * init[i].up.x + u.y * init[i].up.y + u.z * init[i].up.z;
          const moved = Math.hypot(p.x - init[i].p.x, p.z - init[i].p.z);
          if (cos < Math.SQRT1_2 || moved > 0.6) {
            fall[i] = k / SAMPLE_HZ;
            lastFall = fall[i];
          }
        }
      });
    };
    record(0);
    let k = 0;
    const maxSteps = Math.round(maxTime * PHYS_HZ);
    for (let s = 1; s <= maxSteps; s++) {
      state.stepIndex = s;
      refs.simTime.t = (s - 1) * dt;
      step(dt);
      refs.simTime.t = s * dt;
      for (const [key, p] of state.pending) if (--p.stepsLeft <= 0) state.pending.delete(key);
      if (s % perSample === 0) {
        k++;
        record(k);
      }
      if (bellHit < 0) {
        const e = state.events.find((e) => (e.a === "bell" && e.b === "marble") || (e.a === "marble" && e.b === "bell"));
        if (e) bellHit = e.t;
      }
      const t = s * dt;
      if (bellHit >= 0 && t > bellHit + 5) break;
      if (t > 3 && t - lastFall > 6 && bellHit < 0) {
        stalledAt = lastFall;
        break;
      }
      if (s % 240 === 0) {
        window.__bakeProgress = t;
        await new Promise((r) => setTimeout(r, 0));
      }
    }
    window.__bake = {
      meta: {
        physHz: PHYS_HZ,
        sampleHz: SAMPLE_HZ,
        gravity: GRAVITY,
        samples: k + 1,
        bodies: bodies.length,
        dominoes: N,
        bellHit,
        wallClockS: (performance.now() - t0) / 1000
      },
      tracks,
      events: state.events.map((e) => ({ ...e, t: Math.round(e.t * 1e5) / 1e5, impulse: Math.round(e.impulse * 1e4) / 1e4, speed: Math.round(e.speed * 1e3) / 1e3, x: r3(e.x), y: r3(e.y), z: r3(e.z) })),
      fall,
      stalledAt
    };
  }, [refs, N, state, step, maxTime]);

  const onReady = useCallback(() => {
    // one more frame so every collider exists before the first step
    requestAnimationFrame(() => run());
  }, [run]);

  return <BakeWorld layout={layout} refs={refs} log={log} onReady={onReady} />;
}

const r3 = (x: number) => Math.round(x * 1000) / 1000;

function upOf(q: { x: number; y: number; z: number; w: number }) {
  return { x: 2 * (q.x * q.y - q.w * q.z), y: 1 - 2 * (q.x * q.x + q.z * q.z), z: 2 * (q.y * q.z + q.w * q.x) };
}
