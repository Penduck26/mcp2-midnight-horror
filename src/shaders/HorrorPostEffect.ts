import { BlendFunction, Effect } from 'postprocessing';
import * as THREE from 'three';

const FRAGMENT_SHADER = /* glsl */ `
uniform float uTime;
uniform float uGrainIntensity;
uniform float uVignetteDarkness;
uniform float uChromaticAberration;

float ptHash(vec2 p) {
  vec3 p3 = fract(vec3(p.xyx) * 0.1031);
  p3 += dot(p3, p3.yzx + 33.33);
  return fract((p3.x + p3.y) * p3.z);
}

void mainImage(const in vec4 inputColor, const in vec2 uv, out vec4 outputColor) {
  vec2 centered = uv - 0.5;
  float r2 = dot(centered, centered);

  // 1. Subtle radial edge chromatic aberration (kept tight so text/signs stay razor sharp in center)
  vec2 caOffset = centered * (r2 * uChromaticAberration);
  float rCh = texture2D(inputBuffer, uv + caOffset).r;
  float gCh = inputColor.g;
  float bCh = texture2D(inputBuffer, uv - caOffset).b;
  vec3 col = vec3(rCh, gCh, bCh);

  // 1B. Lightweight Contrast Adaptive Sharpening (CAS, strength 0.28) for razor-sharp tiles, gates & 3D produce
  vec2 px = texelSize;
  vec3 n0 = texture2D(inputBuffer, uv + vec2( px.x, 0.0)).rgb;
  vec3 n1 = texture2D(inputBuffer, uv + vec2(-px.x, 0.0)).rgb;
  vec3 n2 = texture2D(inputBuffer, uv + vec2(0.0,  px.y)).rgb;
  vec3 n3 = texture2D(inputBuffer, uv + vec2(0.0, -px.y)).rgb;
  vec3 mn = min(col, min(min(n0, n1), min(n2, n3)));
  vec3 mx = max(col, max(max(n0, n1), max(n2, n3)));
  vec3 avgN = (n0 + n1 + n2 + n3) * 0.25;
  vec3 casMask = clamp(1.0 - (mx - mn) * 2.2, 0.15, 1.0);
  col = max(vec3(0.0), col + (col - avgN) * (0.28 * casMask));

  // 2. Convert linear HDR/AgX output to perceptual sRGB before grading & grain
  //    (Prevents linear->sRGB gamma from amplifying dark grain 7x into snow or crushing shadows!)
  vec3 srgb = pow(max(col, vec3(0.0)), vec3(1.0 / 2.2));

  // Hong Kong Midnight Psychological Horror Filmic S-Curve & Split-Tone (deep shadows, crisp glossy highlights)
  float luma = dot(srgb, vec3(0.2126, 0.7152, 0.0722));
  vec3 sCurve = srgb * srgb * (3.0 - 2.0 * srgb);
  float hiPreserve = smoothstep(0.45, 0.92, luma);
  srgb = mix(srgb, sCurve, mix(0.18, 0.04, hiPreserve));

  float shadowWeight = smoothstep(0.36, 0.0, luma);
  float hiWeight = smoothstep(0.40, 0.90, luma);
  srgb += vec3(-0.008, -0.003, 0.002) * shadowWeight;
  srgb *= mix(vec3(1.0), vec3(1.05, 1.02, 0.98), hiWeight * 0.42);

  // Subtle desaturation only in deep shadows (keep neon reflections vivid)
  srgb = mix(vec3(luma), srgb, mix(0.84, 1.08, smoothstep(0.03, 0.35, luma)));

  // 3. Soft cinematic vignette framing bright reflections in the dark
  float vig = smoothstep(0.98, 0.24, sqrt(r2) * 1.28);
  srgb *= mix(1.0 - uVignetteDarkness, 1.0, vig);

  // 4. Fine perceptual film grain (subtle 35mm texture, zero salt-and-pepper static)
  float grainNoise = ptHash(gl_FragCoord.xy + fract(uTime * 17.37) * 512.0) - 0.5;
  float darkBoost = mix(0.85, 0.32, smoothstep(0.04, 0.55, luma));
  srgb += grainNoise * (uGrainIntensity * darkBoost);

  // Convert back to linear for postprocessing output buffer encoding
  vec3 outLin = pow(clamp(srgb, 0.0, 1.0), vec3(2.2));
  outputColor = vec4(outLin, inputColor.a);
}
`;

/**
 * Single merged post-tone-mapping Hong Kong midnight horror grading effect:
 * Perceptual Filmic S-Curve + Cool-Teal/Warm-Amber split tone + Vignette + Subtle Edge CA +
 * Fine Perceptual Animated Film Grain (zero linear-space static amplification).
 */
export class HorrorGradingEffect extends Effect {
  constructor() {
    super('HorrorGradingEffect', FRAGMENT_SHADER, {
      blendFunction: BlendFunction.NORMAL,
      uniforms: new Map<string, THREE.Uniform<number>>([
        ['uTime', new THREE.Uniform(0)],
        ['uGrainIntensity', new THREE.Uniform(0.014)],
        ['uVignetteDarkness', new THREE.Uniform(0.36)],
        ['uChromaticAberration', new THREE.Uniform(0.0028)],
      ]),
    });
  }

  public update(_renderer: THREE.WebGLRenderer, _inputBuffer: THREE.WebGLRenderTarget, deltaTime = 0.016): void {
    const t = this.uniforms.get('uTime');
    if (t) {
      t.value = (t.value + deltaTime) % 1000.0;
    }
  }
}
