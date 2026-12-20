import { describe, expect, it } from 'vitest';
import * as THREE from 'three';
import rawMapData from '../src/data/mcp-fresh-map.json';
import type { MCPFreshMapData } from '../src/types/map';
import {
  MarketDirector,
  RAINCOAT_WAYPOINTS,
  type DirectorEvent,
} from '../src/game/marketDirector';
import { BVHCollisionWorld } from '../src/physics/BVHCollision';

const mapData = rawMapData as MCPFreshMapData;

describe('Stage 2 — 4-Phase Elevated Horror Loop (Phase 0 -> 1 -> 2 -> 3 -> Escape)', () => {
  it('progresses cleanly from Phase 0 through Phase 3 to Dawn Escape without deadlocks', () => {
    const director = new MarketDirector();
    let t = 0;

    // Phase 0: Wake at entrance, cannot escape without Management Office keycard
    expect(director.phase).toBe(0);
    expect(director.onTryEmergencyExit()).toBe(false);
    director.onInspectFloorplan();
    expect(director.floorplanInspected).toBe(true);
    expect(director.getSubtitleZh()).toContain('管理處');

    // Phase 0 -> Phase 1: Enter Central Tri-Screen TCL Hub (Zone 2)
    t += 0.5;
    let events: DirectorEvent[] = director.update({
      dt: 0.5,
      elapsedSec: t,
      playerX: 18.1,
      playerZ: 9.5,
      playerYaw: Math.PI / 2, // Facing West (away from M102 at X=32)
      zoneId: 'zone2_central_tcl',
      isMoving: true,
      isLookingAtRaincoat: false,
    });
    expect(director.phase).toBe(1);
    expect(director.floorplanBetrayed).toBe(true);
    expect(events.some((e) => e.type === 'floorplan_betrayed')).toBe(true);

    // Stay facing away from M102 (>2.0s) -> sequential corridor lights dim & M102 silently shuts -> Phase 2
    let m102Dropped = false;
    let lightsDimmed = false;
    for (let step = 0; step < 25; step++) {
      t += 0.1;
      events = director.update({
        dt: 0.1,
        elapsedSec: t,
        playerX: 18.1,
        playerZ: 9.5,
        playerYaw: Math.PI / 2,
        zoneId: 'zone2_central_tcl',
        isMoving: false,
        isLookingAtRaincoat: false,
      });
      if (events.some((e) => e.type === 'corridor_lights_dim')) lightsDimmed = true;
      if (events.some((e) => e.type === 'm102_shutter_dropped')) m102Dropped = true;
    }
    expect(lightsDimmed).toBe(true);
    expect(m102Dropped).toBe(true);
    expect(director.m102ShutterDropped).toBe(true);
    expect(director.phase).toBe(2);
    expect(director.cctvActive).toBe(true);

    // Phase 2: Enter 友誠興 Butcher (Zone 4) -> cleaver chop sound triggers
    t += 0.1;
    events = director.update({
      dt: 0.1,
      elapsedSec: t,
      playerX: 12.2,
      playerZ: 12.8,
      playerYaw: Math.PI / 2, // Facing West into 友誠興 chopping block
      zoneId: 'zone4_butcher_pink',
      isMoving: true,
      isLookingAtRaincoat: false,
    });
    expect(director.cleaverHeard).toBe(true);
    expect(events.some((e) => e.type === 'cleaver_chop_heard')).toBe(true);

    // Inspect spotless chopping block, then turn 180° away -> pink pork lamps turn corpse teal-green & raincoat appears
    director.onInspectButcherBlock();
    for (let step = 0; step < 6; step++) {
      t += 0.1;
      events = director.update({
        dt: 0.1,
        elapsedSec: t,
        playerX: 12.2,
        playerZ: 12.8,
        playerYaw: -Math.PI / 2, // Turned 180° East away from butcher stall
        zoneId: 'zone4_butcher_pink',
        isMoving: false,
        isLookingAtRaincoat: false,
      });
    }
    expect(director.porkLampsTeal).toBe(true);
    expect(director.raincoatVisible).toBe(true);
    expect(director.raincoatPillarIndex).toBe(0);

    // Raincoat BVH gaze mechanic: while staring at it, it stays motionless at pillar 0
    for (let step = 0; step < 10; step++) {
      t += 0.1;
      director.update({
        dt: 0.1,
        elapsedSec: t,
        playerX: 7.9,
        playerZ: 9.0,
        playerYaw: 0,
        zoneId: 'zone4_butcher_pink',
        isMoving: false,
        isLookingAtRaincoat: true,
      });
    }
    expect(director.raincoatPillarIndex).toBe(0);

    // Look away (>0.65s) -> advances closer by one pillar (0 -> 1)
    for (let step = 0; step < 8; step++) {
      t += 0.1;
      director.update({
        dt: 0.1,
        elapsedSec: t,
        playerX: 7.9,
        playerZ: 9.0,
        playerYaw: Math.PI,
        zoneId: 'zone4_butcher_pink',
        isMoving: false,
        isLookingAtRaincoat: false,
      });
    }
    expect(director.raincoatPillarIndex).toBe(1);

    // Phase 3: Acquire Emergency Exit Keycard at 管理處 -> Red-Line Emergency Escape begins!
    director.onAcquireExitKeycard();
    const keycardEvents = director.drainEvents();
    expect(director.phase).toBe(3);
    expect(director.hasExitKeycard).toBe(true);
    expect(director.redEmergencyActive).toBe(true);
    expect(keycardEvents.some((e) => e.type === 'red_emergency_activated')).toBe(true);

    // Player footstep schedules a 0.35s delayed wet rubber-boot footstep behind them
    director.onPlayerFootstep(t);
    let bootEchoFired = false;
    for (let step = 0; step < 5; step++) {
      t += 0.1;
      events = director.update({
        dt: 0.1,
        elapsedSec: t,
        playerX: 6.5,
        playerZ: 20.4,
        playerYaw: Math.PI / 2, // Facing West toward Southwest Emergency Exit
        zoneId: 'zone6_utility_forbidden',
        isMoving: true,
        isLookingAtRaincoat: false,
      });
      if (events.some((e) => e.type === 'delayed_boot_step')) bootEchoFired = true;
    }
    expect(bootEchoFired).toBe(true);
    expect(director.lastLightExtinguished).toBe(false);

    // If player uses 180° turn (or rotates) to look back behind them > 2.0s -> last light extinguishes
    let lastLightEvent = false;
    for (let step = 0; step < 22; step++) {
      t += 0.1;
      events = director.update({
        dt: 0.1,
        elapsedSec: t,
        playerX: 6.5,
        playerZ: 20.4,
        playerYaw: -Math.PI / 2, // Looking East (back down corridor away from exit)
        zoneId: 'zone6_utility_forbidden',
        isMoving: false,
        isLookingAtRaincoat: false,
      });
      if (events.some((e) => e.type === 'last_light_extinguished')) lastLightEvent = true;
    }
    expect(lastLightEvent).toBe(true);
    expect(director.lastLightExtinguished).toBe(true);

    // Push open Southwest Emergency Exit -> Phase 4 Po Lam Dawn Escape!
    expect(director.onTryEmergencyExit()).toBe(true);
    expect(director.phase).toBe(4);
    expect(director.getSubtitleZh()).toContain('清晨寶琳微光');
  });
});

