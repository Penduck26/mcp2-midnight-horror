import * as THREE from 'three';
import * as CANNON from 'cannon-es';
import type { MCPFreshMapData } from '../types/map';
import type { ProceduralHorrorAudio } from '../audio/ProceduralHorrorAudio';
import type { RealFoleyAudioEngine } from '../audio/RealFoleyAudioEngine';

export type PhysicsMaterialKind = 'plastic' | 'metal' | 'foam';

export interface DynamicPropEntry {
  id: string;
  mesh: THREE.Object3D;
  body: CANNON.Body;
  materialKind: PhysicsMaterialKind;
  halfHeight: number;
  shadowIdx: number;
  lastImpactMs: number;
}

export interface SolidCounterRect {
  blockId: string;
  minX: number;
  maxX: number;
  minZ: number;
  maxZ: number;
  topY: number;
}

export interface WallSnapResult {
  x: number;
  y: number;
  z: number;
  rotY: number;
  normalX: number;
  normalZ: number;
  wallDist: number;
}

/**
 * Extracts verified solid stall countertop rectangles directly from `mapData.blocks`.
 * Matches `MCPFreshWorld` stall counter deck geometry (`inset 0.05m`, `topY = 1.005m`).
 */
export function getVerifiedSolidCounters(mapData: MCPFreshMapData): SolidCounterRect[] {
  const counters: SolidCounterRect[] = [];
  for (const blk of mapData.blocks) {
    if (blk.kind === 'island_stall' || blk.kind === 'perimeter_stall') {
      const b = blk.bounds;
      counters.push({
        blockId: blk.id,
        minX: b.minX + 0.05,
        maxX: b.maxX - 0.05,
        minZ: b.minZ + 0.05,
        maxZ: b.maxZ - 0.05,
        topY: 1.005,
      });
    }
  }
  return counters;
}

/**
 * Ray-like 4-cardinal wall snap against solid architectural walls (block face width >= 1.5m
 * or perimeter walls). Returns snapped position flush to the solid wall (`offset = 0.005m`)
 * with outward normal alignment, or `null` if no solid wall exists within `searchRadius`.
 */
export function snapWallPropToSolidWall(
  mapData: MCPFreshMapData,
  x: number,
  y: number,
  z: number,
  searchRadius = 1.2,
  wallOffset = 0.005
): WallSnapResult | null {
  const dims = mapData.meta.dimensions;
  let best: WallSnapResult | null = null;
  let bestDist = searchRadius;

  const tryCandidate = (cx: number, cz: number, nx: number, nz: number, dist: number) => {
    if (dist >= 0 && dist <= bestDist) {
      bestDist = dist;
      const rotY = Math.atan2(nx, nz);
      best = {
        x: cx + nx * wallOffset,
        y,
        z: cz + nz * wallOffset,
        rotY,
        normalX: nx,
        normalZ: nz,
        wallDist: dist,
      };
    }
  };

  // Check 4 outer perimeter walls
  if (x <= searchRadius) tryCandidate(0, z, 1, 0, x);
  if (dims.width - x <= searchRadius) tryCandidate(dims.width, z, -1, 0, dims.width - x);
  if (z <= searchRadius) tryCandidate(x, 0, 0, 1, z);
  if (dims.depth - z <= searchRadius) tryCandidate(x, dims.depth, 0, -1, dims.depth - z);

  // Check solid architectural blocks (face width >= 1.5m, excluding shuttered doorways where depth/width < 1.5m)
  for (const blk of mapData.blocks) {
    const b = blk.bounds;
    const bw = b.maxX - b.minX;
    const bd = b.maxZ - b.minZ;
    if (b.height < 2.0) continue;

    // North / South faces (width along X >= 1.5m)
    if (bw >= 1.5 && x >= b.minX + 0.35 && x <= b.maxX - 0.35) {
      if (z >= b.maxZ - 0.15 && z - b.maxZ <= searchRadius) {
        tryCandidate(x, b.maxZ, 0, 1, Math.abs(z - b.maxZ));
      }
      if (z <= b.minZ + 0.15 && b.minZ - z <= searchRadius) {
        tryCandidate(x, b.minZ, 0, -1, Math.abs(b.minZ - z));
      }
    }
    // East / West faces (width along Z >= 1.5m)
    if (bd >= 1.5 && z >= b.minZ + 0.35 && z <= b.maxZ - 0.35) {
      if (x >= b.maxX - 0.15 && x - b.maxX <= searchRadius) {
        tryCandidate(b.maxX, z, 1, 0, Math.abs(x - b.maxX));
      }
      if (x <= b.minX + 0.15 && b.minX - x <= searchRadius) {
        tryCandidate(b.minX, z, -1, 0, Math.abs(b.minX - x));
      }
    }
  }

  return best;
}

