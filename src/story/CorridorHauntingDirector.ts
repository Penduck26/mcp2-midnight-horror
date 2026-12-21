import * as THREE from 'three';
import type { StoryQuestManager, StoryAct } from './StoryQuestManager';
import type { ElectricalHorrorDirector } from '../world/ElectricalHorrorDirector';
import type { RealFoleyAudioEngine } from '../audio/RealFoleyAudioEngine';

export interface HauntingSightSpot {
  id: string;
  minAct: StoryAct;
  pos: THREE.Vector3;
  triggered: boolean;
}

const ACT_RANK: Record<StoryAct, number> = {
  ACT1_NOTICE: 0,
  ACT2_OFFICE: 1,
  ACT3_BUTCHER: 2,
  ACT4_ALLEY: 3,
  ACT5_FUSEBOX: 4,
  ACT6_ESCAPE: 5,
  ENDING: 6,
};

/**
 * 4x 10m Sight-Line Triggered Ethereal Smoke Ghost Director (`CorridorHauntingDirector`):
 * - Uses `public/assets/textures/exit_wall_shadow.webp` with a custom GLSL FBM Ethereal Smoke Shader:
 *   - 2-layer scrolling FBM smoke distortion + smooth radial & vertical feathering -> ZERO rectangular borders,
 *     ZERO jagged edges, ZERO primitive geometry!
 * - Triggers ONCE per spot when player is 8–12m away and looking directly at it (`dot > 0.86`):
 *   - 2.0s drifting smoke apparition -> dissolves into thin mist
 *   - Synced 5.0s erratic arc flicker -> 0.8s pitch-black blackout -> snap back on via `ElectricalHorrorDirector`
 *   - Vacuum silence effect (-30% storm ambience) during the 2.0s reveal!
 */
export class CorridorHauntingDirector {
  public readonly mesh: THREE.Mesh;
  public readonly material: THREE.ShaderMaterial;
  public readonly spots: HauntingSightSpot[];
  public activeSpotId: string | null = null;
  public activeTimer = 0;

  private readonly dirScratch = new THREE.Vector3();

  constructor() {
    this.spots = [
      // 1. Long aisle from 新盈菜檔 looking toward 明富凍肉
      { id: 'haunt_1_veg_aisle', minAct: 'ACT1_NOTICE', pos: new THREE.Vector3(18.4, 1.05, 12.2), triggered: false },
      // 2. Inside dark glass cabinet of 汕頭獅頭鵝 roast stall
      { id: 'haunt_2_roast_glass', minAct: 'ACT2_OFFICE', pos: new THREE.Vector3(25.2, 1.15, 13.7), triggered: false },
      // 3. Far butcher/seafood aisle under hanging lamps
      { id: 'haunt_3_butcher_aisle', minAct: 'ACT3_BUTCHER', pos: new THREE.Vector3(6.8, 1.05, 12.6), triggered: false },
      // 4. Far end of 誠信鮮菓 boot alley before shutter
      { id: 'haunt_4_boot_alley', minAct: 'ACT4_ALLEY', pos: new THREE.Vector3(7.9, 1.05, 2.5), triggered: false },
    ];

    let tex: THREE.Texture | null = null;
    if (typeof Image !== 'undefined') {
      tex = new THREE.TextureLoader().load('./assets/textures/exit_wall_shadow.webp');
      tex.colorSpace = THREE.SRGBColorSpace;
      tex.minFilter = THREE.LinearMipmapLinearFilter;
      tex.magFilter = THREE.LinearFilter;
    }

    this.material = new THREE.ShaderMaterial({
      transparent: true,
      depthWrite: false,
      side: THREE.DoubleSide,
      uniforms: {
        uMap: { value: tex },
        uHasMap: { value: tex ? 1.0 : 0.0 },
        uOpacity: { value: 0.0 },
        uTime: { value: 0.0 },
      },
      vertexShader: /* glsl */ `
        varying vec2 vUv;
        void main() {
          vUv = uv;
          gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
        }
      `,
      fragmentShader: /* glsl */ `
        uniform sampler2D uMap;
        uniform float uHasMap;
        uniform float uOpacity;
        uniform float uTime;
        varying vec2 vUv;

        float hash(vec2 p) {
          return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453123);
        }
        float noise(vec2 p) {
          vec2 i = floor(p);
          vec2 f = fract(p);
          vec2 u = f * f * (3.0 - 2.0 * f);
          return mix(
            mix(hash(i + vec2(0.0, 0.0)), hash(i + vec2(1.0, 0.0)), u.x),
            mix(hash(i + vec2(0.0, 1.0)), hash(i + vec2(1.0, 1.0)), u.x),
            u.y
          );
        }
        float fbm(vec2 p) {
          float v = 0.0;
          float a = 0.5;
          for (int i = 0; i < 3; i++) {
            v += a * noise(p);
            p *= 2.04;
            a *= 0.5;
          }
          return v;
        }

        void main() {
          if (uOpacity <= 0.004) discard;

          // Two-layer scrolling FBM smoke distortion (stronger near lower drifting mist)
          float lowerFade = smoothstep(0.68, 0.0, vUv.y);
          float n1 = fbm(vUv * 4.2 + vec2(uTime * 0.22, -uTime * 0.45));
          float n2 = fbm(vUv * 7.5 + vec2(-uTime * 0.18, -uTime * 0.65));
          vec2 smokeOffset = vec2((n1 - 0.5) * 0.055, (n2 - 0.5) * 0.045) * (0.28 + 0.72 * lowerFade);
          vec2 uv = clamp(vUv + smokeOffset, 0.005, 0.995);

          float luma = 1.0;
          if (uHasMap > 0.5) {
            vec3 c = texture2D(uMap, uv).rgb;
            luma = dot(c, vec3(0.299, 0.587, 0.114));
          } else {
            luma = smoothstep(0.15, 0.62, length((uv - vec2(0.5, 0.58)) * vec2(2.2, 1.1)));
          }

          float ink = smoothstep(0.90, 0.18, luma);
          // Smooth radial + vertical feathering -> ZERO hard rectangle borders ever!
          float rad = length((vUv - vec2(0.5, 0.52)) * vec2(2.1, 1.65));
          float feather = smoothstep(1.0, 0.32, rad) * smoothstep(0.0, 0.18, vUv.y) * smoothstep(1.0, 0.85, vUv.y);
          float smokeAlpha = ink * feather * (0.68 + 0.32 * n1) * uOpacity;

          // Faint hollow pale eyes
          float eL = exp(-dot((uv - vec2(0.435, 0.742)) * vec2(19.0, 29.0), (uv - vec2(0.435, 0.742)) * vec2(19.0, 29.0)));
          float eR = exp(-dot((uv - vec2(0.565, 0.742)) * vec2(19.0, 29.0), (uv - vec2(0.565, 0.742)) * vec2(19.0, 29.0)));
          float eyes = clamp(eL + eR, 0.0, 1.0) * smoothstep(0.2, 0.7, uOpacity);

          vec3 col = mix(vec3(0.04, 0.05, 0.065), vec3(0.01, 0.014, 0.02), ink) + vec3(0.68, 0.76, 0.82) * eyes * 0.72;
          gl_FragColor = vec4(col, clamp(smokeAlpha + eyes * 0.45 * uOpacity, 0.0, 0.86));
        }
      `,
    });

    this.mesh = new THREE.Mesh(new THREE.PlaneGeometry(1.05, 1.95), this.material);
    this.mesh.name = 'corridor_smoke_ghost';
    this.mesh.visible = false;
    this.mesh.renderOrder = 4;
  }

