import * as THREE from 'three';
import type { MapInteractableConfig, MCPFreshMapData } from '../types/map';
import type { BVHCollisionWorld } from '../physics/BVHCollision';
import { createVolumetricConeMaterial } from '../shaders/VolumetricConeMaterial';

export interface PlayerControlCallbacks {
  onInteract: () => void;
  onToggleMap: () => void;
  onTogglePause: () => void;
  onToggleFlashlightChange: (on: boolean) => void;
  onZoomChange: (zooming: boolean) => void;
  onFootstep: () => void;
}

/**
 * Computes responsive vertical FOV to prevent tunnel vision and motion sickness
 * when holding a mobile phone vertically (Portrait-First).
 * Landscape (aspect >= 1): 68 deg
 * Portrait (aspect < 1): smoothly expands to 82-86 deg
 */
export function computeResponsiveBaseFov(width: number, height: number): number {
  const aspect = width / Math.max(height, 1);
  if (aspect >= 1.0) return 68;
  // At 390/844 (~0.462) -> ~85 deg; at 0.75 -> ~82 deg
  const t = THREE.MathUtils.clamp((0.85 - aspect) / 0.45, 0, 1);
  return THREE.MathUtils.lerp(82, 86, t);
}

/**
 * First-person player controller supporting:
 * - Portrait-First & Landscape Mobile Web: left-thumb virtual joystick (rim = auto brisk jog),
 *   right-half drag look with configurable sensitivity, zoom, 180° quick-turn.
 * - Full Desktop Web: WASD move, Shift sprint, Mouse/Arrow keys look, E/LMB interact,
 *   F flashlight, Q 180° quick-turn, Z/RMB zoom inspect, ESC/P pause menu.
 */
export class PlayerController {
  public readonly camera: THREE.PerspectiveCamera;
  public readonly flashlight: THREE.SpotLight;
  public readonly flashlightTarget = new THREE.Object3D();
  public readonly flashlightBounceLight: THREE.PointLight;
  public readonly flashlightBeamMesh: THREE.Mesh;
  public readonly footPosition = new THREE.Vector3();

  public yaw: number;
  public pitch = 0;
  public flashlightOn = true;
  public isPointerLocked = false;
  public activeInteractable: MapInteractableConfig | null = null;
  public isMoving = false;
  public stepCycle = 0;

  private readonly keys = new Set<string>();
  private readonly joyVec = { x: 0, y: 0 };
  private readonly collider: BVHCollisionWorld;
  private readonly mapData: MCPFreshMapData;
  private readonly canvas: HTMLCanvasElement;
  private readonly callbacks: PlayerControlCallbacks;
  private readonly beamMat: THREE.ShaderMaterial;

  private lookPointerId: number | null = null;
  private lastLookX = 0;
  private lastLookY = 0;
  private lastStepSin = 0;
  private controlsSuspended = true;
  private highQualityEffects = true;

  // Sensitivity, Dynamic FOV, Zoom & 180-degree Quick Turn
  private lookSensitivity = 1.0;
  private baseFov = 68;
  private currentFov = 68;
  private keyZoomHeld = false;
  private rmbZoomHeld = false;
  private touchZoomToggled = false;
  private quickTurnRemaining = 0;

  // Scratch vectors (zero hot-loop GC)
  private readonly forwardDir = new THREE.Vector3();
  private readonly rightDir = new THREE.Vector3();
  private readonly moveVec = new THREE.Vector3();
  private readonly camDir = new THREE.Vector3();
  private readonly toTarget = new THREE.Vector3();
  private readonly bounceRay = new THREE.Ray();
  private readonly bounceTargetPos = new THREE.Vector3();
  private readonly bounceHitNormal = new THREE.Vector3();
  private readonly beamQuat = new THREE.Quaternion();
  private readonly beamUpAxis = new THREE.Vector3(0, -1, 0);

