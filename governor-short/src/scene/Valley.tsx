import { useMemo, useRef } from "react";
import { useFrame } from "@react-three/fiber";
import * as THREE from "three";
import { C, E } from "../layout";
import { clock, mulberry32, smoothstep } from "../sim";
import { glow, gradientMaterial, toon } from "./materials";

const HOUSES = 64;

/** Exterior: Himalayan valley, dam, powerhouse and the village that switches on. */
export function Valley() {
  const rand = useMemo(() => mulberry32(7), []);
  const houses = useMemo(() => {
    const list: { x: number; z: number; s: number; r: number; on: number }[] = [];
    for (let i = 0; i < HOUSES; i++) {
      const x = -26 + rand() * 52;
      const z = 16 + rand() * 34;
      // keep the river corridor free
      if (Math.abs(x - 2) < 3) continue;
      list.push({ x, z, s: 0.8 + rand() * 0.7, r: rand() * Math.PI, on: 0.5 + ((x + 26) / 52) * 1.4 + rand() * 0.3 });
    }
    return list;
  }, [rand]);

  const bodies = useRef<THREE.InstancedMesh>(null!);
  const roofs = useRef<THREE.InstancedMesh>(null!);
  const windows = useRef<THREE.InstancedMesh>(null!);
  const rope = useRef<THREE.Mesh>(null!);
  const ropeMat = useMemo(() => glow(C.rope, 2), []);
  const winOff = useMemo(() => new THREE.Color("#2a2f45"), []);
  const winOn = useMemo(() => new THREE.Color("#ffd36b"), []);
  const tmp = useMemo(() => new THREE.Color(), []);

  const roofColors = ["#c2453b", "#3b6fc2", "#2f8f6a", "#b8743b"];

  const mounted = useRef(false);
  useFrame(() => {
    const t = clock.t;
    const m = new THREE.Matrix4();
    if (!mounted.current) {
      mounted.current = true;
      houses.forEach((h, i) => {
        const q = new THREE.Quaternion().setFromEuler(new THREE.Euler(0, h.r * 0.2, 0));
        m.compose(new THREE.Vector3(h.x, 1 * h.s, h.z), q, new THREE.Vector3(2.2 * h.s, 2 * h.s, 2 * h.s));
        bodies.current.setMatrixAt(i, m);
        m.compose(new THREE.Vector3(h.x, 2.6 * h.s, h.z), q.clone().multiply(new THREE.Quaternion().setFromEuler(new THREE.Euler(0, Math.PI / 4, 0))), new THREE.Vector3(2.0 * h.s, 1.2 * h.s, 2.0 * h.s));
        roofs.current.setMatrixAt(i, m);
        roofs.current.setColorAt(i, new THREE.Color(roofColors[i % 4]));
        m.compose(new THREE.Vector3(h.x, 1.1 * h.s, h.z + 1.01 * h.s), q, new THREE.Vector3(0.9 * h.s, 0.8 * h.s, 1));
        windows.current.setMatrixAt(i, m);
      });
      bodies.current.instanceMatrix.needsUpdate = true;
      roofs.current.instanceMatrix.needsUpdate = true;
      if (roofs.current.instanceColor) roofs.current.instanceColor.needsUpdate = true;
    }
    // windows switch on in a wave across the valley (0:00.5 to 0:02.5), and are lit again at the end
    houses.forEach((h, i) => {
      const on = t > 50 ? 1 : smoothstep(h.on, h.on + 0.15, t);
      tmp.copy(winOff).lerp(winOn, on);
      windows.current.setColorAt(i, tmp);
    });
    if (windows.current.instanceColor) windows.current.instanceColor.needsUpdate = true;
    const ropeOn = t > 50 ? 1 : smoothstep(1.0, 2.0, t);
    rope.current.visible = ropeOn > 0.01;
    ropeMat.emissiveIntensity = 1.2 + 0.8 * Math.sin(t * 9) * 0.5 + 0.8 * ropeOn;
  });

  const ropeGeo = useMemo(() => {
    const curve = new THREE.CatmullRomCurve3([
      new THREE.Vector3(0, 1.5, 30),
      new THREE.Vector3(0, 7, 18),
      new THREE.Vector3(0, 5, 6),
      new THREE.Vector3(0, 3.5, 4.1)
    ]);
    return new THREE.TubeGeometry(curve, 48, 0.28, 8, false);
  }, []);

  const mountains = useMemo(() => {
    const r = mulberry32(3);
    const list: { x: number; z: number; h: number; w: number; c: string }[] = [];
    for (let i = 0; i < 14; i++) {
      const far = i < 7;
      list.push({
        x: -150 + (i % 7) * 50 + r() * 20,
        z: far ? -230 - r() * 40 : -150 - r() * 30,
        h: far ? 90 + r() * 60 : 50 + r() * 30,
        w: far ? 55 + r() * 20 : 40 + r() * 15,
        c: far ? "#6f78a8" : "#4f6a8a"
      });
    }
    return list;
  }, []);

  const trees = useMemo(() => {
    const r = mulberry32(11);
    const list: [number, number, number][] = [];
    for (let i = 0; i < 70; i++) {
      const x = -60 + r() * 120;
      const z = -40 + r() * 100;
      if (Math.abs(x) < 9 && z > -12 && z < 10) continue;
      if (Math.abs(x - 2) < 4) continue;
      list.push([x, z, 1 + r() * 1.5]);
    }
    return list;
  }, []);
  const treeRef = useRef<THREE.InstancedMesh>(null!);
  const treesDone = useRef(false);
  useFrame(() => {
    if (treesDone.current) return;
    treesDone.current = true;
    const m = new THREE.Matrix4();
    trees.forEach(([x, z, s], i) => {
      m.compose(new THREE.Vector3(x, 2.5 * s, z), new THREE.Quaternion(), new THREE.Vector3(s, s, s));
      treeRef.current.setMatrixAt(i, m);
    });
    treeRef.current.instanceMatrix.needsUpdate = true;
  });

  const flagColors = ["#2d6cdf", "#ffffff", "#e23b3b", "#2fa45a", "#f2c230"];

  return (
    <group position={E}>
      {/* ground and river */}
      <mesh rotation-x={-Math.PI / 2} position={[0, 0, -40]} material={toon("#5f9e58")}>
        <planeGeometry args={[700, 300]} />
      </mesh>
      <mesh rotation-x={-Math.PI / 2} position={[2, 0.05, 30]} material={toon(C.water, C.water, 0.25)}>
        <planeGeometry args={[4, 140]} />
      </mesh>
      {/* reservoir and dam */}
      <mesh rotation-x={-Math.PI / 2} position={[0, 9.5, -100]} material={toon(C.water, C.water, 0.3)}>
        <planeGeometry args={[160, 80]} />
      </mesh>
      <mesh position={[0, 5.5, -60]} material={toon("#c9c3b8")}>
        <boxGeometry args={[70, 11, 5]} />
      </mesh>
      {/* penstock */}
      <mesh material={toon(C.steelDark)}>
        <tubeGeometry
          args={[
            new THREE.CatmullRomCurve3([
              new THREE.Vector3(4, 8, -58),
              new THREE.Vector3(4, 5, -30),
              new THREE.Vector3(3, 2, -4)
            ]),
            32,
            0.9,
            12,
            false
          ]}
        />
      </mesh>
      {/* powerhouse */}
      <mesh position={[0, 3, 0]} material={toon(C.cream)}>
        <boxGeometry args={[14, 6, 8]} />
      </mesh>
      <mesh position={[0, 6.3, 0]} material={toon("#b0473b")}>
        <boxGeometry args={[15, 0.6, 9]} />
      </mesh>
      {[-4.5, -1.5, 1.5, 4.5].map((x) => (
        <mesh key={x} position={[x, 3.2, 4.02]} material={glow("#ffcf6b", 1.6)}>
          <planeGeometry args={[2, 2.6]} />
        </mesh>
      ))}
      {/* prayer flags */}
      {Array.from({ length: 15 }).map((_, i) => {
        const x = -9 + i * 1.3;
        const y = 8.6 - Math.sin((i / 14) * Math.PI) * 1.1;
        return (
          <mesh key={i} position={[x, y, 5]} material={toon(flagColors[i % 5])}>
            <planeGeometry args={[0.9, 1.0]} />
          </mesh>
        );
      })}
      {[-9.8, 9.8].map((x) => (
        <mesh key={x} position={[x, 4.5, 5]} material={toon("#7a5a3a")}>
          <cylinderGeometry args={[0.12, 0.12, 9]} />
        </mesh>
      ))}
      {/* village */}
      <instancedMesh ref={bodies} args={[undefined, undefined, houses.length]} material={toon("#efe2c8")}>
        <boxGeometry />
      </instancedMesh>
      <instancedMesh ref={roofs} args={[undefined, undefined, houses.length]} material={toon("#ffffff")}>
        <coneGeometry args={[1, 1, 4]} />
      </instancedMesh>
      <instancedMesh ref={windows} args={[undefined, undefined, houses.length]}>
        <planeGeometry />
        <meshBasicMaterial toneMapped={false} />
      </instancedMesh>
      {/* the load: a rope of light from the village to the generator */}
      <mesh ref={rope} geometry={ropeGeo} material={ropeMat} />
      {/* trees */}
      <instancedMesh ref={treeRef} args={[undefined, undefined, trees.length]} material={toon("#2f7a4a")}>
        <coneGeometry args={[1.4, 5, 7]} />
      </instancedMesh>
      {/* mountains with snow caps */}
      {mountains.map((m, i) => (
        <group key={i} position={[m.x, 0, m.z]}>
          <mesh position={[0, m.h / 2, 0]} material={toon(m.c)}>
            <coneGeometry args={[m.w, m.h, 6]} />
          </mesh>
          <mesh position={[0, m.h - m.h * 0.14, 0]} material={toon("#f7fbff")}>
            <coneGeometry args={[m.w * 0.285, m.h * 0.285, 6]} />
          </mesh>
        </group>
      ))}
    </group>
  );
}

/** Sky dome shared by the whole film. */
export function Sky() {
  const mat = useMemo(() => gradientMaterial("#1b2a4a", "#3a4a6a", "#f6a15b"), []);
  return (
    <mesh material={mat} renderOrder={-10}>
      <sphereGeometry args={[800, 32, 16]} />
    </mesh>
  );
}
