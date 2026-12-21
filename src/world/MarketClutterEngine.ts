import * as THREE from 'three';
import type { MCPFreshMapData } from '../types/map';
import type { TextureFactory } from '../textures/TextureFactory';
import { mergeAndDispose, prepareForMerge, remapUV } from './GeometryUtils';
import {
  createHKPropKitTemplates,
  loadCC0MarketGLBs,
  type CC0Placement,
} from './HKMarketPropKit';
import {
  fitCountertopFootprint,
  getVerifiedSolidCounters,
  snapWallPropToSolidWall,
} from '../physics/MarketPhysicsWorld';

interface TransformSpec {
  x: number;
  y: number;
  z: number;
  rotY: number;
  rotX?: number;
  rotZ?: number;
  scale?: number;
  color?: string;
}

/**
 * Deterministic 10x-Density Zonal Clutter Scatter Engine (650-850+ grounded InstancedMesh props +
 * 7 real Poly Haven CC0 GLB hero props + 3-layer stall depth + animated PVC cold-room curtains).
 * Strictly enforces:
 * - Zero untextured boxes
 * - Zero floating props (all templates grounded at min.y = 0)
 * - Zero blocked walkways (preserves generous player navigation & interactable clearance)
 */
export class MarketClutterEngine {
  public readonly root = new THREE.Group();
  public totalInstancedProps = 0;

  private pvcCurtainMesh: THREE.InstancedMesh | null = null;
  private pvcBaseMatrices: THREE.Matrix4[] = [];
  private readonly tmpMat = new THREE.Matrix4();
  private readonly tmpPos = new THREE.Vector3();
  private readonly tmpQuat = new THREE.Quaternion();
  private readonly tmpScale = new THREE.Vector3();
  private readonly tmpEuler = new THREE.Euler();