  constructor(
    camera: THREE.PerspectiveCamera,
    scene: THREE.Scene,
    collider: BVHCollisionWorld,
    mapData: MCPFreshMapData,
    canvas: HTMLCanvasElement,
    callbacks: PlayerControlCallbacks,
    cookieTexture?: THREE.Texture
  ) {
    this.camera = camera;
    this.collider = collider;
    this.mapData = mapData;
    this.canvas = canvas;
    this.callbacks = callbacks;

    const sp = mapData.meta.player.spawn;
    this.footPosition.set(sp.x, 0, sp.z);
    this.yaw = mapData.meta.player.spawnYawRad;

    this.baseFov = computeResponsiveBaseFov(window.innerWidth, window.innerHeight);
    this.currentFov = this.baseFov;
    this.camera.fov = this.currentFov;
    this.camera.updateProjectionMatrix();

    // 1. Player handheld flashlight (Cree tactical LED with soft optical cookie + 1024x1024 real-time dynamic shadow!)
    this.flashlight = new THREE.SpotLight('#FFF6E6', 24.0, 22.0, Math.PI * 0.24, 0.62, 1.0);
    this.flashlight.castShadow = true;
    this.flashlight.shadow.mapSize.set(1024, 1024);
    this.flashlight.shadow.camera.near = 0.25;
    this.flashlight.shadow.camera.far = 24;
    this.flashlight.shadow.bias = -0.0005;
    this.flashlight.shadow.normalBias = 0.025;
    this.flashlight.shadow.radius = 2.5;
    if (cookieTexture) {
      this.flashlight.map = cookieTexture;
    }
    this.flashlight.target = this.flashlightTarget;
    scene.add(this.flashlight);
    scene.add(this.flashlightTarget);

    // 2. Real-time 1-Bounce Diffuse Wall Fill Light (strictly within <= 8 total dynamic lights budget!)
    this.flashlightBounceLight = new THREE.PointLight('#FFE8C8', 0, 8.2, 1.4);
    this.flashlightBounceLight.castShadow = false;
    scene.add(this.flashlightBounceLight);

    // 3. Ultra-subtle humid dust-mote volumetric flashlight beam cone
    const coneLen = 4.6;
    const coneGeo = new THREE.ConeGeometry(0.95, coneLen, 18, 1, true);
    // Shift apex to local (0,0,0) and open cone along -Y so quaternion aligns -Y -> camDir
    coneGeo.translate(0, -coneLen * 0.5, 0);
    this.beamMat = createVolumetricConeMaterial('#FFF2DA', 0.042, 2.25);
    this.flashlightBeamMesh = new THREE.Mesh(coneGeo, this.beamMat);
    this.flashlightBeamMesh.frustumCulled = false;
    this.flashlightBeamMesh.renderOrder = 12;
    scene.add(this.flashlightBeamMesh);

    this.bindEvents();
    this.syncCameraAndLight(0);
  }

  public setHighQualityEffects(enabled: boolean): void {
    this.highQualityEffects = enabled;
    this.flashlight.castShadow = enabled;
    if (!enabled) {
      this.flashlightBeamMesh.visible = false;
      this.flashlightBounceLight.intensity = 0;
    }
  }

  public updateViewportFov(width: number, height: number): void {
    this.baseFov = computeResponsiveBaseFov(width, height);
  }

  public getBaseFov(): number {
    return this.baseFov;
  }

  public setLookSensitivity(value: number): void {
    this.lookSensitivity = THREE.MathUtils.clamp(value, 0.4, 2.2);
  }

  public getLookSensitivity(): number {
    return this.lookSensitivity;
  }

  public isZooming(): boolean {
    return this.keyZoomHeld || this.rmbZoomHeld || this.touchZoomToggled;
  }

  public toggleTouchZoom(): boolean {
    this.touchZoomToggled = !this.touchZoomToggled;
    this.callbacks.onZoomChange(this.isZooming());
    return this.touchZoomToggled;
  }

  public triggerQuickTurn180(): void {
    if (this.controlsSuspended) return;
    if (Math.abs(this.quickTurnRemaining) < 0.05) {
      this.quickTurnRemaining = Math.PI;
    }
  }

  public setSuspended(suspended: boolean): void {
    this.controlsSuspended = suspended;
    this.keys.clear();
    this.joyVec.x = 0;
    this.joyVec.y = 0;
    this.lookPointerId = null;
    if (suspended) {
      this.keyZoomHeld = false;
      this.rmbZoomHeld = false;
      this.callbacks.onZoomChange(this.isZooming());
    }
  }

  public resetToSpawn(): void {
    const sp = this.mapData.meta.player.spawn;
    this.footPosition.set(sp.x, 0, sp.z);
    this.yaw = this.mapData.meta.player.spawnYawRad;
    this.pitch = 0;
    this.quickTurnRemaining = 0;
    this.touchZoomToggled = false;
    this.keyZoomHeld = false;
    this.rmbZoomHeld = false;
    this.syncCameraAndLight(0);
  }

  public setJoystickVector(x: number, y: number): void {
    this.joyVec.x = THREE.MathUtils.clamp(x, -1, 1);
    this.joyVec.y = THREE.MathUtils.clamp(y, -1, 1);
  }

