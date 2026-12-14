import { useLayoutEffect, useMemo, useRef } from "react";
import { useFrame } from "@react-three/fiber";
import {
  CapsuleGeometry,
  Color,
  Euler,
  InstancedMesh,
  LatheGeometry,
  Matrix4,
  Object3D,
  Quaternion,
  Vector2,
  Vector3,
  DoubleSide,
  BackSide,
  type Group
} from "three";
import { RoundedBoxGeometry } from "three/examples/jsm/geometries/RoundedBoxGeometry.js";
import { DOMINO, MARBLE_R, type Layout } from "../layout";
import type { Playback } from "../playback";
import type { Clock } from "../Player";
import { BELL_DROP, BELL_PROFILE, FINGER, pusherTravel } from "../shapes";
import { woodTexture } from "./materials";

const _m = new Matrix4();
const _p = new Vector3();
const _q = new Quaternion();
const _s = new Vector3();
const _off = new Matrix4();
const _m2 = new Matrix4();
const buf = new Float32Array(7);

export function Dominoes({ layout, pb, clock }: { layout: Layout; pb: Playback; clock: Clock }) {
  const body = useRef<InstancedMesh>(null);
  const on = useRef<InstancedMesh>(null);
  const off = useRef<InstancedMesh>(null);
  const D = layout.dominoes;
  const onIds = useMemo(() => D.filter((d) => d.plate === "on").map((d) => d.id), [D]);
  const offIds = useMemo(() => D.filter((d) => d.plate === "off").map((d) => d.id), [D]);
  const geo = useMemo(() => new RoundedBoxGeometry(DOMINO[0], DOMINO[1], DOMINO[2], 3, 0.03), []);
  // plate on the back face (local -z), turned to face backwards
  const plateOffset = useMemo(() => new Matrix4().makeRotationY(Math.PI).setPosition(0, 0, -DOMINO[2] / 2 - 0.002), []);

  useLayoutEffect(() => {
    const c = new Color();
    D.forEach((d, i) => body.current!.setColorAt(i, c.set(d.color)));
    body.current!.instanceColor!.needsUpdate = true;
  }, [D]);

  useFrame(() => {
    const S = clock.sim;
    const mats: Matrix4[] = [];
    for (let i = 0; i < D.length; i++) {
      pb.sample(i, S, buf);
      _p.set(buf[0], buf[1], buf[2]);
      _q.set(buf[3], buf[4], buf[5], buf[6]);
      const s = D[i].scale;
      _s.set(s, s, s);
      _m.compose(_p, _q, _s);
      body.current!.setMatrixAt(i, _m);
      mats[i] = _m.clone();
    }
    body.current!.instanceMatrix.needsUpdate = true;
    // plates grow in as their domino tips over, so the word only appears as it falls
    const plate = (ids: number[], mesh: InstancedMesh) =>
      ids.forEach((id, j) => {
        const e = mats[id].elements;
        const upY = e[5]; // world y of the local up axis (uniform scale 1)
        const k = Math.min(1, Math.max(0, (Math.acos(Math.min(1, upY)) - 0.25) / 0.6));
        _s.set(k, k, k);
        _m2.makeScale(k, k, 1);
        mesh.setMatrixAt(j, _off.multiplyMatrices(mats[id], plateOffset).multiply(_m2));
      });
    plate(onIds, on.current!);
    plate(offIds, off.current!);
    on.current!.instanceMatrix.needsUpdate = true;
    off.current!.instanceMatrix.needsUpdate = true;
  }, -8);

  return (
    <>
      <instancedMesh ref={body} args={[geo, undefined, D.length]} castShadow receiveShadow frustumCulled={false}>
        <meshPhysicalMaterial roughness={0.22} metalness={0} clearcoat={1} clearcoatRoughness={0.06} envMapIntensity={1.1} />
      </instancedMesh>
      <instancedMesh ref={on} args={[undefined, undefined, onIds.length]} frustumCulled={false}>
        <planeGeometry args={[DOMINO[0] - 0.06, DOMINO[1] - 0.08]} />
        <meshStandardMaterial color="#ffd166" emissive="#ffb703" emissiveIntensity={1.6} roughness={0.35} metalness={0.3} />
      </instancedMesh>
      <instancedMesh ref={off} args={[undefined, undefined, offIds.length]} frustumCulled={false}>
        <planeGeometry args={[DOMINO[0] - 0.06, DOMINO[1] - 0.08]} />
        <meshStandardMaterial color="#14213d" roughness={0.5} />
      </instancedMesh>
    </>
  );
}

