import * as THREE from 'three';
import type { CardinalFace, MapBlockConfig, MCPFreshMapData, ZoneId } from '../types/map';
import { TextureFactory } from '../textures/TextureFactory';
import {
  createWorldTiledBox,
  mergeAndDispose,
  prepareForMerge,
  remapUV,
  type UVRect,
} from './GeometryUtils';
import {
  assignBlockLightmapUV1,
  assignGlobalLightmapUV1,
} from './LightmapUVLayout';
import { BVHCollisionWorld } from '../physics/BVHCollision';
import {
  createWetFloorMaterial,
  type WetFloorMaterialHandle,
} from '../shaders/WetFloorMaterial';
import { createVolumetricConeMaterial } from '../shaders/VolumetricConeMaterial';
import { applyRisingDamp } from '../shaders/RisingDampMaterial';
import { OrganicStockSystem } from './OrganicStockSystem';
import { Phase1VisualUpgrade } from './Phase1VisualUpgrade';
import { MarketClutterEngine } from './MarketClutterEngine';
import { InteractiveWorldSystem } from './InteractiveWorldSystem';
import { AtmosphereFX } from './AtmosphereFX';
import { PerimeterWindowFacade } from './PerimeterWindowFacade';
import { ExteriorNightStreet3D } from './ExteriorNightStreet3D';
import { LivingMarketPhenomena } from './LivingMarketPhenomena';
import { ExteriorStormSystem } from './ExteriorStormSystem';
import { ElectricalHorrorDirector } from './ElectricalHorrorDirector';
import { ProduceStockSystem } from './ProduceStockSystem';

export interface DynamicLightAnchor {
  id: string;
  zoneId: ZoneId;
  position: THREE.Vector3;
  color: THREE.Color;
  baseIntensity: number;
  distance: number;
  decay: number;
  emitterWidth?: number;
  flickerMode?: 'none' | 'subtle_ballast' | 'tcl_glitch' | 'pink_hum';
}

export class MCPFreshWorld {
  public readonly root = new THREE.Group();
  public readonly collider: BVHCollisionWorld;
  public readonly dynamicLights: THREE.PointLight[] = [];
  public readonly lightAnchors: DynamicLightAnchor[] = [];
  public readonly interactableMarkers = new Map<string, THREE.Object3D>();
  public readonly organicStock: OrganicStockSystem;
  public readonly phase1Upgrade: Phase1VisualUpgrade;
  public readonly clutterEngine: MarketClutterEngine;
  public readonly interactive: InteractiveWorldSystem;
  public readonly atmosphere: AtmosphereFX;
  public readonly perimeterFacade: PerimeterWindowFacade;
  public readonly exteriorStreet: ExteriorNightStreet3D;
  public readonly livingPhenomena: LivingMarketPhenomena;
  public readonly stormSystem: ExteriorStormSystem;
  public readonly electricalDirector: ElectricalHorrorDirector;
  public readonly produceStock: ProduceStockSystem;

  private readonly rotatingFans: THREE.Object3D[] = [];
  private readonly lightmappedMaterials: THREE.MeshStandardMaterial[] = [];
  private readonly wetFloorHandles: WetFloorMaterialHandle[] = [];
  private readonly volumetricGroup = new THREE.Group();
  private readonly volumetricMaterials: THREE.ShaderMaterial[] = [];
  private readonly porkVolumetricMats: THREE.ShaderMaterial[] = [];

  private breakerRestored = false;
  private exitReaderLedMat: THREE.MeshBasicMaterial | null = null;
  private mapAnomalyStarMesh: THREE.Mesh | null = null;
  private litBulbInst: THREE.InstancedMesh | null = null;
  private litBulbPositions: Array<{ x: number; z: number }> = [];
  private hemiLight: THREE.HemisphereLight | null = null;
  private ambientLight: THREE.AmbientLight | null = null;
  private porkLampsTeal = false;
  private redEmergencyMode = false;
  private lastLightOut = false;
  private highQualityEffects = true;
  private lastElapsed = 0;

  private readonly mapData: MCPFreshMapData;
  private readonly textures: TextureFactory;

  constructor(mapData: MCPFreshMapData, textures: TextureFactory) {
    this.mapData = mapData;
    this.textures = textures;

    // 0. Initialize LivingMarketPhenomena & ElectricalHorrorDirector FIRST so CCTV screens & lights bind cleanly!
    this.livingPhenomena = new LivingMarketPhenomena();
    this.root.add(this.livingPhenomena.root);
    this.electricalDirector = new ElectricalHorrorDirector();

    // 1. Build static BVH collider strictly from map blocks (100% unchanged walkability & collision topology!)
    const { width, depth, ceilingHeight } = mapData.meta.dimensions;
    const colliderGeo = BVHCollisionWorld.buildColliderGeometryFromBlocks(
      width,
      depth,
      ceilingHeight,
      mapData.blocks
    );
    this.collider = new BVHCollisionWorld(colliderGeo, width, depth);

    // 2. Build photorealistic PBR + 3-Bounce GI Lightmap architectural & prop layers
    this.buildFloorsAndDrains();
    this.buildCeilingAndExposedPipes();
    this.buildPerimeterAndBlocks();
    this.buildSignageAndPosters();
    this.buildSixZoneSignatureProps();
    this.buildVolumetricLightCones();
    this.buildDynamicPointLightPool();

    // 3. Hybrid True-3D Hardware + 2.5D Wet Organic Stock + Subtle Drain/Block Residue
    this.organicStock = new OrganicStockSystem(this.textures, this.mapData);
    this.root.add(this.organicStock.root);

    // 4. Phase 1 Wall-Snapped Orthographic Photo-PBR Facades, High-Density Ceiling & Soft Volumetric Slit
    this.phase1Upgrade = new Phase1VisualUpgrade(this.mapData, this.textures);
    this.root.add(this.phase1Upgrade.root);

    // 5. 10x-Density HK Wet Market Prop Kit + Pure Wet-Market CC0 GLB Scatter Engine + 216 Real 3D Produce!
    this.clutterEngine = new MarketClutterEngine(this.mapData, this.textures);
    this.root.add(this.clutterEngine.root);
    this.produceStock = new ProduceStockSystem(this.mapData);
    this.root.add(this.produceStock.root);

    // 6. Interactive Physics (48 cannon-es rigid bodies), 11 Operable Mechanisms, 5 Diegetic Clues & AtmosphereFX
    this.interactive = new InteractiveWorldSystem(this.mapData, this.textures);
    this.root.add(this.interactive.root);
    this.atmosphere = new AtmosphereFX();
    this.root.add(this.atmosphere.root);
    this.root.add(this.volumetricGroup);

    // 7. Perimeter Grimy Wet Glass + Rusted 3D Perforated Gates + True 3D HK Night Street + 3,000-Streak GPU Storm Rain
    this.perimeterFacade = new PerimeterWindowFacade(this.mapData, this.textures);
    this.root.add(this.perimeterFacade.root);
    this.exteriorStreet = new ExteriorNightStreet3D(this.mapData, this.textures);
    this.root.add(this.exteriorStreet.root);
    this.stormSystem = new ExteriorStormSystem(this.mapData, this.exteriorStreet.lampHeadPositions);
    this.root.add(this.stormSystem.root);

    // 9. Enable real-time flashlight shadow receiving/casting on opaque architectural walls & counters
    this.root.traverse((obj) => {
      if (!(obj as THREE.Mesh).isMesh) return;
      const m = obj as THREE.Mesh;
      const mat = Array.isArray(m.material) ? m.material[0] : m.material;
      if (!mat || (mat as THREE.Material).transparent) return;
      m.receiveShadow = true;
      if (
        !m.name.includes('debris') &&
        !m.name.includes('grime') &&
        !m.name.includes('shadow') &&
        m.geometry.type !== 'PlaneGeometry'
      ) {
        m.castShadow = true;
      }
    });
  }

  private registerLightmappedMaterial(
    params: THREE.MeshStandardMaterialParameters,
    lmIntensity = 1.18,
    aoIntensity = 0.92
  ): THREE.MeshStandardMaterial {
    const lm = this.textures.getBakedLightmaps();
    const mat = new THREE.MeshStandardMaterial({
      ...params,
      lightMap: lm.lightMap,
      lightMapIntensity: lmIntensity,
      aoMap: lm.aoMap,
      aoMapIntensity: aoIntensity,
    });
    mat.userData.baseLmIntensity = lmIntensity;
    this.lightmappedMaterials.push(mat);
    return mat;
  }

  /**
   * Floors: 1024px seamless dirty checkered stone tiles (dry roughness 0.46..0.65 vs mirror puddles 0.08..0.14),
   * Zone 2 concentric radial cobblestone medallion, recessed stainless drainage grates, and Zone 1 threshold steps.
   */
  private buildFloorsAndDrains(): void {
    const { width, depth } = this.mapData.meta.dimensions;
    const lm = this.textures.getBakedLightmaps();

    const floorSet = this.textures.getCheckeredFloorSet();
    floorSet.map.repeat.set(width / 1.6, depth / 1.6);
    floorSet.normalMap.repeat.set(width / 1.6, depth / 1.6);
    floorSet.ormMap.repeat.set(width / 1.6, depth / 1.6);

    const mainFloorHandle = createWetFloorMaterial(
      {
        map: floorSet.map,
        normalMap: floorSet.normalMap,
        normalScale: new THREE.Vector2(0.85, 0.85),
        roughnessMap: floorSet.ormMap,
        metalnessMap: floorSet.ormMap,
        lightMap: lm.lightMap,
        lightMapIntensity: 1.24,
        aoMap: lm.aoMap,
        aoMapIntensity: 0.95,
        roughness: 1.0,
        metalness: 0.12,
      },
      'wet_floor_checkered_main'
    );
    mainFloorHandle.material.userData.baseLmIntensity = 1.24;
    this.lightmappedMaterials.push(mainFloorHandle.material);
    this.wetFloorHandles.push(mainFloorHandle);

    const floorGeo = new THREE.PlaneGeometry(width, depth, 24, 16);
    floorGeo.rotateX(-Math.PI / 2);
    floorGeo.translate(width / 2, 0, depth / 2);
    assignGlobalLightmapUV1(floorGeo, 'floor', this.mapData.meta.dimensions);
    const floorMesh = new THREE.Mesh(floorGeo, mainFloorHandle.material);
    floorMesh.receiveShadow = true;
    this.root.add(floorMesh);

    // Zone 2 Central Concentric Radial Cobblestone Medallion (with wet puddle reflections!)
    const radialSet = this.textures.getRadialFloorSet();
    const radialHandle = createWetFloorMaterial(
      {
        map: radialSet.map,
        normalMap: radialSet.normalMap,
        normalScale: new THREE.Vector2(0.95, 0.95),
        roughnessMap: radialSet.ormMap,
        metalnessMap: radialSet.ormMap,
        lightMap: lm.lightMap,
        lightMapIntensity: 1.26,
        aoMap: lm.aoMap,
        aoMapIntensity: 0.92,
        roughness: 1.0,
        metalness: 0.14,
        transparent: true,
        depthWrite: false,
        polygonOffset: true,
        polygonOffsetFactor: -1,
      },
      'wet_floor_radial_hub'
    );
    radialHandle.material.userData.baseLmIntensity = 1.26;
    this.lightmappedMaterials.push(radialHandle.material);
    this.wetFloorHandles.push(radialHandle);

    const radialGeo = new THREE.PlaneGeometry(6.8, 6.8, 8, 8);
    radialGeo.rotateX(-Math.PI / 2);
    radialGeo.translate(18.1, 0.005, 9.5);
    assignGlobalLightmapUV1(radialGeo, 'floor', this.mapData.meta.dimensions);
    const radialMesh = new THREE.Mesh(radialGeo, radialHandle.material);
    radialMesh.renderOrder = 1;
    this.root.add(radialMesh);

    // Slotted Stainless-Steel Aisle Drainage Grate Channels (1 merged Draw Call, PBR normal + AO!)
    const utilAtlas = this.textures.getUtilityPropsAtlas();
    const drainUV = utilAtlas.uvMap['drain_grate'];
    const drainGeos: THREE.BufferGeometry[] = [];
    const addDrain = (x: number, z: number, len: number, alongZ: boolean) => {
      const segs = Math.max(1, Math.round(len / 0.55));
      const segLen = len / segs;
      for (let i = 0; i < segs; i++) {
        const offset = -len * 0.5 + (i + 0.5) * segLen;
        const g = new THREE.PlaneGeometry(alongZ ? 0.26 : segLen, alongZ ? segLen : 0.26);
        if (!alongZ) g.rotateZ(Math.PI / 2);
        remapUV(g, drainUV);
        g.rotateX(-Math.PI / 2);
        const pos = alongZ
          ? new THREE.Vector3(x, 0.006, z + offset)
          : new THREE.Vector3(x + offset, 0.006, z);
        const prep = prepareForMerge(g, pos);
        assignGlobalLightmapUV1(prep, 'floor', this.mapData.meta.dimensions);
        drainGeos.push(prep);
        g.dispose();
      }
    };
    addDrain(7.15, 10.5, 13.0, true);
    addDrain(11.75, 11.5, 16.0, true);
    addDrain(13.45, 11.5, 16.0, true);
    addDrain(22.75, 12.0, 16.0, true);
    addDrain(25.05, 12.0, 16.0, true);
    addDrain(12.0, 15.15, 19.0, false);
    addDrain(12.0, 21.25, 18.0, false);

    const mergedDrains = mergeAndDispose(drainGeos);
    if (mergedDrains) {
      const drainMat = this.registerLightmappedMaterial(
        {
          map: utilAtlas.map,
          normalMap: utilAtlas.normalMap,
          roughnessMap: utilAtlas.ormMap,
          metalnessMap: utilAtlas.ormMap,
          roughness: 0.88,
          metalness: 0.92,
          polygonOffset: true,
          polygonOffsetFactor: -1,
        },
        1.1,
        0.95
      );
      this.root.add(new THREE.Mesh(mergedDrains, drainMat));
    }

    // Zone 1 Entrance tactile stone threshold steps & wet rubber mat (matching Target Render 01!)
    const stepSet = this.textures.getStainlessSteelSet();
    const stepGeos: THREE.BufferGeometry[] = [];
    for (let s = 0; s < 3; s++) {
      const st = createWorldTiledBox(0.55, 0.04 + s * 0.035, 3.2, 1.2);
      const prep = prepareForMerge(st, new THREE.Vector3(33.4 + s * 0.56, 0.02 + s * 0.018, 5.0));
      assignGlobalLightmapUV1(prep, 'floor', this.mapData.meta.dimensions);
      stepGeos.push(prep);
      st.dispose();
    }
    const mergedSteps = mergeAndDispose(stepGeos);
    if (mergedSteps) {
      this.root.add(
        new THREE.Mesh(
          mergedSteps,
          this.registerLightmappedMaterial(
            {
              map: stepSet.map,
              normalMap: stepSet.normalMap,
              roughnessMap: stepSet.ormMap,
              color: '#7A7872',
              roughness: 0.55,
              metalness: 0.25,
            },
            1.15,
            0.9
          )
        )
      );
    }
  }

