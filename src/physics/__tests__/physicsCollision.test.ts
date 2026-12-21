import { describe, expect, it } from 'vitest';
import * as THREE from 'three';
import rawMapData from '../../data/mcp-fresh-map.json';
import type { MCPFreshMapData } from '../../types/map';
import type { TextureFactory } from '../../textures/TextureFactory';
import {
  MarketPhysicsWorld,
  getVerifiedSolidCounters,
  snapWallPropToSolidWall,
} from '../MarketPhysicsWorld';
import { MarketClutterEngine } from '../../world/MarketClutterEngine';
import { Phase1VisualUpgrade } from '../../world/Phase1VisualUpgrade';
import { InteractiveWorldSystem } from '../../world/InteractiveWorldSystem';

const mapData = rawMapData as MCPFreshMapData;

function buildMockTextures(): TextureFactory {
  const dummyTex = new THREE.DataTexture(new Uint8Array([180, 180, 180, 255]), 1, 1);
  dummyTex.needsUpdate = true;
  const dummyPbr = { map: dummyTex, normalMap: dummyTex, ormMap: dummyTex };
  const uvSlot = { u0: 0.01, v0: 0.01, u1: 0.24, v1: 0.24 };
  const mk = (keys: string[]) => Object.fromEntries(keys.map((k) => [k, uvSlot]));
  return {
    getStainlessSteelSet: () => dummyPbr,
    getPerforatedFishSteelSet: () => dummyPbr,
    getButcherOakWoodSet: () => dummyPbr,
    getCrushedIceSet: () => dummyPbr,
    getBakedLightmaps: () => ({ lightMap: dummyTex, aoMap: dummyTex }),
    getPosterAtlas: () => ({ map: dummyTex, emissiveMap: dummyTex, uvMap: mk(['foam_box_m2', 'fish_foam_price_card', 'wet_floor_cone']) }),
    getFacadeAtlasA: () => ({ ...dummyPbr, uvMap: mk(['plant_room_sink_door', 'wire_mesh_boots', 'cold_room_doors', 'fire_doors_hose']) }),
    getFacadeAtlasB: () => ({ ...dummyPbr, uvMap: mk(['dark_stall_backwall', 'cooked_5panel_duct', 'weathered_corrugated', 'drain_grate_tape']) }),
    getViscousCrimsonAtlas: () => ({ ...dummyPbr, uvMap: mk(['crimson_pool', 'crimson_lip_drip', 'crimson_drain_runoff', 'crimson_footprints']) }),
    getHkClutterAtlas: () => ({
      ...dummyPbr,
      uvMap: mk([
        'sea_bream', 'red_snapper', 'prawns_crabs', 'mackerel_squid',
        'fruit_oranges_apples', 'fruit_bananas_pears', 'veg_choisum', 'veg_lettuce_scallion',
        'sign_38', 'sign_80', 'sign_20', 'bag_roll_redwhite',
        'butcher_apron_gloves', 'red_white_blue_bag', 'debris_veg_foam', 'debris_cardboard_cans',
      ]),
    }),
  } as unknown as TextureFactory;
}

