import * as THREE from 'three';
import type { ProceduralHorrorAudio } from '../audio/ProceduralHorrorAudio';

export type BallastState = 'STEADY' | 'MICRO_DIP' | 'ARC_STROBE' | 'RANDOM_OFF' | 'IGNITION_FLUTTER';

interface BallastChannel {
  id: string;
  state: BallastState;
  timer: number;
  brightness: number;
  seed: number;
}

interface LeakPoint {
  x: number;
  z: number;
  y: number;
  vy: number;
  ceilingY: number;
  rippleAge: number;
  rippleActive: boolean;
  delay: number;
}

/**
 * Living Wet-Market Physical & Atmospheric Phenomena Engine (`LivingMarketPhenomena`):
 * 1. Real-time GLSL CRT/CCTV Static Snow + Horizontal Sync Tear + 01:44:26 REC Overlay Shader
 * 2. Aging Fluorescent / Green Cage-Lamp Ballast State Machine (STEADY -> MICRO_DIP -> ARC_STROBE -> RANDOM_OFF -> IGNITION_FLUTTER)
 * 3. 16-Point Gravity-Accelerated Ceiling Water Drips (g = 9.81) + Expanding Puddle Ripples + 3D Drip Echo
 * 4. Slow Viscous Dark-Crimson Butcher / Drain Seepage UV-Flow Shader (`roughness: 0.04`, `#2A0404`)
 * 5. Cold-Room Floor-Hugging Chilled Vapor Mist (automatically simplified in Power-Saving Mode)
 */
export class LivingMarketPhenomena {
  public readonly root = new THREE.Group();
  public readonly cctvMaterial: THREE.ShaderMaterial;
  public readonly leakPoints: LeakPoint[] = [];
  public readonly ballastChannels: BallastChannel[] = [];

  private readonly dropInst: THREE.InstancedMesh;
  private readonly rippleInst: THREE.InstancedMesh;
  private readonly coldMistMesh: THREE.Mesh;
  private readonly seepageUniforms: { uTime: { value: number } };
  private readonly cctvUniforms: {
    uTime: { value: number };
    uGlitchBurst: { value: number };
  };
  private readonly dummy = new THREE.Object3D();
  private highQuality = true;
  private glitchTimer = 5.5;
  private glitchDuration = 0;

