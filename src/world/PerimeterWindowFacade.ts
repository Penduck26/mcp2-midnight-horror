import * as THREE from 'three';
import type { MCPFreshMapData } from '../types/map';
import type { TextureFactory } from '../textures/TextureFactory';
import { mergeAndDispose, prepareForMerge } from './GeometryUtils';

/**
 * Replaces sealed pitch-black outer market walls with two authentic Hong Kong wet-market perimeter facades:
 * - Facade A: Grimy Wet Floor-to-Ceiling Glass Curtain Walls (aluminum mullions + custom GLSL Rain-Streak Fresnel Glass)
 * - Facade B: Rusted 3D Perforated Metal Gates (3D steel frame, crossbars, chain padlock + alphaTest 0.5 diamond grille)
 * Both let players see cleanly out into the true 3D Hong Kong late-night street (`ExteriorNightStreet3D`)
 * while preserving the cannon-es outer static collision boundaries.
 */
export class PerimeterWindowFacade {
  public readonly root = new THREE.Group();
  public glassBayCount = 0;
  public gateBayCount = 0;

  private readonly rainGlassUniforms: {
    uTime: { value: number };
    uRainEnabled: { value: number };
  };

  constructor(mapData: MCPFreshMapData, textures: TextureFactory) {
    this.root.name = 'PerimeterWindowFacade';
    const { width, depth, ceilingHeight } = mapData.meta.dimensions;
    const steelSet = textures.getStainlessSteelSet();

    this.rainGlassUniforms = {
      uTime: { value: 0 },
      uRainEnabled: { value: 1.0 },
    };

    const frameMat = new THREE.MeshStandardMaterial({
      map: steelSet.map,
      normalMap: steelSet.normalMap,
      roughnessMap: steelSet.ormMap,
      color: '#343A40',
      roughness: 0.48,
      metalness: 0.78,
    });

    const rustMat = new THREE.MeshStandardMaterial({
      map: steelSet.map,
      normalMap: steelSet.normalMap,
      roughnessMap: steelSet.ormMap,
      color: '#4E3428',
      roughness: 0.72,
      metalness: 0.65,
    });

    // Custom GLSL Grimy Wet Glass Shader (Fresnel interior reflection + bottom condensation grime + slow rain streaks)
    const grimyGlassMat = new THREE.ShaderMaterial({
      transparent: true,
      depthWrite: false,
      side: THREE.DoubleSide,
      uniforms: {
        uTime: this.rainGlassUniforms.uTime,
        uRainEnabled: this.rainGlassUniforms.uRainEnabled,
        uTint: { value: new THREE.Color('#283C4C') },
        uGrimeColor: { value: new THREE.Color('#141A1C') },
        uReflectColor: { value: new THREE.Color('#5A7A8E') },
      },
      vertexShader: /* glsl */ `
        varying vec2 vUv;
        varying vec3 vWorldPos;
        varying vec3 vWorldNormal;
        void main() {
          vUv = uv;
          vec4 wp = modelMatrix * vec4(position, 1.0);
          vWorldPos = wp.xyz;
          vWorldNormal = normalize(mat3(modelMatrix) * normal);
          gl_Position = projectionMatrix * viewMatrix * wp;
        }
      `,
      fragmentShader: /* glsl */ `
        uniform float uTime;
        uniform float uRainEnabled;
        uniform vec3 uTint;
        uniform vec3 uGrimeColor;
        uniform vec3 uReflectColor;
        varying vec2 vUv;
        varying vec3 vWorldPos;
        varying vec3 vWorldNormal;

        float hash21(vec2 p) {
          p = fract(p * vec2(234.34, 435.345));
          p += dot(p, p + 34.23);
          return fract(p.x * p.y);
        }

        void main() {
          vec3 V = normalize(cameraPosition - vWorldPos);
          vec3 N = normalize(vWorldNormal);
          float ndv = abs(dot(N, V));
          float fresnel = pow(1.0 - clamp(ndv, 0.0, 1.0), 3.0);

          // Bottom damp grime + misty condensation band
          float bottomGrime = smoothstep(0.45, 0.0, vUv.y);
          float grimeNoise = hash21(floor(vUv * vec2(28.0, 18.0))) * 0.35 + 0.65;
          float grimeMask = bottomGrime * grimeNoise * 0.55;

          // Slow vertical nighttime rain streaks on outer glass surface
          float rainStreak = 0.0;
          if (uRainEnabled > 0.5) {
            vec2 gv = vec2(vUv.x * 26.0, vUv.y * 5.5);
            float colId = floor(gv.x);
            float colRand = hash21(vec2(colId, 17.3));
            float dropY = fract(gv.y + uTime * (0.14 + colRand * 0.16) + colRand * 6.0);
            float colX = abs(fract(gv.x) - 0.5);
            float head = smoothstep(0.14, 0.0, length(vec2(colX * 2.2, (dropY - 0.15) * 3.5)));
            float trail = smoothstep(0.09, 0.0, colX) * smoothstep(0.15, 0.68, dropY) * smoothstep(0.75, 0.25, dropY) * 0.45;
            rainStreak = (head + trail) * step(0.42, colRand);
          }

          vec3 col = mix(uTint, uGrimeColor, grimeMask);
          col += uReflectColor * (fresnel * 0.48 + rainStreak * 0.42);
          float alpha = clamp(0.20 + fresnel * 0.16 + grimeMask * 0.22 + rainStreak * 0.16, 0.18, 0.44);
          gl_FragColor = vec4(col, alpha);
        }
      `,
    });

    // High-res procedural alphaTest: 0.5 rusted diamond perforated metal grille texture (zero alpha-sort bugs!)
    const grilleTex = (() => {
      if (typeof document === 'undefined') {
        const dt = new THREE.DataTexture(new Uint8Array([120, 90, 70, 255]), 1, 1);
        dt.needsUpdate = true;
        return dt;
      }
      const c = document.createElement('canvas');
      c.width = 256;
      c.height = 256;
      const ctx = c.getContext('2d')!;
      ctx.clearRect(0, 0, 256, 256);
      // Draw rusted steel diamond mesh lattice with open holes
      ctx.strokeStyle = '#5C3B2B';
      ctx.lineWidth = 10;
      const step = 32;
      for (let i = -256; i <= 512; i += step) {
        ctx.beginPath();
        ctx.moveTo(i, 0);
        ctx.lineTo(i + 256, 256);
        ctx.stroke();
        ctx.beginPath();
        ctx.moveTo(i + 256, 0);
        ctx.lineTo(i, 256);
        ctx.stroke();
      }
      // Subtle rust speckles along lattice bars
      ctx.globalCompositeOperation = 'source-atop';
      for (let i = 0; i < 400; i++) {
        const x = (i * 73) % 256;
        const y = (i * 137) % 256;
        ctx.fillStyle = i % 2 === 0 ? 'rgba(135, 62, 30, 0.55)' : 'rgba(38, 32, 30, 0.55)';
        ctx.fillRect(x, y, 6, 6);
      }
      const t = new THREE.CanvasTexture(c);
      t.wrapS = THREE.RepeatWrapping;
      t.wrapT = THREE.RepeatWrapping;
      t.repeat.set(3, 3);
      t.colorSpace = THREE.SRGBColorSpace;
      t.needsUpdate = true;
      return t;
    })();

    const rustedGrilleMat = new THREE.MeshStandardMaterial({
      map: grilleTex,
      roughness: 0.78,
      metalness: 0.58,
      alphaTest: 0.48,
      side: THREE.DoubleSide,
    });

    const frameGeos: THREE.BufferGeometry[] = [];
    const rustGeos: THREE.BufferGeometry[] = [];
    const glassGeos: THREE.BufferGeometry[] = [];
    const grilleGeos: THREE.BufferGeometry[] = [];

    const bayBottomY = 0.38;
    const bayTopY = ceilingHeight - 0.42;
    const bayH = bayTopY - bayBottomY;
    const bayMidY = (bayBottomY + bayTopY) * 0.5;

    const addFacadeSegment = (
      x: number,
      z: number,
      len: number,
      rotY: number,
      kind: 'glass' | 'gate'
    ) => {
      if (kind === 'glass') {
        this.glassBayCount++;
        // Aluminum vertical mullions every ~2.2m + mid horizontal transom
        const cols = Math.max(2, Math.round(len / 2.2));
        for (let i = 0; i <= cols; i++) {
          const lx = -len / 2 + (i / cols) * len;
          const post = new THREE.BoxGeometry(0.08, bayH, 0.10);
          frameGeos.push(prepareForMerge(post, new THREE.Vector3(lx, bayMidY, 0)));
          post.dispose();
        }
        for (const ty of [bayBottomY + 0.04, bayMidY + 0.55, bayTopY - 0.04]) {
          const bar = new THREE.BoxGeometry(len, 0.075, 0.10);
          frameGeos.push(prepareForMerge(bar, new THREE.Vector3(0, ty, 0)));
          bar.dispose();
        }
        // Transform local frame parts to world space
        const pane = new THREE.PlaneGeometry(len - 0.08, bayH - 0.08);
        const worldPane = prepareForMerge(pane, new THREE.Vector3(x, bayMidY, z), rotY);
        glassGeos.push(worldPane);
        pane.dispose();
      } else {
        this.gateBayCount++;
        // Rusted 3D steel frame + heavy horizontal crossbars + central padlock chain
        const cols = Math.max(2, Math.round(len / 2.4));
        for (let i = 0; i <= cols; i++) {
          const lx = -len / 2 + (i / cols) * len;
          const post = new THREE.BoxGeometry(0.09, bayH, 0.11);
          rustGeos.push(prepareForMerge(post, new THREE.Vector3(lx, bayMidY, 0)));
          post.dispose();
        }
        for (const ty of [bayBottomY + 0.05, bayBottomY + bayH * 0.34, bayBottomY + bayH * 0.68, bayTopY - 0.05]) {
          const bar = new THREE.BoxGeometry(len, 0.07, 0.09);
          rustGeos.push(prepareForMerge(bar, new THREE.Vector3(0, ty, 0)));
          bar.dispose();
        }
        // Padlock box at center height
        const lock = new THREE.BoxGeometry(0.08, 0.11, 0.13);
        rustGeos.push(prepareForMerge(lock, new THREE.Vector3(0, 1.15, 0)));
        lock.dispose();

        const grille = new THREE.PlaneGeometry(len - 0.10, bayH - 0.10);
        const worldGrille = prepareForMerge(grille, new THREE.Vector3(x, bayMidY, z), rotY);
        grilleGeos.push(worldGrille);
        grille.dispose();
      }

      // Move the most recently pushed local frame/rust geometries into world space
      const targetArr = kind === 'glass' ? frameGeos : rustGeos;
      const addedCount = kind === 'glass'
        ? Math.max(2, Math.round(len / 2.2)) + 1 + 3
        : Math.max(2, Math.round(len / 2.4)) + 1 + 5;
      const mat4 = new THREE.Matrix4().compose(
        new THREE.Vector3(x, 0, z),
        new THREE.Quaternion().setFromEuler(new THREE.Euler(0, rotY, 0)),
        new THREE.Vector3(1, 1, 1)
      );
      for (let i = targetArr.length - addedCount; i < targetArr.length; i++) {
        targetArr[i].applyMatrix4(mat4);
      }
    };

    // East perimeter (x = width, Zone 1 entrance & Zone 3 side): Glass curtain wall + rusted gate corner
    addFacadeSegment(width - 0.02, 5.0, 9.6, -Math.PI / 2, 'glass');
    addFacadeSegment(width - 0.02, 13.5, 7.2, -Math.PI / 2, 'gate');
    addFacadeSegment(width - 0.02, 20.5, 6.4, -Math.PI / 2, 'glass');

    // North perimeter (z = 0, entrance street side): Glass + rusted gate
    addFacadeSegment(29.8, 0.02, 11.6, 0, 'glass');
    addFacadeSegment(18.0, 0.02, 11.6, 0, 'glass');
    addFacadeSegment(6.0, 0.02, 11.6, 0, 'gate');

    // South perimeter (z = depth, Zone 6 / Zone 3 back alley): Rusted perforated gates + glass bays
    addFacadeSegment(28.5, depth - 0.02, 13.0, Math.PI, 'gate');
    addFacadeSegment(16.0, depth - 0.02, 11.6, Math.PI, 'glass');
    addFacadeSegment(5.2, depth - 0.02, 9.8, Math.PI, 'gate');

    // West perimeter (x = 0, Zone 5 / Zone 6 side alley): Rusted gates + glass
    addFacadeSegment(0.02, 5.5, 10.6, Math.PI / 2, 'gate');
    addFacadeSegment(0.02, 14.5, 7.2, Math.PI / 2, 'glass');
    addFacadeSegment(0.02, 20.8, 5.6, Math.PI / 2, 'gate');

    const mFrame = mergeAndDispose(frameGeos);
    if (mFrame) {
      const mesh = new THREE.Mesh(mFrame, frameMat);
      mesh.name = 'perimeter_glass_frames';
      mesh.castShadow = true;
      mesh.receiveShadow = true;
      this.root.add(mesh);
    }

    const mRust = mergeAndDispose(rustGeos);
    if (mRust) {
      const mesh = new THREE.Mesh(mRust, rustMat);
      mesh.name = 'perimeter_rusted_gate_frames';
      mesh.castShadow = true;
      mesh.receiveShadow = true;
      this.root.add(mesh);
    }

    const mGrille = mergeAndDispose(grilleGeos);
    if (mGrille) {
      const mesh = new THREE.Mesh(mGrille, rustedGrilleMat);
      mesh.name = 'perimeter_rusted_gate_grilles';
      mesh.castShadow = true;
      mesh.receiveShadow = true;
      this.root.add(mesh);
    }

    const mGlass = mergeAndDispose(glassGeos);
    if (mGlass) {
      const mesh = new THREE.Mesh(mGlass, grimyGlassMat);
      mesh.name = 'perimeter_grimy_wet_glass';
      mesh.renderOrder = 4;
      this.root.add(mesh);
    }
  }

  public setHighQuality(enabled: boolean): void {
    this.rainGlassUniforms.uRainEnabled.value = enabled ? 1.0 : 0.0;
  }

  public update(elapsedSec: number): void {
    this.rainGlassUniforms.uTime.value = elapsedSec;
  }
}
