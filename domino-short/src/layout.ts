// Pure layout of the whole domino run. No three.js or React here, so the
// same file is used by the browser (bake + render) and by Node checks.
//
// Units: 1 unit = 5 cm (a domino is 0.5 x 1 x 0.15 units, a real 25 x 50 x 7.5 mm tile).
// Table top is y = 0. A domino's local axes: x = width, y = height,
// z = thickness = the direction it falls ("forward").

export type V3 = [number, number, number];

export type Section =
  | "start"
  | "scurve"
  | "spiral"
  | "stairs"
  | "plateau"
  | "split"
  | "laneL"
  | "laneR"
  | "spur"
  | "wall"
  | "merge"
  | "fanout"
  | "word"
  | "fanin"
  | "grow";

export interface Domino {
  id: number;
  /** centre of the box */
  pos: V3;
  /** yaw: local +z (forward) maps to (sin yaw, 0, cos yaw) */
  yaw: number;
  /** extra rotation for wall caps lying flat (radians about local x) */
  pitch: number;
  /** uniform scale applied to the 0.5 x 1 x 0.15 tile */
  scale: number;
  color: string;
  /** word field only: back face plate is lit ("on") or dark ("off") */
  plate: "on" | "off" | null;
  section: Section;
  /** dominoes that are supposed to knock this one over */
  prev: number[];
}

export interface StaticBox {
  pos: V3;
  size: V3; // full size
  yaw: number;
  pitch?: number; // rotation about local x (ramp slope)
  kind: "step" | "plateau" | "ramp" | "rampWall" | "post" | "beam";
}

export const DOMINO: V3 = [0.5, 1, 0.15];
export const SPACING = 0.6; // 0.6 x domino height, centre to centre
export const RISE = 0.25; // stair rise per step
export const STEPS = 10;
export const PLATEAU_H = RISE * (STEPS + 1);
export const GROW_FACTOR = 1.25;
export const GROW_COUNT = 10;
export const MARBLE_R = 0.35;
export const FONT: Record<string, string[]> = {
  N: ["X...X", "XX..X", "XX..X", "X.X.X", "X..XX", "X..XX", "X...X"],
  E: ["XXXXX", "X....", "X....", "XXXX.", "X....", "X....", "XXXXX"],
  P: ["XXXX.", "X...X", "X...X", "XXXX.", "X....", "X....", "X...."],
  A: [".XXX.", "X...X", "X...X", "XXXXX", "X...X", "X...X", "X...X"],
  L: ["X....", "X....", "X....", "X....", "X....", "X....", "XXXXX"]
};
export const WORD = "NEPAL";

type P2 = { x: number; z: number };

function hsl(h: number, s: number, l: number) {
  return `hsl(${Math.round(((h % 360) + 360) % 360)}, ${Math.round(s)}%, ${Math.round(l)}%)`;
}

/** Dense turtle path on the table plane. Heading a: direction (sin a, cos a). */
class Turtle {
  pts: P2[] = [];
  x: number;
  z: number;
  a: number;
  constructor(x: number, z: number, a: number) {
    this.x = x;
    this.z = z;
    this.a = a;
    this.pts.push({ x, z });
  }
  private push() {
    this.pts.push({ x: this.x, z: this.z });
  }
  straight(len: number, ds = 0.02) {
    const n = Math.max(1, Math.round(len / ds));
    for (let i = 0; i < n; i++) {
      this.x += Math.sin(this.a) * (len / n);
      this.z += Math.cos(this.a) * (len / n);
      this.push();
    }
  }
  /** turn by deg (positive = towards +x when heading +z) on radius r */
  arc(r: number, deg: number, ds = 0.02) {
    const ang = (Math.abs(deg) * Math.PI) / 180;
    const n = Math.max(1, Math.round((ang * r) / ds));
    const sgn = Math.sign(deg);
    for (let i = 0; i < n; i++) {
      this.a += (sgn * ang) / n;
      this.x += Math.sin(this.a) * ((ang * r) / n);
      this.z += Math.cos(this.a) * ((ang * r) / n);
      this.push();
    }
  }
  /** append points given in a local frame (origin + heading) */
  appendLocal(local: P2[], endHeadingLocal: number) {
    const c = Math.cos(this.a);
    const s = Math.sin(this.a);
    // local: x = lateral (right of heading), z = forward
    const ox = this.x;
    const oz = this.z;
    for (const p of local) {
      // forward vector (s, c), right vector (c, -s)
      this.x = ox + p.z * s + p.x * c;
      this.z = oz + p.z * c - p.x * s;
      this.push();
    }
    this.a += endHeadingLocal;
  }
}

