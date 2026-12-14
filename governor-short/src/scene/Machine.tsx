import { useMemo, useRef } from "react";
import { useFrame } from "@react-three/fiber";
import * as THREE from "three";
import { C, GZ, P, PIPES, gateVisual, pistonZ, placeBetween, ringAngle } from "../layout";
import { clock, smoothstep, stateAt } from "../sim";
import { glass, glow, toon } from "./materials";

const V = (x: number, y: number, z: number) => new THREE.Vector3(x, y, z);

/** Machine hall backdrop and floor. */
function Hall() {
  const mat = useMemo(
    () =>
      new THREE.ShaderMaterial({
        side: THREE.BackSide,
        uniforms: {},
        vertexShader: `varying float vY; void main(){ vec4 w = modelMatrix*vec4(position,1.0); vY = w.y; gl_Position = projectionMatrix*viewMatrix*w; }`,
        fragmentShader: `varying float vY; void main(){ float h = smoothstep(-3.0, 12.0, vY); vec3 a = vec3(0.98,0.70,0.48); vec3 b = vec3(0.23,0.26,0.47); gl_FragColor = vec4(mix(a,b,h),1.0); }`
      }),
    []
  );
  return (
    <group>
      <mesh position={[2.5, 5, 2]} material={mat}>
        <cylinderGeometry args={[18, 18, 40, 48, 1, true]} />
      </mesh>
      <mesh rotation-x={-Math.PI / 2} position={[2.5, P.floorY, 2]} material={toon("#4a4f78")}>
        <circleGeometry args={[18, 48]} />
      </mesh>
      {/* floor stripes */}
      {[-2, 2, 6].map((x) => (
        <mesh key={x} rotation-x={-Math.PI / 2} position={[x, P.floorY + 0.01, 4]} material={toon("#f2c230")}>
          <planeGeometry args={[0.12, 10]} />
        </mesh>
      ))}
    </group>
  );
}

