import { describe, expect, it } from 'vitest';
import * as THREE from 'three';
import rawMapData from '../data/mcp-fresh-map.json';
import type { MCPFreshMapData } from '../types/map';
import {
  assignBlockLightmapUV1,
  assignGlobalLightmapUV1,
  CEILING_LM_RECT,
  FLOOR_LM_RECT,
  getBlockSubSlotRect,
  getPerimeterWallRect,
  type LightmapUVRect,
} from '../world/LightmapUVLayout';
import { mergeAndDispose, prepareForMerge } from '../world/GeometryUtils';
import { createWetFloorMaterial } from '../shaders/WetFloorMaterial';
import { createVolumetricConeMaterial } from '../shaders/VolumetricConeMaterial';
import { OrganicStockSystem } from '../world/OrganicStockSystem';
import type { TextureFactory } from '../textures/TextureFactory';

interface MinimalDirent {
  name: string;
  isDirectory(): boolean;
}

interface MinimalFs {
  existsSync(p: string): boolean;
  readdirSync(p: string, opts: { withFileTypes: true }): MinimalDirent[];
  readFileSync(p: string): Uint8Array;
  readFileSync(p: string, encoding: 'utf8'): string;
}

interface MinimalPath {
  join(...parts: string[]): string;
  relative(from: string, to: string): string;
  basename(p: string): string;
}

async function loadNodeIo(): Promise<{ fs: MinimalFs; path: MinimalPath; repoRoot: string }> {
  const fsMod = 'node:' + 'fs';
  const pathMod = 'node:' + 'path';
  const urlMod = 'node:' + 'url';
  const fs = (await import(/* @vite-ignore */ fsMod)) as unknown as MinimalFs;
  const path = (await import(/* @vite-ignore */ pathMod)) as unknown as MinimalPath;
  const { fileURLToPath } = (await import(/* @vite-ignore */ urlMod)) as {
    fileURLToPath(u: string): string;
  };
  const repoRoot = fileURLToPath(new URL('../..', import.meta.url).href).replace(/\/$/, '');
  return { fs, path, repoRoot };
}

function walkFiles(fs: MinimalFs, path: MinimalPath, dir: string): string[] {
  const results: string[] = [];
  if (!fs.existsSync(dir)) return results;
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    if (entry.name === 'node_modules' || entry.name === '.git' || entry.name === 'dist') continue;
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) {
      results.push(...walkFiles(fs, path, full));
    } else {
      results.push(full);
    }
  }
  return results;
}

function asciiSlice(bytes: Uint8Array, start: number, end: number): string {
  let out = '';
  for (let i = start; i < end; i++) {
    out += String.fromCharCode(bytes[i]);
  }
  return out;
}

const mapData = rawMapData as MCPFreshMapData;

describe('GRAPHICS_UPGRADE_CONTRACT Hard Bans & Privacy Hygiene', () => {
  it('enforces HB-01 & HB-02: zero dead-fish ceiling or wireframe:true anywhere in runtime src/', async () => {
    const { fs, path, repoRoot } = await loadNodeIo();
    const srcFiles = walkFiles(fs, path, path.join(repoRoot, 'src')).filter(
      (f) => f.endsWith('.ts') && !f.includes('__tests__')
    );
    expect(srcFiles.length).toBeGreaterThan(10);

    for (const file of srcFiles) {
      const code = fs.readFileSync(file, 'utf8');
      const rel = path.relative(repoRoot, file);
      expect(code, `${rel} must not contain wireframe: true`).not.toMatch(/wireframe\s*:\s*true/);
      expect(code, `${rel} must not contain illustrated_ceiling`).not.toContain('illustrated_ceiling');
      expect(code, `${rel} must not contain HONGKONG DAILY PRESS`).not.toContain('HONGKONG DAILY PRESS');
    }
  });

  it('guarantees zero user-uploaded private reference photos exist inside the repository', async () => {
    const { fs, path, repoRoot } = await loadNodeIo();
    const allRepoFiles = walkFiles(fs, path, repoRoot);
    const bannedPatterns = [
      'zqqPh-22TncI0DBW8iYXXifoV3J',
      'W9SuO8gwX6icEbhX5NDqibim5phtdsl5F',
      '0p0u9tPUyoiDXPVZ-Z7f_ydcFSdp5ujn',
      'hanging-siu-mei-roasted-meat',
      'Screenshot_20261220_',
    ];

    for (const file of allRepoFiles) {
      const base = path.basename(file);
      for (const pat of bannedPatterns) {
        expect(base, `Private reference file leaked into repo: ${file}`).not.toContain(pat);
      }
    }

    const gitignore = fs.readFileSync(path.join(repoRoot, '.gitignore'), 'utf8');
    expect(gitignore).toContain('upload/');
    expect(gitignore).toContain('raw-refs/');
  });
});

