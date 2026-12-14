import { Suspense, useEffect, useState } from "react";
import { Canvas } from "@react-three/fiber";
import { Physics } from "@react-three/rapier";
import { buildLayout, type Layout } from "./layout";
import { GRAVITY } from "./config";
import { Baker } from "./bake/Baker";
import { Player } from "./Player";

const params = new URLSearchParams(location.search);
export const MODE: "bake" | "render" | "preview" = params.has("bake") ? "bake" : params.has("render") ? "render" : "preview";

export function App() {
  const [layout, setLayout] = useState<Layout | null>(null);
  useEffect(() => {
    fetch("./tweaks.json")
      .then((r) => (r.ok ? r.json() : {}))
      .catch(() => ({}))
      .then((tw) => setLayout(buildLayout(tw)));
  }, []);
  if (!layout) return null;
  if (MODE === "bake") {
    return (
      <Canvas frameloop="never" style={{ width: 64, height: 64 }}>
        <Suspense fallback={null}>
          <Physics paused timeStep="vary" gravity={[0, -GRAVITY, 0]}>
            <Baker layout={layout} maxTime={Number(params.get("max") ?? 70)} />
          </Physics>
        </Suspense>
      </Canvas>
    );
  }
  return <Player layout={layout} />;
}
