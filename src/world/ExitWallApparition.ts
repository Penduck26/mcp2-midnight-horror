import * as THREE from 'three';

/**
 * Zone 6 EXIT Left-Wall 2D Female Ghost Seepage Apparition (`ExitWallApparition`):
 * - Uses `public/assets/textures/exit_wall_shadow.webp` (charcoal wet-hair & damp seepage silhouette on pure white).
 * - Flushed strictly against the solid concrete/brick wall immediately to the LEFT of the Zone 6 EXIT double fire doors
 *   (`x = 0.008m` offset from the `x = 0` solid perimeter wall, `z = 22.85`, height `1.90m` x width `0.85m`,
 *   bottom anchored at `y = 0.15m` merging seamlessly into the 65cm capillary dark seepage band!).
 * - Custom GLSL Wall-Seepage Fusion Shader with `polygonOffset: true` (-2, -2):
 *   - Pure white pixels -> 100% transparent;
 *   - Charcoal ink -> darkens underlying brick wall (preserving wall depth & zero floating cardboard look);
 *   - Faint hollow pale eyes gently catch flashlight / red-green flicker;
 *   - Slow vertical damp-seepage UV drip motion.
 * - Psychological Reveal Timeline:
 *   - Act 1–4: completely invisible (`visible = false`, `opacity = 0`);
 *   - Act 5 (`mainLeverPulled`): faint damp black mold outline (`0.22`);
 *   - Player within `< 4.5m` AND (flashlight sweeps left wall OR corridor light twitches): surges to `0.88` + triggers flashlight micro-twitch;
 *   - Player within `< 1.6m` (reaching EXIT door): dissolves back into a faint damp wall stain (`0.14`)!
 */
export class ExitWallApparition {
  public readonly mesh: THREE.Mesh;
  public readonly material: THREE.ShaderMaterial;
  public readonly wallGapMeters = 0.008;
  public readonly panelHeight = 1.90;
  public readonly panelWidth = 0.85;
  public readonly wallPosition = new THREE.Vector3(0.008, 0.15 + 1.90 / 2, 22.85);

  public currentOpacity = 0;
  public hasTriggeredSurge = false;
  public isLookingAtApparition = false;

  private dissolvedAtDoor = false;
  private readonly dirToWall = new THREE.Vector3();