/** Studio backdrop: dark above, a warm glow at the horizon. */
export function Backdrop() {
  return (
    <mesh renderOrder={-1}>
      <sphereGeometry args={[700, 32, 16]} />
      <shaderMaterial
        side={BackSide}
        depthWrite={false}
        fog={false}
        vertexShader={`varying vec3 vDir; void main(){ vDir = normalize(position); gl_Position = projectionMatrix * modelViewMatrix * vec4(position,1.0); }`}
        fragmentShader={`varying vec3 vDir;
          void main(){
            float y = vDir.y;
            vec3 low = vec3(0.07,0.045,0.03);
            vec3 glow = vec3(0.2,0.11,0.055);
            vec3 top = vec3(0.035,0.03,0.035);
            vec3 c = y < 0.0 ? mix(glow*0.6, low, smoothstep(0.0,-0.3,y)) : mix(glow, top, smoothstep(0.0,0.55,y));
            gl_FragColor = vec4(c,1.0);
          }`}
      />
    </mesh>
  );
}

export function Table({ layout }: { layout: Layout }) {
  const tex = useMemo(() => woodTexture({ base: "#9a5f34", dark: "#6a3a1d", light: "#b97c4a", planks: 6, seed: 7 }), []);
  const box = useMemo(() => {
    let minX = Infinity;
    let maxX = -Infinity;
    let minZ = Infinity;
    let maxZ = -Infinity;
    for (const d of layout.dominoes) {
      minX = Math.min(minX, d.pos[0]);
      maxX = Math.max(maxX, d.pos[0]);
      minZ = Math.min(minZ, d.pos[2]);
      maxZ = Math.max(maxZ, d.pos[2]);
    }
    maxZ = Math.max(maxZ, layout.bell.pivot[2]);
    const pad = 14;
    return { cx: (minX + maxX) / 2, cz: (minZ + maxZ) / 2, w: maxX - minX + 2 * pad, d: maxZ - minZ + 2 * pad };
  }, [layout]);
  useMemo(() => tex.repeat.set(box.w / 18, box.d / 18), [tex, box]);
  return (
    <group position={[box.cx, 0, box.cz]}>
      <mesh rotation-x={-Math.PI / 2} receiveShadow>
        <planeGeometry args={[box.w, box.d]} />
        <meshStandardMaterial map={tex} roughness={0.55} metalness={0} envMapIntensity={0.6} />
      </mesh>
      <mesh position={[0, -1.5, 0]}>
        <boxGeometry args={[box.w + 0.4, 2.98, box.d + 0.4]} />
        <meshStandardMaterial color="#4a2a15" roughness={0.7} />
      </mesh>
      <mesh rotation-x={-Math.PI / 2} position={[0, -30, 0]}>
        <planeGeometry args={[2000, 2000]} />
        <meshStandardMaterial color="#120c09" roughness={1} />
      </mesh>
    </group>
  );
}

export function Statics({ layout }: { layout: Layout }) {
  const maple = useMemo(() => {
    const t = woodTexture({ base: "#7a4a2a", dark: "#4f2c17", light: "#946039", planks: 4, seed: 21, size: 512 });
    t.repeat.set(0.5, 0.5);
    return t;
  }, []);
  return (
    <group>
      {layout.statics.map((b, i) => {
        const rot = new Euler(b.pitch ?? 0, b.yaw, 0, "YXZ");
        if (b.kind === "ramp")
          return (
            <mesh key={i} position={b.pos} rotation={rot} castShadow receiveShadow>
              <boxGeometry args={b.size} />
              <meshPhysicalMaterial color="#f5f1ea" roughness={0.25} clearcoat={0.8} />
            </mesh>
          );
        if (b.kind === "rampWall")
          return (
            <mesh key={i} position={b.pos} rotation={rot}>
              <boxGeometry args={b.size} />
              <meshPhysicalMaterial color="#9fd3ff" roughness={0.1} transparent opacity={0.45} clearcoat={1} />
            </mesh>
          );
        if (b.kind === "post" || b.kind === "beam")
          return (
            <mesh key={i} position={b.pos} rotation={rot} castShadow receiveShadow>
              <boxGeometry args={b.size} />
              <meshStandardMaterial color="#3d2416" roughness={0.45} />
            </mesh>
          );
        return (
          <mesh key={i} position={b.pos} rotation={rot} castShadow receiveShadow>
            <boxGeometry args={b.size} />
            <meshStandardMaterial map={maple} roughness={0.5} />
          </mesh>
        );
      })}
    </group>
  );
}