/**
 * Double spiral in its own frame: enters at the origin heading +z and leaves
 * heading +z again, after winding in clockwise and back out between its own arms.
 */
function doubleSpiral(turns: number, c: number, b: number) {
  const T = turns * 2 * Math.PI;
  const ds = 0.02;
  // inbound arm, outer end first: angle phi = pi + th, th from T down to 0
  const inbound: P2[] = [];
  const steps = 4000;
  for (let i = 0; i <= steps; i++) {
    const th = T * (1 - i / steps);
    const r = 2 * c + b * th;
    inbound.push({ x: r * Math.cos(Math.PI + th), z: r * Math.sin(Math.PI + th) });
  }
  const s1: P2[] = [];
  const n1 = Math.round((Math.PI * c) / ds);
  for (let i = 1; i <= n1; i++) {
    const al = Math.PI * (1 - i / n1);
    s1.push({ x: -c + c * Math.cos(al), z: c * Math.sin(al) });
  }
  const s2: P2[] = [];
  for (let i = 1; i <= n1; i++) {
    const al = Math.PI + Math.PI * (i / n1); // centred (c,0), from (0,0) down round to (2c,0)
    s2.push({ x: c + c * Math.cos(al), z: c * Math.sin(al) });
  }
  const outbound = inbound
    .slice()
    .reverse()
    .slice(1)
    .map((p) => ({ x: -p.x, z: -p.z }));
  const all = [...inbound, ...s1, ...s2, ...outbound];
  // frame: start point and heading of inbound arm
  const p0 = all[0];
  const p1 = all[3];
  const h0 = Math.atan2(p1.x - p0.x, p1.z - p0.z);
  const q0 = all[all.length - 4];
  const q1 = all[all.length - 1];
  const h1 = Math.atan2(q1.x - q0.x, q1.z - q0.z);
  // rotate so the start heading is +z, translate start to origin
  const rot = (p: P2): P2 => {
    const dx = p.x - p0.x;
    const dz = p.z - p0.z;
    const c2 = Math.cos(-h0);
    const s2 = Math.sin(-h0);
    // rotate heading angle by -h0: a vector (sin a, cos a) -> (sin(a-h0), cos(a-h0))
    return { x: dx * c2 + dz * s2, z: -dx * s2 + dz * c2 };
  };
  const local = all.map(rot);
  const centre = rot({ x: 0, z: 0 });
  // Turtle.appendLocal expects x = right of heading. With heading (sin a, cos a)
  // the right vector is (cos a, -sin a); our rotated x is exactly world x for a = 0.
  return { local, turn: h1 - h0, centre };
}

/** Resample a dense polyline at fixed arclength spacing. */
function resample(pts: P2[], spacing: number, startAt = 0) {
  const out: { x: number; z: number; yaw: number }[] = [];
  let acc = 0;
  let next = startAt;
  for (let i = 1; i < pts.length; i++) {
    const a = pts[i - 1];
    const b = pts[i];
    const seg = Math.hypot(b.x - a.x, b.z - a.z);
    while (seg > 0 && next <= acc + seg) {
      const f = (next - acc) / seg;
      out.push({ x: a.x + (b.x - a.x) * f, z: a.z + (b.z - a.z) * f, yaw: 0 });
      next += spacing;
    }
    acc += seg;
  }
  // yaw from neighbouring dense points
  const yawAt = (x: number, z: number) => {
    let best = 0;
    let bd = Infinity;
    for (let i = 0; i < pts.length; i++) {
      const d = (pts[i].x - x) ** 2 + (pts[i].z - z) ** 2;
      if (d < bd) {
        bd = d;
        best = i;
      }
    }
    const i0 = Math.max(0, best - 3);
    const i1 = Math.min(pts.length - 1, best + 3);
    return Math.atan2(pts[i1].x - pts[i0].x, pts[i1].z - pts[i0].z);
  };
  for (const o of out) o.yaw = yawAt(o.x, o.z);
  return out;
}