/** Francis runner, spiral casing, draft tube, wicket gates and gate ring. */
function Turbine() {
  const runner = useRef<THREE.Group>(null!);
  const ring = useRef<THREE.Group>(null!);
  const gates = useRef<THREE.Group[]>([]);
  const links = useRef<THREE.Mesh[]>([]);
  const petalColors = ["#9fd8e8", "#b7e3c8", "#f5c6d6", "#ffe0a8"];

  useFrame(() => {
    const s = stateAt(clock.t);
    runner.current.rotation.y = -s.shaftAngle;
    const phi = ringAngle(s.g);
    ring.current.rotation.y = -phi;
    const open = gateVisual(s.g);
    for (let i = 0; i < P.gates; i++) {
      const th = (i / P.gates) * Math.PI * 2;
      const g = gates.current[i];
      g.rotation.y = -th - Math.PI / 2 + open * 1.0;
      // link from the ring pin to the gate lever
      const pin = V(P.ringR * Math.cos(th + phi + 0.12), P.ringY, P.ringR * Math.sin(th + phi + 0.12));
      const lever = V(P.gateR * Math.cos(th), 0.45, P.gateR * Math.sin(th));
      placeBetween(links.current[i], pin, lever);
    }
  });

  const blades = useMemo(() => Array.from({ length: 13 }, (_, i) => (i / 13) * Math.PI * 2), []);

  return (
    <group>
      {/* spiral casing (cut away) */}
      <mesh rotation-x={Math.PI / 2} rotation-z={Math.PI * 0.62} material={glass(C.steel, 0.1)}>
        <torusGeometry args={[2.7, 0.6, 16, 48, Math.PI * 1.45]} />
      </mesh>
      {/* stay ring */}
      <mesh position={[0, -0.33, 0]} material={toon(C.steelDark)}>
        <cylinderGeometry args={[2.2, 2.2, 0.06, 48, 1, false]} />
      </mesh>
      {/* draft tube */}
      <mesh position={[0, -1.45, 0]} material={glass("#9ab", 0.25)}>
        <cylinderGeometry args={[1.05, 1.5, 2.2, 32, 1, true]} />
      </mesh>
      {/* runner */}
      <group ref={runner}>
        <mesh position={[0, 0.25, 0]} material={toon(C.bronze)}>
          <cylinderGeometry args={[1.08, 1.0, 0.1, 32]} />
        </mesh>
        <mesh position={[0, -0.1, 0]} material={toon(C.bronze)}>
          <coneGeometry args={[0.4, 0.8, 24]} />
        </mesh>
        {blades.map((a, i) => (
          <mesh
            key={i}
            position={[Math.cos(a) * 0.72, 0, Math.sin(a) * 0.72]}
            rotation={[0, -a + 0.6, 0.35]}
            material={toon("#e0a060")}
          >
            <boxGeometry args={[0.65, 0.42, 0.04]} />
          </mesh>
        ))}
      </group>
      {/* wicket gates: petals */}
      {Array.from({ length: P.gates }).map((_, i) => {
        const th = (i / P.gates) * Math.PI * 2;
        return (
          <group
            key={i}
            position={[P.gateR * Math.cos(th), 0, P.gateR * Math.sin(th)]}
            ref={(el) => {
              if (el) gates.current[i] = el;
            }}
          >
            <mesh scale={[0.3, 0.3, 0.045]} material={toon(petalColors[i % 4])}>
              <sphereGeometry args={[1, 16, 10]} />
            </mesh>
            <mesh position={[0, 0.25, 0]} material={toon(C.steelDark)}>
              <cylinderGeometry args={[0.03, 0.03, 0.4]} />
            </mesh>
          </group>
        );
      })}
      {/* gate ring with links */}
      <group ref={ring} position={[0, P.ringY, 0]}>
        <mesh rotation-x={Math.PI / 2} material={toon(C.steel)}>
          <torusGeometry args={[P.ringR, 0.07, 10, 64]} />
        </mesh>
        {/* servo lug */}
        <mesh position={[P.ringR + 0.08, 0, 0]} material={toon(C.steelDark)}>
          <boxGeometry args={[0.22, 0.14, 0.22]} />
        </mesh>
      </group>
      {Array.from({ length: P.gates }).map((_, i) => (
        <mesh
          key={i}
          ref={(el) => {
            if (el) links.current[i] = el;
          }}
          material={toon(C.steelDark)}
        >
          <cylinderGeometry args={[0.025, 0.025, 1, 6]} />
        </mesh>
      ))}
    </group>
  );
}