  /**
   * Real water-stained dark concrete ceiling soffit (ZERO dead fish newspaper whiteboards!) +
   * structural concrete beams + rectangular & round galvanized HVAC ducts + cable trays + bell lamps.
   */
  private buildCeilingAndExposedPipes(): void {
    const { width, depth, ceilingHeight } = this.mapData.meta.dimensions;
    const ceilSet = this.textures.getCeilingConcreteSet();
    ceilSet.map.repeat.set(width / 3.4, depth / 3.4);
    ceilSet.normalMap.repeat.set(width / 3.4, depth / 3.4);
    ceilSet.ormMap.repeat.set(width / 3.4, depth / 3.4);

    const ceilGeo = new THREE.PlaneGeometry(width, depth, 12, 8);
    ceilGeo.rotateX(Math.PI / 2);
    ceilGeo.translate(width / 2, ceilingHeight, depth / 2);
    assignGlobalLightmapUV1(ceilGeo, 'ceiling', this.mapData.meta.dimensions);
    const ceilMat = this.registerLightmappedMaterial(
      {
        map: ceilSet.map,
        normalMap: ceilSet.normalMap,
        normalScale: new THREE.Vector2(1.1, 1.1),
        roughnessMap: ceilSet.ormMap,
        roughness: 1.0,
        metalness: 0.06,
      },
      1.3,
      0.96
    );
    this.root.add(new THREE.Mesh(ceilGeo, ceilMat));

    // Structural RC Concrete Cross-Beams across ceiling soffit
    const beamMat = new THREE.MeshStandardMaterial({
      map: ceilSet.map,
      normalMap: ceilSet.normalMap,
      roughness: 0.88,
      metalness: 0.05,
      color: '#464A50',
    });
    const beamSpecs: Array<{ x: number; y: number; z: number; sx: number; sy: number; sz: number }> = [];
    for (let z = 3.2; z <= 21.6; z += 4.6) {
      beamSpecs.push({ x: width / 2, y: 3.88, z, sx: width - 0.3, sy: 0.24, sz: 0.32 });
    }
    for (let x = 4.5; x <= 32.5; x += 6.8) {
      beamSpecs.push({ x, y: 3.89, z: depth / 2, sx: 0.30, sy: 0.22, sz: depth - 0.3 });
    }
    const dummy = new THREE.Object3D();
    const beamInst = new THREE.InstancedMesh(new THREE.BoxGeometry(1, 1, 1), beamMat, beamSpecs.length);
    beamSpecs.forEach((b, i) => {
      dummy.position.set(b.x, b.y, b.z);
      dummy.rotation.set(0, 0, 0);
      dummy.scale.set(b.sx, b.sy, b.sz);
      dummy.updateMatrix();
      beamInst.setMatrixAt(i, dummy.matrix);
    });
    beamInst.instanceMatrix.needsUpdate = true;
    this.root.add(beamInst);

    // Rectangular Galvanized HVAC Ducts, Diffuser Boxes & ELV/TEL Cable Trays (Brushed Steel PBR!)
    const steelSet = this.textures.getStainlessSteelSet();
    const ductMat = new THREE.MeshStandardMaterial({
      map: steelSet.map,
      normalMap: steelSet.normalMap,
      roughnessMap: steelSet.ormMap,
      color: '#5A626B',
      roughness: 0.58,
      metalness: 0.78,
    });
    const ductSpecs: Array<{ x: number; y: number; z: number; sx: number; sy: number; sz: number }> = [];
    for (let z = 2.6; z <= 21.4; z += 3.6) {
      ductSpecs.push({ x: width / 2, y: 3.70, z, sx: width - 0.8, sy: 0.20, sz: 0.38 }); // Main rectangular HVAC trunk
      ductSpecs.push({ x: width / 2, y: 3.64, z: z + 0.52, sx: width - 0.8, sy: 0.05, sz: 0.16 }); // ELV cable tray
      // Periodic HVAC air diffuser louver boxes underneath trunk
      for (let dx = 4.5; dx <= 31.5; dx += 6.5) {
        ductSpecs.push({ x: dx, y: 3.57, z, sx: 0.48, sy: 0.06, sz: 0.44 });
      }
    }
    const ductInst = new THREE.InstancedMesh(new THREE.BoxGeometry(1, 1, 1), ductMat, ductSpecs.length);
    ductSpecs.forEach((d, i) => {
      dummy.position.set(d.x, d.y, d.z);
      dummy.rotation.set(0, 0, 0);
      dummy.scale.set(d.sx, d.sy, d.sz);
      dummy.updateMatrix();
      ductInst.setMatrixAt(i, dummy.matrix);
    });
    ductInst.instanceMatrix.needsUpdate = true;
    this.root.add(ductInst);

    // Intersecting Cylindrical Spiral Galvanized Air Ducts & Conduit Pipes along N-S Aisles!
    const roundPipes: Array<{ x: number; y: number; z: number; r: number; len: number }> = [
      { x: 2.8, y: 3.56, z: depth / 2, r: 0.14, len: depth - 0.8 },
      { x: 7.9, y: 3.58, z: depth / 2, r: 0.11, len: depth - 0.8 },
      { x: 12.6, y: 3.55, z: depth / 2, r: 0.15, len: depth - 0.8 },
      { x: 18.1, y: 3.56, z: depth / 2, r: 0.14, len: depth - 0.8 },
      { x: 24.0, y: 3.56, z: depth / 2, r: 0.15, len: depth - 0.8 },
      { x: 30.8, y: 3.58, z: depth / 2, r: 0.13, len: depth - 0.8 },
    ];
    const cylPipeGeo = new THREE.CylinderGeometry(1, 1, 1, 12);
    cylPipeGeo.rotateX(Math.PI / 2);
    const roundPipeInst = new THREE.InstancedMesh(cylPipeGeo, ductMat, roundPipes.length);
    roundPipes.forEach((rp, i) => {
      dummy.position.set(rp.x, rp.y, rp.z);
      dummy.rotation.set(0, 0, 0);
      dummy.scale.set(rp.r, rp.r, rp.len);
      dummy.updateMatrix();
      roundPipeInst.setMatrixAt(i, dummy.matrix);
    });
    roundPipeInst.instanceMatrix.needsUpdate = true;
    this.root.add(roundPipeInst);

    // Industrial Matte-Dark Bell Pendant Lamps with real ceiling stems & recessed bulbs (NO floating white balls!)
    const lampPositions: Array<{ x: number; z: number; lit: boolean }> = [
      { x: 30.0, z: 5.0, lit: true },
      { x: 24.0, z: 3.1, lit: false },
      { x: 24.0, z: 9.2, lit: true },
      { x: 18.1, z: 3.1, lit: false },
      { x: 18.1, z: 6.4, lit: false },
      { x: 18.1, z: 12.6, lit: true },
      { x: 18.1, z: 16.0, lit: false },
      { x: 12.6, z: 3.1, lit: false },
      { x: 12.6, z: 9.2, lit: true },
      { x: 12.6, z: 13.0, lit: false },
      { x: 24.0, z: 13.2, lit: false },
      { x: 24.0, z: 16.2, lit: true },
      { x: 30.7, z: 12.6, lit: true },
      { x: 30.7, z: 16.2, lit: false },
      { x: 30.7, z: 20.0, lit: false },
      { x: 7.9, z: 9.2, lit: false },
      { x: 7.9, z: 13.0, lit: false },
      { x: 2.7, z: 9.2, lit: false },
      { x: 2.7, z: 13.5, lit: true },
      { x: 7.9, z: 3.1, lit: false },
      { x: 7.9, z: 6.0, lit: false },
      { x: 2.7, z: 3.1, lit: false },
      { x: 2.7, z: 6.2, lit: false },
      { x: 2.7, z: 18.0, lit: false },
      { x: 2.7, z: 20.5, lit: false },
      { x: 7.5, z: 20.4, lit: false },
      { x: 12.6, z: 18.2, lit: false },
      { x: 15.5, z: 20.4, lit: true },
      { x: 21.2, z: 20.4, lit: false },
    ];

    // Merged bell reflector + socket neck + ceiling conduit stem (1 Draw Call for all 29 fixtures!)
    const bellParts: THREE.BufferGeometry[] = [];
    const dome = new THREE.ConeGeometry(0.24, 0.22, 16, 1, true);
    bellParts.push(prepareForMerge(dome, new THREE.Vector3(0, 3.36, 0)));
    dome.dispose();
    const neck = new THREE.CylinderGeometry(0.055, 0.075, 0.11, 12);
    bellParts.push(prepareForMerge(neck, new THREE.Vector3(0, 3.50, 0)));
    neck.dispose();
    const rod = new THREE.CylinderGeometry(0.013, 0.013, 0.48, 8);
    bellParts.push(prepareForMerge(rod, new THREE.Vector3(0, 3.76, 0)));
    rod.dispose();
    const bellTemplate = mergeAndDispose(bellParts)!;

    const shadeMat = new THREE.MeshStandardMaterial({
      color: '#22262C',
      roughness: 0.48,
      metalness: 0.68,
      side: THREE.DoubleSide,
    });
    const bellInst = new THREE.InstancedMesh(bellTemplate, shadeMat, lampPositions.length);

    const litList = lampPositions.filter((l) => l.lit);
    const bulbGeo = new THREE.SphereGeometry(0.068, 10, 8);
    const litBulbMat = new THREE.MeshStandardMaterial({
      color: '#FFF0D6',
      emissive: '#F5D8A8',
      emissiveIntensity: 1.45,
      roughness: 0.25,
    });
    const litBulbInst = new THREE.InstancedMesh(bulbGeo, litBulbMat, litList.length);
    this.litBulbInst = litBulbInst;
    this.litBulbPositions = litList.map((l) => ({ x: l.x, z: l.z }));

    let li = 0;
    lampPositions.forEach((lp, idx) => {
      dummy.position.set(lp.x, 0, lp.z);
      dummy.rotation.set(0, 0, 0);
      dummy.scale.set(1, 1, 1);
      dummy.updateMatrix();
      bellInst.setMatrixAt(idx, dummy.matrix);

      if (lp.lit) {
        // Recessed inside bell reflector at y = 3.32m (never floating loose!)
        dummy.position.set(lp.x, 3.32, lp.z);
        dummy.updateMatrix();
        litBulbInst.setMatrixAt(li++, dummy.matrix);
      }
    });
    bellInst.instanceMatrix.needsUpdate = true;
    litBulbInst.instanceMatrix.needsUpdate = true;
    this.root.add(bellInst, litBulbInst);
  }

