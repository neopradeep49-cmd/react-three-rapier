import { useMemo, useRef } from "react";
import { useFrame, useThree } from "@react-three/fiber";
import * as THREE from "three";
import { BINDU_RIDE, C, GZ, P } from "../layout";
import { clock, smoothstep, stateAt } from "../sim";
import { toon } from "./materials";

function Eyes({
  spacing = 0.09,
  size = 0.06,
  lid = 0
}: {
  spacing?: number;
  size?: number;
  /** 0 = wide awake, 1 = closed */
  lid?: number;
}) {
  return (
    <group>
      {[-1, 1].map((s) => (
        <group key={s} position={[s * spacing, 0, 0]}>
          <mesh material={toon("#ffffff")}>
            <sphereGeometry args={[size, 16, 12]} />
          </mesh>
          <mesh position={[0, -size * 0.1, size * 0.72]} material={toon("#1b1d2a")}>
            <sphereGeometry args={[size * 0.45, 12, 8]} />
          </mesh>
          <mesh position={[size * 0.15, size * 0.15, size * 0.95]} material={toon("#ffffff")}>
            <sphereGeometry args={[size * 0.13, 8, 6]} />
          </mesh>
          {lid > 0 && (
            <mesh rotation-x={-Math.PI / 2 + (1 - lid) * -1.2} material={toon("#7d8aa3")}>
              <sphereGeometry args={[size * 1.08, 16, 8, 0, Math.PI * 2, 0, Math.PI / 2]} />
            </mesh>
          )}
        </group>
      ))}
    </group>
  );
}

function Smile({ r = 0.05, color = "#1b1d2a" }: { r?: number; color?: string }) {
  return (
    <mesh rotation-z={Math.PI} material={toon(color)}>
      <torusGeometry args={[r, r * 0.22, 6, 16, Math.PI]} />
    </mesh>
  );
}

/** Bindu, the oil drop narrator. */
export function Bindu() {
  const { camera } = useThree();
  const root = useRef<THREE.Group>(null!);
  const body = useRef<THREE.Group>(null!);
  const mat = useMemo(
    () =>
      new THREE.MeshPhysicalMaterial({
        color: C.oilHigh,
        emissive: C.oilHigh,
        emissiveIntensity: 0.35,
        roughness: 0.15,
        clearcoat: 1,
        clearcoatRoughness: 0.05
      }),
    []
  );
  const geo = useMemo(() => {
    const pts: THREE.Vector2[] = [];
    for (let i = 0; i <= 24; i++) {
      const a = (i / 24) * Math.PI;
      // teardrop profile: round bottom, pointed top
      const y = -Math.cos(a);
      const r = Math.sin(a) * (1 - 0.45 * Math.max(0, y)) ** 1.6;
      pts.push(new THREE.Vector2(Math.max(r, 0.0001), y * (y > 0 ? 1.35 : 1)));
    }
    return new THREE.LatheGeometry(pts, 32);
  }, []);
  const red = useMemo(() => new THREE.Color(C.oilHigh), []);
  const blue = useMemo(() => new THREE.Color(C.oilReturn), []);
  const tmp = useMemo(() => new THREE.Vector3(), []);
  const camOffset = useMemo(() => new THREE.Vector3(), []);

  useFrame(() => {
    const t = clock.t;
    // which mode is Bindu in?
    let scale = 0.17;
    let attached = false;
    if (t < 15 || t >= 57) {
      attached = true;
    } else if (t < 30) {
      // waiting at the accumulator outlet, bouncing, ready to go
      tmp.set(P.acc.x - P.accR - 0.15, 1.42, GZ + 0.12);
      scale = 0.13;
    } else if (t < 55) {
      const u = smoothstep(30.3, 36, t);
      BINDU_RIDE.getPoint(u, tmp);
      tmp.y += 0.13;
      if (t > 36) tmp.set(P.servoX + 0.05, P.servoY + P.servoR + 0.18, 1.75);
      scale = 0.13;
    } else {
      // 55..57 sliding home to the sump
      const u = smoothstep(55, 56.5, t);
      tmp.set(P.drainOut.x, P.drainOut.y + 0.25 - 0.45 * u, GZ);
      scale = 0.14;
    }
    if (attached) {
      camOffset.set(-0.4, 0.22, -2.2);
      camOffset.applyQuaternion(camera.quaternion);
      root.current.position.copy(camera.position).add(camOffset);
      scale = 0.105;
    } else {
      root.current.position.copy(tmp);
    }
    // face the camera
    root.current.quaternion.copy(camera.quaternion);
    const pop = smoothstep(0.3, 0.9, t);
    const bounce = Math.sin(t * 7) * 0.06;
    body.current.scale.set(scale * (1 - bounce * 0.5) * pop, scale * (1 + bounce) * pop, scale * (1 - bounce * 0.5) * pop);
    body.current.position.y = Math.abs(Math.sin(t * 3.5)) * scale * 0.35;
    // red while pressurised, blue once it has done its job
    const k = smoothstep(54.5, 56, t);
    mat.color.copy(red).lerp(blue, k);
    mat.emissive.copy(mat.color);
  });

  return (
    <group ref={root} renderOrder={10}>
      <group ref={body}>
        <mesh geometry={geo} material={mat} />
        <group position={[0, 0.05, 0.85]}>
          <Eyes spacing={0.32} size={0.22} />
        </group>
        <group position={[0, -0.38, 0.9]}>
          <Smile r={0.2} color="#5a0f12" />
        </group>
        {/* cheeks */}
        {[-1, 1].map((s) => (
          <mesh key={s} position={[s * 0.55, -0.25, 0.75]} material={toon("#ff8a8a")}>
            <sphereGeometry args={[0.09, 8, 6]} />
          </mesh>
        ))}
      </group>
    </group>
  );
}

