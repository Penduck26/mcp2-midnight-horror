import { describe, expect, it } from 'vitest';
import * as THREE from 'three';
import rawMapData from '../data/mcp-fresh-map.json';
import type { MCPFreshMapData } from '../types/map';
import { BVHCollisionWorld } from '../physics/BVHCollision';
import { computeResponsiveBaseFov } from '../controls/PlayerController';

const mapData = rawMapData as MCPFreshMapData;

describe('MCP Fresh 36m x 24m Map & 6 Micro-Zones Integrity', () => {
  it('partitions 36m x 24m cleanly into 6 non-overlapping micro-zones', () => {
    const { width, depth } = mapData.meta.dimensions;
    expect(width).toBe(36);
    expect(depth).toBe(24);
    expect(mapData.microZones).toHaveLength(6);

    let covered = 0;
    for (let x = 0; x < width; x++) {
      for (let z = 0; z < depth; z++) {
        const cx = x + 0.5;
        const cz = z + 0.5;
        const matches = mapData.microZones.filter(
          (zm) => cx >= zm.bounds.minX && cx < zm.bounds.maxX && cz >= zm.bounds.minZ && cz < zm.bounds.maxZ
        );
        expect(matches, `Cell (${cx}, ${cz}) should belong to exactly 1 micro-zone`).toHaveLength(1);
        covered++;
      }
    }
    expect(covered).toBe(width * depth);
  });

  it('contains all required real-world Hong Kong MCP Fresh merchant signs', () => {
    const allNames = mapData.blocks.flatMap((b) =>
      [b.signName, b.secondarySign].filter((s): s is string => Boolean(s))
    );
    const required = ['友誠興', '誠信鮮菓', '日豐豆品', '泰富海南雞', '汕頭獅頭鵝', '龍興', '以琳', '海天堂'];
    for (const sign of required) {
      expect(allNames, `Missing required merchant sign: ${sign}`).toContain(sign);
    }
  });

  it('has zero overlapping solid stall/room blocks', () => {
    const { width, depth } = mapData.meta.dimensions;
    for (let i = 0; i < mapData.blocks.length; i++) {
      const a = mapData.blocks[i].bounds;
      expect(a.minX).toBeGreaterThanOrEqual(0);
      expect(a.maxX).toBeLessThanOrEqual(width);
      expect(a.minZ).toBeGreaterThanOrEqual(0);
      expect(a.maxZ).toBeLessThanOrEqual(depth);
      for (let j = i + 1; j < mapData.blocks.length; j++) {
        const b = mapData.blocks[j].bounds;
        const overlaps = a.minX < b.maxX && a.maxX > b.minX && a.minZ < b.maxZ && a.maxZ > b.minZ;
        expect(overlaps, `Blocks ${mapData.blocks[i].id} and ${mapData.blocks[j].id} overlap`).toBe(false);
      }
    }
  });

  it('guarantees 100% BFS walkability from spawn to all 6 micro-zones and all 9 interactables', () => {
    const { width, depth } = mapData.meta.dimensions;
    const R = mapData.meta.player.radius;
    const step = 0.25;
    const gw = Math.floor(width / step);
    const gd = Math.floor(depth / step);

    const isWalkable = (ix: number, iz: number): boolean => {
      const x = (ix + 0.5) * step;
      const z = (iz + 0.5) * step;
      if (x < R || x > width - R || z < R || z > depth - R) return false;
      for (const blk of mapData.blocks) {
        const b = blk.bounds;
        if (x > b.minX - R && x < b.maxX + R && z > b.minZ - R && z < b.maxZ + R) {
          return false;
        }
      }
      return true;
    };

    const sp = mapData.meta.player.spawn;
    const sx = Math.floor(sp.x / step);
    const sz = Math.floor(sp.z / step);
    expect(isWalkable(sx, sz)).toBe(true);

    const key = (ix: number, iz: number) => ix * 1000 + iz;
    const visited = new Set<number>([key(sx, sz)]);
    const queue: Array<[number, number]> = [[sx, sz]];

    while (queue.length > 0) {
      const [cx, cz] = queue.shift()!;
      for (const [dx, dz] of [
        [1, 0],
        [-1, 0],
        [0, 1],
        [0, -1],
      ]) {
        const nx = cx + dx;
        const nz = cz + dz;
        const k = key(nx, nz);
        if (nx >= 0 && nx < gw && nz >= 0 && nz < gd && !visited.has(k) && isWalkable(nx, nz)) {
          visited.add(k);
          queue.push([nx, nz]);
        }
      }
    }

    // Verify all 6 micro-zones are reachable
    for (const zm of mapData.microZones) {
      let count = 0;
      for (const k of visited) {
        const ix = Math.floor(k / 1000);
        const iz = k % 1000;
        const x = (ix + 0.5) * step;
        const z = (iz + 0.5) * step;
        if (x >= zm.bounds.minX && x < zm.bounds.maxX && z >= zm.bounds.minZ && z < zm.bounds.maxZ) {
          count++;
        }
      }
      expect(count, `Micro-zone ${zm.id} must be reachable`).toBeGreaterThan(20);
    }

    // Verify all interactables are within interaction radius of walkable space
    for (const item of mapData.interactables) {
      let reachable = false;
      const maxD2 = (item.radius * 0.9) ** 2;
      for (const k of visited) {
        const ix = Math.floor(k / 1000);
        const iz = k % 1000;
        const x = (ix + 0.5) * step;
        const z = (iz + 0.5) * step;
        const d2 = (x - item.position.x) ** 2 + (z - item.position.z) ** 2;
        if (d2 <= maxD2) {
          reachable = true;
          break;
        }
      }
      expect(reachable, `Interactable ${item.id} is unreachable`).toBe(true);
    }
  });

  it('assembles a valid 4-digit escape code matching the emergency exit lock', () => {
    const clues = mapData.interactables.filter((i) => i.type === 'clue');
    const digits = new Array<string>(4).fill('');
    for (const c of clues) {
      if (c.clueDigitIndex !== undefined && c.clueDigitValue) {
        digits[c.clueDigitIndex] = c.clueDigitValue;
      }
    }
    const exit = mapData.interactables.find((i) => i.type === 'exit_keypad');
    expect(exit?.requiredCode).toBe('1447');
    expect(digits.join('')).toBe(exit?.requiredCode);
  });
});

