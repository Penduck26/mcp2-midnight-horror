import * as THREE from 'three';
import type { MapBlockConfig, MCPFreshMapData } from '../types/map';

export interface LightmapUVRect {
  u0: number;
  v0: number;
  u1: number;
  v1: number;
}

/**
 * Shared deterministic UV2 (`uv1`) atlas layout used identically by:
 * 1. Runtime Three.js geometry builders (`MCPFreshWorld.ts`)
 * 2. Offline 3-Bounce Radiosity GI + Contact AO Baker (`scripts/bakeLightmaps.ts`)
 *
 * Atlas organization (0..1 x 0..1, V=0 bottom to V=1 top in Three.js UV convention):
 * - Top-Left Quadrant  [u: 0.004..0.496, v: 0.504..0.996]: Main Floor (36m x 24m, N = +Y)
 * - Top-Right Quadrant [u: 0.504..0.996, v: 0.504..0.996]: Main Ceiling Soffit (36m x 24m, N = -Y)
 * - Mid Strip          [u: 0.004..0.996, v: 0.426..0.494]: 4 Outer Perimeter Walls (N, S, W, E)
 * - Lower Grid         [u: 0.003..0.997, v: 0.004..0.418]: 29 Map Blocks x 10 Sub-Faces Grid
 *     subSlot 0: Exterior North (-Z)
 *     subSlot 1: Exterior South (+Z)
 *     subSlot 2: Exterior West  (-X)
 *     subSlot 3: Exterior East  (+X)
 *     subSlot 4: Block Horizontal Upward Top / Counter (+Y)
 *     subSlot 5: Block Interior Soffit / Ceiling (-Y)
 *     subSlot 6: Recessed Interior North-facing (-Z)
 *     subSlot 7: Recessed Interior South-facing (+Z)
 *     subSlot 8: Recessed Interior West-facing  (-X)
 *     subSlot 9: Recessed Interior East-facing  (+X)
 */

export const FLOOR_LM_RECT: LightmapUVRect = {
  u0: 0.006,
  v0: 0.506,
  u1: 0.494,
  v1: 0.994,
};

export const CEILING_LM_RECT: LightmapUVRect = {
  u0: 0.506,
  v0: 0.506,
  u1: 0.994,
  v1: 0.994,
};

export function getPerimeterWallRect(wallIdx: 0 | 1 | 2 | 3): LightmapUVRect {
  // 0: North (z=0, +Z), 1: South (z=depth, -Z), 2: West (x=0, +X), 3: East (x=width, -X)
  const bandU = 0.25;
  const padU = 0.004;
  return {
    u0: wallIdx * bandU + padU,
    u1: (wallIdx + 1) * bandU - padU,
    v0: 0.428,
    v1: 0.492,
  };
}

export function getBlockSubSlotRect(
  blockIdx: number,
  totalBlocks: number,
  subSlot: number
): LightmapUVRect {
  const cols = Math.max(1, totalBlocks);
  const rows = 10;
  const gridU0 = 0.003;
  const gridU1 = 0.997;
  const gridV0 = 0.004;
  const gridV1 = 0.418;

  const cellW = (gridU1 - gridU0) / cols;
  const cellH = (gridV1 - gridV0) / rows;
  const padU = Math.min(0.0022, cellW * 0.08);
  const padV = Math.min(0.0022, cellH * 0.08);

  const clampedBlock = Math.max(0, Math.min(cols - 1, blockIdx));
  const clampedSub = Math.max(0, Math.min(rows - 1, subSlot));

  return {
    u0: gridU0 + clampedBlock * cellW + padU,
    u1: gridU0 + (clampedBlock + 1) * cellW - padU,
    v0: gridV0 + clampedSub * cellH + padV,
    v1: gridV0 + (clampedSub + 1) * cellH - padV,
  };
}

function lerpRect(rect: LightmapUVRect, s: number, t: number): [number, number] {
  const cs = Math.max(0, Math.min(1, s));
  const ct = Math.max(0, Math.min(1, t));
  return [rect.u0 + cs * (rect.u1 - rect.u0), rect.v0 + ct * (rect.v1 - rect.v0)];
}