  public toggleFlashlight(): boolean {
    this.flashlightOn = !this.flashlightOn;
    this.flashlight.visible = this.flashlightOn;
    if (!this.flashlightOn) {
      this.flashlightBeamMesh.visible = false;
      this.flashlightBounceLight.intensity = 0;
    }
    this.callbacks.onToggleFlashlightChange(this.flashlightOn);
    return this.flashlightOn;
  }

  public requestPointerLock(): void {
    if (this.canvas.requestPointerLock) {
      try {
        this.canvas.requestPointerLock();
      } catch {
        // Ignore on mobile browsers without pointer lock
      }
    }
  }

  public exitPointerLock(): void {
    if (document.pointerLockElement && document.exitPointerLock) {
      document.exitPointerLock();
    }
  }

  private bindEvents(): void {
    window.addEventListener('keydown', (e) => {
      // Allow ESC / P to toggle pause menu even when active or paused
      if (e.code === 'KeyP' || e.code === 'Escape') {
        if (!e.repeat) {
          this.callbacks.onTogglePause();
        }
        return;
      }

      if (this.controlsSuspended) return;
      const code = e.code;
      this.keys.add(code);

      if (e.repeat) return;

      if (code === 'KeyF') {
        this.toggleFlashlight();
      } else if (code === 'KeyE') {
        this.callbacks.onInteract();
      } else if (code === 'KeyM') {
        this.callbacks.onToggleMap();
      } else if (code === 'KeyQ') {
        this.triggerQuickTurn180();
      } else if (code === 'KeyZ') {
        this.keyZoomHeld = true;
        this.callbacks.onZoomChange(this.isZooming());
      }
    });

    window.addEventListener('keyup', (e) => {
      this.keys.delete(e.code);
      if (e.code === 'KeyZ') {
        this.keyZoomHeld = false;
        this.callbacks.onZoomChange(this.isZooming());
      }
    });

    window.addEventListener('blur', () => {
      this.keys.clear();
      this.joyVec.x = 0;
      this.joyVec.y = 0;
      this.keyZoomHeld = false;
      this.rmbZoomHeld = false;
    });

    document.addEventListener('pointerlockchange', () => {
      const wasLocked = this.isPointerLocked;
      this.isPointerLocked = document.pointerLockElement === this.canvas;
      if (wasLocked && !this.isPointerLocked && !this.controlsSuspended) {
        this.callbacks.onTogglePause();
      }
    });

    document.addEventListener('mousemove', (e) => {
      if (this.controlsSuspended || !this.isPointerLocked) return;
      const zoomDamp = this.isZooming() ? 0.55 : 1.0;
      const sens = 0.0022 * this.lookSensitivity * zoomDamp;
      this.yaw -= e.movementX * sens;
      this.pitch = THREE.MathUtils.clamp(this.pitch - e.movementY * sens, -1.22, 1.22);
    });

    // Prevent browser context menu on right-click zoom
    this.canvas.addEventListener('contextmenu', (e) => {
      e.preventDefault();
    });

    // Desktop LMB = PointerLock or Interact; RMB = Zoom Inspect
    this.canvas.addEventListener('mousedown', (e) => {
      if (this.controlsSuspended) return;
      if (e.button === 2) {
        this.rmbZoomHeld = true;
        this.callbacks.onZoomChange(this.isZooming());
        return;
      }
      if (e.button !== 0) return;
      if (this.isPointerLocked) {
        if (this.activeInteractable) this.callbacks.onInteract();
      } else if (window.matchMedia('(pointer: fine)').matches) {
        this.requestPointerLock();
      }
    });

    window.addEventListener('mouseup', (e) => {
      if (e.button === 2 && this.rmbZoomHeld) {
        this.rmbZoomHeld = false;
        this.callbacks.onZoomChange(this.isZooming());
      }
    });

    // Mobile / Tablet right-half drag look (multi-touch pointerId isolated, touch-action: none)
    this.canvas.addEventListener('pointerdown', (e) => {
      if (this.controlsSuspended || e.pointerType === 'mouse') return;
      if (e.clientX >= window.innerWidth * 0.4 && this.lookPointerId === null) {
        this.lookPointerId = e.pointerId;
        this.lastLookX = e.clientX;
        this.lastLookY = e.clientY;
        try {
          this.canvas.setPointerCapture(e.pointerId);
        } catch {
          // Ignore synthetic pointer events
        }
      }
    });

    this.canvas.addEventListener('pointermove', (e) => {
      if (this.controlsSuspended || e.pointerId !== this.lookPointerId) return;
      const dx = e.clientX - this.lastLookX;
      const dy = e.clientY - this.lastLookY;
      this.lastLookX = e.clientX;
      this.lastLookY = e.clientY;
      const zoomDamp = this.isZooming() ? 0.55 : 1.0;
      const touchSens = 0.0046 * this.lookSensitivity * zoomDamp;
      this.yaw -= dx * touchSens;
      this.pitch = THREE.MathUtils.clamp(this.pitch - dy * touchSens, -1.22, 1.22);
    });

    const releaseLook = (e: PointerEvent) => {
      if (e.pointerId === this.lookPointerId) {
        this.lookPointerId = null;
      }
    };
    this.canvas.addEventListener('pointerup', releaseLook);
    this.canvas.addEventListener('pointercancel', releaseLook);
  }

