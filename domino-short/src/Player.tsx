// Draws the baked run. In ?render mode scripts/render.mjs calls
// window.__renderFrame(i) for each frame; otherwise it plays in real time.
import { useEffect, useMemo, useRef, useState } from "react";
import { Canvas, useFrame, useThree } from "@react-three/fiber";
import { Environment, Lightformer } from "@react-three/drei";
import { Bloom, DepthOfField, EffectComposer, ToneMapping, Vignette } from "@react-three/postprocessing";
import { ToneMappingMode, type DepthOfFieldEffect } from "postprocessing";
import { Color, Fog, PerspectiveCamera, Vector3, type DirectionalLight } from "three";
import type { Layout } from "./layout";
import { DURATION, FPS, HEIGHT, WIDTH } from "./config";
import { Playback, makeTimeline, type Bake, type Knots } from "./playback";
import { computeCamera, type CamFrame } from "./camera";
import { Backdrop, Dominoes, Statics, Table, Bell, Marble, Finger } from "./scene/Objects";

const params = new URLSearchParams(location.search);
const RENDER = params.has("render");
const START = Number(params.get("t") ?? 0);

declare global {
  interface Window {
    __ready?: boolean;
    __renderFrame?: (i: number) => void;
    __timeline?: Knots;
    __camera?: CamFrame[];
  }
}

export interface Clock {
  frame: number;
  sim: number;
}

function Rig({ cams, clock, focus }: { cams: CamFrame[]; clock: Clock; focus: Vector3 }) {
  const camera = useThree((s) => s.camera) as PerspectiveCamera;
  const scene = useThree((s) => s.scene);
  const light = useRef<DirectionalLight>(null);
  useFrame(() => {
    const c = cams[Math.min(cams.length - 1, Math.max(0, clock.frame))];
    clock.sim = c.sim;
    camera.position.set(...c.pos);
    camera.up.set(...c.up);
    camera.lookAt(...c.target);
    camera.fov = 36;
    camera.updateProjectionMatrix();
    focus.set(...c.target);
    const dist = camera.position.distanceTo(focus);
    if (scene.fog instanceof Fog) {
      scene.fog.near = dist + 25;
      scene.fog.far = dist * 1.5 + 140;
    }
    const l = light.current;
    if (l) {
      // keep the shadow map centred on what we look at
      l.target.position.set(c.target[0], 0, c.target[2]);
      l.position.set(c.target[0] - 14, 30, c.target[2] - 10);
      l.target.updateMatrixWorld();
      const half = Math.min(60, Math.max(10, dist * 0.55));
      const sc = l.shadow.camera;
      if (sc.right !== half) {
        sc.left = sc.bottom = -half;
        sc.right = sc.top = half;
        sc.updateProjectionMatrix();
      }
    }
  }, -10);
  return (
    <directionalLight
      ref={light}
      intensity={2.2}
      color="#fff3e0"
      castShadow
      shadow-mapSize={[2048, 2048]}
      shadow-bias={-0.0004}
      shadow-normalBias={0.02}
      shadow-camera-near={1}
      shadow-camera-far={90}
    />
  );
}

function Effects({ focus }: { focus: Vector3 }) {
  const dof = useRef<DepthOfFieldEffect>(null);
  const camera = useThree((s) => s.camera);
  useFrame(() => {
    const d = dof.current;
    if (!d) return;
    d.target = focus;
    const dist = camera.position.distanceTo(focus);
    d.cocMaterial.worldFocusRange = Math.max(2.5, dist * 0.45);
  }, -5);
  return (
    <EffectComposer multisampling={4}>
      <DepthOfField ref={dof} worldFocusDistance={6} worldFocusRange={3} bokehScale={2.4} />
      <Bloom mipmapBlur luminanceThreshold={0.9} luminanceSmoothing={0.2} intensity={0.75} />
      <Vignette offset={0.25} darkness={0.55} />
      <ToneMapping mode={ToneMappingMode.ACES_FILMIC} />
    </EffectComposer>
  );
}

function RenderBridge({ clock, knots, cams }: { clock: Clock; knots: Knots; cams: CamFrame[] }) {
  const advance = useThree((s) => s.advance);
  useEffect(() => {
    window.__timeline = knots;
    window.__camera = cams;
    window.__renderFrame = (i: number) => {
      clock.frame = i;
      advance(performance.now());
    };
    // the environment map renders on the first frame; give it one before saying ready
    advance(performance.now());
    window.__ready = true;
  }, [advance, clock, knots, cams]);
  return null;
}

