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
import { BVHCollisionWorld } from '../physics/BVHCollision';

export interface DynamicLightAnchor {
  id: string;
  zoneId: ZoneId;
  position: THREE.Vector3;
  color: THREE.Color;
  baseIntensity: number;
  distance: number;
  decay: number;
  flickerMode?: 'none' | 'subtle_ballast' | 'tcl_glitch' | 'pink_hum';
}

export class MCPFreshWorld {
  public readonly root = new THREE.Group();
  public readonly collider: BVHCollisionWorld;
  public readonly dynamicLights: THREE.PointLight[] = [];
  public readonly lightAnchors: DynamicLightAnchor[] = [];
  public readonly interactableMarkers = new Map<string, THREE.Object3D>();

  private readonly swayingHooksGroup = new THREE.Group();
  private readonly rotatingFans: THREE.Object3D[] = [];
  private readonly tclGlowLightIndex = 0;
  private breakerRestored = false;
  private exitLightMesh: THREE.Mesh | null = null;
  private mapAnomalyStarMesh: THREE.Mesh | null = null;
  private litBulbInst: THREE.InstancedMesh | null = null;
  private litBulbPositions: Array<{ x: number; z: number }> = [];
  private hemiLight: THREE.HemisphereLight | null = null;
  private porkLampsTeal = false;
  private redEmergencyMode = false;
  private lastLightOut = false;
  private scaleAnomalyTime = 0;

  private readonly mapData: MCPFreshMapData;
  private readonly textures: TextureFactory;

  constructor(mapData: MCPFreshMapData, textures: TextureFactory) {
    this.mapData = mapData;
    this.textures = textures;

    // 1. Build static BVH collider strictly from map blocks
    const { width, depth, ceilingHeight } = mapData.meta.dimensions;
    const colliderGeo = BVHCollisionWorld.buildColliderGeometryFromBlocks(
      width,
      depth,
      ceilingHeight,
      mapData.blocks
    );
    this.collider = new BVHCollisionWorld(colliderGeo, width, depth);

    // 2. Build all architectural & micro-zone layers with aggressive batching & InstancedMesh
    this.buildFloorsAndDrains();
    this.buildCeilingAndExposedPipes();
    this.buildPerimeterAndBlocks();
    this.buildSignageAndPosters();
    this.buildSixZoneSignatureProps();
    this.buildDynamicPointLightPool();

    this.root.add(this.swayingHooksGroup);
  }

  /**
   * Floors: damp checkered mosaic tile (roughness ~0.24), Zone 2 central concentric radial stone,
   * Zone 1 entrance steps & mat, and stainless steel aisle drainage grates.
   */
  private buildFloorsAndDrains(): void {
    const { width, depth } = this.mapData.meta.dimensions;
    const floorSet = this.textures.getCheckeredFloorSet();
    floorSet.map.repeat.set(width / 1.6, depth / 1.6);
    floorSet.roughnessMap?.repeat.set(width / 1.6, depth / 1.6);
    floorSet.bumpMap?.repeat.set(width / 1.6, depth / 1.6);

    const floorMat = new THREE.MeshStandardMaterial({
      map: floorSet.map,
      roughnessMap: floorSet.roughnessMap,
      bumpMap: floorSet.bumpMap,
      bumpScale: 0.015,
      roughness: 1.0, // Driven by roughnessMap (~0.24 damp sheen)
      metalness: 0.08,
    });

    const floorGeo = new THREE.PlaneGeometry(width, depth);
    floorGeo.rotateX(-Math.PI / 2);
    floorGeo.translate(width / 2, 0, depth / 2);
    const floorMesh = new THREE.Mesh(floorGeo, floorMat);
    floorMesh.receiveShadow = true;
    this.root.add(floorMesh);

    // Zone 2 Central Concentric Radial Cobblestone Medallion (Ref 02 & Ref 12)
    const radialSet = this.textures.getRadialFloorSet();
    const radialMat = new THREE.MeshStandardMaterial({
      map: radialSet.map,
      roughnessMap: radialSet.roughnessMap,
      bumpMap: radialSet.bumpMap,
      bumpScale: 0.018,
      roughness: 0.92,
      metalness: 0.1,
      transparent: true,
      depthWrite: false,
    });
    const radialGeo = new THREE.PlaneGeometry(6.6, 6.6);
    radialGeo.rotateX(-Math.PI / 2);
    const radialMesh = new THREE.Mesh(radialGeo, radialMat);
    radialMesh.position.set(18.1, 0.006, 9.5);
    radialMesh.receiveShadow = true;
    this.root.add(radialMesh);

    // Metal floor drainage grate strips along main wet-market aisles (1 merged draw call)
    const drainTex = this.textures.getDrainGrateTexture();
    drainTex.repeat.set(14, 1);
    const drainMat = new THREE.MeshStandardMaterial({
      map: drainTex,
      roughness: 0.36,
      metalness: 0.78,
    });
    const drainGeos: THREE.BufferGeometry[] = [];
    const addDrain = (x: number, z: number, len: number, alongZ: boolean) => {
      const g = new THREE.PlaneGeometry(alongZ ? 0.24 : len, alongZ ? len : 0.24);
      g.rotateX(-Math.PI / 2);
      drainGeos.push(prepareForMerge(g, new THREE.Vector3(x, 0.008, z)));
      g.dispose();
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
      const drainMesh = new THREE.Mesh(mergedDrains, drainMat);
      this.root.add(drainMesh);
    }

    // Zone 1 Entrance charcoal dust mat & 3 polished mall steps (visual threshold)
    const matGeos: THREE.BufferGeometry[] = [];
    const mGeo = new THREE.BoxGeometry(2.6, 0.02, 4.2);
    matGeos.push(prepareForMerge(mGeo, new THREE.Vector3(31.2, 0.01, 5.0)));
    mGeo.dispose();
    const entranceMat = new THREE.Mesh(
      mergeAndDispose(matGeos)!,
      new THREE.MeshStandardMaterial({ color: '#1A1C1F', roughness: 0.92, metalness: 0.05 })
    );
    this.root.add(entranceMat);
  }