  public update(dt: number, elapsedSec: number): void {
    const clampedDt = Math.min(dt, 0.05);

    if (!this.controlsSuspended) {
      // 1. Smooth 180-degree Quick-Turn (0.24s crisp spin)
      if (this.quickTurnRemaining > 0.0001) {
        const turnStep = Math.min(this.quickTurnRemaining, clampedDt * (Math.PI / 0.24));
        this.yaw += turnStep;
        this.quickTurnRemaining -= turnStep;
      }

      // 2. Desktop Arrow Keys camera look (requested dual desktop binding)
      const arrowLookSpeed = 1.95 * this.lookSensitivity * (this.isZooming() ? 0.55 : 1.0);
      if (this.keys.has('ArrowLeft')) this.yaw += arrowLookSpeed * clampedDt;
      if (this.keys.has('ArrowRight')) this.yaw -= arrowLookSpeed * clampedDt;
      if (this.keys.has('ArrowUp')) {
        this.pitch = THREE.MathUtils.clamp(this.pitch + arrowLookSpeed * 0.72 * clampedDt, -1.22, 1.22);
      }
      if (this.keys.has('ArrowDown')) {
        this.pitch = THREE.MathUtils.clamp(this.pitch - arrowLookSpeed * 0.72 * clampedDt, -1.22, 1.22);
      }

      // 3. WASD movement + Mobile Virtual Joystick (pushing joystick to top rim auto-jogs!)
      let forward = 0;
      let right = 0;

      if (this.keys.has('KeyW')) forward += 1;
      if (this.keys.has('KeyS')) forward -= 1;
      if (this.keys.has('KeyD')) right += 1;
      if (this.keys.has('KeyA')) right -= 1;

      const joyMag = Math.hypot(this.joyVec.x, this.joyVec.y);
      forward += this.joyVec.y;
      right += this.joyVec.x;

      const mag = Math.hypot(forward, right);
      if (mag > 0.04) {
        const scale = mag > 1 ? 1 / mag : 1;
        forward *= scale;
        right *= scale;

        const joyAutoJog = this.joyVec.y >= 0.86 && joyMag >= 0.88;
        const sprint = this.keys.has('ShiftLeft') || this.keys.has('ShiftRight') || joyAutoJog;
        const speed = (sprint ? this.mapData.meta.player.sprintSpeed : this.mapData.meta.player.walkSpeed) * 0.70;

        this.forwardDir.set(-Math.sin(this.yaw), 0, -Math.cos(this.yaw));
        this.rightDir.set(Math.cos(this.yaw), 0, -Math.sin(this.yaw));

        this.moveVec
          .set(0, 0, 0)
          .addScaledVector(this.forwardDir, forward)
          .addScaledVector(this.rightDir, right)
          .multiplyScalar(speed * clampedDt);

        this.footPosition.add(this.moveVec);
        this.collider.resolveCapsule(this.footPosition, this.mapData.meta.player.radius, 1.75);

        this.isMoving = true;
        this.stepCycle += clampedDt * (sprint ? 11.2 : 8.0) * 0.70 * Math.min(1, mag);

        const curSin = Math.sin(this.stepCycle);
        if (this.lastStepSin >= -0.7 && curSin < -0.7) {
          this.callbacks.onFootstep();
        }
        this.lastStepSin = curSin;
      } else {
        this.isMoving = false;
      }
    } else {
      this.isMoving = false;
    }

    // 4. Smoothly interpolate camera FOV (Portrait dynamic FOV + Zoom Inspect)
    const targetFov = this.isZooming() ? Math.max(36, this.baseFov - 32) : this.baseFov;
    if (Math.abs(this.currentFov - targetFov) > 0.05) {
      this.currentFov = THREE.MathUtils.lerp(this.currentFov, targetFov, Math.min(1, clampedDt * 10));
      this.camera.fov = this.currentFov;
      this.camera.updateProjectionMatrix();
    }

    this.syncCameraAndLight(elapsedSec);
    this.updateInteractableTarget();
  }

