import * as THREE from 'three';
import type { TextureFactory } from '../textures/TextureFactory';
import {
  mergeAndDispose,
  prepareForMerge,
  remapUV,
  type UVRect,
} from './GeometryUtils';
import { assignGlobalLightmapUV1 } from './LightmapUVLayout';
import type { MCPFreshMapData } from '../types/map';

/**
 * Builds an arched/cambered 2.5D cutout quad so hanging meats, roasted poultry, and fish cuts
 * maintain plump cylindrical depth and realistic normal highlights from oblique corridor angles
 * (strictly obeying HB-06: zero toy Box/Sphere meat primitives, zero paper-flat clipping).
 */
function createCamberedCutoutCard(
  width: number,
  height: number,
  uvRect: UVRect,
  camberDepth = 0.048,
  PivotTop = true
): THREE.BufferGeometry {
  const segX = 5;
  const segY = 4;
  const geo = new THREE.PlaneGeometry(width, height, segX, segY);
  const pos = geo.getAttribute('position');

  for (let i = 0; i < pos.count; i++) {
    const x = pos.getX(i);
    const nx = x / Math.max(width * 0.5, 1e-4); // -1..1
    const zCurve = (1.0 - nx * nx) * camberDepth;
    pos.setZ(i, zCurve);
  }
  if (PivotTop) {
    // Pin top edge (uv.y = 1) at local y = 0 so it hangs directly from 3D steel S-hook tip!
    geo.translate(0, -height * 0.5, 0);
  }
  geo.computeVertexNormals();
  remapUV(geo, uvRect);
  return geo;
}

/**
 * Creates a crossed 2.5D volumetric pair (primary cambered card + 54-deg secondary cambered wing)
 * for bulky hanging poultry & spare-rib slabs so 360-degree inspection never collapses to a line.
 */
function createVolumetricHangingCutout(
  width: number,
  height: number,
  uvRect: UVRect,
  pos: THREE.Vector3,
  rotY: number,
  crossed = true
): THREE.BufferGeometry[] {
  const out: THREE.BufferGeometry[] = [];
  const cardA = createCamberedCutoutCard(width, height, uvRect, 0.045, true);
  out.push(prepareForMerge(cardA, pos, rotY));
  cardA.dispose();

  if (crossed) {
    const cardB = createCamberedCutoutCard(width * 0.88, height * 0.98, uvRect, -0.035, true);
    out.push(prepareForMerge(cardB, pos, rotY + 0.92));
    cardB.dispose();
  }
  return out;
}

/**
 * Hybrid True-3D Hardware + 2.5D Nano Banana 3 Alpha-Cutout Wet Organic Stock +
 * Desaturated Damp Crimson/Glaze Decals + Phase 2 Cleaver Aftershock & Specular Surge System.
 */
export class OrganicStockSystem {
  public readonly root = new THREE.Group();

  private readonly organicMat: THREE.MeshStandardMaterial;
  private readonly decalMat: THREE.MeshStandardMaterial;

  private readonly swayUniforms = {
    uTime: { value: 0 },
    uBaseSway: { value: 0.0045 },
    uButcherSwayMult: { value: 1.0 }, // Surges to 3.8x after Phase 2 cleaver_chop_heard!
  };

  private readonly decalUniforms = {
    uSpecularBoost: { value: 1.0 }, // Surges to 1.9x after Phase 2 cleaver_chop_heard!
  };

  private aftershockTimer = 0;
  private aftershockTriggered = false;

