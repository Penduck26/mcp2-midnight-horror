import * as THREE from 'three';
import type { MCPFreshMapData } from '../types/map';
import type { TextureFactory } from '../textures/TextureFactory';
import {
  mergeAndDispose,
  prepareForMerge,
  remapUV,
  type UVRect,
} from './GeometryUtils';
import { applyRisingDamp } from '../shaders/RisingDampMaterial';

/**
 * Phase 1 Visual Density, Orthographic Photo-PBR Facades, Viscous Dark-Crimson Fluid Decals,
 * and Sharp Ajar Restroom Ochre Volumetric Slit System.
 *
 * Designed to unlock mobile GPU triangle budgets (~55K-90K tris, <= +16 Draw Calls, 0 extra PointLights)
 * so every corridor and stall matches all 10 Nano Banana target renders with zero hollow-box feel.
 */
export class Phase1VisualUpgrade {
  public readonly root = new THREE.Group();
  private readonly slitUniforms = { uTime: { value: 0 } };
  private readonly slitMeshes: THREE.Mesh[] = [];

  constructor(mapData: MCPFreshMapData, textures: TextureFactory) {
    this.buildOrthographicPhotoFacades(textures);
    this.buildHighDensityCeilingInfrastructure(textures);
    this.buildHighDensityMarketPropsAndDrains(mapData, textures);
    this.buildViscousCrimsonRunoffAndFootprints(textures);
    this.buildSharpRestroomOchreLightSlit();
  }