  /**
   * Builds all perimeter concrete walls, open Hong Kong wet-market stalls (recessed grimy white-tile
   * interiors, beveled brushed 304 stainless front counters, 3D oak cold-room freezer doors with chrome
   * compression latches, PVC strip curtains, framed condensation glass), non-clipping relief tile columns,
   * and enclosed frosted-glass Management Office (`管理處 OFFICE`).
   */
  private buildPerimeterAndBlocks(): void {
    const { width, depth, ceilingHeight } = this.mapData.meta.dimensions;
    const totalBlocks = this.mapData.blocks.length;

    const perimeterGeos: THREE.BufferGeometry[] = [];
    const charcoalGeos: THREE.BufferGeometry[] = [];
    const corrugatedGeos: THREE.BufferGeometry[] = [];
    const mosaicGeos: THREE.BufferGeometry[] = [];
    const retroTileGeos: THREE.BufferGeometry[] = [];
    const redLatticeGeos: THREE.BufferGeometry[] = [];
    const subwayGeos: THREE.BufferGeometry[] = [];
    const oakGeos: THREE.BufferGeometry[] = [];
    const shutterGeos: THREE.BufferGeometry[] = [];
    const stainlessCounterGeos: THREE.BufferGeometry[] = [];
    const steelDoorGeos: THREE.BufferGeometry[] = [];
    const glassGeos: THREE.BufferGeometry[] = [];
    const pvcCurtainGeos: THREE.BufferGeometry[] = [];
    const grassGeos: THREE.BufferGeometry[] = [];

    const corrAtlas = this.textures.getCorrugatedAtlas();
    const fourPalette = ['#810C03', '#4B7505', '#C85A17', '#152549'];

    const pushBlockGeo = (
      target: THREE.BufferGeometry[],
      raw: THREE.BufferGeometry,
      blk: MapBlockConfig,
      blockIdx: number,
      pos: THREE.Vector3,
      rotY = 0,
      rotX = 0,
      rotZ = 0
    ) => {
      const prep = prepareForMerge(raw, pos, rotY, rotX, rotZ);
      assignBlockLightmapUV1(prep, blk, blockIdx, totalBlocks);
      target.push(prep);
      raw.dispose();
    };

    // Outer perimeter concrete curb (0.38m) + upper header beam (0.42m) framing the open glass & rusted gate bays!
    const addPerimeterWall = (x: number, z: number, w: number, d: number) => {
      const curbH = 0.38;
      const curb = createWorldTiledBox(w, curbH, d, 2.4);
      const prepCurb = prepareForMerge(curb, new THREE.Vector3(x, curbH / 2, z));
      assignGlobalLightmapUV1(prepCurb, 'perimeter', this.mapData.meta.dimensions);
      perimeterGeos.push(prepCurb);
      curb.dispose();

      const hdrH = 0.42;
      const hdr = createWorldTiledBox(w, hdrH, d, 2.4);
      const prepHdr = prepareForMerge(hdr, new THREE.Vector3(x, ceilingHeight - hdrH / 2, z));
      assignGlobalLightmapUV1(prepHdr, 'perimeter', this.mapData.meta.dimensions);
      perimeterGeos.push(prepHdr);
      hdr.dispose();
    };
    addPerimeterWall(width / 2, -0.15, width + 0.6, 0.3);
    addPerimeterWall(width / 2, depth + 0.15, width + 0.6, 0.3);
    addPerimeterWall(-0.15, depth / 2, 0.3, depth);
    addPerimeterWall(width + 0.15, depth / 2, 0.3, depth);

    const addCorrugatedBand = (
      blk: MapBlockConfig,
      blockIdx: number,
      yCenter: number,
      bandH: number
    ) => {
      const b = blk.bounds;
      const bw = b.maxX - b.minX;
      const bd = b.maxZ - b.minZ;
      const segLen = 1.45;

      const countX = Math.max(1, Math.round(bw / segLen));
      const sw = bw / countX;
      for (let i = 0; i < countX; i++) {
        const colKey = fourPalette[(blockIdx + i) % fourPalette.length];
        const uvRect = corrAtlas.uvByColor[colKey];
        const cx = b.minX + (i + 0.5) * sw;
        for (const [zPos, rotY] of [
          [b.minZ - 0.022, Math.PI],
          [b.maxZ + 0.022, 0],
        ] as const) {
          const p = new THREE.PlaneGeometry(sw - 0.03, bandH);
          remapUV(p, uvRect);
          pushBlockGeo(corrugatedGeos, p, blk, blockIdx, new THREE.Vector3(cx, yCenter, zPos), rotY);
        }
      }

      const countZ = Math.max(1, Math.round(bd / segLen));
      const sd = bd / countZ;
      for (let i = 0; i < countZ; i++) {
        const colKey = fourPalette[(blockIdx + i + 2) % fourPalette.length];
        const uvRect = corrAtlas.uvByColor[colKey];
        const cz = b.minZ + (i + 0.5) * sd;
        for (const [xPos, rotY] of [
          [b.minX - 0.022, -Math.PI / 2],
          [b.maxX + 0.022, Math.PI / 2],
        ] as const) {
          const p = new THREE.PlaneGeometry(sd - 0.03, bandH);
          remapUV(p, uvRect);
          pushBlockGeo(corrugatedGeos, p, blk, blockIdx, new THREE.Vector3(xPos, yCenter, cz), rotY);
        }
      }
    };

    this.mapData.blocks.forEach((blk, blockIdx) => {
      const b = blk.bounds;
      const bw = b.maxX - b.minX;
      const bd = b.maxZ - b.minZ;
      const cx = (b.minX + b.maxX) * 0.5;
      const cz = (b.minZ + b.maxZ) * 0.5;

      // 1. Zone 1 & West Gate Pressed 3D Geometric Relief Tile Pillars — ZERO SIGNAGE CLIPPING (HB-04)!
      if (blk.tileStyle === 'retro_3d_patterned_tile') {
        const core = createWorldTiledBox(bw, b.height, bd, 1.15);
        pushBlockGeo(retroTileGeos, core, blk, blockIdx, new THREE.Vector3(cx, b.height / 2, cz));

        const faceEast = blk.signFace === 'east';
        const faceX = faceEast ? b.maxX : b.minX;
        const outDir = faceEast ? 1 : -1;

        // Recessed dark-bronze signage alcove backing band (y = 2.38..3.06m) so `精肉 SELECTED` never clips!
        if (blk.id === 'b_z1_pattern_pillar') {
          const recessFrame = createWorldTiledBox(0.05, 0.72, bd - 0.16, 1.0);
          pushBlockGeo(
            charcoalGeos,
            recessFrame,
            blk,
            blockIdx,
            new THREE.Vector3(faceX + outDir * 0.022, 2.72, cz)
          );
        }

        // Authentic 30x30cm staggered shallow ceramic relief modules (2.8 - 4.4cm relief) OUTSIDE sign band!
        const tilePitch = 0.34;
        const colsZ = Math.floor((bd - 0.2) / tilePitch);
        const rowsY = Math.floor((b.height - 0.25) / tilePitch);
        for (let ry = 0; ry < rowsY; ry++) {
          const ty = 0.25 + ry * tilePitch;
          // Strictly skip signage band [2.30 .. 3.14] on `精肉 SELECTED` pillar!
          if (blk.id === 'b_z1_pattern_pillar' && ty > 2.28 && ty < 3.14) continue;
          for (let czIdx = 0; czIdx < colsZ; czIdx++) {
            if ((ry + czIdx) % 2 !== 0) continue;
            const tz = b.minZ + 0.22 + czIdx * tilePitch;
            const reliefD = (ry * 3 + czIdx) % 3 === 0 ? 0.044 : 0.028;
            const modTile = createWorldTiledBox(reliefD, 0.29, 0.29, 0.6);
            pushBlockGeo(
              retroTileGeos,
              modTile,
              blk,
              blockIdx,
              new THREE.Vector3(faceX + outDir * (reliefD * 0.5), ty, tz)
            );
          }
        }
        return;
      }

      // 2. Zone 1 Lifting Platform 76 (Brushed 304 Stainless Enclosure + Framed Tempered Glass)
      if (blk.kind === 'lift_platform') {
        const base = createWorldTiledBox(bw, 1.05, bd, 1.2);
        pushBlockGeo(stainlessCounterGeos, base, blk, blockIdx, new THREE.Vector3(cx, 0.525, cz));

        // 4 Brushed steel corner mullions around glass cabin
        for (const [mx, mz] of [
          [b.minX + 0.05, b.minZ + 0.05],
          [b.maxX - 0.05, b.minZ + 0.05],
          [b.minX + 0.05, b.maxZ - 0.05],
          [b.maxX - 0.05, b.maxZ - 0.05],
        ]) {
          const post = createWorldTiledBox(0.08, 1.4, 0.08, 1.0);
          pushBlockGeo(stainlessCounterGeos, post, blk, blockIdx, new THREE.Vector3(mx, 1.75, mz));
        }

        const glass = new THREE.BoxGeometry(bw - 0.08, 1.35, bd - 0.08);
        glassGeos.push(prepareForMerge(glass, new THREE.Vector3(cx, 1.72, cz)));
        glass.dispose();
        return;
      }

      // 3. Official Floorplan Lightbox Kiosk (Brushed Stainless Trim + Matte Charcoal Kiosk Body)
      if (blk.specialFixture === 'official_floorplan_lightbox') {
        const kiosk = createWorldTiledBox(bw, b.height, bd, 1.2);
        pushBlockGeo(charcoalGeos, kiosk, blk, blockIdx, new THREE.Vector3(cx, b.height / 2, cz));
        const trim = createWorldTiledBox(0.08, 1.16, 1.46, 1.0);
        pushBlockGeo(stainlessCounterGeos, trim, blk, blockIdx, new THREE.Vector3(b.maxX + 0.02, 1.48, cz));
        return;
      }

      // 4. Zone 6 Plant Rooms & Enclosed Frosted-Glass Management Office (`管理處 OFFICE`)!
      if (blk.tileStyle === 'grey_steel_doors_and_yellow_slit') {
        const room = createWorldTiledBox(bw, b.height, bd, 1.8);
        pushBlockGeo(subwayGeos, room, blk, blockIdx, new THREE.Vector3(cx, b.height / 2, cz));
        addCorrugatedBand(blk, blockIdx, b.height - 0.24, 0.44);

        // Industrial Fire-Rated Double Grey Steel Doors with Recessed Narrow Vision Slits & Doorframes!
        const doorW = 1.68;
        const doorH = 2.26;
        if (blk.signFace === 'west') {
          // b_z6_east_toilet_store (`PLANT ROOM / 機房`) facing West at x = b.minX
          const frame = createWorldTiledBox(0.10, doorH + 0.08, doorW + 0.14, 1.0);
          pushBlockGeo(charcoalGeos, frame, blk, blockIdx, new THREE.Vector3(b.minX - 0.02, doorH / 2, cz));
          for (const dz of [-0.41, 0.41]) {
            const leaf = createWorldTiledBox(0.07, doorH, 0.80, 1.2);
            pushBlockGeo(steelDoorGeos, leaf, blk, blockIdx, new THREE.Vector3(b.minX - 0.045, doorH / 2, cz + dz));
            // Narrow vertical wire-glass vision slit + handle
            const slitG = new THREE.BoxGeometry(0.085, 0.68, 0.13);
            glassGeos.push(prepareForMerge(slitG, new THREE.Vector3(b.minX - 0.045, 1.52, cz + dz)));
            slitG.dispose();
            const handle = new THREE.BoxGeometry(0.05, 0.20, 0.03);
            pushBlockGeo(
              stainlessCounterGeos,
              handle,
              blk,
              blockIdx,
              new THREE.Vector3(b.minX - 0.09, 1.05, cz + dz * 0.25)
            );
          }
        } else {
          // b_z6_south_mgmt_ac (`管理處 OFFICE` at x ~ 10.5, z = b.minZ = 21.4 + `冷氣機房` double steel doors at x ~ 15.2)
          const acX = Math.min(b.maxX - 1.5, cx + 2.4);
          const frame = createWorldTiledBox(doorW + 0.14, doorH + 0.08, 0.10, 1.0);
          pushBlockGeo(charcoalGeos, frame, blk, blockIdx, new THREE.Vector3(acX, doorH / 2, b.minZ - 0.02));
          for (const dx of [-0.41, 0.41]) {
            const leaf = createWorldTiledBox(0.80, doorH, 0.07, 1.2);
            pushBlockGeo(steelDoorGeos, leaf, blk, blockIdx, new THREE.Vector3(acX + dx, doorH / 2, b.minZ - 0.045));
            const slitG = new THREE.BoxGeometry(0.13, 0.68, 0.085);
            glassGeos.push(prepareForMerge(slitG, new THREE.Vector3(acX + dx, 1.52, b.minZ - 0.045)));
            slitG.dispose();
          }
        }
        return;
      }

      // 5. Fully Shuttered Perimeter/Island Stalls (`海天堂`, `德生中西藥行`, etc.) with 3D shutter guide tracks & header hood!
      if (blk.hasRollerShutter && (blk.shutterDropRatio ?? 1.0) >= 0.85) {
        const headerH = 0.96;
        const header = createWorldTiledBox(bw, headerH, bd, 1.5);
        pushBlockGeo(charcoalGeos, header, blk, blockIdx, new THREE.Vector3(cx, b.height - headerH / 2, cz));
        addCorrugatedBand(blk, blockIdx, b.height - 0.24, 0.44);

        // Rolled shutter drum hood below fascia + galvanized shutter curtain + vertical steel side guide channels
        const hood = createWorldTiledBox(bw + 0.04, 0.18, bd + 0.04, 1.2);
        pushBlockGeo(steelDoorGeos, hood, blk, blockIdx, new THREE.Vector3(cx, b.height - headerH - 0.06, cz));

        const shutH = b.height - headerH;
        const shutter = createWorldTiledBox(bw - 0.05, shutH, bd - 0.05, 1.15);
        pushBlockGeo(shutterGeos, shutter, blk, blockIdx, new THREE.Vector3(cx, shutH / 2, cz));
        return;
      }

      // 6. OPEN / HALF-OPEN HONG KONG WET-MARKET STALLS (Eliminating Empty Black Boxes & Fake Painted Doors!)
      const headerBottom = 2.42;
      const headerH = b.height - headerBottom;
      const header = createWorldTiledBox(bw, headerH, bd, 1.5);
      pushBlockGeo(charcoalGeos, header, blk, blockIdx, new THREE.Vector3(cx, headerBottom + headerH / 2, cz));
      addCorrugatedBand(blk, blockIdx, b.height - 0.24, 0.46);

      // Stall interior ceiling soffit clad in grimy white tile / painted plaster
      const soffit = createWorldTiledBox(bw - 0.12, 0.06, bd - 0.12, 1.2);
      pushBlockGeo(subwayGeos, soffit, blk, blockIdx, new THREE.Vector3(cx, headerBottom - 0.03, cz));

      // 4 Corner Structural Pillars (Desaturated aged mosaic or dark steel)
      const pSize = 0.34;
      const corners = [
        [b.minX + pSize / 2, b.minZ + pSize / 2],
        [b.maxX - pSize / 2, b.minZ + pSize / 2],
        [b.minX + pSize / 2, b.maxZ - pSize / 2],
        [b.maxX - pSize / 2, b.maxZ - pSize / 2],
      ];
      const useMosaicPillar =
        blk.tileStyle.includes('mosaic') ||
        blk.zoneId === 'zone5_sundries_alley' ||
        blk.zoneId === 'zone4_butcher_pink';
      for (const [px, pz] of corners) {
        const pGeo = createWorldTiledBox(pSize, headerBottom, pSize, 0.85);
        pushBlockGeo(
          useMosaicPillar ? mosaicGeos : charcoalGeos,
          pGeo,
          blk,
          blockIdx,
          new THREE.Vector3(px, headerBottom / 2, pz)
        );
      }

      // Lower Stall Counter Base (y = 0 .. 0.94m)
      const counterH = 0.94;
      if (blk.specialFixture === 'oak_freezer_metal_latches_sauce_shelf') {
        // `明富凍肉` Walk-in Oak Freezer: Real 3D Beveled Oak Door Panels + 3D Chrome Compression Latches + Hinges + Louver Vents!
        const freezerBody = createWorldTiledBox(bw - 0.10, counterH + 0.58, bd - 0.10, 1.1);
        remapUV(freezerBody, { u0: 0.02, v0: 0.02, u1: 0.98, v1: 0.48 }); // Bottom oak half of wood_butcher_oak_1k!
        pushBlockGeo(oakGeos, freezerBody, blk, blockIdx, new THREE.Vector3(cx, (counterH + 0.58) / 2, cz));

        // 3D Oak Cold-Room Doors + Chrome Latches & Louvers on South & West faces (matching Target Render 03!)
        const doorCount = 3;
        const dw = (bw - 0.8) / doorCount;
        for (let dIdx = 0; dIdx < doorCount; dIdx++) {
          const dx = b.minX + 0.4 + (dIdx + 0.5) * dw;
          for (const dy of [0.42, 1.12]) {
            const panel = new THREE.BoxGeometry(dw - 0.06, 0.62, 0.045);
            remapUV(panel, { u0: 0.05, v0: 0.05, u1: 0.95, v1: 0.46 });
            pushBlockGeo(oakGeos, panel, blk, blockIdx, new THREE.Vector3(dx, dy, b.maxZ - 0.035));
            // 3D Chrome Cold-Room Compression Latch Handle & Dual Hinges!
            const latch = new THREE.BoxGeometry(0.14, 0.04, 0.055);
            pushBlockGeo(
              stainlessCounterGeos,
              latch,
              blk,
              blockIdx,
              new THREE.Vector3(dx + dw * 0.32, dy, b.maxZ - 0.005)
            );
            const hinge = new THREE.BoxGeometry(0.08, 0.035, 0.04);
            pushBlockGeo(
              stainlessCounterGeos,
              hinge,
              blk,
              blockIdx,
              new THREE.Vector3(dx - dw * 0.36, dy + 0.18, b.maxZ - 0.01)
            );
            if (dIdx === 0 || dIdx === doorCount - 1) {
              const louver = new THREE.BoxGeometry(dw * 0.52, 0.24, 0.055);
              pushBlockGeo(stainlessCounterGeos, louver, blk, blockIdx, new THREE.Vector3(dx, dy, b.maxZ - 0.01));
            }
          }
        }
      } else {
        const cGeo = createWorldTiledBox(bw - 0.10, counterH, bd - 0.10, 0.95);
        const targetCounterList =
          blk.tileStyle === 'chinese_red_lattice' ? redLatticeGeos : mosaicGeos;
        pushBlockGeo(targetCounterList, cGeo, blk, blockIdx, new THREE.Vector3(cx, counterH / 2, cz));

        // Sloped / Beveled Brushed 304 Stainless-Steel Front Display Tray + Rolled Drip-Lip around Stall Counter!
        const trayTop = createWorldTiledBox(bw + 0.02, 0.055, bd + 0.02, 1.2);
        pushBlockGeo(stainlessCounterGeos, trayTop, blk, blockIdx, new THREE.Vector3(cx, counterH + 0.028, cz));

        // Sloped inner stainless display deck & raised edge rims
        const deck = createWorldTiledBox(bw - 0.16, 0.04, bd - 0.16, 1.1);
        pushBlockGeo(stainlessCounterGeos, deck, blk, blockIdx, new THREE.Vector3(cx, counterH + 0.065, cz));

        // Zone 4 Faux-Grass Butcher Counter Trim Strip along open East meat aisle (matching Target Render 05!)
        if (
          blk.specialFixture === 'faux_grass_meat_counter_5x_cctv_handwritten_veg' ||
          blk.specialFixture === 'pink_pork_lamps_black_pig_banner_wood_chopping_block_sink'
        ) {
          const grassTrim = createWorldTiledBox(0.11, 0.045, bd - 0.55, 0.5);
          pushBlockGeo(
            grassGeos,
            grassTrim,
            blk,
            blockIdx,
            new THREE.Vector3(b.maxX - 0.03, counterH + 0.06, cz)
          );
        }
      }

      // TRUE RECESSED OIL-STAINED WHITE CERAMIC TILED BACKWALL & PREP SHELVES (Eliminates Pitch-Black Box Voids!)
      const coreW = Math.max(0.42, bw - 1.28);
      const coreD = Math.max(0.42, bd - 1.28);
      const coreGeo = createWorldTiledBox(coreW, headerBottom - counterH, coreD, 1.1);
      pushBlockGeo(
        subwayGeos,
        coreGeo,
        blk,
        blockIdx,
        new THREE.Vector3(cx, counterH + (headerBottom - counterH) / 2, cz)
      );

      // Internal Brushed Stainless Wall Prep Shelf + Translucent Overlapping PVC Cold-Room Strip Curtains!
      const shelf = createWorldTiledBox(coreW + 0.34, 0.035, coreD + 0.34, 1.0);
      pushBlockGeo(stainlessCounterGeos, shelf, blk, blockIdx, new THREE.Vector3(cx, 1.56, cz));

      if (blk.zoneId === 'zone2_central_tcl' || blk.zoneId === 'zone4_butcher_pink') {
        for (let sIdx = -1; sIdx <= 1; sIdx++) {
          const strip = new THREE.BoxGeometry(0.18, 1.22, 0.015);
          pvcCurtainGeos.push(
            prepareForMerge(strip, new THREE.Vector3(cx + sIdx * 0.16, 1.66, cz + coreD * 0.5 + 0.025))
          );
          strip.dispose();
        }
      }

      // Half-dropped galvanized roller shutter
      if (blk.hasRollerShutter && (blk.shutterDropRatio ?? 0) < 0.85) {
        const dropH = (headerBottom - 0.35) * (blk.shutterDropRatio ?? 0.55);
        const sGeo = createWorldTiledBox(bw - 0.06, dropH, bd - 0.06, 1.0);
        pushBlockGeo(
          shutterGeos,
          sGeo,
          blk,
          blockIdx,
          new THREE.Vector3(cx, headerBottom - dropH / 2, cz)
        );
      }

      // Framed Condensation-Streaked Tempered Glass Showcases & High Reflective Partitions (Zones 2, 3, 4)
      if (blk.hasGlassPartition || blk.tileStyle === 'chinese_red_lattice') {
        const glassH = 1.28;
        const gBox = new THREE.BoxGeometry(bw - 0.12, glassH, bd - 0.12);
        glassGeos.push(prepareForMerge(gBox, new THREE.Vector3(cx, counterH + 0.05 + glassH / 2, cz)));
        gBox.dispose();

        // Brushed Aluminum Showcase Top & Bottom Extrusion Frame Rails
        const topFrame = createWorldTiledBox(bw - 0.09, 0.04, bd - 0.09, 1.0);
        pushBlockGeo(
          stainlessCounterGeos,
          topFrame,
          blk,
          blockIdx,
          new THREE.Vector3(cx, counterH + 0.05 + glassH, cz)
        );
      }
    });

    const addMerged = (geos: THREE.BufferGeometry[], mat: THREE.Material) => {
      const merged = mergeAndDispose(geos);
      if (merged) {
        const mesh = new THREE.Mesh(merged, mat);
        mesh.receiveShadow = true;
        this.root.add(mesh);
      }
    };

    const ceilSet = this.textures.getCeilingConcreteSet();
    addMerged(
      perimeterGeos,
      this.registerLightmappedMaterial(
        {
          map: ceilSet.map,
          normalMap: ceilSet.normalMap,
          roughnessMap: ceilSet.ormMap,
          color: '#767B82',
          roughness: 0.9,
          metalness: 0.08,
        },
        1.15,
        0.95
      )
    );

    const steelSet = this.textures.getStainlessSteelSet();
    addMerged(
      charcoalGeos,
      this.registerLightmappedMaterial(
        {
          map: steelSet.map,
          normalMap: steelSet.normalMap,
          roughnessMap: steelSet.ormMap,
          color: '#2A2E35',
          roughness: 0.72,
          metalness: 0.42,
        },
        1.1,
        0.92
      )
    );

    addMerged(
      corrugatedGeos,
      this.registerLightmappedMaterial(
        {
          map: corrAtlas.map,
          normalMap: corrAtlas.normalMap,
          normalScale: new THREE.Vector2(1.15, 1.15),
          roughnessMap: corrAtlas.ormMap,
          metalnessMap: corrAtlas.ormMap,
          roughness: 0.95,
          metalness: 0.65,
        },
        1.22,
        0.92
      )
    );

    const mosaicSet = this.textures.getMosaicTileSet();
    addMerged(
      mosaicGeos,
      applyRisingDamp(
        this.registerLightmappedMaterial(
          {
            map: mosaicSet.map,
            normalMap: mosaicSet.normalMap,
            normalScale: new THREE.Vector2(0.95, 0.95),
            roughnessMap: mosaicSet.ormMap,
            roughness: 0.92,
            metalness: 0.06,
          },
          1.12,
          0.95
        ),
        { height: 0.65, darkenAmount: 0.48, grimeStrength: 0.24 }
      )
    );

    const retroSet = this.textures.getRetroPatternTileSet();
    addMerged(
      retroTileGeos,
      applyRisingDamp(
        this.registerLightmappedMaterial(
          {
            map: retroSet.map,
            normalMap: retroSet.normalMap,
            normalScale: new THREE.Vector2(1.25, 1.25),
            roughnessMap: retroSet.ormMap,
            color: '#BCB8B0',
            roughness: 0.95,
            metalness: 0.05,
          },
          1.08,
          0.95
        ),
        { height: 0.68, darkenAmount: 0.48, grimeStrength: 0.28 }
      )
    );

    const redLatticeSet = this.textures.getChineseRedLatticeSet();
    addMerged(
      redLatticeGeos,
      applyRisingDamp(
        this.registerLightmappedMaterial(
          {
            map: redLatticeSet.map,
            normalMap: redLatticeSet.normalMap,
            normalScale: new THREE.Vector2(1.1, 1.1),
            roughnessMap: redLatticeSet.ormMap,
            roughness: 0.88,
            metalness: 0.08,
          },
          1.15,
          0.94
        ),
        { height: 0.55, darkenAmount: 0.42, grimeStrength: 0.16 }
      )
    );

    const subwaySet = this.textures.getSubwayTileSet();
    addMerged(
      subwayGeos,
      applyRisingDamp(
        this.registerLightmappedMaterial(
          {
            map: subwaySet.map,
            normalMap: subwaySet.normalMap,
            normalScale: new THREE.Vector2(0.95, 0.95),
            roughnessMap: subwaySet.ormMap,
            color: '#827E76', // Darkened oil-stained interior tile so 2.5D roast meats integrate cleanly without bright white backdrop!
            roughness: 0.88,
            metalness: 0.05,
          },
          0.95,
          0.96
        ),
        { height: 0.65, darkenAmount: 0.48, grimeStrength: 0.30 }
      )
    );

    const woodSet = this.textures.getButcherOakWoodSet();
    addMerged(
      oakGeos,
      applyRisingDamp(
        this.registerLightmappedMaterial(
          {
            map: woodSet.map,
            normalMap: woodSet.normalMap,
            roughnessMap: woodSet.ormMap,
            roughness: 0.92,
            metalness: 0.08,
          },
          1.12,
          0.94
        ),
        { height: 0.65, darkenAmount: 0.45, grimeStrength: 0.20 }
      )
    );

    const shutterSet = this.textures.getRollerShutterSet();
    addMerged(
      shutterGeos,
      applyRisingDamp(
        this.registerLightmappedMaterial(
          {
            map: shutterSet.map,
            normalMap: shutterSet.normalMap,
            normalScale: new THREE.Vector2(1.15, 1.15),
            roughnessMap: shutterSet.ormMap,
            metalnessMap: shutterSet.ormMap,
            roughness: 0.92,
            metalness: 0.82,
          },
          1.12,
          0.95
        ),
        { height: 0.65, darkenAmount: 0.46, grimeStrength: 0.18 }
      )
    );

    addMerged(
      stainlessCounterGeos,
      this.registerLightmappedMaterial(
        {
          map: steelSet.map,
          normalMap: steelSet.normalMap,
          normalScale: new THREE.Vector2(0.75, 0.75),
          roughnessMap: steelSet.ormMap,
          metalnessMap: steelSet.ormMap,
          roughness: 0.82,
          metalness: 0.92,
        },
        1.10,
        0.92
      )
    );

    addMerged(
      steelDoorGeos,
      applyRisingDamp(
        this.registerLightmappedMaterial(
          {
            map: steelSet.map,
            normalMap: steelSet.normalMap,
            roughnessMap: steelSet.ormMap,
            color: '#6B6E6C',
            roughness: 0.62,
            metalness: 0.58,
          },
          1.14,
          0.95
        ),
        { height: 0.65, darkenAmount: 0.45, grimeStrength: 0.22 }
      )
    );

    addMerged(
      grassGeos,
      this.registerLightmappedMaterial(
        {
          map: ceilSet.map,
          normalMap: ceilSet.normalMap,
          color: '#344A1C',
          roughness: 0.94,
          metalness: 0.0,
        },
        1.10,
        0.92
      )
    );

    // Crystal-Clear Low-Opacity Glass Showcases & Partitions (eliminates milky white flashlight fog!)
    addMerged(
      glassGeos,
      new THREE.MeshPhysicalMaterial({
        color: '#8EA2AE',
        roughness: 0.05,
        metalness: 0.12,
        reflectivity: 0.92,
        transparent: true,
        opacity: 0.11,
        depthWrite: false,
      })
    );

    // Overlapping Translucent Cold-Room PVC Strip Curtains
    addMerged(
      pvcCurtainGeos,
      new THREE.MeshPhysicalMaterial({
        color: '#A8C4CC',
        roughness: 0.22,
        metalness: 0.04,
        transparent: true,
        opacity: 0.36,
        depthWrite: false,
      })
    );
  }