describe('Stage 2 — Walkable Grid & BVH Line-of-Sight Verification', () => {
  const { width, depth, ceilingHeight } = mapData.meta.dimensions;
  const R = mapData.meta.player.radius;

  it('verifies all 5 Stage 2 core nodes and Raincoat alley waypoints are on connected walkable cells', () => {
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

    const requiredIds = [
      'int_floorplan_lightbox',
      'int_tcl_logbook',
      'int_butcher_scale',
      'int_management_window',
      'int_emergency_exit',
    ];

    for (const id of requiredIds) {
      const item = mapData.interactables.find((i) => i.id === id);
      expect(item, `Missing interactable ${id}`).toBeDefined();
      const ix = Math.floor(item!.position.x / step);
      const iz = Math.floor(item!.position.z / step);
      // Confirm either exact cell or immediate interaction neighborhood is BFS-connected
      let connected = visited.has(key(ix, iz));
      if (!connected) {
        const maxD2 = (item!.radius * 0.8) ** 2;
        for (const k of visited) {
          const vx = (Math.floor(k / 1000) + 0.5) * step;
          const vz = ((k % 1000) + 0.5) * step;
          if ((vx - item!.position.x) ** 2 + (vz - item!.position.z) ** 2 <= maxD2) {
            connected = true;
            break;
          }
        }
      }
      expect(connected, `Core node ${id} must be reachable via walkable grid`).toBe(true);
    }

    // Confirm all Raincoat waypoints down 日豐豆品 alley stand strictly in walkable open aisle
    for (const wp of RAINCOAT_WAYPOINTS) {
      const ix = Math.floor(wp.x / step);
      const iz = Math.floor(wp.z / step);
      expect(visited.has(key(ix, iz)), `Raincoat waypoint ${wp.pillarLabel} must be in walkable aisle`).toBe(true);
    }
  });

  it('verifies three-mesh-bvh line-of-sight detects unobstructed corridor sight and blocks sight through solid stalls', () => {
    const geo = BVHCollisionWorld.buildColliderGeometryFromBlocks(
      width,
      depth,
      ceilingHeight,
      mapData.blocks
    );
    const bvhWorld = new BVHCollisionWorld(geo, width, depth);

    // Clear sightline down 日豐豆品 narrow alley (X = 7.9)
    const alleyOrigin = new THREE.Vector3(7.9, 1.6, 8.8);
    const raincoatPt = new THREE.Vector3(RAINCOAT_WAYPOINTS[0].x, 1.35, RAINCOAT_WAYPOINTS[0].z);
    expect(bvhWorld.hasLineOfSight(alleyOrigin, raincoatPt)).toBe(true);

    // Blocked sightline across solid 友誠興 / 日豐豆品 stalls
    const blockedOrigin = new THREE.Vector3(12.6, 1.6, 12.0);
    expect(bvhWorld.hasLineOfSight(blockedOrigin, raincoatPt)).toBe(false);
  });
});