  public triggerSpot(
    spot: HauntingSightSpot,
    electrical: ElectricalHorrorDirector,
    foley: RealFoleyAudioEngine
  ): void {
    spot.triggered = true;
    this.activeSpotId = spot.id;
    this.activeTimer = 2.0; // Exact 2.0s eerie smoke stay before dissipating
    this.mesh.position.copy(spot.pos);
    this.mesh.visible = true;
    // 5.0s erratic arc flicker -> 0.8s blackout -> snap back on!
    electrical.setStoryOverride('ARC_FLICKER_5S_BLACKOUT', 5.8);
    foley.playOneShot('metal_clang_1', { gain: 0.42 });
  }

  public update(params: {
    dt: number;
    elapsedSec: number;
    quest: StoryQuestManager;
    playerPos: THREE.Vector3;
    cameraForward: THREE.Vector3;
    electrical: ElectricalHorrorDirector;
    foley: RealFoleyAudioEngine;
  }): { vacuumAmbienceMult: number } {
    const dt = Math.min(Math.max(params.dt, 0.001), 0.05);
    this.material.uniforms.uTime.value = params.elapsedSec;

    // 1. Check 4 sight-line spots when none active
    if (this.activeTimer <= 0) {
      const curRank = ACT_RANK[params.quest.act];
      for (const spot of this.spots) {
        if (spot.triggered) continue;
        if (curRank < ACT_RANK[spot.minAct]) continue;
        if (spot.id === 'haunt_1_veg_aisle' && !params.quest.readNotices.has('notice_1_emergency')) continue;

        const dist = Math.hypot(spot.pos.x - params.playerPos.x, spot.pos.z - params.playerPos.z);
        if (dist >= 8.0 && dist <= 12.0) {
          this.dirScratch.subVectors(spot.pos, params.playerPos).setY(0).normalize();
          const dot = this.dirScratch.x * params.cameraForward.x + this.dirScratch.z * params.cameraForward.z;
          if (dot > 0.86) {
            this.triggerSpot(spot, params.electrical, params.foley);
            break;
          }
        }
      }
    }

    // 2. Animate active 2.0s ethereal smoke apparition facing player
    if (this.activeTimer > 0) {
      this.activeTimer = Math.max(0, this.activeTimer - dt);
      const t = 1.0 - this.activeTimer / 2.0; // 0 -> 1 over 2.0s
      const fadeIn = Math.min(1.0, t / 0.18);
      const fadeOut = Math.min(1.0, (1.0 - t) / 0.35);
      const opacity = fadeIn * fadeOut * 0.85;
      this.material.uniforms.uOpacity.value = opacity;
      this.mesh.visible = opacity > 0.01;
      // Gently drift upward & face camera on Y axis only
      this.mesh.lookAt(params.playerPos.x, this.mesh.position.y, params.playerPos.z);
      this.mesh.position.y += dt * 0.06;
      if (this.activeTimer <= 0) {
        this.activeSpotId = null;
        this.mesh.visible = false;
      }
      return { vacuumAmbienceMult: 0.70 }; // -30% storm ambience vacuum silence effect!
    }

    return { vacuumAmbienceMult: 1.0 };
  }

  public reset(): void {
    this.activeTimer = 0;
    this.activeSpotId = null;
    this.mesh.visible = false;
    this.material.uniforms.uOpacity.value = 0;
    for (const s of this.spots) s.triggered = false;
  }
}
