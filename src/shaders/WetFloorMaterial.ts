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
 * Physical Standing-Puddle Wet-Market Floor Shader (`onBeforeCompile`):
 * - Contrasts dry dirty tiles (roughness 0.58..0.72) against mirror standing puddles (0.03..0.07);
 * - Physically darkens wet stone & grout albedo by ~42% inside puddles;
 * - Flattens tile grout normals toward world +Y inside water pools + injects ultra-lightweight
 *   concentric drip ripples STRICTLY inside the puddle mask (under leaky sink, drains, TCL hub);
 * - Evaluates stretched mirror reflections of the 8 nearest hero area emitters (Blue TCLs,
 *   Magenta Pork Lamps, Teal Cage Lamps, Ochre Door Slit, Emergency Red Bulkheads, Green EXIT).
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
  // Multi-octave organic mop-water & drainage puddles across corridors
  float n1 = wetNoise2D(xz * 0.38);
  float n2 = wetNoise2D(xz * 1.12 + vec2(11.3, 7.1));
  float n3 = wetNoise2D(xz * 2.85 - vec2(4.2, 19.8));
  float fbm = n1 * 0.54 + n2 * 0.31 + n3 * 0.15;

  // Higher water pooling along wet butcher/fish drainage channels, central TCL hub & escape corridor
  float drainProx = 0.0;
  drainProx = max(drainProx, exp(-abs(xz.x - 7.15) * 1.7));
  drainProx = max(drainProx, exp(-abs(xz.x - 11.75) * 1.6));
  drainProx = max(drainProx, exp(-abs(xz.x - 13.45) * 1.6));
  drainProx = max(drainProx, exp(-abs(xz.x - 22.75) * 1.8));
  drainProx = max(drainProx, exp(-abs(xz.y - 15.15) * 1.7));
  drainProx = max(drainProx, exp(-abs(xz.y - 20.55) * 1.55) * 0.78);
  drainProx = max(drainProx, exp(-length(xz - vec2(18.1, 9.5)) * 0.22) * 0.52);
  // Leaky porcelain sink puddle in Zone 6 corner (11.2, 15.25)
  drainProx = max(drainProx, exp(-length(xz - vec2(11.2, 15.25)) * 1.25) * 0.85);
  // Washroom yellow slit puddle (13.4, 20.4)
  drainProx = max(drainProx, exp(-length(xz - vec2(13.4, 20.4)) * 0.75) * 0.72);

  float raw = fbm + drainProx * 0.26;
  // Crisp shoreline transition: dry dirty tiles (0.0) vs mirror standing water (1.0)
  return clamp(smoothstep(0.49, 0.67, raw) * uPuddleStrength, 0.0, 1.0);
}

vec2 computeDripRipples(vec2 xz, float t) {
  // Concentric drip rings strictly evaluated inside standing puddles (4 leaky drip centers)
  vec2 grad = vec2(0.0);
  vec2 centers[4];
  centers[0] = vec2(11.2, 15.25); // Leaky Zone 6 washbasin
  centers[1] = vec2(12.2, 12.60); // Zone 4 butcher drain
  centers[2] = vec2(18.1, 9.50);  // Zone 2 central TCL hub
  centers[3] = vec2(13.2, 20.45); // Zone 6 plant corridor
  for (int i = 0; i < 4; i++) {
    vec2 d = xz - centers[i];
    float dist = length(d);
    if (dist < 1.35) {
      float phase = fract(t * 0.42 + float(i) * 0.27);
      float ringR = phase * 1.15;
      float env = exp(-abs(dist - ringR) * 14.0) * (1.0 - phase) * smoothstep(0.02, 0.08, dist);
      float wave = sin((dist - ringR) * 44.0) * env;
      grad += (d / max(dist, 0.01)) * wave * 0.032;
    }
  }
  return grad;
}`
      )
      .replace(
        '#include <map_fragment>',
        `#include <map_fragment>
float vPuddleMask = computeMarketPuddleMask(vWetWorldPos.xz);
// Wet porous stone & grout darken by 42% inside standing water pools
diffuseColor.rgb *= mix(1.0, 0.56, vPuddleMask);`
      )
      .replace(
        '#include <roughnessmap_fragment>',
        `#include <roughnessmap_fragment>
// Stark physical contrast: dry dirty tiles (0.58..0.72) vs mirror standing puddles (0.03..0.07)!
float dryRough = mix(0.58, 0.72, clamp(roughnessFactor, 0.0, 1.0));
float wetRough = mix(0.07, 0.03, vPuddleMask);
roughnessFactor = mix(dryRough, wetRough, smoothstep(0.06, 0.68, vPuddleMask));`
      )
      .replace(
        '#include <normal_fragment_maps>',
        `#include <normal_fragment_maps>
// Flatten tile grout normals toward flat water plane inside puddle mask + concentric drip ripples
vec2 dripGrad = vPuddleMask > 0.12 ? computeDripRipples(vWetWorldPos.xz, uTime) : vec2(0.0);
vec3 viewUpNormal = normalize((viewMatrix * vec4(dripGrad.x, 1.0, dripGrad.y, 0.0)).xyz);
normal = normalize(mix(normal, viewUpNormal, smoothstep(0.12, 0.72, vPuddleMask) * 0.94));`
      )
      .replace(
        '#include <dithering_fragment>',
        `// Stretched mirror standing-puddle reflections of overhead area screens, pork lamps & doorway slits
if (vPuddleMask > 0.04) {
  vec3 worldV = normalize(cameraPosition - vWetWorldPos);
  vec2 dripW = computeDripRipples(vWetWorldPos.xz, uTime);
  vec3 worldN = normalize(vec3(dripW.x, 1.0, dripW.y));
  vec3 reflDir = reflect(-worldV, worldN);
  float fresnel = 0.04 + 0.96 * pow(clamp(1.0 - max(dot(worldN, worldV), 0.0), 0.0, 1.0), 3.6);

  vec3 puddleRefl = vec3(0.0);
  for (int i = 0; i < ${MAX_PUDDLE_EMITTERS}; i++) {
    vec4 ep = uEmitterPosRadius[i];
    vec4 ec = uEmitterColor[i];
    if (ec.w <= 0.001) continue;
    vec3 toEm = ep.xyz - vWetWorldPos;
    vec3 toEmStretched = vec3(toEm.x, toEm.y * 0.38, toEm.z);
    float dist = length(toEm);
    vec3 L = normalize(toEmStretched);
    float align = max(dot(normalize(vec3(reflDir.x, reflDir.y * 0.38, reflDir.z)), L), 0.0);
    float lobePow = mix(36.0, 145.0, vPuddleMask);
    float angularWidth = clamp(ep.w / max(dist, 0.8), 0.05, 0.65);
    float spec = pow(align, lobePow * (0.30 / angularWidth));
    float distAtten = clamp(1.0 - dist / 19.5, 0.0, 1.0);
    puddleRefl += ec.rgb * (ec.w * spec * distAtten * distAtten);
  }
  gl_FragColor.rgb += puddleRefl * (vPuddleMask * fresnel * 0.78);
}
#include <dithering_fragment>`
      );
  };

  return { material, uniforms };
}
