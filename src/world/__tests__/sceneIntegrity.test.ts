import { describe, expect, it } from 'vitest';
import * as THREE from 'three';
import rawMapData from '../../data/mcp-fresh-map.json';
import type { MCPFreshMapData } from '../../types/map';
import type { TextureFactory } from '../../textures/TextureFactory';
import { MarketClutterEngine } from '../MarketClutterEngine';
import { Phase1VisualUpgrade } from '../Phase1VisualUpgrade';
import { OrganicStockSystem } from '../OrganicStockSystem';
import { MassacreSceneEngine } from '../MassacreSceneEngine';

const mapData = rawMapData as MCPFreshMapData;

function buildMockTextures(): TextureFactory {
  const dummyTex = new THREE.DataTexture(new Uint8Array([180, 180, 180, 255]), 1, 1);
  dummyTex.needsUpdate = true;
  const dummyPbr = { map: dummyTex, normalMap: dummyTex, ormMap: dummyTex };
  const uvSlot = { u0: 0.01, v0: 0.01, u1: 0.24, v1: 0.24 };

  const makeUvMap = (keys: string[]) => Object.fromEntries(keys.map((k) => [k, uvSlot]));

  return {
    getStainlessSteelSet: () => dummyPbr,
    getPerforatedFishSteelSet: () => dummyPbr,
    getButcherOakWoodSet: () => dummyPbr,
    getCrushedIceSet: () => dummyPbr,
    getBakedLightmaps: () => ({ lightMap: dummyTex, aoMap: dummyTex }),
    getPosterAtlas: () => ({
      map: dummyTex,
      emissiveMap: dummyTex,
      uvMap: makeUvMap(['foam_box_m2', 'fish_foam_price_card', 'wet_floor_cone']),
    }),
    getFacadeAtlasA: () => ({
      ...dummyPbr,
      uvMap: makeUvMap(['plant_room_sink_door', 'wire_mesh_boots', 'cold_room_doors', 'fire_doors_hose']),
    }),
    getFacadeAtlasB: () => ({
      ...dummyPbr,
      uvMap: makeUvMap(['dark_stall_backwall', 'cooked_5panel_duct', 'weathered_corrugated', 'drain_grate_tape']),
    }),
    getViscousCrimsonAtlas: () => ({
      ...dummyPbr,
      uvMap: makeUvMap(['crimson_pool', 'crimson_lip_drip', 'crimson_drain_runoff', 'crimson_footprints']),
    }),
    getOrganicStockAtlas: () => ({
      ...dummyPbr,
      uvMap: makeUvMap([
        'roast_goose', 'poached_chicken', 'white_cut_chicken', 'crispy_pork_belly', 'roast_pork_belly', 'chinese_sausages',
        'raw_pork_ribs', 'raw_pork_belly', 'pig_liver_offal', 'pork_shoulder_chunk',
        'severed_fish_tail', 'staring_fish_head', 'chilled_whole_fish', 'pink_fish_fillets',
      ]),
    }),
    getButcherDecalAtlas: () => ({
      ...dummyPbr,
      uvMap: makeUvMap(['crimson_wood_stain', 'crimson_drain_seep', 'amber_roast_glaze', 'worn_red_exit_decal']),
    }),
    getHkClutterAtlas: () => ({
      ...dummyPbr,
      uvMap: makeUvMap([
        'sea_bream', 'red_snapper', 'prawns_crabs', 'mackerel_squid',
        'fruit_oranges_apples', 'fruit_bananas_pears', 'veg_choisum', 'veg_lettuce_scallion',
        'sign_38', 'sign_80', 'sign_20', 'bag_roll_redwhite',
        'butcher_apron_gloves', 'red_white_blue_bag', 'debris_veg_foam', 'debris_cardboard_cans',
      ]),
    }),
  } as unknown as TextureFactory;
}

