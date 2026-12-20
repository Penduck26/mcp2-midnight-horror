import * as THREE from 'three';
import { MeshBVH } from 'three-mesh-bvh';

export interface CapsuleCollisionResult {
  collided: boolean;
  pushCount: number;
}

/**
 * High-speed capsule-vs-triangle sliding wall collision powered by three-mesh-bvh.
 * Uses zero-allocation scratch vectors in the hot loop to guarantee smooth mobile FPS.
 */
export class BVHCollisionWorld {
  public readonly bvh: MeshBVH;
  private readonly minX: number;
  private readonly maxX: number;
  private readonly minZ: number;
  private readonly maxZ: number;

  // Reusable scratch math objects
  private readonly capsuleBox = new THREE.Box3();
  private readonly segStart = new THREE.Vector3();
  private readonly segEnd = new THREE.Vector3();
  private readonly triPoint = new THREE.Vector3();
  private readonly capsulePoint = new THREE.Vector3();
  private readonly delta = new THREE.Vector3();

  constructor(
    colliderGeometry: THREE.BufferGeometry,
    worldWidth: number,
    worldDepth: number
  ) {
    this.bvh = new MeshBVH(colliderGeometry);
    this.minX = 0;
    this.maxX = worldWidth;
    this.minZ = 0;
    this.maxZ = worldDepth;
  }

  /**
   * Resolves horizontal capsule penetration against the static BVH world mesh.
   * Mutates `footPos` in-place (keeping Y at floor level 0 for flat market navigation).
   */
  resolveCapsule(
    footPos: THREE.Vector3,
    radius: number,
    height = 1.75,
    iterations = 4
  ): CapsuleCollisionResult {
    let collided = false;
    let pushCount = 0;
    const rSq = radius * radius;

    for (let iter = 0; iter < iterations; iter++) {
      let iterHit = false;

      // Vertical capsule inner segment from (y + radius) to (y + height - radius)
      this.segStart.set(footPos.x, footPos.y + radius + 0.05, footPos.z);
      this.segEnd.set(footPos.x, footPos.y + Math.max(radius + 0.15, height - radius), footPos.z);

      this.capsuleBox.min.set(footPos.x - radius, this.segStart.y - radius, footPos.z - radius);
      this.capsuleBox.max.set(footPos.x + radius, this.segEnd.y + radius, footPos.z + radius);

      this.bvh.shapecast({
        intersectsBounds: (box) => box.intersectsBox(this.capsuleBox),
        intersectsTriangle: (tri) => {
          // Find closest point between vertical capsule segment and triangle
          // Sample midpoint / segment endpoints clamped onto triangle for fast horizontal sliding
          const midY = (this.segStart.y + this.segEnd.y) * 0.5;
          this.capsulePoint.set(footPos.x, midY, footPos.z);
          tri.closestPointToPoint(this.capsulePoint, this.triPoint);

          // Re-clamp capsule segment Y to closest triangle point Y
          const clampedY = Math.max(this.segStart.y, Math.min(this.segEnd.y, this.triPoint.y));
          this.capsulePoint.set(footPos.x, clampedY, footPos.z);
          tri.closestPointToPoint(this.capsulePoint, this.triPoint);

          // Compute horizontal separation vector (ignore floor/ceiling normals)
          const dx = this.capsulePoint.x - this.triPoint.x;
          const dz = this.capsulePoint.z - this.triPoint.z;
          const dy = this.capsulePoint.y - this.triPoint.y;
          const distSq = dx * dx + dy * dy + dz * dz;

          if (distSq < rSq && distSq > 1e-10) {
            const horizSq = dx * dx + dz * dz;
            if (horizSq > 1e-8) {
              const dist = Math.sqrt(distSq);
              const depth = radius - dist;
              const horizLen = Math.sqrt(horizSq);
              this.delta.set((dx / horizLen) * depth, 0, (dz / horizLen) * depth);
              footPos.x += this.delta.x;
              footPos.z += this.delta.z;
              // Update bounding box immediately for subsequent triangles in this pass
              this.capsuleBox.min.x += this.delta.x;
              this.capsuleBox.max.x += this.delta.x;
              this.capsuleBox.min.z += this.delta.z;
              this.capsuleBox.max.z += this.delta.z;
              collided = true;
              iterHit = true;
              pushCount++;
            }
          }
          return false;
        },
      });

      // Clamp strictly inside outer market perimeter
      const pad = radius + 0.05;
      if (footPos.x < this.minX + pad) {
        footPos.x = this.minX + pad;
        collided = true;
      } else if (footPos.x > this.maxX - pad) {
        footPos.x = this.maxX - pad;
        collided = true;
      }
      if (footPos.z < this.minZ + pad) {
        footPos.z = this.minZ + pad;
        collided = true;
      } else if (footPos.z > this.maxZ - pad) {
        footPos.z = this.maxZ - pad;
        collided = true;
      }

      if (!iterHit) break;
    }

    return { collided, pushCount };
  }

  /**
   * Uses three-mesh-bvh raycastFirst to verify unobstructed line of sight between two 3D points.
   */
  public hasLineOfSight(from: THREE.Vector3, to: THREE.Vector3): boolean {
    const dir = new THREE.Vector3().subVectors(to, from);
    const dist = dir.length();
    if (dist < 0.05) return true;
    dir.divideScalar(dist);
    const ray = new THREE.Ray(from, dir);
    const hit = this.bvh.raycastFirst(ray, THREE.DoubleSide, 0.05, dist - 0.15);
    return hit === null;
  }

  /**
   * Builds a clean merged static collider BufferGeometry from outer perimeter walls and AABB blocks.
   * Exposed as a static helper so unit tests can construct BVHCollisionWorld in Node without WebGL.
   */
  static buildColliderGeometryFromBlocks(
    width: number,
    depth: number,
    ceilingHeight: number,
    blocks: Array<{ bounds: { minX: number; maxX: number; minZ: number; maxZ: number; height: number } }>
  ): THREE.BufferGeometry {
    const positions: number[] = [];

    const pushBox = (minX: number, maxX: number, minY: number, maxY: number, minZ: number, maxZ: number) => {
      const box = new THREE.BoxGeometry(maxX - minX, maxY - minY, maxZ - minZ);
      const nonIdx = box.toNonIndexed();
      nonIdx.translate((minX + maxX) * 0.5, (minY + maxY) * 0.5, (minZ + maxZ) * 0.5);
      const pos = nonIdx.getAttribute('position');
      for (let i = 0; i < pos.count; i++) {
        positions.push(pos.getX(i), pos.getY(i), pos.getZ(i));
      }
      box.dispose();
      nonIdx.dispose();
    };

    // Outer perimeter walls (0.3m thick outside [0..width] x [0..depth])
    pushBox(-0.3, 0, 0, ceilingHeight, -0.3, depth + 0.3);
    pushBox(width, width + 0.3, 0, ceilingHeight, -0.3, depth + 0.3);
    pushBox(0, width, 0, ceilingHeight, -0.3, 0);
    pushBox(0, width, 0, ceilingHeight, depth, depth + 0.3);

    // Every solid stall, pillar, utility room, and lift enclosure
    for (const blk of blocks) {
      const b = blk.bounds;
      pushBox(b.minX, b.maxX, 0, Math.min(ceilingHeight, b.height), b.minZ, b.maxZ);
    }

    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
    geo.computeVertexNormals();
    return geo;
  }
}