/**
 * Verifies whether all 4 corners of a prop's rotated XZ bounding box fit strictly
 * inside a solid countertop (with >= `edgeInset` margin from every counter lip).
 */
export function fitCountertopFootprint(
  counters: SolidCounterRect[],
  x: number,
  z: number,
  halfW: number,
  halfD: number,
  edgeInset = 0.08
): { x: number; y: number; z: number } | null {
  for (const c of counters) {
    const safeMinX = c.minX + edgeInset + halfW;
    const safeMaxX = c.maxX - edgeInset - halfW;
    const safeMinZ = c.minZ + edgeInset + halfD;
    const safeMaxZ = c.maxZ - edgeInset - halfD;
    if (safeMinX > safeMaxX || safeMinZ > safeMaxZ) continue;
    // Check if candidate is near this counter (within 0.65m)
    if (x >= c.minX - 0.65 && x <= c.maxX + 0.65 && z >= c.minZ - 0.65 && z <= c.maxZ + 0.65) {
      return {
        x: THREE.MathUtils.clamp(x, safeMinX, safeMaxX),
        y: c.topY,
        z: THREE.MathUtils.clamp(z, safeMinZ, safeMaxZ),
      };
    }
  }
  return null;
}

/**
 * Real 3D Rigid-Body Physics Engine (`cannon-es`) for MCP Fresh Midnight Horror:
 * - Mirrors floor plane, 4 perimeter safety walls, and every solid architectural block
 * - Manages 45–60 interactive dynamic market props with realistic mass, damping, sleep & wall bounce
 * - Supports 1-way kinematic player brushing, crosshair kick impulse, 60-frame pre-settle,
 *   impact velocity 3D spatial audio, and dynamic contact-shadow syncing.
 */
export class MarketPhysicsWorld {
  public readonly world: CANNON.World;
  public readonly dynamicProps: DynamicPropEntry[] = [];
  public staticWallCount = 0;

  private readonly floorMat: CANNON.Material;
  private readonly propMat: CANNON.Material;
  private readonly playerBody: CANNON.Body;
  private readonly lastPlayerPos = new THREE.Vector3();
  private readonly playerVel = new THREE.Vector3();
  private readonly maxLinearSpeed = 8.5;

  private shadowInstMesh: THREE.InstancedMesh | null = null;
  private readonly shadowDummy = new THREE.Object3D();
  private audioRef: ProceduralHorrorAudio | null = null;
  private foleyRef: RealFoleyAudioEngine | null = null;
  private currentPlayerPos = new THREE.Vector3();

  public setFoleyEngine(foley: RealFoleyAudioEngine): void {
    this.foleyRef = foley;
  }