describe('Photorealistic 1024px PBR, Nano Banana 3 Organic Cutouts & 2K Baked Lightmaps', () => {
  const expectedPbrSets = [
    'floor_checkered_1k',
    'floor_radial_1k',
    'wall_mosaic_1k',
    'wall_retro_relief_1k',
    'wall_subway_grime_1k',
    'ceiling_concrete_1k',
    'metal_shutter_1k',
    'metal_corrugated_1k',
    'metal_stainless_1k',
    'metal_perforated_fish_1k',
    'wood_butcher_oak_1k',
    'wood_red_fretwork_1k',
    'props_wire_acrylic_1k',
    'organic_stock_1k',
    'butcher_decals_1k',
  ];

  it('ships valid RIFF/WEBP Albedo + Normal + ORM maps for all 15 PBR/cutout/decal sets and 2K GI/AO lightmaps within budget', async () => {
    const { fs, path, repoRoot } = await loadNodeIo();
    let totalPublicBytes = 0;

    for (const setName of expectedPbrSets) {
      for (const suffix of ['albedo', 'normal', 'orm']) {
        const p = path.join(repoRoot, 'public/textures/pbr', `${setName}_${suffix}.webp`);
        expect(fs.existsSync(p), `Missing PBR texture: ${p}`).toBe(true);
        const buf = fs.readFileSync(p);
        expect(buf.byteLength).toBeGreaterThan(512);
        expect(asciiSlice(buf, 0, 4)).toBe('RIFF');
        expect(asciiSlice(buf, 8, 12)).toBe('WEBP');
        totalPublicBytes += buf.byteLength;
      }
    }

    for (const lmFile of ['market_gi_lm.webp', 'market_ao.webp']) {
      const lp = path.join(repoRoot, 'public/lightmaps', lmFile);
      expect(fs.existsSync(lp), `Missing baked lightmap: ${lp}`).toBe(true);
      const buf = fs.readFileSync(lp);
      expect(buf.byteLength).toBeGreaterThan(4096);
      expect(asciiSlice(buf, 0, 4)).toBe('RIFF');
      expect(asciiSlice(buf, 8, 12)).toBe('WEBP');
      totalPublicBytes += buf.byteLength;
    }

    // Strict asset size budget (< 9 MB for textures + lightmaps so dist/ stays well under 12 MB)
    expect(totalPublicBytes).toBeLessThan(9 * 1024 * 1024);
  });
});