/** Shaft, generator and the "ropes" of village load in Scene 2. */
function Generator() {
  const rotor = useRef<THREE.Group>(null!);
  const ropes = useRef<THREE.Mesh[]>([]);
  const ropeGeos = useMemo(
    () =>
      Array.from({ length: 8 }, (_, i) => {
        const a = -2.6 + i * 0.16;
        const start = V(-7, 8.5 + i * 0.35, -2 + i * 0.4);
        const end = V(Math.cos(a) * 0.32, 5.55, Math.sin(a) * 0.32 + 0.1);
        const mid = start.clone().lerp(end, 0.5).add(V(0, -0.6, 0.5));
        return new THREE.TubeGeometry(new THREE.CatmullRomCurve3([start, mid, end]), 24, 0.06, 6, false);
      }),
    []
  );
  const ropeMat = useMemo(() => glow(C.rope, 1.8), []);
  useFrame(() => {
    const t = clock.t;
    const s = stateAt(t);
    rotor.current.rotation.y = -s.shaftAngle;
    const count = Math.round(3 + 5 * smoothstep(0.7, 0.82, s.load));
    const vis = t > 4.8 && t < 15.5;
    ropes.current.forEach((r, i) => {
      r.visible = vis && i < count;
    });
    ropeMat.emissiveIntensity = 1.4 + 0.5 * Math.sin(t * 12);
  });
  return (
    <group>
      <group ref={rotor}>
        {/* shaft */}
        <mesh position={[0, 2.9, 0]} material={toon(C.steel)}>
          <cylinderGeometry args={[0.17, 0.17, 6.2, 16]} />
        </mesh>
        <mesh position={[0, 5.55, 0]} material={toon(C.steelDark)}>
          <cylinderGeometry args={[0.38, 0.38, 0.16, 24]} />
        </mesh>
        {/* rotor with poles */}
        <mesh position={[0, 4.2, 0]} material={toon("#6d7f99")}>
          <cylinderGeometry args={[1.0, 1.0, 1.0, 32]} />
        </mesh>
        {Array.from({ length: 12 }).map((_, i) => {
          const a = (i / 12) * Math.PI * 2;
          return (
            <mesh
              key={i}
              position={[Math.cos(a) * 1.05, 4.2, Math.sin(a) * 1.05]}
              rotation-y={-a}
              material={toon(i % 2 ? C.copper : "#e0533b")}
            >
              <boxGeometry args={[0.14, 0.9, 0.3]} />
            </mesh>
          );
        })}
      </group>
      {/* stator, cut away at the front */}
      <mesh position={[0, 4.2, 0]} material={toon("#c9cfd9")}>
        <cylinderGeometry args={[1.55, 1.55, 1.3, 48, 1, true, Math.PI * 0.35, Math.PI * 1.3]} />
      </mesh>
      <mesh position={[0, 4.2, 0]} material={toon("#7d8aa3")}>
        <cylinderGeometry args={[1.35, 1.35, 1.25, 48, 1, true, Math.PI * 0.35, Math.PI * 1.3]} />
      </mesh>
      {/* bracket */}
      <mesh position={[0, 4.95, 0]} material={toon(C.steelDark)}>
        <boxGeometry args={[3.3, 0.12, 0.25]} />
      </mesh>
      {ropeGeos.map((g, i) => (
        <mesh
          key={i}
          geometry={g}
          material={ropeMat}
          ref={(el) => {
            if (el) ropes.current[i] = el;
          }}
        />
      ))}
    </group>
  );
}

/** Instanced oil dots that flow along a pipe. */
function PipeFlow({
  curve,
  count,
  color,
  mode
}: {
  curve: THREE.Curve<THREE.Vector3>;
  count: number;
  color: string;
  mode: "pressure" | "open" | "return" | "pump";
}) {
  const ref = useRef<THREE.InstancedMesh>(null!);
  const mat = useMemo(() => glow(color, 1.1), [color]);
  const m = useMemo(() => new THREE.Matrix4(), []);
  const pos = useMemo(() => new THREE.Vector3(), []);
  const q = useMemo(() => new THREE.Quaternion(), []);
  const one = useMemo(() => new THREE.Vector3(1, 1, 1), []);
  useFrame(() => {
    const s = stateAt(clock.t);
    let phase = s.flowPhase;
    if (mode === "pump") phase = s.pumpPhase;
    // line B and the drain run backwards from the servo to the sump: same phase, forward along the curve
    for (let i = 0; i < count; i++) {
      const u = (((i / count + phase * (mode === "pump" ? 1 : 1.6)) % 1) + 1) % 1;
      curve.getPoint(u, pos);
      const sc = mode === "pump" ? 0.8 : 1;
      one.setScalar(sc);
      m.compose(pos, q, one);
      ref.current.setMatrixAt(i, m);
    }
    ref.current.instanceMatrix.needsUpdate = true;
  });
  return (
    <instancedMesh ref={ref} args={[undefined, undefined, count]} material={mat}>
      <sphereGeometry args={[0.04, 8, 6]} />
    </instancedMesh>
  );
}

function Pipe({ curve, color }: { curve: THREE.Curve<THREE.Vector3>; color: string }) {
  const geo = useMemo(() => new THREE.TubeGeometry(curve, 64, 0.065, 10, false), [curve]);
  return <mesh geometry={geo} material={glass(color, 0.3)} />;
}

