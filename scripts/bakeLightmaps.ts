import * as fs from 'node:fs';
import * as path from 'node:path';
import { execFileSync } from 'node:child_process';
import * as THREE from 'three';
import { MeshBVH } from 'three-mesh-bvh';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import type { MapBlockConfig, MCPFreshMapData } from '../src/types/map';
import {
  CEILING_LM_RECT,
  FLOOR_LM_RECT,
  getBlockSubSlotRect,
  getPerimeterWallRect,
  lookupWorldHitUV1,
  type LightmapUVRect,
} from '../src/world/LightmapUVLayout';

/**
 * Offline 3-Bounce Physical Radiosity Global Illumination + Stratified Hemisphere Contact AO Baker.
 * Builds the exact 36m x 24m x 4m MCP Fresh architectural MeshBVH in Node.js, traces:
 * - Soft jittered area-emitter direct shadows (24 authentic HK wet-market midnight light sources)
 * - 20-ray stratified cosine-weighted hemisphere Contact & Corner Ambient Occlusion
 * - 3 iterative diffuse radiosity bounces with authentic color bleeding (magenta pork lamps,
 *   electric-blue tri-screen TCLs, teal plant-room cage lamps, ochre restroom door slits,
 *   warm management office frosted window lamp, roast-showcase amber heat lamps, green EXIT signs)
 * Outputs 2048x2048 compressed WebP textures to public/lightmaps/market_gi_lm.webp & market_ao.webp.
 */

const REPO_ROOT = process.cwd();
const MAP_PATH = path.join(REPO_ROOT, 'src', 'data', 'mcp-fresh-map.json');
const OUT_DIR = path.join(REPO_ROOT, 'public', 'lightmaps');
const BAKE_RES = 512;
const EXPORT_RES = 2048;

interface AreaEmitter {
  id: string;
  pos: THREE.Vector3;
  uAxis: THREE.Vector3; // half-extent vector 1
  vAxis: THREE.Vector3; // half-extent vector 2
  color: THREE.Color;
  intensity: number;
  range: number;
  normal?: THREE.Vector3; // optional directional emission hemisphere
}

function makeBox(cx: number, cy: number, cz: number, w: number, h: number, d: number): THREE.BufferGeometry {
  const g = new THREE.BoxGeometry(w, h, d).toNonIndexed();
  g.translate(cx, cy, cz);
  for (const k of Object.keys(g.attributes)) {
    if (k !== 'position' && k !== 'normal') g.deleteAttribute(k);
  }
  return g;
}

function buildOccluderBVH(mapData: MCPFreshMapData): { geo: THREE.BufferGeometry; bvh: MeshBVH } {
  const { width, depth, ceilingHeight } = mapData.meta.dimensions;
  const geos: THREE.BufferGeometry[] = [];

  // Room shell: floor, ceiling, 4 perimeter walls
  geos.push(makeBox(width / 2, -0.1, depth / 2, width + 0.8, 0.2, depth + 0.8));
  geos.push(makeBox(width / 2, ceilingHeight + 0.1, depth / 2, width + 0.8, 0.2, depth + 0.8));
  geos.push(makeBox(width / 2, ceilingHeight / 2, -0.15, width + 0.6, ceilingHeight, 0.3));
  geos.push(makeBox(width / 2, ceilingHeight / 2, depth + 0.15, width + 0.6, ceilingHeight, 0.3));
  geos.push(makeBox(-0.15, ceilingHeight / 2, depth / 2, 0.3, ceilingHeight, depth));
  geos.push(makeBox(width + 0.15, ceilingHeight / 2, depth / 2, 0.3, ceilingHeight, depth));

  // Ceiling structural RC cross-beams & main HVAC ducts (cast authentic ceiling AO bands!)
  for (let z = 3.2; z <= 21.6; z += 4.6) {
    geos.push(makeBox(width / 2, ceilingHeight - 0.14, z, width - 0.4, 0.28, 0.34));
  }
  for (let x = 4.5; x <= 32.5; x += 6.8) {
    geos.push(makeBox(x, ceilingHeight - 0.12, depth / 2, 0.32, 0.24, depth - 0.4));
  }

  // All 29 blocks matching open-stall alcove depth vs solid rooms/shutters
  for (const blk of mapData.blocks) {
    const b = blk.bounds;
    const bw = b.maxX - b.minX;
    const bd = b.maxZ - b.minZ;
    const cx = (b.minX + b.maxX) * 0.5;
    const cz = (b.minZ + b.maxZ) * 0.5;

    if (
      blk.tileStyle === 'retro_3d_patterned_tile' ||
      blk.specialFixture === 'official_floorplan_lightbox' ||
      blk.tileStyle === 'grey_steel_doors_and_yellow_slit' ||
      blk.kind === 'utility_room'
    ) {
      geos.push(makeBox(cx, b.height / 2, cz, bw, b.height, bd));
      continue;
    }

    if (blk.kind === 'lift_platform') {
      geos.push(makeBox(cx, 0.525, cz, bw, 1.05, bd));
      continue;
    }

    if (blk.hasRollerShutter && (blk.shutterDropRatio ?? 1.0) >= 0.85) {
      geos.push(makeBox(cx, b.height / 2, cz, bw, b.height, bd));
      continue;
    }

    // Open / half-open wet-market stall with true recessed alcove interior!
    const counterH = 0.96;
    const headerBottom = 2.42;
    const headerH = Math.max(0.3, b.height - headerBottom);
    geos.push(makeBox(cx, counterH / 2, cz, bw - 0.06, counterH, bd - 0.06));
    geos.push(makeBox(cx, headerBottom + headerH / 2, cz, bw, headerH, bd));

    // 4 Corner pillars
    const pSize = 0.34;
    for (const [px, pz] of [
      [b.minX + pSize / 2, b.minZ + pSize / 2],
      [b.maxX - pSize / 2, b.minZ + pSize / 2],
      [b.minX + pSize / 2, b.maxZ - pSize / 2],
      [b.maxX - pSize / 2, b.maxZ - pSize / 2],
    ]) {
      geos.push(makeBox(px, headerBottom / 2, pz, pSize, headerBottom, pSize));
    }

    // Recessed inner tiled core wall (leaves 0.65m - 0.85m deep open display counter around stall!)
    const coreW = Math.max(0.36, bw - 1.25);
    const coreD = Math.max(0.36, bd - 1.25);
    geos.push(makeBox(cx, counterH + (headerBottom - counterH) / 2, cz, coreW, headerBottom - counterH, coreD));

    if (blk.hasRollerShutter && (blk.shutterDropRatio ?? 0) > 0.05) {
      const dropH = (headerBottom - 0.4) * (blk.shutterDropRatio ?? 0.55);
      geos.push(makeBox(cx, headerBottom - dropH / 2, cz, bw - 0.05, dropH, bd - 0.05));
    }
  }

  const merged = mergeGeometries(geos, false);
  for (const g of geos) g.dispose();
  const bvh = new MeshBVH(merged);
  return { geo: merged, bvh };
}