  /**
   * 1. Front-Orthographic Photo-PBR Architectural Facades (`facade_atlas_a` & `facade_atlas_b`)
   *    bringing Nano Banana photographic depth onto walls, cold-room doors, wire-mesh boot racks,
   *    dark closed stall backwalls, 5-panel cooked-food lightboxes, weathered corrugated fascia,
   *    and fire-rated double doors + fire-hose reels.
   */
  private buildOrthographicPhotoFacades(textures: TextureFactory): void {
    const atlasA = textures.getFacadeAtlasA();
    const atlasB = textures.getFacadeAtlasB();
    const lm = textures.getBakedLightmaps();

    const makeFacadeMat = (atlas: ReturnType<TextureFactory['getFacadeAtlasA']>, darken = '#B8B4AC') =>
      applyRisingDamp(
        new THREE.MeshStandardMaterial({
          map: atlas.map,
          normalMap: atlas.normalMap,
          normalScale: new THREE.Vector2(1.15, 1.15),
          roughnessMap: atlas.ormMap,
          metalnessMap: atlas.ormMap,
          color: darken,
          roughness: 0.92,
          metalness: 0.45,
          lightMap: lm.lightMap,
          lightMapIntensity: 0.92,
          polygonOffset: true,
          polygonOffsetFactor: -1,
          polygonOffsetUnits: -1,
        }),
        { height: 0.65, darkenAmount: 0.46, grimeStrength: 0.16 }
      );

    const geosA: THREE.BufferGeometry[] = [];
    const geosB: THREE.BufferGeometry[] = [];

    const pushFacade = (
      arr: THREE.BufferGeometry[],
      uv: UVRect,
      w: number,
      h: number,
      pos: THREE.Vector3,
      rotY: number
    ) => {
      const g = new THREE.PlaneGeometry(w, h, 2, 2);
      remapUV(g, uv);
      arr.push(prepareForMerge(g, pos, rotY));
      g.dispose();
    };

    // --- ATLAS A ---
    // Target 08: Plant Room wall + stained ceramic washbasin + conduits + "PLANT ROOM 機房 STAFF ONLY" steel door
    pushFacade(geosA, atlasA.uvMap['plant_room_sink_door'], 3.15, 2.65, new THREE.Vector3(12.25, 1.32, 15.26), 0);
    pushFacade(geosA, atlasA.uvMap['plant_room_sink_door'], 3.10, 2.65, new THREE.Vector3(13.56, 1.32, 17.65), -Math.PI / 2);

    // Target 07: Sundries narrow alley wire-mesh walls packed with hanging dirty black boots & slippers
    pushFacade(geosA, atlasA.uvMap['wire_mesh_boots'], 3.4, 2.35, new THREE.Vector3(7.05, 1.24, 5.65), Math.PI / 2);
    pushFacade(geosA, atlasA.uvMap['wire_mesh_boots'], 3.4, 2.35, new THREE.Vector3(8.75, 1.24, 5.65), -Math.PI / 2);

    // Target 03: 明富凍肉 weathered oak double cold-room freezer doors + rusty latches + subway tiles
    pushFacade(geosA, atlasA.uvMap['cold_room_doors'], 3.65, 2.25, new THREE.Vector3(16.65, 1.15, 11.45), 0);
    pushFacade(geosA, atlasA.uvMap['cold_room_doors'], 3.25, 2.25, new THREE.Vector3(19.72, 1.15, 12.15), -Math.PI / 2);

    // Target 09 & 10: Heavy matte grey-brown fire-rated double doors with narrow wire-glass slits + fire-hose reel
    pushFacade(geosA, atlasA.uvMap['fire_doors_hose'], 2.95, 2.55, new THREE.Vector3(13.55, 1.28, 19.35), -Math.PI / 2);
    pushFacade(geosA, atlasA.uvMap['fire_doors_hose'], 2.75, 2.55, new THREE.Vector3(14.85, 1.28, 21.35), Math.PI);
    pushFacade(geosA, atlasA.uvMap['fire_doors_hose'], 2.45, 2.55, new THREE.Vector3(0.14, 1.28, 21.75), Math.PI / 2);

    // --- ATLAS B ---
    // Target 02 & Empty Stalls (以琳, 順發, etc.): Deep dark closed stall interior backwalls (foam boxes, crates, hose)
    const emptyBackwalls: Array<{ w: number; h: number; x: number; z: number; rotY: number }> = [
      { w: 3.4, h: 2.32, x: 16.6, z: 5.5, rotY: Math.PI / 2 },
      { w: 3.2, h: 2.32, x: 22.7, z: 6.2, rotY: -Math.PI / 2 },
      { w: 3.6, h: 2.32, x: 16.4, z: 14.3, rotY: 0 },
      { w: 3.6, h: 2.32, x: 20.4, z: 14.3, rotY: 0 },
      { w: 3.2, h: 2.32, x: 25.2, z: 15.8, rotY: -Math.PI / 2 },
      { w: 3.2, h: 2.32, x: 4.2, z: 6.1, rotY: 0 },
    ];
    for (const bw of emptyBackwalls) {
      pushFacade(geosB, atlasB.uvMap['dark_stall_backwall'], bw.w, bw.h, new THREE.Vector3(bw.x, 1.20, bw.z), bw.rotY);
    }

    // Target 04: 泰富海南雞 M102 weathered 5-panel cooked-food lightbox (center cold blue-violet) + spiral exhaust duct
    pushFacade(geosB, atlasB.uvMap['cooked_5panel_duct'], 4.35, 1.55, new THREE.Vector3(31.86, 2.58, 13.5), -Math.PI / 2);

    // Target 03/04/05: Heavily weathered rusted dark brick-red & forest-green corrugated steel market fascia strips
    const fasciaRuns: Array<{ w: number; x: number; z: number; rotY: number }> = [
      { w: 5.4, x: 17.5, z: 11.48, rotY: 0 },
      { w: 5.4, x: 17.5, z: 7.45, rotY: Math.PI },
      { w: 4.8, x: 25.05, z: 12.8, rotY: -Math.PI / 2 },
      { w: 4.6, x: 11.68, z: 12.8, rotY: Math.PI / 2 },
      { w: 4.6, x: 7.08, z: 12.8, rotY: Math.PI / 2 },
    ];
    for (const fr of fasciaRuns) {
      pushFacade(geosB, atlasB.uvMap['weathered_corrugated'], fr.w, 0.56, new THREE.Vector3(fr.x, 3.16, fr.z), fr.rotY);
    }

    const mA = mergeAndDispose(geosA);
    if (mA) this.root.add(new THREE.Mesh(mA, makeFacadeMat(atlasA, '#B0ACA4')));
    const mB = mergeAndDispose(geosB);
    if (mB) this.root.add(new THREE.Mesh(mB, makeFacadeMat(atlasB, '#A8A49C')));
  }

