import * as THREE from 'three';
import type { MCPFreshMapData } from '../types/map';

/**
 * Ultra-Fine GPU Wind-Driven Exterior Rainstorm System (`ExteriorStormSystem`):
 * - Single Draw Call (`THREE.LineSegments`, 3,000 hair-thin rain streaks across 1.5m-32m outside all 4 walls)
 * - Dynamic wind gust field (`uWindVec`) stretches & slants every streak in real time in the Vertex Shader
 * - Anti-blowout dark slate-blue Fragment Shader (`#8FA6B8`, alpha 0.08-0.26) that ONLY catches subtle
 *   wet highlights when streaks pass near exterior streetlamp heads -> eerie, cinematic, never milky white!
 */
export class ExteriorStormSystem {
  public readonly root = new THREE.Group();
  public readonly streakCount = 3000;
  public currentWindStrength = 0.5;

  private readonly rainLines: THREE.LineSegments;
  private readonly uniforms: {
    uTime: { value: number };
    uWindVec: { value: THREE.Vector3 };
    uLampPos: { value: THREE.Vector3[] };
  };

  constructor(mapData: MCPFreshMapData, lampHeads: THREE.Vector3[]) {
    this.root.name = 'ExteriorStormSystem';
    const { width, depth } = mapData.meta.dimensions;

    // Pad lamp head array to 7 entries
    const lamps: THREE.Vector3[] = [];
    for (let i = 0; i < 7; i++) {
      lamps.push(lampHeads[i] ? lampHeads[i].clone() : new THREE.Vector3(999, 6, 999));
    }

    this.uniforms = {
      uTime: { value: 0 },
      uWindVec: { value: new THREE.Vector3(1.8, -14.5, 0.9) },
      uLampPos: { value: lamps },
    };

    // Deterministic PRNG for reproducible 3,000 exterior rain streaks
    let seed = 91827364;
    const rand = () => {
      seed = (seed * 1664525 + 1013904223) >>> 0;
      return seed / 0xffffffff;
    };

    const positions = new Float32Array(this.streakCount * 2 * 3);
    const ends = new Float32Array(this.streakCount * 2); // 0 = head, 1 = tail
    const seeds = new Float32Array(this.streakCount * 2);

    for (let i = 0; i < this.streakCount; i++) {
      // Distribute strictly OUTSIDE the market perimeter (1.5m to 30m outside all 4 walls)
      const side = i % 4;
      let rx = 0;
      let rz = 0;
      const distOut = 1.4 + Math.pow(rand(), 1.35) * 26.0;
      if (side === 0) {
        // East exterior
        rx = width + distOut;
        rz = -10 + rand() * (depth + 20);
      } else if (side === 1) {
        // North exterior
        rx = -10 + rand() * (width + 20);
        rz = -distOut;
      } else if (side === 2) {
        // South exterior
        rx = -10 + rand() * (width + 20);
        rz = depth + distOut;
      } else {
        // West exterior
        rx = -distOut;
        rz = -10 + rand() * (depth + 20);
      }
      const ry = rand() * 14.0;
      const sVal = rand();

      // Head & tail share starting position; vertex shader stretches tail along dynamic uWindVec!
      const base = i * 6;
      positions[base] = rx;
      positions[base + 1] = ry;
      positions[base + 2] = rz;
      positions[base + 3] = rx;
      positions[base + 4] = ry;
      positions[base + 5] = rz;

      ends[i * 2] = 0.0;
      ends[i * 2 + 1] = 1.0;
      seeds[i * 2] = sVal;
      seeds[i * 2 + 1] = sVal;
    }

    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.BufferAttribute(positions, 3));
    geo.setAttribute('aEnd', new THREE.BufferAttribute(ends, 1));
    geo.setAttribute('aSeed', new THREE.BufferAttribute(seeds, 1));

    const mat = new THREE.ShaderMaterial({
      transparent: true,
      depthWrite: false,
      uniforms: this.uniforms,
      vertexShader: /* glsl */ `
        attribute float aEnd;
        attribute float aSeed;
        uniform float uTime;
        uniform vec3 uWindVec;
        varying vec3 vWorldPos;
        varying float vEnd;
        varying float vSeed;

        void main() {
          float fallSpeed = 0.85 + aSeed * 0.45;
          float t = uTime * fallSpeed + aSeed * 19.0;
          // Wrap falling raindrop vertically across 14m storm volume + lateral wind drift
          vec3 p = position;
          float cy = mod(p.y + uWindVec.y * t, 14.0);
          if (cy < 0.0) cy += 14.0;
          p.y = cy;
          p.x += sin(uTime * 0.6 + aSeed * 12.0) * 0.35 + uWindVec.x * (1.0 - cy / 14.0) * 0.25;
          p.z += cos(uTime * 0.5 + aSeed * 9.0) * 0.25 + uWindVec.z * (1.0 - cy / 14.0) * 0.25;

          // Stretch tail backward along real-time dynamic wind + gravity vector (hair-thin streak!)
          float streakLen = 0.032 + aSeed * 0.018;
          p -= uWindVec * (aEnd * streakLen);

          vWorldPos = p;
          vEnd = aEnd;
          vSeed = aSeed;
          gl_Position = projectionMatrix * modelViewMatrix * vec4(p, 1.0);
        }
      `,
      fragmentShader: /* glsl */ `
        uniform vec3 uLampPos[7];
        varying vec3 vWorldPos;
        varying float vEnd;
        varying float vSeed;

        void main() {
          // Subtle proximity highlight near exterior streetlamps (zero white blowout in darkness!)
          float lampGlow = 0.0;
          for (int i = 0; i < 7; i++) {
            float d = distance(vWorldPos, uLampPos[i]);
            lampGlow = max(lampGlow, smoothstep(8.5, 1.5, d));
          }
          vec3 darkRain = vec3(0.46, 0.56, 0.65);
          vec3 litRain = vec3(0.84, 0.78, 0.68);
          vec3 col = mix(darkRain, litRain, lampGlow * 0.65);

          float tailFade = mix(1.0, 0.18, vEnd);
          float alpha = clamp((0.09 + lampGlow * 0.17) * tailFade, 0.04, 0.26);
          gl_FragColor = vec4(col, alpha);
        }
      `,
    });

    this.rainLines = new THREE.LineSegments(geo, mat);
    this.rainLines.name = 'ext_gpu_storm_rain';
    this.rainLines.frustumCulled = false;
    this.root.add(this.rainLines);
  }

  public setEnabled(enabled: boolean): void {
    this.rainLines.visible = enabled;
  }

  public update(elapsedSec: number): void {
    this.uniforms.uTime.value = elapsedSec;
    // Dynamic gusting wind field (smooth gusts swinging rain slant & speed naturally)
    const gust =
      0.55 +
      0.30 * Math.sin(elapsedSec * 0.42) +
      0.15 * Math.sin(elapsedSec * 1.17 + 1.3);
    this.currentWindStrength = gust;
    const windX = (1.4 + gust * 4.2) * Math.sin(elapsedSec * 0.21 + 0.6);
    const windZ = (0.9 + gust * 2.8) * Math.cos(elapsedSec * 0.18);
    this.uniforms.uWindVec.value.set(windX, -13.5 - gust * 3.5, windZ);
  }
}