  /**
   * Matte black industrial exposed ceiling + InstancedMesh galvanized pipes/ducts +
   * InstancedMesh industrial bell pendant lamps (only 28% dimly lit for 01:44 AM feel).
   */
  private buildCeilingAndExposedPipes(): void {
    const { width, depth, ceilingHeight } = this.mapData.meta.dimensions;

    // Matte black industrial ceiling slab
    const ceilGeo = new THREE.PlaneGeometry(width, depth);
    ceilGeo.rotateX(Math.PI / 2);
    ceilGeo.translate(width / 2, ceilingHeight, depth / 2);
    const ceilMat = new THREE.MeshStandardMaterial({
      color: '#0D0F12',
      roughness: 0.92,
      metalness: 0.15,
    });
    this.root.add(new THREE.Mesh(ceilGeo, ceilMat));

    // Exposed galvanized pipes, cable trays (ELV/TEL), and ventilation ducts via InstancedMesh
    const pipeMat = new THREE.MeshStandardMaterial({
      color: '#464C54',
      roughness: 0.45,
      metalness: 0.72,
    });
    const dummy = new THREE.Object3D();

    // Long E-W & N-S ducts/trays
    const ductSpecs: Array<{ x: number; y: number; z: number; sx: number; sy: number; sz: number }> = [];
    for (let z = 2.8; z <= 22.0; z += 3.2) {
      ductSpecs.push({ x: width / 2, y: 3.84, z, sx: width - 0.6, sy: 0.16, sz: 0.28 });
      ductSpecs.push({ x: width / 2, y: 3.74, z: z + 0.45, sx: width - 0.6, sy: 0.07, sz: 0.07 });
    }
    for (let x = 2.8; x <= 34.0; x += 4.6) {
      ductSpecs.push({ x, y: 3.68, z: depth / 2, sx: 0.22, sy: 0.14, sz: depth - 0.6 });
    }
    const ductGeo = new THREE.BoxGeometry(1, 1, 1);
    const ductInst = new THREE.InstancedMesh(ductGeo, pipeMat, ductSpecs.length);
    ductSpecs.forEach((d, i) => {
      dummy.position.set(d.x, d.y, d.z);
      dummy.rotation.set(0, 0, 0);
      dummy.scale.set(d.sx, d.sy, d.sz);
      dummy.updateMatrix();
      ductInst.setMatrixAt(i, dummy.matrix);
    });
    ductInst.instanceMatrix.needsUpdate = true;
    this.root.add(ductInst);

    // Industrial matte-black bell pendant lamps along corridors (InstancedMesh)
    // Strictly only ~28% lit dimly cool-white; 72% dark unlit!
    const lampPositions: Array<{ x: number; z: number; lit: boolean; warm?: boolean }> = [
      // Zone 1 entrance corridor
      { x: 30.0, z: 5.0, lit: true },
      { x: 24.0, z: 3.1, lit: false },
      { x: 24.0, z: 9.2, lit: true },
      // Zone 2 central corridors
      { x: 18.1, z: 3.1, lit: false },
      { x: 18.1, z: 6.4, lit: false },
      { x: 18.1, z: 12.6, lit: true },
      { x: 18.1, z: 16.0, lit: false },
      { x: 12.6, z: 3.1, lit: false },
      { x: 12.6, z: 9.2, lit: true },
      { x: 12.6, z: 13.0, lit: false },
      // Zone 3 roast arcade
      { x: 24.0, z: 13.2, lit: false },
      { x: 24.0, z: 16.2, lit: true, warm: true },
      { x: 30.7, z: 12.6, lit: true, warm: true },
      { x: 30.7, z: 16.2, lit: false },
      { x: 30.7, z: 20.0, lit: false },
      // Zone 4 butcher
      { x: 7.9, z: 9.2, lit: false },
      { x: 7.9, z: 13.0, lit: false },
      { x: 2.7, z: 9.2, lit: false },
      { x: 2.7, z: 13.5, lit: true },
      // Zone 5 narrow sundries
      { x: 7.9, z: 3.1, lit: false },
      { x: 7.9, z: 6.0, lit: false },
      { x: 2.7, z: 3.1, lit: false },
      { x: 2.7, z: 6.2, lit: false },
      // Zone 6 forbidden utility corridor
      { x: 2.7, z: 18.0, lit: false },
      { x: 2.7, z: 20.5, lit: false },
      { x: 7.5, z: 20.4, lit: false },
      { x: 12.6, z: 18.2, lit: false },
      { x: 15.5, z: 20.4, lit: true },
      { x: 21.2, z: 20.4, lit: false },
    ];

    const shadeGeo = new THREE.ConeGeometry(0.26, 0.24, 12, 1, true);
    const shadeMat = new THREE.MeshStandardMaterial({
      color: '#17191D',
      roughness: 0.65,
      metalness: 0.45,
      side: THREE.DoubleSide,
    });
    const rodGeo = new THREE.CylinderGeometry(0.012, 0.012, 0.52, 6);
    const shadeInst = new THREE.InstancedMesh(shadeGeo, shadeMat, lampPositions.length);
    const rodInst = new THREE.InstancedMesh(rodGeo, pipeMat, lampPositions.length);

    const litList = lampPositions.filter((l) => l.lit);
    const unlitList = lampPositions.filter((l) => !l.lit);

    const bulbGeo = new THREE.SphereGeometry(0.085, 8, 6);
    const litBulbMat = new THREE.MeshStandardMaterial({
      color: '#DCE8F5',
      emissive: '#B8D4F0',
      emissiveIntensity: 1.5,
      roughness: 0.2,
    });
    const unlitBulbMat = new THREE.MeshStandardMaterial({
      color: '#2A2D32',
      roughness: 0.5,
    });

    const litBulbInst = new THREE.InstancedMesh(bulbGeo, litBulbMat, litList.length);
    const unlitBulbInst = new THREE.InstancedMesh(bulbGeo, unlitBulbMat, unlitList.length);
    this.litBulbInst = litBulbInst;
    this.litBulbPositions = litList.map((l) => ({ x: l.x, z: l.z }));

    let li = 0;
    let ui = 0;
    lampPositions.forEach((lp, idx) => {
      dummy.position.set(lp.x, 3.42, lp.z);
      dummy.rotation.set(0, 0, 0);
      dummy.scale.set(1, 1, 1);
      dummy.updateMatrix();
      shadeInst.setMatrixAt(idx, dummy.matrix);

      dummy.position.set(lp.x, 3.74, lp.z);
      dummy.updateMatrix();
      rodInst.setMatrixAt(idx, dummy.matrix);

      dummy.position.set(lp.x, 3.33, lp.z);
      dummy.updateMatrix();
      if (lp.lit) {
        litBulbInst.setMatrixAt(li++, dummy.matrix);
      } else {
        unlitBulbInst.setMatrixAt(ui++, dummy.matrix);
      }
    });

    shadeInst.instanceMatrix.needsUpdate = true;
    rodInst.instanceMatrix.needsUpdate = true;
    litBulbInst.instanceMatrix.needsUpdate = true;
    unlitBulbInst.instanceMatrix.needsUpdate = true;
    this.root.add(shadeInst, rodInst, litBulbInst, unlitBulbInst);
  }