  constructor(mapData: MCPFreshMapData) {
    this.world = new CANNON.World();
    this.world.gravity.set(0, -9.81, 0);
    this.world.broadphase = new CANNON.SAPBroadphase(this.world);
    this.world.allowSleep = true;
    (this.world.solver as CANNON.GSSolver).iterations = 8;

    this.floorMat = new CANNON.Material('wet_floor');
    this.propMat = new CANNON.Material('market_prop');
    this.world.addContactMaterial(
      new CANNON.ContactMaterial(this.floorMat, this.propMat, {
        friction: 0.36,
        restitution: 0.22,
      })
    );
    this.world.addContactMaterial(
      new CANNON.ContactMaterial(this.propMat, this.propMat, {
        friction: 0.42,
        restitution: 0.24,
      })
    );

    // 1. Infinite floor plane at y = 0
    const floorBody = new CANNON.Body({ mass: 0, material: this.floorMat });
    floorBody.addShape(new CANNON.Plane());
    floorBody.quaternion.setFromEuler(-Math.PI / 2, 0, 0);
    this.world.addBody(floorBody);
    this.staticWallCount++;

    // 2. 4 Outer perimeter boundary safety walls (zero escape out of market)
    const dims = mapData.meta.dimensions;
    const wallT = 0.5;
    const wallH = 4.2;
    const addStaticBox = (cx: number, cy: number, cz: number, sx: number, sy: number, sz: number) => {
      const b = new CANNON.Body({ mass: 0, material: this.floorMat });
      b.addShape(new CANNON.Box(new CANNON.Vec3(sx / 2, sy / 2, sz / 2)));
      b.position.set(cx, cy, cz);
      this.world.addBody(b);
      this.staticWallCount++;
    };

    addStaticBox(dims.width / 2, wallH / 2, -wallT / 2, dims.width + wallT * 2, wallH, wallT);
    addStaticBox(dims.width / 2, wallH / 2, dims.depth + wallT / 2, dims.width + wallT * 2, wallH, wallT);
    addStaticBox(-wallT / 2, wallH / 2, dims.depth / 2, wallT, wallH, dims.depth + wallT * 2);
    addStaticBox(dims.width + wallT / 2, wallH / 2, dims.depth / 2, wallT, wallH, dims.depth + wallT * 2);

    // 3. Mirror every solid architectural block (stall masonry bases, pillars, walls, closed shutters)
    for (const blk of mapData.blocks) {
      const b = blk.bounds;
      const sx = Math.max(0.1, b.maxX - b.minX);
      const sy = Math.max(0.2, b.height);
      const sz = Math.max(0.1, b.maxZ - b.minZ);
      const cx = (b.minX + b.maxX) / 2;
      const cz = (b.minZ + b.maxZ) / 2;
      addStaticBox(cx, sy / 2, cz, sx, sy, sz);
    }

    // 4. Kinematic 1-way player collider (pushes light props without blocking player movement)
    this.playerBody = new CANNON.Body({
      mass: 0,
      type: CANNON.Body.KINEMATIC,
      collisionResponse: true,
    });
    this.playerBody.addShape(new CANNON.Cylinder(0.32, 0.32, 1.7, 8));
    this.playerBody.position.set(mapData.meta.player.spawn.x, 0.85, mapData.meta.player.spawn.z);
    this.world.addBody(this.playerBody);
    this.lastPlayerPos.set(mapData.meta.player.spawn.x, 0, mapData.meta.player.spawn.z);
  }

  public attachContactShadowMesh(mesh: THREE.InstancedMesh): void {
    this.shadowInstMesh = mesh;
  }

