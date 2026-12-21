import * as THREE from 'three';
import type { MCPFreshMapData } from '../types/map';
import type { TextureFactory } from '../textures/TextureFactory';
import type { ProceduralHorrorAudio } from '../audio/ProceduralHorrorAudio';
import { mergeAndDispose, prepareForMerge } from './GeometryUtils';
import {
  MarketPhysicsWorld,
  snapWallPropToSolidWall,
  type DynamicPropEntry,
} from '../physics/MarketPhysicsWorld';

export interface KickableProp {
  id: string;
  mesh: THREE.Object3D;
  instMesh: THREE.InstancedMesh;
  instIdx: number;
  physicsEntry: DynamicPropEntry;
  pos: THREE.Vector3;
  vel: THREE.Vector3;
  rotY: number;
  angVel: number;
  tilt: number;
  radius: number;
  baseY: number;
  materialKind: 'plastic' | 'metal' | 'foam';
  impactCooldown: number;
}

export interface MarketMechanism {
  id: string;
  kind: 'breaker_box' | 'exhaust_fan' | 'foam_lid' | 'shutter_door';
  labelZh: string;
  pos: THREE.Vector3;
  active: boolean;
  animTimer: number;
  mesh: THREE.Object3D;
}

export interface InspectableClue {
  id: string;
  titleZh: string;
  bodyZh: string;
  pos: THREE.Vector3;
  mesh: THREE.Object3D;
  inspected: boolean;
}

export interface HangingSwingProp {
  mesh: THREE.Object3D;
  basePos: THREE.Vector3;
  angleX: number;
  angleZ: number;
  velX: number;
  velZ: number;
}

/**
 * Interactive Wet-Market Physics (`cannon-es` 3D Rigid Bodies), Operable Mechanisms & Diegetic 3D Clues:
 * - 48 real cannon-es dynamic rigid-body props (buckets, crates, stools, A-frames, cans, lids) with
 *   realistic mass, 3D tumbling, wall/counter bounce, inter-prop collisions, 60-frame pre-settle & 3D audio
 * - All wall-mounted breaker boxes & exhaust fans ray-snapped flush to solid architectural walls (<= 0.005m)
 * - Brush-past swinging hanging red lamps
 * - 11 operable real market mechanisms & 5 grounded diegetic 3D inspectable HK market clues
 */
export class InteractiveWorldSystem {
  public readonly root = new THREE.Group();
  public readonly physics: MarketPhysicsWorld;
  public readonly kickables: KickableProp[] = [];
  public readonly mechanisms: MarketMechanism[] = [];
  public readonly clues: InspectableClue[] = [];
  public readonly swingProps: HangingSwingProp[] = [];

  public breakerBlackoutTimer = 0;
  private exhaustFansRunning = true;
  private readonly fanBlades: THREE.Object3D[] = [];
  private readonly lastPlayerPos = new THREE.Vector3();
  private readonly playerVel = new THREE.Vector3();
  private readonly kickDummy = new THREE.Object3D();