  /**
   * Builds all outer perimeter walls, 29 stall/room blocks, 4-color corrugated steel bulkheads,
   * mosaic pillars, Chinese red lattice counters, oak freezers, roller shutters, and glass showcases
   * merged into minimal shared-material Draw Calls.
   */
  private buildPerimeterAndBlocks(): void {
    const { width, depth, ceilingHeight } = this.mapData.meta.dimensions;

    const charcoalGeos: THREE.BufferGeometry[] = [];
    const corrugatedGeos: THREE.BufferGeometry[] = [];
    const mosaicGeos: THREE.BufferGeometry[] = [];
    const retroTileGeos: THREE.BufferGeometry[] = [];
    const redLatticeGeos: THREE.BufferGeometry[] = [];
    const subwayGeos: THREE.BufferGeometry[] = [];
    const oakGeos: THREE.BufferGeometry[] = [];
    const shutterGeos: THREE.BufferGeometry[] = [];
    const glassGeos: THREE.BufferGeometry[] = [];
    const steelDoorGeos: THREE.BufferGeometry[] = [];
    const grassGeos: THREE.BufferGeometry[] = [];

    const corrAtlas = this.textures.getCorrugatedAtlas();
    const fourPalette = ['#810C03', '#4B7505', '#C85A17', '#152549'];

    // Outer perimeter matte-dark industrial concrete/charcoal walls
    const addPerimeterWall = (x: number, z: number, w: number, d: number) => {
      const g = createWorldTiledBox(w, ceilingHeight, d, 2.0);
      charcoalGeos.push(prepareForMerge(g, new THREE.Vector3(x, ceilingHeight / 2, z)));
      g.dispose();
    };
    addPerimeterWall(width / 2, -0.15, width + 0.6, 0.3);
    addPerimeterWall(width / 2, depth + 0.15, width + 0.6, 0.3);
    addPerimeterWall(-0.15, depth / 2, 0.3, depth);
    addPerimeterWall(width + 0.15, depth / 2, 0.3, depth);

    const addCorrugatedBand = (
      b: { minX: number; maxX: number; minZ: number; maxZ: number },
      yCenter: number,
      bandH: number,
      seedIdx: number
    ) => {
      const bw = b.maxX - b.minX;
      const bd = b.maxZ - b.minZ;
      const segLen = 1.45;

      // North & South faces
      const countX = Math.max(1, Math.round(bw / segLen));
      const sw = bw / countX;
      for (let i = 0; i < countX; i++) {
        const colKey = fourPalette[(seedIdx + i) % fourPalette.length];
        const uvRect = corrAtlas.uvByColor[colKey];
        const cx = b.minX + (i + 0.5) * sw;
        for (const [zPos, rotY] of [
          [b.minZ - 0.025, Math.PI],
          [b.maxZ + 0.025, 0],
        ] as const) {
          const p = new THREE.PlaneGeometry(sw - 0.04, bandH);
          remapUV(p, uvRect);
          corrugatedGeos.push(prepareForMerge(p, new THREE.Vector3(cx, yCenter, zPos), rotY));
          p.dispose();
        }
      }

      // West & East faces
      const countZ = Math.max(1, Math.round(bd / segLen));
      const sd = bd / countZ;
      for (let i = 0; i < countZ; i++) {
        const colKey = fourPalette[(seedIdx + i + 2) % fourPalette.length];
        const uvRect = corrAtlas.uvByColor[colKey];
        const cz = b.minZ + (i + 0.5) * sd;
        for (const [xPos, rotY] of [
          [b.minX - 0.025, -Math.PI / 2],
          [b.maxX + 0.025, Math.PI / 2],
        ] as const) {
          const p = new THREE.PlaneGeometry(sd - 0.04, bandH);
          remapUV(p, uvRect);
          corrugatedGeos.push(prepareForMerge(p, new THREE.Vector3(xPos, yCenter, cz), rotY));
          p.dispose();
        }
      }
    };

    this.mapData.blocks.forEach((blk, blockIdx) => {
      const b = blk.bounds;
      const bw = b.maxX - b.minX;
      const bd = b.maxZ - b.minZ;
      const cx = (b.minX + b.maxX) * 0.5;
      const cz = (b.minZ + b.maxZ) * 0.5;

      // 1. Zone 1 Iconic 3D Staggered Grey-White Retro Patterned Tile Pillar
      if (blk.tileStyle === 'retro_3d_patterned_tile') {
        const core = createWorldTiledBox(bw, b.height, bd, 1.1);
        retroTileGeos.push(prepareForMerge(core, new THREE.Vector3(cx, b.height / 2, cz)));
        core.dispose();

        // Protruding 3D staggered architectural tile blocks along front edge (Ref 03)
        for (let row = 0; row < 5; row++) {
          const protrusion = row % 2 === 0 ? 0.16 : 0.09;
          const cube = createWorldTiledBox(0.55, 0.55, protrusion * 2, 0.65);
          retroTileGeos.push(
            prepareForMerge(
              cube,
              new THREE.Vector3(b.minX - protrusion * 0.4, 0.45 + row * 0.68, cz - 0.55 + (row % 2) * 0.9)
            )
          );
          cube.dispose();
        }
        return;
      }

      // 2. Zone 1 Lifting Platform 76 (Stainless Base + Glass Enclosure)
      if (blk.kind === 'lift_platform') {
        const base = createWorldTiledBox(bw, 1.05, bd, 1.2);
        steelDoorGeos.push(prepareForMerge(base, new THREE.Vector3(cx, 0.525, cz)));
        base.dispose();

        const glass = new THREE.BoxGeometry(bw - 0.08, 1.35, bd - 0.08);
        glassGeos.push(prepareForMerge(glass, new THREE.Vector3(cx, 1.72, cz)));
        glass.dispose();
        return;
      }

      // 3. Floorplan Lightbox Kiosk Pillar
      if (blk.specialFixture === 'official_floorplan_lightbox') {
        const kiosk = createWorldTiledBox(bw, b.height, bd, 1.2);
        charcoalGeos.push(prepareForMerge(kiosk, new THREE.Vector3(cx, b.height / 2, cz)));
        kiosk.dispose();
        return;
      }

      // 4. Zone 6 Utility Rooms (Heavy Double Grey Steel Doors + Yellow Slit Doorway)
      if (blk.tileStyle === 'grey_steel_doors_and_yellow_slit') {
        const room = createWorldTiledBox(bw, b.height, bd, 1.5);
        charcoalGeos.push(prepareForMerge(room, new THREE.Vector3(cx, b.height / 2, cz)));
        room.dispose();

        // Prominent double grey steel doors on facing side
        const doorW = 1.65;
        const doorH = 2.25;
        const doorD = 0.08;
        if (blk.signFace === 'west') {
          const dGeo = createWorldTiledBox(doorD, doorH, doorW, 1.2);
          steelDoorGeos.push(prepareForMerge(dGeo, new THREE.Vector3(b.minX - 0.03, doorH / 2, cz)));
          dGeo.dispose();
        } else {
          const dGeo = createWorldTiledBox(doorW, doorH, doorD, 1.2);
          steelDoorGeos.push(prepareForMerge(dGeo, new THREE.Vector3(cx, doorH / 2, b.minZ - 0.03)));
          dGeo.dispose();
        }
        return;
      }

      // 5. Shuttered Stalls (Closed or Half-Dropped Metal Roller Shutters)
      if (blk.hasRollerShutter && (blk.shutterDropRatio ?? 1.0) >= 0.85) {
        // Upper dark bulkhead fascia + 4-color corrugated band
        const headerH = 0.95;
        const header = createWorldTiledBox(bw, headerH, bd, 1.5);
        charcoalGeos.push(prepareForMerge(header, new THREE.Vector3(cx, b.height - headerH / 2, cz)));
        header.dispose();

        addCorrugatedBand(b, b.height - 0.24, 0.44, blockIdx);

        // Full corrugated roller shutter body
        const shutH = b.height - headerH;
        const shutter = createWorldTiledBox(bw - 0.04, shutH, bd - 0.04, 1.1);
        shutterGeos.push(prepareForMerge(shutter, new THREE.Vector3(cx, shutH / 2, cz)));
        shutter.dispose();
        return;
      }

      // 6. Standard Open/Half-Open Market Island & Perimeter Stalls (Zones 2, 3, 4, 5)
      // Upper charcoal sign bulkhead (y = 2.45 .. height) + 4-color corrugated top strip!
      const headerBottom = 2.42;
      const headerH = b.height - headerBottom;
      const header = createWorldTiledBox(bw, headerH, bd, 1.5);
      charcoalGeos.push(prepareForMerge(header, new THREE.Vector3(cx, headerBottom + headerH / 2, cz)));
      header.dispose();
      addCorrugatedBand(b, b.height - 0.24, 0.46, blockIdx);

      // Corner structural pillars (Mosaic in Zones 2/4/5, Charcoal elsewhere)
      const pSize = 0.34;
      const corners = [
        [b.minX + pSize / 2, b.minZ + pSize / 2],
        [b.maxX - pSize / 2, b.minZ + pSize / 2],
        [b.minX + pSize / 2, b.maxZ - pSize / 2],
        [b.maxX - pSize / 2, b.maxZ - pSize / 2],
      ];
      const useMosaicPillar =
        blk.tileStyle.includes('mosaic') || blk.zoneId === 'zone5_sundries_alley' || blk.zoneId === 'zone4_butcher_pink';
      for (const [px, pz] of corners) {
        const pGeo = createWorldTiledBox(pSize, headerBottom, pSize, 0.75);
        const prepared = prepareForMerge(pGeo, new THREE.Vector3(px, headerBottom / 2, pz));
        if (useMosaicPillar) mosaicGeos.push(prepared);
        else charcoalGeos.push(prepared);
        pGeo.dispose();
      }

      // Lower Stall Counter Base (y = 0 .. 0.96) themed by micro-zone & real shop material!
      const counterH = 0.96;
      const cGeo = createWorldTiledBox(bw - 0.08, counterH, bd - 0.08, 0.9);
      const cMerged = prepareForMerge(cGeo, new THREE.Vector3(cx, counterH / 2, cz));
      if (blk.tileStyle === 'chinese_red_lattice') {
        redLatticeGeos.push(cMerged);
      } else if (blk.specialFixture === 'oak_freezer_metal_latches_sauce_shelf') {
        oakGeos.push(cMerged);
      } else if (blk.specialFixture === 'faux_grass_meat_counter_5x_cctv_handwritten_veg') {
        grassGeos.push(cMerged);
      } else if (blk.tileStyle === 'white_subway_and_yellow_mosaic') {
        mosaicGeos.push(cMerged);
        // White subway tile back kitchen wall inside M102
        const backWall = createWorldTiledBox(0.2, headerBottom - counterH, bd - 0.2, 0.9);
        subwayGeos.push(
          prepareForMerge(backWall, new THREE.Vector3(b.maxX - 0.16, counterH + (headerBottom - counterH) / 2, cz))
        );
        backWall.dispose();
      } else {
        mosaicGeos.push(cMerged);
      }
      cGeo.dispose();

      // Inner dark stall core shelf/partition (leaves authentic open display depth around counter perimeter)
      const coreW = Math.max(0.4, bw - 0.9);
      const coreD = Math.max(0.4, bd - 0.9);
      const coreGeo = createWorldTiledBox(coreW, headerBottom - counterH, coreD, 1.5);
      charcoalGeos.push(
        prepareForMerge(coreGeo, new THREE.Vector3(cx, counterH + (headerBottom - counterH) / 2, cz))
      );
      coreGeo.dispose();

      // Half-dropped roller shutter in Zone 5 (Ref 02/18 midnight closed-down mood)
      if (blk.hasRollerShutter && (blk.shutterDropRatio ?? 0) < 0.85) {
        const dropH = (headerBottom - 0.4) * (blk.shutterDropRatio ?? 0.55);
        const sGeo = createWorldTiledBox(bw - 0.06, dropH, bd - 0.06, 1.0);
        shutterGeos.push(prepareForMerge(sGeo, new THREE.Vector3(cx, headerBottom - dropH / 2, cz)));
        sGeo.dispose();
      }

      // Transparent glass showcase / high reflective partition (Zones 2, 3, 4)
      if (blk.hasGlassPartition) {
        const glassH = 1.25;
        const gBox = new THREE.BoxGeometry(bw - 0.14, glassH, bd - 0.14);
        glassGeos.push(prepareForMerge(gBox, new THREE.Vector3(cx, counterH + glassH / 2, cz)));
        gBox.dispose();
      }
    });

    // Helper to add a merged mesh cleanly
    const addMerged = (geos: THREE.BufferGeometry[], mat: THREE.Material) => {
      const merged = mergeAndDispose(geos);
      if (merged) {
        const mesh = new THREE.Mesh(merged, mat);
        mesh.castShadow = false;
        mesh.receiveShadow = true;
        this.root.add(mesh);
      }
    };

    addMerged(
      charcoalGeos,
      new THREE.MeshStandardMaterial({ color: '#1B1D21', roughness: 0.82, metalness: 0.25 })
    );
    addMerged(
      corrugatedGeos,
      new THREE.MeshStandardMaterial({
        map: corrAtlas.map,
        bumpMap: corrAtlas.bumpMap,
        bumpScale: 0.04,
        roughness: 0.52,
        metalness: 0.45,
      })
    );

    const mosaicSet = this.textures.getMosaicTileSet();
    addMerged(
      mosaicGeos,
      new THREE.MeshStandardMaterial({
        map: mosaicSet.map,
        bumpMap: mosaicSet.bumpMap,
        bumpScale: 0.015,
        roughness: 0.42,
        metalness: 0.05,
      })
    );

    const retroSet = this.textures.getRetroPatternTileSet();
    addMerged(
      retroTileGeos,
      new THREE.MeshStandardMaterial({
        map: retroSet.map,
        bumpMap: retroSet.bumpMap,
        bumpScale: 0.025,
        roughness: 0.6,
        metalness: 0.05,
      })
    );

    const redLatticeSet = this.textures.getChineseRedLatticeSet();
    addMerged(
      redLatticeGeos,
      new THREE.MeshStandardMaterial({
        map: redLatticeSet.map,
        bumpMap: redLatticeSet.bumpMap,
        bumpScale: 0.02,
        roughness: 0.55,
        metalness: 0.1,
      })
    );

    addMerged(
      subwayGeos,
      new THREE.MeshStandardMaterial({
        map: this.textures.getSubwayTileTexture(),
        roughness: 0.28,
        metalness: 0.05,
      })
    );

    addMerged(
      oakGeos,
      new THREE.MeshStandardMaterial({
        map: this.textures.getOakFreezerTexture(),
        roughness: 0.62,
        metalness: 0.15,
      })
    );

    const shutterSet = this.textures.getRollerShutterSet();
    addMerged(
      shutterGeos,
      new THREE.MeshStandardMaterial({
        map: shutterSet.map,
        bumpMap: shutterSet.bumpMap,
        bumpScale: 0.035,
        roughness: 0.46,
        metalness: 0.65,
      })
    );

    addMerged(
      steelDoorGeos,
      new THREE.MeshStandardMaterial({ color: '#6E6B66', roughness: 0.5, metalness: 0.62 })
    );

    addMerged(
      grassGeos,
      new THREE.MeshStandardMaterial({ color: '#3E591A', roughness: 0.95, metalness: 0.0 })
    );

    addMerged(
      glassGeos,
      new THREE.MeshPhysicalMaterial({
        color: '#C8DCE6',
        roughness: 0.12,
        metalness: 0.1,
        transparent: true,
        opacity: 0.26,
        depthWrite: false,
      })
    );
  }