  /**
   * Builds ALL 3D Backlit Acrylic Shop Sign Lightboxes (with real 8cm aluminum/charcoal housings!),
   * Thick-Bezel Commercial Tri-Screen TV Monitor Assemblies (with twin ceiling steel poles!),
   * Double-Sided Glass EXIT Lightboxes, and Weathered Wet-Market Posters — ZERO dead fish ceiling!
   */
  private buildSignageAndPosters(): void {
    const signAtlas = this.textures.getSignageAtlas();
    const posterAtlas = this.textures.getPosterAtlas();
    const steelSet = this.textures.getStainlessSteelSet();

    const signGeos: THREE.BufferGeometry[] = [];
    const posterGeos: THREE.BufferGeometry[] = [];
    const housingGeos: THREE.BufferGeometry[] = [];

    const addPanel = (
      target: THREE.BufferGeometry[],
      uvRect: UVRect | undefined,
      w: number,
      h: number,
      pos: THREE.Vector3,
      rotY = 0,
      rotX = 0
    ) => {
      if (!uvRect) return;
      const p = new THREE.PlaneGeometry(w, h);
      remapUV(p, uvRect);
      target.push(prepareForMerge(p, pos, rotY, rotX));
      p.dispose();
    };

    const addHousingBox = (w: number, h: number, d: number, pos: THREE.Vector3, rotY = 0) => {
      const box = new THREE.BoxGeometry(w, h, d);
      housingGeos.push(prepareForMerge(box, pos, rotY));
      box.dispose();
    };

    const placeSignOnFace = (
      signKey: string,
      blk: MapBlockConfig,
      face: CardinalFace,
      yOffset = 2.72
    ) => {
      const uv = signAtlas.uvMap[signKey];
      if (!uv) return;
      const b = blk.bounds;
      const bw = b.maxX - b.minX;
      const bd = b.maxZ - b.minZ;
      const cx = (b.minX + b.maxX) * 0.5;
      const cz = (b.minZ + b.maxZ) * 0.5;
      const signH = 0.5;
      const boxD = 0.075;

      if (face === 'south') {
        const sw = Math.min(2.3, bw - 0.2);
        addHousingBox(sw + 0.05, signH + 0.05, boxD, new THREE.Vector3(cx, yOffset, b.maxZ + boxD * 0.5));
        addPanel(signGeos, uv, sw, signH, new THREE.Vector3(cx, yOffset, b.maxZ + boxD + 0.004), 0);
      } else if (face === 'north') {
        const sw = Math.min(2.3, bw - 0.2);
        addHousingBox(sw + 0.05, signH + 0.05, boxD, new THREE.Vector3(cx, yOffset, b.minZ - boxD * 0.5));
        addPanel(signGeos, uv, sw, signH, new THREE.Vector3(cx, yOffset, b.minZ - boxD - 0.004), Math.PI);
      } else if (face === 'east') {
        const sw = Math.min(2.3, bd - 0.2);
        addHousingBox(boxD, signH + 0.05, sw + 0.05, new THREE.Vector3(b.maxX + boxD * 0.5, yOffset, cz));
        addPanel(signGeos, uv, sw, signH, new THREE.Vector3(b.maxX + boxD + 0.004, yOffset, cz), Math.PI / 2);
      } else {
        const sw = Math.min(2.3, bd - 0.2);
        // On `精肉 SELECTED` (`b_z1_pattern_pillar`), mount cleanly inside the dedicated recessed alcove!
        addHousingBox(boxD, signH + 0.05, sw + 0.05, new THREE.Vector3(b.minX - boxD * 0.5, yOffset, cz));
        addPanel(signGeos, uv, sw, signH, new THREE.Vector3(b.minX - boxD - 0.004, yOffset, cz), -Math.PI / 2);
      }
    };

    for (const blk of this.mapData.blocks) {
      if (signAtlas.uvMap[blk.signName]) {
        placeSignOnFace(blk.signName, blk, blk.signFace);
        if (blk.kind === 'island_stall') {
          const adjFace: CardinalFace =
            blk.signFace === 'east' ? 'north' : blk.signFace === 'west' ? 'south' : 'east';
          const secKey =
            blk.secondarySign && signAtlas.uvMap[blk.secondarySign] ? blk.secondarySign : blk.signName;
          placeSignOnFace(secKey, blk, adjFace);
        }
      }
    }

    // Explicit Zone 3 汕頭獅頭鵝 lightbox + Double-Sided Glass/Aluminum Framed EXIT Lightboxes!
    addHousingBox(2.26, 0.52, 0.08, new THREE.Vector3(27.3, 2.72, 10.56));
    addPanel(signGeos, signAtlas.uvMap['汕頭獅頭鵝'], 2.2, 0.48, new THREE.Vector3(27.3, 2.72, 10.515), Math.PI);

    // Southwest Emergency Exit Double-Sided Acrylic/Aluminum Hanging Lightbox
    addHousingBox(0.08, 0.36, 1.06, new THREE.Vector3(0.22, 2.66, 21.8));
    addPanel(signGeos, signAtlas.uvMap['緊急出口'], 1.0, 0.31, new THREE.Vector3(0.264, 2.66, 21.8), Math.PI / 2);

    // Zone 6 Plant-Room Double Steel Doors Overhead EXIT Lightbox
    addHousingBox(0.07, 0.28, 0.86, new THREE.Vector3(13.52, 2.64, 18.3));
    addPanel(signGeos, signAtlas.uvMap['緊急出口'], 0.82, 0.24, new THREE.Vector3(13.48, 2.64, 18.3), -Math.PI / 2);

    // =====================================================================
    // THICK-BEZEL COMMERCIAL 3-SCREEN TV MONITOR ASSEMBLIES + CEILING POLES
    // =====================================================================
    const buildCommercialMonitor = (
      w: number,
      h: number,
      pos: THREE.Vector3,
      rotY: number,
      frontKey: string | null,
      doubleSided = false
    ) => {
      const chassisD = 0.078;
      const bezelT = 0.036;
      const bezelStep = 0.018;

      // 1. Thick matte-black metal/ABS monitor body
      addHousingBox(w + bezelT * 2, h + bezelT * 2, chassisD, pos, rotY);

      // 2. 4 Raised front specular bezel frame bars creating real physical LCD screen recess!
      const cosY = Math.cos(rotY);
      const sinY = Math.sin(rotY);
      const localToWorld = (lx: number, ly: number, lz: number) =>
        new THREE.Vector3(
          pos.x + lx * cosY + lz * sinY,
          pos.y + ly,
          pos.z - lx * sinY + lz * cosY
        );

      const frontZ = chassisD * 0.5 + bezelStep * 0.5;
      addHousingBox(w + bezelT * 2, bezelT, bezelStep, localToWorld(0, h * 0.5 + bezelT * 0.5, frontZ), rotY);
      addHousingBox(w + bezelT * 2, bezelT, bezelStep, localToWorld(0, -h * 0.5 - bezelT * 0.5, frontZ), rotY);
      addHousingBox(bezelT, h, bezelStep, localToWorld(-w * 0.5 - bezelT * 0.5, 0, frontZ), rotY);
      addHousingBox(bezelT, h, bezelStep, localToWorld(w * 0.5 + bezelT * 0.5, 0, frontZ), rotY);

      if (frontKey) {
        addPanel(posterGeos, posterAtlas.uvMap[frontKey], w, h, localToWorld(0, 0, chassisD * 0.5 + 0.003), rotY);
      }
      if (doubleSided && frontKey) {
        addPanel(
          posterGeos,
          posterAtlas.uvMap[frontKey],
          w,
          h,
          localToWorld(0, 0, -chassisD * 0.5 - 0.003),
          rotY + Math.PI
        );
      }

      // 3. Ceiling Steel Pole Suspension Mount + Top Flange Plate + VESA Rear Bracket!
      const poleH = Math.max(0.25, 3.98 - pos.y);
      const pole = new THREE.CylinderGeometry(0.022, 0.022, poleH, 10);
      housingGeos.push(prepareForMerge(pole, localToWorld(0, poleH * 0.5, -0.055)));
      pole.dispose();
      addHousingBox(0.18, 0.025, 0.18, new THREE.Vector3(pos.x, 3.985, pos.z));
      addHousingBox(0.32, 0.22, 0.05, localToWorld(0, 0, -chassisD * 0.5 - 0.025), rotY);
    };

    // Zone 1 Entrance Overhead 3-Screen Array (Left: Static Snow, Mid: Powered-Off Black, Right: 01:44:26 AM!)
    buildCommercialMonitor(1.32, 0.76, new THREE.Vector3(29.0, 3.12, 3.52), Math.PI / 2, 'entrance_screen_left');
    buildCommercialMonitor(1.32, 0.76, new THREE.Vector3(29.0, 3.12, 5.00), Math.PI / 2, null); // Dead powered-off middle monitor
    buildCommercialMonitor(1.32, 0.76, new THREE.Vector3(29.0, 3.12, 6.48), Math.PI / 2, 'entrance_screen_android');

    // Zone 2 HERO LANDMARK: Tri-Screen Commercial TCL Monitor Array + Overhead Horizontal Truss Bar!
    const tclCenter = new THREE.Vector3(18.1, 3.16, 9.5);
    const tclKeys = ['tcl_screen_1', 'tcl_screen_2', 'tcl_screen_3'];
    addHousingBox(4.75, 0.065, 0.065, new THREE.Vector3(tclCenter.x, tclCenter.y + 0.08, tclCenter.z - 0.04), 0.28);
    const liveCctvGeo = new THREE.PlaneGeometry(1.34, 0.74);
    tclKeys.forEach((k, i) => {
      const offset = (i - 1) * 1.58;
      const angle = 0.28 + (i - 1) * -0.08;
      const mPos = new THREE.Vector3(
        tclCenter.x + offset * Math.cos(0.28),
        tclCenter.y,
        tclCenter.z - offset * Math.sin(0.28)
      );
      buildCommercialMonitor(1.44, 0.84, mPos, angle, k, true);
      // Lock live GLSL CCTV snow/tear screen strictly flush inside the TV bezel (0.046m front face!)
      const tvGroup = new THREE.Group();
      tvGroup.name = `tcl_tv_bezel_${i}`;
      tvGroup.position.copy(mPos);
      tvGroup.rotation.y = angle;
      const liveScr = new THREE.Mesh(liveCctvGeo, this.livingPhenomena.cctvMaterial);
      liveScr.name = `cctv_live_screen_${i}`;
      liveScr.position.set(0, 0, 0.046);
      tvGroup.add(liveScr);
      this.root.add(tvGroup);
    });

    // === POSTERS, PRICE BOARDS & FLOORPLAN LIGHTBOX ===
    addPanel(posterGeos, posterAtlas.uvMap['floorplan_lightbox'], 1.35, 1.05, new THREE.Vector3(27.665, 1.48, 5.0), Math.PI / 2);
    addPanel(posterGeos, posterAtlas.uvMap['glass_door_caution'], 0.82, 0.72, new THREE.Vector3(32.35, 1.38, 7.9), -Math.PI / 2);
    addPanel(posterGeos, posterAtlas.uvMap['glass_door_caution'], 0.78, 0.68, new THREE.Vector3(1.86, 1.42, 18.1), Math.PI / 2);
    addPanel(posterGeos, posterAtlas.uvMap['herbs_and_promo'], 0.72, 0.92, new THREE.Vector3(19.74, 1.55, 12.15), -Math.PI / 2);
    addPanel(posterGeos, posterAtlas.uvMap['plastic_bag_1dollar'], 0.36, 0.32, new THREE.Vector3(16.66, 1.38, 5.6), Math.PI / 2);

    // Zone 3: 3D Framed 5-Panel Thai Fu M102 Menu Box + Roast Price Cards
    addHousingBox(0.11, 0.80, 3.88, new THREE.Vector3(31.98, 2.38, 13.5));
    addPanel(posterGeos, posterAtlas.uvMap['taifu_menu_5panel'], 3.8, 0.74, new THREE.Vector3(31.92, 2.38, 13.5), -Math.PI / 2);
    addPanel(posterGeos, posterAtlas.uvMap['roast_prices'], 1.12, 0.82, new THREE.Vector3(25.13, 1.85, 12.8), -Math.PI / 2);
    addPanel(posterGeos, posterAtlas.uvMap['roast_prices'], 1.02, 0.76, new THREE.Vector3(27.3, 1.88, 10.53), Math.PI);

    // Zone 4: Butcher Posters + 3D Electronic Scale Housing Readout!
    addPanel(posterGeos, posterAtlas.uvMap['butcher_fresh_meat'], 0.92, 1.02, new THREE.Vector3(11.66, 1.72, 13.7), Math.PI / 2);
    addPanel(posterGeos, posterAtlas.uvMap['plastic_bag_1dollar'], 0.34, 0.3, new THREE.Vector3(11.66, 1.24, 14.35), Math.PI / 2);
    addHousingBox(0.28, 0.16, 0.34, new THREE.Vector3(11.52, 1.08, 12.75)); // 3D Butcher Scale Chassis!
    addPanel(posterGeos, posterAtlas.uvMap['scale_led'], 0.28, 0.15, new THREE.Vector3(11.665, 1.09, 12.75), Math.PI / 2);
    addPanel(posterGeos, posterAtlas.uvMap['herbs_and_promo'], 0.68, 0.88, new THREE.Vector3(7.06, 1.6, 13.8), Math.PI / 2);

    // Zone 5: $1 plastic bag stickers
    addPanel(posterGeos, posterAtlas.uvMap['plastic_bag_1dollar'], 0.32, 0.28, new THREE.Vector3(7.06, 1.25, 5.9), Math.PI / 2);
    addPanel(posterGeos, posterAtlas.uvMap['plastic_bag_1dollar'], 0.32, 0.28, new THREE.Vector3(8.74, 1.35, 5.8), -Math.PI / 2);

    const mergedHousings = mergeAndDispose(housingGeos);
    if (mergedHousings) {
      this.root.add(
        new THREE.Mesh(
          mergedHousings,
          new THREE.MeshStandardMaterial({
            map: steelSet.map,
            normalMap: steelSet.normalMap,
            roughnessMap: steelSet.ormMap,
            color: '#1D2127',
            roughness: 0.42,
            metalness: 0.75,
          })
        )
      );
    }

    const mergedSigns = mergeAndDispose(signGeos);
    if (mergedSigns) {
      this.root.add(
        new THREE.Mesh(
          mergedSigns,
          new THREE.MeshStandardMaterial({
            map: signAtlas.map,
            emissiveMap: signAtlas.emissiveMap,
            emissive: new THREE.Color('#FFFFFF'),
            emissiveIntensity: 1.18,
            roughness: 0.28,
            metalness: 0.12,
          })
        )
      );
    }

    const mergedPosters = mergeAndDispose(posterGeos);
    if (mergedPosters) {
      this.root.add(
        new THREE.Mesh(
          mergedPosters,
          new THREE.MeshStandardMaterial({
            map: posterAtlas.map,
            emissiveMap: posterAtlas.emissiveMap,
            emissive: new THREE.Color('#FFFFFF'),
            emissiveIntensity: 0.78,
            roughness: 0.84,
            metalness: 0.02,
          })
        )
      );
    }

    // Dynamic second red star on Official Floorplan Lightbox (>= 2 clues)
    const starGeo = new THREE.CircleGeometry(0.052, 10);
    const starMat = new THREE.MeshBasicMaterial({ color: '#E81A26' });
    this.mapAnomalyStarMesh = new THREE.Mesh(starGeo, starMat);
    this.mapAnomalyStarMesh.position.set(27.672, 1.36, 4.78);
    this.mapAnomalyStarMesh.rotation.y = Math.PI / 2;
    this.mapAnomalyStarMesh.visible = false;
    this.root.add(this.mapAnomalyStarMesh);
  }