  /**
   * 2. High-Density Exposed Hong Kong Wet-Market Ceiling Infrastructure (~32,000 tris across 4 InstancedMeshes):
   *    - Intersecting galvanized rectangular HVAC ducts + flanged collars
   *    - Spiral cylindrical aluminum exhaust ducts + pipe hangers/threaded suspension rods
   *    - Overhead slotted cable trays & conduit bundles
   *    - Detailed 75%-extinguished industrial bell pendant shades + Target 10 crimson emergency bulkheads
   */
  private buildHighDensityCeilingInfrastructure(textures: TextureFactory): void {
    const steelSet = textures.getStainlessSteelSet();
    const dummy = new THREE.Object3D();

    const galvMat = new THREE.MeshStandardMaterial({
      map: steelSet.map,
      normalMap: steelSet.normalMap,
      roughnessMap: steelSet.ormMap,
      metalnessMap: steelSet.ormMap,
      color: '#5B626A',
      roughness: 0.58,
      metalness: 0.82,
    });

    const darkConduitMat = new THREE.MeshStandardMaterial({
      map: steelSet.map,
      normalMap: steelSet.normalMap,
      color: '#2B3036',
      roughness: 0.62,
      metalness: 0.74,
    });

    // A. Flanged Spiral Exhaust Duct Segments (18-segment cylinders + raised flange rings = rich silhouette!)
    const ductParts: THREE.BufferGeometry[] = [];
    const mainPipe = new THREE.CylinderGeometry(0.145, 0.145, 2.8, 16, 1, false);
    mainPipe.rotateZ(Math.PI / 2);
    ductParts.push(prepareForMerge(mainPipe, new THREE.Vector3(0, 0, 0)));
    mainPipe.dispose();
    for (const fx of [-1.25, 0.0, 1.25]) {
      const flange = new THREE.TorusGeometry(0.158, 0.018, 6, 16);
      flange.rotateY(Math.PI / 2);
      ductParts.push(prepareForMerge(flange, new THREE.Vector3(fx, 0, 0)));
      flange.dispose();
    }
    const spiralDuctGeo = mergeAndDispose(ductParts)!;

    const ductTransforms: Array<{ x: number; y: number; z: number; rotY: number; s: number }> = [];
    // Dense East-West runs across all 6 zones (x = 2..34, z = 3.2, 6.8, 9.6, 12.6, 15.8, 19.6, 21.6)
    for (const z of [3.2, 6.8, 9.6, 12.6, 15.8, 19.6, 21.6]) {
      for (let x = 2.6; x <= 33.4; x += 2.8) {
        ductTransforms.push({ x, y: 3.66 - (Math.round(z) % 2) * 0.11, z, rotY: 0, s: 1.0 });
      }
    }
    // Cross North-South branches over central TCL, roast arcade, butcher & plant corridor
    for (const x of [7.8, 12.8, 18.1, 23.6, 29.5]) {
      for (let z = 2.6; z <= 21.2; z += 2.8) {
        ductTransforms.push({ x, y: 3.48, z, rotY: Math.PI / 2, s: 0.88 });
      }
    }
    const spiralInst = new THREE.InstancedMesh(spiralDuctGeo, galvMat, ductTransforms.length);
    ductTransforms.forEach((t, i) => {
      dummy.position.set(t.x, t.y, t.z);
      dummy.rotation.set(0, t.rotY, 0);
      dummy.scale.set(1.0, t.s, t.s);
      dummy.updateMatrix();
      spiralInst.setMatrixAt(i, dummy.matrix);
    });
    spiralInst.instanceMatrix.needsUpdate = true;
    this.root.add(spiralInst);

    // B. Suspended Electrical Conduit Bundles & Threaded Hanger Rods (multi-pipe bracket unit)
    const trayParts: THREE.BufferGeometry[] = [];
    for (const dz of [-0.14, 0, 0.14]) {
      const pipe = new THREE.CylinderGeometry(0.024, 0.024, 3.0, 8);
      pipe.rotateZ(Math.PI / 2);
      trayParts.push(prepareForMerge(pipe, new THREE.Vector3(0, 0, dz)));
      pipe.dispose();
    }
    for (const rx of [-1.1, 1.1]) {
      const bar = new THREE.BoxGeometry(0.035, 0.03, 0.42);
      trayParts.push(prepareForMerge(bar, new THREE.Vector3(rx, -0.025, 0)));
      bar.dispose();
      for (const rz of [-0.18, 0.18]) {
        const rod = new THREE.CylinderGeometry(0.008, 0.008, 0.56, 6);
        trayParts.push(prepareForMerge(rod, new THREE.Vector3(rx, 0.28, rz)));
        rod.dispose();
      }
    }
    const trayGeo = mergeAndDispose(trayParts)!;
    const trayPositions: Array<{ x: number; y: number; z: number; rotY: number }> = [];
    for (const z of [4.8, 10.6, 16.8, 20.5]) {
      for (let x = 2.5; x <= 33.5; x += 3.0) {
        trayPositions.push({ x, y: 3.44, z, rotY: 0 });
      }
    }
    for (const x of [4.2, 13.4, 21.8, 30.8]) {
      for (let z = 3.0; z <= 21.0; z += 3.0) {
        trayPositions.push({ x, y: 3.36, z, rotY: Math.PI / 2 });
      }
    }
    const trayInst = new THREE.InstancedMesh(trayGeo, darkConduitMat, trayPositions.length);
    trayPositions.forEach((p, i) => {
      dummy.position.set(p.x, p.y, p.z);
      dummy.rotation.set(0, p.rotY, 0);
      dummy.scale.set(1, 1, 1);
      dummy.updateMatrix();
      trayInst.setMatrixAt(i, dummy.matrix);
    });
    trayInst.instanceMatrix.needsUpdate = true;
    this.root.add(trayInst);

    // C. 75%-Extinguished High-Detail Industrial Bell Pendant Shades (Lathe-like multi-tier bell + stem)
    const bellParts: THREE.BufferGeometry[] = [];
    const stem = new THREE.CylinderGeometry(0.014, 0.014, 0.62, 8);
    bellParts.push(prepareForMerge(stem, new THREE.Vector3(0, 0.31, 0)));
    stem.dispose();
    const cap = new THREE.CylinderGeometry(0.055, 0.095, 0.11, 14);
    bellParts.push(prepareForMerge(cap, new THREE.Vector3(0, 0.05, 0)));
    cap.dispose();
    const skirt = new THREE.CylinderGeometry(0.095, 0.23, 0.16, 16, 1, true);
    bellParts.push(prepareForMerge(skirt, new THREE.Vector3(0, -0.08, 0)));
    skirt.dispose();
    const rim = new THREE.TorusGeometry(0.23, 0.011, 6, 16);
    rim.rotateX(Math.PI / 2);
    bellParts.push(prepareForMerge(rim, new THREE.Vector3(0, -0.16, 0)));
    rim.dispose();
    const bellGeo = mergeAndDispose(bellParts)!;

    const darkBells: Array<[number, number]> = [
      [3.5, 4.8], [6.2, 4.8], [9.8, 4.8], [14.5, 4.8], [21.5, 4.8], [27.2, 4.8], [32.2, 4.8],
      [4.2, 9.6], [9.4, 9.6], [14.2, 9.6], [22.4, 9.6], [27.8, 9.6], [32.5, 9.6],
      [4.5, 15.2], [8.8, 15.2], [15.4, 15.2], [20.8, 15.2], [26.8, 15.2], [31.6, 15.2],
      [3.2, 20.5], [6.8, 20.5], [10.4, 20.5], [16.5, 20.5], [22.8, 20.5],
    ];
    const bellInst = new THREE.InstancedMesh(bellGeo, darkConduitMat, darkBells.length);
    darkBells.forEach(([bx, bz], i) => {
      dummy.position.set(bx, 3.24, bz);
      dummy.rotation.set(0, 0, 0);
      dummy.scale.set(1, 1, 1);
      dummy.updateMatrix();
      bellInst.setMatrixAt(i, dummy.matrix);
    });
    bellInst.instanceMatrix.needsUpdate = true;
    this.root.add(bellInst);

    // D. Target 10: Emergency Red Bulkhead Caged Lamps along Southwest Escape Corridor (y = 3.15m)
    const bulkheadParts: THREE.BufferGeometry[] = [];
    const bhBase = new THREE.CylinderGeometry(0.11, 0.12, 0.06, 12);
    bulkheadParts.push(prepareForMerge(bhBase, new THREE.Vector3(0, 0.03, 0)));
    bhBase.dispose();
    const bhGuard = new THREE.TorusGeometry(0.095, 0.011, 6, 12);
    bhGuard.rotateX(Math.PI / 2);
    bulkheadParts.push(prepareForMerge(bhGuard, new THREE.Vector3(0, -0.055, 0)));
    bhGuard.dispose();
    const bhGeo = mergeAndDispose(bulkheadParts)!;
    const bhPositions: Array<[number, number, number]> = [
      [2.4, 3.28, 20.6],
      [5.4, 3.28, 20.6],
      [8.6, 3.28, 20.6],
      [11.8, 3.28, 20.6],
      [13.4, 3.28, 18.2],
    ];
    const bhInst = new THREE.InstancedMesh(bhGeo, darkConduitMat, bhPositions.length);
    const bhGlowMat = new THREE.MeshStandardMaterial({
      color: '#6A0C12',
      emissive: new THREE.Color('#D81620'),
      emissiveIntensity: 2.4,
      roughness: 0.22,
    });
    const bhLensGeo = new THREE.CylinderGeometry(0.078, 0.068, 0.11, 12);
    const bhLensInst = new THREE.InstancedMesh(bhLensGeo, bhGlowMat, bhPositions.length);
    bhPositions.forEach(([x, y, z], i) => {
      dummy.position.set(x, y, z);
      dummy.rotation.set(0, 0, 0);
      dummy.scale.set(1, 1, 1);
      dummy.updateMatrix();
      bhInst.setMatrixAt(i, dummy.matrix);
      dummy.position.set(x, y - 0.06, z);
      dummy.updateMatrix();
      bhLensInst.setMatrixAt(i, dummy.matrix);
    });
    bhInst.instanceMatrix.needsUpdate = true;
    bhLensInst.instanceMatrix.needsUpdate = true;
    this.root.add(bhInst, bhLensInst);
  }