  /**
   * Builds ALL Traditional Chinese glowing shop signs (1 Draw Call) and ALL posters, price tags,
   * 3-screen TCL blue TVs, entrance 3-screens, illustrated ceiling panels & Floorplan Lightbox (1 Draw Call)!
   */
  private buildSignageAndPosters(): void {
    const signAtlas = this.textures.getSignageAtlas();
    const posterAtlas = this.textures.getPosterAtlas();

    const signGeos: THREE.BufferGeometry[] = [];
    const posterGeos: THREE.BufferGeometry[] = [];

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

      if (face === 'south') {
        addPanel(signGeos, uv, Math.min(2.3, bw - 0.2), signH, new THREE.Vector3(cx, yOffset, b.maxZ + 0.045), 0);
      } else if (face === 'north') {
        addPanel(signGeos, uv, Math.min(2.3, bw - 0.2), signH, new THREE.Vector3(cx, yOffset, b.minZ - 0.045), Math.PI);
      } else if (face === 'east') {
        addPanel(signGeos, uv, Math.min(2.3, bd - 0.2), signH, new THREE.Vector3(b.maxX + 0.045, yOffset, cz), Math.PI / 2);
      } else {
        addPanel(signGeos, uv, Math.min(2.3, bd - 0.2), signH, new THREE.Vector3(b.minX - 0.045, yOffset, cz), -Math.PI / 2);
      }
    };

    // Place primary & secondary signs on every map block
    for (const blk of this.mapData.blocks) {
      if (signAtlas.uvMap[blk.signName]) {
        placeSignOnFace(blk.signName, blk, blk.signFace);
        // Also mirror key corner island signs onto adjacent aisle face for 360° sightlines
        if (blk.kind === 'island_stall') {
          const adjFace: CardinalFace =
            blk.signFace === 'east' ? 'north' : blk.signFace === 'west' ? 'south' : 'east';
          const secKey = blk.secondarySign && signAtlas.uvMap[blk.secondarySign] ? blk.secondarySign : blk.signName;
          placeSignOnFace(secKey, blk, adjFace);
        }
      }
    }

    // Explicit high-visibility Zone 3 汕頭獅頭鵝 sign facing central corridor + Zone 6 Emergency Exit lightbox
    addPanel(
      signGeos,
      signAtlas.uvMap['汕頭獅頭鵝'],
      2.2,
      0.48,
      new THREE.Vector3(27.3, 2.72, 10.55),
      Math.PI
    );
    addPanel(
      signGeos,
      signAtlas.uvMap['緊急出口'],
      1.35,
      0.38,
      new THREE.Vector3(0.08, 2.75, 21.8),
      Math.PI / 2
    );
    // Secondary green exit box above Zone 6 double grey steel doors (Ref 11)
    addPanel(
      signGeos,
      signAtlas.uvMap['緊急出口'],
      0.85,
      0.26,
      new THREE.Vector3(13.52, 2.65, 18.3),
      -Math.PI / 2
    );

    // === POSTERS, TV SCREENS, PRICE TAGS & FLOORPLAN ===

    // Zone 1: Backlit Official Floorplan Lightbox (★ 閣下在此) facing entrance spawn
    addPanel(
      posterGeos,
      posterAtlas.uvMap['floorplan_lightbox'],
      1.35,
      1.05,
      new THREE.Vector3(27.64, 1.48, 5.0),
      Math.PI / 2
    );
    // Zone 1: Lifting Platform 76 notice & Glass Door Caution
    addPanel(
      posterGeos,
      posterAtlas.uvMap['glass_door_caution'],
      0.82,
      0.72,
      new THREE.Vector3(32.36, 1.38, 7.9),
      -Math.PI / 2
    );
    addPanel(
      posterGeos,
      posterAtlas.uvMap['glass_door_caution'],
      0.78,
      0.68,
      new THREE.Vector3(1.85, 1.42, 18.1),
      Math.PI / 2
    );
    // Zone 1: Entrance Overhead 3-Screen Array (Left: 復興粥粉麵專家, Mid: Black, Right: Android 01:44)
    addPanel(
      posterGeos,
      posterAtlas.uvMap['entrance_screen_left'],
      1.35,
      0.78,
      new THREE.Vector3(29.0, 3.15, 3.55),
      Math.PI / 2
    );
    addPanel(
      posterGeos,
      posterAtlas.uvMap['entrance_screen_android'],
      1.35,
      0.78,
      new THREE.Vector3(29.0, 3.15, 6.45),
      Math.PI / 2
    );

    // Zone 2: HERO LANDMARK — Tri-Screen Blue TCL TV Array hanging across central radial hub!
    const tclCenter = new THREE.Vector3(18.1, 3.18, 9.5);
    const tclKeys = ['tcl_screen_1', 'tcl_screen_2', 'tcl_screen_3'];
    tclKeys.forEach((k, i) => {
      const offset = (i - 1) * 1.56;
      const angle = 0.28 + (i - 1) * -0.08;
      // Front face (facing East/South-East) + Back face (visible from West/North-West)
      addPanel(
        posterGeos,
        posterAtlas.uvMap[k],
        1.48,
        0.86,
        new THREE.Vector3(tclCenter.x + offset * Math.cos(0.28), tclCenter.y, tclCenter.z - offset * Math.sin(0.28)),
        angle
      );
      addPanel(
        posterGeos,
        posterAtlas.uvMap[k],
        1.48,
        0.86,
        new THREE.Vector3(
          tclCenter.x + offset * Math.cos(0.28) - 0.06,
          tclCenter.y,
          tclCenter.z - offset * Math.sin(0.28) - 0.06
        ),
        angle + Math.PI
      );
    });

    // Zone 2: Vintage Monochrome Illustrated Ceiling Panels (Ref 05, 10, 12, 18)
    for (let z = 3.2; z <= 14.0; z += 2.2) {
      addPanel(
        posterGeos,
        posterAtlas.uvMap['illustrated_ceiling'],
        1.8,
        1.9,
        new THREE.Vector3(23.8, 3.74, z),
        0,
        Math.PI / 2
      );
    }

    // Zone 2: Herbs poster on 以琳 pillar & $1 stickers on 順發蔬菜
    addPanel(posterGeos, posterAtlas.uvMap['herbs_and_promo'], 0.72, 0.92, new THREE.Vector3(19.74, 1.55, 12.15), -Math.PI / 2);
    addPanel(posterGeos, posterAtlas.uvMap['plastic_bag_1dollar'], 0.36, 0.32, new THREE.Vector3(16.65, 1.38, 5.6), Math.PI / 2);

    // Zone 3: Thai Fu M102 5-Panel Backlit Menu + Roast Meat Red/Yellow Price Cards (汕頭獅頭鵝 / 燒鵝)
    addPanel(
      posterGeos,
      posterAtlas.uvMap['taifu_menu_5panel'],
      3.8,
      0.74,
      new THREE.Vector3(31.94, 2.38, 13.5),
      -Math.PI / 2
    );
    addPanel(
      posterGeos,
      posterAtlas.uvMap['roast_prices'],
      1.15,
      0.85,
      new THREE.Vector3(25.14, 1.85, 12.8),
      -Math.PI / 2
    );
    addPanel(
      posterGeos,
      posterAtlas.uvMap['roast_prices'],
      1.05,
      0.78,
      new THREE.Vector3(27.3, 1.88, 10.54),
      Math.PI
    );

    // Zone 4: Butcher Posters — FRESH MEAT FOR SALE 新鮮肉出售, 本店有黑毛豬出售, 如需膠袋 每個$1, Scale LED!
    addPanel(
      posterGeos,
      posterAtlas.uvMap['butcher_fresh_meat'],
      0.92,
      1.02,
      new THREE.Vector3(11.65, 1.72, 13.7),
      Math.PI / 2
    );
    addPanel(
      posterGeos,
      posterAtlas.uvMap['plastic_bag_1dollar'],
      0.34,
      0.3,
      new THREE.Vector3(11.65, 1.24, 14.35),
      Math.PI / 2
    );
    addPanel(
      posterGeos,
      posterAtlas.uvMap['scale_led'],
      0.36,
      0.24,
      new THREE.Vector3(11.72, 1.24, 12.75),
      Math.PI / 2
    );
    addPanel(
      posterGeos,
      posterAtlas.uvMap['herbs_and_promo'],
      0.68,
      0.88,
      new THREE.Vector3(7.05, 1.6, 13.8),
      Math.PI / 2
    );

