import * as THREE from "three";
import { clamp } from "./sim";

/** Colour code used everywhere in the Short. */
export const C = {
  oilHigh: "#ff4a3d",
  oilReturn: "#3da5ff",
  water: "#36d6c3",
  steel: "#8ea3b8",
  steelDark: "#5d6f86",
  brass: "#e7b24a",
  bronze: "#c98b4e",
  cream: "#f4e7cf",
  copper: "#d0683a",
  glass: "#bfe6ff",
  linkage: "#7dff9a",
  rope: "#ffd84a"
};

/** Exterior valley sits far behind the machine hall backdrop. */
export const E = new THREE.Vector3(0, 0, -200);

/** Plane of the governor cabinet, pilot valve and OPU. */
export const GZ = 1.9;

export const P = {
  servoX: 2.25,
  servoY: 0.55,
  servoZ0: 1.25,
  servoZ1: 2.45,
  servoR: 0.28,
  ringR: 2.0,
  ringY: 0.55,
  gateR: 1.6,
  gates: 20,
  pilot: new THREE.Vector3(4.0, 1.15, GZ),
  leverY: 2.0,
  leverL: 3.3,
  leverR: 4.7,
  flyX: 4.7,
  collarY: 2.5,
  flyTop: 3.55,
  acc: new THREE.Vector3(6.6, 1.45, GZ),
  accH: 1.9,
  accR: 0.42,
  sumpMin: new THREE.Vector3(4.8, -0.45, 1.45),
  sumpMax: new THREE.Vector3(5.9, 0.25, 2.35),
  drainOut: new THREE.Vector3(5.3, 0.55, GZ),
  floorY: -2.6
};

/** Visual gate opening, stretched so a 0.70 to 0.82 change reads clearly. */
export const gateVisual = (g: number) => clamp((g - 0.6) / (0.86 - 0.6), 0.05, 1);
export const ringAngle = (g: number) => (gateVisual(g) - 0.5) * 0.32;
export const ROD_LEN = 1.75;
export const pistonZ = (g: number) => P.ringR * Math.sin(ringAngle(g)) + ROD_LEN;

/** Round-cornered polyline for pipes. */
export function pipeCurve(points: [number, number, number][], r = 0.12) {
  const v = points.map((p) => new THREE.Vector3(...p));
  const out: THREE.Vector3[] = [v[0]];
  for (let i = 1; i < v.length - 1; i++) {
    const a = v[i].clone().sub(v[i - 1]);
    const b = v[i + 1].clone().sub(v[i]);
    const ra = Math.min(r, a.length() / 2);
    const rb = Math.min(r, b.length() / 2);
    out.push(v[i].clone().sub(a.normalize().multiplyScalar(ra)));
    out.push(v[i].clone());
    out.push(v[i].clone().add(b.normalize().multiplyScalar(rb)));
  }
  out.push(v[v.length - 1]);
  // drop the exact corners for a smooth fillet
  const pts = out.filter((_, i) => !(i % 3 === 2 && i < out.length - 1));
  return new THREE.CatmullRomCurve3(pts, false, "centripetal", 0.5);
}

const pv = P.pilot;
export const PIPES = {
  /** accumulator to pilot valve pressure port (always high pressure) */
  pressure: pipeCurve([
    [P.acc.x - P.accR, 1.15, GZ],
    [pv.x + 0.14, 1.15, GZ]
  ]),
  /** pilot valve port A to servo rod side (opening side) */
  lineA: pipeCurve([
    [pv.x - 0.14, 1.35, GZ],
    [3.0, 1.35, GZ],
    [3.0, 1.35, 1.4],
    [P.servoX, 1.35, 1.4],
    [P.servoX, P.servoY + P.servoR, 1.4]
  ]),
  /** servo cap side back to pilot valve port B */
  lineB: pipeCurve([
    [P.servoX, P.servoY + P.servoR, 2.3],
    [P.servoX, 0.95, 2.3],
    [3.2, 0.95, 2.3],
    [3.2, 0.95, GZ],
    [pv.x - 0.14, 0.95, GZ]
  ]),
  /** pilot valve drain to sump */
  drain: pipeCurve([
    [pv.x, pv.y - 0.45, GZ],
    [pv.x, 0.62, GZ],
    [P.drainOut.x, 0.62, GZ],
    [P.drainOut.x, P.drainOut.y, GZ]
  ]),
  /** pump: sump to accumulator */
  pump: pipeCurve([
    [5.75, 0.0, 2.2],
    [6.25, 0.0, 2.2],
    [6.25, 0.0, GZ + 0.0],
    [P.acc.x, 0.0, GZ],
    [P.acc.x, P.acc.y - P.accH / 2, GZ]
  ])
};

/** Path Bindu rides in Scene 4: accumulator, pilot valve, line A, servo. */
export const BINDU_RIDE = (() => {
  const pts: THREE.Vector3[] = [];
  const add = (c: THREE.Curve<THREE.Vector3>, n: number) => {
    for (let i = 0; i <= n; i++) pts.push(c.getPoint(i / n));
  };
  add(PIPES.pressure, 10);
  pts.push(new THREE.Vector3(pv.x, 1.25, GZ));
  add(PIPES.lineA, 24);
  pts.push(new THREE.Vector3(P.servoX, P.servoY + 0.05, 1.5));
  return new THREE.CatmullRomCurve3(pts, false, "centripetal");
})();

const _q = new THREE.Quaternion();
const _up = new THREE.Vector3(0, 1, 0);
/** Place a unit-height Y cylinder between two points. */
export function placeBetween(o: THREE.Object3D, a: THREE.Vector3, b: THREE.Vector3) {
  const d = b.clone().sub(a);
  const len = d.length();
  o.position.copy(a).add(b).multiplyScalar(0.5);
  _q.setFromUnitVectors(_up, d.normalize());
  o.quaternion.copy(_q);
  o.scale.set(1, Math.max(len, 1e-4), 1);
}