function buildEmitters(): AreaEmitter[] {
  const emitters: AreaEmitter[] = [
    // Zone 2 Hero: Tri-Screen Electric Blue TCL TV Array (casts wide blue bounce onto radial floor & surrounding stalls)
    {
      id: 'tcl_blue_front',
      pos: new THREE.Vector3(18.1, 3.12, 9.5),
      uAxis: new THREE.Vector3(1.85, 0, -0.52),
      vAxis: new THREE.Vector3(0, 0.42, 0),
      color: new THREE.Color('#0E74FF'),
      intensity: 4.8,
      range: 15.5,
    },
    // Internal dim cool-white fridge/display bounce inside Zone 2 open stalls (eliminates pitch-black stall voids!)
    {
      id: 'sunfat_chiller',
      pos: new THREE.Vector3(16.1, 2.15, 5.6),
      uAxis: new THREE.Vector3(0.15, 0, 0),
      vAxis: new THREE.Vector3(0, 0, 0.9),
      color: new THREE.Color('#B8E2FF'),
      intensity: 1.8,
      range: 6.5,
    },
    {
      id: 'mingfu_chiller',
      pos: new THREE.Vector3(21.1, 2.15, 6.7),
      uAxis: new THREE.Vector3(0.9, 0, 0),
      vAxis: new THREE.Vector3(0, 0, 0.15),
      color: new THREE.Color('#C4D8FF'),
      intensity: 1.75,
      range: 6.5,
    },
    {
      id: 'yilin_alcove',
      pos: new THREE.Vector3(21.2, 2.18, 12.2),
      uAxis: new THREE.Vector3(0.8, 0, 0),
      vAxis: new THREE.Vector3(0, 0, 0.2),
      color: new THREE.Color('#7AC8E8'),
      intensity: 1.45,
      range: 6.0,
    },
    {
      id: 'sanying_alcove',
      pos: new THREE.Vector3(15.0, 2.18, 12.2),
      uAxis: new THREE.Vector3(0.8, 0, 0),
      vAxis: new THREE.Vector3(0, 0, 0.2),
      color: new THREE.Color('#E8B872'),
      intensity: 1.35,
      range: 6.0,
    },

    // Zone 4 Hero: Magenta Pork Heat Lamps (dyes mosaic pillars, butcher counter, and wet floor crimson-pink!)
    {
      id: 'youshinhing_pink_1',
      pos: new THREE.Vector3(11.35, 2.45, 11.8),
      uAxis: new THREE.Vector3(0.25, 0, 0),
      vAxis: new THREE.Vector3(0, 0, 0.45),
      color: new THREE.Color('#FF2E82'),
      intensity: 4.2,
      range: 11.5,
    },
    {
      id: 'youshinhing_pink_2',
      pos: new THREE.Vector3(11.35, 2.45, 13.9),
      uAxis: new THREE.Vector3(0.25, 0, 0),
      vAxis: new THREE.Vector3(0, 0, 0.45),
      color: new THREE.Color('#FF2E82'),
      intensity: 4.2,
      range: 11.5,
    },
    {
      id: 'tonghing_pink_1',
      pos: new THREE.Vector3(6.75, 2.42, 12.0),
      uAxis: new THREE.Vector3(0.25, 0, 0),
      vAxis: new THREE.Vector3(0, 0, 0.55),
      color: new THREE.Color('#FF3388'),
      intensity: 3.6,
      range: 10.5,
    },
    {
      id: 'seafood_fish_cool',
      pos: new THREE.Vector3(5.3, 2.32, 10.85),
      uAxis: new THREE.Vector3(0.65, 0, 0),
      vAxis: new THREE.Vector3(0, 0, 0.2),
      color: new THREE.Color('#B4DEFF'),
      intensity: 2.1,
      range: 7.5,
    },

    // Zone 3 Hero: Cantonese Roast Showcase Warm Amber Lamps + Thai Fu M102 Single Lit Blue-Violet Menu Panel
    {
      id: 'chaohing_roast_amber',
      pos: new THREE.Vector3(25.35, 2.22, 12.8),
      uAxis: new THREE.Vector3(0.22, 0, 0),
      vAxis: new THREE.Vector3(0, 0, 0.85),
      color: new THREE.Color('#F59B30'),
      intensity: 3.5,
      range: 10.5,
    },
    {
      id: 'liongoose_amber',
      pos: new THREE.Vector3(27.2, 2.22, 11.0),
      uAxis: new THREE.Vector3(0.75, 0, 0),
      vAxis: new THREE.Vector3(0, 0, 0.22),
      color: new THREE.Color('#F2962C'),
      intensity: 2.9,
      range: 9.5,
    },
    {
      id: 'taifu_m102_menu',
      pos: new THREE.Vector3(31.65, 2.38, 13.5),
      uAxis: new THREE.Vector3(0.08, 0, 0),
      vAxis: new THREE.Vector3(0, 0.28, 0.55),
      color: new THREE.Color('#8E9EFF'),
      intensity: 3.4,
      range: 10.5,
    },
    {
      id: 'taifu_m102_kitchen',
      pos: new THREE.Vector3(33.1, 2.28, 13.5),
      uAxis: new THREE.Vector3(0.3, 0, 0),
      vAxis: new THREE.Vector3(0, 0, 0.6),
      color: new THREE.Color('#A8C0DC'),
      intensity: 1.5,
      range: 6.0,
    },

    // Zone 6 Hero: Teal Explosion-Proof Cage Lamps + Restroom Ochre Doorway Slits + Management Office Warm Desk Lamp + Emerald EXIT
    {
      id: 'z6_teal_cage_sink',
      pos: new THREE.Vector3(12.1, 2.75, 15.65),
      uAxis: new THREE.Vector3(0.22, 0, 0),
      vAxis: new THREE.Vector3(0, 0, 0.22),
      color: new THREE.Color('#22E0BA'),
      intensity: 4.1,
      range: 11.5,
    },
    {
      id: 'z6_teal_cage_corridor',
      pos: new THREE.Vector3(12.6, 2.82, 19.8),
      uAxis: new THREE.Vector3(0.22, 0, 0),
      vAxis: new THREE.Vector3(0, 0, 0.22),
      color: new THREE.Color('#22E0BA'),
      intensity: 3.6,
      range: 11.0,
    },
    {
      id: 'z6_yellow_door_slit_1',
      pos: new THREE.Vector3(13.42, 1.15, 19.12),
      uAxis: new THREE.Vector3(0, 0.85, 0),
      vAxis: new THREE.Vector3(0, 0, 0.14),
      color: new THREE.Color('#E2A224'),
      intensity: 3.2,
      range: 9.0,
    },
    {
      id: 'z6_yellow_door_slit_2',
      pos: new THREE.Vector3(5.5, 1.15, 21.18),
      uAxis: new THREE.Vector3(0.15, 0, 0),
      vAxis: new THREE.Vector3(0, 0.85, 0),
      color: new THREE.Color('#DBA026'),
      intensity: 2.8,
      range: 8.5,
    },
    {
      id: 'z6_mgmt_office_lamp',
      pos: new THREE.Vector3(10.5, 1.55, 21.15),
      uAxis: new THREE.Vector3(0.45, 0, 0),
      vAxis: new THREE.Vector3(0, 0.25, 0),
      color: new THREE.Color('#D99B38'),
      intensity: 2.1,
      range: 7.5,
    },
    {
      id: 'z6_sw_exit_green',
      pos: new THREE.Vector3(0.45, 2.68, 21.8),
      uAxis: new THREE.Vector3(0, 0.16, 0),
      vAxis: new THREE.Vector3(0, 0, 0.55),
      color: new THREE.Color('#18EB74'),
      intensity: 3.8,
      range: 10.5,
    },
    {
      id: 'z6_plant_exit_green',
      pos: new THREE.Vector3(13.35, 2.62, 18.3),
      uAxis: new THREE.Vector3(0, 0.14, 0),
      vAxis: new THREE.Vector3(0, 0, 0.38),
      color: new THREE.Color('#18EB74'),
      intensity: 2.2,
      range: 7.5,
    },

    // Zone 1 Hero: Lift 76 Vertical Cobalt-Blue LED + Floorplan Lightbox + Entrance 3-Screens
    {
      id: 'z1_lift76_blue_led',
      pos: new THREE.Vector3(32.18, 1.45, 6.65),
      uAxis: new THREE.Vector3(0, 0.62, 0),
      vAxis: new THREE.Vector3(0, 0, 0.06),
      color: new THREE.Color('#2062FF'),
      intensity: 3.8,
      range: 11.0,
    },
    {
      id: 'z1_floorplan_lightbox',
      pos: new THREE.Vector3(27.82, 1.48, 5.0),
      uAxis: new THREE.Vector3(0, 0.45, 0),
      vAxis: new THREE.Vector3(0, 0, 0.55),
      color: new THREE.Color('#DCE6F2'),
      intensity: 2.9,
      range: 9.0,
    },
    {
      id: 'z1_entrance_screens',
      pos: new THREE.Vector3(29.15, 3.05, 5.0),
      uAxis: new THREE.Vector3(0, 0.3, 0),
      vAxis: new THREE.Vector3(0, 0, 1.6),
      color: new THREE.Color('#78A8F0'),
      intensity: 2.6,
      range: 10.5,
    },

    // Zone 5 Narrow Sundries Alley: Dim Mustard & Teal Cage Lamps + Long Hing Sign
    {
      id: 'z5_alley_cage',
      pos: new THREE.Vector3(7.9, 2.68, 5.9),
      uAxis: new THREE.Vector3(0.2, 0, 0),
      vAxis: new THREE.Vector3(0, 0, 0.3),
      color: new THREE.Color('#D09E40'),
      intensity: 2.3,
      range: 8.5,
    },
    {
      id: 'z5_longhing_sign',
      pos: new THREE.Vector3(4.5, 2.68, 2.45),
      uAxis: new THREE.Vector3(0.8, 0, 0),
      vAxis: new THREE.Vector3(0, 0.2, 0),
      color: new THREE.Color('#6EA4F0'),
      intensity: 2.0,
      range: 8.0,
    },
  ];

  // Add the 8 dimly lit 3200K overhead corridor bell lamps
  const litCorridorBells: Array<[number, number, string]> = [
    [30.0, 5.0, '#FFEAD0'],
    [24.0, 9.2, '#FFEAD0'],
    [18.1, 12.6, '#E8EFF8'],
    [12.6, 9.2, '#E8EFF8'],
    [24.0, 16.2, '#FFD9A8'],
    [30.7, 12.6, '#FFD9A8'],
    [2.7, 13.5, '#F0E4EE'],
    [15.5, 20.4, '#DCEEE8'],
  ];
  litCorridorBells.forEach(([x, z, hex], idx) => {
    emitters.push({
      id: `bell_${idx}`,
      pos: new THREE.Vector3(x, 3.25, z),
      uAxis: new THREE.Vector3(0.14, 0, 0),
      vAxis: new THREE.Vector3(0, 0, 0.14),
      color: new THREE.Color(hex),
      intensity: 1.85,
      range: 9.5,
    });
  });

  return emitters;
}

