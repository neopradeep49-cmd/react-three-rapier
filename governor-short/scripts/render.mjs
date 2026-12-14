// Renders the Short frame by frame with headless Chromium and encodes an MP4.
//
//   npm run build
//   node scripts/render.mjs                      # full 60 s video -> out/governor-short.mp4
//   node scripts/render.mjs --stills 2,10,22     # only stills at these seconds -> out/stills/
//   node scripts/render.mjs --workers 2          # split the frames over several browsers
//
// Each frame: set the clock, step Rapier to that time, render once, screenshot
// the page (canvas + HTML overlay), so the result never depends on machine speed.

import { spawn, execFileSync } from "node:child_process";
import { createRequire } from "node:module";
import { mkdirSync, rmSync, writeFileSync, existsSync, readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const require = createRequire(import.meta.url);
let chromium;
try {
  ({ chromium } = require("playwright"));
} catch {
  ({ chromium } = await import("playwright"));
}

const root = join(dirname(fileURLToPath(import.meta.url)), "..");
const out = join(root, "out");
const args = process.argv.slice(2);
const arg = (name, dflt) => {
  const i = args.indexOf(`--${name}`);
  return i >= 0 ? args[i + 1] : dflt;
};
const FPS = 30;
const TOTAL = 60 * FPS;
const workers = Number(arg("workers", 2));
const stills = arg("stills", null);
const port = 4173;

if (!existsSync(join(root, "dist", "index.html"))) {
  console.error("Run `npm run build` first.");
  process.exit(1);
}

const server = spawn("npx", ["vite", "preview", "--port", String(port), "--strictPort"], {
  cwd: root,
  stdio: "ignore"
});
const cleanup = () => server.kill();
process.on("exit", cleanup);
await new Promise((r) => setTimeout(r, 2500));

const url = `http://localhost:${port}/?render`;

async function renderRange(frames, dir, quality = 92) {
  const browser = await chromium.launch({
    args: ["--use-angle=swiftshader", "--enable-unsafe-swiftshader", "--ignore-gpu-blocklist"]
  });
  const page = await browser.newPage({ viewport: { width: 1080, height: 1920 }, deviceScaleFactor: 1 });
  page.on("pageerror", (e) => console.error("page error:", e.message));
  await page.goto(url);
  await page.waitForFunction(() => window.__ready === true, null, { timeout: 120000 });
  for (const i of frames) {
    await page.evaluate((f) => window.__renderFrame(f), i);
    await page.screenshot({ path: join(dir, `${String(i).padStart(5, "0")}.jpg`), type: "jpeg", quality });
    if (i % 60 === 0) console.log(`frame ${i}/${TOTAL}`);
  }
  await browser.close();
}

if (stills) {
  const dir = join(out, "stills");
  mkdirSync(dir, { recursive: true });
  const frames = stills.split(",").map((s) => Math.round(Number(s) * FPS));
  await renderRange(frames.sort((a, b) => a - b), dir);
  console.log(`stills written to ${dir}`);
  process.exit(0);
}

const framesDir = join(out, "frames");
rmSync(framesDir, { recursive: true, force: true });
mkdirSync(framesDir, { recursive: true });
const chunk = Math.ceil(TOTAL / workers);
const t0 = Date.now();
await Promise.all(
  Array.from({ length: workers }, (_, w) => {
    const frames = [];
    for (let i = w * chunk; i < Math.min(TOTAL, (w + 1) * chunk); i++) frames.push(i);
    return renderRange(frames, framesDir);
  })
);
console.log(`rendered ${TOTAL} frames in ${((Date.now() - t0) / 60000).toFixed(1)} min`);

const mp4 = join(out, "governor-short.mp4");
execFileSync(
  "ffmpeg",
  ["-y", "-framerate", String(FPS), "-i", join(framesDir, "%05d.jpg"), "-c:v", "libx264", "-preset", "slow", "-crf", "18", "-pix_fmt", "yuv420p", "-movflags", "+faststart", mp4],
  { stdio: "inherit" }
);

// voice-over script as subtitles
const vo = JSON.parse(readFileSync(join(root, "src", "vo.json"), "utf8"));
const ts = (s) => {
  const ms = Math.round(s * 1000);
  const p = (n, w = 2) => String(n).padStart(w, "0");
  return `${p(Math.floor(ms / 3600000))}:${p(Math.floor(ms / 60000) % 60)}:${p(Math.floor(ms / 1000) % 60)},${p(ms % 1000, 3)}`;
};
writeFileSync(
  join(out, "governor-short.srt"),
  vo.map((c, i) => `${i + 1}\n${ts(c.from)} --> ${ts(c.to)}\n${c.text}\n`).join("\n")
);
console.log(`wrote ${mp4}`);
process.exit(0);