  constructor(textures: TextureFactory, mapData: MCPFreshMapData) {
    const stockAtlas = textures.getOrganicStockAtlas();
    const decalAtlas = textures.getButcherDecalAtlas();
    const steelSet = textures.getStainlessSteelSet();
    const perfFishSet = textures.getPerforatedFishSteelSet();
    const posterAtlas = textures.getPosterAtlas();
    const lightmaps = textures.getBakedLightmaps();

    // 1. 2.5D Wet Alpha-Cutout Organic Material (roughness 0.11 - 0.20 driven by ORM map + top-pinned cold-draft sway)
    this.organicMat = new THREE.MeshStandardMaterial({
      map: stockAtlas.map,
      normalMap: stockAtlas.normalMap,
      normalScale: new THREE.Vector2(1.15, 1.15),
      roughnessMap: stockAtlas.ormMap,
      metalnessMap: stockAtlas.ormMap,
      roughness: 0.92, // Multiplies ORM G-channel (0.11..0.20 -> ultra-glistening wet meat/glaze/scales!)
      metalness: 0.35, // Multiplies ORM B-channel (0.04 on meat, 0.24 iridescent sheen on fish scales!)
      alphaTest: 0.36,
      side: THREE.DoubleSide,
    });
    this.organicMat.customProgramCacheKey = () => 'organic_stock_cutout_sway';
    this.organicMat.onBeforeCompile = (shader) => {
      shader.uniforms.uTime = this.swayUniforms.uTime;
      shader.uniforms.uBaseSway = this.swayUniforms.uBaseSway;
      shader.uniforms.uButcherSwayMult = this.swayUniforms.uButcherSwayMult;

      shader.vertexShader = shader.vertexShader
        .replace(
          '#include <common>',
          `#include <common>
uniform float uTime;
uniform float uBaseSway;
uniform float uButcherSwayMult;`
        )
        .replace(
          '#include <begin_vertex>',
          `#include <begin_vertex>
vec4 wpSway = modelMatrix * vec4(transformed, 1.0);
// Top of hanging item sits near y ~ 1.75..2.18m; table items below y < 1.32m stay stationary
if (wpSway.y > 1.34) {
  // Zone 4 Butcher (x < 12.5, z in 9..16) receives Phase 2 cleaver aftershock sway multiplier!
  float isButcher = (wpSway.x < 12.5 && wpSway.z > 9.0 && wpSway.z < 16.0) ? uButcherSwayMult : 1.0;
  // Pin top S-hook attachment stationary; pendulum swing increases smoothly toward lower tip
  float hangDrop = clamp((2.12 - wpSway.y) * 1.65, 0.0, 1.0);
  float pend = hangDrop * hangDrop;
  float seed = wpSway.x * 7.3 + wpSway.z * 11.9;
  float gust = sin(uTime * 2.15 + seed) * 0.7 + sin(uTime * 3.85 + seed * 1.7) * 0.3;
  transformed.x += gust * uBaseSway * isButcher * pend;
  transformed.z += cos(uTime * 1.85 + seed * 0.9) * uBaseSway * 0.75 * isButcher * pend;
}`
        );
    };

    // 2. Desaturated Damp Crimson & Congealed Roast Glaze PBR Decal Material
    this.decalMat = new THREE.MeshStandardMaterial({
      map: decalAtlas.map,
      normalMap: decalAtlas.normalMap,
      normalScale: new THREE.Vector2(0.85, 0.85),
      roughnessMap: decalAtlas.ormMap,
      lightMap: lightmaps.lightMap,
      lightMapIntensity: 0.95,
      aoMap: lightmaps.aoMap,
      aoMapIntensity: 0.85,
      roughness: 0.85, // Multiplies ORM 0.07..0.11 -> ~0.06..0.09 damp specular sheen
      metalness: 0.06,
      transparent: true,
      depthWrite: false,
      polygonOffset: true,
      polygonOffsetFactor: -2,
      polygonOffsetUnits: -2,
    });
    this.decalMat.customProgramCacheKey = () => 'butcher_damp_residue_decal';
    this.decalMat.onBeforeCompile = (shader) => {
      shader.uniforms.uSpecularBoost = this.decalUniforms.uSpecularBoost;
      shader.fragmentShader = shader.fragmentShader
        .replace(
          '#include <common>',
          `#include <common>
uniform float uSpecularBoost;`
        )
        .replace(
          '#include <roughnessmap_fragment>',
          `#include <roughnessmap_fragment>
// Phase 2 Cleaver Anomaly Hook: drops wet crimson residue roughness to razor-sharp 0.035 oblique glint!
roughnessFactor = clamp(roughnessFactor / max(uSpecularBoost, 1.0), 0.032, 0.45);`
        )
        .replace(
          '#include <normal_fragment_maps>',
          `#include <normal_fragment_maps>
normal = normalize(mix(normal, normal * vec3(uSpecularBoost, uSpecularBoost, 1.0), 0.35));`
        );
    };

    this.buildHardwareOrganicAndDecals(
      stockAtlas.uvMap,
      decalAtlas.uvMap,
      steelSet,
      perfFishSet,
      posterAtlas,
      mapData
    );
  }