function PreviewClock({ clock }: { clock: Clock }) {
  const t = useRef(START);
  useFrame((_, delta) => {
    t.current = (t.current + Math.min(delta, 0.1)) % DURATION;
    clock.frame = Math.floor(t.current * FPS);
  }, -100);
  return null;
}

function Scene({ layout, pb, cams, clock, knots }: { layout: Layout; pb: Playback; cams: CamFrame[]; clock: Clock; knots: Knots }) {
  const focus = useMemo(() => new Vector3(), []);
  const scene = useThree((s) => s.scene);
  useEffect(() => {
    scene.background = new Color("#1a120d");
    scene.fog = new Fog("#2e1b10", 40, 200);
  }, [scene]);
  return (
    <>
      <hemisphereLight args={["#fff1dc", "#3b2618", 0.55]} />
      <ambientLight intensity={0.12} />
      <Rig cams={cams} clock={clock} focus={focus} />
      <Environment resolution={256} frames={1}>
        {/* a studio: big soft key overhead, two strip lights, warm bounce from the table */}
        <Lightformer form="rect" intensity={2.2} position={[0, 8, 0]} rotation-x={Math.PI / 2} scale={[12, 12, 1]} />
        <Lightformer form="rect" intensity={2.2} position={[-8, 3, 2]} rotation-y={Math.PI / 2} scale={[2, 10, 1]} color="#ffe2c4" />
        <Lightformer form="rect" intensity={1.6} position={[8, 3, -2]} rotation-y={-Math.PI / 2} scale={[2, 10, 1]} color="#cfe2ff" />
        <Lightformer form="rect" intensity={0.8} position={[0, -2, 0]} rotation-x={-Math.PI / 2} scale={[20, 20, 1]} color="#a0602e" />
        <Lightformer form="ring" intensity={2.5} position={[0, 4, -8]} scale={3} color="#fff" />
      </Environment>
      <Backdrop />
      <Table layout={layout} />
      <Statics layout={layout} />
      <Dominoes layout={layout} pb={pb} clock={clock} />
      <Marble layout={layout} pb={pb} clock={clock} />
      <Bell layout={layout} pb={pb} clock={clock} />
      <Finger layout={layout} clock={clock} />
      <Effects focus={focus} />
      {RENDER ? <RenderBridge clock={clock} knots={knots} cams={cams} /> : <PreviewClock clock={clock} />}
    </>
  );
}

export function Player({ layout }: { layout: Layout }) {
  const [bake, setBake] = useState<Bake | null>(null);
  const [err, setErr] = useState("");
  useEffect(() => {
    fetch("./bake.json")
      .then((r) => (r.ok ? r.json() : Promise.reject(new Error("no bake.json: run `npm run bake` first"))))
      .then(setBake)
      .catch((e) => setErr(String(e.message ?? e)));
  }, []);
  const data = useMemo(() => {
    if (!bake) return null;
    const pb = new Playback(bake);
    const knots = makeTimeline(layout, bake);
    const cams = computeCamera(layout, bake, pb, knots);
    return { pb, knots, cams };
  }, [bake, layout]);
  const clock = useMemo<Clock>(() => ({ frame: 0, sim: 0 }), []);
  const [scale, setScale] = useState(1);
  useEffect(() => {
    if (RENDER) return;
    const fit = () => setScale(Math.min(window.innerWidth / WIDTH, window.innerHeight / HEIGHT));
    fit();
    window.addEventListener("resize", fit);
    return () => window.removeEventListener("resize", fit);
  }, []);
  if (err) return <div style={{ color: "#fff", font: "20px sans-serif", padding: 20 }}>{err}</div>;
  if (!data) return null;
  return (
    <div
      style={{
        position: "absolute",
        width: WIDTH,
        height: HEIGHT,
        left: RENDER ? 0 : `calc(50% - ${(WIDTH * scale) / 2}px)`,
        top: 0,
        transformOrigin: "top left",
        transform: RENDER ? undefined : `scale(${scale})`,
        overflow: "hidden"
      }}
    >
      <Canvas
        frameloop={RENDER ? "never" : "always"}
        dpr={1}
        shadows="soft"
        gl={{ preserveDrawingBuffer: true, antialias: false }}
        camera={{ fov: 36, near: 0.1, far: 900, position: [0, 3, -5] }}
        style={{ width: WIDTH, height: HEIGHT }}
      >
        <Scene layout={layout} pb={data.pb} cams={data.cams} clock={clock} knots={data.knots} />
      </Canvas>
    </div>
  );
}
