import * as THREE from 'three';
import type { MCPFreshMapData } from '../types/map';
import {
  buildHeroCorpseGroup,
  createAnatomyMaterials,
  createAnatomyPropTemplates,
  type CorpsePose,
} from './CrimeSceneAnatomyKit';

interface PropPlacement {
  x: number;
  y: number;
  z: number;
  rotY: number;
  rotX?: number;
  rotZ?: number;
  scale?: number;
}

interface CorpsePlacement {
  pose: CorpsePose;
  zone: string;
  x: number;
  y: number;
  z: number;
  rotY: number;
}

/**
 * Fictional Survival-Horror Crime Scene Scatter Engine (Zones 1-6):
 * Populates >= 14 articulated 3D Hero Corpses, >= 80 instanced 3D severed heads/limbs/intestines/bones,
 * and 90+ glossy arterial blood pools, wall splatters, 5-finger blood handprints & grounding contact shadows.
 * Strictly preserves player corridor navigation and fills all formerly empty Zone 2 & Zone 3 stalls.
 */
export class MassacreSceneEngine {
  public readonly root = new THREE.Group();
  public totalHeroCorpses = 0;
  public totalAnatomyInstances = 0;
  public totalBloodDecals = 0;

  constructor(mapData: MCPFreshMapData) {
    this.root.name = 'MassacreSceneEngine';
    const mats = createAnatomyMaterials();
    const tpl = createAnatomyPropTemplates();

    let seed = 180144;
    const rand = () => {
      seed = (seed * 1664525 + 1013904223) >>> 0;
      return seed / 0xffffffff;
    };
    const range = (lo: number, hi: number) => lo + rand() * (hi - lo);

    const bloodPools: PropPlacement[] = [];
    const contactShadows: PropPlacement[] = [];

    // -------------------------------------------------------------------------
    // 1. 14 ARTICULATED 3D HERO CORPSES ACROSS ALL 6 ZONES
    //    (Includes Zone 2 empty stalls, Zone 3 roast glass showcases, Zone 4 meat hooks,
    //     Zone 1 entrance corner, Zone 5 sundries alley, and Zone 6 plant/EXIT corridor!)
    // -------------------------------------------------------------------------
    const corpseSpecs: CorpsePlacement[] = [
      // Zone 1 Entrance & Corner
      { pose: 'prone_dragged', zone: 'zone1', x: 29.8, y: 0.0, z: 7.2, rotY: 2.35 },
      { pose: 'slumped_eviscerated', zone: 'zone1', x: 28.4, y: 0.0, z: 3.3, rotY: 0.42 },

      // Zone 2 Central Radial & Formerly Empty Counters (新盈 / 菜檔)
      { pose: 'countertop_slumped', zone: 'zone2', x: 16.32, y: 1.00, z: 5.85, rotY: Math.PI / 2 },
      { pose: 'countertop_slumped', zone: 'zone2', x: 20.15, y: 0.96, z: 11.75, rotY: 0.08 },
      { pose: 'prone_dragged', zone: 'zone2', x: 19.6, y: 0.0, z: 8.65, rotY: -1.15 },
      { pose: 'slumped_eviscerated', zone: 'zone2', x: 14.3, y: 0.0, z: 7.45, rotY: 0.25 },

      // Zone 3 Roast Showcase (fills empty glass showcase!) & Arcade
      { pose: 'countertop_slumped', zone: 'zone3', x: 25.40, y: 1.00, z: 13.55, rotY: -Math.PI / 2 },
      { pose: 'suspended_hook', zone: 'zone3', x: 25.48, y: 2.02, z: 12.65, rotY: -Math.PI / 2 },
      { pose: 'slumped_eviscerated', zone: 'zone3', x: 26.25, y: 0.0, z: 15.15, rotY: -0.75 },

      // Zone 4 Butcher Hooks & Drain
      { pose: 'suspended_hook', zone: 'zone4', x: 11.38, y: 2.12, z: 12.68, rotY: Math.PI / 2 },
      { pose: 'suspended_hook', zone: 'zone4', x: 6.80, y: 2.12, z: 13.25, rotY: Math.PI / 2 },
      { pose: 'prone_dragged', zone: 'zone4', x: 12.15, y: 0.0, z: 14.85, rotY: 0.15 },

      // Zone 5 Sundries Alley
      { pose: 'slumped_eviscerated', zone: 'zone5', x: 7.88, y: 0.0, z: 3.85, rotY: 0.05 },

      // Zone 6 Plant Room & EXIT Escape Corridor
      { pose: 'slumped_eviscerated', zone: 'zone6', x: 12.85, y: 0.0, z: 18.25, rotY: -1.45 },
      { pose: 'prone_dragged', zone: 'zone6', x: 9.85, y: 0.0, z: 20.55, rotY: 1.52 },
    ];

    corpseSpecs.forEach((cs, idx) => {
      const grp = buildHeroCorpseGroup(cs.pose, mats, idx * 3.7 + 1.1);
      grp.position.set(cs.x, cs.y, cs.z);
      grp.rotation.y = cs.rotY;
      this.root.add(grp);
      this.totalHeroCorpses++;

      // Grounded blood pool + soft contact shadow right under every corpse (or below suspended hook!)
      const poolY = cs.pose === 'countertop_slumped' ? cs.y + 0.008 : 0.006;
      bloodPools.push({ x: cs.x, y: poolY, z: cs.z, rotY: range(0, Math.PI * 2), scale: range(1.15, 1.65) });
      if (cs.pose === 'countertop_slumped') {
        // Secondary drip pool on the floor directly beneath the dangling arm!
        bloodPools.push({
          x: cs.x + Math.sin(cs.rotY) * 0.42,
          y: 0.006,
          z: cs.z + Math.cos(cs.rotY) * 0.42,
          rotY: range(0, Math.PI * 2),
          scale: range(0.75, 1.05),
        });
      }
      if (cs.y <= 0.05) {
        contactShadows.push({ x: cs.x, y: 0.003, z: cs.z, rotY: cs.rotY, scale: 1.45 });
      }
    });

    // -------------------------------------------------------------------------
    // 2. INSTANCED 3D SEVERED HEADS (3 VARIANTS), ARMS, LEGS, COILED INTESTINES,
    //    VISCERA ORGANS, RIBCAGE BONES & FLESH CHUNKS (>= 80 INSTANCES!)
    // -------------------------------------------------------------------------
    const headsPale: PropPlacement[] = [
      // Zone 4 Butcher electronic scale & fish crushed-ice mound!
      { x: 11.52, y: 1.16, z: 12.75, rotY: Math.PI / 2 + 0.15, scale: 1.02 },
      { x: 5.88, y: 1.13, z: 10.96, rotY: Math.PI - 0.25, scale: 0.98 },
      // Zone 3 Roast Showcase (fills empty glass cabinet!)
      { x: 25.44, y: 1.00, z: 12.95, rotY: -Math.PI / 2 + 0.2, scale: 1.04 },
      { x: 27.25, y: 1.00, z: 10.16, rotY: Math.PI + 0.1, scale: 0.96 },
      // Zone 2 Empty Stall Counter
      { x: 16.34, y: 1.00, z: 6.45, rotY: Math.PI / 2 - 0.3, scale: 1.0 },
    ];
    const headsBloated: PropPlacement[] = [
      { x: 11.95, y: 0.0, z: 13.65, rotY: 1.1, scale: 1.05 }, // Zone 4 drain blood pool
      { x: 25.42, y: 1.00, z: 11.95, rotY: -1.4, scale: 1.0 }, // Zone 3 roast cabinet
      { x: 19.35, y: 0.96, z: 11.78, rotY: 0.4, scale: 0.98 }, // Zone 2 veg counter
      { x: 7.45, y: 0.0, z: 5.25, rotY: 2.1, scale: 1.02 }, // Zone 5 alley
    ];
    const headsTilted: PropPlacement[] = [
      { x: 30.1, y: 0.0, z: 6.2, rotY: 0.8, scale: 1.0 }, // Zone 1 entrance corner
      { x: 13.4, y: 0.0, z: 19.4, rotY: -0.7, scale: 1.0 }, // Zone 6 plant corridor
      { x: 4.5, y: 0.0, z: 20.8, rotY: 1.9, scale: 0.96 }, // Zone 6 EXIT hall
      { x: 21.8, y: 0.0, z: 12.4, rotY: -1.2, scale: 1.02 }, // Zone 2 frozen corridor
    ];

    const arms: PropPlacement[] = [
      { x: 30.5, y: 0.0, z: 4.0, rotY: 0.6, scale: 1.0 }, // Zone 1 beside hand truck
      { x: 29.4, y: 0.0, z: 7.6, rotY: 2.4, scale: 0.96 },
      { x: 18.8, y: 0.0, z: 9.8, rotY: -0.9, scale: 1.02 }, // Zone 2 central
      { x: 16.35, y: 1.00, z: 5.15, rotY: 1.3, scale: 0.95 }, // Zone 2 counter
      { x: 25.40, y: 1.00, z: 14.15, rotY: -1.1, scale: 1.0 }, // Zone 3 roast counter
      { x: 26.8, y: 1.00, z: 10.15, rotY: 2.9, scale: 0.98 },
      { x: 11.42, y: 1.03, z: 13.85, rotY: 0.4, scale: 1.04 }, // Zone 4 beside chopping block
      { x: 6.25, y: 1.12, z: 10.82, rotY: -2.1, scale: 0.92 }, // Zone 4 fish ice mound
      { x: 11.88, y: 0.0, z: 12.4, rotY: 1.5, scale: 1.0 }, // Zone 4 butcher drain
      { x: 7.25, y: 0.0, z: 12.9, rotY: -0.4, scale: 0.98 },
      { x: 7.35, y: 0.0, z: 6.45, rotY: 0.8, scale: 1.0 }, // Zone 5 alley
      { x: 8.35, y: 0.0, z: 4.45, rotY: -1.7, scale: 0.95 },
      { x: 12.2, y: 0.0, z: 16.8, rotY: 0.3, scale: 1.02 }, // Zone 6 sink corridor
      { x: 6.8, y: 0.0, z: 20.4, rotY: 1.8, scale: 1.0 }, // Zone 6 escape corridor
      { x: 2.4, y: 0.0, z: 21.4, rotY: -0.6, scale: 0.98 }, // Near EXIT door
    ];

    const legs: PropPlacement[] = [
      { x: 28.9, y: 0.0, z: 8.2, rotY: 1.1, scale: 1.0 },
      { x: 21.4, y: 0.0, z: 8.4, rotY: -0.5, scale: 0.96 },
      { x: 15.6, y: 0.0, z: 10.8, rotY: 2.2, scale: 1.02 },
      { x: 25.9, y: 0.0, z: 13.8, rotY: -1.4, scale: 1.0 },
      { x: 12.4, y: 0.0, z: 11.6, rotY: 0.7, scale: 0.98 },
      { x: 7.6, y: 0.0, z: 4.8, rotY: 1.9, scale: 1.02 },
      { x: 8.2, y: 0.0, z: 7.2, rotY: -2.3, scale: 0.95 },
      { x: 11.9, y: 0.0, z: 19.8, rotY: 0.4, scale: 1.0 },
      { x: 5.2, y: 0.0, z: 20.3, rotY: 2.7, scale: 1.0 },
      { x: 17.4, y: 0.0, z: 12.4, rotY: -0.9, scale: 0.96 },
    ];

    const intestines: PropPlacement[] = [
      { x: 29.6, y: 0.0, z: 6.8, rotY: 0.4, scale: 1.05 }, // Zone 1
      { x: 16.34, y: 1.00, z: 5.45, rotY: 1.2, scale: 0.95 }, // Zone 2 counter
      { x: 19.75, y: 0.96, z: 11.78, rotY: -0.6, scale: 0.92 }, // Zone 2 veg counter
      { x: 25.44, y: 1.00, z: 12.35, rotY: 0.8, scale: 1.02 }, // Zone 3 roast cabinet
      { x: 27.65, y: 1.00, z: 10.16, rotY: -1.1, scale: 0.95 }, // Zone 3 front showcase
      { x: 11.46, y: 1.03, z: 12.42, rotY: 0.3, scale: 1.08 }, // Zone 4 友誠興 counter
      { x: 11.92, y: 0.0, z: 13.15, rotY: 2.1, scale: 1.15 }, // Zone 4 butcher drain
      { x: 6.82, y: 1.03, z: 13.65, rotY: -0.9, scale: 0.98 }, // Zone 4 同興
      { x: 5.25, y: 1.04, z: 10.95, rotY: 1.6, scale: 0.88 }, // Zone 4 fish counter
      { x: 7.75, y: 0.0, z: 4.35, rotY: 0.5, scale: 1.06 }, // Zone 5 alley
      { x: 12.45, y: 0.0, z: 17.5, rotY: -1.3, scale: 1.10 }, // Zone 6 sink
      { x: 8.65, y: 0.0, z: 20.55, rotY: 2.5, scale: 1.04 }, // Zone 6 escape corridor
    ];

    const viscera: PropPlacement[] = [
      { x: 28.8, y: 0.0, z: 3.9, rotY: 0.7, scale: 1.0 },
      { x: 17.8, y: 0.0, z: 9.2, rotY: -1.1, scale: 1.05 },
      { x: 20.6, y: 0.96, z: 11.78, rotY: 0.4, scale: 0.92 },
      { x: 25.42, y: 1.00, z: 13.15, rotY: 1.9, scale: 1.0 },
      { x: 26.5, y: 1.00, z: 10.15, rotY: -0.4, scale: 0.95 },
      { x: 11.44, y: 1.03, z: 11.85, rotY: 2.2, scale: 1.06 },
      { x: 11.85, y: 0.0, z: 14.25, rotY: 0.9, scale: 1.12 },
      { x: 7.15, y: 0.0, z: 12.15, rotY: -1.6, scale: 1.0 },
      { x: 8.15, y: 0.0, z: 5.85, rotY: 0.3, scale: 0.95 },
      { x: 12.75, y: 0.0, z: 18.9, rotY: 1.4, scale: 1.08 },
      { x: 6.15, y: 0.0, z: 20.65, rotY: -0.8, scale: 1.02 },
      { x: 3.15, y: 0.0, z: 21.25, rotY: 2.0, scale: 0.96 },
    ];

    const ribs: PropPlacement[] = [
      { x: 29.3, y: 0.0, z: 6.4, rotY: 0.5, scale: 1.0 },
      { x: 18.4, y: 0.0, z: 10.2, rotY: -1.2, scale: 0.96 },
      { x: 25.42, y: 1.00, z: 13.85, rotY: 0.9, scale: 0.92 },
      { x: 11.88, y: 0.0, z: 12.75, rotY: 1.8, scale: 1.08 },
      { x: 11.44, y: 1.03, z: 14.12, rotY: -0.3, scale: 0.94 },
      { x: 7.22, y: 0.0, z: 13.45, rotY: 2.4, scale: 1.02 },
      { x: 7.55, y: 0.0, z: 6.15, rotY: -0.7, scale: 0.95 },
      { x: 12.35, y: 0.0, z: 16.15, rotY: 1.1, scale: 1.0 },
      { x: 9.25, y: 0.0, z: 20.42, rotY: 0.2, scale: 1.04 },
      { x: 4.15, y: 0.0, z: 20.68, rotY: -1.9, scale: 0.98 },
    ];

    const chunks: PropPlacement[] = [];
    for (const src of [...headsPale, ...headsBloated, ...intestines]) {
      chunks.push({
        x: src.x + range(-0.24, 0.24),
        y: src.y,
        z: src.z + range(-0.24, 0.24),
        rotY: range(0, Math.PI * 2),
        scale: range(0.82, 1.28),
      });
    }

    const dummy = new THREE.Object3D();
    const commitInst = (
      name: string,
      geo: THREE.BufferGeometry,
      mat: THREE.Material,
      specs: PropPlacement[],
      addGroundPool = false
    ) => {
      if (specs.length === 0) return;
      const inst = new THREE.InstancedMesh(geo, mat, specs.length);
      inst.name = name;
      specs.forEach((s, i) => {
        dummy.position.set(s.x, s.y, s.z);
        dummy.rotation.set(s.rotX ?? 0, s.rotY, s.rotZ ?? 0);
        const sc = s.scale ?? 1.0;
        dummy.scale.set(sc, sc, sc);
        dummy.updateMatrix();
        inst.setMatrixAt(i, dummy.matrix);
        if (addGroundPool) {
          bloodPools.push({ x: s.x, y: s.y + 0.005, z: s.z, rotY: range(0, Math.PI * 2), scale: range(0.45, 0.85) });
          if (s.y <= 0.05) {
            contactShadows.push({ x: s.x, y: 0.003, z: s.z, rotY: s.rotY, scale: 0.55 });
          }
        }
      });
      inst.instanceMatrix.needsUpdate = true;
      this.totalAnatomyInstances += specs.length;
      this.root.add(inst);
    };

    commitInst('anatomy_heads_pale', tpl.severedHeadPale, mats.paleSkin, headsPale, true);
    commitInst('anatomy_heads_bloated', tpl.severedHeadBloated, mats.paleSkin, headsBloated, true);
    commitInst('anatomy_heads_tilted', tpl.severedHeadTilted, mats.paleSkin, headsTilted, true);
    commitInst('anatomy_severed_arms', tpl.severedArm, mats.paleSkin, arms, true);
    commitInst('anatomy_severed_legs', tpl.severedLeg, mats.bloodCloth, legs, true);
    commitInst('anatomy_coiled_intestines', tpl.coiledIntestines, mats.viscera, intestines, false);
    commitInst('anatomy_viscera_piles', tpl.visceraPile, mats.wetFlesh, viscera, false);
    commitInst('anatomy_ribcage_bones', tpl.ribcageFragments, mats.bone, ribs, false);
    commitInst('anatomy_flesh_chunks', tpl.fleshChunks, mats.wetFlesh, chunks, false);

    // -------------------------------------------------------------------------
    // 3. 90+ GLOSSY BLOOD POOLS, ARTERIAL WALL SPLATTERS, 5-FINGER BLOOD HANDPRINTS
    //    AND GROUNDING CONTACT SHADOWS
    // -------------------------------------------------------------------------
    // Extra corridor blood streams (Zone 1 steps, Zone 2 drag trail, Zone 6 EXIT trail)
    const extraPools: Array<[number, number, number]> = [
      [31.0, 5.2, 1.1], [30.4, 5.8, 0.9], [29.2, 5.0, 1.2], [23.8, 9.6, 1.15],
      [21.0, 9.4, 1.3], [17.8, 9.6, 1.25], [14.8, 9.5, 1.1], [12.4, 13.8, 1.35],
      [7.8, 8.2, 1.05], [7.9, 5.6, 1.15], [12.4, 16.5, 1.2], [11.2, 20.5, 1.3],
      [8.0, 20.6, 1.35], [5.8, 20.6, 1.25], [2.8, 21.4, 1.4], [1.4, 21.8, 1.2],
    ];
    for (const [bx, bz, sc] of extraPools) {
      bloodPools.push({ x: bx, y: 0.006, z: bz, rotY: range(0, Math.PI * 2), scale: sc });
    }

    const poolGeo = new THREE.PlaneGeometry(1.05, 1.05);
    poolGeo.rotateX(-Math.PI / 2);
    const poolInst = new THREE.InstancedMesh(poolGeo, mats.bloodPool, bloodPools.length);
    poolInst.name = 'massacre_blood_pools';
    poolInst.renderOrder = 3;
    bloodPools.forEach((bp, i) => {
      dummy.position.set(bp.x, bp.y, bp.z);
      dummy.rotation.set(0, bp.rotY, 0);
      const sc = bp.scale ?? 1.0;
      dummy.scale.set(sc, 1, sc * range(0.82, 1.22));
      dummy.updateMatrix();
      poolInst.setMatrixAt(i, dummy.matrix);
    });
    poolInst.instanceMatrix.needsUpdate = true;
    this.totalBloodDecals += bloodPools.length;
    this.root.add(poolInst);

    // Wall-snapped arterial blood splatters & desperate 5-finger sliding blood handprints!
    const wallSplatters: PropPlacement[] = [];
    const handprints: PropPlacement[] = [];
    for (const blk of mapData.blocks) {
      const b = blk.bounds;
      const bw = b.maxX - b.minX;
      const bd = b.maxZ - b.minZ;
      if (bw < 1.2 && bd < 1.2) continue;
      const cx = (b.minX + b.maxX) * 0.5;
      const cz = (b.minZ + b.maxZ) * 0.5;
      // Attach arterial spray or blood handprint flush (0.018m) onto stall walls
      if (rand() < 0.72) {
        wallSplatters.push({ x: cx + range(-0.4, 0.4), y: range(0.85, 1.75), z: b.maxZ + 0.018, rotY: 0, scale: range(0.75, 1.35) });
      }
      if (rand() < 0.65) {
        handprints.push({ x: b.maxX + 0.018, y: range(0.95, 1.55), z: cz + range(-0.4, 0.4), rotY: Math.PI / 2, scale: range(0.55, 0.82) });
      }
      if (rand() < 0.58) {
        wallSplatters.push({ x: b.minX - 0.018, y: range(0.85, 1.75), z: cz + range(-0.4, 0.4), rotY: -Math.PI / 2, scale: range(0.75, 1.25) });
      }
    }
    // Signature desperate handprints right beside Zone 6 EXIT door & Zone 1 entrance!
    handprints.push({ x: 0.08, y: 1.38, z: 21.12, rotY: Math.PI / 2, scale: 0.72 });
    handprints.push({ x: 0.08, y: 1.18, z: 22.42, rotY: Math.PI / 2, scale: 0.68 });
    wallSplatters.push({ x: 0.08, y: 1.48, z: 20.65, rotY: Math.PI / 2, scale: 1.25 });

    const wallQuadGeo = new THREE.PlaneGeometry(1.0, 1.0);
    if (wallSplatters.length > 0) {
      const spInst = new THREE.InstancedMesh(wallQuadGeo, mats.wallSplatter, wallSplatters.length);
      spInst.name = 'massacre_wall_splatters';
      spInst.renderOrder = 3;
      wallSplatters.forEach((ws, i) => {
        dummy.position.set(ws.x, ws.y, ws.z);
        dummy.rotation.set(0, ws.rotY, range(-0.25, 0.25));
        const sc = ws.scale ?? 1.0;
        dummy.scale.set(sc, sc, 1);
        dummy.updateMatrix();
        spInst.setMatrixAt(i, dummy.matrix);
      });
      spInst.instanceMatrix.needsUpdate = true;
      this.totalBloodDecals += wallSplatters.length;
      this.root.add(spInst);
    }

    if (handprints.length > 0) {
      const hpInst = new THREE.InstancedMesh(wallQuadGeo, mats.bloodHandprint, handprints.length);
      hpInst.name = 'massacre_blood_handprints';
      hpInst.renderOrder = 3;
      handprints.forEach((hp, i) => {
        dummy.position.set(hp.x, hp.y, hp.z);
        dummy.rotation.set(0, hp.rotY, range(-0.18, 0.18));
        const sc = hp.scale ?? 0.65;
        dummy.scale.set(sc, sc * 1.25, 1);
        dummy.updateMatrix();
        hpInst.setMatrixAt(i, dummy.matrix);
      });
      hpInst.instanceMatrix.needsUpdate = true;
      this.totalBloodDecals += handprints.length;
      this.root.add(hpInst);
    }

    // Contact shadow grounding discs under every floor corpse & severed part
    if (contactShadows.length > 0) {
      const shGeo = new THREE.PlaneGeometry(0.95, 0.95);
      shGeo.rotateX(-Math.PI / 2);
      const shInst = new THREE.InstancedMesh(shGeo, mats.contactShadow, contactShadows.length);
      shInst.name = 'massacre_contact_shadows';
      shInst.renderOrder = 1;
      contactShadows.forEach((cs, i) => {
        dummy.position.set(cs.x, cs.y, cs.z);
        dummy.rotation.set(0, cs.rotY, 0);
        const sc = cs.scale ?? 1.0;
        dummy.scale.set(sc, 1, sc);
        dummy.updateMatrix();
        shInst.setMatrixAt(i, dummy.matrix);
      });
      shInst.instanceMatrix.needsUpdate = true;
      this.root.add(shInst);
    }
  }
}