  private buildHardwareOrganicAndDecals(
    stockUV: Record<string, UVRect>,
    decalUV: Record<string, UVRect>,
    steelSet: ReturnType<TextureFactory['getStainlessSteelSet']>,
    perfFishSet: ReturnType<TextureFactory['getPerforatedFishSteelSet']>,
    posterAtlas: ReturnType<TextureFactory['getPosterAtlas']>,
    mapData: MCPFreshMapData
  ): void {
    const steelGeos: THREE.BufferGeometry[] = [];
    const perfFishGeos: THREE.BufferGeometry[] = [];
    const iceTrayGeos: THREE.BufferGeometry[] = [];
    const woodHandleGeos: THREE.BufferGeometry[] = [];
    const organicGeos: THREE.BufferGeometry[] = [];
    const decalGeos: THREE.BufferGeometry[] = [];
    const priceStakeGeos: THREE.BufferGeometry[] = [];

    const addSteelPart = (raw: THREE.BufferGeometry, pos: THREE.Vector3, rotY = 0, rotX = 0, rotZ = 0) => {
      steelGeos.push(prepareForMerge(raw, pos, rotY, rotX, rotZ));
      raw.dispose();
    };

    const addSHook = (x: number, yRail: number, z: number, rotY = 0) => {
      const topLoop = new THREE.TorusGeometry(0.024, 0.0045, 5, 8, Math.PI * 1.35);
      addSteelPart(topLoop, new THREE.Vector3(x, yRail + 0.008, z), rotY);
      const shank = new THREE.CylinderGeometry(0.004, 0.004, 0.075, 5);
      addSteelPart(shank, new THREE.Vector3(x, yRail - 0.035, z), rotY);
      const botHook = new THREE.TorusGeometry(0.022, 0.0045, 5, 8, Math.PI * 1.25);
      addSteelPart(botHook, new THREE.Vector3(x, yRail - 0.075, z), rotY + Math.PI);
    };

    const addDecal = (
      uvKey: string,
      w: number,
      d: number,
      pos: THREE.Vector3,
      rotY = 0,
      tiltX = 0
    ) => {
      const uv = decalUV[uvKey];
      if (!uv) return;
      const p = new THREE.PlaneGeometry(w, d);
      remapUV(p, uv);
      p.rotateX(-Math.PI / 2 + tiltX);
      const prepared = prepareForMerge(p, pos, rotY);
      assignGlobalLightmapUV1(prepared, 'floor', mapData.meta.dimensions);
      decalGeos.push(prepared);
      p.dispose();
    };

    // =========================================================================
    // 1. ZONE 4 FRESH PORK BUTCHER STALLS (友誠興 M20-M27 & 同興鮮肉 M15-M19)
    //    Mapped from Ref-Meat-01: Double stainless rails + dense S-hooks + hanging raw pork ribs,
    //    five-layer pork belly, glossy maroon pig liver offal, flat wide-blade Chinese butcher
    //    cleaver on stained wood chopping block, counter pork cut, and damp crimson drain decals!
    // =========================================================================
    const butcherRacks = [
      // 友誠興 east-facing open butcher counter (x = 11.25..11.55, z = 11.2..14.5)
      { xRail: 11.36, zStart: 11.35, zEnd: 14.35, faceYaw: Math.PI / 2, count: 9 },
      // 同興鮮肉 east-facing open butcher counter (x = 6.76, z = 11.9..14.5)
      { xRail: 6.78, zStart: 12.05, zEnd: 14.45, faceYaw: Math.PI / 2, count: 7 },
    ];

    for (const rack of butcherRacks) {
      const railLen = rack.zEnd - rack.zStart + 0.35;
      const zMid = (rack.zStart + rack.zEnd) * 0.5;
      // Upper & lower horizontal stainless hanging rails + vertical support stanchions
      addSteelPart(new THREE.CylinderGeometry(0.016, 0.016, railLen, 8), new THREE.Vector3(rack.xRail, 2.12, zMid), 0, Math.PI / 2);
      addSteelPart(new THREE.CylinderGeometry(0.014, 0.014, railLen, 8), new THREE.Vector3(rack.xRail, 1.78, zMid), 0, Math.PI / 2);
      // Low front apron rail under counter lip (Ref-Meat-01)
      addSteelPart(new THREE.CylinderGeometry(0.012, 0.012, railLen * 0.72, 8), new THREE.Vector3(rack.xRail + 0.24, 0.88, zMid), 0, Math.PI / 2);

      for (const sz of [rack.zStart - 0.1, rack.zEnd + 0.1]) {
        addSteelPart(new THREE.CylinderGeometry(0.018, 0.018, 1.45, 8), new THREE.Vector3(rack.xRail, 1.72, sz));
      }

      const step = (rack.zEnd - rack.zStart) / Math.max(1, rack.count - 1);
      for (let i = 0; i < rack.count; i++) {
        const hz = rack.zStart + i * step;
        addSHook(rack.xRail, 2.12, hz, rack.faceYaw);

        // Leave 2 empty hooks interspersed for uncanny after-hours midnight realism
        if (i === 2 || i === 6) continue;

        const mod = i % 3;
        if (mod === 0) {
          // Raw pork spare-rib slab
          organicGeos.push(
            ...createVolumetricHangingCutout(
              0.27,
              0.44,
              stockUV['raw_pork_ribs'],
              new THREE.Vector3(rack.xRail, 2.05, hz),
              rack.faceYaw + (i % 2) * 0.22,
              true
            )
          );
        } else if (mod === 1) {
          // Five-layer marbled raw pork belly strip
          organicGeos.push(
            ...createVolumetricHangingCutout(
              0.19,
              0.48,
              stockUV['raw_pork_belly'],
              new THREE.Vector3(rack.xRail, 2.05, hz),
              rack.faceYaw - 0.15,
              true
            )
          );
        } else {
          // Lower rail glossy dark-maroon pig liver / offal cluster
          addSHook(rack.xRail, 1.78, hz, rack.faceYaw);
          organicGeos.push(
            ...createVolumetricHangingCutout(
              0.23,
              0.36,
              stockUV['pig_liver_offal'],
              new THREE.Vector3(rack.xRail, 1.71, hz),
              rack.faceYaw + 0.3,
              true
            )
          );
        }
      }
    }

    // True 3D Wide-Blade Chinese Stainless Butcher Cleaver resting flat atop 友誠興 Chopping Block (11.42, 1.185, 13.45)!
    const cleaverPos = new THREE.Vector3(11.42, 1.192, 13.45);
    addSteelPart(new THREE.BoxGeometry(0.21, 0.004, 0.095), cleaverPos, 0.38);
    // Cleaver spine thickening + hole near top front corner
    addSteelPart(new THREE.BoxGeometry(0.21, 0.007, 0.012), new THREE.Vector3(11.40, 1.194, 13.41), 0.38);
    const handleG = new THREE.CylinderGeometry(0.016, 0.019, 0.125, 8);
    handleG.rotateZ(Math.PI / 2);
    woodHandleGeos.push(prepareForMerge(handleG, new THREE.Vector3(11.27, 1.202, 13.51), 0.38));
    handleG.dispose();

    // Second cleaver resting on 同興鮮肉 chopping block
    addSteelPart(new THREE.BoxGeometry(0.20, 0.004, 0.092), new THREE.Vector3(6.82, 1.192, 12.42), -0.45);

    // Table-resting thick raw pork shoulder chunk beside chopping block (Ref-Meat-01)
    const chunkCard = createCamberedCutoutCard(0.28, 0.22, stockUV['pork_shoulder_chunk'], 0.055, false);
    chunkCard.rotateX(-Math.PI * 0.38);
    organicGeos.push(prepareForMerge(chunkCard, new THREE.Vector3(11.46, 1.08, 12.18), Math.PI / 2));
    chunkCard.dispose();

    // Desaturated dark-crimson / rust damp residue decals on chopping blocks, steel counter lips & floor drains!
    addDecal('crimson_wood_stain', 0.48, 0.48, new THREE.Vector3(11.42, 1.186, 13.45), 0.5);
    addDecal('crimson_wood_stain', 0.44, 0.44, new THREE.Vector3(6.82, 1.186, 12.42), 1.8);
    addDecal('crimson_drain_seep', 0.55, 1.65, new THREE.Vector3(11.55, 1.005, 12.85), 0, 0.13);
    addDecal('crimson_drain_seep', 0.72, 1.95, new THREE.Vector3(11.82, 0.009, 13.1), 0.05);
    addDecal('crimson_drain_seep', 0.65, 1.45, new THREE.Vector3(11.68, 0.009, 11.7), -0.12);
    addDecal('crimson_drain_seep', 0.68, 1.85, new THREE.Vector3(7.18, 0.009, 12.7), 0.04);
    addDecal('crimson_drain_seep', 0.55, 1.35, new THREE.Vector3(5.35, 0.009, 10.35), 1.57);

    // =========================================================================
    // 2. ZONE 3 CANTONESE SIU MEI ROAST SHOWCASES (潮興滷味 M91 & 汕頭獅頭鵝 M92)
    //    Mapped from Ref-Roast-04 & Updated Target 04: Double rails inside foggy glass showcase,
    //    glistening dark-amber roasted geese, ginger-yellow poached chickens, lower-rail curved
    //    crescent crispy roasted pork belly & red sausages, bottom stainless platters & amber glaze!
    // =========================================================================
    const roastCases = [
      // 潮興滷味 west-facing showcase (x = 25.38, z = 11.2..14.6)
      { x: 25.42, z0: 11.35, z1: 14.35, alongZ: true, faceYaw: -Math.PI / 2 },
      // 汕頭獅頭鵝 north-facing showcase (x = 25.8..28.5, z = 10.88)
      { x: 27.15, z0: 10.88, z1: 10.88, alongZ: false, x0: 25.95, x1: 28.35, faceYaw: Math.PI },
    ];

    for (const rc of roastCases) {
      if (rc.alongZ) {
        const len = rc.z1 - rc.z0 + 0.3;
        const zm = (rc.z0 + rc.z1) * 0.5;
        // Upper & lower stainless hanging rails inside glass case
        addSteelPart(new THREE.CylinderGeometry(0.015, 0.015, len, 8), new THREE.Vector3(rc.x, 2.14, zm), 0, Math.PI / 2);
        addSteelPart(new THREE.CylinderGeometry(0.013, 0.013, len, 8), new THREE.Vector3(rc.x, 1.74, zm), 0, Math.PI / 2);

        // Upper rail: 3 glistening dark-amber Roast Geese + 2 Poached White-Cut Chickens (matching Target 04!)
        const upperItems: Array<{ z: number; key: string; w: number; h: number }> = [
          { z: 11.65, key: 'roast_goose', w: 0.28, h: 0.52 },
          { z: 12.12, key: 'roast_goose', w: 0.29, h: 0.54 },
          { z: 12.60, key: 'roast_goose', w: 0.28, h: 0.52 },
          { z: 13.42, key: 'poached_chicken', w: 0.25, h: 0.38 },
          { z: 13.86, key: 'poached_chicken', w: 0.24, h: 0.37 },
        ];
        for (const it of upperItems) {
          addSHook(rc.x, 2.14, it.z, rc.faceYaw);
          organicGeos.push(
            ...createVolumetricHangingCutout(
              it.w,
              it.h,
              stockUV[it.key],
              new THREE.Vector3(rc.x, 2.07, it.z),
              rc.faceYaw,
              true
            )
          );
        }

        // Lower rail: 3 curved crescent Crispy Roasted Pork Belly strips + Hanging Chinese Sausages!
        const lowerItems: Array<{ z: number; key: string; w: number; h: number }> = [
          { z: 12.78, key: 'crispy_pork_belly', w: 0.24, h: 0.30 },
          { z: 13.15, key: 'crispy_pork_belly', w: 0.24, h: 0.30 },
          { z: 13.52, key: 'crispy_pork_belly', w: 0.23, h: 0.29 },
          { z: 13.95, key: 'chinese_sausages', w: 0.22, h: 0.38 },
        ];
        for (const it of lowerItems) {
          addSHook(rc.x, 1.74, it.z, rc.faceYaw);
          organicGeos.push(
            ...createVolumetricHangingCutout(
              it.w,
              it.h,
              stockUV[it.key],
              new THREE.Vector3(rc.x, 1.67, it.z),
              rc.faceYaw,
              false
            )
          );
        }

        // Bottom shallow rectangular stainless trays + congealed dark-amber roast glaze decals!
        for (let tz = 11.55; tz <= 14.15; tz += 0.65) {
          addSteelPart(new THREE.BoxGeometry(0.42, 0.025, 0.52), new THREE.Vector3(rc.x - 0.04, 0.99, tz));
          addDecal('amber_roast_glaze', 0.36, 0.44, new THREE.Vector3(rc.x - 0.04, 1.006, tz));
        }
      } else {
        const x0 = rc.x0 ?? 26.0;
        const x1 = rc.x1 ?? 28.3;
        const len = x1 - x0 + 0.3;
        const xm = (x0 + x1) * 0.5;
        addSteelPart(new THREE.CylinderGeometry(0.015, 0.015, len, 8), new THREE.Vector3(xm, 2.14, rc.z0), 0, 0, Math.PI / 2);
        addSteelPart(new THREE.CylinderGeometry(0.013, 0.013, len, 8), new THREE.Vector3(xm, 1.74, rc.z0), 0, 0, Math.PI / 2);

        const gooseXs = [26.25, 26.72, 27.18, 27.78, 28.18];
        gooseXs.forEach((gx, idx) => {
          const isChicken = idx >= 3;
          addSHook(gx, 2.14, rc.z0, rc.faceYaw);
          organicGeos.push(
            ...createVolumetricHangingCutout(
              isChicken ? 0.24 : 0.30,
              isChicken ? 0.38 : 0.54,
              stockUV[isChicken ? 'poached_chicken' : 'roast_goose'],
              new THREE.Vector3(gx, 2.07, rc.z0),
              rc.faceYaw,
              true
            )
          );
        });
        for (const tx of [26.35, 27.85]) {
          addSteelPart(new THREE.BoxGeometry(0.52, 0.025, 0.40), new THREE.Vector3(tx, 0.99, rc.z0 - 0.04));
          addDecal('amber_roast_glaze', 0.44, 0.34, new THREE.Vector3(tx, 1.006, rc.z0 - 0.04));
        }
      }
    }

    // =========================================================================
    // 3. ZONE 4 WET SEAFOOD / CHILLED FISH COUNTER (浩賢/同興 北側濕貨魚檯 z = 10.6, x = 4.0..6.7)
    //    Mapped from Ref-Fish-02 & Ref-Fish-03:
    //    - Sloped circular-perforated stainless draining fish counter (`metal_perforated_fish_1k`)
    //    - 6 severed grass-carp tail sections overhanging the front steel lip exposing crimson spine cuts
    //    - Oval stainless fish platters holding pink carp belly fillets & whole chilled sea-bream
    //    - White styrofoam crushed-ice tray holding 6 upward-staring glossy-eyed bighead carp heads
    //      with stained handwritten styrofoam red price stakes (`靚魚頭 $80 元/個`)!
    // =========================================================================
    const fishTableGeo = new THREE.BoxGeometry(1.42, 0.055, 0.78);
    fishTableGeo.rotateX(-0.12); // Sloped toward north aisle (z = 10.6)
    perfFishGeos.push(prepareForMerge(fishTableGeo, new THREE.Vector3(4.65, 1.01, 10.96)));
    fishTableGeo.dispose();

    // 6 Severed silver-scaled fish tails lined up neatly with caudal fins overhanging north counter lip!
    for (let i = 0; i < 6; i++) {
      const fx = 4.06 + i * 0.22;
      const tailCard = createCamberedCutoutCard(0.18, 0.34, stockUV['severed_fish_tail'], 0.032, false);
      // Tilt mostly flat along sloped steel counter with fin drooping slightly over the front edge!
      tailCard.rotateX(-Math.PI * 0.41);
      organicGeos.push(prepareForMerge(tailCard, new THREE.Vector3(fx, 1.035, 10.66), Math.PI));
      tailCard.dispose();
    }

    // Shallow oval stainless fish platters with pink carp belly fillets & chilled whole fish
    for (const [dx, dz, key] of [
      [4.22, 11.12, 'pink_fish_fillets'],
      [4.68, 11.14, 'chilled_whole_fish'],
      [5.12, 11.10, 'pink_fish_fillets'],
    ] as const) {
      const dish = new THREE.CylinderGeometry(0.16, 0.13, 0.022, 14);
      dish.scale(1.35, 1, 0.85);
      addSteelPart(dish, new THREE.Vector3(dx, 1.055, dz), 0.2);

      const fCard = createCamberedCutoutCard(0.28, 0.19, stockUV[key], 0.028, false);
      fCard.rotateX(-Math.PI * 0.45);
      organicGeos.push(prepareForMerge(fCard, new THREE.Vector3(dx, 1.074, dz), Math.PI));
      fCard.dispose();
    }

    // White styrofoam crushed-ice tray (x = 5.55..6.55, z = 10.95) + 6 upward-staring bighead carp heads!
    const trayBase = new THREE.BoxGeometry(0.96, 0.09, 0.68);
    iceTrayGeos.push(prepareForMerge(trayBase, new THREE.Vector3(6.02, 1.02, 10.95)));
    trayBase.dispose();

    // Faceted crushed-ice bed inside styrofoam tray
    const iceBed = new THREE.PlaneGeometry(0.88, 0.60, 8, 6);
    iceBed.rotateX(-Math.PI / 2);
    const icePos = iceBed.getAttribute('position');
    for (let i = 0; i < icePos.count; i++) {
      const jitter = ((i * 73) % 11) * 0.0022;
      icePos.setY(i, icePos.getY(i) + jitter);
    }
    iceBed.computeVertexNormals();
    iceTrayGeos.push(prepareForMerge(iceBed, new THREE.Vector3(6.02, 1.072, 10.95)));
    iceBed.dispose();

    // 2 rows x 3 cols of upward-staring severed dark-olive bighead carp heads on crushed ice!
    for (let r = 0; r < 2; r++) {
      for (let c = 0; c < 3; c++) {
        const hx = 5.72 + c * 0.29;
        const hz = 10.76 + r * 0.26;
        const headCard = createCamberedCutoutCard(0.22, 0.24, stockUV['staring_fish_head'], 0.045, false);
        // Pitched 42 deg upward toward north aisle so wet eyes catch the player's flashlight!
        headCard.rotateX(-Math.PI * 0.26);
        organicGeos.push(
          prepareForMerge(headCard, new THREE.Vector3(hx, 1.115 + r * 0.02, hz), Math.PI + (c - 1) * 0.14)
        );
        headCard.dispose();
      }
    }

    // Handwritten stained styrofoam red price stakes (`靚魚頭 $80 元/個`) standing behind fish heads!
    for (const sx of [5.75, 6.26]) {
      const card = new THREE.BoxGeometry(0.22, 0.28, 0.018);
      remapUV(card, posterAtlas.uvMap['fish_foam_price_card']);
      priceStakeGeos.push(prepareForMerge(card, new THREE.Vector3(sx, 1.32, 11.24), Math.PI));
      card.dispose();
      addSteelPart(new THREE.CylinderGeometry(0.004, 0.004, 0.22, 5), new THREE.Vector3(sx, 1.14, 11.24));
    }

    // =========================================================================
    // COMMIT MERGED BATCHES (Minimal Draw Calls!)
    // =========================================================================
    const mergedSteel = mergeAndDispose(steelGeos);
    if (mergedSteel) {
      this.root.add(
        new THREE.Mesh(
          mergedSteel,
          new THREE.MeshStandardMaterial({
            map: steelSet.map,
            normalMap: steelSet.normalMap,
            roughnessMap: steelSet.ormMap,
            metalnessMap: steelSet.ormMap,
            roughness: 0.85,
            metalness: 0.92,
          })
        )
      );
    }

    const mergedPerf = mergeAndDispose(perfFishGeos);
    if (mergedPerf) {
      perfFishSet.map.repeat.set(2.5, 1.5);
      perfFishSet.normalMap.repeat.set(2.5, 1.5);
      perfFishSet.ormMap.repeat.set(2.5, 1.5);
      this.root.add(
        new THREE.Mesh(
          mergedPerf,
          new THREE.MeshStandardMaterial({
            map: perfFishSet.map,
            normalMap: perfFishSet.normalMap,
            roughnessMap: perfFishSet.ormMap,
            metalnessMap: perfFishSet.ormMap,
            roughness: 0.78,
            metalness: 0.88,
          })
        )
      );
    }

    const mergedIce = mergeAndDispose(iceTrayGeos);
    if (mergedIce) {
      this.root.add(
        new THREE.Mesh(
          mergedIce,
          new THREE.MeshStandardMaterial({
            color: '#DCE6EC',
            roughness: 0.22,
            metalness: 0.06,
          })
        )
      );
    }

    const mergedWoodHandles = mergeAndDispose(woodHandleGeos);
    if (mergedWoodHandles) {
      this.root.add(
        new THREE.Mesh(
          mergedWoodHandles,
          new THREE.MeshStandardMaterial({
            color: '#4E3124',
            roughness: 0.55,
            metalness: 0.05,
          })
        )
      );
    }

    const mergedPriceStakes = mergeAndDispose(priceStakeGeos);
    if (mergedPriceStakes) {
      this.root.add(
        new THREE.Mesh(
          mergedPriceStakes,
          new THREE.MeshStandardMaterial({
            map: posterAtlas.map,
            roughness: 0.75,
            metalness: 0.02,
          })
        )
      );
    }

    const mergedOrganic = mergeAndDispose(organicGeos);
    if (mergedOrganic) {
      const m = new THREE.Mesh(mergedOrganic, this.organicMat);
      m.receiveShadow = true;
      this.root.add(m);
    }

    const mergedDecals = mergeAndDispose(decalGeos);
    if (mergedDecals) {
      const dm = new THREE.Mesh(mergedDecals, this.decalMat);
      dm.renderOrder = 2;
      this.root.add(dm);
    }
  }