/** Servomotor, pilot valve, flyball governor, floating lever, feedback, OPU. */
function Governor() {
  const piston = useRef<THREE.Group>(null!);
  const rod = useRef<THREE.Mesh>(null!);
  const chamberA = useRef<THREE.Mesh>(null!);
  const chamberB = useRef<THREE.Mesh>(null!);
  const fb1 = useRef<THREE.Mesh>(null!);
  const fb2 = useRef<THREE.Mesh>(null!);
  const fbMat = useMemo(() => glow(C.linkage, 0.3), []);
  const lever = useRef<THREE.Mesh>(null!);
  const collarRod = useRef<THREE.Mesh>(null!);
  const stem = useRef<THREE.Mesh>(null!);
  const spool = useRef<THREE.Group>(null!);
  const fly = useRef<THREE.Group>(null!);
  const arms = useRef<THREE.Mesh[]>([]);
  const balls = useRef<THREE.Mesh[]>([]);
  const lowers = useRef<THREE.Mesh[]>([]);
  const collar = useRef<THREE.Mesh>(null!);
  const portA = useRef<THREE.Mesh>(null!);
  const portB = useRef<THREE.Mesh>(null!);
  const accOil = useRef<THREE.Mesh>(null!);
  const needle = useRef<THREE.Mesh>(null!);
  const aMat = useMemo(() => glow(C.oilHigh, 0.6), []);
  const bMat = useMemo(() => glow(C.oilReturn, 0.6), []);

  useFrame(() => {
    const t = clock.t;
    const s = stateAt(t);
    // servomotor
    const zp = pistonZ(s.g);
    piston.current.position.set(P.servoX, P.servoY, zp);
    const phi = ringAngle(s.g);
    const lug = V((P.ringR + 0.08) * Math.cos(phi), P.ringY, (P.ringR + 0.08) * Math.sin(phi));
    placeBetween(rod.current, V(P.servoX, P.servoY, zp), lug);
    const lenA = zp - P.servoZ0;
    chamberA.current.position.set(P.servoX, P.servoY, P.servoZ0 + lenA / 2);
    chamberA.current.scale.set(1, lenA, 1);
    const lenB = P.servoZ1 - zp;
    chamberB.current.position.set(P.servoX, P.servoY, zp + lenB / 2);
    chamberB.current.scale.set(1, lenB, 1);
    aMat.emissiveIntensity = 0.4 + 1.6 * s.flow;
    bMat.emissiveIntensity = 0.3 + 1.0 * s.flow;

    // floating lever: L = feedback, R = collar, middle = pilot spool
    const yL = P.leverY + s.feedback;
    const yR = P.leverY + s.collar;
    const L = V(P.leverL, yL, GZ);
    const R = V(P.leverR, yR, GZ);
    const d = R.clone().sub(L);
    lever.current.position.copy(L).add(R).multiplyScalar(0.5);
    lever.current.rotation.set(0, 0, Math.atan2(d.y, d.x));
    const ym = (yL + yR) / 2;
    const spoolY = P.pilot.y + s.spool;
    placeBetween(stem.current, V(P.pilot.x, spoolY + 0.2, GZ), V(P.pilot.x, ym, GZ));
    spool.current.position.set(P.pilot.x, spoolY, GZ);
    const collarY = P.collarY + s.collar;
    placeBetween(collarRod.current, R, V(P.flyX, collarY, GZ));
    collar.current.position.set(P.flyX, collarY, GZ);

    // feedback linkage from the servo piston rod up to the lever
    const ch = V(P.servoX + 0.02, P.servoY, zp - 0.75);
    const k = V(P.servoX + 0.02, P.leverY + s.feedback, zp - 0.75);
    placeBetween(fb1.current, ch, k);
    placeBetween(fb2.current, k, L);
    fbMat.emissiveIntensity = 0.3 + 1.7 * smoothstep(45, 46.5, t) * (1 - smoothstep(54, 55.5, t));

    // flyball: arm angle from shaft speed, spinning
    fly.current.rotation.y = s.flyAngle;
    const top = V(0, P.flyTop - 0.05, 0);
    for (let i = 0; i < 2; i++) {
      const sgn = i ? -1 : 1;
      const ball = V(sgn * Math.sin(s.armAngle) * 0.6, P.flyTop - 0.05 - Math.cos(s.armAngle) * 0.6, 0);
      placeBetween(arms.current[i], top, ball);
      balls.current[i].position.copy(ball);
      const mid = top.clone().lerp(ball, 0.55);
      placeBetween(lowers.current[i], mid, V(0, collarY + 0.06, 0));
    }

    // ports light up when the spool uncovers them
    const opening = s.spool < -0.012 && s.enable > 0.5;
    portA.current.visible = s.spool < -0.012;
    portB.current.visible = opening;

    // accumulator oil level drops a little while the servo is moving
    const lvl = 0.55 - 0.08 * s.flow;
    accOil.current.scale.set(1, lvl, 1);
    accOil.current.position.y = P.acc.y - P.accH / 2 + (P.accH * lvl) / 2;
    needle.current.rotation.z = 0.6 - 0.3 * s.flow;
  });

  const zMid = (P.servoZ0 + P.servoZ1) / 2;
  const servoLen = P.servoZ1 - P.servoZ0;

  return (
    <group>
      {/* ---- servomotor ---- */}
      <mesh position={[P.servoX, P.servoY, zMid]} rotation-x={Math.PI / 2} material={glass(C.glass, 0.25)}>
        <cylinderGeometry args={[P.servoR, P.servoR, servoLen, 32, 1, true]} />
      </mesh>
      <mesh ref={chamberA} rotation-x={Math.PI / 2} material={aMat}>
        <cylinderGeometry args={[P.servoR - 0.03, P.servoR - 0.03, 1, 24]} />
      </mesh>
      <mesh ref={chamberB} rotation-x={Math.PI / 2} material={bMat}>
        <cylinderGeometry args={[P.servoR - 0.03, P.servoR - 0.03, 1, 24]} />
      </mesh>
      {[P.servoZ0, P.servoZ1].map((z) => (
        <mesh key={z} position={[P.servoX, P.servoY, z]} rotation-x={Math.PI / 2} material={toon(C.steelDark)}>
          <cylinderGeometry args={[P.servoR + 0.04, P.servoR + 0.04, 0.08, 32]} />
        </mesh>
      ))}
      <group ref={piston}>
        <mesh rotation-x={Math.PI / 2} material={toon("#dfe6ee")}>
          <cylinderGeometry args={[P.servoR - 0.01, P.servoR - 0.01, 0.09, 32]} />
        </mesh>
      </group>
      <mesh ref={rod} material={toon("#dfe6ee")}>
        <cylinderGeometry args={[0.05, 0.05, 1, 12]} />
      </mesh>
      <mesh position={[P.servoX, (P.servoY + P.floorY) / 2 - 0.1, zMid]} material={toon("#55607d")}>
        <boxGeometry args={[0.5, P.servoY - P.floorY - 0.3, 0.9]} />
      </mesh>

      {/* ---- feedback (restoring) linkage ---- */}
      <mesh ref={fb1} material={fbMat}>
        <cylinderGeometry args={[0.035, 0.035, 1, 8]} />
      </mesh>
      <mesh ref={fb2} material={fbMat}>
        <cylinderGeometry args={[0.035, 0.035, 1, 8]} />
      </mesh>

      {/* ---- pilot valve ---- */}
      <mesh position={P.pilot} material={glass(C.glass, 0.3)}>
        <cylinderGeometry args={[0.15, 0.15, 0.9, 24, 1, true]} />
      </mesh>
      <group ref={spool}>
        {[-0.2, 0, 0.2].map((y) => (
          <mesh key={y} position={[0, y, 0]} material={toon("#f0f4fa")}>
            <cylinderGeometry args={[0.125, 0.125, 0.09, 20]} />
          </mesh>
        ))}
        <mesh material={toon("#c7d1de")}>
          <cylinderGeometry args={[0.04, 0.04, 0.5, 8]} />
        </mesh>
      </group>
      <mesh ref={stem} material={toon("#c7d1de")}>
        <cylinderGeometry args={[0.03, 0.03, 1, 8]} />
      </mesh>
      <mesh ref={portA} position={[P.pilot.x - 0.15, 1.35, GZ]} material={glow(C.oilHigh, 2)}>
        <sphereGeometry args={[0.07, 12, 8]} />
      </mesh>
      <mesh ref={portB} position={[P.pilot.x - 0.15, 0.95, GZ]} material={glow(C.oilReturn, 2)}>
        <sphereGeometry args={[0.07, 12, 8]} />
      </mesh>
      <mesh position={[P.pilot.x, (0.6 + P.floorY) / 2, GZ]} material={toon("#55607d")}>
        <boxGeometry args={[0.35, 0.6 - P.floorY, 0.35]} />
      </mesh>

      {/* ---- floating lever ---- */}
      <mesh ref={lever} material={toon(C.brass)}>
        <boxGeometry args={[P.leverR - P.leverL + 0.16, 0.07, 0.07]} />
      </mesh>
      <mesh ref={collarRod} material={toon("#c7d1de")}>
        <cylinderGeometry args={[0.03, 0.03, 1, 8]} />
      </mesh>

      {/* ---- flyball governor (Gopal) ---- */}
      <mesh position={[P.flyX, (2.1 + P.flyTop) / 2, GZ]} material={toon(C.steel)}>
        <cylinderGeometry args={[0.04, 0.04, P.flyTop - 2.1, 10]} />
      </mesh>
      <mesh ref={collar} material={toon(C.brass)}>
        <cylinderGeometry args={[0.1, 0.1, 0.1, 16]} />
      </mesh>
      <group ref={fly} position={[P.flyX, 0, GZ]}>
        {[0, 1].map((i) => (
          <group key={i}>
            <mesh
              ref={(el) => {
                if (el) arms.current[i] = el;
              }}
              material={toon(C.brass)}
            >
              <cylinderGeometry args={[0.025, 0.025, 1, 8]} />
            </mesh>
            <mesh
              ref={(el) => {
                if (el) lowers.current[i] = el;
              }}
              material={toon(C.brass)}
            >
              <cylinderGeometry args={[0.018, 0.018, 1, 8]} />
            </mesh>
            <mesh
              ref={(el) => {
                if (el) balls.current[i] = el;
              }}
              material={toon("#f2c14e")}
            >
              <sphereGeometry args={[0.13, 20, 14]} />
            </mesh>
          </group>
        ))}
      </group>
      {/* governor cabinet frame */}
      <mesh position={[4.35, 2.1 - 0.05, GZ - 0.3]} material={toon("#55607d")}>
        <boxGeometry args={[1.9, 0.08, 0.15]} />
      </mesh>
      <mesh position={[5.25, (2.1 + P.floorY) / 2, GZ - 0.3]} material={toon("#55607d")}>
        <boxGeometry args={[0.12, 2.1 - P.floorY, 0.12]} />
      </mesh>

      {/* ---- oil pressure unit: accumulator, pump, sump ---- */}
      <mesh position={P.acc} material={glass("#dff2ff", 0.3)}>
        <cylinderGeometry args={[P.accR, P.accR, P.accH, 32, 1, true]} />
      </mesh>
      <mesh position={[P.acc.x, P.acc.y + P.accH / 2, GZ]} material={toon(C.steelDark)}>
        <sphereGeometry args={[P.accR, 24, 12, 0, Math.PI * 2, 0, Math.PI / 2]} />
      </mesh>
      <mesh position={[P.acc.x, P.acc.y - P.accH / 2, GZ]} rotation-x={Math.PI} material={toon(C.steelDark)}>
        <sphereGeometry args={[P.accR, 24, 12, 0, Math.PI * 2, 0, Math.PI / 2]} />
      </mesh>
      <mesh ref={accOil} position={[P.acc.x, P.acc.y, GZ]} material={glow(C.oilHigh, 0.9)}>
        <cylinderGeometry args={[P.accR - 0.03, P.accR - 0.03, P.accH, 28]} />
      </mesh>
      {/* gas cushion */}
      <mesh position={[P.acc.x, P.acc.y + 0.45, GZ]} material={glass("#e6f0ff", 0.35)}>
        <cylinderGeometry args={[P.accR - 0.04, P.accR - 0.04, 0.8, 28]} />
      </mesh>
      {/* pressure gauge */}
      <group position={[P.acc.x + 0.05, P.acc.y + 0.2, GZ + P.accR + 0.06]}>
        <mesh rotation-x={Math.PI / 2} material={toon("#ffffff")}>
          <cylinderGeometry args={[0.17, 0.17, 0.04, 24]} />
        </mesh>
        <mesh ref={needle} position={[0, 0, 0.03]} material={toon("#e23b3b")}>
          <boxGeometry args={[0.025, 0.24, 0.01]} />
        </mesh>
      </group>
      <mesh position={[P.acc.x, (P.acc.y - P.accH / 2 + P.floorY) / 2 - 0.2, GZ]} material={toon("#55607d")}>
        <cylinderGeometry args={[0.25, 0.35, P.acc.y - P.accH / 2 - P.floorY - 0.4, 16]} />
      </mesh>
      {/* pump and motor */}
      <mesh position={[6.25, 0.0, 2.3]} rotation-z={Math.PI / 2} material={toon("#3b6fc2")}>
        <cylinderGeometry args={[0.18, 0.18, 0.4, 20]} />
      </mesh>
      {/* sump tank */}
      <mesh
        position={P.sumpMin.clone().add(P.sumpMax).multiplyScalar(0.5)}
        material={glass(C.glass, 0.22)}
      >
        <boxGeometry args={[P.sumpMax.x - P.sumpMin.x, P.sumpMax.y - P.sumpMin.y, P.sumpMax.z - P.sumpMin.z]} />
      </mesh>
      <mesh
        position={[(P.sumpMin.x + P.sumpMax.x) / 2, P.sumpMin.y + 0.13, (P.sumpMin.z + P.sumpMax.z) / 2]}
        material={glow(C.oilReturn, 0.5)}
      >
        <boxGeometry args={[P.sumpMax.x - P.sumpMin.x - 0.04, 0.24, P.sumpMax.z - P.sumpMin.z - 0.04]} />
      </mesh>
      <mesh position={[(P.sumpMin.x + P.sumpMax.x) / 2, (P.sumpMin.y + P.floorY) / 2, (P.sumpMin.z + P.sumpMax.z) / 2]} material={toon("#55607d")}>
        <boxGeometry args={[1.0, P.sumpMin.y - P.floorY, 0.8]} />
      </mesh>

      {/* ---- pipes ---- */}
      <Pipe curve={PIPES.pressure} color={C.oilHigh} />
      <Pipe curve={PIPES.lineA} color={C.oilHigh} />
      <Pipe curve={PIPES.lineB} color={C.oilReturn} />
      <Pipe curve={PIPES.drain} color={C.oilReturn} />
      <Pipe curve={PIPES.pump} color={C.oilHigh} />
      <PipeFlow curve={PIPES.pressure} count={16} color={C.oilHigh} mode="pressure" />
      <PipeFlow curve={PIPES.lineA} count={26} color={C.oilHigh} mode="open" />
      <PipeFlow curve={PIPES.lineB} count={26} color={C.oilReturn} mode="return" />
      <PipeFlow curve={PIPES.drain} count={18} color={C.oilReturn} mode="return" />
      <PipeFlow curve={PIPES.pump} count={22} color={C.oilHigh} mode="pump" />
    </group>
  );
}

export function Machine() {
  return (
    <group>
      <Hall />
      <Turbine />
      <Generator />
      <Governor />
    </group>
  );
}