describe('three-mesh-bvh Capsule Sliding Wall Collision', () => {
  const { width, depth, ceilingHeight } = mapData.meta.dimensions;
  const colliderGeo = BVHCollisionWorld.buildColliderGeometryFromBlocks(
    width,
    depth,
    ceilingHeight,
    mapData.blocks
  );
  const world = new BVHCollisionWorld(colliderGeo, width, depth);
  const R = mapData.meta.player.radius;

  it('allows spawn point without unwanted collision push', () => {
    const sp = mapData.meta.player.spawn;
    const pos = new THREE.Vector3(sp.x, 0, sp.z);
    const res = world.resolveCapsule(pos, R);
    expect(res.collided).toBe(false);
  });

  it('prevents clipping into solid market stalls and slides smoothly along walls', () => {
    // Attempt to walk directly into Floorplan Kiosk (minX: 25.6, maxX: 27.6, minZ: 4.4, maxZ: 5.6)
    const pos = new THREE.Vector3(27.7, 0, 5.0); // penetrating east face by 0.22m (radius 0.32)
    const res = world.resolveCapsule(pos, R);
    expect(res.collided).toBe(true);
    expect(pos.x).toBeGreaterThanOrEqual(27.6 + R - 0.01);

    // Attempt to clip into Zone 4 Butcher stall (友誠興 maxX: 11.6) while sliding north
    const butcherPos = new THREE.Vector3(11.72, 0, 12.8);
    const bRes = world.resolveCapsule(butcherPos, R);
    expect(bRes.collided).toBe(true);
    expect(butcherPos.x).toBeGreaterThanOrEqual(11.6 + R - 0.01);
    expect(butcherPos.z).toBeCloseTo(12.8, 1);
  });

  it('clamps player strictly inside outer 36m x 24m perimeter walls', () => {
    const pos = new THREE.Vector3(-2.0, 0, 26.0);
    const res = world.resolveCapsule(pos, R);
    expect(res.collided).toBe(true);
    expect(pos.x).toBeGreaterThanOrEqual(R);
    expect(pos.z).toBeLessThanOrEqual(depth - R);
  });
});

describe('Portrait-First Mobile Dynamic FOV Compensation', () => {
  it('expands vertical FOV to 82-86 deg on Portrait Mobile (390x844)', () => {
    const fov = computeResponsiveBaseFov(390, 844);
    expect(fov).toBeGreaterThanOrEqual(82);
    expect(fov).toBeLessThanOrEqual(86);
  });

  it('maintains 68 deg vertical FOV on Landscape Mobile (844x390) and Desktop (1440x900)', () => {
    expect(computeResponsiveBaseFov(844, 390)).toBe(68);
    expect(computeResponsiveBaseFov(1440, 900)).toBe(68);
  });
});