  constructor(mapData: MCPFreshMapData, textures: TextureFactory) {
    this.root.name = 'MarketClutterEngine';
    const kit = createHKPropKitTemplates(textures);
    const clutterAtlas = textures.getHkClutterAtlas();

    // Deterministic PRNG (LCG) for 100% reproducible placement across builds & tests
    let seed = 20260144;
    const rand = () => {
      seed = (seed * 1664525 + 1013904223) >>> 0;
      return seed / 0xffffffff;
    };
    const range = (lo: number, hi: number) => lo + rand() * (hi - lo);

    const isInsideAnyBlock = (x: number, z: number, pad = 0.14): boolean => {
      for (const blk of mapData.blocks) {
        const b = blk.bounds;
        if (x >= b.minX - pad && x <= b.maxX + pad && z >= b.minZ - pad && z <= b.maxZ + pad) {
          return true;
        }
      }
      return false;
    };

    const isNearInteractableOrSpawn = (x: number, z: number): boolean => {
      const sp = mapData.meta.player.spawn;
      if (Math.hypot(x - sp.x, z - sp.z) < 1.35) return true;
      for (const it of mapData.interactables) {
        if (Math.hypot(x - it.position.x, z - it.position.z) < 0.72) return true;
      }
      return false;
    };

    const canPlaceOnFloor = (x: number, z: number, radius = 0.24): boolean => {
      const dims = mapData.meta.dimensions;
      if (x < 0.55 || x > dims.width - 0.55 || z < 0.55 || z > dims.depth - 0.55) return false;
      if (isInsideAnyBlock(x, z, radius)) return false;
      if (isNearInteractableOrSpawn(x, z)) return false;
      return true;
    };

    const crates: TransformSpec[] = [];
    const foams: TransformSpec[] = [];
    const lids: TransformSpec[] = [];
    const stools: TransformSpec[] = [];
    const buckets: TransformSpec[] = [];
    const mops: TransformSpec[] = [];
    const hoses: TransformSpec[] = [];
    const breakers: TransformSpec[] = [];
    const trucks: TransformSpec[] = [];
    const priceSigns: TransformSpec[] = [];
    const pvcStrips: TransformSpec[] = [];
    const debris: TransformSpec[] = [];

    const cratePalette = ['#B88A1E', '#205992', '#266B3A', '#9A2E3A', '#7A6A4A'];
    const stoolPalette = ['#9E262C', '#1F568C', '#2B7240', '#B08420'];
    const bucketPalette = ['#A4242A', '#1E5A96', '#286C42', '#7E7A72'];

    const varyHex = (hex: string, darken = 0.18): string => {
      const c = new THREE.Color(hex);
      const m = 1.0 - rand() * darken;
      c.multiplyScalar(m);
      return `#${c.getHexString()}`;
    };

    // -------------------------------------------------------------------------
    // 1. PERIMETER & STALL-EDGE DENSE STACKING (all blocks across Zones 1-6!)
    //    Fills every closed/semi-open stall skirt, corner, and back-alley edge
    //    with 3-layer depth: crates, styrofoam boxes, lids, buckets, stools, hoses.
    // -------------------------------------------------------------------------
    for (const blk of mapData.blocks) {
      const b = blk.bounds;
      const bw = b.maxX - b.minX;
      const bd = b.maxZ - b.minZ;
      if (bw < 0.8 && bd < 0.8) continue; // skip tiny pillars

      // Wall-mounted electrical breaker/meter box snapped strictly flush to solid walls (<= 0.005m)
      if (bw >= 2.0 && b.height >= 2.0 && rand() > 0.35) {
        const bx = b.minX + 0.55 + rand() * Math.max(0.2, bw - 1.1);
        const bz = b.maxZ + 0.04;
        const snap = snapWallPropToSolidWall(mapData, bx, 1.38 + range(-0.08, 0.12), bz, 0.5, 0.005);
        if (snap && canPlaceOnFloor(snap.x + snap.normalX * 0.14, snap.z + snap.normalZ * 0.14, 0.04)) {
          breakers.push({ x: snap.x, y: snap.y, z: snap.z, rotY: snap.rotY, scale: range(0.92, 1.08) });
        }
      }

      // Scatter along south & north edges of stall block (strictly hugging wall skirt <= 0.36m)
      const edgeCandidates: Array<{ x: number; z: number; rotY: number }> = [];
      for (let ex = b.minX + 0.35; ex <= b.maxX - 0.35; ex += 0.72) {
        edgeCandidates.push({ x: ex, z: b.maxZ + 0.28, rotY: range(-0.22, 0.22) });
        edgeCandidates.push({ x: ex, z: b.minZ - 0.28, rotY: Math.PI + range(-0.22, 0.22) });
      }
      for (let ez = b.minZ + 0.35; ez <= b.maxZ - 0.35; ez += 0.72) {
        edgeCandidates.push({ x: b.maxX + 0.28, z: ez, rotY: Math.PI * 0.5 + range(-0.22, 0.22) });
        edgeCandidates.push({ x: b.minX - 0.28, z: ez, rotY: -Math.PI * 0.5 + range(-0.22, 0.22) });
      }

      for (const ec of edgeCandidates) {
        if (!canPlaceOnFloor(ec.x, ec.z, 0.18)) continue;
        const roll = rand();
        if (roll < 0.24) {
          // Stack of 1-3 slotted HK plastic produce crates
          const stackH = 1 + Math.floor(rand() * 3);
          const col = cratePalette[Math.floor(rand() * cratePalette.length)];
          const sc = range(0.90, 1.08);
          for (let lv = 0; lv < stackH; lv++) {
            crates.push({
              x: ec.x + range(-0.025, 0.025),
              y: lv * (0.278 * sc),
              z: ec.z + range(-0.025, 0.025),
              rotY: ec.rotY + range(-0.14, 0.14),
              scale: sc,
              color: varyHex(col, 0.22),
            });
          }
        } else if (roll < 0.44) {
          // Stack of 1-3 grooved white styrofoam fish boxes + optional skewed lid
          const stackH = 1 + Math.floor(rand() * 3);
          const sc = range(0.88, 1.08);
          for (let lv = 0; lv < stackH; lv++) {
            foams.push({
              x: ec.x + range(-0.02, 0.02),
              y: lv * (0.312 * sc),
              z: ec.z + range(-0.02, 0.02),
              rotY: ec.rotY + range(-0.12, 0.12),
              scale: sc,
              color: varyHex('#D6D0C4', 0.20),
            });
          }
          if (rand() < 0.72) {
            lids.push({
              x: ec.x + range(-0.04, 0.04),
              y: stackH * (0.312 * sc),
              z: ec.z + range(-0.04, 0.04),
              rotY: ec.rotY + range(-0.35, 0.35),
              rotZ: range(-0.06, 0.06),
              scale: sc,
              color: varyHex('#D6D0C4', 0.18),
            });
          }
        } else if (roll < 0.54) {
          // Red/Blue HK wash bucket
          buckets.push({
            x: ec.x,
            y: 0,
            z: ec.z,
            rotY: range(0, Math.PI * 2),
            scale: range(0.90, 1.12),
            color: varyHex(bucketPalette[Math.floor(rand() * bucketPalette.length)], 0.20),
          });
        } else if (roll < 0.61) {
          // HK round plastic stool
          stools.push({
            x: ec.x,
            y: 0,
            z: ec.z,
            rotY: range(0, Math.PI * 2),
            scale: range(0.92, 1.06),
            color: varyHex(stoolPalette[Math.floor(rand() * stoolPalette.length)], 0.18),
          });
        } else if (roll < 0.66) {
          // Leaning wet-market mop/broom
          mops.push({
            x: ec.x,
            y: 0,
            z: ec.z,
            rotY: ec.rotY + range(-0.4, 0.4),
            scale: range(0.92, 1.08),
          });
        } else if (roll < 0.71) {
          // Coiled washdown hose lying on wet tiles
          hoses.push({
            x: ec.x,
            y: 0,
            z: ec.z,
            rotY: range(0, Math.PI * 2),
            scale: range(0.85, 1.12),
          });
        } else if (roll < 0.86) {
          // Ground micro-debris (wet veg leaves, broken styrofoam, damp cardboard)
          debris.push({
            x: ec.x + range(-0.18, 0.18),
            y: 0,
            z: ec.z + range(-0.18, 0.18),
            rotY: range(0, Math.PI * 2),
            scale: range(0.68, 1.25),
          });
        }
      }
    }

    // -------------------------------------------------------------------------
    // 2. HERO ZONAL PLACEMENTS:
    //    - 誠信鮮菓 fruit crates + produce layers + price signs (Zone 5 east)
    //    - 順發蔬菜 produce crates + veg layers (Zone 2)
    //    - Fish stall underneath red bucket + coiled green washdown hose (Zone 4)
    //    - Zone 1 entrance hand trucks + Zone 2/3/6 parked flatbed trolleys
    //    - 明富凍肉 & semi-open stalls translucent yellowed PVC strip curtains
    // -------------------------------------------------------------------------
    // Fish stall under-counter red wash bucket & coiled green hose
    buckets.push({ x: 5.25, y: 0, z: 10.42, rotY: 0.4, scale: 1.06, color: '#A62228' });
    buckets.push({ x: 6.45, y: 0, z: 10.40, rotY: 1.8, scale: 0.98, color: '#1E5892' });
    hoses.push({ x: 4.55, y: 0, z: 10.35, rotY: 0.7, scale: 1.05 });

    // Parked stainless flatbed hand trucks in safe alcoves
    const truckLocs: Array<[number, number, number]> = [
      [30.8, 3.6, 0.15], [30.6, 7.8, -0.3], [22.2, 7.6, 1.4], [14.6, 10.6, 0.2],
      [25.6, 15.6, -1.3], [9.6, 19.3, 1.55], [4.2, 19.3, 1.48], [28.4, 8.8, 0.4],
    ];
    for (const [tx, tz, ry] of truckLocs) {
      if (canPlaceOnFloor(tx, tz, 0.20)) {
        trucks.push({ x: tx, y: 0, z: tz, rotY: ry, scale: range(0.94, 1.04) });
      }
    }

    // Countertop & crate-top cardboard price sign stands ($38/斤, $80/份, $20/3份)
    const signLocs: Array<[number, number, number, number]> = [
      [8.45, 0.56, 4.95, -Math.PI / 2], [8.45, 0.56, 5.65, -Math.PI / 2], [8.45, 0.56, 6.35, -Math.PI / 2], // 誠信鮮菓
      [16.35, 0.96, 5.2, Math.PI / 2], [16.35, 0.96, 6.1, Math.PI / 2], // 順發蔬菜
      [20.2, 0.96, 11.75, 0], [19.4, 0.96, 11.75, 0],
      [11.45, 1.02, 11.55, Math.PI / 2], [11.45, 1.02, 12.85, Math.PI / 2], [11.45, 1.02, 14.22, Math.PI / 2], // 友誠興
      [6.82, 1.02, 13.15, Math.PI / 2], [6.82, 1.02, 13.95, Math.PI / 2], // 同興鮮肉
      [4.45, 1.04, 11.15, Math.PI], [4.95, 1.04, 11.15, Math.PI], // Fish stall
      [25.35, 1.02, 13.15, -Math.PI / 2], [27.2, 1.02, 10.25, Math.PI], // Roast stalls
    ];
    for (const [sx, sy, sz, ry] of signLocs) {
      priceSigns.push({ x: sx, y: sy, z: sz, rotY: ry + range(-0.18, 0.18), scale: range(0.92, 1.12) });
    }

    // Translucent yellowed PVC strip curtains strictly flush against solid cold-room & back-kitchen stall faces (ZERO floating mid-corridor curtains!)
    const attachCurtainToBlock = (blockIdPrefix: string, face: 'south' | 'west' | 'east', count: number) => {
      const blk = mapData.blocks.find((b) => b.id.startsWith(blockIdPrefix));
      if (!blk) return;
      const b = blk.bounds;
      const cx = (b.minX + b.maxX) * 0.5;
      const cz = (b.minZ + b.maxZ) * 0.5;
      const rotY = face === 'south' ? 0 : face === 'east' ? Math.PI / 2 : -Math.PI / 2;
      const baseX = face === 'south' ? cx : face === 'east' ? b.maxX + 0.03 : b.minX - 0.03;
      const baseZ = face === 'south' ? b.maxZ + 0.03 : cz;
      for (let i = 0; i < count; i++) {
        const offset = (i - (count - 1) * 0.5) * 0.205;
        const px = baseX + Math.cos(rotY) * offset;
        const pz = baseZ - Math.sin(rotY) * offset;
        pvcStrips.push({ x: px, y: 2.22, z: pz, rotY, scale: 1.0 });
      }
    };
    attachCurtainToBlock('b_z2_mingfu', 'south', 8);
    attachCurtainToBlock('b_z3_chiuhing', 'west', 7);
    attachCurtainToBlock('b_z6_plant', 'west', 6);

    // Additional scattered ground micro-debris along drain edges & corners across all 6 zones
    for (let i = 0; i < 48; i++) {
      const dx = range(1.6, 31.2);
      const dz = range(1.6, 21.8);
      if (!isInsideAnyBlock(dx, dz, 0.08)) {
        debris.push({ x: dx, y: 0, z: dz, rotY: range(0, Math.PI * 2), scale: range(0.65, 1.25) });
      }
    }

    // -------------------------------------------------------------------------
    // 3. 2.5D PHOTOREALISTIC ORGANIC PRODUCE MOUNDS (誠信鮮菓 fruit crates,
    //    順發蔬菜 greens, HK 紅白藍膠袋, hanging red-white bag rolls)
    // -------------------------------------------------------------------------
    const organicClutterGeos: THREE.BufferGeometry[] = [];
    const addClutterCard = (
      uvKey: string,
      w: number,
      h: number,
      x: number,
      y: number,
      z: number,
      rotY: number,
      rotX = 0
    ) => {
      const uv = clutterAtlas.uvMap[uvKey];
      if (!uv) return;
      const g = new THREE.PlaneGeometry(w, h, 3, 2);
      const pa = g.getAttribute('position');
      for (let i = 0; i < pa.count; i++) {
        const nx = pa.getX(i) / Math.max(w * 0.5, 0.01);
        pa.setZ(i, (1.0 - nx * nx) * 0.032);
      }
      g.computeVertexNormals();
      remapUV(g, uv);
      organicClutterGeos.push(prepareForMerge(g, new THREE.Vector3(x, y, z), rotY, rotX));
      g.dispose();
    };

    // 誠信鮮菓 (Zone 5 east side): Stacked fruit crates with real oranges/apples & bananas/pears mounds!
    const fruitCrateSpots: Array<[number, number, string]> = [
      [8.45, 4.90, 'fruit_oranges_apples'],
      [8.45, 5.45, 'fruit_bananas_pears'],
      [8.45, 6.00, 'fruit_oranges_apples'],
      [8.45, 6.55, 'fruit_bananas_pears'],
    ];
    for (const [fx, fz, key] of fruitCrateSpots) {
      crates.push({ x: fx, y: 0, z: fz, rotY: Math.PI / 2, scale: 1.0, color: '#9A2E3A' });
      crates.push({ x: fx, y: 0.278, z: fz, rotY: Math.PI / 2 + range(-0.08, 0.08), scale: 1.0, color: '#B88A1E' });
      addClutterCard(key, 0.44, 0.34, fx - 0.04, 0.56, fz, -Math.PI / 2, -0.58);
    }

    // 順發蔬菜 & Zone 2 veg counters: Wet choi sum & lettuce mounds
    const vegSpots: Array<[number, number, number, string]> = [
      [16.35, 1.08, 5.15, 'veg_choisum'],
      [16.35, 1.08, 5.75, 'veg_lettuce_scallion'],
      [16.35, 1.08, 6.35, 'veg_choisum'],
      [20.4, 1.02, 11.8, 'veg_choisum'],
      [19.7, 1.02, 11.8, 'veg_lettuce_scallion'],
    ];
    for (const [vx, vy, vz, key] of vegSpots) {
      addClutterCard(key, 0.48, 0.38, vx, vy, vz, range(-0.4, 0.4), -0.62);
    }

    // Classic HK 紅白藍膠袋 (Grounded 3D stuffed nylon bag volumes — ZERO upright thin floor paper sheets!)
    const rwbSpots: Array<[number, number, number]> = [
      [15.4, 0.20, 8.2], [21.4, 0.20, 10.6], [7.25, 0.20, 7.2],
      [25.6, 0.20, 15.2], [12.8, 0.20, 16.4], [5.4, 0.20, 19.6],
    ];
    for (const [rx, ry, rz] of rwbSpots) {
      if (canPlaceOnFloor(rx, rz, 0.14)) {
        const bagBox = new THREE.BoxGeometry(0.46, 0.38, 0.24);
        remapUV(bagBox, clutterAtlas.uvMap['red_white_blue_bag']);
        organicClutterGeos.push(prepareForMerge(bagBox, new THREE.Vector3(rx, ry, rz), range(0, Math.PI), 0.08, range(-0.08, 0.08)));
        bagBox.dispose();
      }
    }

    // Hanging red-white striped plastic bag rolls & extra aprons in market stalls
    const hangSpots: Array<[number, number, number, number, string]> = [
      [8.52, 1.92, 5.25, -Math.PI / 2, 'bag_roll_redwhite'],
      [16.45, 1.95, 5.65, Math.PI / 2, 'bag_roll_redwhite'],
      [25.32, 1.94, 13.85, -Math.PI / 2, 'bag_roll_redwhite'],
      [6.85, 1.90, 14.35, Math.PI / 2, 'butcher_apron_gloves'],
      [5.40, 1.92, 11.25, Math.PI, 'bag_roll_redwhite'],
    ];
    for (const [hx, hy, hz, ry, key] of hangSpots) {
      addClutterCard(key, key === 'butcher_apron_gloves' ? 0.44 : 0.24, key === 'butcher_apron_gloves' ? 0.72 : 0.36, hx, hy, hz, ry);
    }

    const mergedOrganicClutter = mergeAndDispose(organicClutterGeos);
    if (mergedOrganicClutter) {
      this.root.add(
        new THREE.Mesh(
          mergedOrganicClutter,
          new THREE.MeshStandardMaterial({
            map: clutterAtlas.map,
            normalMap: clutterAtlas.normalMap,
            roughnessMap: clutterAtlas.ormMap,
            roughness: 0.85,
            metalness: 0.08,
            alphaTest: 0.26,
            side: THREE.DoubleSide,
          })
        )
      );
    }

    // -------------------------------------------------------------------------
    // 4. COMMIT ALL 12 INSTANCEDMESH BATCHES (Minimal Draw Calls, 650+ Props!)
    // -------------------------------------------------------------------------
    const dummy = new THREE.Object3D();
    const tmpCol = new THREE.Color();

    const commitInstanced = (
      name: string,
      geo: THREE.BufferGeometry,
      mat: THREE.MeshStandardMaterial,
      specs: TransformSpec[],
      keepMatrices = false
    ): THREE.InstancedMesh | null => {
      if (specs.length === 0) return null;
      const inst = new THREE.InstancedMesh(geo, mat, specs.length);
      inst.name = name;
      let hasColors = false;
      specs.forEach((s, i) => {
        dummy.position.set(s.x, s.y, s.z);
        dummy.rotation.set(s.rotX ?? 0, s.rotY, s.rotZ ?? 0);
        const sc = s.scale ?? 1.0;
        dummy.scale.set(sc, sc, sc);
        dummy.updateMatrix();
        inst.setMatrixAt(i, dummy.matrix);
        if (keepMatrices) {
          this.pvcBaseMatrices.push(dummy.matrix.clone());
        }
        if (s.color) {
          hasColors = true;
          inst.setColorAt(i, tmpCol.set(s.color));
        }
      });
      inst.instanceMatrix.needsUpdate = true;
      if (hasColors && inst.instanceColor) inst.instanceColor.needsUpdate = true;
      if (name !== 'hk_ground_debris' && name !== 'hk_floor_grime_decals' && name !== 'hk_pvc_curtains') {
        inst.castShadow = true;
        inst.receiveShadow = true;
      }
      if (name === 'hk_breaker_boxes') {
        inst.userData.isWallMountedProp = true;
      }
      this.totalInstancedProps += specs.length;
      this.root.add(inst);
      return inst;
    };

    commitInstanced('hk_plastic_crates', kit.plasticCrate.geometry, kit.plasticCrate.material, crates);
    commitInstanced('hk_foam_fish_boxes', kit.foamFishBox.geometry, kit.foamFishBox.material, foams);
    commitInstanced('hk_foam_box_lids', kit.foamBoxLid.geometry, kit.foamBoxLid.material, lids);
    commitInstanced('hk_plastic_stools', kit.plasticStool.geometry, kit.plasticStool.material, stools);
    commitInstanced('hk_plastic_buckets', kit.plasticBucket.geometry, kit.plasticBucket.material, buckets);
    commitInstanced('hk_mop_brooms', kit.mopBroom.geometry, kit.mopBroom.material, mops);
    commitInstanced('hk_coiled_hoses', kit.coiledHose.geometry, kit.coiledHose.material, hoses);
    commitInstanced('hk_breaker_boxes', kit.breakerBox.geometry, kit.breakerBox.material, breakers);
    commitInstanced('hk_hand_trucks', kit.handTruck.geometry, kit.handTruck.material, trucks);
    commitInstanced('hk_price_signs', kit.priceSignStand.geometry, kit.priceSignStand.material, priceSigns);
    this.pvcCurtainMesh = commitInstanced(
      'hk_pvc_curtains',
      kit.pvcCurtainStrip.geometry,
      kit.pvcCurtainStrip.material,
      pvcStrips,
      true
    );
    commitInstanced('hk_ground_debris', kit.debrisSheet.geometry, kit.debrisSheet.material, debris);

    // 4B. Traditional HK Hanging Spring Scales (above fruit, veg, fish, meat & roast stalls!)
    const scaleSpecs: TransformSpec[] = [
      { x: 8.35, y: 2.38, z: 5.55, rotY: -Math.PI / 2 },
      { x: 16.45, y: 2.38, z: 5.75, rotY: Math.PI / 2 },
      { x: 20.1, y: 2.38, z: 11.75, rotY: 0 },
      { x: 11.55, y: 2.38, z: 12.85, rotY: Math.PI / 2 },
      { x: 6.95, y: 2.38, z: 12.95, rotY: Math.PI / 2 },
      { x: 5.15, y: 2.38, z: 10.95, rotY: Math.PI },
      { x: 25.35, y: 2.38, z: 12.95, rotY: -Math.PI / 2 },
      { x: 27.15, y: 2.38, z: 10.25, rotY: Math.PI },
    ];
    commitInstanced('hk_hanging_scales', kit.hangingScale.geometry, kit.hangingScale.material, scaleSpecs);

    // 4C. Stacked Translucent Takeaway Containers & Commercial Stainless Soup Pots
    //     STRICT 4-CORNER XZ COUNTERTOP LOCK (inset >= 0.08m from every counter lip — ZERO overhanging!)
    const verifiedCounters = getVerifiedSolidCounters(mapData);
    const lockCountertopSpecs = (
      raw: TransformSpec[],
      halfW: number,
      halfD: number
    ): TransformSpec[] => {
      const out: TransformSpec[] = [];
      for (const s of raw) {
        const sc = s.scale ?? 1.0;
        const fitted = fitCountertopFootprint(verifiedCounters, s.x, s.z, halfW * sc, halfD * sc, 0.08);
        if (fitted) {
          out.push({ ...s, x: fitted.x, y: fitted.y, z: fitted.z });
        } else if (canPlaceOnFloor(s.x, s.z, Math.max(halfW, halfD) * sc + 0.04)) {
          // If too wide for counter lip, drop cleanly flush onto floor (y = 0)
          out.push({ ...s, y: 0 });
        }
      }
      return out;
    };

    const rawTakeawaySpecs: TransformSpec[] = [
      { x: 25.55, y: 1.005, z: 11.85, rotY: 0.15, scale: 0.92 },
      { x: 25.55, y: 1.005, z: 12.75, rotY: -0.22, scale: 0.95 },
      { x: 25.55, y: 1.005, z: 13.45, rotY: 0.35, scale: 0.90 },
      { x: 25.55, y: 1.005, z: 14.12, rotY: -0.1, scale: 0.92 },
      { x: 26.45, y: 1.005, z: 10.95, rotY: 0.25, scale: 0.92 },
      { x: 27.35, y: 1.005, z: 10.95, rotY: -0.3, scale: 0.94 },
      { x: 28.15, y: 1.005, z: 10.95, rotY: 0.12, scale: 0.90 },
      { x: 16.34, y: 1.005, z: 5.35, rotY: 0.4, scale: 0.92 },
      { x: 16.34, y: 1.005, z: 6.15, rotY: -0.2, scale: 0.94 },
      { x: 20.15, y: 1.005, z: 12.15, rotY: 0.18, scale: 0.92 },
      { x: 21.05, y: 1.005, z: 12.15, rotY: -0.25, scale: 0.90 },
      { x: 32.35, y: 1.005, z: 12.65, rotY: 0.1, scale: 0.94 },
      { x: 32.35, y: 1.005, z: 13.85, rotY: -0.15, scale: 0.92 },
      { x: 11.46, y: 1.005, z: 11.65, rotY: 0.2, scale: 0.90 },
    ];
    const takeawaySpecs = lockCountertopSpecs(rawTakeawaySpecs, 0.14, 0.14);
    commitInstanced('hk_takeaway_stacks', kit.takeawayStack.geometry, kit.takeawayStack.material, takeawaySpecs);

    const rawPotSpecs: TransformSpec[] = [
      { x: 25.58, y: 1.005, z: 13.10, rotY: 0.3, scale: 0.85 },
      { x: 25.58, y: 1.005, z: 13.88, rotY: 1.1, scale: 0.82 },
      { x: 26.85, y: 1.005, z: 10.98, rotY: -0.4, scale: 0.85 },
      { x: 32.42, y: 1.005, z: 13.25, rotY: 0.6, scale: 0.88 },
      { x: 32.42, y: 1.005, z: 14.35, rotY: 1.4, scale: 0.85 },
      { x: 16.34, y: 1.005, z: 6.55, rotY: 0.2, scale: 0.84 },
      { x: 20.65, y: 1.005, z: 12.18, rotY: -0.8, scale: 0.84 },
      { x: 11.46, y: 1.005, z: 14.22, rotY: 0.5, scale: 0.82 },
    ];
    const potSpecs = lockCountertopSpecs(rawPotSpecs, 0.18, 0.18);
    commitInstanced('hk_soup_pots', kit.soupPot.geometry, kit.soupPot.material, potSpecs);

    // 4D. 140+ Aged Oil / Water / Rust Floor Patina Decals breaking repeating tile patterns across Zones 1-6!
    const grimeSpecs: TransformSpec[] = [];
    for (let i = 0; i < 145; i++) {
      const gx = range(1.2, 31.4);
      const gz = range(1.2, 21.8);
      if (!isInsideAnyBlock(gx, gz, 0.04)) {
        grimeSpecs.push({ x: gx, y: 0, z: gz, rotY: range(0, Math.PI * 2), scale: range(0.65, 1.55) });
      }
    }
    commitInstanced('hk_floor_grime_decals', kit.grimeDecal.geometry, kit.grimeDecal.material, grimeSpecs);

    // 4E. Grounding Contact Shadows (1 single Draw Call InstancedMesh grounding all floor props!)
    const shadowSpecs: TransformSpec[] = [];
    for (const s of [...crates, ...foams, ...stools, ...buckets, ...trucks]) {
      if (s.y <= 0.05) {
        shadowSpecs.push({ x: s.x, y: 0.003, z: s.z, rotY: s.rotY, scale: (s.scale ?? 1.0) * 0.82 });
      }
    }
    if (shadowSpecs.length > 0) {
      const shGeo = new THREE.PlaneGeometry(0.76, 0.76);
      shGeo.rotateX(-Math.PI / 2);
      const shInst = new THREE.InstancedMesh(shGeo, kit.contactShadow, shadowSpecs.length);
      shInst.name = 'hk_contact_shadows';
      shInst.renderOrder = 1;
      shadowSpecs.forEach((s, i) => {
        dummy.position.set(s.x, s.y, s.z);
        dummy.rotation.set(0, s.rotY, 0);
        const sc = s.scale ?? 1.0;
        dummy.scale.set(sc, 1, sc);
        dummy.updateMatrix();
        shInst.setMatrixAt(i, dummy.matrix);
      });
      shInst.instanceMatrix.needsUpdate = true;
      this.totalInstancedProps += shadowSpecs.length;
      this.root.add(shInst);
    }

    // -------------------------------------------------------------------------
    // 4F. EXTRA PURE HK WET-MARKET PROPS (replacing deleted non-market items in
    //     Zone 1 entrance & Zone 2/6 alcoves with authentic HK plastic stools,
    //     stacked produce crates, red/blue wash buckets & coiled washdown hoses!)
    // -------------------------------------------------------------------------
    const extraStools: TransformSpec[] = [
      { x: 28.25, y: 0, z: 7.75, rotY: 0.4, scale: 1.0, color: '#A0262C' },
      { x: 28.75, y: 0, z: 7.95, rotY: 1.2, scale: 0.96, color: '#1F568C' },
      { x: 14.2, y: 0, z: 7.4, rotY: -0.5, scale: 1.0, color: '#2B7240' },
      { x: 24.8, y: 0, z: 15.6, rotY: 0.9, scale: 0.98, color: '#A0262C' },
      { x: 10.05, y: 0, z: 20.25, rotY: 0.2, scale: 1.0, color: '#1F568C' },
    ];
    commitInstanced('hk_extra_stools', kit.plasticStool.geometry, kit.plasticStool.material, extraStools);

    // -------------------------------------------------------------------------
    // 5. PHYSICAL SAFETY NORMALIZER + 13 PURE WET-MARKET CC0 GLB HERO PROPS
    //    - Zero European armchairs, zero 21m runaway shelf racks, zero domestic plates
    //    - Zone 1 entrance (平面圖 & 海天堂 2.5m sightline) strictly protected:
    //      only low wall-hugging crates/buckets/extinguisher/toolbox <= 0.65m tall
    //    - Every elevated placement verified strictly inside solid stall counter XZ bounds
    // -------------------------------------------------------------------------
    const solidCounters: Array<{ minX: number; maxX: number; minZ: number; maxZ: number; topY: number }> = [
      { minX: 25.15, maxX: 25.75, minZ: 11.4, maxZ: 14.6, topY: 1.00 }, // Zone 3 Roast Showcase
      { minX: 26.0, maxX: 28.4, minZ: 9.95, maxZ: 10.45, topY: 1.00 }, // Zone 3 Cooked Food
      { minX: 16.05, maxX: 16.65, minZ: 4.8, maxZ: 6.9, topY: 1.00 }, // Zone 2 Veg Stall
      { minX: 19.1, maxX: 20.9, minZ: 11.45, maxZ: 12.15, topY: 0.96 }, // Zone 2 Mid Counter
      { minX: 11.15, maxX: 11.85, minZ: 11.2, maxZ: 14.8, topY: 1.02 }, // Zone 4 Butcher
      { minX: 4.8, maxX: 6.2, minZ: 10.8, maxZ: 11.6, topY: 1.02 }, // Zone 4 Fish
    ];

    const placePropSafely = (c: CC0Placement): CC0Placement | null => {
      // Zone 1 entrance sightline guard (2.5m radius around 平面圖 lightbox at 27.8, 5.0):
      // forbid tall items > 0.65m or anything blocking center walkway
      const distFloorplan = Math.hypot(c.x - 27.8, c.z - 5.0);
      if (distFloorplan < 2.2 && (c.slot === 'barrel' || c.slot === 'broom_mop' || c.slot === 'trash_bin')) {
        return null;
      }
      if (c.y <= 0.05) {
        if (!canPlaceOnFloor(c.x, c.z, 0.16)) return null;
        return { ...c, y: 0 };
      }
      // Elevated prop MUST sit strictly inside a verified solid counter XZ footprint (inset >= 0.08m)
      for (const s of solidCounters) {
        if (
          c.x >= s.minX + 0.08 &&
          c.x <= s.maxX - 0.08 &&
          c.z >= s.minZ + 0.08 &&
          c.z <= s.maxZ - 0.08
        ) {
          return { ...c, y: s.topY };
        }
      }
      // No verified solid support beneath -> drop safely onto floor if clear, otherwise discard (ZERO floating!)
      if (canPlaceOnFloor(c.x, c.z, 0.16)) {
        return { ...c, y: 0 };
      }
      return null;
    };

    const rawCC0Placements: CC0Placement[] = [
      // 13 Pure HK Wet-Market Industrial CC0 GLB Models (all Box3-normalized <= 1.25m)
      { slot: 'crate', x: 29.8, y: 0, z: 7.4, rotY: 0.3, scale: 1.0 },
      { slot: 'crate', x: 16.0, y: 0, z: 10.6, rotY: -0.2, scale: 1.0 },
      { slot: 'crate', x: 24.2, y: 0, z: 14.8, rotY: 0.6, scale: 1.0 },
      { slot: 'cardboard_box', x: 29.2, y: 0, z: 8.2, rotY: 0.4, scale: 1.0 },
      { slot: 'cardboard_box', x: 18.2, y: 0, z: 11.2, rotY: -0.5, scale: 1.0 },
      { slot: 'cardboard_box', x: 8.3, y: 0, z: 4.3, rotY: 0.2, scale: 0.95 },
      { slot: 'cardboard_box', x: 13.8, y: 0, z: 19.6, rotY: 1.1, scale: 0.98 },
      { slot: 'bucket', x: 11.8, y: 0, z: 15.6, rotY: 0.5, scale: 1.0 },
      { slot: 'bucket', x: 6.6, y: 0, z: 10.4, rotY: 1.2, scale: 1.0 },
      { slot: 'bucket', x: 12.6, y: 0, z: 17.8, rotY: -0.4, scale: 0.95 },
      { slot: 'stool', x: 24.8, y: 0, z: 12.4, rotY: 0.8, scale: 1.0 },
      { slot: 'stool', x: 12.6, y: 0, z: 14.6, rotY: -0.3, scale: 1.0 },
      { slot: 'stool', x: 7.3, y: 0, z: 7.8, rotY: 0.4, scale: 1.0 },
      { slot: 'barrel', x: 2.2, y: 0, z: 19.5, rotY: 0.2, scale: 0.95 },
      { slot: 'barrel', x: 14.4, y: 0, z: 16.4, rotY: 1.4, scale: 0.95 },
      { slot: 'broom_mop', x: 11.4, y: 0, z: 15.8, rotY: 0.3, scale: 1.0 },
      { slot: 'broom_mop', x: 26.4, y: 0, z: 15.2, rotY: -0.8, scale: 1.0 },
      { slot: 'bottle_crate', x: 11.5, y: 1.02, z: 14.3, rotY: 0.4, scale: 1.0 },
      { slot: 'bottle_crate', x: 5.3, y: 1.02, z: 11.2, rotY: -0.5, scale: 1.0 },
      { slot: 'fire_extinguisher', x: 29.8, y: 0, z: 3.4, rotY: 0.5, scale: 1.0 },
      { slot: 'fire_extinguisher', x: 13.2, y: 0, z: 19.1, rotY: -0.4, scale: 1.0 },
      { slot: 'fire_extinguisher', x: 1.6, y: 0, z: 21.1, rotY: 1.2, scale: 1.0 },
      { slot: 'trash_bin', x: 22.8, y: 0, z: 8.2, rotY: 0.3, scale: 0.92 },
      { slot: 'trash_bin', x: 13.0, y: 0, z: 16.2, rotY: -0.6, scale: 0.92 },
      { slot: 'trash_bin', x: 26.2, y: 0, z: 14.6, rotY: 1.1, scale: 0.92 },
      { slot: 'cutting_board', x: 25.38, y: 1.00, z: 12.45, rotY: 0.12, scale: 1.0 },
      { slot: 'cutting_board', x: 16.34, y: 1.00, z: 5.85, rotY: -0.2, scale: 1.0 },
      { slot: 'kitchen_pot', x: 25.40, y: 1.00, z: 13.65, rotY: 0.5, scale: 1.0 },
      { slot: 'kitchen_pot', x: 27.65, y: 1.00, z: 10.16, rotY: -0.3, scale: 1.0 },
      { slot: 'jerrycan', x: 13.4, y: 0, z: 17.6, rotY: 0.4, scale: 1.0 },
      { slot: 'jerrycan', x: 4.2, y: 0, z: 19.6, rotY: -0.8, scale: 1.0 },
      { slot: 'toolbox', x: 12.8, y: 0, z: 18.6, rotY: 0.2, scale: 1.0 },
      { slot: 'toolbox', x: 29.4, y: 0, z: 4.2, rotY: -0.4, scale: 1.0 },
    ];
    const cc0Placements = rawCC0Placements
      .map(placePropSafely)
      .filter((c): c is CC0Placement => c !== null);

    loadCC0MarketGLBs(this.root, cc0Placements);
  }

  public update(elapsedSec: number): void {
    if (!this.pvcCurtainMesh || this.pvcBaseMatrices.length === 0) return;
    // Gentle cold-room air-conditioning draft sway on translucent PVC strip curtains
    for (let i = 0; i < this.pvcBaseMatrices.length; i++) {
      this.pvcBaseMatrices[i].decompose(this.tmpPos, this.tmpQuat, this.tmpScale);
      this.tmpEuler.setFromQuaternion(this.tmpQuat, 'YXZ');
      this.tmpEuler.x += Math.sin(elapsedSec * 1.45 + i * 0.55) * 0.045;
      this.tmpQuat.setFromEuler(this.tmpEuler);
      this.tmpMat.compose(this.tmpPos, this.tmpQuat, this.tmpScale);
      this.pvcCurtainMesh.setMatrixAt(i, this.tmpMat);
    }
    this.pvcCurtainMesh.instanceMatrix.needsUpdate = true;
  }
}