  constructor(mapData: MCPFreshMapData, textures: TextureFactory) {
    this.root.name = 'InteractiveWorldSystem';
    this.physics = new MarketPhysicsWorld(mapData);

    const steelSet = textures.getStainlessSteelSet();
    const woodSet = textures.getButcherOakWoodSet();

    const plasticMat = (hex: string) =>
      new THREE.MeshStandardMaterial({
        map: steelSet.map,
        color: hex,
        roughness: 0.42,
        metalness: 0.05,
      });
    const metalMat = new THREE.MeshStandardMaterial({
      map: steelSet.map,
      normalMap: steelSet.normalMap,
      roughnessMap: steelSet.ormMap,
      color: '#7E868C',
      roughness: 0.36,
      metalness: 0.84,
    });
    const foamMat = new THREE.MeshStandardMaterial({
      map: woodSet.map,
      color: '#CFCBC2',
      roughness: 0.88,
      metalness: 0.0,
    });
    const paperMat = new THREE.MeshStandardMaterial({
      map: woodSet.map,
      color: '#D8CEB8',
      roughness: 0.85,
      metalness: 0.02,
      emissive: new THREE.Color('#282218'),
      emissiveIntensity: 0.25,
    });

    // -------------------------------------------------------------------------
    // 1. 48 REAL CANNON-ES DYNAMIC RIGID-BODY MARKET PROPS
    //    (Center-origin geometries so cannon-es Box COM matches mesh origin 1:1!)
    // -------------------------------------------------------------------------
    const bucketGeo = new THREE.CylinderGeometry(0.155, 0.12, 0.29, 12);
    const canGeo = new THREE.CylinderGeometry(0.036, 0.036, 0.12, 10);
    const lidGeo = new THREE.BoxGeometry(0.54, 0.036, 0.38);
    const crateGeo = new THREE.BoxGeometry(0.46, 0.28, 0.34);
    const stoolGeo = new THREE.CylinderGeometry(0.15, 0.17, 0.44, 10);
    const signParts: THREE.BufferGeometry[] = [];
    const sA = new THREE.BoxGeometry(0.32, 0.60, 0.024);
    signParts.push(prepareForMerge(sA, new THREE.Vector3(0, 0, 0.09), 0, -0.22));
    sA.dispose();
    const sB = new THREE.BoxGeometry(0.32, 0.60, 0.024);
    signParts.push(prepareForMerge(sB, new THREE.Vector3(0, 0, -0.09), 0, 0.22));
    sB.dispose();
    const aFrameGeo = mergeAndDispose(signParts)!;

    const kickSpecs: Array<{
      x: number;
      z: number;
      kind: 'bucket' | 'can' | 'lid' | 'aframe' | 'crate' | 'stool';
      col?: string;
    }> = [
      // Zone 1 Entrance & Aisles
      { x: 30.2, z: 4.4, kind: 'aframe', col: '#C49A18' },
      { x: 29.4, z: 6.2, kind: 'can' },
      { x: 28.8, z: 5.1, kind: 'bucket', col: '#A0262C' },
      { x: 27.6, z: 7.4, kind: 'lid' },
      { x: 26.8, z: 8.6, kind: 'can' },
      // Zone 2 Central TCL & Frozen Corridor
      { x: 23.4, z: 9.2, kind: 'aframe', col: '#C49A18' },
      { x: 21.8, z: 10.1, kind: 'bucket', col: '#1E5892' },
      { x: 20.4, z: 9.2, kind: 'can' },
      { x: 18.8, z: 10.2, kind: 'lid' },
      { x: 17.2, z: 8.9, kind: 'can' },
      { x: 15.8, z: 9.6, kind: 'bucket', col: '#266B3A' },
      { x: 21.2, z: 12.9, kind: 'can' },
      { x: 19.6, z: 12.8, kind: 'lid' },
      { x: 17.8, z: 12.9, kind: 'bucket', col: '#A0262C' },
      { x: 15.6, z: 12.5, kind: 'can' },
      // Zone 3 Roast Arcade
      { x: 24.4, z: 11.8, kind: 'aframe', col: '#C49A18' },
      { x: 24.6, z: 13.8, kind: 'bucket', col: '#1E5892' },
      { x: 26.4, z: 15.4, kind: 'can' },
      { x: 28.2, z: 11.2, kind: 'lid' },
      { x: 29.6, z: 13.6, kind: 'can' },
      // Zone 4 Butcher & Fish
      { x: 12.6, z: 11.8, kind: 'bucket', col: '#A0262C' },
      { x: 12.4, z: 13.8, kind: 'can' },
      { x: 12.5, z: 15.2, kind: 'lid' },
      { x: 7.4, z: 11.6, kind: 'bucket', col: '#1E5892' },
      { x: 7.5, z: 13.4, kind: 'can' },
      { x: 5.8, z: 9.9, kind: 'lid' },
      { x: 4.6, z: 10.1, kind: 'bucket', col: '#A0262C' },
      // Zone 5 Sundries Alley
      { x: 7.6, z: 8.4, kind: 'aframe', col: '#C49A18' },
      { x: 8.1, z: 6.8, kind: 'can' },
      { x: 7.7, z: 5.4, kind: 'bucket', col: '#266B3A' },
      { x: 8.1, z: 4.3, kind: 'can' },
      { x: 7.5, z: 7.4, kind: 'lid' },
      // Zone 6 Plant Room & Escape Corridor
      { x: 12.4, z: 16.6, kind: 'bucket', col: '#1E5892' },
      { x: 12.6, z: 18.2, kind: 'can' },
      { x: 13.2, z: 20.2, kind: 'aframe', col: '#C49A18' },
      { x: 11.4, z: 20.8, kind: 'can' },
      { x: 9.8, z: 20.4, kind: 'lid' },
      { x: 8.2, z: 20.9, kind: 'bucket', col: '#A0262C' },
      { x: 6.4, z: 20.4, kind: 'can' },
      { x: 4.8, z: 20.8, kind: 'can' },
      { x: 3.2, z: 21.1, kind: 'lid' },
      { x: 2.1, z: 21.6, kind: 'can' },
      // 6 Additional dynamic crates & stools (total 48 cannon-es rigid bodies!)
      { x: 29.0, z: 6.8, kind: 'crate', col: '#205992' },
      { x: 22.6, z: 9.5, kind: 'stool', col: '#A0262C' },
      { x: 24.5, z: 12.6, kind: 'crate', col: '#266B3A' },
      { x: 12.5, z: 13.0, kind: 'stool', col: '#1F568C' },
      { x: 7.8, z: 6.1, kind: 'crate', col: '#B88A1E' },
      { x: 10.2, z: 20.6, kind: 'stool', col: '#A0262C' },
    ];

    type DynKind = 'bucket' | 'can' | 'lid' | 'aframe' | 'crate' | 'stool';
    const bucketMat = plasticMat('#FFFFFF');
    const aframeMat = plasticMat('#C49A18');
    const crateDynMat = plasticMat('#FFFFFF');
    const stoolDynMat = plasticMat('#FFFFFF');

    const counts: Record<DynKind, number> = {
      bucket: kickSpecs.filter((k) => k.kind === 'bucket').length,
      can: kickSpecs.filter((k) => k.kind === 'can').length,
      lid: kickSpecs.filter((k) => k.kind === 'lid').length,
      aframe: kickSpecs.filter((k) => k.kind === 'aframe').length,
      crate: kickSpecs.filter((k) => k.kind === 'crate').length,
      stool: kickSpecs.filter((k) => k.kind === 'stool').length,
    };
    const instByKind: Record<DynKind, THREE.InstancedMesh> = {
      bucket: new THREE.InstancedMesh(bucketGeo, bucketMat, Math.max(1, counts.bucket)),
      can: new THREE.InstancedMesh(canGeo, metalMat, Math.max(1, counts.can)),
      lid: new THREE.InstancedMesh(lidGeo, foamMat, Math.max(1, counts.lid)),
      aframe: new THREE.InstancedMesh(aFrameGeo, aframeMat, Math.max(1, counts.aframe)),
      crate: new THREE.InstancedMesh(crateGeo, crateDynMat, Math.max(1, counts.crate)),
      stool: new THREE.InstancedMesh(stoolGeo, stoolDynMat, Math.max(1, counts.stool)),
    };
    instByKind.bucket.name = 'kickable_buckets_inst';
    instByKind.can.name = 'kickable_cans_inst';
    instByKind.lid.name = 'kickable_lids_inst';
    instByKind.aframe.name = 'kickable_aframes_inst';
    instByKind.crate.name = 'kickable_crates_inst';
    instByKind.stool.name = 'kickable_stools_inst';
    for (const im of Object.values(instByKind)) {
      im.castShadow = true;
      im.receiveShadow = true;
      this.root.add(im);
    }

    // Dynamic grounding contact shadows synced every frame with cannon-es rigid bodies (1 Draw Call!)
    const dynShadowGeo = new THREE.PlaneGeometry(0.58, 0.58);
    dynShadowGeo.rotateX(-Math.PI / 2);
    const dynShadowMat = new THREE.MeshBasicMaterial({
      color: '#030508',
      transparent: true,
      opacity: 0.42,
      depthWrite: false,
      polygonOffset: true,
      polygonOffsetFactor: -1,
    });
    const dynShadowInst = new THREE.InstancedMesh(dynShadowGeo, dynShadowMat, kickSpecs.length);
    dynShadowInst.name = 'hk_dynamic_contact_shadows';
    dynShadowInst.renderOrder = 1;
    this.root.add(dynShadowInst);
    this.physics.attachContactShadowMesh(dynShadowInst);

    const cursors: Record<DynKind, number> = { bucket: 0, can: 0, lid: 0, aframe: 0, crate: 0, stool: 0 };
    const tmpCol = new THREE.Color();

    const kindSpec: Record<DynKind, { geo: THREE.BufferGeometry; size: [number, number, number]; mass: number; mat: 'plastic' | 'metal' | 'foam'; r: number }> = {
      bucket: { geo: bucketGeo, size: [0.31, 0.29, 0.31], mass: 1.4, mat: 'plastic', r: 0.20 },
      can: { geo: canGeo, size: [0.08, 0.12, 0.08], mass: 0.4, mat: 'metal', r: 0.10 },
      lid: { geo: lidGeo, size: [0.54, 0.036, 0.38], mass: 0.45, mat: 'foam', r: 0.26 },
      aframe: { geo: aFrameGeo, size: [0.34, 0.60, 0.24], mass: 2.2, mat: 'plastic', r: 0.22 },
      crate: { geo: crateGeo, size: [0.46, 0.28, 0.34], mass: 3.4, mat: 'plastic', r: 0.26 },
      stool: { geo: stoolGeo, size: [0.34, 0.44, 0.34], mass: 2.6, mat: 'plastic', r: 0.22 },
    };

    kickSpecs.forEach((ks, i) => {
      const kind = ks.kind as DynKind;
      const spec = kindSpec[kind];
      const instMesh = instByKind[kind];
      const instIdx = cursors[kind]++;
      const rotY = (i * 1.13) % (Math.PI * 2);

      // Off-scene proxy mesh updated by cannon-es (used for Box3 tests & InstancedMesh sync)
      const proxyMesh = new THREE.Mesh(spec.geo, metalMat);
      proxyMesh.name = `kickable_${kind}_${i}`;

      const physicsEntry = this.physics.addDynamicBoxProp({
        id: proxyMesh.name,
        mesh: proxyMesh,
        x: ks.x,
        y: 0,
        z: ks.z,
        rotY,
        size: spec.size,
        mass: spec.mass,
        materialKind: spec.mat,
        shadowIdx: i,
      });

      this.kickDummy.position.copy(proxyMesh.position);
      this.kickDummy.quaternion.copy(proxyMesh.quaternion);
      this.kickDummy.scale.set(1, 1, 1);
      this.kickDummy.updateMatrix();
      instMesh.setMatrixAt(instIdx, this.kickDummy.matrix);
      if (kind === 'bucket' || kind === 'crate' || kind === 'stool') {
        instMesh.setColorAt(instIdx, tmpCol.set(ks.col ?? '#A0262C'));
      }

      this.kickables.push({
        id: proxyMesh.name,
        mesh: proxyMesh,
        instMesh,
        instIdx,
        physicsEntry,
        pos: proxyMesh.position.clone(),
        vel: new THREE.Vector3(),
        rotY,
        angVel: 0,
        tilt: 0,
        radius: spec.r,
        baseY: 0,
        materialKind: spec.mat,
        impactCooldown: 0,
      });
    });
    for (const im of Object.values(instByKind)) {
      im.instanceMatrix.needsUpdate = true;
      if (im.instanceColor) im.instanceColor.needsUpdate = true;
    }

    // -------------------------------------------------------------------------
    // 2. BRUSH-PAST SWINGING HANGING RED MARKET LAMPS & SPRING SCALES
    // -------------------------------------------------------------------------
    const redShadePts = [
      new THREE.Vector2(0.025, 0.0),
      new THREE.Vector2(0.055, -0.06),
      new THREE.Vector2(0.16, -0.14),
      new THREE.Vector2(0.21, -0.20),
    ];
    const redShadeGeo = new THREE.LatheGeometry(redShadePts, 14);
    const redShadeMat = new THREE.MeshStandardMaterial({
      map: steelSet.map,
      color: '#B81C1C',
      emissive: new THREE.Color('#5A1008'),
      emissiveIntensity: 0.35,
      roughness: 0.32,
      metalness: 0.10,
      side: THREE.DoubleSide,
    });
    const cordGeo = new THREE.CylinderGeometry(0.006, 0.006, 0.95, 6);
    cordGeo.translate(0, -0.475, 0);

    const swingCoords: Array<[number, number, number]> = [
      [8.1, 3.05, 5.2], [8.1, 3.05, 6.4], [16.5, 3.05, 5.6],
      [20.2, 3.05, 11.6], [11.6, 3.05, 12.2], [11.6, 3.05, 13.8],
      [25.2, 3.05, 12.8], [6.2, 3.05, 10.6],
    ];
    swingCoords.forEach(([x, y, z], i) => {
      const pivot = new THREE.Group();
      pivot.name = `hk_red_lamp_swing_${i}`;
      pivot.position.set(x, y, z);
      pivot.add(new THREE.Mesh(cordGeo, metalMat));
      const shade = new THREE.Mesh(redShadeGeo, redShadeMat);
      shade.position.set(0, -0.95, 0);
      pivot.add(shade);
      this.root.add(pivot);
      this.swingProps.push({
        mesh: pivot,
        basePos: new THREE.Vector3(x, y - 1.15, z),
        angleX: 0,
        angleZ: 0,
        velX: 0,
        velZ: 0,
      });
    });

    // -------------------------------------------------------------------------
    // 3. 11 OPERABLE REAL MARKET MECHANISMS
    //    (All wall-mounted breaker boxes & exhaust fans ray-snapped flush to solid walls!)
    // -------------------------------------------------------------------------
    // 3A. Wall Breaker Boxes (3) — strictly snapped flush to solid architectural walls (<= 0.005m)
    const breakerCandidates: Array<{ id: string; x: number; y: number; z: number; label: string }> = [
      { id: 'mech_breaker_z1', x: 27.2, y: 1.42, z: 2.65, label: '拉動入口電錶總掣' },
      { id: 'mech_breaker_z4', x: 11.85, y: 1.42, z: 14.3, label: '拉動肉檔配電總掣' },
      { id: 'mech_breaker_z6', x: 13.45, y: 1.42, z: 18.0, label: '拉動機房備用電掣' },
    ];
    for (const b of breakerCandidates) {
      const snap = snapWallPropToSolidWall(mapData, b.x, b.y, b.z, 1.2, 0.065);
      if (!snap) continue;
      const g = new THREE.Group();
      g.name = b.id;
      g.userData.isWallMountedProp = true;
      g.position.set(snap.x, snap.y, snap.z);
      g.rotation.y = snap.rotY;
      const boxMesh = new THREE.Mesh(new THREE.BoxGeometry(0.32, 0.42, 0.12), metalMat);
      boxMesh.castShadow = true;
      boxMesh.receiveShadow = true;
      g.add(boxMesh);
      const lever = new THREE.Mesh(new THREE.BoxGeometry(0.04, 0.14, 0.06), plasticMat('#B82020'));
      lever.position.set(0.11, 0, 0.08);
      lever.name = 'lever';
      g.add(lever);
      this.root.add(g);
      this.mechanisms.push({
        id: b.id,
        kind: 'breaker_box',
        labelZh: b.label,
        pos: new THREE.Vector3(snap.x, snap.y, snap.z),
        active: true,
        animTimer: 0,
        mesh: g,
      });
    }

    // 3B. Industrial Exhaust Fans + Wall Switches (2) — strictly snapped flush to solid walls
    const fanCandidates: Array<{ id: string; x: number; y: number; z: number; label: string }> = [
      { id: 'mech_fan_z3', x: 25.15, y: 2.45, z: 14.2, label: '開關燒味檔抽氣扇' },
      { id: 'mech_fan_z5', x: 8.85, y: 2.35, z: 6.6, label: '開關雜貨巷抽氣扇' },
    ];
    for (const f of fanCandidates) {
      const snap = snapWallPropToSolidWall(mapData, f.x, f.y, f.z, 1.2, 0.055);
      if (!snap) continue;
      const g = new THREE.Group();
      g.name = f.id;
      g.userData.isWallMountedProp = true;
      g.position.set(snap.x, snap.y, snap.z);
      g.rotation.y = snap.rotY;
      g.add(new THREE.Mesh(new THREE.BoxGeometry(0.56, 0.56, 0.10), metalMat));
      const bladeHub = new THREE.Group();
      bladeHub.position.z = 0.07;
      for (let k = 0; k < 4; k++) {
        const bl = new THREE.Mesh(new THREE.BoxGeometry(0.42, 0.08, 0.015), metalMat);
        bl.rotation.z = (k / 4) * Math.PI;
        bladeHub.add(bl);
      }
      g.add(bladeHub);
      this.fanBlades.push(bladeHub);
      this.root.add(g);
      this.mechanisms.push({
        id: f.id,
        kind: 'exhaust_fan',
        labelZh: f.label,
        pos: new THREE.Vector3(snap.x, 1.4, snap.z),
        active: true,
        animTimer: 0,
        mesh: bladeHub,
      });
    }

    // 3C. Liftable Styrofoam Fish Box Lids (4) — each strictly paired with its own grounded foam box base!
    const foamBaseGeo = new THREE.BoxGeometry(0.54, 0.312, 0.38);
    foamBaseGeo.translate(0, 0.156, 0);
    const lidMechLocs: Array<{ id: string; x: number; y: number; z: number; label: string }> = [
      { id: 'mech_lid_z2', x: 16.2, y: 0.312, z: 10.5, label: '掀開發泡膠魚箱蓋' },
      { id: 'mech_lid_z4_fish', x: 5.2, y: 0.312, z: 10.2, label: '掀開魚檔發泡膠蓋' },
      { id: 'mech_lid_z4_meat', x: 12.4, y: 0.312, z: 12.1, label: '掀開鮮肉檔發泡膠蓋' },
      { id: 'mech_lid_z5', x: 7.4, y: 0.312, z: 6.1, label: '掀開巷邊發泡膠蓋' },
    ];
    for (const lm of lidMechLocs) {
      // Grounded foam fish box directly beneath the lid (minY = 0, topY = 0.312)
      const baseBox = new THREE.Mesh(foamBaseGeo, foamMat);
      baseBox.name = `${lm.id}_base`;
      baseBox.position.set(lm.x, 0, lm.z);
      this.root.add(baseBox);

      const g = new THREE.Mesh(lidGeo, foamMat);
      g.name = lm.id;
      g.position.set(lm.x, lm.y, lm.z);
      this.root.add(g);
      this.mechanisms.push({
        id: lm.id,
        kind: 'foam_lid',
        labelZh: lm.label,
        pos: new THREE.Vector3(lm.x, lm.y, lm.z),
        active: false,
        animTimer: 0,
        mesh: g,
      });
    }

    // 3D. Rattling Semi-Open Cold-Room Door & Roller Shutter (2)
    const shutterLocs: Array<{ id: string; x: number; y: number; z: number; label: string }> = [
      { id: 'mech_shutter_mingfu', x: 16.8, y: 1.2, z: 11.4, label: '推震明富凍房鐵門' },
      { id: 'mech_shutter_z5', x: 7.9, y: 1.2, z: 3.9, label: '推震巷尾半開鐵捲閘' },
    ];
    for (const sh of shutterLocs) {
      const anchor = new THREE.Object3D();
      anchor.name = sh.id;
      anchor.position.set(sh.x, sh.y, sh.z);
      this.root.add(anchor);
      this.mechanisms.push({
        id: sh.id,
        kind: 'shutter_door',
        labelZh: sh.label,
        pos: new THREE.Vector3(sh.x, sh.y, sh.z),
        active: false,
        animTimer: 0,
        mesh: anchor,
      });
    }

    // -------------------------------------------------------------------------
    // 4. 5 DIEGETIC 3D INSPECTABLE HK MARKET CLUES
    //    (Every clue sits strictly flush on a verified solid counter or its own
    //     grounded plastic market crate — ZERO floating boards in mid-air!)
    // -------------------------------------------------------------------------
    const clueSupportCrateGeo = new THREE.BoxGeometry(0.46, 0.30, 0.36);
    clueSupportCrateGeo.translate(0, 0.15, 0);
    const clueCrateMat = plasticMat('#205992');

    const clueSpecs: Array<{
      id: string;
      titleZh: string;
      bodyZh: string;
      x: number;
      y: number;
      z: number;
      needsCrateSupport?: boolean;
    }> = [
      {
        id: 'clue_torn_notice',
        titleZh: '撕爛停電維修告示（Zone 1 入口）',
        bodyZh: '【管理處通告】本街市將於凌晨 01:30 進行冷氣機房總掣檢修，全部捲閘自動落鎖。切勿獨留場內，如遇異常跳電請即往西南角緊急出口。',
        x: 28.4,
        y: 0.309,
        z: 6.4,
        needsCrateSupport: true,
      },
      {
        id: 'clue_soaked_ledger',
        titleZh: '濕透街市手寫賬簿（Zone 2 菜檔）',
        bodyZh: '「廿三號晚收市點數：明富凍肉 14 箱、順發菜心 8 籃……凌晨 01:44 中央三連電視忽然自己著咗，仲播緊影住條走廊嘅閉路電視。」',
        x: 16.35,
        y: 1.009,
        z: 5.8,
      },
      {
        id: 'clue_coldroom_keytag',
        titleZh: '凍房後備鎖匙膠牌（明富凍肉側）',
        bodyZh: '泛黃膠牌以黑箱頭筆寫上：「冷氣機房備用總掣密碼提示：睇清楚入口平面圖紅星移咗去邊，再搵齊四個位數。」',
        x: 19.4,
        y: 0.969,
        z: 11.8,
      },
      {
        id: 'clue_roast_receipt',
        titleZh: '潮興滷味收銀單據（Zone 3 燒味檔）',
        bodyZh: '「2026-12-21 01:44:26 — 斬料單 #0007：總重 0.007 KG。備註：無人落單，但後巷條抽氣扇停咗之後，啲鐵鉤自己開始搖。」',
        x: 25.35,
        y: 1.009,
        z: 12.7,
      },
      {
        id: 'clue_patrol_log',
        titleZh: '管理處 01:44 AM 巡更紀錄表（Zone 6）',
        bodyZh: '「01:40 檢查洗手間門縫燈未關；01:42 聽到鮮肉檔有斬骨聲，行埋去一個人都冇；01:44 全部出口鎖死，緊急門拍卡機仲著緊紅燈……」',
        x: 10.6,
        y: 0.309,
        z: 20.1,
        needsCrateSupport: true,
      },
    ];

    const clueGeo = new THREE.BoxGeometry(0.24, 0.018, 0.30);
    for (const c of clueSpecs) {
      if (c.needsCrateSupport) {
        const supportCrate = new THREE.Mesh(clueSupportCrateGeo, clueCrateMat);
        supportCrate.name = `${c.id}_support_crate`;
        supportCrate.position.set(c.x, 0, c.z);
        supportCrate.rotation.y = 0.15;
        this.root.add(supportCrate);
      }
      const m = new THREE.Mesh(clueGeo, paperMat);
      m.name = c.id;
      m.position.set(c.x, c.y, c.z);
      m.rotation.y = 0.25;
      this.root.add(m);
      this.clues.push({
        id: c.id,
        titleZh: c.titleZh,
        bodyZh: c.bodyZh,
        pos: new THREE.Vector3(c.x, c.y, c.z),
        mesh: m,
        inspected: false,
      });
    }

    // -------------------------------------------------------------------------
    // 5. SILENT 60-FRAME GRAVITY PRE-SETTLE BEFORE FRAME 1 (100% ZERO FLOATING!)
    // -------------------------------------------------------------------------
    this.physics.preSettle(60);
    const touchedInst = new Set<THREE.InstancedMesh>();
    for (const kp of this.kickables) {
      kp.pos.copy(kp.mesh.position);
      kp.mesh.updateMatrixWorld(true);
      this.kickDummy.position.copy(kp.mesh.position);
      this.kickDummy.quaternion.copy(kp.mesh.quaternion);
      this.kickDummy.scale.set(1, 1, 1);
      this.kickDummy.updateMatrix();
      kp.instMesh.setMatrixAt(kp.instIdx, this.kickDummy.matrix);
      touchedInst.add(kp.instMesh);
    }
    for (const im of touchedInst) {
      im.instanceMatrix.needsUpdate = true;
    }
  }