interface ActiveTexel {
  px: number;
  py: number;
  pos: THREE.Vector3;
  normal: THREE.Vector3;
  albedo: THREE.Color;
}

function getBlockAlbedo(blk: MapBlockConfig, isInterior: boolean): THREE.Color {
  if (isInterior) return new THREE.Color(0.68, 0.69, 0.67); // Oil-stained white ceramic interior tiles reflect rich GI!
  if (blk.tileStyle === 'chinese_red_lattice') return new THREE.Color(0.42, 0.14, 0.11);
  if (blk.tileStyle === 'retro_3d_patterned_tile') return new THREE.Color(0.66, 0.63, 0.58);
  if (blk.hasRollerShutter && (blk.shutterDropRatio ?? 1) >= 0.85) return new THREE.Color(0.48, 0.51, 0.54);
  if (blk.tileStyle.includes('mosaic')) return new THREE.Color(0.50, 0.39, 0.32);
  return new THREE.Color(0.32, 0.34, 0.37);
}

function rasterizeActiveCharts(mapData: MCPFreshMapData): {
  texels: ActiveTexel[];
  uvGridToTexelIdx: Int32Array;
} {
  const { width, depth, ceilingHeight } = mapData.meta.dimensions;
  const texels: ActiveTexel[] = [];
  const uvGridToTexelIdx = new Int32Array(BAKE_RES * BAKE_RES).fill(-1);

  const registerRect = (
    rect: LightmapUVRect,
    evalSample: (s: number, t: number) => { pos: THREE.Vector3; normal: THREE.Vector3; albedo: THREE.Color }
  ) => {
    const x0 = Math.max(0, Math.floor(rect.u0 * BAKE_RES));
    const x1 = Math.min(BAKE_RES - 1, Math.ceil(rect.u1 * BAKE_RES));
    const y0 = Math.max(0, Math.floor(rect.v0 * BAKE_RES));
    const y1 = Math.min(BAKE_RES - 1, Math.ceil(rect.v1 * BAKE_RES));

    for (let vy = y0; vy <= y1; vy++) {
      // Three.js UV v=0 is bottom of image -> image row py = (BAKE_RES - 1 - vy)
      const py = BAKE_RES - 1 - vy;
      const v = (vy + 0.5) / BAKE_RES;
      const t = Math.max(0, Math.min(1, (v - rect.v0) / Math.max(1e-5, rect.v1 - rect.v0)));

      for (let px = x0; px <= x1; px++) {
        const gridSlot = py * BAKE_RES + px;
        if (uvGridToTexelIdx[gridSlot] !== -1) continue;
        const u = (px + 0.5) / BAKE_RES;
        const s = Math.max(0, Math.min(1, (u - rect.u0) / Math.max(1e-5, rect.u1 - rect.u0)));
        const sample = evalSample(s, t);
        const idx = texels.length;
        uvGridToTexelIdx[gridSlot] = idx;
        texels.push({
          px,
          py,
          pos: sample.pos,
          normal: sample.normal,
          albedo: sample.albedo,
        });
      }
    }
  };

  // 1. Main Floor (36 x 24)
  const floorAlbedo = new THREE.Color(0.55, 0.50, 0.43);
  registerRect(FLOOR_LM_RECT, (s, t) => ({
    pos: new THREE.Vector3(0.08 + s * (width - 0.16), 0.03, 0.08 + t * (depth - 0.16)),
    normal: new THREE.Vector3(0, 1, 0),
    albedo: floorAlbedo,
  }));

  // 2. Main Concrete Ceiling (36 x 24)
  const ceilAlbedo = new THREE.Color(0.32, 0.34, 0.36);
  registerRect(CEILING_LM_RECT, (s, t) => ({
    pos: new THREE.Vector3(0.08 + s * (width - 0.16), ceilingHeight - 0.04, 0.08 + t * (depth - 0.16)),
    normal: new THREE.Vector3(0, -1, 0),
    albedo: ceilAlbedo,
  }));

  // 3. 4 Outer Perimeter Walls
  const wallAlbedo = new THREE.Color(0.28, 0.30, 0.33);
  registerRect(getPerimeterWallRect(0), (s, t) => ({
    pos: new THREE.Vector3(0.1 + s * (width - 0.2), 0.08 + t * (ceilingHeight - 0.16), 0.05),
    normal: new THREE.Vector3(0, 0, 1),
    albedo: wallAlbedo,
  }));
  registerRect(getPerimeterWallRect(1), (s, t) => ({
    pos: new THREE.Vector3(0.1 + s * (width - 0.2), 0.08 + t * (ceilingHeight - 0.16), depth - 0.05),
    normal: new THREE.Vector3(0, 0, -1),
    albedo: wallAlbedo,
  }));
  registerRect(getPerimeterWallRect(2), (s, t) => ({
    pos: new THREE.Vector3(0.05, 0.08 + t * (ceilingHeight - 0.16), 0.1 + s * (depth - 0.2)),
    normal: new THREE.Vector3(1, 0, 0),
    albedo: wallAlbedo,
  }));
  registerRect(getPerimeterWallRect(3), (s, t) => ({
    pos: new THREE.Vector3(width - 0.05, 0.08 + t * (ceilingHeight - 0.16), 0.1 + s * (depth - 0.2)),
    normal: new THREE.Vector3(-1, 0, 0),
    albedo: wallAlbedo,
  }));

  // 4. All 29 Map Blocks x 10 Sub-Slots
  const totalBlocks = mapData.blocks.length;
  mapData.blocks.forEach((blk, bIdx) => {
    const b = blk.bounds;
    const bw = b.maxX - b.minX;
    const bd = b.maxZ - b.minZ;
    const bh = b.height;
    const cx = (b.minX + b.maxX) * 0.5;
    const cz = (b.minZ + b.maxZ) * 0.5;
    const coreHalfW = Math.max(0.18, (bw - 1.25) * 0.5);
    const coreHalfD = Math.max(0.18, (bd - 1.25) * 0.5);

    const extAlb = getBlockAlbedo(blk, false);
    const intAlb = getBlockAlbedo(blk, true);
    const steelAlb = new THREE.Color(0.62, 0.65, 0.68);

    // 0..3 Exterior N, S, W, E faces
    registerRect(getBlockSubSlotRect(bIdx, totalBlocks, 0), (s, t) => ({
      pos: new THREE.Vector3(b.minX + s * bw, 0.05 + t * (bh - 0.1), Math.max(0.04, b.minZ - 0.04)),
      normal: new THREE.Vector3(0, 0, -1),
      albedo: extAlb,
    }));
    registerRect(getBlockSubSlotRect(bIdx, totalBlocks, 1), (s, t) => ({
      pos: new THREE.Vector3(b.minX + s * bw, 0.05 + t * (bh - 0.1), Math.min(depth - 0.04, b.maxZ + 0.04)),
      normal: new THREE.Vector3(0, 0, 1),
      albedo: extAlb,
    }));
    registerRect(getBlockSubSlotRect(bIdx, totalBlocks, 2), (s, t) => ({
      pos: new THREE.Vector3(Math.max(0.04, b.minX - 0.04), 0.05 + t * (bh - 0.1), b.minZ + s * bd),
      normal: new THREE.Vector3(-1, 0, 0),
      albedo: extAlb,
    }));
    registerRect(getBlockSubSlotRect(bIdx, totalBlocks, 3), (s, t) => ({
      pos: new THREE.Vector3(Math.min(width - 0.04, b.maxX + 0.04), 0.05 + t * (bh - 0.1), b.minZ + s * bd),
      normal: new THREE.Vector3(1, 0, 0),
      albedo: extAlb,
    }));

    // 4: Horizontal counter top (y ~ 1.02m)
    registerRect(getBlockSubSlotRect(bIdx, totalBlocks, 4), (s, t) => ({
      pos: new THREE.Vector3(b.minX + s * bw, 1.02, b.minZ + t * bd),
      normal: new THREE.Vector3(0, 1, 0),
      albedo: steelAlb,
    }));

    // 5: Stall interior soffit (y ~ 2.38m facing down)
    registerRect(getBlockSubSlotRect(bIdx, totalBlocks, 5), (s, t) => ({
      pos: new THREE.Vector3(b.minX + s * bw, 2.37, b.minZ + t * bd),
      normal: new THREE.Vector3(0, -1, 0),
      albedo: intAlb,
    }));

    // 6..9: Recessed interior tiled backwalls facing outward toward open stall counters
    registerRect(getBlockSubSlotRect(bIdx, totalBlocks, 6), (s, t) => ({
      pos: new THREE.Vector3(b.minX + 0.2 + s * (bw - 0.4), 1.0 + t * 1.35, cz - coreHalfD - 0.04),
      normal: new THREE.Vector3(0, 0, -1),
      albedo: intAlb,
    }));
    registerRect(getBlockSubSlotRect(bIdx, totalBlocks, 7), (s, t) => ({
      pos: new THREE.Vector3(b.minX + 0.2 + s * (bw - 0.4), 1.0 + t * 1.35, cz + coreHalfD + 0.04),
      normal: new THREE.Vector3(0, 0, 1),
      albedo: intAlb,
    }));
    registerRect(getBlockSubSlotRect(bIdx, totalBlocks, 8), (s, t) => ({
      pos: new THREE.Vector3(cx - coreHalfW - 0.04, 1.0 + t * 1.35, b.minZ + 0.2 + s * (bd - 0.4)),
      normal: new THREE.Vector3(-1, 0, 0),
      albedo: intAlb,
    }));
    registerRect(getBlockSubSlotRect(bIdx, totalBlocks, 9), (s, t) => ({
      pos: new THREE.Vector3(cx + coreHalfW + 0.04, 1.0 + t * 1.35, b.minZ + 0.2 + s * (bd - 0.4)),
      normal: new THREE.Vector3(1, 0, 0),
      albedo: intAlb,
    }));
  });

  return { texels, uvGridToTexelIdx };
}