  /**
   * 3. High-Density Recessed Stainless Floor Drains, Produce Crates, Foam Boxes,
   *    and 3D Fire-Hose Reel Cabinets (~24,000 tris across 4 InstancedMeshes).
   */
  private buildHighDensityMarketPropsAndDrains(
    _mapData: MCPFreshMapData,
    textures: TextureFactory
  ): void {
    const steelSet = textures.getStainlessSteelSet();
    const atlasB = textures.getFacadeAtlasB();
    const dummy = new THREE.Object3D();

    // A. True 3D Recessed Slotted Stainless Drainage Channels along all major wet corridors (Target 03/05/09/10)
    const grateParts: THREE.BufferGeometry[] = [];
    // Dark recessed water trough beneath grate bars
    const trough = new THREE.BoxGeometry(0.30, 0.014, 1.96);
    grateParts.push(prepareForMerge(trough, new THREE.Vector3(0, 0.002, 0)));
    trough.dispose();
    // Stainless outer side rails
    for (const sx of [-0.145, 0.145]) {
      const rail = new THREE.BoxGeometry(0.022, 0.018, 2.0);
      grateParts.push(prepareForMerge(rail, new THREE.Vector3(sx, 0.009, 0)));
      rail.dispose();
    }
    // 14 physical transverse stainless grate slats per 2m segment!
    for (let s = 0; s < 14; s++) {
      const sz = -0.92 + (s / 13) * 1.84;
      const bar = new THREE.BoxGeometry(0.265, 0.012, 0.048);
      grateParts.push(prepareForMerge(bar, new THREE.Vector3(0, 0.012, sz)));
      bar.dispose();
    }
    const grateGeo = mergeAndDispose(grateParts)!;
    const grateMat = new THREE.MeshStandardMaterial({
      map: atlasB.map,
      normalMap: steelSet.normalMap,
      roughnessMap: steelSet.ormMap,
      metalnessMap: steelSet.ormMap,
      color: '#5A6066',
      roughness: 0.34,
      metalness: 0.86,
    });
    const drainSegments: Array<{ x: number; z: number; rotY: number }> = [];
    // Main E-W frozen/roast/escape drainage runs
    for (let x = 2.4; x <= 26.4; x += 2.0) {
      drainSegments.push({ x, z: 20.55, rotY: Math.PI / 2 });
    }
    for (let x = 13.0; x <= 25.0; x += 2.0) {
      drainSegments.push({ x, z: 12.62, rotY: Math.PI / 2 });
    }
    // N-S butcher & fish drainage runs
    for (let z = 9.0; z <= 17.0; z += 2.0) {
      drainSegments.push({ x: 11.75, z, rotY: 0 });
      drainSegments.push({ x: 7.18, z, rotY: 0 });
    }
    const drainInst = new THREE.InstancedMesh(grateGeo, grateMat, drainSegments.length);
    drainSegments.forEach((d, i) => {
      dummy.position.set(d.x, 0.0, d.z);
      dummy.rotation.set(0, d.rotY, 0);
      dummy.scale.set(1, 1, 1);
      dummy.updateMatrix();
      drainInst.setMatrixAt(i, dummy.matrix);
    });
    drainInst.instanceMatrix.needsUpdate = true;
    this.root.add(drainInst);

    // B. Sculpted Hollow Ribbed Plastic Produce Crates (Yellow & Blue — Target 02 & 03)
    const crateParts: THREE.BufferGeometry[] = [];
    const base = new THREE.BoxGeometry(0.48, 0.025, 0.34);
    crateParts.push(prepareForMerge(base, new THREE.Vector3(0, 0.012, 0)));
    base.dispose();
    // 4 rim walls + corner ribs
    for (const sz of [-0.16, 0.16]) {
      const wall = new THREE.BoxGeometry(0.48, 0.24, 0.022);
      crateParts.push(prepareForMerge(wall, new THREE.Vector3(0, 0.13, sz)));
      wall.dispose();
      const lip = new THREE.BoxGeometry(0.50, 0.028, 0.036);
      crateParts.push(prepareForMerge(lip, new THREE.Vector3(0, 0.255, sz)));
      lip.dispose();
    }
    for (const sx of [-0.23, 0.23]) {
      const wall = new THREE.BoxGeometry(0.022, 0.24, 0.32);
      crateParts.push(prepareForMerge(wall, new THREE.Vector3(sx, 0.13, 0)));
      wall.dispose();
    }
    const crateGeo = mergeAndDispose(crateParts)!;
    const crateMat = new THREE.MeshStandardMaterial({
      color: '#FFFFFF',
      roughness: 0.48,
      metalness: 0.04,
    });
    const cratePlacements: Array<{ x: number; y: number; z: number; rotY: number; col: string }> = [
      // Target 03 right vegetable counter yellow crates
      { x: 20.6, y: 0.94, z: 11.75, rotY: 0.12, col: '#B58D1E' },
      { x: 20.0, y: 0.94, z: 11.82, rotY: -0.08, col: '#B58D1E' },
      { x: 19.3, y: 0.94, z: 11.78, rotY: 0.05, col: '#22568E' },
      { x: 20.4, y: 0.0, z: 12.15, rotY: 0.22, col: '#B58D1E' },
      // Target 02 central TCL stacked crates
      { x: 15.8, y: 0.0, z: 8.6, rotY: 0.18, col: '#22568E' },
      { x: 15.82, y: 0.26, z: 8.58, rotY: 0.12, col: '#B58D1E' },
      { x: 20.6, y: 0.0, z: 10.6, rotY: -0.25, col: '#2A6A38' },
      // Zone 4 butcher & fish corridor crates
      { x: 6.45, y: 0.0, z: 12.4, rotY: 0.08, col: '#22568E' },
      { x: 6.48, y: 0.26, z: 12.38, rotY: 0.02, col: '#B58D1E' },
      { x: 12.8, y: 0.0, z: 14.5, rotY: -0.14, col: '#22568E' },
      // Zone 3 roast alley crates
      { x: 26.2, y: 0.0, z: 14.6, rotY: 0.35, col: '#B58D1E' },
      { x: 26.22, y: 0.26, z: 14.62, rotY: 0.28, col: '#2A6A38' },
      // Zone 6 escape corridor empty crates
      { x: 9.2, y: 0.0, z: 19.65, rotY: 0.16, col: '#22568E' },
      { x: 4.8, y: 0.0, z: 19.72, rotY: -0.22, col: '#B58D1E' },
    ];
    const crateInst = new THREE.InstancedMesh(crateGeo, crateMat, cratePlacements.length);
    const tmpCol = new THREE.Color();
    cratePlacements.forEach((c, i) => {
      dummy.position.set(c.x, c.y, c.z);
      dummy.rotation.set(0, c.rotY, 0);
      dummy.scale.set(1, 1, 1);
      dummy.updateMatrix();
      crateInst.setMatrixAt(i, dummy.matrix);
      tmpCol.set(c.col);
      crateInst.setColorAt(i, tmpCol);
    });
    crateInst.instanceMatrix.needsUpdate = true;
    if (crateInst.instanceColor) crateInst.instanceColor.needsUpdate = true;
    this.root.add(crateInst);

    // C. Dirty Stacked White Styrofoam Market Boxes with Lipped Lids (Target 02 & 06)
    const foamParts: THREE.BufferGeometry[] = [];
    const fBody = new THREE.BoxGeometry(0.56, 0.30, 0.40);
    foamParts.push(prepareForMerge(fBody, new THREE.Vector3(0, 0.15, 0)));
    fBody.dispose();
    const fLid = new THREE.BoxGeometry(0.59, 0.045, 0.43);
    foamParts.push(prepareForMerge(fLid, new THREE.Vector3(0, 0.31, 0)));
    fLid.dispose();
    const foamGeo = mergeAndDispose(foamParts)!;
    const foamMat = applyRisingDamp(
      new THREE.MeshStandardMaterial({
        color: '#BEB8AC',
        roughness: 0.88,
        metalness: 0.0,
      }),
      { height: 0.55, darkenAmount: 0.42, grimeStrength: 0.25 }
    );
    const foamStacks: Array<[number, number, number, number]> = [
      [16.2, 0.0, 10.6, 0.06], [16.22, 0.33, 10.58, 0.14], [16.2, 0.66, 10.61, 0.02],
      [21.2, 0.0, 8.2, -0.12], [21.18, 0.33, 8.22, -0.05],
      [6.35, 0.0, 10.4, 0.10], [6.36, 0.33, 10.38, 0.04],
      [5.85, 0.0, 13.8, -0.18], [5.84, 0.33, 13.82, -0.10],
      [24.4, 0.0, 10.4, 0.08], [24.42, 0.33, 10.42, 0.15],
      [28.6, 0.0, 8.6, -0.08], [28.62, 0.33, 8.58, -0.02],
    ];
    const foamInst = new THREE.InstancedMesh(foamGeo, foamMat, foamStacks.length);
    foamStacks.forEach(([x, y, z, ry], i) => {
      dummy.position.set(x, y, z);
      dummy.rotation.set(0, ry, 0);
      dummy.scale.set(1, 1, 1);
      dummy.updateMatrix();
      foamInst.setMatrixAt(i, dummy.matrix);
    });
    foamInst.instanceMatrix.needsUpdate = true;
    this.root.add(foamInst);

    // D. Target 10: 3D Red Wall-Mounted Fire-Hose Reel Cabinets & Vertical Standpipes
    const hoseParts: THREE.BufferGeometry[] = [];
    const cab = new THREE.BoxGeometry(0.18, 0.68, 0.62);
    hoseParts.push(prepareForMerge(cab, new THREE.Vector3(0, 0, 0)));
    cab.dispose();
    const reel = new THREE.TorusGeometry(0.21, 0.045, 8, 16);
    reel.rotateY(Math.PI / 2);
    hoseParts.push(prepareForMerge(reel, new THREE.Vector3(0.08, 0, 0)));
    reel.dispose();
    const standpipe = new THREE.CylinderGeometry(0.026, 0.026, 3.3, 10);
    hoseParts.push(prepareForMerge(standpipe, new THREE.Vector3(0.02, 0.45, 0.38)));
    standpipe.dispose();
    const hoseGeo = mergeAndDispose(hoseParts)!;
    const hoseMat = new THREE.MeshStandardMaterial({
      color: '#6E1216',
      roughness: 0.42,
      metalness: 0.35,
    });
    const hoseInst = new THREE.InstancedMesh(hoseGeo, hoseMat, 3);
    const hoseLocs: Array<[number, number, number, number]> = [
      [5.8, 1.38, 19.62, Math.PI / 2],
      [13.48, 1.38, 18.6, Math.PI],
      [27.8, 1.38, 7.6, -Math.PI / 2],
    ];
    hoseLocs.forEach(([x, y, z, ry], i) => {
      dummy.position.set(x, y, z);
      dummy.rotation.set(0, ry, 0);
      dummy.scale.set(1, 1, 1);
      dummy.updateMatrix();
      hoseInst.setMatrixAt(i, dummy.matrix);
    });
    hoseInst.instanceMatrix.needsUpdate = true;
    this.root.add(hoseInst);
  }