describe('Deterministic Non-Overlapping UV2 (uv1) GI Lightmap Atlas & Shaders', () => {
  it('allocates 100% disjoint [0, 1] UV1 islands across floor, ceiling, 4 perimeter walls, and 290 block sub-faces', () => {
    const rects: Array<{ label: string; r: LightmapUVRect }> = [
      { label: 'floor', r: FLOOR_LM_RECT },
      { label: 'ceiling', r: CEILING_LM_RECT },
      { label: 'perim_0', r: getPerimeterWallRect(0) },
      { label: 'perim_1', r: getPerimeterWallRect(1) },
      { label: 'perim_2', r: getPerimeterWallRect(2) },
      { label: 'perim_3', r: getPerimeterWallRect(3) },
    ];

    const totalBlocks = mapData.blocks.length;
    for (let b = 0; b < totalBlocks; b++) {
      for (let sub = 0; sub < 10; sub++) {
        rects.push({
          label: `blk_${b}_sub_${sub}`,
          r: getBlockSubSlotRect(b, totalBlocks, sub),
        });
      }
    }

    for (const item of rects) {
      expect(item.r.u0).toBeGreaterThanOrEqual(0);
      expect(item.r.v0).toBeGreaterThanOrEqual(0);
      expect(item.r.u1).toBeLessThanOrEqual(1);
      expect(item.r.v1).toBeLessThanOrEqual(1);
      expect(item.r.u1).toBeGreaterThan(item.r.u0);
      expect(item.r.v1).toBeGreaterThan(item.r.v0);
    }

    for (let i = 0; i < rects.length; i++) {
      const a = rects[i].r;
      for (let j = i + 1; j < rects.length; j++) {
        const b = rects[j].r;
        const overlaps = a.u0 < b.u1 && a.u1 > b.u0 && a.v0 < b.v1 && a.v1 > b.v0;
        expect(overlaps, `UV1 lightmap overlap between ${rects[i].label} and ${rects[j].label}`).toBe(
          false
        );
      }
    }
  });

  it('preserves uv1 attributes through prepareForMerge and mergeAndDispose', () => {
    const dims = mapData.meta.dimensions;
    const g1 = prepareForMerge(new THREE.BoxGeometry(2, 2, 2), new THREE.Vector3(6, 1, 6));
    assignBlockLightmapUV1(g1, mapData.blocks[0], 0, mapData.blocks.length);

    const g2 = prepareForMerge(new THREE.PlaneGeometry(4, 4), new THREE.Vector3(10, 0, 10));
    assignGlobalLightmapUV1(g2, 'floor', dims);

    const merged = mergeAndDispose([g1, g2]);
    expect(merged).not.toBeNull();
    const uv1 = merged!.getAttribute('uv1');
    expect(uv1).toBeDefined();
    expect(uv1.itemSize).toBe(2);
    for (let i = 0; i < uv1.count; i++) {
      expect(uv1.getX(i)).toBeGreaterThanOrEqual(0);
      expect(uv1.getX(i)).toBeLessThanOrEqual(1);
      expect(uv1.getY(i)).toBeGreaterThanOrEqual(0);
      expect(uv1.getY(i)).toBeLessThanOrEqual(1);
    }
  });

  it('configures WetFloorMaterial, VolumetricConeMaterial, and Phase 2 OrganicStockSystem cleaver hook', () => {
    const wetHandle = createWetFloorMaterial({ roughness: 1.0 }, 'test_wet_floor');
    expect(wetHandle.material).toBeInstanceOf(THREE.MeshStandardMaterial);
    expect(wetHandle.uniforms.uEmitterPosRadius.value).toHaveLength(8);
    expect(wetHandle.uniforms.uPuddleStrength.value).toBeCloseTo(1.0, 3);

    const coneMat = createVolumetricConeMaterial('#2EE5B8', 0.08, 1.9);
    expect(coneMat.transparent).toBe(true);
    expect(coneMat.depthWrite).toBe(false);
    expect(coneMat.uniforms.uOpacity.value).toBeCloseTo(0.08, 3);

    // Mock headless TextureFactory to verify Phase 2 Cleaver Aftershock sway & damp crimson decal specular surge
    const dummyTex = new THREE.Texture();
    const dummyPbr = { map: dummyTex, normalMap: dummyTex, ormMap: dummyTex };
    const uvSlot = { u0: 0, v0: 0, u1: 0.25, v1: 0.25 };
    const mockTextures = {
      getOrganicStockAtlas: () => ({
        ...dummyPbr,
        uvMap: Object.fromEntries(
          [
            'roast_goose',
            'poached_chicken',
            'crispy_pork_belly',
            'chinese_sausages',
            'raw_pork_ribs',
            'raw_pork_belly',
            'pig_liver_offal',
            'pork_shoulder_chunk',
            'severed_fish_tail',
            'staring_fish_head',
            'chilled_whole_fish',
            'pink_fish_fillets',
          ].map((k) => [k, uvSlot])
        ),
      }),
      getButcherDecalAtlas: () => ({
        ...dummyPbr,
        uvMap: {
          crimson_wood_stain: uvSlot,
          crimson_drain_seep: uvSlot,
          amber_roast_glaze: uvSlot,
          worn_red_exit_decal: uvSlot,
        },
      }),
      getHkClutterAtlas: () => ({
        ...dummyPbr,
        uvMap: Object.fromEntries(
          [
            'sea_bream', 'red_snapper', 'prawns_crabs', 'mackerel_squid',
            'fruit_oranges_apples', 'fruit_bananas_pears', 'veg_choisum', 'veg_lettuce_scallion',
            'sign_38', 'sign_80', 'sign_20', 'bag_roll_redwhite',
            'butcher_apron_gloves', 'red_white_blue_bag', 'debris_veg_foam', 'debris_cardboard_cans',
          ].map((k) => [k, uvSlot])
        ),
      }),
      getCrushedIceSet: () => dummyPbr,
      getStainlessSteelSet: () => dummyPbr,
      getPerforatedFishSteelSet: () => dummyPbr,
      getPosterAtlas: () => ({
        map: dummyTex,
        emissiveMap: dummyTex,
        uvMap: { fish_foam_price_card: uvSlot },
      }),
      getBakedLightmaps: () => ({ lightMap: dummyTex, aoMap: dummyTex }),
    } as unknown as TextureFactory;

    const stock = new OrganicStockSystem(mockTextures, mapData);
    expect(stock.getAnomalyState().butcherSwayMult).toBeCloseTo(1.0, 2);
    expect(stock.getAnomalyState().decalSpecularBoost).toBeCloseTo(1.0, 2);

    stock.triggerCleaverAftershock();
    expect(stock.getAnomalyState().butcherSwayMult).toBeCloseTo(3.8, 2);
    expect(stock.getAnomalyState().decalSpecularBoost).toBeCloseTo(1.95, 2);

    stock.update(15.0, 20.0, false);
    expect(stock.getAnomalyState().butcherSwayMult).toBeCloseTo(1.65, 2);
    expect(stock.getAnomalyState().decalSpecularBoost).toBeCloseTo(1.55, 2);
  });
});
