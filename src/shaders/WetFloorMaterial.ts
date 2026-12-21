import * as THREE from 'three';

export interface WetFloorEmitterUniforms {
  uTime: { value: number };
  uPuddleStrength: { value: number };
  uEmitterPosRadius: { value: THREE.Vector4[] }; // xyz = world pos, w = radius/width
  uEmitterColor: { value: THREE.Vector4[] }; // rgb = linear color, w = intensity
}

export interface WetFloorMaterialHandle {
  material: THREE.MeshStandardMaterial;
  uniforms: WetFloorEmitterUniforms;
}

const MAX_PUDDLE_EMITTERS = 8;

/**
 * Creates a physical wet-market floor MeshStandardMaterial enhanced via `onBeforeCompile`:
 * - Preserves full Three.js ACES tone mapping, FogExp2, baked 3-Bounce GI `lightMap` (uv1),
 *   baked Contact `aoMap` (uv1), PBR `normalMap`, ORM `roughnessMap` (dry tiles = 0.46..0.65),
 *   pooled dynamic PointLights, and handheld SpotLight.
 * - Injects a world-space multi-frequency mop-water puddle & drainage-edge wetness mask that:
 *   1. Contrasts dry dirty tiles (roughness 0.46..0.65) against localized mirror puddles (0.08..0.14);
 *   2. Physically darkens wet porous ceramic/grout diffuse albedo;
 *   3. Flattens tile grout normals inside water pools with subtle plant-room vibration micro-ripples;
 *   4. Evaluates stretched grazing-angle specular reflections of the 8 hero area emitters
 *      (Tri-Screen Blue TCLs, Magenta Pork Lamps, Teal Cage Lamps, Ochre Door Slits, Green EXIT)
 *      at ZERO extra render passes!
 */
