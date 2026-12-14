import type { CSSProperties } from "react";
import { CAPTIONS } from "../script";
import { clamp, smoothstep, stateAt } from "../sim";

const FONT = "'Baloo 2', sans-serif";
const W = 1080;

const fade = (t: number, a: number, b: number, d = 0.35) =>
  smoothstep(a, a + d, t) * (1 - smoothstep(b - d, b, t));

function arc(cx: number, cy: number, r: number, a0: number, a1: number) {
  const p = (a: number) => [cx + r * Math.sin(a), cy - r * Math.cos(a)];
  const [x0, y0] = p(a0);
  const [x1, y1] = p(a1);
  return `M ${x0} ${y0} A ${r} ${r} 0 ${a1 - a0 > Math.PI ? 1 : 0} 1 ${x1} ${y1}`;
}

const HZ_MIN = 49.0;
const HZ_MAX = 51.0;
const SWEEP = (130 * Math.PI) / 180;
const hzAngle = (hz: number) => ((clamp(hz, HZ_MIN, HZ_MAX) - 50) / 1.0) * SWEEP;

function HzMeter({ hz, t }: { hz: number; t: number }) {
  const status = hz < 49.5 ? "#ff4a3d" : hz < 49.8 ? "#ffb02e" : "#3ddc84";
  const a = hzAngle(hz);
  const bands: [number, number, string][] = [
    [49.0, 49.5, "#ff4a3d"],
    [49.5, 49.8, "#ffb02e"],
    [49.8, 50.2, "#3ddc84"],
    [50.2, 50.5, "#ffb02e"],
    [50.5, 51.0, "#ff4a3d"]
  ];
  const sparkle = t > 56 ? 0.5 + 0.5 * Math.sin(t * 10) : 0;
  return (
    <div style={{ position: "absolute", top: 150, right: 44, width: 330 }}>
      <svg width={330} height={300} viewBox="0 0 330 300">
        <circle cx={165} cy={165} r={150} fill="rgba(14,20,40,0.88)" stroke={status} strokeWidth={8} />
        {bands.map(([f0, f1, c]) => (
          <path key={f0} d={arc(165, 165, 118, hzAngle(f0), hzAngle(f1))} stroke={c} strokeWidth={22} fill="none" />
        ))}
        {[49.5, 50, 50.5].map((f) => {
          const ang = hzAngle(f);
          return (
            <text
              key={f}
              x={165 + 84 * Math.sin(ang)}
              y={165 - 84 * Math.cos(ang) + 9}
              fill="#cfd8ff"
              fontSize={f === 50 ? 26 : 20}
              fontWeight={800}
              fontFamily={FONT}
              textAnchor="middle"
            >
              {f === 50 ? "50" : f.toFixed(1)}
            </text>
          );
        })}
        <g transform={`rotate(${(a * 180) / Math.PI} 165 165)`}>
          <polygon points="160,170 170,170 165,52" fill="#ffffff" />
        </g>
        <circle cx={165} cy={165} r={14} fill="#ffffff" />
        <text x={165} y={246} fill={status} fontSize={56} fontWeight={800} fontFamily={FONT} textAnchor="middle">
          {hz.toFixed(2)}
        </text>
        <text x={165} y={278} fill="#cfd8ff" fontSize={24} fontWeight={700} fontFamily={FONT} textAnchor="middle">
          Hz
        </text>
        {sparkle > 0 && (
          <g opacity={sparkle}>
            <path d="M285 40 l6 16 16 6 -16 6 -6 16 -6 -16 -16 -6 16 -6z" fill="#fff6a8" />
            <path d="M48 70 l4 10 10 4 -10 4 -4 10 -4 -10 -10 -4 10 -4z" fill="#fff6a8" />
          </g>
        )}
      </svg>
    </div>
  );
}

