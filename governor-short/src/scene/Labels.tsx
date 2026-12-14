import { useRef } from "react";
import { Html } from "@react-three/drei";
import { useFrame } from "@react-three/fiber";
import { GZ, P } from "../layout";
import { clock, smoothstep } from "../sim";

interface LabelDef {
  text: string;
  pos: [number, number, number];
  from: number;
  to: number;
  color?: string;
}

const LABELS: LabelDef[] = [
  { text: "Generator", pos: [-1.2, 5.2, 1.2], from: 5.6, to: 10.5 },
  { text: "Turbine runner", pos: [-0.9, -0.55, 1.3], from: 11, to: 15 },
  { text: "Wicket gates", pos: [1.3, 0.55, 1.6], from: 12, to: 15 },
  { text: "Flyball governor", pos: [P.flyX - 0.9, 3.9, GZ], from: 17.5, to: 26 },
  { text: "Floating lever", pos: [3.5, 2.25, GZ], from: 22, to: 27 },
  { text: "Pilot valve", pos: [P.pilot.x - 0.45, 0.62, GZ], from: 26.5, to: 30 },
  { text: "Accumulator (OPU) ~40 bar", pos: [P.acc.x - 0.4, 2.7, GZ], from: 30.4, to: 33, color: "#ff4a3d" },
  { text: "Servomotor", pos: [P.servoX - 0.7, 1.15, 2.2], from: 37, to: 45 },
  { text: "Gate ring", pos: [-1.7, 0.95, 1.2], from: 38.5, to: 45 },
  { text: "Wicket gates open", pos: [0.6, 1.0, 2.0], from: 39.5, to: 45, color: "#36d6c3" },
  { text: "Return oil to sump", pos: [4.5, 0.5, 2.3], from: 40, to: 45, color: "#3da5ff" },
  { text: "Feedback linkage", pos: [2.7, 1.75, 1.2], from: 46, to: 55, color: "#7dff9a" },
  { text: "Pilot valve re-centred", pos: [P.pilot.x + 0.15, 0.5, GZ], from: 49.5, to: 55 }
];

function Label({ def }: { def: LabelDef }) {
  const ref = useRef<HTMLDivElement>(null);
  useFrame(() => {
    const t = clock.t;
    const a = smoothstep(def.from, def.from + 0.4, t) * (1 - smoothstep(def.to - 0.3, def.to, t));
    if (ref.current) {
      ref.current.style.opacity = String(a);
      ref.current.style.transform = `translate(-50%, -50%) scale(${0.85 + 0.15 * a})`;
      ref.current.style.display = a > 0.001 ? "block" : "none";
    }
  });
  return (
    <Html position={def.pos} zIndexRange={[20, 10]} style={{ pointerEvents: "none" }}>
      <div
        ref={ref}
        style={{
          position: "absolute",
          whiteSpace: "nowrap",
          fontFamily: "'Baloo 2', sans-serif",
          fontWeight: 800,
          fontSize: 34,
          lineHeight: 1,
          color: "#fff",
          background: "rgba(16,22,44,0.82)",
          border: `4px solid ${def.color ?? "#ffd84a"}`,
          borderRadius: 999,
          padding: "10px 22px 6px",
          boxShadow: "0 6px 0 rgba(0,0,0,0.25)",
          opacity: 0,
          display: "none"
        }}
      >
        {def.text}
      </div>
    </Html>
  );
}

export function Labels() {
  return (
    <>
      {LABELS.map((d) => (
        <Label key={d.text} def={d} />
      ))}
    </>
  );
}