  /**
   * Phase 2 Horror Anomaly Hook: Fired when `cleaver_chop_heard` occurs near 友誠興.
   * Causes hanging pork cuts to surge into a 3.8x pendulum aftershock (decaying over 14s to 1.65x)
   * and sharpens damp crimson residue specular contrast under oblique flashlight sweeps!
   */
  public triggerCleaverAftershock(): void {
    this.aftershockTriggered = true;
    this.aftershockTimer = 14.0;
    this.swayUniforms.uButcherSwayMult.value = 3.8;
    this.decalUniforms.uSpecularBoost.value = 1.95;
  }

  public getAnomalyState(): { butcherSwayMult: number; decalSpecularBoost: number } {
    return {
      butcherSwayMult: this.swayUniforms.uButcherSwayMult.value,
      decalSpecularBoost: this.decalUniforms.uSpecularBoost.value,
    };
  }

  public update(dt: number, elapsedSec: number, redEmergencyMode: boolean): void {
    this.swayUniforms.uTime.value = elapsedSec;
    this.decalMat.lightMapIntensity = redEmergencyMode ? 0.22 : 0.95;

    if (this.aftershockTriggered) {
      if (this.aftershockTimer > 0) {
        this.aftershockTimer = Math.max(0, this.aftershockTimer - dt);
        const t = this.aftershockTimer / 14.0; // 1 -> 0 over 14s
        this.swayUniforms.uButcherSwayMult.value = THREE.MathUtils.lerp(1.65, 3.8, t * t);
        this.decalUniforms.uSpecularBoost.value = THREE.MathUtils.lerp(1.55, 1.95, t);
      } else {
        this.swayUniforms.uButcherSwayMult.value = 1.65;
        this.decalUniforms.uSpecularBoost.value = 1.55;
      }
    }
  }
}
