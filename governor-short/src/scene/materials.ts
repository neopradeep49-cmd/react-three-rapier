import * as THREE from "three";

/** Three-step ramp for the cartoon (cel) look. */
export const toonRamp = (() => {
  const data = new Uint8Array([110, 190, 255]);
  const tex = new THREE.DataTexture(data, 3, 1, THREE.RedFormat);
  tex.minFilter = THREE.NearestFilter;
  tex.magFilter = THREE.NearestFilter;
  tex.generateMipmaps = false;
  tex.needsUpdate = true;
  return tex;
})();

const cache = new Map<string, THREE.Material>();

export function toon(color: string, emissive = "#000000", emissiveIntensity = 0) {
  const key = `t${color}${emissive}${emissiveIntensity}`;
  if (!cache.has(key))
    cache.set(
      key,
      new THREE.MeshToonMaterial({
        color,
        gradientMap: toonRamp,
        emissive,
        emissiveIntensity
      })
    );
  return cache.get(key) as THREE.MeshToonMaterial;
}

export function glass(color: string, opacity = 0.28) {
  const key = `g${color}${opacity}`;
  if (!cache.has(key))
    cache.set(
      key,
      new THREE.MeshPhongMaterial({
        color,
        transparent: true,
        opacity,
        shininess: 120,
        specular: new THREE.Color("#ffffff"),
        depthWrite: false,
        side: THREE.DoubleSide
      })
    );
  return cache.get(key) as THREE.MeshPhongMaterial;
}

export function glow(color: string, intensity = 1.2) {
  return new THREE.MeshToonMaterial({
    color,
    emissive: color,
    emissiveIntensity: intensity,
    gradientMap: toonRamp
  });
}

/** Vertical gradient for sky and hall backdrop. */
export function gradientMaterial(top: string, bottom: string, mid?: string) {
  return new THREE.ShaderMaterial({
    side: THREE.BackSide,
    depthWrite: false,
    uniforms: {
      top: { value: new THREE.Color(top) },
      mid: { value: new THREE.Color(mid ?? bottom) },
      bottom: { value: new THREE.Color(bottom) }
    },
    vertexShader: /* glsl */ `
      varying vec3 vPos;
      void main() {
        vPos = (modelMatrix * vec4(position, 1.0)).xyz;
        gl_Position = projectionMatrix * viewMatrix * vec4(vPos, 1.0);
      }`,
    fragmentShader: /* glsl */ `
      uniform vec3 top; uniform vec3 mid; uniform vec3 bottom;
      varying vec3 vPos;
      void main() {
        float h = normalize(vPos - cameraPosition).y;
        vec3 c = h > 0.0 ? mix(mid, top, smoothstep(0.0, 0.55, h)) : mix(mid, bottom, smoothstep(0.0, -0.3, h));
        gl_FragColor = vec4(c, 1.0);
      }`
  });
}