    // Zone 5: $1 plastic bag stickers in 日豐豆品 & sundries alley
    addPanel(
      posterGeos,
      posterAtlas.uvMap['plastic_bag_1dollar'],
      0.32,
      0.28,
      new THREE.Vector3(7.05, 1.25, 5.9),
      Math.PI / 2
    );
    addPanel(
      posterGeos,
      posterAtlas.uvMap['plastic_bag_1dollar'],
      0.32,
      0.28,
      new THREE.Vector3(8.75, 1.35, 5.8),
      -Math.PI / 2
    );

    const mergedSigns = mergeAndDispose(signGeos);
    if (mergedSigns) {
      const signMat = new THREE.MeshStandardMaterial({
        map: signAtlas.map,
        emissiveMap: signAtlas.emissiveMap,
        emissive: new THREE.Color('#FFFFFF'),
        emissiveIntensity: 1.35,
        roughness: 0.4,
        metalness: 0.1,
      });
      this.root.add(new THREE.Mesh(mergedSigns, signMat));
    }

    const mergedPosters = mergeAndDispose(posterGeos);
    if (mergedPosters) {
      const posterMat = new THREE.MeshStandardMaterial({
        map: posterAtlas.map,
        emissiveMap: posterAtlas.emissiveMap,
        emissive: new THREE.Color('#FFFFFF'),
        emissiveIntensity: 1.25,
        roughness: 0.35,
        metalness: 0.08,
      });
      this.root.add(new THREE.Mesh(mergedPosters, posterMat));
    }