describe('cannon-es Rigid-Body Physics, Wall-Snap & 4-Corner Countertop Lock', () => {
  it('ANTI-CLIPPING: kicking a rigid-body crate at 6 m/s into a solid wall bounces back and never penetrates wall or floor', () => {
    const physics = new MarketPhysicsWorld(mapData);
    expect(physics.staticWallCount).toBeGreaterThanOrEqual(20);

    // Place crate in corridor at x=24.0, z=12.8 facing b_z3_chaohing_roast solid west wall (minX = 25.2)
    const wallX = 25.2;
    const crateMesh = new THREE.Mesh(new THREE.BoxGeometry(0.46, 0.28, 0.34));
    const entry = physics.addDynamicBoxProp({
      id: 'test_kick_crate',
      mesh: crateMesh,
      x: 24.0,
      y: 0,
      z: 12.8,
      size: [0.46, 0.28, 0.34],
      mass: 2.5,
      materialKind: 'plastic',
    });

    physics.preSettle(30);
    entry.body.wakeUp();
    entry.body.velocity.set(6.0, 0.4, 0); // 6 m/s straight into solid wall at x=25.2

    let maxXSeen = -Infinity;
    let bounced = false;
    const dummyPlayer = new THREE.Vector3(20.0, 0, 12.8);

    for (let frame = 0; frame < 120; frame++) {
      physics.step(1 / 60, dummyPlayer);
      maxXSeen = Math.max(maxXSeen, entry.body.position.x);
      if (entry.body.velocity.x < -0.1) bounced = true;
      // Never penetrate past the solid wall face
      expect(entry.body.position.x).toBeLessThan(wallX);
      // Never sink beneath floor
      expect(entry.body.position.y - entry.halfHeight).toBeGreaterThanOrEqual(-0.025);
    }

    expect(bounced).toBe(true);
    expect(maxXSeen).toBeLessThan(wallX);
    expect(entry.body.position.y - entry.halfHeight).toBeGreaterThanOrEqual(-0.02);
  });

  it('ZERO FLOATING WALL PROPS: every fire hose reel, breaker box, and exhaust fan is snapped flush to a solid wall', () => {
    const tex = buildMockTextures();
    const phase1 = new Phase1VisualUpgrade(mapData, tex);
    const clutter = new MarketClutterEngine(mapData, tex);
    const interactive = new InteractiveWorldSystem(mapData, tex);

    let checkedWallProps = 0;
    const checkPosOnWall = (x: number, y: number, z: number, label: string, maxDist = 0.14) => {
      const snap = snapWallPropToSolidWall(mapData, x, y, z, 0.35, 0);
      expect(snap, `Wall prop "${label}" at (${x.toFixed(2)}, ${z.toFixed(2)}) has no solid wall within 0.35m!`).not.toBeNull();
      expect(snap!.wallDist, `Wall prop "${label}" floating ${snap!.wallDist.toFixed(3)}m off wall`).toBeLessThanOrEqual(maxDist);
      checkedWallProps++;
    };

    const m = new THREE.Matrix4();
    const p = new THREE.Vector3();

    for (const root of [phase1.root, clutter.root, interactive.root]) {
      root.updateMatrixWorld(true);
      root.traverse((obj) => {
        if (!obj.userData.isWallMountedProp) return;
        if ((obj as THREE.InstancedMesh).isInstancedMesh) {
          const im = obj as THREE.InstancedMesh;
          for (let i = 0; i < im.count; i++) {
            im.getMatrixAt(i, m);
            p.setFromMatrixPosition(m);
            checkPosOnWall(p.x, p.y, p.z, `${im.name}[${i}]`);
          }
        } else {
          obj.getWorldPosition(p);
          checkPosOnWall(p.x, p.y, p.z, obj.name);
        }
      });
    }

    expect(checkedWallProps).toBeGreaterThanOrEqual(8);
  });

  it('ZERO OVERHANGING COUNTERTOP PROPS: all 4 XZ corners of every soup pot and takeaway stack lie strictly inside a solid counter (or grounded at y=0)', () => {
    const tex = buildMockTextures();
    const clutter = new MarketClutterEngine(mapData, tex);
    const counters = getVerifiedSolidCounters(mapData);

    const checkInst = (name: string, halfExtent: number) => {
      const im = clutter.root.getObjectByName(name) as THREE.InstancedMesh | undefined;
      expect(im, `Missing ${name}`).toBeDefined();
      const m = new THREE.Matrix4();
      const pos = new THREE.Vector3();
      const q = new THREE.Quaternion();
      const sc = new THREE.Vector3();

      for (let i = 0; i < im!.count; i++) {
        im!.getMatrixAt(i, m);
        m.decompose(pos, q, sc);
        if (pos.y <= 0.05) continue; // grounded on floor

        const r = halfExtent * Math.max(sc.x, sc.z);
        const corners: Array<[number, number]> = [
          [pos.x - r, pos.z - r],
          [pos.x + r, pos.z - r],
          [pos.x - r, pos.z + r],
          [pos.x + r, pos.z + r],
        ];
        const insideCounter = counters.some((c) =>
          corners.every(([cx, cz]) => cx >= c.minX && cx <= c.maxX && cz >= c.minZ && cz <= c.maxZ)
        );
        expect(
          insideCounter,
          `${name}[${i}] at (${pos.x.toFixed(2)}, ${pos.y.toFixed(2)}, ${pos.z.toFixed(2)}) overhangs counter edge!`
        ).toBe(true);
      }
    };

    checkInst('hk_soup_pots', 0.16);
    checkInst('hk_takeaway_stacks', 0.12);
  });

  it('ZERO HANGING CLIP: every hanging spring scale maintains >= 0.50m clearance from all hanging red lamps and blocks', () => {
    const tex = buildMockTextures();
    const clutter = new MarketClutterEngine(mapData, tex);
    const interactive = new InteractiveWorldSystem(mapData, tex);

    const scales = clutter.root.getObjectByName('hk_hanging_scales') as THREE.InstancedMesh | undefined;
    expect(scales).toBeDefined();
    const m = new THREE.Matrix4();
    const pos = new THREE.Vector3();

    for (let i = 0; i < scales!.count; i++) {
      scales!.getMatrixAt(i, m);
      pos.setFromMatrixPosition(m);
      for (const sp of interactive.swingProps) {
        const d = Math.hypot(pos.x - sp.basePos.x, pos.z - sp.basePos.z);
        expect(d, `Hanging scale[${i}] too close (${d.toFixed(2)}m) to red lamp ${sp.mesh.name}`).toBeGreaterThanOrEqual(0.5);
      }
      for (const blk of mapData.blocks) {
        const b = blk.bounds;
        const inside = pos.x >= b.minX && pos.x <= b.maxX && pos.z >= b.minZ && pos.z <= b.maxZ;
        expect(inside, `Hanging scale[${i}] clips inside block ${blk.id}`).toBe(false);
      }
    }
  });

  it('EXTERIOR 3D NIGHT STREET + LIVING PHENOMENA: perimeter glass/gates, 3D Kowloon street, CCTV shader & ballast engine step cleanly', async () => {
    const tex = buildMockTextures();
    const { PerimeterWindowFacade } = await import('../../world/PerimeterWindowFacade');
    const { ExteriorNightStreet3D } = await import('../../world/ExteriorNightStreet3D');
    const { LivingMarketPhenomena } = await import('../../world/LivingMarketPhenomena');

    const facade = new PerimeterWindowFacade(mapData, tex);
    expect(facade.glassBayCount).toBeGreaterThanOrEqual(6);
    expect(facade.gateBayCount).toBeGreaterThanOrEqual(5);

    const street = new ExteriorNightStreet3D(mapData, tex);
    expect(street.totalStreetInstances).toBeGreaterThanOrEqual(80);

    const living = new LivingMarketPhenomena();
    expect(living.leakPoints.length).toBeGreaterThanOrEqual(14);
    expect(living.ballastChannels.length).toBeGreaterThanOrEqual(4);

    const playerPos = new THREE.Vector3(18, 0, 10);
    for (let f = 0; f < 120; f++) {
      facade.update(f / 60);
      living.update(1 / 60, f / 60, playerPos);
    }
    expect(living.getBallastBrightness('zone6_green_cage')).toBeGreaterThanOrEqual(0);
    expect(living.getBallastBrightness('zone6_green_cage')).toBeLessThanOrEqual(1.1);
  });

  it('ANTI-PRIMITIVE & STORM POLISH: zero exterior ConeGeometry, >= 150 real 3D produce, 3000 GPU rain streaks, and ElectricalHorrorDirector blackouts + green/red shift', async () => {
    const tex = buildMockTextures();
    const { ExteriorNightStreet3D } = await import('../../world/ExteriorNightStreet3D');
    const { ExteriorStormSystem } = await import('../../world/ExteriorStormSystem');
    const { ElectricalHorrorDirector } = await import('../../world/ElectricalHorrorDirector');
    const { ProduceStockSystem } = await import('../../world/ProduceStockSystem');

    // 1. ZERO raw ConeGeometry streetlamp triangles in ExteriorNightStreet3D
    const street = new ExteriorNightStreet3D(mapData, tex);
    let coneCount = 0;
    street.root.traverse((o) => {
      if ((o as THREE.Mesh).isMesh && (o as THREE.Mesh).geometry.type === 'ConeGeometry') {
        coneCount++;
      }
    });
    expect(coneCount, 'ExteriorNightStreet3D must NOT use raw ConeGeometry!').toBe(0);

    // 2. ExteriorStormSystem: 3,000 GPU rain streaks step cleanly
    const storm = new ExteriorStormSystem(mapData, street.lampHeadPositions);
    expect(storm.streakCount).toBe(3000);
    for (let f = 0; f < 60; f++) {
      storm.update(f / 60);
    }
    expect(storm.currentWindStrength).toBeGreaterThan(0);

    // 3. ElectricalHorrorDirector: verifies blackout (intensityMult === 0), recovery to 100% LIT, and green/red shift over 80s
    const elec = new ElectricalHorrorDirector();
    let sawBlackout = false;
    let sawRecoveryAfterBlackout = false;
    let sawRedShift = false;
    for (let f = 0; f < 1600; f++) {
      elec.update(0.05, f * 0.05);
      const z6 = elec.getZoneModulation('zone6_utility_forbidden');
      if (z6.intensityMult === 0) sawBlackout = true;
      if (sawBlackout && z6.intensityMult >= 0.99) sawRecoveryAfterBlackout = true;
      if (z6.overrideColor && z6.overrideColor.r > 0.7 && z6.overrideColor.g < 0.2) sawRedShift = true;
    }
    expect(sawBlackout, 'ElectricalHorrorDirector must trigger real zone blackouts').toBe(true);
    expect(sawRecoveryAfterBlackout, 'ElectricalHorrorDirector must recover to 100% LIT after blackout').toBe(true);
    expect(sawRedShift, 'ElectricalHorrorDirector must trigger green->red anomaly color shifts').toBe(true);

    // 4. ProduceStockSystem: >= 150 real 3D scanned produce instances across Zone 2 & Zone 5
    const produce = new ProduceStockSystem(mapData);
    expect(produce.placements.length).toBeGreaterThanOrEqual(150);
  });
});