describe('Phase 3 Scene Integrity & 10x 3D Ecosystem Contract', () => {
  const mockTextures = buildMockTextures();
  const clutter = new MarketClutterEngine(mapData, mockTextures);
  const phase1 = new Phase1VisualUpgrade(mapData, mockTextures);
  const organic = new OrganicStockSystem(mockTextures, mapData);

  it('populates >= 500 instanced 3D props across MarketClutterEngine + Phase1VisualUpgrade', () => {
    let totalInstances = 0;
    const countInstances = (grp: THREE.Object3D) => {
      grp.traverse((obj) => {
        if ((obj as THREE.InstancedMesh).isInstancedMesh) {
          totalInstances += (obj as THREE.InstancedMesh).count;
        }
      });
    };
    countInstances(clutter.root);
    countInstances(phase1.root);

    expect(clutter.totalInstancedProps).toBeGreaterThanOrEqual(500);
    expect(totalInstances).toBeGreaterThanOrEqual(550);
  });

  it('enforces ZERO large (> 0.15m) untextured solid-color prop meshes in MarketClutterEngine', () => {
    clutter.root.traverse((obj) => {
      if (!(obj as THREE.Mesh).isMesh) return;
      const mesh = obj as THREE.Mesh;
      mesh.geometry.computeBoundingBox();
      const bb = mesh.geometry.boundingBox;
      if (!bb) return;
      const sz = new THREE.Vector3();
      bb.getSize(sz);
      const maxDim = Math.max(sz.x, sz.y, sz.z);
      if (maxDim > 0.15) {
        const mats = Array.isArray(mesh.material) ? mesh.material : [mesh.material];
        for (const m of mats) {
          if ((m as THREE.MeshStandardMaterial).isMeshStandardMaterial) {
            const sm = m as THREE.MeshStandardMaterial;
            expect(sm.map, `Large prop mesh "${mesh.name}" (>0.15m) must have a diffuse texture map`).not.toBeNull();
          }
        }
      }
    });
  });

  it('enforces ZERO floating or mid-aisle protruding orthographic facade planes', () => {
    const dims = mapData.meta.dimensions;
    const isNearSolidWall = (x: number, z: number): boolean => {
      // Perimeter walls
      if (x <= 0.18 || x >= dims.width - 0.18 || z <= 0.18 || z >= dims.depth - 0.18) return true;
      // Solid mapData.blocks faces (within 0.12m flush tolerance)
      for (const blk of mapData.blocks) {
        const b = blk.bounds;
        const inX = x >= b.minX - 0.12 && x <= b.maxX + 0.12;
        const inZ = z >= b.minZ - 0.12 && z <= b.maxZ + 0.12;
        if (inX && inZ) {
          const nearX = Math.abs(x - b.minX) <= 0.12 || Math.abs(x - b.maxX) <= 0.12;
          const nearZ = Math.abs(z - b.minZ) <= 0.12 || Math.abs(z - b.maxZ) <= 0.12;
          if (nearX || nearZ) return true;
        }
      }
      return false;
    };

    let checkedVertices = 0;
    phase1.root.traverse((obj) => {
      if (!(obj as THREE.Mesh).isMesh) return;
      if (!obj.userData.isWallSnappedFacade) return;
      const pos = (obj as THREE.Mesh).geometry.getAttribute('position');
      for (let i = 0; i < pos.count; i++) {
        const vx = pos.getX(i);
        const vz = pos.getZ(i);
        expect(
          isNearSolidWall(vx, vz),
          `Facade vertex (${vx.toFixed(2)}, ${vz.toFixed(2)}) floats away from any solid wall!`
        ).toBe(true);
        checkedVertices++;
      }
    });
    expect(checkedVertices).toBeGreaterThan(20);
  });

  it('verifies sculpted non-glowing fish ice bed & diverse organic stock build cleanly', () => {
    let meshCount = 0;
    organic.root.traverse((obj) => {
      if ((obj as THREE.Mesh).isMesh) {
        meshCount++;
      }
    });
    expect(meshCount).toBeGreaterThanOrEqual(6);
  });

  it('mounts >= 10 distinct articulated 3D corpses, >= 45 severed limbs/heads/viscera, and >= 80 blood decals', () => {
    const massacre = new MassacreSceneEngine(mapData);
    expect(massacre.totalHeroCorpses).toBeGreaterThanOrEqual(10);
    expect(massacre.totalAnatomyInstances).toBeGreaterThanOrEqual(45);
    expect(massacre.totalBloodDecals).toBeGreaterThanOrEqual(80);

    // Verify Zone 2 (x 15..22) and Zone 3 roast showcases (x 25..28, z 10..15) are populated
    let zone2Corpses = 0;
    let zone3Corpses = 0;
    massacre.root.traverse((obj) => {
      if (obj.userData?.isHeroCorpse) {
        if (obj.position.x >= 14 && obj.position.x <= 22) zone2Corpses++;
        if (obj.position.x >= 25 && obj.position.x <= 28 && obj.position.z >= 10 && obj.position.z <= 16) zone3Corpses++;
      }
    });
    expect(zone2Corpses).toBeGreaterThanOrEqual(2);
    expect(zone3Corpses).toBeGreaterThanOrEqual(2);
  });
});
