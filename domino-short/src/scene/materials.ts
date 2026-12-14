import { CanvasTexture, RepeatWrapping, SRGBColorSpace } from "three";

const hex = (h: string) => [1, 3, 5].map((i) => parseInt(h.slice(i, i + 2), 16));
const lerp3 = (a: number[], b: number[], t: number) => a.map((x, i) => x + (b[i] - x) * t);

/** Deterministic pseudo random (mulberry32). */
export function rng(seed: number) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/** Warm wood grain: planks running along v with wavy grain lines. */
export function woodTexture(opts: { base: string; dark: string; light: string; planks: number; seed: number; size?: number }) {
  const size = opts.size ?? 1024;
  const c = document.createElement("canvas");
  c.width = c.height = size;
  const g = c.getContext("2d")!;
  const rand = rng(opts.seed);
  const plankW = size / opts.planks;
  const base = hex(opts.base);
  const dark = hex(opts.dark);
  const light = hex(opts.light);
  const img = g.createImageData(size, size);
  for (let p = 0; p < opts.planks; p++) {
    const tint = (rand() - 0.5) * 0.16;
    const freq = 0.05 + rand() * 0.04;
    const phase = rand() * 100;
    const knotY = rand() * size;
    const knotX = p * plankW + plankW * (0.25 + rand() * 0.5);
    for (let x = Math.floor(p * plankW); x < Math.floor((p + 1) * plankW); x++) {
      for (let y = 0; y < size; y++) {
        const dx = x - knotX;
        const dy = (y - knotY) * 0.35;
        const knot = 60 / (1 + Math.sqrt(dx * dx + dy * dy) * 0.08);
        const wob = Math.sin(y * 0.011 + phase) * 9 + Math.sin(y * 0.037 + phase * 2) * 3 + knot;
        const ring = Math.sin((x + wob) * freq * Math.PI * 2 + phase);
        const fine = Math.sin((x + wob * 0.6) * 0.9 + Math.sin(y * 0.05) * 2) * 0.5;
        const streak = Math.sin(x * 2.3 + Math.sin(y * 0.013 + p) * 4) * Math.sin(x * 0.71 + y * 0.002);
        let t = 0.5 + 0.2 * ring + 0.1 * fine + 0.12 * streak + tint;
        const edge = Math.min(x - p * plankW, (p + 1) * plankW - x);
        if (edge < 1.5) t -= 0.45;
        t = Math.max(0, Math.min(1, t));
        const col = t < 0.5 ? lerp3(dark, base, t * 2) : lerp3(base, light, (t - 0.5) * 2);
        const i = (y * size + x) * 4;
        img.data[i] = col[0];
        img.data[i + 1] = col[1];
        img.data[i + 2] = col[2];
        img.data[i + 3] = 255;
      }
    }
  }
  g.putImageData(img, 0, 0);
  const tex = new CanvasTexture(c);
  tex.colorSpace = SRGBColorSpace;
  tex.wrapS = tex.wrapT = RepeatWrapping;
  tex.anisotropy = 8;
  return tex;
}