export function createWetFloorMaterial(
  params: THREE.MeshStandardMaterialParameters,
  customKey = 'wet_floor_standard'
): WetFloorMaterialHandle {
  const posArr: THREE.Vector4[] = [];
  const colArr: THREE.Vector4[] = [];
  for (let i = 0; i < MAX_PUDDLE_EMITTERS; i++) {
    posArr.push(new THREE.Vector4(18.1, 3.0, 9.5, 1.5));
    colArr.push(new THREE.Vector4(0, 0, 0, 0));
  }

  const uniforms: WetFloorEmitterUniforms = {
    uTime: { value: 0 },
    uPuddleStrength: { value: 1.0 },
    uEmitterPosRadius: { value: posArr },
    uEmitterColor: { value: colArr },
  };

  const material = new THREE.MeshStandardMaterial(params);
  material.customProgramCacheKey = () => customKey;

  material.onBeforeCompile = (shader) => {
    shader.uniforms.uTime = uniforms.uTime;
    shader.uniforms.uPuddleStrength = uniforms.uPuddleStrength;
    shader.uniforms.uEmitterPosRadius = uniforms.uEmitterPosRadius;
    shader.uniforms.uEmitterColor = uniforms.uEmitterColor;

    shader.vertexShader = shader.vertexShader
      .replace(
        '#include <common>',
        `#include <common>
varying vec3 vWetWorldPos;`
      )
      .replace(
        '#include <worldpos_vertex>',
        `#include <worldpos_vertex>
vWetWorldPos = (modelMatrix * vec4(transformed, 1.0)).xyz;`
      );

    shader.fragmentShader = shader.fragmentShader
      .replace(
        '#include <common>',
        `#include <common>
varying vec3 vWetWorldPos;
uniform float uTime;
uniform float uPuddleStrength;
uniform vec4 uEmitterPosRadius[${MAX_PUDDLE_EMITTERS}];
uniform vec4 uEmitterColor[${MAX_PUDDLE_EMITTERS}];

float wetHash21(vec2 p) {
  p = fract(p * vec2(123.34, 456.21));
  p += dot(p, p + 45.32);
  return fract(p.x * p.y);
}

float wetNoise2D(vec2 p) {
  vec2 i = floor(p);
  vec2 f = fract(p);
  f = f * f * (3.0 - 2.0 * f);
  float a = wetHash21(i);
  float b = wetHash21(i + vec2(1.0, 0.0));
  float c = wetHash21(i + vec2(0.0, 1.0));
  float d = wetHash21(i + vec2(1.0, 1.0));
  return mix(mix(a, b, f.x), mix(c, d, f.x), f.y);
}

float computeMarketPuddleMask(vec2 xz) {
  // Multi-octave organic mop-water puddles across aisles
  float n1 = wetNoise2D(xz * 0.42);
  float n2 = wetNoise2D(xz * 1.15 + vec2(11.3, 7.1));
  float n3 = wetNoise2D(xz * 2.90 - vec2(4.2, 19.8));
  float fbm = n1 * 0.54 + n2 * 0.31 + n3 * 0.15;

  // Higher water pooling along wet butcher/fish drainage channels & central TCL radial hub
  float drainProx = 0.0;
  drainProx = max(drainProx, exp(-abs(xz.x - 7.15) * 1.9));
  drainProx = max(drainProx, exp(-abs(xz.x - 11.75) * 1.8));
  drainProx = max(drainProx, exp(-abs(xz.x - 13.45) * 1.8));
  drainProx = max(drainProx, exp(-abs(xz.x - 22.75) * 2.0));
  drainProx = max(drainProx, exp(-abs(xz.y - 15.15) * 1.9));
  drainProx = max(drainProx, exp(-length(xz - vec2(18.1, 9.5)) * 0.24) * 0.42);
  // Dripping porcelain sink puddle in Zone 6 / Zone 4 corner (11.2, 15.1)
  drainProx = max(drainProx, exp(-length(xz - vec2(11.2, 15.25)) * 1.45) * 0.72);

  float raw = fbm + drainProx * 0.22;
  // Crisp puddle shoreline transition separating dry dirty tiles (0.0) from standing water film (1.0)
  return clamp(smoothstep(0.51, 0.70, raw) * uPuddleStrength, 0.0, 1.0);
}`
      )
      .replace(
        '#include <map_fragment>',
        `#include <map_fragment>
float vPuddleMask = computeMarketPuddleMask(vWetWorldPos.xz);
// Wet porous unglazed stone & grout physically darken by ~42% under water film
diffuseColor.rgb *= mix(1.0, 0.58, vPuddleMask);`
      )
      .replace(
        '#include <roughnessmap_fragment>',
        `#include <roughnessmap_fragment>
// Contrast dry dirty tiles (0.46..0.65 from ORM map) vs localized mirror-wet puddles (0.08..0.14)!
float puddleTargetRough = mix(0.135, 0.08, vPuddleMask);
roughnessFactor = mix(clamp(roughnessFactor, 0.45, 0.86), puddleTargetRough, smoothstep(0.08, 0.75, vPuddleMask));`
      )
      .replace(
        '#include <normal_fragment_maps>',
        `#include <normal_fragment_maps>
// Standing water surface tension flattens recessed grout normals + adds subtle AC plant vibration micro-ripples
vec3 viewUpNormal = normalize((viewMatrix * vec4(0.0, 1.0, 0.0, 0.0)).xyz);
float ripple = sin(vWetWorldPos.x * 26.0 + uTime * 2.4) * cos(vWetWorldPos.z * 24.0 - uTime * 1.9) * 0.012;
vec3 puddleNormal = normalize(viewUpNormal + vec3(ripple, 0.0, -ripple));
normal = normalize(mix(normal, puddleNormal, smoothstep(0.18, 0.85, vPuddleMask) * 0.88));`
      )
      .replace(
        '#include <dithering_fragment>',
        `// Analytic stretched wet-puddle reflections of overhead area screens, pork lamps & doorway slits
if (vPuddleMask > 0.04) {
  vec3 worldV = normalize(cameraPosition - vWetWorldPos);
  vec2 ripW = vec2(
    sin(vWetWorldPos.x * 22.0 + uTime * 2.1) * 0.014,
    cos(vWetWorldPos.z * 21.0 - uTime * 1.7) * 0.014
  );
  vec3 worldN = normalize(vec3(ripW.x, 1.0, ripW.y));
  vec3 reflDir = reflect(-worldV, worldN);
  float fresnel = 0.03 + 0.97 * pow(clamp(1.0 - max(dot(worldN, worldV), 0.0), 0.0, 1.0), 4.2);

  vec3 puddleRefl = vec3(0.0);
  for (int i = 0; i < ${MAX_PUDDLE_EMITTERS}; i++) {
    vec4 ep = uEmitterPosRadius[i];
    vec4 ec = uEmitterColor[i];
    if (ec.w <= 0.001) continue;
    vec3 toEm = ep.xyz - vWetWorldPos;
    // Stretch vertical column reflection along wet floor like real midnight wet-market tiles
    vec3 toEmStretched = vec3(toEm.x, toEm.y * 0.42, toEm.z);
    float dist = length(toEm);
    vec3 L = normalize(toEmStretched);
    float align = max(dot(normalize(vec3(reflDir.x, reflDir.y * 0.42, reflDir.z)), L), 0.0);
    float lobePow = mix(24.0, 95.0, vPuddleMask);
    float angularWidth = clamp(ep.w / max(dist, 0.8), 0.05, 0.65);
    float spec = pow(align, lobePow * (0.32 / angularWidth));
    float distAtten = clamp(1.0 - dist / 18.5, 0.0, 1.0);
    puddleRefl += ec.rgb * (ec.w * spec * distAtten * distAtten);
  }
  gl_FragColor.rgb += puddleRefl * (vPuddleMask * fresnel * 0.55);
}
#include <dithering_fragment>`
      );
  };

  return { material, uniforms };
}