  constructor() {
    this.root.name = 'LivingMarketPhenomena';

    // -------------------------------------------------------------------------
    // 1. REAL-TIME GLSL CRT/CCTV STATIC SNOW + HORIZONTAL TEAR + REC OVERLAY
    // -------------------------------------------------------------------------
    this.cctvUniforms = {
      uTime: { value: 0 },
      uGlitchBurst: { value: 0 },
    };
    this.cctvMaterial = new THREE.ShaderMaterial({
      uniforms: {
        uTime: this.cctvUniforms.uTime,
        uGlitchBurst: this.cctvUniforms.uGlitchBurst,
      },
      vertexShader: /* glsl */ `
        varying vec2 vUv;
        void main() {
          vUv = uv;
          gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
        }
      `,
      fragmentShader: /* glsl */ `
        uniform float uTime;
        uniform float uGlitchBurst;
        varying vec2 vUv;

        float hash12(vec2 p) {
          vec3 p3 = fract(vec3(p.xyx) * 0.1031);
          p3 += dot(p3, p3.yzx + 33.33);
          return fract((p3.x + p3.y) * p3.z);
        }

        void main() {
          vec2 uv = vUv;
          // Rolling horizontal sync tear band
          float tearPos = fract(uTime * 0.22);
          float tearMask = smoothstep(0.06, 0.0, abs(uv.y - tearPos));
          uv.x += tearMask * sin(uTime * 42.0) * (0.018 + uGlitchBurst * 0.065);

          // High-frequency analog CCTV snow noise
          float snow = hash12(floor(uv * vec2(180.0, 120.0)) + floor(uTime * 28.0));
          float scanline = 0.86 + 0.14 * sin(uv.y * 240.0);

          // Dim cold-blue monochrome security corridor base + subtle vignette
          vec2 cen = uv - 0.5;
          float vig = clamp(1.0 - dot(cen, cen) * 1.45, 0.25, 1.0);
          vec3 baseBlue = vec3(0.08, 0.22, 0.42) * (0.55 + 0.45 * snow);
          vec3 burstSnow = vec3(0.55, 0.65, 0.78) * snow;
          vec3 col = mix(baseBlue, burstSnow, clamp(0.28 + uGlitchBurst * 0.72, 0.0, 1.0));
          col *= scanline * vig;

          // Blinking REC red dot in upper-left corner
          float recBlink = step(0.45, fract(uTime * 1.0));
          float recDot = smoothstep(0.028, 0.015, length((uv - vec2(0.08, 0.88)) * vec2(1.6, 1.0)));
          col = mix(col, vec3(0.95, 0.12, 0.10), recDot * recBlink);

          gl_FragColor = vec4(col, 1.0);
        }
      `,
    });

    // -------------------------------------------------------------------------
    // 2. AGING BALLAST FLUORESCENT / GREEN CAGE-LAMP STATE MACHINES (4 CHANNELS)
    // -------------------------------------------------------------------------
    const channelIds = ['zone6_green_cage', 'zone3_cooked_5panel', 'zone2_corridor_tube', 'zone5_alley_tube'];
    channelIds.forEach((id, idx) => {
      this.ballastChannels.push({
        id,
        state: 'STEADY',
        timer: 2.5 + idx * 1.9,
        brightness: 1.0,
        seed: (idx + 1) * 13.7,
      });
    });

    // -------------------------------------------------------------------------
    // 3. 16-POINT GRAVITY-ACCELERATED CEILING DRIPS + EXPANDING PUDDLE RIPPLES
    // -------------------------------------------------------------------------
    const dripCoords: Array<[number, number]> = [
      [29.2, 5.2], [26.8, 7.6], [22.4, 9.4], [19.0, 9.6],
      [16.8, 11.0], [14.2, 9.2], [24.8, 12.2], [24.6, 14.4],
      [12.2, 12.4], [11.8, 14.2], [6.4, 11.2], [7.9, 6.8],
      [7.8, 4.8], [13.0, 17.6], [10.4, 20.4], [4.2, 20.8],
    ];
    dripCoords.forEach(([x, z], i) => {
      this.leakPoints.push({
        x,
        z,
        y: 3.1,
        vy: 0,
        ceilingY: 3.15,
        rippleAge: 1.0,
        rippleActive: false,
        delay: (i * 0.47) % 3.2,
      });
    });

    const dropGeo = new THREE.CylinderGeometry(0.005, 0.009, 0.075, 6);
    const dropMat = new THREE.MeshBasicMaterial({
      color: '#B8D4E8',
      transparent: true,
      opacity: 0.72,
    });
    this.dropInst = new THREE.InstancedMesh(dropGeo, dropMat, this.leakPoints.length);
    this.dropInst.name = 'living_ceiling_drips';
    this.root.add(this.dropInst);

    const rippleGeo = new THREE.RingGeometry(0.04, 0.075, 16);
    rippleGeo.rotateX(-Math.PI / 2);
    const rippleMat = new THREE.MeshBasicMaterial({
      color: '#9EC2DA',
      transparent: true,
      opacity: 0.36,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
    });
    this.rippleInst = new THREE.InstancedMesh(rippleGeo, rippleMat, this.leakPoints.length);
    this.rippleInst.name = 'living_puddle_ripples';
    this.root.add(this.rippleInst);

    // -------------------------------------------------------------------------
    // 4. SLOW VISCOUS DARK-CRIMSON / DRAIN SEEPAGE FLOW SHADER (Butcher & Cold-Room)
    // -------------------------------------------------------------------------
    this.seepageUniforms = { uTime: { value: 0 } };
    const seepMat = new THREE.ShaderMaterial({
      transparent: true,
      depthWrite: false,
      uniforms: {
        uTime: this.seepageUniforms.uTime,
      },
      vertexShader: /* glsl */ `
        varying vec2 vUv;
        void main() {
          vUv = uv;
          gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
        }
      `,
      fragmentShader: /* glsl */ `
        uniform float uTime;
        varying vec2 vUv;
        void main() {
          vec2 p = vUv - 0.5;
          float r = length(p);
          float flow = sin(vUv.y * 12.0 - uTime * 0.45) * 0.08 + cos(vUv.x * 9.0 + uTime * 0.25) * 0.06;
          float mask = smoothstep(0.48, 0.16, r + flow);
          float spec = pow(clamp(1.0 - r * 1.8, 0.0, 1.0), 3.0) * 0.22;
          vec3 col = vec3(0.165, 0.015, 0.015) + vec3(0.32, 0.06, 0.06) * spec;
          gl_FragColor = vec4(col, mask * 0.68);
        }
      `,
    });
    const seepSpots: Array<[number, number, number]> = [
      [11.8, 12.4, 1.15], // Zone 4 Butcher drain runoff
      [11.9, 13.9, 1.05], // Zone 4 Butcher chopping block floor
      [6.2, 10.6, 0.95],  // Zone 4 Fish meltwater drain
    ];
    seepSpots.forEach(([sx, sz, sc], idx) => {
      const g = new THREE.PlaneGeometry(sc, sc);
      g.rotateX(-Math.PI / 2);
      const m = new THREE.Mesh(g, seepMat);
      m.name = `living_viscous_seep_${idx}`;
      m.position.set(sx, 0.006, sz);
      this.root.add(m);
    });

    // -------------------------------------------------------------------------
    // 5. COLD-ROOM FLOOR-HUGGING CHILLED VAPOR MIST (明富凍肉 door base)
    // -------------------------------------------------------------------------
    const mistGeo = new THREE.PlaneGeometry(3.2, 2.2);
    mistGeo.rotateX(-Math.PI / 2);
    const mistMat = new THREE.MeshBasicMaterial({
      color: '#B8D4EA',
      transparent: true,
      opacity: 0.075,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
    });
    this.coldMistMesh = new THREE.Mesh(mistGeo, mistMat);
    this.coldMistMesh.name = 'living_coldroom_mist';
    this.coldMistMesh.position.set(18.6, 0.09, 9.6);
    this.root.add(this.coldMistMesh);
  }