  constructor() {
    const loader = new THREE.TextureLoader();
    let tex: THREE.Texture | null = null;
    if (typeof Image !== 'undefined') {
      tex = loader.load('./assets/textures/exit_wall_shadow.webp');
      tex.colorSpace = THREE.SRGBColorSpace;
      tex.minFilter = THREE.LinearMipmapLinearFilter;
      tex.magFilter = THREE.LinearFilter;
    }

    const geo = new THREE.PlaneGeometry(this.panelWidth, this.panelHeight, 1, 1);

    this.material = new THREE.ShaderMaterial({
      transparent: true,
      depthWrite: false,
      polygonOffset: true,
      polygonOffsetFactor: -2,
      polygonOffsetUnits: -2,
      side: THREE.FrontSide,
      uniforms: {
        uMap: { value: tex },
        uHasMap: { value: tex ? 1.0 : 0.0 },
        uOpacity: { value: 0.0 },
        uTime: { value: 0.0 },
        uFlashlightHit: { value: 0.0 },
        uTint: { value: new THREE.Color('#090B0E') },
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
        uniform float uFlashlightHit;
        uniform vec3 uTint;
        varying vec2 vUv;

        void main() {
          if (uOpacity <= 0.004) discard;

          // Ultra-slow vertical damp seepage UV drift on lower half
          float lowerMask = smoothstep(0.55, 0.0, vUv.y);
          float drip = sin(vUv.x * 26.0 + uTime * 0.45) * 0.0045 * lowerMask;
          vec2 uv = vec2(vUv.x, clamp(vUv.y + drip - mod(uTime * 0.006, 0.04) * lowerMask, 0.002, 0.998));

          float luma = 1.0;
          if (uHasMap > 0.5) {
            vec3 texel = texture2D(uMap, uv).rgb;
            luma = dot(texel, vec3(0.299, 0.587, 0.114));
          } else {
            float d = length((uv - vec2(0.5, 0.62)) * vec2(2.2, 1.1));
            luma = smoothstep(0.15, 0.65, d);
          }

          // Pure white background -> 100% transparent; charcoal ink -> deep wall seepage darkness
          float inkMask = smoothstep(0.92, 0.22, luma);

          // Soft rectangular edge feathering so zero hard plane borders EVER show
          float edgeX = smoothstep(0.0, 0.10, vUv.x) * smoothstep(1.0, 0.90, vUv.x);
          float edgeY = smoothstep(0.0, 0.08, vUv.y) * smoothstep(1.0, 0.92, vUv.y);
          float alpha = inkMask * edgeX * edgeY * uOpacity;

          // Subtle hollow pale eye glint strictly inside upper face region when flashlight/flicker hits
          float leftEye = exp(-dot((vUv - vec2(0.435, 0.742)) * vec2(18.0, 28.0), (vUv - vec2(0.435, 0.742)) * vec2(18.0, 28.0)));
          float rightEye = exp(-dot((vUv - vec2(0.565, 0.742)) * vec2(18.0, 28.0), (vUv - vec2(0.565, 0.742)) * vec2(18.0, 28.0)));
          float eyeMask = clamp(leftEye + rightEye, 0.0, 1.0) * smoothstep(0.35, 0.85, uOpacity);
          vec3 eyeGlow = vec3(0.66, 0.74, 0.78) * eyeMask * (0.28 + 0.52 * uFlashlightHit);

          vec3 col = mix(uTint, vec3(0.02, 0.025, 0.03), inkMask) + eyeGlow;
          gl_FragColor = vec4(col, clamp(alpha + eyeMask * 0.35 * uOpacity, 0.0, 0.94));
        }
      `,
    });

    this.mesh = new THREE.Mesh(geo, this.material);
    this.mesh.name = 'exit_wall_ghost_apparition';
    // Flush against the solid west perimeter wall (x = 0) facing +X into Zone 6 EXIT corridor
    this.mesh.position.copy(this.wallPosition);
    this.mesh.rotation.y = Math.PI / 2;
    this.mesh.visible = false;
    this.mesh.renderOrder = 3;
  }

  public update(params: {
    dt: number;
    elapsedSec: number;
    unlockedAct5: boolean;
    playerPos: THREE.Vector3;
    cameraForward: THREE.Vector3;
    flashlightOn: boolean;
    corridorFlickering: boolean;
  }): { justSurged: boolean; shouldTwitchFlashlight: boolean } {
    const { dt, elapsedSec, unlockedAct5, playerPos, cameraForward, flashlightOn, corridorFlickering } = params;
    this.material.uniforms.uTime.value = elapsedSec;

    if (!unlockedAct5) {
      this.currentOpacity = 0;
      this.mesh.visible = false;
      this.material.uniforms.uOpacity.value = 0;
      this.isLookingAtApparition = false;
      return { justSurged: false, shouldTwitchFlashlight: false };
    }

    this.mesh.visible = true;
    const dist = Math.hypot(playerPos.x - this.wallPosition.x, playerPos.z - this.wallPosition.z);

    this.dirToWall.subVectors(this.wallPosition, playerPos).setY(0).normalize();
    const lookDot = this.dirToWall.x * cameraForward.x + this.dirToWall.z * cameraForward.z;
    const sweptByFlashlight = flashlightOn && dist < 9.5 && lookDot > 0.35;
    this.isLookingAtApparition = dist < 9.5 && lookDot > 0.45;

    let targetOpacity = 0.34; // Visible damp charcoal silhouette as soon as Act 5 unlocked
    let justSurged = false;
    let shouldTwitchFlashlight = false;

    if (dist < 1.1) {
      // Dissolves back into a faint damp wall stain right before pushing the EXIT doors
      this.dissolvedAtDoor = true;
      targetOpacity = 0.14;
    } else if (!this.dissolvedAtDoor && dist < 9.5) {
      // 100% guaranteed high-visibility reveal in EXIT corridor (no dead-center flashlight gate!)
      targetOpacity = sweptByFlashlight || corridorFlickering ? 0.92 : 0.78;
      shouldTwitchFlashlight = sweptByFlashlight && dist < 5.5;
      if (!this.hasTriggeredSurge && dist < 7.5) {
        this.hasTriggeredSurge = true;
        justSurged = true;
      }
    }

    const speed = targetOpacity > this.currentOpacity ? 4.8 : 2.6;
    this.currentOpacity = THREE.MathUtils.lerp(this.currentOpacity, targetOpacity, Math.min(1, dt * speed));
    this.material.uniforms.uOpacity.value = this.currentOpacity;
    this.material.uniforms.uFlashlightHit.value = sweptByFlashlight ? 1.0 : 0.45;

    return { justSurged, shouldTwitchFlashlight };
  }

  public reset(): void {
    this.currentOpacity = 0;
    this.hasTriggeredSurge = false;
    this.dissolvedAtDoor = false;
    this.isLookingAtApparition = false;
    this.mesh.visible = false;
    this.material.uniforms.uOpacity.value = 0;
  }
}
