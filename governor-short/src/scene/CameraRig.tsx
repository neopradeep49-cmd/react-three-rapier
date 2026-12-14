import { useFrame, useThree } from "@react-three/fiber";
import * as THREE from "three";
import { BINDU_RIDE, E, GZ } from "../layout";
import { clock, smoothstep } from "../sim";

type V3 = [number, number, number];
interface Key {
  t: number;
  pos: V3;
  look: V3;
}
const ex = (x: number, y: number, z: number): V3 => [E.x + x, E.y + y, E.z + z];

/** Each shot is a smooth camera move; cuts happen between shots. */
const SHOTS: Key[][] = [
  // Scene 1: wide dusk valley, push in to the powerhouse window
  [
    { t: 0, pos: ex(-6, 30, 78), look: ex(0, 5, -10) },
    { t: 2.5, pos: ex(-3, 18, 46), look: ex(0, 4, 0) },
    { t: 5, pos: ex(0, 5, 13), look: ex(0, 3, 0) }
  ],
  // Scene 2: generator, tilt down the shaft to the runner and gates
  [
    { t: 5, pos: [0.6, 6.4, 9.5], look: [0, 4.6, 0] },
    { t: 9, pos: [0.4, 4.6, 8.2], look: [0, 3.0, 0] },
    { t: 15, pos: [0.3, 2.2, 6.6], look: [0, 0.0, 0] }
  ],
  // Scene 3: orbit to the governor cabinet, flyball close-up, pilot valve
  [
    { t: 15, pos: [1.6, 2.6, 7.4], look: [2.6, 1.2, 0.8] },
    { t: 18.5, pos: [4.9, 3.0, 6.4], look: [4.5, 2.4, GZ] },
    { t: 24, pos: [5.0, 3.3, 6.3], look: [4.6, 3.3, GZ] },
    { t: 30, pos: [4.3, 1.55, 4.0], look: [4.1, 1.35, GZ] }
  ],
  // Scene 4a: follow-cam riding behind Bindu (computed below)
  [],
  // Scene 4b: pull back reveal: OPU, pilot valve, servomotor, gate ring, gates
  [
    { t: 36, pos: [2.6, 1.6, 4.6], look: [2.3, 0.7, 1.6] },
    { t: 40, pos: [2.6, 4.6, 9.4], look: [2.4, 0.5, 0.8] },
    { t: 45, pos: [2.4, 5.2, 10.8], look: [2.4, 0.6, 0.8] }
  ],
  // Scene 5: servo, feedback linkage, lever and pilot valve in one view
  [
    { t: 45, pos: [3.4, 2.3, 7.8], look: [3.4, 2.0, 1.6] },
    { t: 55, pos: [3.6, 2.4, 6.9], look: [3.5, 2.0, 1.7] }
  ],
  // Scene 6a: pull out through the hall
  [
    { t: 55, pos: [3.2, 2.4, 7.0], look: [3.0, 1.4, 1.5] },
    { t: 57, pos: [2.0, 5.5, 15.5], look: [1.5, 2.0, 0] }
  ],
  // Scene 6b: back outside at dusk, loops into frame 1
  [
    { t: 57, pos: ex(0, 7, 22), look: ex(0, 3.5, 0) },
    { t: 60, pos: ex(-6, 30, 78), look: ex(0, 5, -10) }
  ]
];
const RIDE = [30, 36] as const;

const va = new THREE.Vector3();
const vb = new THREE.Vector3();
const vc = new THREE.Vector3();
const vd = new THREE.Vector3();

function catmull(out: THREE.Vector3, p0: V3, p1: V3, p2: V3, p3: V3, u: number) {
  va.fromArray(p0);
  vb.fromArray(p1);
  vc.fromArray(p2);
  vd.fromArray(p3);
  const u2 = u * u;
  const u3 = u2 * u;
  out
    .copy(vb)
    .multiplyScalar(2)
    .add(vc.clone().sub(va).multiplyScalar(u))
    .add(va.clone().multiplyScalar(2).sub(vb.clone().multiplyScalar(5)).add(vc.clone().multiplyScalar(4)).sub(vd).multiplyScalar(u2))
    .add(va.clone().negate().add(vb.clone().multiplyScalar(3)).sub(vc.clone().multiplyScalar(3)).add(vd).multiplyScalar(u3))
    .multiplyScalar(0.5);
  return out;
}

const easeInOut = (x: number) => {
  const c = Math.min(1, Math.max(0, x));
  return c < 0.5 ? 2 * c * c : 1 - Math.pow(-2 * c + 2, 2) / 2;
};

const pos = new THREE.Vector3();
const look = new THREE.Vector3();
const bp = new THREE.Vector3();
const bt = new THREE.Vector3();

export function cameraAt(t: number) {
  if (t >= RIDE[0] && t < RIDE[1]) {
    const u = smoothstep(30.3, 36, t);
    BINDU_RIDE.getPoint(u, bp);
    BINDU_RIDE.getTangent(Math.min(u, 0.999), bt);
    pos.set(bp.x - bt.x * 1.3 + 0.3, bp.y + 0.75, bp.z - bt.z * 1.3 + 2.1);
    look.set(bp.x + bt.x * 0.4, bp.y + 0.05, bp.z + bt.z * 0.4);
    // settle into the start of the reveal shot
    const blend = smoothstep(35.2, 36, t);
    pos.lerp(new THREE.Vector3(2.6, 1.6, 4.6), blend);
    look.lerp(new THREE.Vector3(2.3, 0.7, 1.6), blend);
    return { pos, look };
  }
  const shot =
    SHOTS.find((keys) => keys.length && t >= keys[0].t && t < keys[keys.length - 1].t) ??
    SHOTS[SHOTS.length - 1];
  evalShotLinear(shot, t);
  return { pos, look };
}

function evalShotLinear(keys: Key[], t: number) {
  const total = keys[keys.length - 1].t - keys[0].t;
  const et = keys[0].t + total * easeInOut((t - keys[0].t) / total);
  let i = 0;
  while (i < keys.length - 2 && et > keys[i + 1].t) i++;
  const k1 = keys[i];
  const k2 = keys[i + 1];
  const k0 = keys[Math.max(0, i - 1)];
  const k3 = keys[Math.min(keys.length - 1, i + 2)];
  const u = Math.min(1, Math.max(0, (et - k1.t) / (k2.t - k1.t)));
  catmull(pos, k0.pos, k1.pos, k2.pos, k3.pos, u);
  catmull(look, k0.look, k1.look, k2.look, k3.look, u);
}

export function CameraRig() {
  const { camera } = useThree();
  useFrame(() => {
    const { pos, look } = cameraAt(clock.t);
    camera.position.copy(pos);
    camera.lookAt(look);
    camera.updateMatrixWorld();
  }, -100);
  return null;
}