export function Marble({ layout, pb, clock }: { layout: Layout; pb: Playback; clock: Clock }) {
  const ref = useRef<Group>(null);
  const idx = layout.dominoes.length;
  useFrame(() => {
    pb.sample(idx, clock.sim, buf);
    ref.current!.position.set(buf[0], buf[1], buf[2]);
    ref.current!.quaternion.set(buf[3], buf[4], buf[5], buf[6]);
  }, -8);
  return (
    <group ref={ref}>
      <mesh castShadow>
        <sphereGeometry args={[MARBLE_R, 48, 32]} />
        <meshPhysicalMaterial color="#1e88e5" roughness={0.04} clearcoat={1} clearcoatRoughness={0.02} metalness={0.1} envMapIntensity={1.6} />
      </mesh>
      {/* a white swirl so the roll is visible */}
      <mesh rotation-x={0.6}>
        <torusGeometry args={[MARBLE_R * 0.72, 0.05, 12, 48]} />
        <meshStandardMaterial color="#ffffff" roughness={0.2} />
      </mesh>
    </group>
  );
}

export function Bell({ layout, pb, clock }: { layout: Layout; pb: Playback; clock: Clock }) {
  const ref = useRef<Group>(null);
  const idx = layout.dominoes.length + 1;
  const geo = useMemo(() => new LatheGeometry(BELL_PROFILE.map(([r, h]) => new Vector2(r, h - BELL_DROP)), 64), []);
  useFrame(() => {
    pb.sample(idx, clock.sim, buf);
    ref.current!.position.set(buf[0], buf[1], buf[2]);
    ref.current!.quaternion.set(buf[3], buf[4], buf[5], buf[6]);
  }, -8);
  return (
    <group ref={ref}>
      <mesh geometry={geo} castShadow receiveShadow>
        <meshStandardMaterial color="#d4a437" metalness={1} roughness={0.22} side={DoubleSide} envMapIntensity={1.4} />
      </mesh>
      {/* yoke up to the pivot */}
      <mesh position={[0, -(BELL_DROP - 1.42) / 2, 0]} castShadow>
        <cylinderGeometry args={[0.07, 0.07, BELL_DROP - 1.42 + 0.1, 16]} />
        <meshStandardMaterial color="#3d2416" roughness={0.5} />
      </mesh>
      {/* clapper */}
      <mesh position={[0, -BELL_DROP + 0.35, 0]}>
        <sphereGeometry args={[0.13, 20, 16]} />
        <meshStandardMaterial color="#8a6a2a" metalness={1} roughness={0.35} />
      </mesh>
    </group>
  );
}

export function Finger({ layout, clock }: { layout: Layout; clock: Clock }) {
  const ref = useRef<Group>(null);
  const { start, yaw } = layout.pusher;
  const geo = useMemo(() => new CapsuleGeometry(FINGER.radius, FINGER.halfLength * 2, 8, 20), []);
  const dummy = useMemo(() => new Object3D(), []);
  void dummy;
  useFrame(() => {
    const d = pusherTravel(clock.sim);
    ref.current!.position.set(start[0] + Math.sin(yaw) * d, start[1], start[2] + Math.cos(yaw) * d);
    ref.current!.visible = clock.sim < 6;
  }, -8);
  const skin = "#d99a76";
  return (
    <group ref={ref} rotation={[0, yaw, 0]}>
      {/* finger along local +z */}
      <mesh geometry={geo} rotation-x={Math.PI / 2} castShadow>
        <meshPhysicalMaterial color={skin} roughness={0.55} sheen={0.6} sheenColor="#ffcfb0" />
      </mesh>
      {/* nail */}
      <mesh position={[0, FINGER.radius * 0.82, FINGER.halfLength + 0.02]} rotation-x={-0.08} scale={[1, 0.25, 1.25]}>
        <sphereGeometry args={[FINGER.radius * 0.8, 20, 12]} />
        <meshPhysicalMaterial color="#f3c9b8" roughness={0.2} clearcoat={1} />
      </mesh>
      {/* knuckle crease and the rest of the hand behind */}
      <mesh position={[0, 0.02, -FINGER.halfLength - 0.25]} rotation-x={Math.PI / 2}>
        <capsuleGeometry args={[FINGER.radius * 1.12, 0.45, 8, 20]} />
        <meshPhysicalMaterial color={skin} roughness={0.55} sheen={0.6} sheenColor="#ffcfb0" />
      </mesh>
      <mesh position={[0.05, 0.05, -1.55]} scale={[1.6, 0.75, 1.5]}>
        <sphereGeometry args={[0.45, 24, 16]} />
        <meshPhysicalMaterial color={skin} roughness={0.6} sheen={0.6} sheenColor="#ffcfb0" />
      </mesh>
    </group>
  );
}
