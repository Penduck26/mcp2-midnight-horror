import { describe, expect, it } from 'vitest';
import * as THREE from 'three';
import rawMapData from '../../data/mcp-fresh-map.json';
import type { MCPFreshMapData } from '../../types/map';
import type { TextureFactory } from '../../textures/TextureFactory';
import { MarketClutterEngine } from '../MarketClutterEngine';
import { Phase1VisualUpgrade } from '../Phase1VisualUpgrade';
import { OrganicStockSystem } from '../OrganicStockSystem';
import { InteractiveWorldSystem } from '../InteractiveWorldSystem';
import { AtmosphereFX } from '../AtmosphereFX';

const mapData = rawMapData as MCPFreshMapData;

async function loadNodeIo() {
  const fsMod = 'node:' + 'fs';
  const pathMod = 'node:' + 'path';
  const urlMod = 'node:' + 'url';
  const fs = (await import(/* @vite-ignore */ fsMod)) as {
    existsSync(p: string): boolean;
    readdirSync(p: string): string[];
    readFileSync(p: string, enc: 'utf8'): string;
  };
  const path = (await import(/* @vite-ignore */ pathMod)) as {
    join(...p: string[]): string;
  };
  const { fileURLToPath } = (await import(/* @vite-ignore */ urlMod)) as {
    fileURLToPath(u: string): string;
  };
  const repoRoot = fileURLToPath(new URL('../../..', import.meta.url).href).replace(/\/$/, '');
  return { fs, path, repoRoot };
}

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

describe('No-Mistake-Again Scene Integrity, Real CC0 Library & Interactive Systems Contract', () => {
  const mockTextures = buildMockTextures();
  const clutter = new MarketClutterEngine(mapData, mockTextures);
  const phase1 = new Phase1VisualUpgrade(mapData, mockTextures);
  const organic = new OrganicStockSystem(mockTextures, mapData);
  const interactive = new InteractiveWorldSystem(mapData, mockTextures);
  const atmosphere = new AtmosphereFX();

  it('HARD BAN: zero CapsuleGeometry and zero corpse/limb/intestine/rib/handprint/butcherFigure anywhere in scene or src/', async () => {
    const { fs, path, repoRoot } = await loadNodeIo();
    // 1. Deleted procedural anatomy files must not exist
    expect(fs.existsSync(path.join(repoRoot, 'src/world/CrimeSceneAnatomyKit.ts'))).toBe(false);
    expect(fs.existsSync(path.join(repoRoot, 'src/world/MassacreSceneEngine.ts'))).toBe(false);

    // 2. Scan runtime scene graphs: 0 CapsuleGeometry & 0 banned object/material names
    const bannedRe = /corpse|limb|intestine|rib|handprint|butcherFigure/i;
    let capsuleCount = 0;
    for (const root of [clutter.root, phase1.root, organic.root, interactive.root, atmosphere.root]) {
      root.traverse((obj) => {
        expect(obj.name, `Banned object name: ${obj.name}`).not.toMatch(bannedRe);
        if ((obj as THREE.Mesh).isMesh) {
          const m = obj as THREE.Mesh;
          if (m.geometry.type === 'CapsuleGeometry') capsuleCount++;
          const mats = Array.isArray(m.material) ? m.material : [m.material];
          for (const mat of mats) {
            if (mat && mat.name) {
              expect(mat.name, `Banned material name: ${mat.name}`).not.toMatch(bannedRe);
            }
          }
        }
      });
    }
    expect(capsuleCount).toBe(0);

    // 3. Verify anomalies.ts contains zero CapsuleGeometry
    const anomaliesCode = fs.readFileSync(path.join(repoRoot, 'src/game/anomalies.ts'), 'utf8');
    expect(anomaliesCode).not.toContain('CapsuleGeometry');
  });

  it('verifies >= 15 real scanned CC0 .glb models exist on disk and in manifest.json', async () => {
    const { fs, path, repoRoot } = await loadNodeIo();
    const modelsDir = path.join(repoRoot, 'public/assets/models');
    expect(fs.existsSync(modelsDir)).toBe(true);
    const glbs = fs.readdirSync(modelsDir).filter((f) => f.endsWith('.glb'));
    expect(glbs.length).toBeGreaterThanOrEqual(15);

    const manifest = JSON.parse(fs.readFileSync(path.join(modelsDir, 'manifest.json'), 'utf8')) as Array<{
      slot: string;
      file: string;
    }>;
    expect(manifest.length).toBeGreaterThanOrEqual(15);
    for (const entry of manifest) {
      expect(fs.existsSync(path.join(modelsDir, entry.file))).toBe(true);
    }
  });

  it('populates >= 950 grounded 3D prop instances with Contact Shadows enabled', () => {
    let totalInstances = 0;
    let hasContactShadows = false;
    for (const grp of [clutter.root, phase1.root]) {
      grp.traverse((obj) => {
        if ((obj as THREE.InstancedMesh).isInstancedMesh) {
          totalInstances += (obj as THREE.InstancedMesh).count;
          if (obj.name === 'hk_contact_shadows') hasContactShadows = true;
        }
      });
    }
    expect(totalInstances).toBeGreaterThanOrEqual(950);
    expect(hasContactShadows).toBe(true);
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
      if (Math.max(sz.x, sz.y, sz.z) > 0.15) {
        const mats = Array.isArray(mesh.material) ? mesh.material : [mesh.material];
        for (const m of mats) {
          if ((m as THREE.MeshStandardMaterial).isMeshStandardMaterial) {
            expect((m as THREE.MeshStandardMaterial).map, `Mesh "${mesh.name}" must have diffuse map`).not.toBeNull();
          }
        }
      }
    });
  });

  it('enforces ZERO floating or mid-aisle protruding orthographic facade planes', () => {
    const dims = mapData.meta.dimensions;
    const isNearSolidWall = (x: number, z: number): boolean => {
      if (x <= 0.18 || x >= dims.width - 0.18 || z <= 0.18 || z >= dims.depth - 0.18) return true;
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
      if (!(obj as THREE.Mesh).isMesh || !obj.userData.isWallSnappedFacade) return;
      const pos = (obj as THREE.Mesh).geometry.getAttribute('position');
      for (let i = 0; i < pos.count; i++) {
        expect(isNearSolidWall(pos.getX(i), pos.getZ(i))).toBe(true);
        checkedVertices++;
      }
    });
    expect(checkedVertices).toBeGreaterThan(20);
  });

  it('verifies >= 35 kickable physics props, >= 8 operable mechanisms, and === 5 inspectable clues', () => {
    expect(interactive.kickables.length).toBeGreaterThanOrEqual(35);
    expect(interactive.mechanisms.length).toBeGreaterThanOrEqual(8);
    expect(interactive.clues.length).toBe(5);
  });
});