/**
 * Assigns `uv1` (Lightmap & AO UV channel) onto a world-space positioned BufferGeometry
 * representing floor, radial medallion, drains, ceiling, or outer perimeter walls.
 */
export function assignGlobalLightmapUV1(
  geo: THREE.BufferGeometry,
  surface: 'floor' | 'ceiling' | 'perimeter',
  dims: MCPFreshMapData['meta']['dimensions']
): THREE.BufferGeometry {
  const pos = geo.getAttribute('position');
  const norm = geo.getAttribute('normal');
  const uv1 = new Float32Array(pos.count * 2);

  for (let i = 0; i < pos.count; i++) {
    const x = pos.getX(i);
    const y = pos.getY(i);
    const z = pos.getZ(i);

    let u = 0.5;
    let v = 0.5;

    if (surface === 'floor') {
      [u, v] = lerpRect(FLOOR_LM_RECT, x / dims.width, z / dims.depth);
    } else if (surface === 'ceiling') {
      [u, v] = lerpRect(CEILING_LM_RECT, x / dims.width, z / dims.depth);
    } else {
      const nx = norm ? norm.getX(i) : 0;
      const nz = norm ? norm.getZ(i) : 0;
      if (Math.abs(nz) >= Math.abs(nx)) {
        // North wall (z ~ 0, faces +Z) vs South wall (z ~ depth, faces -Z)
        const isNorth = z < dims.depth * 0.5;
        const rect = getPerimeterWallRect(isNorth ? 0 : 1);
        [u, v] = lerpRect(rect, x / dims.width, y / dims.ceilingHeight);
      } else {
        // West wall (x ~ 0, faces +X) vs East wall (x ~ width, faces -X)
        const isWest = x < dims.width * 0.5;
        const rect = getPerimeterWallRect(isWest ? 2 : 3);
        [u, v] = lerpRect(rect, z / dims.depth, y / dims.ceilingHeight);
      }
    }

    uv1[i * 2] = u;
    uv1[i * 2 + 1] = v;
  }

  geo.setAttribute('uv1', new THREE.BufferAttribute(uv1, 2));
  return geo;
}

/**
 * Assigns `uv1` onto a world-space positioned BufferGeometry belonging to a specific MapBlockConfig,
 * separating exterior faces (0..3), upward horizontal counters (4), downward soffits (5),
 * and recessed interior stall walls (6..9) so internal alcove GI never bleeds onto outer corridors.
 */
export function assignBlockLightmapUV1(
  geo: THREE.BufferGeometry,
  blk: MapBlockConfig,
  blockIdx: number,
  totalBlocks: number
): THREE.BufferGeometry {
  const pos = geo.getAttribute('position');
  const norm = geo.getAttribute('normal');
  const uv1 = new Float32Array(pos.count * 2);

  const b = blk.bounds;
  const bw = Math.max(0.1, b.maxX - b.minX);
  const bd = Math.max(0.1, b.maxZ - b.minZ);
  const bh = Math.max(0.1, b.height);

  for (let i = 0; i < pos.count; i++) {
    const x = pos.getX(i);
    const y = pos.getY(i);
    const z = pos.getZ(i);
    const nx = norm ? norm.getX(i) : 0;
    const ny = norm ? norm.getY(i) : 0;
    const nz = norm ? norm.getZ(i) : 0;

    const sx = (x - b.minX) / bw;
    const sz = (z - b.minZ) / bd;
    const sy = y / bh;

    let subSlot = 4;
    let s = sx;
    let t = sy;

    if (Math.abs(ny) >= Math.abs(nx) && Math.abs(ny) >= Math.abs(nz)) {
      subSlot = ny >= 0 ? 4 : 5;
      s = sx;
      t = sz;
    } else if (Math.abs(nz) >= Math.abs(nx)) {
      s = sx;
      t = sy;
      if (nz < 0) {
        // Facing North (-Z): exterior if near minZ, otherwise recessed interior
        subSlot = z <= b.minZ + 0.22 ? 0 : 6;
      } else {
        // Facing South (+Z): exterior if near maxZ, otherwise recessed interior
        subSlot = z >= b.maxZ - 0.22 ? 1 : 7;
      }
    } else {
      s = sz;
      t = sy;
      if (nx < 0) {
        // Facing West (-X): exterior if near minX, otherwise recessed interior
        subSlot = x <= b.minX + 0.22 ? 2 : 8;
      } else {
        // Facing East (+X): exterior if near maxX, otherwise recessed interior
        subSlot = x >= b.maxX - 0.22 ? 3 : 9;
      }
    }

    const rect = getBlockSubSlotRect(blockIdx, totalBlocks, subSlot);
    const [u, v] = lerpRect(rect, s, t);
    uv1[i * 2] = u;
    uv1[i * 2 + 1] = v;
  }

  geo.setAttribute('uv1', new THREE.BufferAttribute(uv1, 2));
  return geo;
}