  /**
   * Builds all 6 Micro-Zones' signature 3D props:
   * - True cylindrical-bar Explosion-Proof Cage Lamps (3D welded bars + frosted glass jar)
   * - Tubular-framed Alpha-Tested Wire-Mesh Shopping Trolleys & Sundries Racks
   * - Wall-Bracketed Hollow Porcelain Washbasin + Chrome Gooseneck Tap + PVC S-Trap (no floating bowl)
   * - Enclosed Frosted-Glass Management Office (`管理處 OFFICE`) with interior warm desk lamp
   * - Recessed Fire-Rated Smoke Exit Door with Panic Bar & Pinpoint Card-Reader LED
   */
  private buildSixZoneSignatureProps(): void {
    const dummy = new THREE.Object3D();
    const colScratch = new THREE.Color();
    const steelSet = this.textures.getStainlessSteelSet();
    const utilAtlas = this.textures.getUtilityPropsAtlas();
    const woodSet = this.textures.getButcherOakWoodSet();
    const posterAtlas = this.textures.getPosterAtlas();

    const steelMat = new THREE.MeshStandardMaterial({
      map: steelSet.map,
      normalMap: steelSet.normalMap,
      roughnessMap: steelSet.ormMap,
      metalnessMap: steelSet.ormMap,
      roughness: 0.65,
      metalness: 0.92,
    });
    const darkMetalMat = new THREE.MeshStandardMaterial({
      map: steelSet.map,
      normalMap: steelSet.normalMap,
      color: '#23272E',
      roughness: 0.48,
      metalness: 0.76,
    });

    // Alpha-Tested Galvanized Wire-Mesh PBR Material (solid tubular frame + alpha-cutout grid)
    const wireMeshMat = new THREE.MeshStandardMaterial({
      map: utilAtlas.map,
      normalMap: utilAtlas.normalMap,
      roughnessMap: utilAtlas.ormMap,
      metalnessMap: utilAtlas.ormMap,
      alphaTest: 0.38,
      roughness: 0.65,
      metalness: 0.88,
      side: THREE.DoubleSide,
    });

    // -----------------------------------------------------------------
    // ZONE 1: Double Stainless Handrails, Lift 76 Blue LED, & True Tubular Wire Trolleys
    // -----------------------------------------------------------------
    const railGeos: THREE.BufferGeometry[] = [];
    const addRail = (x: number, y: number, z: number, len: number, alongZ: boolean) => {
      const g = new THREE.CylinderGeometry(0.024, 0.024, len, 10);
      if (alongZ) g.rotateX(Math.PI / 2);
      else g.rotateZ(Math.PI / 2);
      railGeos.push(prepareForMerge(g, new THREE.Vector3(x, y, z)));
      g.dispose();
    };
    addRail(33.0, 0.96, 3.9, 2.4, false);
    addRail(33.0, 0.68, 3.9, 2.4, false);
    addRail(33.0, 0.96, 6.1, 2.4, false);
    addRail(33.0, 0.68, 6.1, 2.4, false);
    for (const px of [31.9, 34.1]) {
      for (const pz of [3.9, 6.1]) {
        const post = new THREE.CylinderGeometry(0.024, 0.024, 0.98, 10);
        railGeos.push(prepareForMerge(post, new THREE.Vector3(px, 0.49, pz)));
        post.dispose();
      }
    }

    // Shopping trolley tubular frames & handles + caster wheels + alpha-tested wire basket panels!
    const wirePanelGeos: THREE.BufferGeometry[] = [];
    const wireUV = utilAtlas.uvMap['wire_mesh'];
    for (let i = 0; i < 3; i++) {
      const tx = 33.15 + i * 0.42;
      const tz = 7.9;
      // Basket alpha-tested wire panels (left, right, front, bottom)
      for (const [pw, ph, px, py, pz, ry, rx] of [
        [0.68, 0.44, tx, 0.64, tz - 0.25, 0, 0],
        [0.68, 0.44, tx, 0.64, tz + 0.25, 0, 0],
        [0.50, 0.44, tx - 0.34, 0.64, tz, Math.PI / 2, 0],
        [0.68, 0.50, tx, 0.42, tz, 0, Math.PI / 2],
      ] as const) {
        const wp = new THREE.PlaneGeometry(pw, ph);
        remapUV(wp, wireUV);
        wirePanelGeos.push(prepareForMerge(wp, new THREE.Vector3(px, py, pz), ry, rx));
        wp.dispose();
      }
      // Tubular steel push handle & undercarriage
      addRail(tx + 0.36, 0.94, tz, 0.52, true);
      addRail(tx, 0.16, tz - 0.22, 0.68, false);
      addRail(tx, 0.16, tz + 0.22, 0.68, false);
      for (const wz of [tz - 0.22, tz + 0.22]) {
        const upright = new THREE.CylinderGeometry(0.014, 0.014, 0.80, 6);
        railGeos.push(prepareForMerge(upright, new THREE.Vector3(tx + 0.35, 0.54, wz)));
        upright.dispose();
      }
    }

    // Zone 5 Framed Alpha-Tested Galvanized Wire-Mesh Display Wall Racks (both sides of sundries alley!)
    for (const [wx, wz, len] of [
      [8.77, 5.9, 2.9],
      [7.03, 5.9, 2.6],
    ] as const) {
      const gridP = new THREE.PlaneGeometry(len, 1.56);
      remapUV(gridP, wireUV);
      wirePanelGeos.push(prepareForMerge(gridP, new THREE.Vector3(wx, 1.66, wz), Math.PI / 2));
      gridP.dispose();
      addRail(wx, 2.44, wz, len, true);
      addRail(wx, 0.88, wz, len, true);
    }

    // Zone 3 M102 Spiral Galvanized Kitchen Exhaust Duct & Hood inside White-Tiled Kitchen (Target Render 04!)
    const hoodBox = new THREE.BoxGeometry(0.65, 0.36, 1.65);
    railGeos.push(prepareForMerge(hoodBox, new THREE.Vector3(33.2, 2.18, 13.5)));
    hoodBox.dispose();
    const exhaustPipe = new THREE.CylinderGeometry(0.16, 0.16, 1.45, 12);
    railGeos.push(prepareForMerge(exhaustPipe, new THREE.Vector3(33.2, 2.95, 13.5), 0, 0.25));
    exhaustPipe.dispose();

    const mergedWirePanels = mergeAndDispose(wirePanelGeos);
    if (mergedWirePanels) this.root.add(new THREE.Mesh(mergedWirePanels, wireMeshMat));

    // Lift 76 Recessed Vertical Cobalt-Blue LED Strip (with brushed steel channel bezel)
    const ledChannel = new THREE.BoxGeometry(0.06, 1.42, 0.08);
    railGeos.push(prepareForMerge(ledChannel, new THREE.Vector3(32.36, 1.45, 6.65)));
    ledChannel.dispose();
    const ledStrip = new THREE.Mesh(
      new THREE.BoxGeometry(0.025, 1.36, 0.032),
      new THREE.MeshBasicMaterial({ color: '#3B7BFF' })
    );
    ledStrip.position.set(32.328, 1.45, 6.65);
    this.root.add(ledStrip);

    // -----------------------------------------------------------------
    // ZONE 2, 3, 4: Caution Cones & Knife-Scored Wood Chopping Blocks
    // (All styrofoam fish boxes, cartons, and produce crates are now built with full PBR grime textures in HKMarketPropKit + MarketClutterEngine!)
    // -----------------------------------------------------------------

    // Yellow Wet-Floor Caution Cones (小心地滑)
    const coneGeo = new THREE.CylinderGeometry(0.055, 0.21, 0.72, 4);
    remapUV(coneGeo, posterAtlas.uvMap['wet_floor_cone']);
    const coneMat = new THREE.MeshStandardMaterial({
      map: posterAtlas.map,
      roughness: 0.38,
      metalness: 0.05,
    });
    const coneCoords = [
      { x: 16.9, z: 9.9, r: 0.4 },
      { x: 14.5, z: 8.4, r: -0.25 },
    ];
    const coneInst = new THREE.InstancedMesh(coneGeo, coneMat, coneCoords.length);
    coneCoords.forEach((c, i) => {
      dummy.position.set(c.x, 0.36, c.z);
      dummy.rotation.set(0, c.r, 0);
      dummy.scale.set(1, 1, 1);
      dummy.updateMatrix();
      coneInst.setMatrixAt(i, dummy.matrix);
    });
    coneInst.instanceMatrix.needsUpdate = true;
    this.root.add(coneInst);

    // Heavy Knife-Scored Round End-Grain Butcher Chopping Blocks (`wood_butcher_oak_1k` top scored half!)
    const blockGeo = new THREE.CylinderGeometry(0.32, 0.33, 0.16, 20);
    remapUV(blockGeo, { u0: 0.04, v0: 0.54, u1: 0.96, v1: 0.96 });
    const woodBlockMat = new THREE.MeshStandardMaterial({
      map: woodSet.map,
      normalMap: woodSet.normalMap,
      normalScale: new THREE.Vector2(1.2, 1.2),
      roughnessMap: woodSet.ormMap,
      roughness: 0.72,
      metalness: 0.05,
    });
    const woodBlocks = [
      { x: 11.42, y: 1.10, z: 13.45, s: 1.0 }, // Zone 4 友誠興 (with 3D cleaver + crimson stain!)
      { x: 25.35, y: 1.10, z: 12.25, s: 1.12 }, // Zone 3 潮興滷味 showcase block
      { x: 6.82, y: 1.10, z: 12.42, s: 0.96 }, // Zone 4 同興鮮肉
    ];
    const blockInst = new THREE.InstancedMesh(blockGeo, woodBlockMat, woodBlocks.length);
    woodBlocks.forEach((wb, i) => {
      dummy.position.set(wb.x, wb.y, wb.z);
      dummy.rotation.set(0, i * 0.8, 0);
      dummy.scale.set(wb.s, 1, wb.s);
      dummy.updateMatrix();
      blockInst.setMatrixAt(i, dummy.matrix);
    });
    blockInst.instanceMatrix.needsUpdate = true;
    this.root.add(blockInst);

    // -----------------------------------------------------------------
    // ZONE 5: Photorealistic 2.5D Hanging Rubber Boots, Work Shirts & Wrinkled Translucent Orange Bag (ZERO geometric toys!)
    // -----------------------------------------------------------------
    const horrorProps = this.textures.getHorrorPropsAtlas();
    const horrorPropMat = new THREE.MeshStandardMaterial({
      map: horrorProps.map,
      normalMap: horrorProps.normalMap,
      normalScale: new THREE.Vector2(0.95, 0.95),
      roughnessMap: horrorProps.ormMap,
      metalnessMap: horrorProps.ormMap,
      roughness: 0.95,
      metalness: 0.08,
      alphaTest: 0.22,
      side: THREE.DoubleSide,
    });

    const props25dGeos: THREE.BufferGeometry[] = [];
    const addPropCard = (uvKey: string, w: number, h: number, pos: THREE.Vector3, rotY: number, camber = 0.03) => {
      const g = new THREE.PlaneGeometry(w, h, 3, 2);
      const pa = g.getAttribute('position');
      for (let i = 0; i < pa.count; i++) {
        const nx = pa.getX(i) / Math.max(w * 0.5, 0.01);
        pa.setZ(i, (1.0 - nx * nx) * camber);
      }
      g.computeVertexNormals();
      remapUV(g, horrorProps.uvMap[uvKey]);
      props25dGeos.push(prepareForMerge(g, pos, rotY));
      g.dispose();
    };

    // Photorealistic wet black rubber rain-boot clusters hanging on left wire-mesh wall (Target 07!)
    addPropCard('rubber_boots', 0.92, 0.92, new THREE.Vector3(7.14, 1.56, 4.95), Math.PI / 2);
    addPropCard('rubber_boots', 0.88, 0.88, new THREE.Vector3(7.14, 1.48, 6.05), Math.PI / 2);

    // Photorealistic damp market work shirts, faded aprons & hanging pouches on sundries wire rack (cleanly separated from 誠信鮮菓 fruit crates!)
    addPropCard('hanging_aprons', 0.92, 1.06, new THREE.Vector3(7.14, 1.58, 7.15), Math.PI / 2);
    addPropCard('hanging_aprons', 0.88, 1.02, new THREE.Vector3(8.66, 1.56, 7.35), -Math.PI / 2);

    // 3D Protruding Steel Wire-Mesh Frame Rails holding Zone 5 hanging boots & aprons off the wall
    for (const wx of [7.11, 8.69]) {
      addRail(wx, 2.08, 6.15, 2.65, true);
      addRail(wx, 1.06, 6.15, 2.65, true);
    }

    const merged25dProps = mergeAndDispose(props25dGeos);
    if (merged25dProps) {
      this.root.add(new THREE.Mesh(merged25dProps, horrorPropMat));
    }

    // Photorealistic wrinkled translucent red-orange hanging market plastic carry bag (crossed 2.5D backlit cards!)
    const bagMat = new THREE.MeshStandardMaterial({
      map: horrorProps.map,
      normalMap: horrorProps.normalMap,
      roughnessMap: horrorProps.ormMap,
      emissiveMap: horrorProps.map,
      emissive: new THREE.Color('#B84214'),
      emissiveIntensity: 0.42, // Subtle warm overhead backlight through thin wrinkled plastic!
      roughness: 0.42,
      metalness: 0.02,
      alphaTest: 0.20,
      side: THREE.DoubleSide,
    });
    const bagGeos: THREE.BufferGeometry[] = [];
    for (const rotY of [0.22, 0.22 + Math.PI * 0.5]) {
      const g = new THREE.PlaneGeometry(0.58, 0.72, 3, 2);
      remapUV(g, horrorProps.uvMap['orange_bag']);
      bagGeos.push(prepareForMerge(g, new THREE.Vector3(7.92, 2.54, 5.45), rotY));
      g.dispose();
    }
    const mergedBag = mergeAndDispose(bagGeos);
    if (mergedBag) {
      this.root.add(new THREE.Mesh(mergedBag, bagMat));
    }

    // Legacy untextured basketInst removed — replaced by slotted textured crates in MarketClutterEngine!

    // Aluminum Stepladder in Zone 5 (Target Render 07!)
    for (const dx of [-0.21, 0.21]) {
      const legA = new THREE.BoxGeometry(0.035, 1.55, 0.035);
      railGeos.push(prepareForMerge(legA, new THREE.Vector3(8.46 + dx, 0.76, 5.72), 0, 0.17));
      legA.dispose();
      const legB = new THREE.BoxGeometry(0.035, 1.55, 0.035);
      railGeos.push(prepareForMerge(legB, new THREE.Vector3(8.46 + dx, 0.76, 6.08), 0, -0.17));
      legB.dispose();
    }
    for (let st = 0; st < 4; st++) {
      const step = new THREE.BoxGeometry(0.44, 0.025, 0.11);
      railGeos.push(prepareForMerge(step, new THREE.Vector3(8.46, 0.32 + st * 0.32, 5.82)));
      step.dispose();
    }

    // Unpowered drifting wall fan
    const fanPivot = new THREE.Group();
    fanPivot.position.set(8.64, 1.95, 4.35);
    fanPivot.rotation.y = -Math.PI / 2;
    const bladeGeo = new THREE.BoxGeometry(0.34, 0.055, 0.012);
    const b1 = new THREE.Mesh(bladeGeo, darkMetalMat);
    const b2 = new THREE.Mesh(bladeGeo, darkMetalMat);
    b2.rotation.z = Math.PI / 2;
    fanPivot.add(b1, b2);
    this.root.add(fanPivot);
    this.rotatingFans.push(fanPivot);

    // -----------------------------------------------------------------
    // TRUE INDUSTRIAL EXPLOSION-PROOF CYLINDRICAL-BAR CAGE LAMPS (3D welded bars + frosted glass jar)
    // -----------------------------------------------------------------
    const cageLamps: Array<{ x: number; y: number; z: number; color: string; emissive: string }> = [
      { x: 11.15, y: 2.86, z: 15.42, color: '#1F7A5C', emissive: '#58EAD2' }, // Above anchored washbasin (Target 08!)
      { x: 12.6, y: 2.94, z: 19.8, color: '#1F7A5C', emissive: '#58EAD2' },
      { x: 11.4, y: 2.76, z: 11.9, color: '#9E2434', emissive: '#FF4B96' },
      { x: 11.4, y: 2.76, z: 13.8, color: '#9E2434', emissive: '#FF4B96' },
      { x: 6.85, y: 2.76, z: 12.8, color: '#9E2434', emissive: '#FF4B96' },
      { x: 7.2, y: 2.82, z: 10.7, color: '#1F7A5C', emissive: '#58EAD2' },
      { x: 16.7, y: 2.84, z: 5.6, color: '#1F7A5C', emissive: '#58EAD2' },
      { x: 19.5, y: 2.84, z: 5.6, color: '#B8882E', emissive: '#E6B44C' },
      { x: 7.9, y: 2.82, z: 5.8, color: '#B8882E', emissive: '#E6B44C' },
    ];

    // 1. Cast-Aluminum Ribbed Hood + Conduit Stem + Bolt Flange Template
    const hoodParts: THREE.BufferGeometry[] = [];
    const stem = new THREE.CylinderGeometry(0.016, 0.016, 1.1, 8);
    hoodParts.push(prepareForMerge(stem, new THREE.Vector3(0, 0.62, 0)));
    stem.dispose();
    const cap = new THREE.CylinderGeometry(0.055, 0.08, 0.10, 12);
    hoodParts.push(prepareForMerge(cap, new THREE.Vector3(0, 0.11, 0)));
    cap.dispose();
    const domeCap = new THREE.SphereGeometry(0.19, 16, 8, 0, Math.PI * 2, 0, Math.PI * 0.52);
    hoodParts.push(prepareForMerge(domeCap, new THREE.Vector3(0, 0.01, 0)));
    domeCap.dispose();
    const flange = new THREE.CylinderGeometry(0.21, 0.21, 0.024, 16);
    hoodParts.push(prepareForMerge(flange, new THREE.Vector3(0, 0.0, 0)));
    flange.dispose();
    const hoodGeo = mergeAndDispose(hoodParts)!;

    // 2. Welded Cylindrical Steel Rod Protective Guard Cage Template (8 vertical curved steel bars + 2 steel rings!)
    const barParts: THREE.BufferGeometry[] = [];
    const ringUpper = new THREE.TorusGeometry(0.158, 0.0055, 6, 18);
    ringUpper.rotateX(Math.PI / 2);
    barParts.push(prepareForMerge(ringUpper, new THREE.Vector3(0, -0.08, 0)));
    ringUpper.dispose();
    const ringLower = new THREE.TorusGeometry(0.125, 0.0055, 6, 16);
    ringLower.rotateX(Math.PI / 2);
    barParts.push(prepareForMerge(ringLower, new THREE.Vector3(0, -0.20, 0)));
    ringLower.dispose();
    const ringBot = new THREE.TorusGeometry(0.055, 0.005, 6, 12);
    ringBot.rotateX(Math.PI / 2);
    barParts.push(prepareForMerge(ringBot, new THREE.Vector3(0, -0.27, 0)));
    ringBot.dispose();

    for (let bIdx = 0; bIdx < 8; bIdx++) {
      const ang = (bIdx / 8) * Math.PI * 2;
      const ca = Math.cos(ang);
      const sa = Math.sin(ang);
      // Upper vertical bar segment
      const vBar = new THREE.CylinderGeometry(0.0048, 0.0048, 0.21, 6);
      barParts.push(prepareForMerge(vBar, new THREE.Vector3(ca * 0.152, -0.105, sa * 0.152)));
      vBar.dispose();
      // Angled bottom guard strut converging to bottom ring
      const bStrut = new THREE.CylinderGeometry(0.0045, 0.0045, 0.115, 6);
      bStrut.rotateZ(0.82);
      barParts.push(prepareForMerge(bStrut, new THREE.Vector3(ca * 0.10, -0.238, sa * 0.10), -ang));
      bStrut.dispose();
    }
    const cageBarsGeo = mergeAndDispose(barParts)!;

    // 3. Inner Frosted Glass Diffuser Bell Jar
    const jarParts: THREE.BufferGeometry[] = [];
    const jarCyl = new THREE.CylinderGeometry(0.115, 0.105, 0.17, 14);
    jarParts.push(prepareForMerge(jarCyl, new THREE.Vector3(0, -0.095, 0)));
    jarCyl.dispose();
    const jarBot = new THREE.SphereGeometry(0.105, 14, 8, 0, Math.PI * 2, Math.PI * 0.5, Math.PI * 0.5);
    jarParts.push(prepareForMerge(jarBot, new THREE.Vector3(0, -0.18, 0)));
    jarBot.dispose();
    const frostedJarGeo = mergeAndDispose(jarParts)!;

    const hoodMat = new THREE.MeshStandardMaterial({
      map: steelSet.map,
      normalMap: steelSet.normalMap,
      color: '#FFFFFF',
      roughness: 0.52,
      metalness: 0.62,
    });
    const cageBarMat = new THREE.MeshStandardMaterial({
      color: '#111417',
      roughness: 0.78,
      metalness: 0.65,
    });
    const frostedJarMat = new THREE.MeshStandardMaterial({
      color: '#A8C8BE',
      emissive: '#1D5E4A',
      emissiveIntensity: 0.56,
      roughness: 0.74,
      metalness: 0.04,
      transparent: true,
      opacity: 0.84,
    });

    const hoodInst = new THREE.InstancedMesh(hoodGeo, hoodMat, cageLamps.length);
    const barsInst = new THREE.InstancedMesh(cageBarsGeo, cageBarMat, cageLamps.length);
    const jarInst = new THREE.InstancedMesh(frostedJarGeo, frostedJarMat, cageLamps.length);

    cageLamps.forEach((cl, i) => {
      dummy.position.set(cl.x, cl.y, cl.z);
      dummy.rotation.set(0, 0, 0);
      dummy.scale.set(1, 1, 1);
      dummy.updateMatrix();

      hoodInst.setMatrixAt(i, dummy.matrix);
      hoodInst.setColorAt(i, colScratch.set(cl.color));

      barsInst.setMatrixAt(i, dummy.matrix);

      jarInst.setMatrixAt(i, dummy.matrix);
      jarInst.setColorAt(i, colScratch.set(cl.emissive));
    });
    hoodInst.instanceMatrix.needsUpdate = true;
    barsInst.instanceMatrix.needsUpdate = true;
    jarInst.instanceMatrix.needsUpdate = true;
    if (hoodInst.instanceColor) hoodInst.instanceColor.needsUpdate = true;
    if (jarInst.instanceColor) jarInst.instanceColor.needsUpdate = true;
    this.root.add(hoodInst, barsInst, jarInst);

    // -----------------------------------------------------------------
    // CEILING DOME CCTV CAMERAS + MOUNTING BASES + RED IR LEDS (Target Render 05!)
    // -----------------------------------------------------------------
    const cctvCoords = [
      { x: 10.95, y: 3.56, z: 12.1 },
      { x: 11.45, y: 3.56, z: 12.45 },
      { x: 11.20, y: 3.56, z: 12.85 },
      { x: 11.55, y: 3.56, z: 13.15 },
      { x: 10.95, y: 3.56, z: 13.35 },
      { x: 31.8, y: 3.52, z: 10.7 },
      { x: 28.5, y: 3.56, z: 4.5 },
      { x: 13.4, y: 3.54, z: 17.5 },
    ];
    const camParts: THREE.BufferGeometry[] = [];
    const camMount = new THREE.CylinderGeometry(0.085, 0.095, 0.08, 12);
    camParts.push(prepareForMerge(camMount, new THREE.Vector3(0, 0.04, 0)));
    camMount.dispose();
    const camDome = new THREE.SphereGeometry(0.072, 12, 8);
    camParts.push(prepareForMerge(camDome, new THREE.Vector3(0, -0.02, 0)));
    camDome.dispose();
    const camBodyGeo = mergeAndDispose(camParts)!;

    const camMat = new THREE.MeshStandardMaterial({ color: '#CFD5DC', roughness: 0.34, metalness: 0.15 });
    const irGeo = new THREE.SphereGeometry(0.011, 6, 4);
    const irMat = new THREE.MeshBasicMaterial({ color: '#FF1E2E' });
    const camInst = new THREE.InstancedMesh(camBodyGeo, camMat, cctvCoords.length);
    const irInst = new THREE.InstancedMesh(irGeo, irMat, cctvCoords.length);
    cctvCoords.forEach((c, i) => {
      dummy.position.set(c.x, c.y, c.z);
      dummy.rotation.set(0, 0, 0);
      dummy.scale.set(1, 1, 1);
      dummy.updateMatrix();
      camInst.setMatrixAt(i, dummy.matrix);

      dummy.position.set(c.x, c.y - 0.055, c.z + 0.048);
      dummy.updateMatrix();
      irInst.setMatrixAt(i, dummy.matrix);
    });
    camInst.instanceMatrix.needsUpdate = true;
    irInst.instanceMatrix.needsUpdate = true;
    this.root.add(camInst, irInst);

    // -----------------------------------------------------------------
    // WALL-MOUNTED HOLLOW PORCELAIN WASHBASIN + L-BRACKETS + GOOSENECK TAP + PVC S-TRAP
    // (100% eliminates the old floating white bowl! Mounted flush at (10.95, 0.86, 15.02) — Target 08!)
    // -----------------------------------------------------------------
    const sinkX = 10.95;
    const sinkZ = 15.22; // Flush against `b_z4_youshinhing_butcher` south wall (`maxZ = 15.0`)!
    const ceramicGeos: THREE.BufferGeometry[] = [];
    const addCeramic = (w: number, h: number, d: number, px: number, py: number, pz: number) => {
      const b = new THREE.BoxGeometry(w, h, d);
      ceramicGeos.push(prepareForMerge(b, new THREE.Vector3(px, py, pz)));
      b.dispose();
    };
    // Backsplash bolted against z = 15.00 + 4 outer basin walls + recessed inner bottom!
    addCeramic(0.56, 0.14, 0.045, sinkX, 0.95, 15.025);
    addCeramic(0.56, 0.06, 0.42, sinkX, 0.78, sinkZ); // Basin underside floor
    addCeramic(0.56, 0.14, 0.05, sinkX, 0.85, 15.41); // Front rim
    addCeramic(0.055, 0.14, 0.38, sinkX - 0.252, 0.85, sinkZ); // Left rim
    addCeramic(0.055, 0.14, 0.38, sinkX + 0.252, 0.85, sinkZ); // Right rim
    // PVC S-trap drain pipe & vertical waste pipe running down to floor!
    const pTrap1 = new THREE.CylinderGeometry(0.024, 0.024, 0.22, 10);
    ceramicGeos.push(prepareForMerge(pTrap1, new THREE.Vector3(sinkX, 0.65, sinkZ)));
    pTrap1.dispose();
    const pTrapBend = new THREE.TorusGeometry(0.055, 0.023, 8, 12, Math.PI);
    ceramicGeos.push(prepareForMerge(pTrapBend, new THREE.Vector3(sinkX, 0.54, sinkZ - 0.055), Math.PI / 2, Math.PI));
    pTrapBend.dispose();
    const pTrapWall = new THREE.CylinderGeometry(0.024, 0.024, 0.58, 10);
    ceramicGeos.push(prepareForMerge(pTrapWall, new THREE.Vector3(sinkX, 0.29, 15.05)));
    pTrapWall.dispose();

    const subwaySet = this.textures.getSubwayTileSet();
    const sinkMesh = new THREE.Mesh(
      mergeAndDispose(ceramicGeos)!,
      new THREE.MeshStandardMaterial({
        map: subwaySet.map,
        normalMap: subwaySet.normalMap,
        color: '#DCE0DC',
        roughness: 0.22,
        metalness: 0.04,
      })
    );
    this.root.add(sinkMesh);

    // Dark recessed drain hole inside basin
    const drainHole = new THREE.Mesh(
      new THREE.CylinderGeometry(0.028, 0.028, 0.01, 12),
      new THREE.MeshBasicMaterial({ color: '#111315' })
    );
    drainHole.position.set(sinkX, 0.815, sinkZ);
    this.root.add(drainHole);

    // Rusted Steel L-Brackets supporting washbasin + Chrome Gooseneck Faucet + Surface Wall Conduits!
    for (const bx of [sinkX - 0.21, sinkX + 0.21]) {
      const hArm = new THREE.BoxGeometry(0.03, 0.03, 0.38);
      railGeos.push(prepareForMerge(hArm, new THREE.Vector3(bx, 0.74, 15.20)));
      hArm.dispose();
      const vArm = new THREE.BoxGeometry(0.03, 0.34, 0.03);
      railGeos.push(prepareForMerge(vArm, new THREE.Vector3(bx, 0.58, 15.02)));
      vArm.dispose();
      const brace = new THREE.BoxGeometry(0.022, 0.38, 0.022);
      railGeos.push(prepareForMerge(brace, new THREE.Vector3(bx, 0.60, 15.16), 0, 0.72));
      brace.dispose();
    }
    const tapStem = new THREE.CylinderGeometry(0.013, 0.015, 0.16, 8);
    railGeos.push(prepareForMerge(tapStem, new THREE.Vector3(sinkX, 1.04, 15.06)));
    tapStem.dispose();
    const tapNeck = new THREE.TorusGeometry(0.055, 0.012, 8, 12, Math.PI);
    railGeos.push(prepareForMerge(tapNeck, new THREE.Vector3(sinkX, 1.12, 15.115), Math.PI / 2));
    tapNeck.dispose();

    // -----------------------------------------------------------------
    // ZONE 6: ENCLOSED `管理處 OFFICE` (Frosted Glass Window + Aluminum Frame + Warm Desk Lamp Glow!)
    // -----------------------------------------------------------------
    const mgmtX = 10.5;
    const mgmtZ = 21.38; // North face of `b_z6_south_mgmt_ac` (`minZ = 21.4`)
    // Anodized dark-aluminum door & window frame mullions
    const mgmtFrames: Array<[number, number, number, number, number, number]> = [
      [2.10, 0.06, 0.08, mgmtX, 2.26, mgmtZ], // Top lintel
      [1.30, 0.06, 0.08, mgmtX + 0.38, 1.02, mgmtZ], // Window sill
      [0.06, 2.26, 0.08, mgmtX - 1.02, 1.13, mgmtZ], // Left jamb
      [0.06, 2.26, 0.08, mgmtX - 0.24, 1.13, mgmtZ], // Door/window divider mullion
      [0.06, 2.26, 0.08, mgmtX + 1.02, 1.13, mgmtZ], // Right jamb
      [0.05, 1.22, 0.07, mgmtX + 0.38, 1.64, mgmtZ], // Center window mullion
    ];
    for (const [fw, fh, fd, fx, fy, fz] of mgmtFrames) {
      const fg = new THREE.BoxGeometry(fw, fh, fd);
      railGeos.push(prepareForMerge(fg, new THREE.Vector3(fx, fy, fz)));
      fg.dispose();
    }
    // Lower aluminum office door leaf + stainless handle + pass-through keycard tray!
    const officeDoor = new THREE.Mesh(
      new THREE.BoxGeometry(0.74, 2.20, 0.05),
      new THREE.MeshStandardMaterial({
        map: steelSet.map,
        color: '#343B42',
        roughness: 0.48,
        metalness: 0.65,
      })
    );
    officeDoor.position.set(mgmtX - 0.63, 1.10, mgmtZ + 0.01);
    this.root.add(officeDoor);

    const passTray = new THREE.BoxGeometry(0.46, 0.04, 0.18);
    railGeos.push(prepareForMerge(passTray, new THREE.Vector3(mgmtX + 0.38, 1.00, mgmtZ - 0.04)));
    passTray.dispose();

    // Eerie Semi-Transparent Grimy Frosted Glass (emissiveIntensity <= 0.08 — ZERO pink/white blowout!)
    const frostedUV = utilAtlas.uvMap['frosted_glass'];
    const frostedGeo = new THREE.PlaneGeometry(1.22, 1.18);
    remapUV(frostedGeo, frostedUV);
    const frostedMat = new THREE.MeshStandardMaterial({
      map: utilAtlas.map,
      normalMap: utilAtlas.normalMap,
      normalScale: new THREE.Vector2(1.1, 1.1),
      roughnessMap: utilAtlas.ormMap,
      color: '#5C645A',
      emissive: new THREE.Color('#2E3A26'),
      emissiveIntensity: 0.06,
      roughness: 0.52,
      metalness: 0.08,
      transparent: true,
      opacity: 0.44,
      depthWrite: false,
    });
    const frostedWindow = new THREE.Mesh(frostedGeo, frostedMat);
    frostedWindow.name = 'mgmt_office_window';
    frostedWindow.position.set(mgmtX + 0.38, 1.64, mgmtZ - 0.015);
    frostedWindow.rotation.y = Math.PI;
    this.root.add(frostedWindow);

    // Dark 3D Management Office Interior Alcove visible dimly behind the frosted glass!
    const darkOfficeMat = new THREE.MeshStandardMaterial({
      color: '#101412',
      roughness: 0.92,
      metalness: 0.1,
    });
    const officeDesk = new THREE.Mesh(new THREE.BoxGeometry(1.05, 0.72, 0.52), darkOfficeMat);
    officeDesk.position.set(mgmtX + 0.38, 0.92, mgmtZ + 0.45);
    const officeCabinet = new THREE.Mesh(new THREE.BoxGeometry(0.42, 1.32, 0.44), darkOfficeMat);
    officeCabinet.position.set(mgmtX + 0.88, 1.32, mgmtZ + 0.72);
    const crtMonitor = new THREE.Mesh(new THREE.BoxGeometry(0.36, 0.30, 0.32), darkOfficeMat);
    crtMonitor.position.set(mgmtX + 0.30, 1.43, mgmtZ + 0.46);
    const crtScreen = new THREE.Mesh(
      new THREE.PlaneGeometry(0.28, 0.21),
      new THREE.MeshBasicMaterial({ color: '#1F6E42' })
    );
    crtScreen.position.set(mgmtX + 0.30, 1.43, mgmtZ + 0.295);
    crtScreen.rotation.y = Math.PI;
    this.root.add(officeDesk, officeCabinet, crtMonitor, crtScreen);

    // Crooked broken aluminum Venetian blind slats inside the window
    const blindMat = new THREE.MeshStandardMaterial({ color: '#383C36', roughness: 0.65, metalness: 0.35 });
    for (let s = 0; s < 7; s++) {
      const slat = new THREE.Mesh(new THREE.BoxGeometry(1.18, 0.022, 0.03), blindMat);
      slat.position.set(mgmtX + 0.38, 2.12 - s * 0.14, mgmtZ + 0.04);
      slat.rotation.z = s === 3 || s === 5 ? 0.09 : -0.02;
      this.root.add(slat);
    }

    // -----------------------------------------------------------------
    // ZONE 6: Ajar Restroom Doorways Leaking Ochre-Yellow Light + Recessed Fire-Rated Emergency Exit!
    // -----------------------------------------------------------------
    // Slightly ajar dark steel restroom door leaves framing the narrow vertical ochre light slits (Target 09!)
    const ajarDoorMat = new THREE.MeshStandardMaterial({
      map: steelSet.map,
      color: '#4B4C48',
      roughness: 0.58,
      metalness: 0.48,
    });
    const ajar1 = new THREE.Mesh(new THREE.BoxGeometry(0.055, 2.22, 0.86), ajarDoorMat);
    ajar1.position.set(13.48, 1.11, 19.56);
    ajar1.rotation.y = 0.16;
    this.root.add(ajar1);

    const yellowSlitMat = new THREE.MeshBasicMaterial({ color: '#DFA632' });
    const slit1 = new THREE.Mesh(new THREE.PlaneGeometry(0.16, 2.18), yellowSlitMat);
    slit1.position.set(13.55, 1.10, 19.12);
    slit1.rotation.y = -Math.PI / 2;
    this.root.add(slit1);

    const slit2 = new THREE.Mesh(new THREE.PlaneGeometry(0.18, 2.18), yellowSlitMat);
    slit2.position.set(5.5, 1.10, 21.36);
    slit2.rotation.y = Math.PI;
    this.root.add(slit2);

    // Southwest Emergency Exit: Recessed Heavy Fire-Rated Smoke Door + Flush Steel Frame + Panic Bar + Tiny Reader LED!
    const exitFrameParts: THREE.BufferGeometry[] = [];
    const addExitFrame = (w: number, h: number, d: number, px: number, py: number, pz: number) => {
      const g = new THREE.BoxGeometry(w, h, d);
      exitFrameParts.push(prepareForMerge(g, new THREE.Vector3(px, py, pz)));
      g.dispose();
    };
    addExitFrame(0.10, 2.34, 0.08, 0.05, 1.17, 21.08); // Flush North steel jamb
    addExitFrame(0.10, 2.34, 0.08, 0.05, 1.17, 22.52); // Flush South steel jamb
    addExitFrame(0.10, 0.09, 1.52, 0.05, 2.32, 21.80); // Flush Top steel lintel
    // Compact Wall Magnetic Keycard Reader Terminal (`0.035 x 0.14 x 0.085m`)
    addExitFrame(0.038, 0.14, 0.088, 0.10, 1.32, 20.92);
    this.root.add(new THREE.Mesh(mergeAndDispose(exitFrameParts)!, darkMetalMat));

    const exitDoor = new THREE.Mesh(
      new THREE.BoxGeometry(0.07, 2.26, 1.36),
      new THREE.MeshStandardMaterial({
        map: steelSet.map,
        normalMap: steelSet.normalMap,
        roughnessMap: steelSet.ormMap,
        color: '#2B3532',
        roughness: 0.62,
        metalness: 0.56,
      })
    );
    exitDoor.position.set(0.04, 1.13, 21.80);
    this.root.add(exitDoor);

    // Brushed 304 Stainless Panic Push-Bar + Electrical Conduit (removed reflective top-right blue box artifact)
    addRail(0.115, 1.04, 21.80, 1.06, true);
    const readerConduit = new THREE.CylinderGeometry(0.009, 0.009, 1.4, 6);
    railGeos.push(prepareForMerge(readerConduit, new THREE.Vector3(0.09, 2.08, 20.92)));
    readerConduit.dispose();

    // Pinpoint 1.2cm Bi-Color Status LED recessed on Card-Reader Face!
    this.exitReaderLedMat = new THREE.MeshBasicMaterial({ color: '#D92620' });
    const readerLed = new THREE.Mesh(new THREE.SphereGeometry(0.009, 8, 6), this.exitReaderLedMat);
    readerLed.position.set(0.122, 1.36, 20.92);
    this.root.add(readerLed);

    const mergedRails = mergeAndDispose(railGeos);
    if (mergedRails) this.root.add(new THREE.Mesh(mergedRails, steelMat));

    // Register invisible interaction anchors (100% preserving exact interactable coordinates & IDs!)
    for (const item of this.mapData.interactables) {
      const marker = new THREE.Object3D();
      marker.position.set(item.position.x, item.position.y, item.position.z);
      marker.userData = { interactableId: item.id };
      this.root.add(marker);
      this.interactableMarkers.set(item.id, marker);
    }
  }