  /**
   * 4. Viscous Dark-Crimson Blood-Water / Roast-Oil Runoff & Wet Bootprint Trail
   *    (`viscous_crimson_1k`, #2E0303-#520606, glossy clearcoat roughness 0.04-0.08):
   *    - Chopping block coagulated crimson pools
   *    - Vertical counter-lip hanging crimson drips
   *    - Branching drain seepage creeping into corridor puddles
   *    - Intermittent damp dark-crimson rubber-boot footprints & smear trail leading toward Plant Room / Exit
   */
  private buildViscousCrimsonRunoffAndFootprints(textures: TextureFactory): void {
    const atlas = textures.getViscousCrimsonAtlas();
    const lm = textures.getBakedLightmaps();
    const geos: THREE.BufferGeometry[] = [];

    const addFlatDecal = (key: string, w: number, d: number, x: number, y: number, z: number, rotY = 0) => {
      const g = new THREE.PlaneGeometry(w, d);
      remapUV(g, atlas.uvMap[key]);
      g.rotateX(-Math.PI / 2);
      geos.push(prepareForMerge(g, new THREE.Vector3(x, y, z), rotY));
      g.dispose();
    };

    const addVerticalDrip = (w: number, h: number, x: number, y: number, z: number, rotY: number) => {
      const g = new THREE.PlaneGeometry(w, h);
      remapUV(g, atlas.uvMap['crimson_lip_drip']);
      geos.push(prepareForMerge(g, new THREE.Vector3(x, y, z), rotY));
      g.dispose();
    };

    // 1. Thick chopping-block coagulated crimson pools (友誠興 & 同興)
    addFlatDecal('crimson_pool', 0.62, 0.58, 11.46, 1.094, 12.12, 0.35);
    addFlatDecal('crimson_pool', 0.54, 0.52, 7.12, 1.094, 13.10, -0.45);
    addFlatDecal('crimson_pool', 0.78, 0.72, 11.88, 0.006, 12.15, 0.18);
    addFlatDecal('crimson_pool', 0.85, 0.78, 11.96, 0.006, 13.45, 1.12);

    // 2. Vertical hanging crimson streaks dripping down stainless butcher & fish counter front lips
    addVerticalDrip(1.35, 0.56, 11.66, 0.68, 12.15, Math.PI / 2);
    addVerticalDrip(1.45, 0.52, 11.66, 0.68, 13.55, Math.PI / 2);
    addVerticalDrip(1.25, 0.50, 7.06, 0.68, 12.95, Math.PI / 2);
    addVerticalDrip(1.15, 0.44, 6.25, 0.68, 10.62, 0);

    // 3. Branching blood-water drain seepage creeping from butcher & fish grates into aisle puddles
    addFlatDecal('crimson_drain_runoff', 1.65, 1.35, 12.18, 0.0055, 12.65, 0.08);
    addFlatDecal('crimson_drain_runoff', 1.75, 1.40, 12.05, 0.0055, 14.35, -0.22);
    addFlatDecal('crimson_drain_runoff', 1.55, 1.25, 7.45, 0.0055, 12.60, 0.42);
    addFlatDecal('crimson_drain_runoff', 1.45, 1.15, 6.45, 0.0055, 10.15, 1.35);
    addFlatDecal('crimson_drain_runoff', 1.50, 1.20, 11.55, 0.0055, 15.65, 0.92);

    // 4. Intermittent damp dark-crimson rubber-boot footprints & drag trail (Butcher -> Sink -> Plant Room -> Exit)
    const steps: Array<[number, number, number]> = [
      [12.35, 14.8, 0.08],
      [12.22, 16.2, -0.05],
      [12.48, 17.7, 0.14],
      [12.65, 19.3, 0.48],
      [11.35, 20.4, 1.54],
      [9.45, 20.55, 1.58],
      [7.25, 20.48, 1.55],
      [4.85, 20.58, 1.62],
    ];
    for (const [fx, fz, rot] of steps) {
      addFlatDecal('crimson_footprints', 0.92, 0.92, fx, 0.006, fz, rot);
    }

    const merged = mergeAndDispose(geos);
    if (merged) {
      const mat = new THREE.MeshStandardMaterial({
        map: atlas.map,
        normalMap: atlas.normalMap,
        normalScale: new THREE.Vector2(1.4, 1.4),
        roughnessMap: atlas.ormMap,
        metalnessMap: atlas.ormMap,
        color: '#8E1618',
        roughness: 0.06, // Thick viscous clearcoat wet-blood highlight catching pink/red lamps & flashlight!
        metalness: 0.12,
        lightMap: lm.lightMap,
        lightMapIntensity: 0.72,
        transparent: true,
        opacity: 0.94,
        depthWrite: false,
        polygonOffset: true,
        polygonOffsetFactor: -3,
        polygonOffsetUnits: -3,
      });
      const mesh = new THREE.Mesh(merged, mat);
      mesh.renderOrder = 3;
      this.root.add(mesh);
    }
  }

