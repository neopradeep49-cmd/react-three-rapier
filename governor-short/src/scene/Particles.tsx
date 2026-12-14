import { useEffect, useMemo, useRef } from "react";
import { useRapier } from "@react-three/rapier";
import type { RigidBody, World } from "@dimforge/rapier3d-compat";
import * as THREE from "three";
import { C, P, gateVisual } from "../layout";
import { mulberry32, smoothstep, stateAt } from "../sim";
import { glow } from "./materials";

/**
 * Rapier drives the parts where real physics reads better than keyframes:
 *  - water particles swirling in through the wicket gates (kinematic gate and
 *    runner colliders, so wider gates really let more water through), then
 *    falling down the draft tube;
 *  - return oil drops falling from the drain into the sump and settling.
 * The world is stepped manually at a fixed 1/60 s so every render is identical.
 */

const STEP = 1 / 60;
const WATER_MAX = 520;
const DRAIN_MAX = 200;
const PARK = { x: 0, y: -500, z: 0 };

export const physicsDriver = {
  ready: false,
  time: 0,
  stepTo: (_t: number) => {}
};

interface Pool {
  bodies: RigidBody[];
  born: Float32Array;
  alive: Uint8Array;
  next: number;
}

export function Particles() {
  const { world, rapier, step } = useRapier();
  const waterMesh = useRef<THREE.InstancedMesh>(null!);
  const drainMesh = useRef<THREE.InstancedMesh>(null!);
  const waterMat = useMemo(() => glow(C.water, 0.45), []);
  const drainMat = useMemo(() => glow(C.oilReturn, 0.8), []);

  const sys = useMemo(() => {
    const w = world as unknown as World;
    const R = rapier;
    const rand = mulberry32(42);

    const makePool = (n: number, radius: number, gravityScale: number, restitution: number): Pool => {
      const bodies: RigidBody[] = [];
      for (let i = 0; i < n; i++) {
        const b = w.createRigidBody(
          R.RigidBodyDesc.dynamic()
            .setTranslation(PARK.x + i, PARK.y, PARK.z)
            .setGravityScale(gravityScale)
            .setCcdEnabled(false)
            .setEnabled(false)
        );
        w.createCollider(R.ColliderDesc.ball(radius).setRestitution(restitution).setFriction(0.2).setDensity(1), b);
        bodies.push(b);
      }
      return { bodies, born: new Float32Array(n), alive: new Uint8Array(n), next: 0 };
    };

    const water = makePool(WATER_MAX, 0.055, 0.35, 0.3);
    const drain = makePool(DRAIN_MAX, 0.045, 1, 0.05);

    // runner: kinematic body with blade colliders and a hub
    const runner = w.createRigidBody(R.RigidBodyDesc.kinematicPositionBased().setTranslation(0, 0, 0));
    for (let i = 0; i < 13; i++) {
      const a = (i / 13) * Math.PI * 2;
      const q = new THREE.Quaternion().setFromEuler(new THREE.Euler(0, -a + 0.6, 0.35));
      w.createCollider(
        R.ColliderDesc.cuboid(0.32, 0.21, 0.03)
          .setTranslation(Math.cos(a) * 0.72, 0, Math.sin(a) * 0.72)
          .setRotation({ x: q.x, y: q.y, z: q.z, w: q.w })
          .setRestitution(0.2),
        runner
      );
    }
    w.createCollider(R.ColliderDesc.ball(0.38).setTranslation(0, -0.1, 0), runner);
    // crown (top) and band so water stays in the runner plane
    w.createCollider(R.ColliderDesc.cylinder(0.05, 1.08).setTranslation(0, 0.27, 0), runner);

    // wicket gates: kinematic paddles that rotate with the gate opening
    const gates: RigidBody[] = [];
    for (let i = 0; i < P.gates; i++) {
      const th = (i / P.gates) * Math.PI * 2;
      const b = w.createRigidBody(
        R.RigidBodyDesc.kinematicPositionBased().setTranslation(P.gateR * Math.cos(th), 0, P.gateR * Math.sin(th))
      );
      w.createCollider(R.ColliderDesc.cuboid(0.3, 0.32, 0.04).setRestitution(0.2), b);
      gates.push(b);
    }
    // casing roof and floor keep the swirl in the distributor plane
    const fixed = w.createRigidBody(R.RigidBodyDesc.fixed());
    w.createCollider(R.ColliderDesc.cylinder(0.04, 2.6).setTranslation(0, 0.36, 0), fixed);
    // sump walls and floor
    const sMin = P.sumpMin;
    const sMax = P.sumpMax;
    const cx = (sMin.x + sMax.x) / 2;
    const cz = (sMin.z + sMax.z) / 2;
    const hx = (sMax.x - sMin.x) / 2;
    const hz = (sMax.z - sMin.z) / 2;
    const hy = (sMax.y - sMin.y) / 2;
    const cy = (sMin.y + sMax.y) / 2;
    w.createCollider(R.ColliderDesc.cuboid(hx, 0.05, hz).setTranslation(cx, sMin.y + 0.15, cz), fixed);
    w.createCollider(R.ColliderDesc.cuboid(0.03, hy, hz).setTranslation(sMin.x, cy, cz), fixed);
    w.createCollider(R.ColliderDesc.cuboid(0.03, hy, hz).setTranslation(sMax.x, cy, cz), fixed);
    w.createCollider(R.ColliderDesc.cuboid(hx, hy, 0.03).setTranslation(cx, cy, sMin.z), fixed);
    w.createCollider(R.ColliderDesc.cuboid(hx, hy, 0.03).setTranslation(cx, cy, sMax.z), fixed);

    return { w, rand, water, drain, runner, gates, waterAcc: 0, drainAcc: 0 };
  }, [world, rapier]);

  const m = useMemo(() => new THREE.Matrix4(), []);
  const q = useMemo(() => new THREE.Quaternion(), []);
  const e = useMemo(() => new THREE.Euler(), []);
  const pos = useMemo(() => new THREE.Vector3(), []);
  const scl = useMemo(() => new THREE.Vector3(), []);

  useEffect(() => {
    const { water, drain, runner, gates, rand } = sys;

    const spawn = (pool: Pool, t: number, p: [number, number, number], v: [number, number, number]) => {
      const i = pool.next;
      pool.next = (pool.next + 1) % pool.bodies.length;
      const b = pool.bodies[i];
      b.setEnabled(true);
      b.setTranslation({ x: p[0], y: p[1], z: p[2] }, true);
      b.setLinvel({ x: v[0], y: v[1], z: v[2] }, true);
      b.setAngvel({ x: 0, y: 0, z: 0 }, true);
      pool.born[i] = t;
      pool.alive[i] = 1;
    };
    const kill = (pool: Pool, i: number) => {
      const b = pool.bodies[i];
      b.setEnabled(false);
      b.setTranslation({ x: PARK.x + i, y: PARK.y, z: PARK.z }, false);
      pool.alive[i] = 0;
    };

    const tick = () => {
      const t = physicsDriver.time;
      const s = stateAt(t);
      // kinematic runner and gates follow the governor model
      e.set(0, -s.shaftAngle, 0);
      q.setFromEuler(e);
      runner.setNextKinematicRotation({ x: q.x, y: q.y, z: q.z, w: q.w });
      const open = gateVisual(s.g);
      gates.forEach((b, i) => {
        const th = (i / P.gates) * Math.PI * 2;
        e.set(0, -th - Math.PI / 2 + open * 1.0, 0);
        q.setFromEuler(e);
        b.setNextKinematicRotation({ x: q.x, y: q.y, z: q.z, w: q.w });
      });

      // water: spawn rate follows the gate opening (only while we are inside the hall)
      const inHall = t > 4.5 && t < 57.5;
      if (inHall) {
        sys.waterAcc += STEP * 260 * open;
        while (sys.waterAcc >= 1) {
          sys.waterAcc -= 1;
          const th = rand() * Math.PI * 2;
          const r = 2.25 + rand() * 0.15;
          const y = -0.2 + rand() * 0.4;
          // inward + swirl, like water leaving the spiral casing
          const vin = 2.2 + rand() * 0.6;
          const vt = 1.6;
          spawn(
            water,
            t,
            [r * Math.cos(th), y, r * Math.sin(th)],
            [-vin * Math.cos(th) - vt * Math.sin(th), 0, -vin * Math.sin(th) + vt * Math.cos(th)]
          );
        }
      }
      // drain oil: drops while the servo moves
      if (s.enable > 0.5 && t < 57.5) {
        sys.drainAcc += STEP * (6 + 55 * s.flow);
        while (sys.drainAcc >= 1) {
          sys.drainAcc -= 1;
          spawn(
            drain,
            t,
            [P.drainOut.x + (rand() - 0.5) * 0.06, P.drainOut.y - 0.05, P.drainOut.z + (rand() - 0.5) * 0.06],
            [(rand() - 0.5) * 0.3, -0.5, (rand() - 0.5) * 0.3]
          );
        }
      }
      // recycle water that has left the turbine
      for (let i = 0; i < water.bodies.length; i++) {
        if (!water.alive[i]) continue;
        const p = water.bodies[i].translation();
        const r2 = p.x * p.x + p.z * p.z;
        if (p.y < -2.5 || r2 > 3.4 * 3.4 || t - water.born[i] > 4) kill(water, i);
      }
    };

    physicsDriver.time = 0;
    physicsDriver.stepTo = (target: number) => {
      while (physicsDriver.time + 1e-6 < target) {
        tick();
        step(STEP);
        physicsDriver.time += STEP;
      }
      // copy bodies into the instanced meshes
      const upd = (pool: Pool, mesh: THREE.InstancedMesh, s: number) => {
        for (let i = 0; i < pool.bodies.length; i++) {
          if (pool.alive[i]) {
            const p = pool.bodies[i].translation();
            pos.set(p.x, p.y, p.z);
            scl.setScalar(s);
          } else {
            pos.set(0, -500, 0);
            scl.setScalar(0);
          }
          m.compose(pos, q.identity(), scl);
          mesh.setMatrixAt(i, m);
        }
        mesh.instanceMatrix.needsUpdate = true;
      };
      upd(water, waterMesh.current, 1);
      upd(drain, drainMesh.current, 1);
      const fade = smoothstep(56.5, 57.5, physicsDriver.time);
      waterMesh.current.visible = fade < 1;
    };
    physicsDriver.ready = true;
  }, [sys, step, m, q, e, pos, scl]);

  return (
    <group>
      <instancedMesh ref={waterMesh} args={[undefined, undefined, WATER_MAX]} material={waterMat} frustumCulled={false}>
        <sphereGeometry args={[0.055, 8, 6]} />
      </instancedMesh>
      <instancedMesh ref={drainMesh} args={[undefined, undefined, DRAIN_MAX]} material={drainMat} frustumCulled={false}>
        <sphereGeometry args={[0.045, 8, 6]} />
      </instancedMesh>
    </group>
  );
}