  /**
   * Soft Fresnel-feathered Volumetric Light Cones & Ochre Restroom Doorway Light Shafts.
   */
  private buildVolumetricLightCones(): void {
    const addCone = (
      x: number,
      yTop: number,
      z: number,
      height: number,
      radiusBot: number,
      color: string,
      opacity: number,
      isPorkLamp = false,
      tiltX = 0,
      tiltZ = 0
    ) => {
      const geo = new THREE.CylinderGeometry(0.14, radiusBot, height, 18, 1, true);
      geo.translate(0, -height * 0.5, 0);
      const mat = createVolumetricConeMaterial(color, opacity, 1.85);
      this.volumetricMaterials.push(mat);
      if (isPorkLamp) this.porkVolumetricMats.push(mat);

      const mesh = new THREE.Mesh(geo, mat);
      mesh.position.set(x, yTop, z);
      mesh.rotation.set(tiltX, 0, tiltZ);
      mesh.renderOrder = 10;
      this.volumetricGroup.add(mesh);
    };

    // 1. Zone 2 Tri-Screen Blue TCL wide atmospheric downward haze
    addCone(18.1, 3.05, 9.5, 2.95, 2.65, '#1878FF', 0.085);

    // 2. Zone 4 Magenta Pork Heat Lamps (dynamically shift to dead teal #2DE1C2 in Phase 2!)
    addCone(11.4, 2.72, 11.9, 2.35, 1.35, '#FF3286', 0.105, true);
    addCone(11.4, 2.72, 13.8, 2.35, 1.35, '#FF3286', 0.105, true);
    addCone(6.85, 2.72, 12.8, 2.35, 1.30, '#FF3286', 0.095, true);

    // 3. Zone 6 Teal Explosion-Proof Cage Lamps above washbasin & plant-room corridor (Target 08!)
    addCone(11.15, 2.78, 15.42, 2.55, 1.45, '#32E2C4', 0.10);
    addCone(12.6, 2.86, 19.8, 2.65, 1.55, '#32E2C4', 0.09);

    // 4. Zone 6 Iconic Ajar Restroom Ochre-Yellow Angled Light Shaft slicing across wet floor (Target 09!)
    addCone(13.52, 2.05, 19.12, 2.55, 0.92, '#E2A428', 0.13, false, 0, -0.62);
    addCone(5.5, 2.05, 21.32, 2.45, 0.88, '#DBA026', 0.11, false, -0.58, 0);

    // 5. Zone 3 Roast Showcase Warm Amber Heat Glow & Southwest Emerald EXIT Glow
    addCone(25.35, 2.32, 12.6, 1.55, 0.95, '#F09830', 0.075);
    addCone(0.32, 2.62, 21.8, 2.35, 1.15, '#19E872', 0.085, false, 0, 0.24);
  }