export interface Layout {
  dominoes: Domino[];
  statics: StaticBox[];
  plateau: { origin: V3; yaw: number; length: number; width: number };
  spiralCentre: V3;
  wordCentre: V3;
  wordYaw: number;
  marble: V3;
  bell: { pivot: V3; yaw: number };
  pusher: { start: V3; yaw: number };
  sections: Record<string, number[]>;
}

export function buildLayout(tweaks: Record<string, number> = {}): Layout {
  const dominoes: Domino[] = [];
  const statics: StaticBox[] = [];
  const add = (d: Omit<Domino, "id">) => {
    const id = dominoes.length;
    dominoes.push({ ...d, id });
    return id;
  };

  // ---------- ground run: straight, S-curve, double spiral, run-up ----------
  const t = new Turtle(0, 0, 0);
  const segStart: { name: Section; at: number }[] = [];
  const mark = (name: Section) => segStart.push({ name, at: t.pts.length - 1 });
  mark("start");
  t.straight(13.8);
  mark("scurve");
  t.arc(4.5, 110);
  t.arc(4.5, -110);
  t.straight(2.4);
  mark("spiral");
  const sp = doubleSpiral(1.25, 1.8, 0.4);
  const spOrigin = { x: t.x, z: t.z, a: t.a };
  t.appendLocal(sp.local, sp.turn);
  mark("stairs");
  t.straight(4.2);

  const ground = resample(t.pts, SPACING, 0);
  // section per resampled domino from the dense index it came closest to
  const segOf = (x: number, z: number): Section => {
    let best = 0;
    let bd = Infinity;
    for (let i = 0; i < t.pts.length; i += 2) {
      const d = (t.pts[i].x - x) ** 2 + (t.pts[i].z - z) ** 2;
      if (d < bd) {
        bd = d;
        best = i;
      }
    }
    let name: Section = "start";
    for (const s of segStart) if (best >= s.at) name = s.name;
    return name === "stairs" ? "spiral" : name;
  };
  let prevId = -1;
  ground.forEach((g, i) => {
    const sec = segOf(g.x, g.z);
    const hue = 200 + i * 1.6; // blue -> purple -> pink -> orange along the run
    prevId = add({
      pos: [g.x, DOMINO[1] / 2, g.z],
      yaw: g.yaw,
      pitch: 0,
      scale: 1,
      color: hsl(hue, 78, 52),
      plate: null,
      section: sec === "spiral" && i > ground.length - 8 ? "stairs" : sec,
      prev: prevId >= 0 ? [prevId] : []
    });
  });
  const sc = sp.centre;
  const spC = Math.cos(spOrigin.a);
  const spS = Math.sin(spOrigin.a);
  const spiralCentre: V3 = [spOrigin.x + sc.z * spS + sc.x * spC, 0, spOrigin.z + sc.z * spC - sc.x * spS];

  // ---------- staircase ----------
  const last = dominoes[dominoes.length - 1];
  const yaw = last.yaw;
  const F = { x: Math.sin(yaw), z: Math.cos(yaw) };
  const L = { x: F.z, z: -F.x }; // "left" in screen terms for a top-down shot with F to the right
  const along0 = SPACING; // first stair domino, measured from the last ground domino
  const at = (u: number, v: number, y: number): V3 => [last.pos[0] + F.x * u + L.x * v, y, last.pos[2] + F.z * u + L.z * v];
  let stairHue = 40;
  for (let k = 0; k < STEPS; k++) {
    const top = RISE * (k + 1);
    for (let i = 0; i < 3; i++) {
      const u = along0 + SPACING * (3 * k + i);
      prevId = add({
        pos: at(u, 0, top + DOMINO[1] / 2),
        yaw,
        pitch: 0,
        scale: 1,
        color: hsl(stairHue, 85, 55),
        plate: null,
        section: "stairs",
        prev: [prevId]
      });
      stairHue += 1.5;
    }
    const uMid = along0 + SPACING * (3 * k + 1);
    statics.push({ pos: at(uMid, 0, top / 2), size: [1.8, top, 3 * SPACING], yaw, kind: "step" });
  }
  // plateau frame: origin on the plateau edge, at plateau height
  const uP = along0 + SPACING * 3 * STEPS - SPACING / 2;
  const O = at(uP, 0, PLATEAU_H);
  const P = (u: number, v: number, y = PLATEAU_H): V3 => [O[0] + F.x * u + L.x * v, y, O[2] + F.z * u + L.z * v];
  const dom = (u: number, v: number, color: string, section: Section, prev: number[], scale = 1, plate: Domino["plate"] = null) =>
    add({ pos: P(u, v, PLATEAU_H + (DOMINO[1] * scale) / 2), yaw, pitch: 0, scale, color, plate, section, prev });

  // ---------- plateau: run-in and 1 -> 2 -> 3 split ----------
  let u = SPACING / 2;
  for (let i = 0; i < 3; i++) {
    prevId = dom(u, 0, hsl(55 + i * 3, 90, 55), "plateau", [prevId]);
    u += SPACING;
  }
  const W = 0.55; // lateral pitch for side-by-side dominoes
  const r2 = [dom(u, W / 2, hsl(65, 85, 55), "split", [prevId]), dom(u, -W / 2, hsl(65, 85, 55), "split", [prevId])];
  u += SPACING;
  const r3L = dom(u, W, hsl(10, 85, 55), "split", [r2[0]]);
  const r3C = dom(u, 0, "#f4efe6", "split", [r2[0], r2[1]]);
  const r3R = dom(u, -W, hsl(205, 85, 55), "split", [r2[1]]);
  const uSplit = u;

  // ---------- two lanes (a smooth bump each side) ----------
  const laneLen = 20;
  const A = 4;
  const lane = (sgn: number) => {
    const pts: P2[] = [];
    for (let i = 0; i <= 2000; i++) {
      const x = (laneLen * i) / 2000;
      const v = sgn * (W + (W / 2 - W) * (x / laneLen) + A * Math.sin((Math.PI * x) / laneLen) ** 2);
      pts.push({ x: v, z: x }); // x = lateral, z = forward
    }
    return resample(pts, SPACING, SPACING);
  };
  const mkLane = (sgn: number, first: number, section: Section, hue: number) => {
    let p = first;
    const pts = lane(sgn);
    pts.forEach((q, i) => {
      const dv = (pts[Math.min(i + 1, pts.length - 1)].x - pts[Math.max(i - 1, 0)].x) / 2;
      const du = (pts[Math.min(i + 1, pts.length - 1)].z - pts[Math.max(i - 1, 0)].z) / 2;
      // forward component du along F, lateral dv along L
      const dir = { x: F.x * du + L.x * dv, z: F.z * du + L.z * dv };
      p = add({
        pos: P(uSplit + q.z, q.x, PLATEAU_H + DOMINO[1] / 2),
        yaw: Math.atan2(dir.x, dir.z),
        pitch: 0,
        scale: 1,
        color: hsl(hue + i * 1.2, 82, 52),
        plate: null,
        section,
        prev: [p]
      });
    });
    return p;
  };
  const endL = mkLane(1, r3L, "laneL", 0);
  const endR = mkLane(-1, r3R, "laneR", 200);

  // ---------- centre spur into the pyramid wall, widening 1 -> 2 -> 3 ----------
  const wallU = uSplit + 6.6;
  let spurPrev = r3C;
  for (u = uSplit + SPACING; u < wallU - 3 * SPACING + 0.01; u += SPACING) {
    spurPrev = dom(u, 0, "#f4efe6", "spur", [spurPrev]);
  }
  const sp2 = [dom(wallU - 2 * SPACING, W / 2, "#f4efe6", "spur", [spurPrev]), dom(wallU - 2 * SPACING, -W / 2, "#f4efe6", "spur", [spurPrev])];
  const sp3 = [
    dom(wallU - SPACING, W, "#f4efe6", "spur", [sp2[0]]),
    dom(wallU - SPACING, 0, "#f4efe6", "spur", sp2),
    dom(wallU - SPACING, -W, "#f4efe6", "spur", [sp2[1]])
  ];
  spurPrev = sp3[1];
  void sp3;
  // pyramid wall: pairs of standing pillars with a flat cap on top, 3 levels
  const levels = 3;
  const pillarGap = 0.3; // pillar centre offset from pair centre
  const pairPitch = 1.1;
  const cap = DOMINO[2];
  for (let lv = 0; lv < levels; lv++) {
    const n = levels - lv;
    const y0 = PLATEAU_H + lv * (DOMINO[1] + cap);
    for (let k = 0; k < n; k++) {
      const c = (k - (n - 1) / 2) * pairPitch;
      const gold = lv % 2 === 0 ? "#f4efe6" : "#e9c46a";
      for (const s of [-1, 1]) {
        add({ pos: P(wallU, c + s * pillarGap, y0 + DOMINO[1] / 2), yaw, pitch: 0, scale: 1, color: gold, plate: null, section: "wall", prev: [spurPrev] });
      }
      // cap: lying flat, long side along the wall (local y -> lateral), face up
      add({
        pos: P(wallU, c, y0 + DOMINO[1] + cap / 2),
        yaw: yaw + Math.PI / 2,
        pitch: Math.PI / 2,
        scale: 1,
        color: "#e76f51",
        plate: null,
        section: "wall",
        prev: [spurPrev]
      });
    }
  }

  // ---------- merge 2 -> 1 ----------
  u = uSplit + laneLen + SPACING;
  prevId = dom(u, 0, hsl(50, 90, 58), "merge", [endL, endR]);
  for (let i = 0; i < 2; i++) {
    u += SPACING;
    prevId = dom(u, 0, hsl(50, 90, 58), "merge", [prevId]);
  }

  // ---------- word field: fan out 1 -> 7, 7 parallel rows, fan in 7 -> 1 ----------
  const rows = 7;
  let prevRow = [prevId];
  for (let k = 2; k <= rows; k++) {
    u += SPACING;
    const row: number[] = [];
    for (let j = 0; j < k; j++) {
      const v = (j - (k - 1) / 2) * W;
      // a k-row domino at v is hit by the (k-1)-row dominoes at v +- W/2
      const prev = prevRow.filter((_, pj) => Math.abs((pj - (k - 2) / 2) * W - v) < W * 0.6);
      row.push(dom(u, v, k === rows ? "#1d2a44" : hsl(45 - k * 3, 85, 55), k === rows ? "word" : "fanout", prev, 1, k === rows ? "off" : null));
    }
    prevRow = row;
  }
  // prevRow is now field column 0 (its plates set below)
  const cols = WORD.length * 6 - 1;
  const fieldIds: number[][] = [prevRow];
  const uWord0 = u;
  for (let j = 1; j < cols; j++) {
    u += SPACING;
    const row: number[] = [];
    for (let r = 0; r < rows; r++) {
      const v = (3 - r) * W;
      row.push(dom(u, v, "#1d2a44", "word", [prevRow[r]], 1, "off"));
    }
    prevRow = row;
    fieldIds.push(row);
  }
  // pixels: row r (0 = top = +L side), column j
  fieldIds.forEach((row, j) => {
    const letter = WORD[Math.floor(j / 6)];
    const cx = j % 6;
    row.forEach((id, r) => {
      // column 0 was built as a fan row ordered by increasing v; flip to top-first
      const rr = j === 0 ? rows - 1 - r : r;
      const on = cx < 5 && FONT[letter][rr][cx] === "X";
      dominoes[id].plate = on ? "on" : "off";
    });
  });
  const uWord1 = u;
  for (let k = rows - 1; k >= 1; k--) {
    u += SPACING;
    const row: number[] = [];
    // previous row positions
    const prevV = (pj: number) => (k + 1 === rows ? (3 - pj) * W : (pj - k / 2) * W);
    for (let j = 0; j < k; j++) {
      const v = (j - (k - 1) / 2) * W;
      const prev = prevRow.filter((_, pj) => Math.abs(prevV(pj) - v) < W * 0.6);
      row.push(dom(u, v, hsl(45 + (rows - k) * 4, 85, 56), "fanin", prev));
    }
    prevRow = row;
  }
  prevId = prevRow[0];
  for (let i = 0; i < 2; i++) {
    u += SPACING;
    prevId = dom(u, 0, hsl(20, 85, 55), "fanin", [prevId]);
  }

  // ---------- growing dominoes ----------
  let h = 1;
  let s = 1;
  for (let k = 1; k <= GROW_COUNT; k++) {
    u += SPACING * h + (tweaks[`grow${k}`] ?? 0);
    s = GROW_FACTOR ** k;
    // keep the back faces on the same 0.6 h rhythm: shift by half the extra thickness
    prevId = dom(u + (DOMINO[2] * (s - 1)) / 2, 0, hsl(32 - k * 3.8, 85, 54 - k * 1.6), "grow", [prevId], s);
    h = s;
  }
  const giant = dominoes[prevId];
  const giantU = u + (DOMINO[2] * (s - 1)) / 2;
  const marbleU = giantU + (DOMINO[2] * s) / 2 + 0.08 + MARBLE_R;
  const plateauLen = marbleU - MARBLE_R * 0.4; // the slot (and the ramp) start here
  void giant;

  // ---------- ramp: y = H (1 - x/Lr)^2, sunk into a slot in the plateau ----------
  // The giant domino lands on the plateau across the slot, so it cannot
  // crush the marble that is already rolling below the surface.
  const Lr = 12;
  const slotLen = 9.8; // the plateau continues this far past the marble, either side of the slot
  const slotHalf = 0.5;
  const PW = 12;
  statics.push({ pos: P(plateauLen / 2, 0, PLATEAU_H / 2), size: [PW, PLATEAU_H, plateauLen], yaw, kind: "plateau" });
  for (const sv of [-1, 1]) {
    const w = PW / 2 - slotHalf;
    statics.push({ pos: P(plateauLen + slotLen / 2, sv * (slotHalf + w / 2), PLATEAU_H / 2), size: [w, PLATEAU_H, slotLen], yaw, kind: "plateau" });
  }
  const N = 36;
  const yR = (x: number) => 0.02 + (PLATEAU_H - 0.02) * Math.max(0, 1 - x / Lr) ** 3;
  // the marble already sits on the start of the slope; asleep, it stays put until the giant touches it
  const mx = 0.3;
  const slope = Math.atan2(yR(mx - 0.01) - yR(mx + 0.01), 0.02);
  const marble = P(plateauLen + mx - Math.sin(slope) * MARBLE_R, 0, yR(mx) + Math.cos(slope) * MARBLE_R);
  for (let i = 0; i < N; i++) {
    const x0 = (Lr * i) / N;
    const x1 = (Lr * (i + 1)) / N;
    const y0 = yR(x0);
    const y1 = yR(x1);
    const len = Math.hypot(x1 - x0, y1 - y0) + 0.02;
    const pitch = Math.atan2(y0 - y1, x1 - x0); // nose down
    const th = 0.12;
    const mid = P(plateauLen + (x0 + x1) / 2, 0, (y0 + y1) / 2);
    // drop the plank by half its thickness along its normal (F sin p + up cos p)
    const pos: V3 = [mid[0] - F.x * Math.sin(pitch) * (th / 2), mid[1] - Math.cos(pitch) * (th / 2), mid[2] - F.z * Math.sin(pitch) * (th / 2)];
    statics.push({ pos, size: [2 * slotHalf, th, len], yaw, pitch, kind: "ramp" });
    if (x0 >= slotLen - 0.5) {
      for (const sv of [-1, 1]) {
        const wp = P(plateauLen + (x0 + x1) / 2, sv * (slotHalf + 0.04), (y0 + y1) / 2 + 0.16);
        statics.push({ pos: wp, size: [0.08, 0.4, len], yaw, pitch, kind: "rampWall" });
      }
    }
  }

  // ---------- bell on a gallows ----------
  const bellU = plateauLen + Lr + 3.0;
  const pivot = P(bellU, 0, 2.2);
  for (const sv of [-1, 1]) statics.push({ pos: P(bellU, sv * 1.7, 1.25), size: [0.2, 2.5, 0.2], yaw, kind: "post" });
  statics.push({ pos: P(bellU, 0, 2.55), size: [3.6, 0.2, 0.24], yaw, kind: "beam" });

  // pusher starts behind the first domino
  const first = dominoes[0];
  const pusher: V3 = [first.pos[0] - Math.sin(first.yaw) * 1.6, 0.8, first.pos[2] - Math.cos(first.yaw) * 1.6];

  // per-domino nudges from the auto-fixer: move towards the domino that hits it
  for (const [k, v] of Object.entries(tweaks)) {
    const id = Number(k);
    if (!Number.isFinite(id) || !dominoes[id]) continue;
    const d = dominoes[id];
    d.pos = [d.pos[0] - Math.sin(d.yaw) * v, d.pos[1], d.pos[2] - Math.cos(d.yaw) * v];
  }

  const sections: Record<string, number[]> = {};
  for (const d of dominoes) (sections[d.section] ??= []).push(d.id);

  const wc = P((uWord0 + uWord1) / 2, 0);
  return {
    dominoes,
    statics,
    plateau: { origin: O, yaw, length: plateauLen + slotLen, width: PW },
    spiralCentre,
    wordCentre: wc,
    wordYaw: yaw,
    marble,
    bell: { pivot, yaw },
    pusher: { start: pusher, yaw: first.yaw },
    sections
  };
}
