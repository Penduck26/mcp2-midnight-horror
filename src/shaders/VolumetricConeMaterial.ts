import * as THREE from 'three';

/**
 * Soft additive volumetric haze cone / doorway-slit light shaft ShaderMaterial:
 * - Zero hard geometric polygon edges via view-space Fresnel limb feathering;
 * - Smooth inverse-square axial attenuation from lamp hood (vUv.y = 1) to floor fade (vUv.y = 0);
 * - Camera-proximity soft fade so walking straight through a light shaft never clips harsh planes;
 * - Subtle 3D humid wet-market dust drift.
 */
export function createVolumetricConeMaterial(
  hexColor: string,
  opacity = 0.13,
  fresnelPower = 1.9
): THREE.ShaderMaterial {
  return new THREE.ShaderMaterial({
    transparent: true,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
    side: THREE.DoubleSide,
    uniforms: {
      uColor: { value: new THREE.Color(hexColor) },
      uOpacity: { value: opacity },
      uTime: { value: 0 },
      uFresnelPower: { value: fresnelPower },
    },
    vertexShader: /* glsl */ `
      varying vec2 vUv;
      varying vec3 vViewPos;
      varying vec3 vViewNormal;
      varying vec3 vWorldPos;

      void main() {
        vUv = uv;
        vec4 worldPos = modelMatrix * vec4(position, 1.0);
        vWorldPos = worldPos.xyz;
        vec4 mvPos = viewMatrix * worldPos;
        vViewPos = -mvPos.xyz;
        vViewNormal = normalize(normalMatrix * normal);
        gl_Position = projectionMatrix * mvPos;
      }
    `,
    fragmentShader: /* glsl */ `
      uniform vec3 uColor;
      uniform float uOpacity;
      uniform float uTime;
      uniform float uFresnelPower;

      varying vec2 vUv;
      varying vec3 vViewPos;
      varying vec3 vViewNormal;
      varying vec3 vWorldPos;

      void main() {
        float viewDist = length(vViewPos);
        vec3 V = vViewPos / max(viewDist, 0.0001);
        float fresnel = pow(abs(dot(normalize(vViewNormal), V)), uFresnelPower);

        // vUv.y = 1.0 at emitter source, 0.0 at far end of cone
        float sourceSoft = smoothstep(1.0, 0.84, vUv.y);
        float axialFalloff = pow(clamp(vUv.y, 0.0, 1.0), 1.75) * sourceSoft;

        // Prevent harsh near-plane clipping when player walks directly inside beam
        float camFade = smoothstep(0.28, 1.15, viewDist) * (1.0 - smoothstep(18.0, 26.0, viewDist));

        // Subtle drifting humid dust motes in damp market air
        float dust = 0.88 + 0.12 * sin(vWorldPos.x * 3.7 + uTime * 0.45) * cos(vWorldPos.y * 4.3 - uTime * 0.32);

        float alpha = uOpacity * fresnel * axialFalloff * camFade * dust;
        if (alpha <= 0.0015) discard;
        gl_FragColor = vec4(uColor * alpha, alpha);
      }
    `,
  });
}
