import { Suspense, useEffect, useState } from "react";
import { flushSync } from "react-dom";
import { Canvas, useFrame, useThree } from "@react-three/fiber";
import { Physics } from "@react-three/rapier";
import { Overlay } from "./overlay/Overlay";
import { CameraRig } from "./scene/CameraRig";
import { BigSero, Bindu, Gopal } from "./scene/Characters";
import { Labels } from "./scene/Labels";
import { Machine } from "./scene/Machine";
import { Particles, physicsDriver } from "./scene/Particles";
import { Sky, Valley } from "./scene/Valley";
import { DURATION, FPS, clock } from "./sim";

export const WIDTH = 1080;
export const HEIGHT = 1920;

const params = new URLSearchParams(location.search);
export const RENDER_MODE = params.has("render");
const START = Number(params.get("t") ?? 0);

let setOverlayT: (t: number) => void = () => {};

declare global {
  interface Window {
    __ready?: boolean;
    __renderFrame?: (i: number) => Promise<void>;
  }
}

/** Frame-by-frame bridge used by scripts/render.mjs (frameloop="never"). */
function RenderBridge() {
  const advance = useThree((s) => s.advance);
  useEffect(() => {
    window.__renderFrame = async (i: number) => {
      const t = i / FPS;
      clock.t = t;
      physicsDriver.stepTo(t);
      flushSync(() => setOverlayT(t));
      advance(performance.now());
      advance(performance.now());
    };
    document.fonts.ready.then(() => {
      const wait = () => (physicsDriver.ready ? (window.__ready = true) : setTimeout(wait, 50));
      wait();
    });
  }, [advance]);
  return null;
}

/** Real-time preview: plays from ?t= (default 0) and stops at 60 s. */
function PreviewClock() {
  useEffect(() => {
    clock.t = START;
  }, []);
  useFrame((_, delta) => {
    clock.t = Math.min(DURATION - 1e-3, clock.t + Math.min(delta, 1 / 20));
    physicsDriver.stepTo(clock.t);
    setOverlayT(clock.t);
  }, -200);
  return null;
}

export function App() {
  const [t, setT] = useState(START);
  setOverlayT = setT;
  const [scale, setScale] = useState(1);
  useEffect(() => {
    if (RENDER_MODE) return;
    const fit = () => setScale(Math.min(window.innerWidth / WIDTH, window.innerHeight / HEIGHT));
    fit();
    window.addEventListener("resize", fit);
    return () => window.removeEventListener("resize", fit);
  }, []);

  return (
    <div
      style={{
        position: "absolute",
        width: WIDTH,
        height: HEIGHT,
        left: RENDER_MODE ? 0 : `calc(50% - ${(WIDTH * scale) / 2}px)`,
        top: 0,
        transformOrigin: "top left",
        transform: RENDER_MODE ? undefined : `scale(${scale})`,
        overflow: "hidden",
        background: "#0d1424"
      }}
    >
      <Canvas
        frameloop={RENDER_MODE ? "never" : "always"}
        dpr={1}
        gl={{ preserveDrawingBuffer: true, antialias: true }}
        camera={{ fov: 50, near: 0.05, far: 2000, position: [0, 20, -120] }}
        style={{ width: WIDTH, height: HEIGHT }}
      >
        <hemisphereLight args={["#ffe9d0", "#3a4470", 1.3]} />
        <directionalLight position={[6, 12, 9]} intensity={2.2} color="#fff1d6" />
        <directionalLight position={[-6, 5, -8]} intensity={1.2} color="#8fb6ff" />
        <ambientLight intensity={0.25} />
        <Sky />
        <Valley />
        <Machine />
        <Gopal />
        <BigSero />
        <Bindu />
        <Labels />
        <CameraRig />
        <Suspense fallback={null}>
          <Physics paused timeStep="vary" gravity={[0, -9.81, 0]}>
            <Particles />
          </Physics>
        </Suspense>
        {RENDER_MODE ? <RenderBridge /> : <PreviewClock />}
      </Canvas>
      <Overlay t={t} />
    </div>
  );
}