  /**
   * 5. Target 09: Razor-Sharp Ochre-Yellow Volumetric Light Shaft slicing out of the ajar
   *    restroom door slit across the wet checkered floor and drainage channel.
   */
  private buildSharpRestroomOchreLightSlit(): void {
    const slitVert = /* glsl */ `
varying vec2 vUv;
void main() {
  vUv = uv;
  gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
}`;
    const slitFrag = /* glsl */ `
uniform float uTime;
varying vec2 vUv;
void main() {
  // vUv.y = 1 at door slit origin -> 0 at far floor edge
  float along = smoothstep(0.0, 0.92, vUv.y);
  // Crisp sharp doorway-slit edges horizontally
  float across = smoothstep(0.0, 0.08, vUv.x) * smoothstep(1.0, 0.92, vUv.x);
  // Subtle floating dust motes illuminated inside the beam
  float dust = 0.86 + 0.14 * sin(vUv.y * 28.0 - uTime * 0.75) * cos(vUv.x * 16.0 + uTime * 0.45);
  float alpha = along * along * across * dust * 0.52;
  vec3 col = mix(vec3(0.86, 0.58, 0.14), vec3(1.0, 0.86, 0.42), along);
  gl_FragColor = vec4(col, alpha);
}`;
    const slitMat = new THREE.ShaderMaterial({
      uniforms: this.slitUniforms,
      vertexShader: slitVert,
      fragmentShader: slitFrag,
      transparent: true,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
      side: THREE.DoubleSide,
    });

    // Crossed vertical/angled light-shaft fins slicing from door crack (13.48, y=0.05..2.15, z=19.12) across corridor
    const shaftGeo = new THREE.PlaneGeometry(0.46, 2.85);
    const shaftA = new THREE.Mesh(shaftGeo, slitMat);
    shaftA.position.set(12.62, 1.05, 19.65);
    shaftA.rotation.set(0.22, -0.62, 0.74);
    shaftA.renderOrder = 11;

    // Ground-projected razor-sharp ochre slash across wet floor tiles & drain grate (Target 09)
    const floorSlashGeo = new THREE.PlaneGeometry(0.62, 3.10);
    floorSlashGeo.rotateX(-Math.PI / 2);
    const floorSlash = new THREE.Mesh(floorSlashGeo, slitMat);
    floorSlash.position.set(12.35, 0.015, 20.12);
    floorSlash.rotation.y = 0.62;
    floorSlash.renderOrder = 4;

    this.slitMeshes.push(shaftA, floorSlash);
    this.root.add(shaftA, floorSlash);
  }

  public setHighQualityEffects(enabled: boolean): void {
    for (const m of this.slitMeshes) {
      m.visible = enabled;
    }
  }

  public update(elapsedSec: number): void {
    this.slitUniforms.uTime.value = elapsedSec;
  }
}