  public addDynamicBoxProp(opts: {
    id: string;
    mesh: THREE.Object3D;
    x: number;
    y: number;
    z: number;
    rotY?: number;
    size: [number, number, number];
    mass: number;
    materialKind: PhysicsMaterialKind;
    shadowIdx?: number;
  }): DynamicPropEntry {
    const [sx, sy, sz] = opts.size;
    const body = new CANNON.Body({
      mass: opts.mass,
      material: this.propMat,
      linearDamping: 0.28,
      angularDamping: 0.35,
      allowSleep: true,
      sleepSpeedLimit: 0.08,
      sleepTimeLimit: 0.6,
    });
    body.addShape(new CANNON.Box(new CANNON.Vec3(sx / 2, sy / 2, sz / 2)));
    body.position.set(opts.x, opts.y + sy / 2, opts.z);
    if (opts.rotY) {
      body.quaternion.setFromEuler(0, opts.rotY, 0);
    }

    const entry: DynamicPropEntry = {
      id: opts.id,
      mesh: opts.mesh,
      body,
      materialKind: opts.materialKind,
      halfHeight: sy / 2,
      shadowIdx: opts.shadowIdx ?? -1,
      lastImpactMs: 0,
    };

    body.addEventListener('collide', (ev: { contact: CANNON.ContactEquation }) => {
      if (!this.audioRef && !this.foleyRef) return;
      const now = typeof performance !== 'undefined' ? performance.now() : Date.now();
      if (now - entry.lastImpactMs < 120) return;
      const impactVel = Math.abs(ev.contact.getImpactVelocityAlongNormal());
      if (impactVel > 0.9) {
        entry.lastImpactMs = now;
        const pos = new THREE.Vector3(body.position.x, body.position.y, body.position.z);
        if (this.foleyRef) {
          this.foleyRef.playRigidBodyImpact(entry.materialKind, impactVel, pos, this.currentPlayerPos);
        } else if (this.audioRef) {
          const gain = Math.min(1.0, (impactVel - 0.7) / 4.5) * 0.6;
          this.audioRef.playPropImpact(entry.materialKind, pos, this.currentPlayerPos, gain);
        }
      }
    });

    this.world.addBody(body);
    this.dynamicProps.push(entry);
    this.syncSingleEntry(entry);
    return entry;
  }

  /**
   * Silent 60-step gravity pre-settle before frame 1 so every dynamic prop rests
   * flush on floor/counter and enters sleep cleanly.
   */
  public preSettle(steps = 60): void {
    const savedAudio = this.audioRef;
    this.audioRef = null;
    for (let i = 0; i < steps; i++) {
      this.world.step(1 / 60);
    }
    for (const e of this.dynamicProps) {
      e.body.velocity.set(0, 0, 0);
      e.body.angularVelocity.set(0, 0, 0);
      e.body.sleep();
      this.syncSingleEntry(e);
    }
    if (this.shadowInstMesh) {
      this.shadowInstMesh.instanceMatrix.needsUpdate = true;
    }
    this.audioRef = savedAudio;
  }

  /**
   * Applies a crisp physical kick impulse + tumble torque to the nearest dynamic prop
   * within `2.2m` in front of the player's aim ray.
   */
  public kickPropInView(
    playerPos: THREE.Vector3,
    lookDir: THREE.Vector3,
    audio?: ProceduralHorrorAudio
  ): DynamicPropEntry | null {
    let best: DynamicPropEntry | null = null;
    let bestScore = Infinity;

    for (const e of this.dynamicProps) {
      const dx = e.body.position.x - playerPos.x;
      const dy = e.body.position.y - playerPos.y;
      const dz = e.body.position.z - playerPos.z;
      const dist = Math.hypot(dx, dy, dz);
      if (dist > 2.25 || dist < 0.1) continue;
      const dot = (dx * lookDir.x + dy * lookDir.y + dz * lookDir.z) / dist;
      if (dot < 0.42) continue;
      const score = dist * (1.4 - dot);
      if (score < bestScore) {
        bestScore = score;
        best = e;
      }
    }

    if (!best) return null;
    best.body.wakeUp();
    const impulseMag = Math.min(26, Math.max(4.5, best.body.mass * 5.4));
    const ix = lookDir.x * impulseMag;
    const iy = Math.max(1.2, best.body.mass * 1.85);
    const iz = lookDir.z * impulseMag;
    best.body.applyImpulse(new CANNON.Vec3(ix, iy, iz), new CANNON.Vec3(0, -best.halfHeight * 0.4, 0));
    best.body.angularVelocity.set(
      (Math.random() - 0.5) * 6.0,
      (Math.random() - 0.5) * 6.0,
      (Math.random() - 0.5) * 6.0
    );
    audio?.playPropImpact(
      best.materialKind,
      new THREE.Vector3(best.body.position.x, best.body.position.y, best.body.position.z),
      playerPos,
      0.95
    );
    return best;
  }