  /**
   * Checks if player is looking near an operable mechanism, inspectable 3D clue, or kickable rigid body.
   * Returns an optional toast/overlay message for HUD display.
   */
  public tryInteract(
    playerPos: THREE.Vector3,
    audio?: ProceduralHorrorAudio,
    lookDir?: THREE.Vector3
  ): { title?: string; message: string; triggeredBreaker?: boolean } | null {
    // 1. Check 5 diegetic inspectable clues first (within 2.1m)
    let bestClue: InspectableClue | null = null;
    let bestClueDist = 2.15;
    for (const c of this.clues) {
      const d = Math.hypot(playerPos.x - c.pos.x, playerPos.z - c.pos.z);
      if (d < bestClueDist) {
        bestClueDist = d;
        bestClue = c;
      }
    }
    if (bestClue) {
      bestClue.inspected = true;
      return { title: bestClue.titleZh, message: bestClue.bodyZh };
    }

    // 2. Check 11 operable market mechanisms (within 2.2m)
    let bestMech: MarketMechanism | null = null;
    let bestMechDist = 2.25;
    for (const m of this.mechanisms) {
      const d = Math.hypot(playerPos.x - m.pos.x, playerPos.z - m.pos.z);
      if (d < bestMechDist) {
        bestMechDist = d;
        bestMech = m;
      }
    }
    if (bestMech) {
      bestMech.active = !bestMech.active;
      bestMech.animTimer = 1.2;
      if (bestMech.kind === 'breaker_box') {
        this.breakerBlackoutTimer = 2.2;
        audio?.playBreakerSnap();
        const lever = bestMech.mesh.getObjectByName('lever');
        if (lever) lever.rotation.x = bestMech.active ? 0.35 : -0.35;
        return { message: '「啪！」電掣跳閘，附近光管瞬間熄滅再滋滋閃著……', triggeredBreaker: true };
      }
      if (bestMech.kind === 'exhaust_fan') {
        this.exhaustFansRunning = !this.exhaustFansRunning;
        audio?.playFanToggle(this.exhaustFansRunning);
        return { message: this.exhaustFansRunning ? '生鏽抽氣扇吱吱重啟，低頻風噪響起。' : '抽氣扇煞停，走廊突然死寂一片。' };
      }
      if (bestMech.kind === 'foam_lid') {
        audio?.playPropImpact('foam', bestMech.pos, playerPos, 1.0);
        bestMech.mesh.rotation.z = bestMech.active ? 0.75 : 0.0;
        bestMech.mesh.position.y = bestMech.active ? 0.44 : 0.312;
        return { message: bestMech.active ? '掀開發泡膠魚箱蓋，入面只剩融化碎冰與腥水。' : '蓋回發泡膠箱蓋。' };
      }
      audio?.playShutterRattle();
      return { message: '金屬門閘劇烈震響，但已被徹底鎖死。' };
    }

    // 3. Active crosshair kick on nearest dynamic cannon-es rigid body within 2.2m
    if (lookDir) {
      const kicked = this.physics.kickPropInView(playerPos, lookDir, audio);
      if (kicked) {
        return { message: '踢開地下雜物，撞牆回音喺空蕩走廊迴盪……' };
      }
    }
    return null;
  }