function Caption({ t }: { t: number }) {
  const cue = CAPTIONS.find((c) => t >= c.from && t < c.to);
  if (!cue) return null;
  const words = cue.text.split(" ");
  const op = fade(t, cue.from, cue.to, 0.25);
  return (
    <div
      style={{
        position: "absolute",
        top: 1180,
        left: 70,
        width: W - 140,
        textAlign: "center",
        opacity: op,
        fontFamily: FONT,
        fontWeight: 800,
        fontSize: 74,
        lineHeight: 1.08,
        color: "#fff",
        letterSpacing: 1
      }}
    >
      {words.map((w, i) => {
        const at = cue.from + i * 0.16;
        const k = smoothstep(at, at + 0.22, t);
        const pop = 0.6 + 0.4 * k + 0.12 * Math.sin(Math.PI * k);
        const hl = /Hz|OIL|GATES?|VALVE|FEEDBACK|PISTON|LOAD/.test(w);
        return (
          <span
            key={i}
            style={{
              display: "inline-block",
              margin: "0 12px",
              transform: `scale(${pop}) translateY(${(1 - k) * 30}px)`,
              opacity: k,
              color: w === "→" || w === "=" ? "#ffd84a" : hl ? "#ffe27a" : "#ffffff",
              WebkitTextStroke: "10px #141a33",
              paintOrder: "stroke fill",
              textShadow: "0 8px 0 rgba(0,0,0,0.35)"
            } as CSSProperties}
          >
            {w}
          </span>
        );
      })}
    </div>
  );
}

const chip: CSSProperties = {
  position: "absolute",
  left: 48,
  fontFamily: FONT,
  fontWeight: 800,
  color: "#fff",
  background: "rgba(14,20,40,0.85)",
  borderRadius: 26,
  padding: "14px 26px 8px"
};

/** Scene 5 inset: why feedback matters (illustrative curves). */
function FeedbackChart({ t }: { t: number }) {
  const op = fade(t, 45.8, 54.6, 0.4);
  if (op <= 0) return null;
  const prog = smoothstep(46.2, 51, t);
  const w = 520;
  const h = 230;
  const pts = (fn: (x: number) => number) => {
    const out: string[] = [];
    const n = Math.max(2, Math.round(120 * prog));
    for (let i = 0; i <= n; i++) {
      const x = (i / 120) * 10;
      out.push(`${30 + (x / 10) * (w - 50)},${fn(x)}`);
    }
    return out.join(" ");
  };
  const y0 = 120;
  const amp = 80;
  const hunt = (x: number) => y0 - amp * Math.exp(-0.06 * x) * Math.cos(1.9 * x) * (x < 0.3 ? x / 0.3 : 1) + amp * 0;
  const settle = (x: number) => y0 + amp * Math.exp(-0.9 * x) * (x < 0.3 ? x / 0.3 : 1) * 0.9;
  return (
    <div style={{ ...chip, top: 470, width: w, padding: "18px 22px 14px", opacity: op }}>
      <div style={{ fontSize: 34, marginBottom: 6 }}>Frequency after the load step</div>
      <svg width={w} height={h}>
        <line x1={30} y1={y0} x2={w - 20} y2={y0} stroke="#3ddc84" strokeDasharray="10 8" strokeWidth={3} />
        <text x={w - 24} y={y0 - 10} fill="#3ddc84" fontSize={24} fontWeight={800} fontFamily={FONT} textAnchor="end">
          50 Hz
        </text>
        <polyline points={pts(hunt)} fill="none" stroke="#ff4a3d" strokeWidth={6} strokeLinejoin="round" />
        <polyline points={pts(settle)} fill="none" stroke="#7dff9a" strokeWidth={7} strokeLinejoin="round" />
      </svg>
      <div style={{ display: "flex", gap: 26, fontSize: 28 }}>
        <span style={{ color: "#ff7a6e" }}>● No feedback: hunts</span>
        <span style={{ color: "#7dff9a" }}>● With feedback: settles</span>
      </div>
    </div>
  );
}

function PidInset({ t }: { t: number }) {
  const op = fade(t, 20, 25, 0.4);
  if (op <= 0) return null;
  const teeth = Array.from({ length: 16 }, (_, i) => (i / 16) * Math.PI * 2 + t * 3);
  return (
    <div style={{ ...chip, top: 1385, width: 900, display: "flex", gap: 18, alignItems: "center", opacity: op }}>
      <svg width={110} height={110} viewBox="-55 -55 110 110">
        <circle r={36} fill="#8ea3b8" />
        {teeth.map((a, i) => (
          <rect key={i} x={-6} y={-48} width={12} height={14} fill="#8ea3b8" transform={`rotate(${(a * 180) / Math.PI})`} />
        ))}
        <circle r={10} fill="#141a33" />
        <rect x={-6} y={-55} width={12} height={10} fill="#ffd84a" />
      </svg>
      <div style={{ fontSize: 30, lineHeight: 1.15 }}>
        <div style={{ color: "#ffd84a" }}>Modern units</div>
        Digital PID governor + speed probe on a toothed wheel. Same job.
      </div>
    </div>
  );
}

