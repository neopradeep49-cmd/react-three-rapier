// Renders the Short frame by frame with headless Chromium and encodes a silent MP4.
// Needs public/bake.json (npm run bake) and a build (npm run build).
//
//   node scripts/render.mjs                    # all 1350 frames -> out/video-silent.mp4
//   node scripts/render.mjs --stills 2,20,30   # stills at these video seconds -> out/stills/
//   node scripts/render.mjs --workers 3        # split the frames over several browsers
//
// Each frame: set the frame index, look up every body's baked transform at the
// mapped sim time, render once and screenshot. Machine speed never changes a frame.

import { spawn, execFileSync } from "node:child_process";
import { createRequire } from "node:module";
import { mkdirSync, rmSync, writeFileSync, existsSync, copyFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const require = createRequire(import.meta.url);
const { chromium } = require("playwright");

const root = join(dirname(fileURLToPath(import.meta.url)), "..");
const out = join(root, "out");
const args = process.argv.slice(2);
const arg = (name, dflt) => {
  const i = args.indexOf(`--${name}`);
  return i >= 0 ? args[i + 1] : dflt;
};
const FPS = 30;
const TOTAL = 45 * FPS;
const workers = Number(arg("workers", 2));
const stills = arg("stills", null);
const from = Number(arg("from", 0));
const port = 4174;

if (!existsSync(join(root, "dist", "index.html"))) {
  console.error("Run `npm run build` first.");
  process.exit(1);
}
if (!existsSync(join(root, "public", "bake.json"))) {
  console.error("Run `npm run bake` first.");
  process.exit(1);
}
for (const f of ["bake.json", "tweaks.json"]) copyFileSync(join(root, "public", f), join(root, "dist", f));

const server = spawn("npx", ["vite", "preview", "--port", String(port), "--strictPort"], { cwd: root, stdio: "ignore" });
process.on("exit", () => server.kill());
await new Promise((r) => setTimeout(r, 2500));
const url = `http://localhost:${port}/?render`;
mkdirSync(out, { recursive: true });

async function renderRange(frames, dir, quality = 93, first = false) {
  const browser = await chromium.launch({
    args: ["--use-angle=swiftshader", "--enable-unsafe-swiftshader", "--ignore-gpu-blocklist"]
  });
  const page = await browser.newPage({ viewport: { width: 1080, height: 1920 }, deviceScaleFactor: 1 });
  page.on("pageerror", (e) => console.error("page error:", e.message));
  await page.goto(url);
  await page.waitForFunction(() => window.__ready === true, null, { timeout: 180000 });
  if (first) {
    // video->sim time map and per-frame camera, used by scripts/audio.py for timing and panning
    const tl = await page.evaluate(() => ({
      fps: 30,
      knots: window.__timeline,
      camera: window.__camera.map((c) => ({ pos: c.pos, target: c.target, up: c.up }))
    }));
    writeFileSync(join(out, "timeline.json"), JSON.stringify(tl));
  }
  const t0 = Date.now();
  for (const [n, i] of frames.entries()) {
    await page.evaluate((f) => window.__renderFrame(f), i);
    await page.screenshot({ path: join(dir, `${String(i).padStart(5, "0")}.jpg`), type: "jpeg", quality });
    if (n % 50 === 0) console.log(`frame ${i} (${(((Date.now() - t0) / (n + 1)) / 1000).toFixed(2)} s/frame)`);
  }
  await browser.close();
}

if (stills) {
  const dir = join(out, "stills");
  mkdirSync(dir, { recursive: true });
  const frames = stills.split(",").map((s) => Math.min(TOTAL - 1, Math.round(Number(s) * FPS)));
  await renderRange(frames.sort((a, b) => a - b), dir, 93, true);
  console.log(`stills written to ${dir}`);
  process.exit(0);
}

const framesDir = join(out, "frames");
if (from === 0) rmSync(framesDir, { recursive: true, force: true });
mkdirSync(framesDir, { recursive: true });
const t0 = Date.now();
// interleave frames over workers so each finishes at about the same time
await Promise.all(
  Array.from({ length: workers }, (_, w) => {
    const frames = [];
    for (let i = from + w; i < TOTAL; i += workers) frames.push(i);
    return renderRange(frames, framesDir, 93, w === 0);
  })
);
console.log(`rendered ${TOTAL - from} frames in ${((Date.now() - t0) / 60000).toFixed(1)} min`);

const mp4 = join(out, "video-silent.mp4");
execFileSync(
  "ffmpeg",
  ["-y", "-loglevel", "error", "-framerate", String(FPS), "-i", join(framesDir, "%05d.jpg"), "-c:v", "libx264", "-preset", "slow", "-crf", "18", "-pix_fmt", "yuv420p", "-movflags", "+faststart", mp4],
  { stdio: "inherit" }
);
console.log(`wrote ${mp4}; now run: npm run audio`);
process.exit(0);