/**
 * Evaluates which world UV1 coordinate corresponds to an arbitrary 3D world hit point & normal
 * (used during multi-bounce radiosity gather in scripts/bakeLightmaps.ts).
 */
export function lookupWorldHitUV1(
  hitPos: THREE.Vector3,
  hitNormal: THREE.Vector3,
  blocks: MapBlockConfig[],
  dims: MCPFreshMapData['meta']['dimensions']
): [number, number] {
  const x = hitPos.x;
  const y = hitPos.y;
  const z = hitPos.z;

  if (y <= 0.06 && hitNormal.y > 0.5) {
    return lerpRect(FLOOR_LM_RECT, x / dims.width, z / dims.depth);
  }
  if (y >= dims.ceilingHeight - 0.08 && hitNormal.y < -0.5) {
    return lerpRect(CEILING_LM_RECT, x / dims.width, z / dims.depth);
  }
  if (z <= 0.08 && hitNormal.z > 0.5) {
    return lerpRect(getPerimeterWallRect(0), x / dims.width, y / dims.ceilingHeight);
  }
  if (z >= dims.depth - 0.08 && hitNormal.z < -0.5) {
    return lerpRect(getPerimeterWallRect(1), x / dims.width, y / dims.ceilingHeight);
  }
  if (x <= 0.08 && hitNormal.x > 0.5) {
    return lerpRect(getPerimeterWallRect(2), z / dims.depth, y / dims.ceilingHeight);
  }
  if (x >= dims.width - 0.08 && hitNormal.x < -0.5) {
    return lerpRect(getPerimeterWallRect(3), z / dims.depth, y / dims.ceilingHeight);
  }

  // Locate enclosing or nearest map block
  const pad = 0.25;
  for (let idx = 0; idx < blocks.length; idx++) {
    const b = blocks[idx].bounds;
    if (
      x >= b.minX - pad &&
      x <= b.maxX + pad &&
      z >= b.minZ - pad &&
      z <= b.maxZ + pad &&
      y <= b.height + pad
    ) {
      const bw = Math.max(0.1, b.maxX - b.minX);
      const bd = Math.max(0.1, b.maxZ - b.minZ);
      const bh = Math.max(0.1, b.height);
      const sx = (x - b.minX) / bw;
      const sz = (z - b.minZ) / bd;
      const sy = y / bh;
      const nx = hitNormal.x;
      const ny = hitNormal.y;
      const nz = hitNormal.z;

      let subSlot = 4;
      let s = sx;
      let t = sy;
      if (Math.abs(ny) >= Math.abs(nx) && Math.abs(ny) >= Math.abs(nz)) {
        subSlot = ny >= 0 ? 4 : 5;
        s = sx;
        t = sz;
      } else if (Math.abs(nz) >= Math.abs(nx)) {
        s = sx;
        t = sy;
        subSlot = nz < 0 ? (z <= b.minZ + 0.22 ? 0 : 6) : z >= b.maxZ - 0.22 ? 1 : 7;
      } else {
        s = sz;
        t = sy;
        subSlot = nx < 0 ? (x <= b.minX + 0.22 ? 2 : 8) : x >= b.maxX - 0.22 ? 3 : 9;
      }
      return lerpRect(getBlockSubSlotRect(idx, blocks.length, subSlot), s, t);
    }
  }

  return lerpRect(FLOOR_LM_RECT, x / dims.width, z / dims.depth);
}