/** Gopal's face on top of the flyball governor; he bows at the end. */
export function Gopal() {
  const head = useRef<THREE.Group>(null!);
  useFrame(() => {
    const t = clock.t;
    const s = stateAt(t);
    const bow = smoothstep(55.5, 56.3, t) * (1 - smoothstep(56.8, 57.4, t));
    head.current.rotation.x = bow * 0.6;
    // he leans in a little when the turbine is slow
    head.current.rotation.z = (s.n - 1) * 8;
  });
  return (
    <group position={[P.flyX, P.flyTop + 0.2, GZ]}>
      <group ref={head}>
        <mesh material={toon(C.brass)}>
          <sphereGeometry args={[0.22, 24, 16]} />
        </mesh>
        {/* conductor's cap */}
        <mesh position={[0, 0.2, 0]} material={toon("#2a2f55")}>
          <cylinderGeometry args={[0.16, 0.19, 0.16, 20]} />
        </mesh>
        <group position={[0, 0.03, 0.18]}>
          <Eyes spacing={0.075} size={0.05} />
        </group>
        {/* moustache */}
        {[-1, 1].map((s) => (
          <mesh key={s} position={[s * 0.06, -0.06, 0.2]} rotation-z={s * 0.4} material={toon("#4a3020")}>
            <capsuleGeometry args={[0.02, 0.06, 4, 8]} />
          </mesh>
        ))}
      </group>
    </group>
  );
}

/** Big Sero, the sleepy giant servomotor: eyes open when oil pushes him. */
export function BigSero() {
  const lidRef = useRef(0.6);
  const grp = useRef<THREE.Group>(null!);
  const lids = useRef<THREE.Mesh[]>([]);
  useFrame(() => {
    const t = clock.t;
    const s = stateAt(t);
    const awake = Math.max(s.flow, smoothstep(30, 31, t) * (1 - smoothstep(42, 44, t)));
    lidRef.current = 0.65 * (1 - awake);
    lids.current.forEach((l) => {
      l.rotation.x = -Math.PI / 2 - (1 - lidRef.current) * 1.3 + 0.0;
      l.visible = lidRef.current > 0.05;
    });
    // yawn at the end
    grp.current.scale.setScalar(1 + 0.05 * smoothstep(55.5, 56.5, t) * (1 - smoothstep(56.5, 57, t)));
  });
  return (
    <group ref={grp} position={[P.servoX, P.servoY + 0.05, P.servoZ1 + 0.06]}>
      {[-1, 1].map((sx) => (
        <group key={sx} position={[sx * 0.1, 0.04, 0]}>
          <mesh material={toon("#ffffff")}>
            <sphereGeometry args={[0.075, 16, 12]} />
          </mesh>
          <mesh position={[0, -0.01, 0.055]} material={toon("#1b1d2a")}>
            <sphereGeometry args={[0.035, 10, 8]} />
          </mesh>
          <mesh
            ref={(el) => {
              if (el) lids.current[sx > 0 ? 1 : 0] = el;
            }}
            material={toon(C.steelDark)}
          >
            <sphereGeometry args={[0.082, 16, 8, 0, Math.PI * 2, 0, Math.PI / 2]} />
          </mesh>
        </group>
      ))}
      <group position={[0, -0.1, 0.02]}>
        <Smile r={0.05} />
      </group>
    </group>
  );
}
