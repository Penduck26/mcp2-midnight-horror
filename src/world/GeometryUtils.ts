import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';

export interface UVRect {
  u0: number;
  v0: number;
  u1: number;
  v1: number;
}

/**
 * Remaps all UV coordinates of a BufferGeometry into an atlas sub-rectangle.
 * u0..u1 left-to-right, v0..v1 bottom-to-top (Three.js UV convention).
 */
export function remapUV(geo: THREE.BufferGeometry, rect: UVRect): THREE.BufferGeometry {
  const uv = geo.getAttribute('uv');
  if (!uv) return geo;
  const du = rect.u1 - rect.u0;
  const dv = rect.v1 - rect.v0;
  for (let i = 0; i < uv.count; i++) {
    const u = uv.getX(i);
    const v = uv.getY(i);
    uv.setXY(i, rect.u0 + u * du, rect.v0 + v * dv);
  }
  uv.needsUpdate = true;
  return geo;
}

/**
 * Scales UVs of a BoxGeometry proportionally to world dimensions so tiled PBR
 * textures maintain uniform real-world tile density across varying wall/block sizes.
 */
export function createWorldTiledBox(
  w: number,
  h: number,
  d: number,
  tileSizeMeters = 1.0
): THREE.BoxGeometry {
  const geo = new THREE.BoxGeometry(w, h, d);
  const uv = geo.getAttribute('uv');
  const norm = geo.getAttribute('normal');
  for (let i = 0; i < uv.count; i++) {
    const nx = Math.abs(norm.getX(i));
    const ny = Math.abs(norm.getY(i));
    const u = uv.getX(i);
    const v = uv.getY(i);
    if (nx > 0.5) {
      uv.setXY(i, (u * d) / tileSizeMeters, (v * h) / tileSizeMeters);
    } else if (ny > 0.5) {
      uv.setXY(i, (u * w) / tileSizeMeters, (v * d) / tileSizeMeters);
    } else {
      uv.setXY(i, (u * w) / tileSizeMeters, (v * h) / tileSizeMeters);
    }
  }
  uv.needsUpdate = true;
  return geo;
}

/**
 * Creates a translated & rotated non-indexed BufferGeometry ready for clean merging.
 */
export function prepareForMerge(
  raw: THREE.BufferGeometry,
  pos?: THREE.Vector3,
  rotY = 0,
  rotX = 0,
  rotZ = 0
): THREE.BufferGeometry {
  const geo = raw.index ? raw.toNonIndexed() : raw.clone();
  if (rotX !== 0) geo.rotateX(rotX);
  if (rotY !== 0) geo.rotateY(rotY);
  if (rotZ !== 0) geo.rotateZ(rotZ);
  if (pos) geo.translate(pos.x, pos.y, pos.z);
  if (!geo.getAttribute('normal')) {
    geo.computeVertexNormals();
  }
  if (!geo.getAttribute('uv')) {
    const count = geo.getAttribute('position').count;
    geo.setAttribute('uv', new THREE.BufferAttribute(new Float32Array(count * 2), 2));
  }
  // Keep position, normal, uv, and optional uv1 (Lightmap/AO UV2) consistent for mergeGeometries
  for (const key of Object.keys(geo.attributes)) {
    if (key !== 'position' && key !== 'normal' && key !== 'uv' && key !== 'uv1') {
      geo.deleteAttribute(key);
    }
  }
  return geo;
}

/**
 * Safely merges a list of geometries and disposes the temporary intermediates.
 */
export function mergeAndDispose(geos: THREE.BufferGeometry[]): THREE.BufferGeometry | null {
  if (geos.length === 0) return null;
  const merged = mergeGeometries(geos, false);
  for (const g of geos) g.dispose();
  return merged;
}

/**
 * Converts a 2D pixel grid slot (col, row from top-left) into Three.js UVRect.
 */
export function gridSlotToUV(
  col: number,
  row: number,
  cols: number,
  rows: number,
  inset = 0.004
): UVRect {
  const u0 = col / cols + inset;
  const u1 = (col + 1) / cols - inset;
  const v1 = 1 - row / rows - inset;
  const v0 = 1 - (row + 1) / rows + inset;
  return { u0, v0, u1, v1 };
}