function buildCosineHemisphereDirs(count: number): THREE.Vector3[] {
  const dirs: THREE.Vector3[] = [];
  const golden = Math.PI * (3 - Math.sqrt(5));
  for (let i = 0; i < count; i++) {
    const r = Math.sqrt((i + 0.5) / count);
    const theta = i * golden;
    const x = r * Math.cos(theta);
    const z = r * Math.sin(theta);
    const y = Math.sqrt(Math.max(0, 1 - r * r));
    dirs.push(new THREE.Vector3(x, y, z));
  }
  return dirs;
}

function main(): void {
  const t0 = performance.now();
  const mapData = JSON.parse(fs.readFileSync(MAP_PATH, 'utf8')) as MCPFreshMapData;
  const { bvh, geo } = buildOccluderBVH(mapData);
  const emitters = buildEmitters();
  const { texels, uvGridToTexelIdx } = rasterizeActiveCharts(mapData);

  console.log(
    `[LightmapBaker] Built MeshBVH (${geo.getAttribute('position').count / 3} tris), ` +
      `${emitters.length} area emitters, ${texels.length} active chart texels...`
  );

  const N = texels.length;
  const HEMI_RAYS = 18;
  const localHemi = buildCosineHemisphereDirs(HEMI_RAYS);

  const b0 = new Float32Array(N * 3);
  const aoArr = new Float32Array(N);
  const hitLinks = new Int32Array(N * HEMI_RAYS).fill(-1);

  const ray = new THREE.Ray();
  const tangent = new THREE.Vector3();
  const bitangent = new THREE.Vector3();
  const upRef = new THREE.Vector3();
  const worldDir = new THREE.Vector3();
  const toLight = new THREE.Vector3();
  const samplePos = new THREE.Vector3();
  const hitNormal = new THREE.Vector3();
  const posAttr = geo.getAttribute('position');
  const normAttr = geo.getAttribute('normal');

  const areaOffsets: Array<[number, number]> = [
    [-0.55, -0.55],
    [0.55, -0.55],
    [-0.55, 0.55],
    [0.55, 0.55],
  ];

  // Pass 0: Direct Soft Area Lighting + 18-Ray Cosine-Hemisphere Contact AO & Radiosity Link Cache
  for (let i = 0; i < N; i++) {
    const tx = texels[i];
    const P = tx.pos;
    const Nrm = tx.normal;

    // 1. Soft Direct Area Emitters
    let dr = 0;
    let dg = 0;
    let db = 0;

    for (let e = 0; e < emitters.length; e++) {
      const em = emitters[e];
      const dxC = em.pos.x - P.x;
      const dyC = em.pos.y - P.y;
      const dzC = em.pos.z - P.z;
      const distSqC = dxC * dxC + dyC * dyC + dzC * dzC;
      if (distSqC > em.range * em.range) continue;

      let visSum = 0;
      for (let s = 0; s < areaOffsets.length; s++) {
        const [ou, ov] = areaOffsets[s];
        samplePos
          .copy(em.pos)
          .addScaledVector(em.uAxis, ou)
          .addScaledVector(em.vAxis, ov);
        toLight.subVectors(samplePos, P);
        const dist = toLight.length();
        if (dist < 0.05) continue;
        toLight.divideScalar(dist);

        const ndotl = Nrm.dot(toLight);
        if (ndotl <= 0.01) continue;

        ray.origin.copy(P).addScaledVector(Nrm, 0.025);
        ray.direction.copy(toLight);
        const hit = bvh.raycastFirst(ray, THREE.DoubleSide, 0.01, dist - 0.12);
        if (!hit) {
          const atten = Math.pow(Math.max(0, 1 - dist / em.range), 1.85) / (1.0 + 0.22 * dist * dist);
          visSum += ndotl * atten;
        }
      }

      if (visSum > 0) {
        const contrib = (visSum / areaOffsets.length) * em.intensity;
        dr += em.color.r * contrib;
        dg += em.color.g * contrib;
        db += em.color.b * contrib;
      }
    }

    b0[i * 3] = dr;
    b0[i * 3 + 1] = dg;
    b0[i * 3 + 2] = db;

    // 2. Orthonormal basis around surface normal Nrm for Cosine-Hemisphere AO & Bounce Gather
    if (Math.abs(Nrm.y) < 0.92) upRef.set(0, 1, 0);
    else upRef.set(1, 0, 0);
    tangent.crossVectors(upRef, Nrm).normalize();
    bitangent.crossVectors(Nrm, tangent).normalize();

    let occSum = 0;
    const AO_RADIUS = 2.45;
    ray.origin.copy(P).addScaledVector(Nrm, 0.028);

    for (let r = 0; r < HEMI_RAYS; r++) {
      const lh = localHemi[r];
      worldDir
        .set(0, 0, 0)
        .addScaledVector(tangent, lh.x)
        .addScaledVector(Nrm, lh.y)
        .addScaledVector(bitangent, lh.z)
        .normalize();

      ray.direction.copy(worldDir);
      const hit = bvh.raycastFirst(ray, THREE.DoubleSide, 0.01, 13.5);
      if (hit) {
        if (hit.distance < AO_RADIUS) {
          occSum += Math.pow(1 - hit.distance / AO_RADIUS, 1.35);
        }
        if (hit.distance < 13.5 && hit.face) {
          const vi = hit.face.a;
          hitNormal.set(normAttr.getX(vi), normAttr.getY(vi), normAttr.getZ(vi));
          if (hitNormal.dot(worldDir) > 0) hitNormal.negate();
          const [hu, hv] = lookupWorldHitUV1(hit.point, hitNormal, mapData.blocks, mapData.meta.dimensions);
          const hpx = Math.max(0, Math.min(BAKE_RES - 1, Math.floor(hu * BAKE_RES)));
          const hpy = Math.max(0, Math.min(BAKE_RES - 1, BAKE_RES - 1 - Math.floor(hv * BAKE_RES)));
          hitLinks[i * HEMI_RAYS + r] = uvGridToTexelIdx[hpy * BAKE_RES + hpx];
        }
      }
    }

    aoArr[i] = Math.max(0.12, Math.min(1.0, 1.0 - (occSum / HEMI_RAYS) * 0.92));
  }

  void posAttr;

  // Passes 1, 2, 3: 3-Bounce Physical Radiosity Color-Bleeding Gather!
  const b1 = new Float32Array(N * 3);
  const b2 = new Float32Array(N * 3);
  const b3 = new Float32Array(N * 3);

  const runBounce = (prev: Float32Array, next: Float32Array, bounceGain: number) => {
    for (let i = 0; i < N; i++) {
      let accR = 0;
      let accG = 0;
      let accB = 0;
      const base = i * HEMI_RAYS;
      for (let r = 0; r < HEMI_RAYS; r++) {
        const hIdx = hitLinks[base + r];
        if (hIdx >= 0) {
          const hAlb = texels[hIdx].albedo;
          accR += prev[hIdx * 3] * hAlb.r;
          accG += prev[hIdx * 3 + 1] * hAlb.g;
          accB += prev[hIdx * 3 + 2] * hAlb.b;
        }
      }
      const scale = bounceGain / HEMI_RAYS;
      next[i * 3] = accR * scale;
      next[i * 3 + 1] = accG * scale;
      next[i * 3 + 2] = accB * scale;
    }
  };

  runBounce(b0, b1, 2.35); // Bounce 1: strong primary color bleed onto walls/ceilings/alcoves
  runBounce(b1, b2, 1.85); // Bounce 2: fills open stall interiors & wraps corners
  runBounce(b2, b3, 1.50); // Bounce 3: deep ambient midnight equilibrium

  // AssembleBAKE_RES x BAKE_RES raw float buffers (RGB GI + Grayscale AO + Mask)
  const rawGI = new Float32Array(BAKE_RES * BAKE_RES * 3);
  const rawAO = new Float32Array(BAKE_RES * BAKE_RES).fill(1.0);
  const mask = new Uint8Array(BAKE_RES * BAKE_RES);

  // Subtle base midnight ambient sky/ground floor so dark corners keep coherent cool-slate depth
  const baseAmbR = 0.022;
  const baseAmbG = 0.028;
  const baseAmbB = 0.038;

  for (let i = 0; i < N; i++) {
    const tx = texels[i];
    const slot = tx.py * BAKE_RES + tx.px;
    mask[slot] = 1;

    // Combine 38% static area-shadowed direct + 100% 3-bounce indirect GI (runtime PointLights add crisp local specular!)
    const r = (baseAmbR + b0[i * 3] * 0.38 + b1[i * 3] + b2[i * 3] + b3[i * 3]) * (0.45 + 0.55 * aoArr[i]);
    const g = (baseAmbG + b0[i * 3 + 1] * 0.38 + b1[i * 3 + 1] + b2[i * 3 + 1] + b3[i * 3 + 1]) * (0.45 + 0.55 * aoArr[i]);
    const b = (baseAmbB + b0[i * 3 + 2] * 0.38 + b1[i * 3 + 2] + b2[i * 3 + 2] + b3[i * 3 + 2]) * (0.45 + 0.55 * aoArr[i]);

    // Soft Reinhard-like HDR compress into [0..1] sRGB-ready dynamic range
    const mapTone = (v: number) => Math.pow(Math.min(1.0, v / (1.0 + v * 0.42)), 1 / 2.2);
    rawGI[slot * 3] = mapTone(r);
    rawGI[slot * 3 + 1] = mapTone(g);
    rawGI[slot * 3 + 2] = mapTone(b);
    rawAO[slot] = aoArr[i];
  }

  // Write temporary binary buffer & let Python Pillow perform masked seam dilation (4px),
  // chart-aware Gaussian smoothing, bicubic 2048x2048 upsample, and WebP compression!
  fs.mkdirSync(OUT_DIR, { recursive: true });
  const tmpBin = path.join(OUT_DIR, '_raw_bake.bin');
  const outBuf = Buffer.alloc(rawGI.byteLength + rawAO.byteLength + mask.byteLength);
  Buffer.from(rawGI.buffer).copy(outBuf, 0);
  Buffer.from(rawAO.buffer).copy(outBuf, rawGI.byteLength);
  Buffer.from(mask.buffer).copy(outBuf, rawGI.byteLength + rawAO.byteLength);
  fs.writeFileSync(tmpBin, outBuf);

  const pyPost = `
import os, numpy as np
from PIL import Image
from scipy.ndimage import gaussian_filter, distance_transform_edt

res = ${BAKE_RES}
exp_res = ${EXPORT_RES}
out_dir = ${JSON.stringify(OUT_DIR)}
raw = open(os.path.join(out_dir, "_raw_bake.bin"), "rb").read()

gi_bytes = res * res * 3 * 4
ao_bytes = res * res * 4
gi = np.frombuffer(raw[:gi_bytes], dtype=np.float32).reshape((res, res, 3)).copy()
ao = np.frombuffer(raw[gi_bytes:gi_bytes + ao_bytes], dtype=np.float32).reshape((res, res)).copy()
mask = np.frombuffer(raw[gi_bytes + ao_bytes:], dtype=np.uint8).reshape((res, res)) > 0

# Masked normalized convolution (smooths Monte Carlo variance strictly inside charts without bleeding empty gutters!)
w = gaussian_filter(mask.astype(np.float32), sigma=1.65) + 1e-6
for c in range(3):
    gi[..., c] = np.where(mask, gaussian_filter(gi[..., c] * mask, sigma=1.65) / w, 0.0)
ao_s = np.where(mask, gaussian_filter(ao * mask, sigma=1.35) / w, 1.0)

# Nearest-valid chart dilation into empty gutter pixels so bilinear GPU sampling at 2048px NEVER hits black seams!
_, indices = distance_transform_edt(~mask, return_indices=True)
gi_dilated = gi[indices[0], indices[1]]
ao_dilated = ao_s[indices[0], indices[1]]

gi_im = Image.fromarray(np.uint8(np.clip(gi_dilated, 0.0, 1.0) * 255.0), mode="RGB").resize((exp_res, exp_res), Image.Resampling.BICUBIC)
# Three.js aoMap reads from the RED channel (save RGB grayscale for universal WebGL driver compatibility)
ao_u8 = np.uint8(np.clip(ao_dilated, 0.0, 1.0) * 255.0)
ao_im = Image.fromarray(np.stack([ao_u8, ao_u8, ao_u8], axis=-1), mode="RGB").resize((exp_res, exp_res), Image.Resampling.BICUBIC)

p_gi = os.path.join(out_dir, "market_gi_lm.webp")
p_ao = os.path.join(out_dir, "market_ao.webp")
gi_im.save(p_gi, "WEBP", quality=84, method=6)
ao_im.save(p_ao, "WEBP", quality=82, method=6)
os.remove(os.path.join(out_dir, "_raw_bake.bin"))
print(f"[LightmapBaker] Saved market_gi_lm.webp ({os.path.getsize(p_gi)/1024:.1f} KB) + market_ao.webp ({os.path.getsize(p_ao)/1024:.1f} KB)")
`;
  execFileSync('python3', ['-c', pyPost], { stdio: 'inherit' });

  const elapsed = ((performance.now() - t0) / 1000).toFixed(2);
  console.log(`[LightmapBaker] Completed 3-Bounce GI + Contact AO bake in ${elapsed}s!`);
}

main();