  private syncCameraAndLight(elapsedSec: number): void {
    const baseEye = this.mapData.meta.player.eyeHeight;
    const bobY = this.isMoving
      ? Math.sin(this.stepCycle) * 0.036
      : Math.sin(elapsedSec * 1.45) * 0.008;
    const bobX = this.isMoving ? Math.cos(this.stepCycle * 0.5) * 0.016 : 0;

    this.camera.position.set(
      this.footPosition.x + Math.cos(this.yaw) * bobX,
      baseEye + bobY,
      this.footPosition.z - Math.sin(this.yaw) * bobX
    );

    this.camera.rotation.order = 'YXZ';
    this.camera.rotation.y = this.yaw;
    this.camera.rotation.x = this.pitch;

    this.camera.getWorldDirection(this.camDir);
    this.flashlight.position.set(
      this.camera.position.x + Math.cos(this.yaw) * 0.14,
      this.camera.position.y - 0.13,
      this.camera.position.z - Math.sin(this.yaw) * 0.14
    );
    this.flashlightTarget.position
      .copy(this.camera.position)
      .addScaledVector(this.camDir, 6.0);
    this.flashlightTarget.updateMatrixWorld();

    const activeBeam = this.flashlightOn && this.flashlight.visible && !this.controlsSuspended;
    this.flashlightBeamMesh.visible = activeBeam && this.highQualityEffects;
    if (this.flashlightBeamMesh.visible) {
      this.beamMat.uniforms.uTime.value = elapsedSec;
      this.flashlightBeamMesh.position.copy(this.flashlight.position);
      this.beamQuat.setFromUnitVectors(this.beamUpAxis, this.camDir);
      this.flashlightBeamMesh.quaternion.copy(this.beamQuat);
    }

    // Real-time 1-Bounce Wall Diffuse Fill via fast three-mesh-bvh raycast (< 0.02 ms)
    if (activeBeam && this.highQualityEffects) {
      this.bounceRay.origin.copy(this.camera.position);
      this.bounceRay.direction.copy(this.camDir);
      const hit = this.collider.bvh.raycastFirst(this.bounceRay, THREE.DoubleSide, 0.2, 9.2);
      if (hit && hit.distance < 9.2) {
        if (hit.face) {
          this.bounceHitNormal.copy(hit.face.normal);
          if (this.bounceHitNormal.dot(this.camDir) > 0) this.bounceHitNormal.negate();
        } else {
          this.bounceHitNormal.copy(this.camDir).negate();
        }
        this.bounceTargetPos.copy(hit.point).addScaledVector(this.bounceHitNormal, 0.36);
        this.flashlightBounceLight.position.lerp(this.bounceTargetPos, 0.35);

        // Subtle indirect bounce color tint from hit micro-zone surfaces
        if (hit.point.x < 12 && hit.point.z >= 8 && hit.point.z < 16) {
          this.flashlightBounceLight.color.set('#FFD2CC'); // warm terracotta/butcher bounce
        } else if (hit.point.z >= 16) {
          this.flashlightBounceLight.color.set('#D6EBE6'); // cool plant-room steel/concrete bounce
        } else if (hit.point.x >= 24 && hit.point.z >= 10) {
          this.flashlightBounceLight.color.set('#FFE0B8'); // warm roast-wood bounce
        } else {
          this.flashlightBounceLight.color.set('#FFF0DC');
        }

        const bounceStrength = THREE.MathUtils.smoothstep(9.2 - hit.distance, 0.0, 7.6) * 2.85;
        this.flashlightBounceLight.intensity = THREE.MathUtils.lerp(
          this.flashlightBounceLight.intensity,
          bounceStrength,
          0.28
        );
      } else {
        this.flashlightBounceLight.intensity *= 0.82;
      }
    } else {
      this.flashlightBounceLight.intensity = 0;
    }
  }

  private updateInteractableTarget(): void {
    this.camera.getWorldDirection(this.camDir);
    let best: MapInteractableConfig | null = null;
    let bestScore = -Infinity;

    for (const item of this.mapData.interactables) {
      this.toTarget.set(
        item.position.x - this.camera.position.x,
        item.position.y - this.camera.position.y,
        item.position.z - this.camera.position.z
      );
      const dist = this.toTarget.length();
      if (dist > item.radius) continue;

      this.toTarget.divideScalar(Math.max(dist, 0.001));
      const dot = this.camDir.dot(this.toTarget);
      if (dot < 0.72) continue;

      const score = dot * 2.0 - dist * 0.35;
      if (score > bestScore) {
        bestScore = score;
        best = item;
      }
    }

    this.activeInteractable = best;
  }
}
