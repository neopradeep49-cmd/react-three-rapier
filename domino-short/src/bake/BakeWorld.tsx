// Rapier world for the bake. Every body of the run is created here with
// @react-three/rapier; nothing is drawn. Baker.tsx steps it at a fixed 1/240 s.
import { createRef, useEffect, useMemo, useRef, type RefObject } from "react";
import { Euler } from "three";
import {
  BallCollider,
  CapsuleCollider,
  ConvexHullCollider,
  CuboidCollider,
  RigidBody,
  useBeforePhysicsStep,
  useRevoluteJoint,
  type CollisionEnterPayload,
  type ContactForcePayload,
  type RapierRigidBody
} from "@react-three/rapier";
import { DOMINO, MARBLE_R, type Layout } from "../layout";
import { FRICTION, PHYS_HZ, RESTITUTION } from "../config";
import { BELL_DROP, BELL_PROFILE, FINGER, pusherTravel } from "../shapes";

export type Tag = { kind: "domino"; id: number } | { kind: "marble" | "bell" | "table" | "static" | "pusher" };

export interface CollisionLog {
  onEnter: (self: Tag, other: Tag, body: RapierRigidBody) => void;
  onForce: (self: Tag, other: Tag, force: number) => void;
}

export interface BakeRefs {
  dominoes: RefObject<RapierRigidBody | null>[];
  marble: RefObject<RapierRigidBody | null>;
  bell: RefObject<RapierRigidBody | null>;
  simTime: { t: number };
}

const yxz = (yaw: number, pitch = 0) => new Euler(pitch, yaw, 0, "YXZ");

function bellHull() {
  const pts: number[] = [];
  const seg = 20;
  for (const [r, h] of BELL_PROFILE) {
    for (let i = 0; i < seg; i++) {
      const a = (i / seg) * Math.PI * 2;
      pts.push(Math.cos(a) * r, h - BELL_DROP, Math.sin(a) * r);
    }
  }
  return new Float32Array(pts);
}

function Bell({ layout, refs, log }: { layout: Layout; refs: BakeRefs; log: CollisionLog }) {
  const hanger = useRef<RapierRigidBody>(null);
  const hull = useMemo(bellHull, []);
  const { pivot, yaw } = layout.bell;
  // swing axis: the lateral axis of the run, so the bell swings along the marble's path
  const axis: [number, number, number] = [Math.cos(yaw), 0, -Math.sin(yaw)];
  useRevoluteJoint(hanger as RefObject<RapierRigidBody>, refs.bell as RefObject<RapierRigidBody>, [[0, 0, 0], [0, 0, 0], axis]);
  const tag: Tag = { kind: "bell" };
  return (
    <>
      <RigidBody ref={hanger} type="fixed" position={pivot} colliders={false} userData={{ kind: "static" }} />
      <RigidBody
        ref={refs.bell}
        position={pivot}
        rotation={yxz(yaw)}
        colliders={false}
        ccd
        angularDamping={0.15}
        userData={tag}
        onCollisionEnter={(p: CollisionEnterPayload) => log.onEnter(tag, other(p), p.target.rigidBody!)}
        onContactForce={(p: ContactForcePayload) => log.onForce(tag, other(p), p.totalForceMagnitude)}
      >
        <ConvexHullCollider args={[hull]} density={2.5} friction={0.3} restitution={0.4} />
      </RigidBody>
    </>
  );
}

const other = (p: CollisionEnterPayload | ContactForcePayload): Tag => (p.other.rigidBody?.userData as Tag) ?? { kind: "static" };

function Pusher({ layout, simTime }: { layout: Layout; simTime: { t: number } }) {
  const ref = useRef<RapierRigidBody>(null);
  const { start, yaw } = layout.pusher;
  useBeforePhysicsStep(() => {
    const d = pusherTravel(simTime.t + 1 / PHYS_HZ);
    ref.current?.setNextKinematicTranslation({ x: start[0] + Math.sin(yaw) * d, y: start[1], z: start[2] + Math.cos(yaw) * d });
  });
  return (
    <RigidBody ref={ref} type="kinematicPosition" position={start} rotation={yxz(yaw, Math.PI / 2)} colliders={false} userData={{ kind: "pusher" }}>
      <CapsuleCollider args={[FINGER.halfLength, FINGER.radius]} friction={0.6} />
    </RigidBody>
  );
}

export function makeRefs(n: number): BakeRefs {
  return {
    dominoes: Array.from({ length: n }, () => createRef<RapierRigidBody>()),
    marble: createRef<RapierRigidBody>(),
    bell: createRef<RapierRigidBody>(),
    simTime: { t: 0 }
  };
}

export function BakeWorld({ layout, refs, log, onReady }: { layout: Layout; refs: BakeRefs; log: CollisionLog; onReady: () => void }) {
  useEffect(() => {
    // start every domino (and the marble) asleep: Rapier wakes a body when something touches it
    const id = requestAnimationFrame(() => {
      refs.dominoes.forEach((r) => r.current?.sleep());
      refs.marble.current?.sleep();
      refs.bell.current?.sleep();
      onReady();
    });
    return () => cancelAnimationFrame(id);
  }, [refs, onReady]);

  return (
    <>
      {/* table */}
      <RigidBody type="fixed" colliders={false} userData={{ kind: "table" }}>
        <CuboidCollider args={[200, 0.5, 200]} position={[0, -0.5, 0]} friction={0.5} restitution={0.05} />
      </RigidBody>
      {/* steps, plateau, ramp, gallows */}
      <RigidBody type="fixed" colliders={false} userData={{ kind: "static" }}>
        {layout.statics.map((b, i) => (
          <CuboidCollider
            key={i}
            args={[b.size[0] / 2, b.size[1] / 2, b.size[2] / 2]}
            position={b.pos}
            rotation={yxz(b.yaw, b.pitch ?? 0)}
            friction={b.kind === "ramp" || b.kind === "rampWall" ? 0.2 : 0.5}
            restitution={0.05}
          />
        ))}
      </RigidBody>
      {layout.dominoes.map((d) => {
        const tag: Tag = { kind: "domino", id: d.id };
        const s = d.scale;
        return (
          <RigidBody
            key={d.id}
            ref={refs.dominoes[d.id]}
            position={d.pos}
            rotation={yxz(d.yaw, d.pitch)}
            colliders={false}
            ccd
            canSleep
            userData={tag}
            onCollisionEnter={(p: CollisionEnterPayload) => log.onEnter(tag, other(p), p.target.rigidBody!)}
            onContactForce={(p: ContactForcePayload) => log.onForce(tag, other(p), p.totalForceMagnitude)}
          >
            <CuboidCollider args={[(DOMINO[0] * s) / 2, (DOMINO[1] * s) / 2, (DOMINO[2] * s) / 2]} friction={FRICTION} restitution={RESTITUTION} density={1} />
          </RigidBody>
        );
      })}
      <RigidBody
        ref={refs.marble}
        position={layout.marble}
        colliders={false}
        ccd
        userData={{ kind: "marble" }}
        onCollisionEnter={(p: CollisionEnterPayload) => log.onEnter({ kind: "marble" }, other(p), p.target.rigidBody!)}
        onContactForce={(p: ContactForcePayload) => log.onForce({ kind: "marble" }, other(p), p.totalForceMagnitude)}
      >
        <BallCollider args={[MARBLE_R]} density={2.5} friction={0.5} restitution={0.2} />
      </RigidBody>
      <Bell layout={layout} refs={refs} log={log} />
      <Pusher layout={layout} simTime={refs.simTime} />
    </>
  );
}