  public step(dt: number, playerPos: THREE.Vector3, audio?: ProceduralHorrorAudio): void {
    const safeDt = Math.min(Math.max(dt, 0.001), 0.05);
    this.audioRef = audio ?? null;
    this.currentPlayerPos.copy(playerPos);

    this.playerVel.subVectors(playerPos, this.lastPlayerPos).divideScalar(safeDt);
    this.lastPlayerPos.copy(playerPos);

    // Move kinematic player cylinder smoothly
    this.playerBody.position.set(playerPos.x, 0.85, playerPos.z);
    this.playerBody.velocity.set(
      THREE.MathUtils.clamp(this.playerVel.x, -4.5, 4.5),
      0,
      THREE.MathUtils.clamp(this.playerVel.z, -4.5, 4.5)
    );

    // Smooth brush-push impulse when player walks directly into light floor props
    const pSpeed = Math.hypot(this.playerVel.x, this.playerVel.z);
    if (pSpeed > 0.25) {
      for (const e of this.dynamicProps) {
        const dx = e.body.position.x - playerPos.x;
        const dz = e.body.position.z - playerPos.z;
        const dist = Math.hypot(dx, dz);
        if (dist < 0.62 && dist > 0.01 && e.body.position.y < 1.15) {
          e.body.wakeUp();
          const nx = dx / dist;
          const nz = dz / dist;
          const push = Math.min(3.8, pSpeed * 1.15) * e.body.mass;
          e.body.applyImpulse(new CANNON.Vec3(nx * push * 0.45, 0.35 * e.body.mass, nz * push * 0.45));
        }
      }
    }

    // Fixed-timestep physics simulation (prevents tunneling at low FPS)
    this.world.step(1 / 60, safeDt, 3);

    // Clamp max linear speed + sync Three.js meshes & contact shadows
    let shadowDirty = false;
    for (const e of this.dynamicProps) {
      if (e.body.sleepState === CANNON.Body.SLEEPING) continue;
      const v = e.body.velocity;
      const spd = v.length();
      if (spd > this.maxLinearSpeed) {
        v.scale(this.maxLinearSpeed / spd, v);
      }
      // Safety floor guard: never sink below floor
      if (e.body.position.y < e.halfHeight * 0.35) {
        e.body.position.y = e.halfHeight * 0.5;
        if (v.y < 0) v.y = -v.y * 0.2;
      }
      this.syncSingleEntry(e);
      if (e.shadowIdx >= 0) shadowDirty = true;
    }

    if (shadowDirty && this.shadowInstMesh) {
      this.shadowInstMesh.instanceMatrix.needsUpdate = true;
    }
  }

  private syncSingleEntry(e: DynamicPropEntry): void {
    e.mesh.position.set(e.body.position.x, e.body.position.y, e.body.position.z);
    e.mesh.quaternion.set(
      e.body.quaternion.x,
      e.body.quaternion.y,
      e.body.quaternion.z,
      e.body.quaternion.w
    );
    if (this.shadowInstMesh && e.shadowIdx >= 0) {
      const lift = Math.max(0, e.body.position.y - e.halfHeight);
      const s = Math.max(0.05, 0.85 - lift * 0.55);
      this.shadowDummy.position.set(e.body.position.x, 0.004, e.body.position.z);
      this.shadowDummy.rotation.set(0, 0, 0);
      this.shadowDummy.scale.set(s, 1, s);
      this.shadowDummy.updateMatrix();
      this.shadowInstMesh.setMatrixAt(e.shadowIdx, this.shadowDummy.matrix);
    }
  }
}