export function Overlay({ t }: { t: number }) {
  const s = stateAt(t);
  const hz = s.hz;
  const amber = clamp((49.85 - hz) / 0.3, 0, 1) * (t > 5 && t < 55 ? 1 : 0);
  const green = fade(t, 55.2, 58.5, 0.6);
  const payoff = smoothstep(55.6, 56.2, t);
  return (
    <div
      style={{
        position: "absolute",
        inset: 0,
        pointerEvents: "none",
        overflow: "hidden",
        fontFamily: FONT
      }}
    >
      {/* mood tint: amber when the frequency is low, green when restored */}
      <div
        style={{
          position: "absolute",
          inset: 0,
          background: `radial-gradient(ellipse at 50% 45%, rgba(0,0,0,0) 45%, rgba(255,150,30,${0.42 * amber}) 100%)`
        }}
      />
      <div
        style={{
          position: "absolute",
          inset: 0,
          background: `radial-gradient(ellipse at 50% 45%, rgba(0,0,0,0) 45%, rgba(60,220,130,${0.38 * green}) 100%)`
        }}
      />
      <div style={{ position: "absolute", inset: 0, background: "radial-gradient(ellipse at 50% 50%, rgba(0,0,0,0) 60%, rgba(5,8,20,0.45) 100%)" }} />

      {/* title chip */}
      <div style={{ ...chip, top: 150, fontSize: 34, color: "#ffd84a" }}>HYDRO GOVERNOR</div>
      <div style={{ ...chip, top: 222, fontSize: 30, background: "rgba(14,20,40,0.7)" }}>in 60 seconds</div>
      {t > 15 && t < 45 && (
        <div style={{ ...chip, top: 300, fontSize: 24, opacity: fade(t, 15.4, 45) * 0.92, background: "rgba(14,20,40,0.7)" }}>
          slowed down · a real governor reacts in seconds
        </div>
      )}
      {t > 50 && t < 56 && (
        <div style={{ ...chip, top: 300, fontSize: 26, opacity: fade(t, 51, 55.8), border: "3px solid #3ddc84" }}>
          speed setter trims it to 50.00 Hz
        </div>
      )}

      <HzMeter hz={hz} t={t} />
      <PidInset t={t} />
      <FeedbackChart t={t} />
      <Caption t={t} />

      {/* payoff */}
      {payoff > 0 && (
        <div
          style={{
            position: "absolute",
            top: 1040,
            left: 0,
            width: W,
            textAlign: "center",
            fontWeight: 800,
            fontSize: 112,
            lineHeight: 1.0,
            WebkitTextStroke: "12px #141a33",
            paintOrder: "stroke fill",
            textShadow: "0 10px 0 rgba(0,0,0,0.35)"
          } as CSSProperties}
        >
          {[
            ["SMALL VALVE.", "#ffffff", 55.6],
            ["BIG OIL.", "#ff6a5a", 56.2],
            ["HUGE GATES.", "#5ff0dd", 56.8]
          ].map(([txt, col, at]) => {
            const k = smoothstep(at as number, (at as number) + 0.3, t);
            return (
              <div
                key={txt as string}
                style={{ color: col as string, opacity: k, transform: `scale(${0.5 + 0.5 * k + 0.15 * Math.sin(Math.PI * k)})` }}
              >
                {txt as string}
              </div>
            );
          })}
        </div>
      )}
      {t > 58.6 && (
        <div style={{ ...chip, left: 140, width: 800, top: 1440, textAlign: "center", fontSize: 38, opacity: smoothstep(58.6, 59, t) }}>
          Follow for more power-system explainers ⚡
        </div>
      )}
    </div>
  );
}