  public update(dt: number, elapsedSec: number, playerPos: THREE.Vector3, audio?: ProceduralHorrorAudio): void {
    const safeDt = Math.min(dt, 0.05);
    if (safeDt > 0.0001) {
      this.playerVel.subVectors(playerPos, this.lastPlayerPos).divideScalar(safeDt);
    }
    this.lastPlayerPos.copy(playerPos);

    if (this.breakerBlackoutTimer > 0) {
      this.breakerBlackoutTimer = Math.max(0, this.breakerBlackoutTimer - safeDt);
    }

    // 1. Step real cannon-es 3D rigid-body physics & sync InstancedMesh (position + 3D quaternion)
    this.physics.step(safeDt, playerPos, audio);
    const dirtyInsts = new Set<THREE.InstancedMesh>();
    for (const kp of this.kickables) {
      if (kp.physicsEntry.body.sleepState === 2) continue; // CANNON.Body.SLEEPING === 2
      kp.pos.copy(kp.mesh.position);
      this.kickDummy.position.copy(kp.mesh.position);
      this.kickDummy.quaternion.copy(kp.mesh.quaternion);
      this.kickDummy.scale.set(1, 1, 1);
      this.kickDummy.updateMatrix();
      kp.instMesh.setMatrixAt(kp.instIdx, this.kickDummy.matrix);
      dirtyInsts.add(kp.instMesh);
    }
    for (const im of dirtyInsts) {
      im.instanceMatrix.needsUpdate = true;
    }

    // 2. Brush-Past Swinging Hanging Red Market Lamps
    for (const sp of this.swingProps) {
      const d = Math.hypot(playerPos.x - sp.basePos.x, playerPos.z - sp.basePos.z);
      if (d < 1.15) {
        sp.velX += this.playerVel.z * 0.45 * safeDt;
        sp.velZ -= this.playerVel.x * 0.45 * safeDt;
      }
      // Harmonic pendulum restore + air damping
      sp.velX += (-12.0 * sp.angleX - 1.6 * sp.velX) * safeDt;
      sp.velZ += (-12.0 * sp.angleZ - 1.6 * sp.velZ) * safeDt;
      sp.angleX = THREE.MathUtils.clamp(sp.angleX + sp.velX * safeDt, -0.45, 0.45);
      sp.angleZ = THREE.MathUtils.clamp(sp.angleZ + sp.velZ * safeDt, -0.45, 0.45);
      sp.mesh.rotation.set(
        sp.angleX + Math.sin(elapsedSec * 1.1 + sp.basePos.x) * 0.015,
        0,
        sp.angleZ + Math.cos(elapsedSec * 0.9 + sp.basePos.z) * 0.015
      );
    }

    // 3. Spin / Coast Industrial Exhaust Fan Blades
    const fanSpeed = this.exhaustFansRunning ? 5.2 : 0.15;
    for (const fb of this.fanBlades) {
      fb.rotation.z += fanSpeed * safeDt;
    }
  }
}