  /**
   * Strictly allocates <= 6 dynamic PointLights pooled across all 6 Micro-Zones
   * (+ 1 SpotLight + 1 1-Bounce PointLight in PlayerController = strictly 8 lights max!).
   */
  private buildDynamicPointLightPool(): void {
    const hemi = new THREE.HemisphereLight('#7894B8', '#302822', 0.92);
    this.hemiLight = hemi;
    this.root.add(hemi);

    const amb = new THREE.AmbientLight('#8DA2BA', 0.42);
    this.ambientLight = amb;
    this.root.add(amb);

    this.lightAnchors.push(
      {
        id: 'anchor_z2_tcl_blue',
        zoneId: 'zone2_central_tcl',
        position: new THREE.Vector3(18.1, 2.75, 9.5),
        color: new THREE.Color('#2E8AFF'),
        baseIntensity: 16.5,
        distance: 16.0,
        decay: 1.48,
        emitterWidth: 2.2,
        flickerMode: 'tcl_glitch',
      },
      {
        id: 'anchor_z4_butcher_pink',
        zoneId: 'zone4_butcher_pink',
        position: new THREE.Vector3(11.8, 2.55, 12.9),
        color: new THREE.Color('#FF4C98'),
        baseIntensity: 14.8,
        distance: 14.0,
        decay: 1.52,
        emitterWidth: 1.2,
        flickerMode: 'pink_hum',
      },
      {
        id: 'anchor_z4_tonghing_pink',
        zoneId: 'zone4_butcher_pink',
        position: new THREE.Vector3(7.4, 2.52, 12.6),
        color: new THREE.Color('#FF4C98'),
        baseIntensity: 12.5,
        distance: 12.5,
        decay: 1.52,
        emitterWidth: 1.1,
        flickerMode: 'pink_hum',
      },
      {
        id: 'anchor_z6_teal_cage',
        zoneId: 'zone6_utility_forbidden',
        position: new THREE.Vector3(11.5, 2.65, 15.7),
        color: new THREE.Color('#38ECCB'),
        baseIntensity: 14.0,
        distance: 13.5,
        decay: 1.50,
        emitterWidth: 0.75,
        flickerMode: 'subtle_ballast',
      },
      {
        id: 'anchor_z6_yellow_slit',
        zoneId: 'zone6_utility_forbidden',
        position: new THREE.Vector3(12.9, 1.35, 19.12),
        color: new THREE.Color('#F2B438'),
        baseIntensity: 10.5,
        distance: 11.0,
        decay: 1.58,
        emitterWidth: 0.45,
        flickerMode: 'none',
      },
      {
        id: 'anchor_z6_exit_green',
        zoneId: 'zone6_utility_forbidden',
        position: new THREE.Vector3(1.1, 2.45, 21.8),
        color: new THREE.Color('#22F07E'),
        baseIntensity: 12.2,
        distance: 12.5,
        decay: 1.52,
        emitterWidth: 0.85,
        flickerMode: 'none',
      },
      {
        id: 'anchor_z3_roast_amber',
        zoneId: 'zone3_roast_cooked',
        position: new THREE.Vector3(25.25, 2.18, 12.45),
        color: new THREE.Color('#F59D38'),
        baseIntensity: 12.2,
        distance: 11.5,
        decay: 1.58,
        emitterWidth: 1.1,
        flickerMode: 'none',
      },
      {
        id: 'anchor_z3_taifu_menu',
        zoneId: 'zone3_roast_cooked',
        position: new THREE.Vector3(31.0, 2.35, 13.5),
        color: new THREE.Color('#9AAEFF'),
        baseIntensity: 10.6,
        distance: 12.0,
        decay: 1.55,
        emitterWidth: 0.9,
        flickerMode: 'subtle_ballast',
      },
      {
        id: 'anchor_z1_entrance_lift',
        zoneId: 'zone1_entrance',
        position: new THREE.Vector3(30.6, 2.35, 6.2),
        color: new THREE.Color('#548CFF'),
        baseIntensity: 12.8,
        distance: 14.0,
        decay: 1.50,
        emitterWidth: 0.65,
        flickerMode: 'none',
      },
      {
        id: 'anchor_z1_floorplan',
        zoneId: 'zone1_entrance',
        position: new THREE.Vector3(28.2, 1.95, 5.0),
        color: new THREE.Color('#D8E4F0'),
        baseIntensity: 5.4,
        distance: 9.5,
        decay: 1.62,
        emitterWidth: 0.9,
        flickerMode: 'none',
      },
      {
        id: 'anchor_z5_alley_warm',
        zoneId: 'zone5_sundries_alley',
        position: new THREE.Vector3(7.9, 2.55, 5.6),
        color: new THREE.Color('#DFAF52'),
        baseIntensity: 8.6,
        distance: 11.0,
        decay: 1.58,
        emitterWidth: 0.6,
        flickerMode: 'subtle_ballast',
      }
    );

    const MAX_ACTIVE_POINT_LIGHTS = 6;
    for (let i = 0; i < MAX_ACTIVE_POINT_LIGHTS; i++) {
      const pl = new THREE.PointLight('#FFFFFF', 0, 12, 1.55);
      pl.castShadow = false;
      this.root.add(pl);
      this.dynamicLights.push(pl);
    }
  }