    // Dynamic second red star on Official Floorplan Lightbox (hidden initially, appears at >=2 clues!)
    const starGeo = new THREE.CircleGeometry(0.055, 8);
    const starMat = new THREE.MeshBasicMaterial({ color: '#FF1A28' });
    this.mapAnomalyStarMesh = new THREE.Mesh(starGeo, starMat);
    this.mapAnomalyStarMesh.position.set(27.66, 1.36, 4.78);
    this.mapAnomalyStarMesh.rotation.y = Math.PI / 2;
    this.mapAnomalyStarMesh.visible = false;
    this.root.add(this.mapAnomalyStarMesh);
  }

  /**
   * Builds all 6 Micro-Zones' signature 3D props using InstancedMesh and shared materials
   * to keep rich HK market clutter strictly under the Draw Call budget!
   */
  private buildSixZoneSignatureProps(): void {
    const dummy = new THREE.Object3D();
    const steelMat = new THREE.MeshStandardMaterial({ color: '#B4BCC4', roughness: 0.28, metalness: 0.88 });
    const darkMetalMat = new THREE.MeshStandardMaterial({ color: '#262A30', roughness: 0.55, metalness: 0.72 });

    // -----------------------------------------------------------------
    // ZONE 1: Stainless Handrails, Lift 76 Vertical Blue LED, Parked Trolleys, Dead Mid Screen
    // -----------------------------------------------------------------
    const railGeos: THREE.BufferGeometry[] = [];
    const addRail = (x: number, y: number, z: number, len: number, alongZ: boolean) => {
      const g = new THREE.CylinderGeometry(0.025, 0.025, len, 8);
      if (alongZ) g.rotateX(Math.PI / 2);
      else g.rotateZ(Math.PI / 2);
      railGeos.push(prepareForMerge(g, new THREE.Vector3(x, y, z)));
      g.dispose();
    };
    // Entrance double handrails
    addRail(33.0, 0.95, 3.9, 2.4, false);
    addRail(33.0, 0.68, 3.9, 2.4, false);
    addRail(33.0, 0.95, 6.1, 2.4, false);
    addRail(33.0, 0.68, 6.1, 2.4, false);
    // Vertical posts
    for (const px of [31.9, 34.1]) {
      for (const pz of [3.9, 6.1]) {
        const post = new THREE.CylinderGeometry(0.025, 0.025, 0.98, 8);
        railGeos.push(prepareForMerge(post, new THREE.Vector3(px, 0.49, pz)));
        post.dispose();
      }
    }
    // Zone 3 & Zone 4 stainless hanging meat/roast rails inside showcases
    addRail(32.15, 2.02, 13.5, 3.2, true); // M102 Thai Fu chicken rail
    addRail(25.35, 2.02, 12.8, 3.4, true); // Chao Hing roast goose rail
    addRail(11.45, 2.04, 12.8, 3.2, true); // You Shing Hing pork rail
    addRail(6.85, 2.04, 12.8, 3.0, true); // Tong Hing pork rail

    const mergedRails = mergeAndDispose(railGeos);
    if (mergedRails) this.root.add(new THREE.Mesh(mergedRails, steelMat));

    // Lift 76 Vertical Blue LED Strip + Dead Middle Entrance Screen Frame
    const blueLedMat = new THREE.MeshBasicMaterial({ color: '#2466FF' });
    const ledStrip = new THREE.Mesh(new THREE.BoxGeometry(0.04, 1.35, 0.06), blueLedMat);
    ledStrip.position.set(32.35, 1.45, 6.65);
    this.root.add(ledStrip);

    const deadMidScreen = new THREE.Mesh(new THREE.BoxGeometry(0.08, 0.78, 1.35), darkMetalMat);
    deadMidScreen.position.set(29.0, 3.15, 5.0);
    this.root.add(deadMidScreen);

    // Parked shopping trolleys inside Lift 76 glass enclosure (InstancedMesh wire baskets)
    const trolleyGeo = new THREE.BoxGeometry(0.55, 0.52, 0.72);
    const trolleyMat = new THREE.MeshStandardMaterial({
      color: '#88929C',
      roughness: 0.4,
      metalness: 0.78,
      wireframe: true,
    });
    const trolleyInst = new THREE.InstancedMesh(trolleyGeo, trolleyMat, 4);
    for (let i = 0; i < 4; i++) {
      dummy.position.set(33.4 + i * 0.45, 0.62, 7.9);
      dummy.rotation.set(0, 0, 0);
      dummy.scale.set(1, 1, 1);
      dummy.updateMatrix();
      trolleyInst.setMatrixAt(i, dummy.matrix);
    }
    trolleyInst.instanceMatrix.needsUpdate = true;
    this.root.add(trolleyInst);

    // -----------------------------------------------------------------
    // ZONE 2: Foam Boxes (InstancedMesh), Cardboard Cartons, Yellow Wet-Floor Cones
    // -----------------------------------------------------------------
    const posterAtlas = this.textures.getPosterAtlas();
    const foamGeo = new THREE.BoxGeometry(0.56, 0.34, 0.42);
    remapUV(foamGeo, posterAtlas.uvMap['foam_box_m2']);
    const foamMat = new THREE.MeshStandardMaterial({
      map: posterAtlas.map,
      roughness: 0.88,
      metalness: 0.0,
    });
    const foamPositions = [
      // Left stack of 4 near 新盈
      { x: 13.9, y: 0.17, z: 11.1, r: 0.1 },
      { x: 13.92, y: 0.51, z: 11.08, r: 0.05 },
      { x: 13.89, y: 0.85, z: 11.11, r: -0.06 },
      { x: 13.91, y: 1.19, z: 11.09, r: 0.12 },
      // Right stack near 以琳
      { x: 19.3, y: 0.17, z: 10.7, r: -0.2 },
      { x: 19.32, y: 0.51, z: 10.68, r: -0.1 },
      // Near 順發蔬菜
      { x: 14.1, y: 0.17, z: 7.55, r: 0.3 },
      { x: 14.12, y: 0.51, z: 7.53, r: 0.22 },
      // Zone 4 veg stall
      { x: 7.3, y: 0.17, z: 10.9, r: 0.08 },
      { x: 7.3, y: 0.51, z: 10.9, r: -0.04 },
    ];
    const foamInst = new THREE.InstancedMesh(foamGeo, foamMat, foamPositions.length);
    foamPositions.forEach((fp, i) => {
      dummy.position.set(fp.x, fp.y, fp.z);
      dummy.rotation.set(0, fp.r, 0);
      dummy.scale.set(1, 1, 1);
      dummy.updateMatrix();
      foamInst.setMatrixAt(i, dummy.matrix);
    });
    foamInst.instanceMatrix.needsUpdate = true;
    this.root.add(foamInst);

    // Brown cardboard fruit cartons (Sunkist / avocados debris)
    const cartonGeo = new THREE.BoxGeometry(0.48, 0.24, 0.34);
    const cartonMat = new THREE.MeshStandardMaterial({ color: '#7D5B3B', roughness: 0.9, metalness: 0.0 });
    const cartonCoords = [
      { x: 17.6, z: 11.2, r: 0.4 },
      { x: 18.4, z: 11.35, r: -0.6 },
      { x: 15.2, z: 7.5, r: 0.2 },
      { x: 8.2, z: 4.5, r: 0.15 },
      { x: 8.4, z: 6.7, r: -0.35 },
    ];
    const cartonInst = new THREE.InstancedMesh(cartonGeo, cartonMat, cartonCoords.length);
    cartonCoords.forEach((cc, i) => {
      dummy.position.set(cc.x, 0.12, cc.z);
      dummy.rotation.set(0, cc.r, 0);
      dummy.scale.set(1, 1, 1);
      dummy.updateMatrix();
      cartonInst.setMatrixAt(i, dummy.matrix);
    });
    cartonInst.instanceMatrix.needsUpdate = true;
    this.root.add(cartonInst);

    // Yellow Wet-Floor Caution Cones (小心地滑) in Zone 2 radial hub!
    const coneGeo = new THREE.CylinderGeometry(0.055, 0.21, 0.72, 4);
    remapUV(coneGeo, posterAtlas.uvMap['wet_floor_cone']);
    const coneMat = new THREE.MeshStandardMaterial({
      map: posterAtlas.map,
      roughness: 0.45,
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

    // -----------------------------------------------------------------
    // ZONE 3 & ZONE 4: Swaying Stainless S-Hooks (Empty Midnight Showcases) & Heavy Wood Chopping Blocks
    // -----------------------------------------------------------------
    const hookGeo = new THREE.TorusGeometry(0.04, 0.008, 6, 10, Math.PI * 1.45);
    const hookCoords: Array<{ x: number; y: number; z: number }> = [];
    for (let i = 0; i < 8; i++) {
      hookCoords.push({ x: 32.15, y: 1.94, z: 12.1 + i * 0.4 }); // M102 Thai Fu
      hookCoords.push({ x: 25.35, y: 1.94, z: 11.4 + i * 0.42 }); // Chao Hing Roast
      hookCoords.push({ x: 11.45, y: 1.96, z: 11.4 + i * 0.4 }); // You Shing Hing Butcher
    }
    const hookInst = new THREE.InstancedMesh(hookGeo, steelMat, hookCoords.length);
    hookCoords.forEach((h, i) => {
      dummy.position.set(h.x, h.y, h.z);
      dummy.rotation.set(0, Math.PI / 2, 0);
      dummy.scale.set(1, 1, 1);
      dummy.updateMatrix();
      hookInst.setMatrixAt(i, dummy.matrix);
    });
    hookInst.instanceMatrix.needsUpdate = true;
    this.swayingHooksGroup.add(hookInst);

    // Heavy Round Dark-Wood Butcher Chopping Blocks (Zone 4 友誠興 + Zone 3 汕頭獅頭鵝)
    const blockGeo = new THREE.CylinderGeometry(0.32, 0.34, 0.22, 16);
    const woodBlockMat = new THREE.MeshStandardMaterial({ color: '#5A362C', roughness: 0.48, metalness: 0.05 });
    const woodBlocks = [
      { x: 11.75, y: 1.07, z: 13.45, s: 1.0 }, // Zone 4 友誠興 stained wood chopping block
      { x: 25.45, y: 1.09, z: 12.6, s: 1.18 }, // Zone 3 汕頭獅頭鵝 giant tree-stump block
      { x: 6.85, y: 1.07, z: 12.4, s: 0.95 }, // Zone 4 同興鮮肉
    ];
    const blockInst = new THREE.InstancedMesh(blockGeo, woodBlockMat, woodBlocks.length);
    woodBlocks.forEach((wb, i) => {
      dummy.position.set(wb.x, wb.y, wb.z);
      dummy.rotation.set(0, 0, 0);
      dummy.scale.set(wb.s, 1, wb.s);
      dummy.updateMatrix();
      blockInst.setMatrixAt(i, dummy.matrix);
    });
    blockInst.instanceMatrix.needsUpdate = true;
    this.root.add(blockInst);

    // -----------------------------------------------------------------
    // ZONE 5: Narrow Sundries Alley — Wire-Mesh Wall Grids, Hanging Garments/Bags, Baskets, Stepladder
    // -----------------------------------------------------------------
    const meshGridGeo = new THREE.BoxGeometry(0.03, 1.55, 2.8);
    const meshGrid = new THREE.Mesh(meshGridGeo, trolleyMat);
    meshGrid.position.set(8.76, 1.65, 5.9);
    this.root.add(meshGrid);

    // Hanging translucent bagged undershirts, slippers & giant orange plastic bags (silhouette clutter)
    const hangGeo = new THREE.BoxGeometry(0.28, 0.62, 0.16);
    const hangMat = new THREE.MeshStandardMaterial({ color: '#D8D4C8', roughness: 0.72, transparent: true, opacity: 0.85 });
    const hangInst = new THREE.InstancedMesh(hangGeo, hangMat, 10);
    for (let i = 0; i < 10; i++) {
      dummy.position.set(8.52 - (i % 2) * 0.14, 1.68 + (i % 3) * 0.24, 4.4 + i * 0.32);
      dummy.rotation.set(0, (i % 3 - 1) * 0.25, 0);
      dummy.scale.set(1, 0.8 + (i % 3) * 0.25, 1);
      dummy.updateMatrix();
      hangInst.setMatrixAt(i, dummy.matrix);
    }
    hangInst.instanceMatrix.needsUpdate = true;
    this.root.add(hangInst);

    // Colorful plastic market baskets & giant orange overhead plastic bag (InstancedMesh with per-instance color!)
    const basketGeo = new THREE.BoxGeometry(0.42, 0.22, 0.32);
    const basketMat = new THREE.MeshStandardMaterial({ color: '#FFFFFF', roughness: 0.55 });
    const basketColors = ['#D9A620', '#D4486A', '#268C44', '#E65A1A', '#2872C8'];
    const basketSpecs = [
      { x: 7.25, y: 0.14, z: 4.8, c: 0 },
      { x: 7.28, y: 0.36, z: 4.82, c: 1 },
      { x: 8.5, y: 0.14, z: 6.4, c: 2 },
      { x: 8.48, y: 0.36, z: 6.42, c: 0 },
      { x: 8.35, y: 2.38, z: 5.5, c: 3, sx: 1.2, sy: 1.8, sz: 1.1 }, // Giant overhead orange bag!
      { x: 16.4, y: 1.08, z: 5.2, c: 0 }, // Zone 2 順發蔬菜 yellow rattan baskets
      { x: 16.4, y: 1.08, z: 5.8, c: 0 },
      { x: 16.4, y: 1.08, z: 6.4, c: 0 },
      { x: 11.75, y: 1.05, z: 12.1, c: 1 }, // Zone 4 red colander
      { x: 25.4, y: 1.08, z: 13.6, c: 4 }, // Zone 3 blue colander
    ];
    const basketInst = new THREE.InstancedMesh(basketGeo, basketMat, basketSpecs.length);
    const colScratch = new THREE.Color();
    basketSpecs.forEach((bs, i) => {
      dummy.position.set(bs.x, bs.y, bs.z);
      dummy.rotation.set(0, (i % 4) * 0.15, 0);
      dummy.scale.set(bs.sx ?? 1, bs.sy ?? 1, bs.sz ?? 1);
      dummy.updateMatrix();
      basketInst.setMatrixAt(i, dummy.matrix);
      basketInst.setColorAt(i, colScratch.set(basketColors[bs.c]));
    });
    basketInst.instanceMatrix.needsUpdate = true;
    if (basketInst.instanceColor) basketInst.instanceColor.needsUpdate = true;
    this.root.add(basketInst);

    // Zone 5 Aluminum Stepladder near ac_plant_key (Ref 15) + Slow Wall Fan
    const ladderGeos: THREE.BufferGeometry[] = [];
    for (const dx of [-0.22, 0.22]) {
      const legA = new THREE.BoxGeometry(0.04, 1.55, 0.04);
      ladderGeos.push(prepareForMerge(legA, new THREE.Vector3(8.45 + dx, 0.76, 5.72), 0, 0.18));
      legA.dispose();
      const legB = new THREE.BoxGeometry(0.04, 1.55, 0.04);
      ladderGeos.push(prepareForMerge(legB, new THREE.Vector3(8.45 + dx, 0.76, 6.08), 0, -0.18));
      legB.dispose();
    }
    for (let st = 0; st < 4; st++) {
      const step = new THREE.BoxGeometry(0.46, 0.03, 0.12);
      ladderGeos.push(prepareForMerge(step, new THREE.Vector3(8.45, 0.32 + st * 0.32, 5.8)));
      step.dispose();
    }
    const mergedLadder = mergeAndDispose(ladderGeos);
    if (mergedLadder) this.root.add(new THREE.Mesh(mergedLadder, steelMat));

    // Slowly spinning unpowered wall fan in Zone 5
    const fanPivot = new THREE.Group();
    fanPivot.position.set(8.62, 1.95, 4.35);
    fanPivot.rotation.y = -Math.PI / 2;
    const bladeGeo = new THREE.BoxGeometry(0.36, 0.06, 0.015);
    const b1 = new THREE.Mesh(bladeGeo, darkMetalMat);
    const b2 = new THREE.Mesh(bladeGeo, darkMetalMat);
    b2.rotation.z = Math.PI / 2;
    fanPivot.add(b1, b2);
    this.root.add(fanPivot);
    this.rotatingFans.push(fanPivot);

    // -----------------------------------------------------------------
    // EXPLOSION-PROOF WIRE-CAGE PENDANT LAMPS (Teal #2DE1C2, Crimson Red, Mustard Yellow)
    // -----------------------------------------------------------------
    const cageLamps: Array<{ x: number; y: number; z: number; color: string; emissive: string }> = [
      // HERO ZONE 6 TEAL-GREEN EXPLOSION-PROOF CAGE LAMP above white washbasin (Ref 09 & Ref 11)
      { x: 12.1, y: 2.88, z: 15.65, color: '#00945C', emissive: '#2DE1C2' },
      { x: 12.6, y: 2.95, z: 19.8, color: '#00945C', emissive: '#2DE1C2' },
      // Zone 4 Pink/Red & Teal cages
      { x: 11.4, y: 2.78, z: 12.8, color: '#B82838', emissive: '#FF3B8D' },
      { x: 7.2, y: 2.78, z: 12.8, color: '#B82838', emissive: '#FF3B8D' },
      { x: 7.2, y: 2.82, z: 10.9, color: '#00945C', emissive: '#2DE1C2' },
      // Zone 2 & Zone 5 cages
      { x: 16.7, y: 2.84, z: 5.6, color: '#00945C', emissive: '#2DE1C2' },
      { x: 19.5, y: 2.84, z: 5.6, color: '#D4A138', emissive: '#D4A138' },
      { x: 7.2, y: 2.8, z: 5.8, color: '#D4A138', emissive: '#E0A830' },
      { x: 8.6, y: 2.8, z: 6.5, color: '#00945C', emissive: '#2DE1C2' },
    ];
    const cageShadeGeo = new THREE.SphereGeometry(0.22, 10, 6, 0, Math.PI * 2, 0, Math.PI * 0.55);
    const cageWireGeo = new THREE.SphereGeometry(0.19, 8, 6);
    const cageShadeMat = new THREE.MeshStandardMaterial({ color: '#FFFFFF', roughness: 0.4, metalness: 0.45 });
    const cageGlowMat = new THREE.MeshStandardMaterial({
      color: '#FFFFFF',
      emissive: '#FFFFFF',
      emissiveIntensity: 1.65,
      wireframe: true,
    });
    const cageShadeInst = new THREE.InstancedMesh(cageShadeGeo, cageShadeMat, cageLamps.length);
    const cageWireInst = new THREE.InstancedMesh(cageWireGeo, cageGlowMat, cageLamps.length);
    cageLamps.forEach((cl, i) => {
      dummy.position.set(cl.x, cl.y, cl.z);
      dummy.rotation.set(0, 0, 0);
      dummy.scale.set(1, 1, 1);
      dummy.updateMatrix();
      cageShadeInst.setMatrixAt(i, dummy.matrix);
      cageShadeInst.setColorAt(i, colScratch.set(cl.color));

      dummy.position.set(cl.x, cl.y - 0.04, cl.z);
      dummy.updateMatrix();
      cageWireInst.setMatrixAt(i, dummy.matrix);
      cageWireInst.setColorAt(i, colScratch.set(cl.emissive));
    });
    cageShadeInst.instanceMatrix.needsUpdate = true;
    cageWireInst.instanceMatrix.needsUpdate = true;
    if (cageShadeInst.instanceColor) cageShadeInst.instanceColor.needsUpdate = true;
    if (cageWireInst.instanceColor) cageWireInst.instanceColor.needsUpdate = true;
    this.root.add(cageShadeInst, cageWireInst);

    // -----------------------------------------------------------------
    // CEILING CCTV CAMERAS + TINY RED IR LEDS (Zone 4 5x cluster + key corridors)
    // -----------------------------------------------------------------
    const cctvCoords = [
      { x: 7.4, y: 3.45, z: 10.9 },
      { x: 8.5, y: 3.45, z: 11.4 },
      { x: 7.4, y: 3.45, z: 13.6 },
      { x: 11.5, y: 3.45, z: 14.8 },
      { x: 11.9, y: 3.45, z: 12.1 },
      { x: 31.8, y: 3.42, z: 10.7 },
      { x: 28.5, y: 3.55, z: 4.5 },
      { x: 13.5, y: 3.45, z: 17.5 },
    ];
    const camBodyGeo = new THREE.SphereGeometry(0.085, 8, 6);
    const camMat = new THREE.MeshStandardMaterial({ color: '#E4E8EC', roughness: 0.35 });
    const irGeo = new THREE.SphereGeometry(0.018, 6, 4);
    const irMat = new THREE.MeshBasicMaterial({ color: '#FF1828' });
    const camInst = new THREE.InstancedMesh(camBodyGeo, camMat, cctvCoords.length);
    const irInst = new THREE.InstancedMesh(irGeo, irMat, cctvCoords.length);
    cctvCoords.forEach((c, i) => {
      dummy.position.set(c.x, c.y, c.z);
      dummy.rotation.set(0, 0, 0);
      dummy.scale.set(1, 0.8, 1);
      dummy.updateMatrix();
      camInst.setMatrixAt(i, dummy.matrix);

      dummy.position.set(c.x, c.y - 0.065, c.z + 0.05);
      dummy.scale.set(1, 1, 1);
      dummy.updateMatrix();
      irInst.setMatrixAt(i, dummy.matrix);
    });
    camInst.instanceMatrix.needsUpdate = true;
    irInst.instanceMatrix.needsUpdate = true;
    this.root.add(camInst, irInst);

    // -----------------------------------------------------------------
    // ZONE 6: White Porcelain Washbasin, Dim-Yellow Restroom Doorway Slits, Management Red LED, Emergency Exit
    // -----------------------------------------------------------------
    const sinkGeo = new THREE.CylinderGeometry(0.24, 0.14, 0.22, 12);
    const sinkMesh = new THREE.Mesh(
      sinkGeo,
      new THREE.MeshStandardMaterial({ color: '#E8ECEC', roughness: 0.22, metalness: 0.05 })
    );
    sinkMesh.position.set(11.9, 0.88, 15.22);
    this.root.add(sinkMesh);

    // Iconic Dim-Yellow Restroom Doorway Slits (Ref 11 — Backrooms ochre glow!)
    const yellowSlitMat = new THREE.MeshBasicMaterial({ color: '#C89B28' });
    const slit1 = new THREE.Mesh(new THREE.PlaneGeometry(0.28, 2.2), yellowSlitMat);
    slit1.position.set(13.56, 1.1, 19.12);
    slit1.rotation.y = -Math.PI / 2;
    this.root.add(slit1);

    const slit2 = new THREE.Mesh(new THREE.PlaneGeometry(0.32, 2.2), yellowSlitMat);
    slit2.position.set(5.5, 1.1, 21.36);
    slit2.rotation.y = Math.PI;
    this.root.add(slit2);

    // Management Office Red Standby LED + Dark Window
    const mgmtLed = new THREE.Mesh(new THREE.SphereGeometry(0.035, 6, 4), irMat);
    mgmtLed.position.set(10.5, 1.25, 21.35);
    this.root.add(mgmtLed);

    // Southwest Emergency Exit Door + Green Glowing Status Indicator
    const exitDoor = new THREE.Mesh(
      new THREE.BoxGeometry(0.12, 2.25, 1.35),
      new THREE.MeshStandardMaterial({ color: '#2E3A36', roughness: 0.52, metalness: 0.6 })
    );
    exitDoor.position.set(0.08, 1.125, 21.8);
    this.root.add(exitDoor);

    const panicBar = new THREE.Mesh(new THREE.BoxGeometry(0.08, 0.08, 0.95), steelMat);
    panicBar.position.set(0.18, 1.05, 21.8);
    this.root.add(panicBar);

    this.exitLightMesh = new THREE.Mesh(
      new THREE.BoxGeometry(0.08, 0.24, 0.24),
      new THREE.MeshBasicMaterial({ color: '#B82820' })
    );
    this.exitLightMesh.position.set(0.16, 1.38, 21.02);
    this.root.add(this.exitLightMesh);

    // Register subtle invisible interaction anchors for precise raycasting/prompt feedback
    for (const item of this.mapData.interactables) {
      const marker = new THREE.Object3D();
      marker.position.set(item.position.x, item.position.y, item.position.z);
      marker.userData = { interactableId: item.id };
      this.root.add(marker);
      this.interactableMarkers.set(item.id, marker);
    }
  }

  /**
   * Strictly allocates <= 6 dynamic PointLights pooled across all 6 Micro-Zones so
   * mobile GPUs stay fast while every zone retains its unmistakable real-world color temperature!
   */
  private buildDynamicPointLightPool(): void {
    // Low base midnight hemisphere light so dark spaces stay readable without losing tension
    const hemi = new THREE.HemisphereLight('#3A4D6B', '#181410', 0.36);
    this.hemiLight = hemi;
    this.root.add(hemi);

    // Curated candidate zone light anchors (mapped directly from VISUAL_BIBLE.md Hex palette)
    this.lightAnchors.push(
      {
        id: 'anchor_z2_tcl_blue',
        zoneId: 'zone2_central_tcl',
        position: new THREE.Vector3(18.1, 2.75, 9.5),
        color: new THREE.Color('#0C6EFF'),
        baseIntensity: 11.5,
        distance: 13.5,
        decay: 1.7,
        flickerMode: 'tcl_glitch',
      },
      {
        id: 'anchor_z4_butcher_pink',
        zoneId: 'zone4_butcher_pink',
        position: new THREE.Vector3(11.9, 2.6, 12.9),
        color: new THREE.Color('#FF3B8D'),
        baseIntensity: 10.0,
        distance: 11.5,
        decay: 1.8,
        flickerMode: 'pink_hum',
      },
      {
        id: 'anchor_z4_tonghing_pink',
        zoneId: 'zone4_butcher_pink',
        position: new THREE.Vector3(7.6, 2.55, 12.6),
        color: new THREE.Color('#FF3B8D'),
        baseIntensity: 8.0,
        distance: 10.0,
        decay: 1.8,
        flickerMode: 'pink_hum',
      },
      {
        id: 'anchor_z6_teal_cage',
        zoneId: 'zone6_utility_forbidden',
        position: new THREE.Vector3(12.2, 2.65, 15.8),
        color: new THREE.Color('#2DE1C2'),
        baseIntensity: 9.5,
        distance: 11.0,
        decay: 1.75,
        flickerMode: 'subtle_ballast',
      },
      {
        id: 'anchor_z6_yellow_slit',
        zoneId: 'zone6_utility_forbidden',
        position: new THREE.Vector3(13.0, 1.4, 19.1),
        color: new THREE.Color('#D8A428'),
        baseIntensity: 6.2,
        distance: 8.5,
        decay: 1.9,
        flickerMode: 'none',
      },
      {
        id: 'anchor_z6_exit_green',
        zoneId: 'zone6_utility_forbidden',
        position: new THREE.Vector3(1.1, 2.45, 21.8),
        color: new THREE.Color('#19E872'),
        baseIntensity: 8.2,
        distance: 10.0,
        decay: 1.8,
        flickerMode: 'none',
      },
      {
        id: 'anchor_z3_roast_amber',
        zoneId: 'zone3_roast_cooked',
        position: new THREE.Vector3(24.5, 2.45, 12.8),
        color: new THREE.Color('#E89A34'),
        baseIntensity: 8.5,
        distance: 10.5,
        decay: 1.8,
        flickerMode: 'none',
      },
      {
        id: 'anchor_z3_taifu_menu',
        zoneId: 'zone3_roast_cooked',
        position: new THREE.Vector3(30.9, 2.35, 13.5),
        color: new THREE.Color('#8A9CFF'),
        baseIntensity: 8.2,
        distance: 10.0,
        decay: 1.8,
        flickerMode: 'subtle_ballast',
      },
      {
        id: 'anchor_z1_entrance_lift',
        zoneId: 'zone1_entrance',
        position: new THREE.Vector3(30.4, 2.45, 6.2),
        color: new THREE.Color('#427BFF'),
        baseIntensity: 8.5,
        distance: 11.5,
        decay: 1.75,
        flickerMode: 'none',
      },
      {
        id: 'anchor_z1_floorplan',
        zoneId: 'zone1_entrance',
        position: new THREE.Vector3(28.2, 2.0, 5.0),
        color: new THREE.Color('#DCE8F4'),
        baseIntensity: 6.5,
        distance: 8.5,
        decay: 1.9,
        flickerMode: 'none',
      },
      {
        id: 'anchor_z5_alley_warm',
        zoneId: 'zone5_sundries_alley',
        position: new THREE.Vector3(7.9, 2.55, 5.6),
        color: new THREE.Color('#C8A248'),
        baseIntensity: 5.5,
        distance: 8.2,
        decay: 1.95,
        flickerMode: 'subtle_ballast',
      }
    );

    // Strictly 6 dynamic PointLights active simultaneously (Contract requirement!)
    const MAX_ACTIVE_POINT_LIGHTS = 6;
    for (let i = 0; i < MAX_ACTIVE_POINT_LIGHTS; i++) {
      const pl = new THREE.PointLight('#FFFFFF', 0, 10, 1.8);
      pl.castShadow = false;
      this.root.add(pl);
      this.dynamicLights.push(pl);
    }
  }

  /**
   * Updates pooled dynamic PointLights (<= 6), subtle midnight flicker, swaying hooks,
   * and unpowered fan drift. Zero jumpscares!
   */
  update(elapsedSec: number, playerPos: THREE.Vector3, cluesFound: number): void {
    // 1. Select the 6 nearest zone light anchors to the player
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
      pl.position.copy(anchor.position);
      pl.color.copy(anchor.color);
      pl.distance = anchor.distance;
      pl.decay = anchor.decay;

      let mult = 1.0;
      if (anchor.flickerMode === 'tcl_glitch') {
        // Occasional calm 0.5s signal ripple every ~24s
        const phase = elapsedSec % 24;
        if (phase > 23.4) {
          mult = 0.65 + 0.35 * Math.sin(elapsedSec * 55);
        }
      } else if (anchor.flickerMode === 'pink_hum') {
        mult = 0.94 + 0.06 * Math.sin(elapsedSec * 11.5);
      } else if (anchor.flickerMode === 'subtle_ballast') {
        mult = 0.92 + 0.08 * Math.sin(elapsedSec * 7.2 + i);
      }

      // Smooth distance rolloff beyond 14m so lights don't pop harshly when swapping pool slots
      const dist = Math.sqrt(item.distSq);
      const fade = THREE.MathUtils.clamp(1.25 - dist / 18, 0.15, 1.0);

      if (this.redEmergencyMode) {
        // Phase 3: Full crimson emergency lighting (except Southwest Emergency Exit stays green beacon)
        if (anchor.id === 'anchor_z6_exit_green') {
          pl.color.set('#19F078');
          pl.intensity = (this.lastLightOut ? 5.2 : 10.5) * fade;
        } else {
          pl.color.set('#E01824');
          const pulse = 0.72 + 0.28 * Math.sin(elapsedSec * 2.8 + i);
          pl.intensity = (this.lastLightOut ? 0.65 : anchor.baseIntensity * 0.78) * pulse * fade;
        }
      } else {
        pl.intensity = anchor.baseIntensity * mult * fade;
      }
    }

    // 2. Subtle swaying of empty meat/roast S-hooks (P.T. eerie detail)
    this.swayingHooksGroup.rotation.z = Math.sin(elapsedSec * 0.85) * 0.012;

    // 3. Slow air-draft rotation on unpowered Zone 5 wall fan
    for (const fan of this.rotatingFans) {
      fan.rotation.z = elapsedSec * 0.55;
    }

    // 4. Anomaly: Extra red star appears on Official Floorplan Lightbox once player finds >= 2 clues
    if (this.mapAnomalyStarMesh) {
      this.mapAnomalyStarMesh.visible = cluesFound >= 2;
      if (this.mapAnomalyStarMesh.visible) {
        this.mapAnomalyStarMesh.position.z = 4.78 + Math.sin(elapsedSec * 0.4) * 0.06;
      }
    }

    // Silence unused private fields check while preserving future hook points
    void this.tclGlowLightIndex;
    void this.scaleAnomalyTime;
    void this.porkLampsTeal;
  }

  /**
   * Phase 1: Sequentially and silently extinguishes overhead corridor bulbs (zero extra draw calls).
   */
  public setCorridorLightsDimmed(extinguishedCount: number): void {
    if (!this.litBulbInst) return;
    const dummy = new THREE.Object3D();
    this.litBulbPositions.forEach((pos, idx) => {
      const off = idx < extinguishedCount;
      dummy.position.set(pos.x, 3.33, pos.z);
      dummy.rotation.set(0, 0, 0);
      dummy.scale.setScalar(off ? 0.001 : 1.0);
      dummy.updateMatrix();
      this.litBulbInst!.setMatrixAt(idx, dummy.matrix);
    });
    this.litBulbInst.instanceMatrix.needsUpdate = true;
  }

  /**
   * Phase 2: Silently shifts Zone 4 magenta-pink pork lamps (#FF3B8D) to dead teal-green (#2DE1C2).
   */
  public setPorkLampsTeal(isTeal: boolean): void {
    this.porkLampsTeal = isTeal;
    const targetHex = isTeal ? '#2DE1C2' : '#FF3B8D';
    for (const anchor of this.lightAnchors) {
      if (anchor.id === 'anchor_z4_butcher_pink' || anchor.id === 'anchor_z4_tonghing_pink') {
        anchor.color.set(targetHex);
        anchor.flickerMode = isTeal ? 'subtle_ballast' : 'pink_hum';
      }
    }
  }

  /**
   * Phase 3: Activates market-wide crimson emergency lighting (and extinguishes the last overhead
   * light if the player looks back behind them for >2 seconds).
   */
  public setRedEmergencyMode(active: boolean, lastLightOut = false): void {
    this.redEmergencyMode = active;
    this.lastLightOut = lastLightOut;
    if (this.hemiLight) {
      if (lastLightOut) {
        this.hemiLight.color.set('#1C0608');
        this.hemiLight.intensity = 0.08;
      } else if (active) {
        this.hemiLight.color.set('#5C1018');
        this.hemiLight.intensity = 0.24;
      } else {
        this.hemiLight.color.set('#3A4D6B');
        this.hemiLight.intensity = 0.36;
      }
    }
    if (lastLightOut) {
      this.setCorridorLightsDimmed(this.litBulbPositions.length);
    }
  }

  public setBreakerRestored(restored: boolean): void {
    this.breakerRestored = restored;
    if (this.exitLightMesh) {
      const mat = this.exitLightMesh.material as THREE.MeshBasicMaterial;
      mat.color.set(restored ? '#19F078' : '#B82820');
    }
  }

  public isBreakerRestored(): boolean {
    return this.breakerRestored;
  }

  /**
   * Returns the micro-zone config containing (x, z).
   */
  public getZoneAt(x: number, z: number) {
    return (
      this.mapData.microZones.find(
        (zm) => x >= zm.bounds.minX && x <= zm.bounds.maxX && z >= zm.bounds.minZ && z <= zm.bounds.maxZ
      ) ?? this.mapData.microZones[0]
    );
  }
}