  public setHighQuality(enabled: boolean): void {
    this.highQuality = enabled;
    this.coldMistMesh.visible = enabled;
    this.rippleInst.visible = enabled;
  }

  /** Returns current ballast brightness multiplier [0.0..1.0] for a named channel. */
  public getBallastBrightness(channelId: string): number {
    const ch = this.ballastChannels.find((c) => c.id === channelId);
    return ch ? ch.brightness : 1.0;
  }

  public update(
    dt: number,
    elapsedSec: number,
    playerPos?: THREE.Vector3,
    audio?: ProceduralHorrorAudio
  ): void {
    const safeDt = Math.min(Math.max(dt, 0.001), 0.05);

    // 1. Update CCTV snow + periodic 0.25-0.6s static burst every 6-12s
    this.cctvUniforms.uTime.value = elapsedSec;
    this.glitchTimer -= safeDt;
    if (this.glitchTimer <= 0) {
      this.glitchDuration = 0.28 + ((Math.sin(elapsedSec * 7.3) + 1) * 0.16);
      this.glitchTimer = 6.5 + ((Math.cos(elapsedSec * 3.1) + 1) * 2.8);
    }
    if (this.glitchDuration > 0) {
      this.glitchDuration -= safeDt;
      this.cctvUniforms.uGlitchBurst.value = 1.0;
    } else {
      this.cctvUniforms.uGlitchBurst.value = Math.max(0, this.cctvUniforms.uGlitchBurst.value - safeDt * 5.0);
    }

    // 2. Step Aging Ballast State Machine (STEADY -> MICRO_DIP -> ARC_STROBE -> RANDOM_OFF -> IGNITION_FLUTTER)
    for (const ch of this.ballastChannels) {
      ch.timer -= safeDt;
      if (ch.timer <= 0) {
        const r = Math.abs(Math.sin(elapsedSec * 11.3 + ch.seed));
        if (ch.state === 'STEADY') {
          ch.state = r < 0.45 ? 'MICRO_DIP' : 'ARC_STROBE';
          ch.timer = ch.state === 'MICRO_DIP' ? 0.35 : 0.65;
        } else if (ch.state === 'MICRO_DIP') {
          ch.state = 'STEADY';
          ch.timer = 2.8 + r * 4.5;
        } else if (ch.state === 'ARC_STROBE') {
          ch.state = r < 0.6 ? 'RANDOM_OFF' : 'STEADY';
          ch.timer = ch.state === 'RANDOM_OFF' ? 1.5 + r * 2.4 : 3.2 + r * 3.0;
        } else if (ch.state === 'RANDOM_OFF') {
          ch.state = 'IGNITION_FLUTTER';
          ch.timer = 0.75;
        } else {
          ch.state = 'STEADY';
          ch.timer = 4.0 + r * 5.0;
        }
      }

      if (ch.state === 'STEADY') {
        ch.brightness = 0.96 + Math.sin(elapsedSec * 50.0 + ch.seed) * 0.03;
      } else if (ch.state === 'MICRO_DIP') {
        ch.brightness = 0.42 + Math.sin(elapsedSec * 38.0) * 0.12;
      } else if (ch.state === 'ARC_STROBE') {
        ch.brightness = Math.sin(elapsedSec * 64.0 + ch.seed) > 0.15 ? 1.0 : 0.12;
      } else if (ch.state === 'RANDOM_OFF') {
        ch.brightness = 0.04;
      } else {
        // IGNITION_FLUTTER
        ch.brightness = Math.sin(elapsedSec * 45.0 + ch.seed) > -0.1 ? 0.82 : 0.18;
      }
    }

    // 3. Step 16 Gravity-Accelerated Ceiling Water Drips + Puddle Ripples
    for (let i = 0; i < this.leakPoints.length; i++) {
      const lp = this.leakPoints[i];
      if (lp.delay > 0) {
        lp.delay -= safeDt;
        this.dummy.position.set(lp.x, -10, lp.z);
        this.dummy.scale.set(0.001, 0.001, 0.001);
      } else {
        lp.vy += 9.81 * safeDt;
        lp.y -= lp.vy * safeDt;
        if (lp.y <= 0.02) {
          lp.y = lp.ceilingY;
          lp.vy = 0;
          lp.delay = 1.4 + ((i * 0.73 + elapsedSec * 0.37) % 2.6);
          lp.rippleActive = true;
          lp.rippleAge = 0;
          if (playerPos && audio && Math.hypot(lp.x - playerPos.x, lp.z - playerPos.z) < 9.5) {
            audio.playWaterDrip(new THREE.Vector3(lp.x, 0.02, lp.z), playerPos);
          }
        }
        this.dummy.position.set(lp.x, lp.y, lp.z);
        this.dummy.scale.set(1, 1 + lp.vy * 0.12, 1);
      }
      this.dummy.rotation.set(0, 0, 0);
      this.dummy.updateMatrix();
      this.dropInst.setMatrixAt(i, this.dummy.matrix);

      if (this.highQuality && lp.rippleActive) {
        lp.rippleAge += safeDt * 1.45;
        if (lp.rippleAge >= 1.0) {
          lp.rippleActive = false;
          this.dummy.position.set(lp.x, -10, lp.z);
          this.dummy.scale.set(0.001, 0.001, 0.001);
        } else {
          const rad = 0.6 + lp.rippleAge * 3.8;
          this.dummy.position.set(lp.x, 0.008, lp.z);
          this.dummy.scale.set(rad, 1, rad);
        }
      } else {
        this.dummy.position.set(lp.x, -10, lp.z);
        this.dummy.scale.set(0.001, 0.001, 0.001);
      }
      this.dummy.updateMatrix();
      this.rippleInst.setMatrixAt(i, this.dummy.matrix);
    }
    this.dropInst.instanceMatrix.needsUpdate = true;
    if (this.highQuality) {
      this.rippleInst.instanceMatrix.needsUpdate = true;
    }

    // 4. Slow Viscous Seepage & Cold-Room Chilled Mist Drift
    this.seepageUniforms.uTime.value = elapsedSec;
    if (this.highQuality) {
      this.coldMistMesh.position.x = 18.6 + Math.sin(elapsedSec * 0.35) * 0.25;
      this.coldMistMesh.position.z = 9.6 + Math.cos(elapsedSec * 0.28) * 0.20;
    }
  }
}
