// Runs the Rapier simulation once in headless Chromium (page ?bake), saves
// public/bake.json, and checks that every domino fell. With --fix it nudges the
// first domino that stayed standing towards the one that should hit it,
// writes public/tweaks.json and bakes again (up to --tries times).
//
//   npm run build && node scripts/bake.mjs [--fix] [--tries 6]

import { spawn } from "node:child_process";
import { createRequire } from "node:module";
import { copyFileSync, existsSync, readFileSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const require = createRequire(import.meta.url);
const { chromium } = require("playwright");
const root = join(dirname(fileURLToPath(import.meta.url)), "..");
const args = process.argv.slice(2);
const fix = args.includes("--fix");
const tries = Number(args[args.indexOf("--tries") + 1] || 6);
const port = 4175;
if (!existsSync(join(root, "dist", "index.html"))) {
  console.error("Run `npm run build` first.");
  process.exit(1);
}
const server = spawn("npx", ["vite", "preview", "--port", String(port), "--strictPort"], { cwd: root, stdio: "ignore" });
process.on("exit", () => server.kill());
await new Promise((r) => setTimeout(r, 2500));

const layoutMod = await import(join(root, "src", "layout.ts"));

async function bakeOnce() {
  const browser = await chromium.launch();
  const page = await browser.newPage();
  page.on("pageerror", (e) => console.error("page error:", e.message));
  page.on("console", (m) => m.type() === "error" && console.error("console:", m.text()));
  await page.goto(`http://localhost:${port}/?bake`);
  let lastLog = 0;
  for (;;) {
    const done = await page.evaluate(() => !!window.__bake);
    if (done) break;
    const p = await page.evaluate(() => window.__bakeProgress ?? 0);
    if (p - lastLog >= 5) {
      console.log(`  sim t = ${p.toFixed(1)} s`);
      lastLog = p;
    }
    await new Promise((r) => setTimeout(r, 1000));
  }
  const json = await page.evaluate(() => JSON.stringify(window.__bake));
  await browser.close();
  return JSON.parse(json);
}

const tweaksPath = join(root, "public", "tweaks.json");
let tweaks = JSON.parse(readFileSync(tweaksPath, "utf8"));
for (let attempt = 1; attempt <= (fix ? tries : 1); attempt++) {
  writeFileSync(tweaksPath, JSON.stringify(tweaks, null, 2) + "\n");
  copyFileSync(tweaksPath, join(root, "dist", "tweaks.json"));
  console.log(`bake ${attempt}: tweaks ${JSON.stringify(tweaks)}`);
  const bake = await bakeOnce();
  const layout = layoutMod.buildLayout(tweaks);
  const standing = bake.fall.map((t, i) => (t < 0 ? i : -1)).filter((i) => i >= 0);
  const m = bake.meta;
  console.log(
    `  ${m.dominoes} dominoes, ${standing.length} still standing, bell hit at ${m.bellHit.toFixed(2)} s, ` +
      `${bake.events.length} collision events, ${m.samples} samples, ${m.wallClockS.toFixed(0)} s wall clock`
  );
  const bySection = {};
  for (const i of standing) bySection[layout.dominoes[i].section] = (bySection[layout.dominoes[i].section] ?? 0) + 1;
  if (standing.length) console.log("  standing by section:", JSON.stringify(bySection), "first ids:", standing.slice(0, 12).join(","));
  writeFileSync(join(root, "public", "bake.json"), JSON.stringify(bake));
  copyFileSync(join(root, "public", "bake.json"), join(root, "dist", "bake.json"));
  if (!standing.length && m.bellHit > 0) {
    console.log("PASS: every domino fell and the marble rang the bell");
    process.exit(0);
  }
  if (!fix) break;
  // first standing domino whose hitters all fell: move it closer to them
  const target = standing.find((i) => layout.dominoes[i].prev.length && layout.dominoes[i].prev.every((p) => bake.fall[p] >= 0));
  if (target === undefined) {
    console.log("  no fixable gap found");
    break;
  }
  tweaks[target] = Math.round(((tweaks[target] ?? 0) + 0.08) * 100) / 100;
  console.log(`  nudging domino ${target} (${layout.dominoes[target].section}) by ${tweaks[target]}`);
}
console.log("FAIL: see standing dominoes above");
process.exit(1);