  public setHighQualityEffects(enabled: boolean): void {
    this.highQualityEffects = enabled;
    this.volumetricGroup.visible = enabled;
    this.phase1Upgrade.setHighQualityEffects(enabled);
    this.atmosphere.setEnabled(enabled);
    this.perimeterFacade.setHighQuality(enabled);
    this.livingPhenomena.setHighQuality(enabled);
    this.stormSystem.setEnabled(enabled);
    for (const h of this.wetFloorHandles) {
      h.uniforms.uPuddleStrength.value = enabled ? 1.0 : 0.45;
    }
  }

  /**
   * Phase 2 Horror Anomaly Hook: Triggered when `cleaver_chop_heard` occurs near 友誠興.
   */
  public triggerButcherCleaverAnomaly(): void {
    this.organicStock.triggerCleaverAftershock();
  }

  public update(elapsedSec: number, playerPos: THREE.Vector3, cluesFound: number): void {
    const dt = Math.min(0.05, Math.max(0.001, elapsedSec - this.lastElapsed));
    this.lastElapsed = elapsedSec;

    this.perimeterFacade.update(elapsedSec);
    this.exteriorStreet.update(elapsedSec);
    this.stormSystem.update(elapsedSec);
    this.livingPhenomena.update(dt, elapsedSec, playerPos);
    this.electricalDirector.update(dt, elapsedSec);

    // 1. Rank nearest light anchors for the 6 pooled PointLights AND the 8 Wet-Floor Puddle Reflection Emitters!
    const ranked = this.lightAnchors
      .map((anchor) => ({
        anchor,
        distSq: anchor.position.distanceToSquared(playerPos),
      }))
      .sort((a, b) => a.distSq - b.distSq);

    for (let i = 0; i < this.dynamicLights.length; i++) {
      const pl = this.dynamicLights[i];
      const item = ranked[i];
      if (!item) {
        pl.intensity = 0;
        continue;
      }
      const { anchor } = item;
      const elecMod = this.electricalDirector.getZoneModulation(anchor.zoneId);
      pl.position.copy(anchor.position);
      pl.color.copy(elecMod.overrideColor ?? anchor.color);
      pl.distance = anchor.distance;
      pl.decay = anchor.decay;

      let mult = elecMod.intensityMult;
      if (anchor.flickerMode === 'tcl_glitch') {
        const phase = elapsedSec % 24;
        if (phase > 23.65) {
          mult *= 0.80 + 0.20 * Math.sin(elapsedSec * 55);
        }
      } else if (anchor.flickerMode === 'pink_hum') {
        mult *= 0.96 + 0.04 * Math.sin(elapsedSec * 11.5);
      } else if (anchor.flickerMode === 'subtle_ballast') {
        const chId =
          anchor.zoneId === 'zone6_utility_forbidden'
            ? 'zone6_green_cage'
            : anchor.zoneId === 'zone3_roast_cooked'
            ? 'zone3_cooked_5panel'
            : 'zone5_alley_tube';
        mult *= Math.max(0.84, this.livingPhenomena.getBallastBrightness(chId));
      }

      const dist = Math.sqrt(item.distSq);
      const fade = THREE.MathUtils.clamp(1.28 - dist / 20, 0.25, 1.0);

      if (this.redEmergencyMode) {
        if (anchor.id === 'anchor_z6_exit_green') {
          pl.color.set('#19F078');
          pl.intensity = (this.lastLightOut ? 7.2 : 12.8) * fade;
        } else {
          pl.color.set('#E2202B');
          const pulse = 0.78 + 0.22 * Math.sin(elapsedSec * 2.8 + i);
          pl.intensity = (this.lastLightOut ? 1.4 : anchor.baseIntensity * 0.82) * pulse * fade;
        }
      } else {
        pl.intensity = anchor.baseIntensity * mult * fade;
      }
    }

    // 2. Sync Wet-Floor Puddle Reflection Shader Uniforms (8 nearest area emitters)
    for (const handle of this.wetFloorHandles) {
      handle.uniforms.uTime.value = elapsedSec;
      for (let e = 0; e < 8; e++) {
        const entry = ranked[e];
        const posU = handle.uniforms.uEmitterPosRadius.value[e];
        const colU = handle.uniforms.uEmitterColor.value[e];
        if (!entry) {
          colU.set(0, 0, 0, 0);
          continue;
        }
        const { anchor } = entry;
        const elecMod = this.electricalDirector.getZoneModulation(anchor.zoneId);
        const col = elecMod.overrideColor ?? anchor.color;
        posU.set(anchor.position.x, anchor.position.y, anchor.position.z, anchor.emitterWidth ?? 1.0);
        if (this.redEmergencyMode && anchor.id !== 'anchor_z6_exit_green') {
          colU.set(0.9, 0.1, 0.14, this.lastLightOut ? 0.55 : 1.45);
        } else {
          colU.set(col.r, col.g, col.b, 1.75 * Math.max(0.18, elecMod.intensityMult));
        }
      }
    }

    // 3. Animate Volumetric Light Cones, Restroom Slit Dust & 2.5D Organic Stock Sway
    if (this.highQualityEffects) {
      for (const vm of this.volumetricMaterials) {
        vm.uniforms.uTime.value = elapsedSec;
      }
      this.phase1Upgrade.update(elapsedSec);
      this.clutterEngine.update(elapsedSec);
    }
    this.organicStock.update(dt, elapsedSec, this.redEmergencyMode);

    // 4. Slow air-draft rotation on unpowered Zone 5 wall fan
    for (const fan of this.rotatingFans) {
      fan.rotation.z = elapsedSec * 0.55;
    }

    // 5. Anomaly: Extra red star appears on Official Floorplan Lightbox once player finds >= 2 clues
    if (this.mapAnomalyStarMesh) {
      this.mapAnomalyStarMesh.visible = cluesFound >= 2;
      if (this.mapAnomalyStarMesh.visible) {
        this.mapAnomalyStarMesh.position.z = 4.78 + Math.sin(elapsedSec * 0.4) * 0.06;
      }
    }

    void this.porkLampsTeal;
  }

  public setCorridorLightsDimmed(extinguishedCount: number): void {
    if (!this.litBulbInst) return;
    const dummy = new THREE.Object3D();
    this.litBulbPositions.forEach((pos, idx) => {
      const off = idx < extinguishedCount;
      dummy.position.set(pos.x, 3.32, pos.z);
      dummy.rotation.set(0, 0, 0);
      dummy.scale.setScalar(off ? 0.001 : 1.0);
      dummy.updateMatrix();
      this.litBulbInst!.setMatrixAt(idx, dummy.matrix);
    });
    this.litBulbInst.instanceMatrix.needsUpdate = true;
  }

  public setPorkLampsTeal(isTeal: boolean): void {
    this.porkLampsTeal = isTeal;
    const targetHex = isTeal ? '#2DE1C2' : '#FF4C98';
    for (const anchor of this.lightAnchors) {
      if (anchor.id === 'anchor_z4_butcher_pink' || anchor.id === 'anchor_z4_tonghing_pink') {
        anchor.color.set(targetHex);
        anchor.flickerMode = isTeal ? 'subtle_ballast' : 'pink_hum';
      }
    }
    for (const vm of this.porkVolumetricMats) {
      (vm.uniforms.uColor.value as THREE.Color).set(targetHex);
    }
  }

  public setRedEmergencyMode(active: boolean, lastLightOut = false): void {
    this.redEmergencyMode = active;
    this.lastLightOut = lastLightOut;

    // Smoothly dim baked daytime/midnight 3-Bounce GI Lightmap during crimson emergency lockdown
    const lmScale = lastLightOut ? 0.22 : active ? 0.45 : 1.0;
    for (const mat of this.lightmappedMaterials) {
      const base = (mat.userData.baseLmIntensity as number | undefined) ?? 1.18;
      mat.lightMapIntensity = base * lmScale;
    }

    if (active) {
      for (const vm of this.volumetricMaterials) {
        (vm.uniforms.uColor.value as THREE.Color).set('#D81822');
        vm.uniforms.uOpacity.value = lastLightOut ? 0.04 : 0.095;
      }
    }

    if (this.hemiLight) {
      if (lastLightOut) {
        this.hemiLight.color.set('#3A0E14');
        this.hemiLight.intensity = 0.32;
      } else if (active) {
        this.hemiLight.color.set('#7A1A26');
        this.hemiLight.intensity = 0.56;
      } else {
        this.hemiLight.color.set('#7894B8');
        this.hemiLight.intensity = 0.92;
      }
    }
    if (this.ambientLight) {
      if (lastLightOut) {
        this.ambientLight.intensity = 0.18;
      } else if (active) {
        this.ambientLight.intensity = 0.28;
      } else {
        this.ambientLight.intensity = 0.42;
      }
    }
    if (lastLightOut) {
      this.setCorridorLightsDimmed(this.litBulbPositions.length);
    }
  }

  public setBreakerRestored(restored: boolean): void {
    this.breakerRestored = restored;
    if (this.exitReaderLedMat) {
      this.exitReaderLedMat.color.set(restored ? '#19F078' : '#D92620');
    }
  }

  public isBreakerRestored(): boolean {
    return this.breakerRestored;
  }

  public getZoneAt(x: number, z: number) {
    return (
      this.mapData.microZones.find(
        (zm) => x >= zm.bounds.minX && x <= zm.bounds.maxX && z >= zm.bounds.minZ && z <= zm.bounds.maxZ
      ) ?? this.mapData.microZones[0]
    );
  }
}
