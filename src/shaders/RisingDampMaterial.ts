import * as THREE from 'three';

export interface RisingDampOptions {
  /** Height in meters above floor where capillary rising damp fades out (default 0.65m). */
  height?: number;
  /** Albedo darkening fraction at floor base y=0 (default 0.45 => multiplies by 0.55). */
  darkenAmount?: number;
  /** Roughness reduction at wet capillary base (default 0.38). */
  roughnessDrop?: number;
  /** Optional subtle overall wall grunge/vignette variation to break repeating wallpaper look. */
  grimeStrength?: number;
}

/**
 * Injects world-space capillary Rising Damp (`worldPos.y < 0.65m`) + organic tide-line grunge
 * into any MeshStandardMaterial via `onBeforeCompile` without altering geometry or extra Draw Calls.
 * Eliminates the "clean repeating wallpaper" look on Zone 1 relief tiles, mosaic pillars, and shutters.
 */
export function applyRisingDamp<T extends THREE.MeshStandardMaterial>(
  material: T,
  options: RisingDampOptions = {}
): T {
  const height = options.height ?? 0.65;
  const darkenAmount = options.darkenAmount ?? 0.45;
  const roughnessDrop = options.roughnessDrop ?? 0.36;
  const grimeStrength = options.grimeStrength ?? 0.22;

  const prevCompile = material.onBeforeCompile;
  const prevKey = material.customProgramCacheKey?.bind(material);
  const keyTag = `rd_${height.toFixed(2)}_${darkenAmount.toFixed(2)}_${grimeStrength.toFixed(2)}`;
  material.customProgramCacheKey = () => (prevKey ? `${prevKey()}_${keyTag}` : keyTag);

  material.onBeforeCompile = (shader, renderer) => {
    if (prevCompile) prevCompile(shader, renderer);

    shader.vertexShader = shader.vertexShader
      .replace(
        '#include <common>',
        `#include <common>
varying vec3 vDampWorldPos;`
      )
      .replace(
        '#include <worldpos_vertex>',
        `#include <worldpos_vertex>
vDampWorldPos = (modelMatrix * vec4(transformed, 1.0)).xyz;`
      );

    shader.fragmentShader = shader.fragmentShader
      .replace(
        '#include <common>',
        `#include <common>
varying vec3 vDampWorldPos;
float rdHash(vec2 p) {
  p = fract(p * vec2(127.1, 311.7));
  p += dot(p, p + 34.5);
  return fract(p.x * p.y);
}
float rdNoise(vec2 p) {
  vec2 i = floor(p);
  vec2 f = fract(p);
  f = f * f * (3.0 - 2.0 * f);
  return mix(
    mix(rdHash(i), rdHash(i + vec2(1.0, 0.0)), f.x),
    mix(rdHash(i + vec2(0.0, 1.0)), rdHash(i + vec2(1.0, 1.0)), f.x),
    f.y
  );
}
float computeRisingDampMask(vec3 wp) {
  float horiz = wp.x + wp.z;
  float tide = rdNoise(vec2(horiz * 1.15, wp.y * 0.8)) * 0.22 + rdNoise(vec2(horiz * 3.4, wp.y * 2.1)) * 0.09;
  float effH = ${height.toFixed(3)} + tide - 0.12;
  float baseBand = 1.0 - smoothstep(0.02, max(0.12, effH), wp.y);
  // Subtle vertical grime streaks breaking up repeating wall tiles
  float streaks = rdNoise(vec2(horiz * 2.4, wp.y * 0.45)) * rdNoise(vec2(horiz * 6.2, wp.y * 1.3));
  return clamp(baseBand + streaks * ${grimeStrength.toFixed(3)} * (1.0 - smoothstep(0.3, 3.6, wp.y)), 0.0, 1.0);
}`
      )
      .replace(
        '#include <map_fragment>',
        `#include <map_fragment>
float vRisingDamp = computeRisingDampMask(vDampWorldPos);
// Capillary floor-edge water seepage darkens albedo by ~45% with slight mossy-grime shift
diffuseColor.rgb *= mix(vec3(1.0), vec3(${(1.0 - darkenAmount).toFixed(3)}, ${(1.0 - darkenAmount * 0.96).toFixed(3)}, ${(1.0 - darkenAmount * 0.94).toFixed(3)}), vRisingDamp);`
      )
      .replace(
        '#include <roughnessmap_fragment>',
        `#include <roughnessmap_fragment>
roughnessFactor = clamp(roughnessFactor * mix(1.0, ${(1.0 - roughnessDrop).toFixed(3)}, vRisingDamp), 0.14, 0.96);`
      );
  };

  return material;
}
