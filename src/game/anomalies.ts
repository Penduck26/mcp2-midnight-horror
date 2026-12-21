import * as THREE from 'three';
import type { MCPFreshMapData } from '../types/map';
import type { TextureFactory } from '../textures/TextureFactory';
import type { BVHCollisionWorld } from '../physics/BVHCollision';
import { remapUV, type UVRect } from '../world/GeometryUtils';
import { RAINCOAT_WAYPOINTS, type MarketDirector } from './marketDirector';

const CJK_FONT = '"Noto Sans TC", "PingFang HK", "Microsoft JhengHei", sans-serif';

/**
 * Manages all 4-Phase Elevated Horror visual anomalies in 3D space (minimal Draw Calls):
 * 1. Phase 1 Betrayed Entrance Floorplan overlay ("★" moves into 冷氣機房 + "佢就喺你身後條巷")
 * 2. Phase 1 Silent animated roller shutter for 泰富海南雞 M102 (half-open -> full closed when looking away >2s)
 * 3. Phase 2 Dynamic low-FPS (~4 FPS) B&W overhead CCTV CanvasTexture on the 3 central TCL screens
 * 4. Phase 2 Raincoat shadow figure down 日豐豆品 narrow alley with three-mesh-bvh line-of-sight freeze/advance
 * 5. Phase 3 Worn dark-red retroreflective floor evacuation decals from 管理處 -> 西南角緊急出口 + Po Lam dawn glow
 */
export class MarketAnomalySystem {
  public readonly root = new THREE.Group();

  private readonly mapData: MCPFreshMapData;

  // Phase 1: Betrayed 3D Entrance Floorplan Overlay
  private readonly betrayedFloorplanMesh: THREE.Mesh;

  // Phase 1: M102 Thai Fu Animated Roller Shutter
  private readonly m102ShutterMesh: THREE.Mesh;
  private m102ShutterRatio = 0.42; // Starts half-open in Phase 0/1

  // Phase 2: Dynamic Low-FPS B&W Overhead CCTV on the 3 Blue TCL Screens
  private readonly cctvCanvas: HTMLCanvasElement;
  private readonly cctvCtx: CanvasRenderingContext2D;
  private readonly cctvTexture: THREE.CanvasTexture;
  private readonly cctvGroup = new THREE.Group();
  private lastCctvDrawTime = -1;

  // Phase 2: Misty Dark Raincoat Shadow Silhouette (Zero jumpscare, strictly BVH sight-gated)
  private readonly raincoatGroup = new THREE.Group();
  private readonly camDirScratch = new THREE.Vector3();
  private readonly toRaincoatScratch = new THREE.Vector3();
  private readonly raincoatTargetScratch = new THREE.Vector3();

  // Phase 3: Worn Dark-Red Retroreflective Floor Evacuation Decals (InstancedMesh = 1 Draw Call) + Po Lam Dawn Glow
  private readonly redArrowGroup = new THREE.Group();
  private readonly redArrowMat: THREE.MeshStandardMaterial;
  private readonly dawnGlowMesh: THREE.Mesh;

  constructor(mapData: MCPFreshMapData, textures: TextureFactory) {
    this.mapData = mapData;

    // 1. Betrayed 3D Floorplan Lightbox Overlay (hidden until Phase 1)
    this.betrayedFloorplanMesh = this.buildBetrayedFloorplanMesh();
    this.betrayedFloorplanMesh.visible = false;
    this.root.add(this.betrayedFloorplanMesh);

    // 2. Animated M102 Thai Fu Roller Shutter (starts half-open, silently drops shut in Phase 1)
    const shutterSet = textures.getRollerShutterSet();
    const m102Mat = new THREE.MeshStandardMaterial({
      map: shutterSet.map,
      normalMap: shutterSet.normalMap,
      normalScale: new THREE.Vector2(0.85, 0.85),
      roughnessMap: shutterSet.ormMap,
      metalnessMap: shutterSet.ormMap,
      roughness: 0.72,
      metalness: 0.78,
    });
    this.m102ShutterMesh = new THREE.Mesh(new THREE.BoxGeometry(0.08, 2.4, 5.6), m102Mat);
    this.m102ShutterMesh.position.set(31.92, 2.42 - (2.4 * this.m102ShutterRatio) * 0.5, 13.5);
    this.m102ShutterMesh.scale.set(1, this.m102ShutterRatio, 1);
    this.root.add(this.m102ShutterMesh);

    // 3. Dynamic Low-FPS Monochrome Overhead CCTV Overlay recessed inside the 3D TCL Monitor Bezels
    this.cctvCanvas = document.createElement('canvas');
    this.cctvCanvas.width = 512;
    this.cctvCanvas.height = 256;
    const ctx = this.cctvCanvas.getContext('2d');
    if (!ctx) throw new Error('CCTV 2D Canvas unavailable');
    this.cctvCtx = ctx;

    this.cctvTexture = new THREE.CanvasTexture(this.cctvCanvas);
    this.cctvTexture.colorSpace = THREE.SRGBColorSpace;
    this.cctvTexture.minFilter = THREE.LinearFilter;

    const cctvMat = new THREE.MeshBasicMaterial({
      map: this.cctvTexture,
    });
    const tclCenter = new THREE.Vector3(18.1, 3.16, 9.5);
    for (let i = 0; i < 3; i++) {
      const offset = (i - 1) * 1.58;
      const angle = 0.28 + (i - 1) * -0.08;
      const mx = tclCenter.x + offset * Math.cos(0.28);
      const mz = tclCenter.z - offset * Math.sin(0.28);
      const sinA = Math.sin(angle);
      const cosA = Math.cos(angle);

      const frontPlane = new THREE.Mesh(new THREE.PlaneGeometry(1.436, 0.836), cctvMat);
      frontPlane.position.set(mx + 0.0445 * sinA, tclCenter.y, mz + 0.0445 * cosA);
      frontPlane.rotation.y = angle;
      this.cctvGroup.add(frontPlane);

      const backPlane = new THREE.Mesh(new THREE.PlaneGeometry(1.436, 0.836), cctvMat);
      backPlane.position.set(mx - 0.0445 * sinA, tclCenter.y, mz - 0.0445 * cosA);
      backPlane.rotation.y = angle + Math.PI;
      this.cctvGroup.add(backPlane);
    }
    this.cctvGroup.visible = false;
    this.root.add(this.cctvGroup);

    // 4. Shadowy Hong Kong Butcher Silhouette down 日豐豆品 Narrow Alley (2.5D Photorealistic Cutout, ZERO chess-piece primitives!)
    this.buildRaincoatFigure(textures);
    this.raincoatGroup.visible = false;
    this.root.add(this.raincoatGroup);

    // 5. Phase 3 Worn Scuffed Dark-Red Retroreflective Floor Evacuation Decals (管理處 -> 西南角緊急出口)
    const decalAtlas = textures.getButcherDecalAtlas();
    this.redArrowMat = new THREE.MeshStandardMaterial({
      map: decalAtlas.map,
      normalMap: decalAtlas.normalMap,
      normalScale: new THREE.Vector2(0.55, 0.55),
      roughnessMap: decalAtlas.ormMap,
      metalnessMap: decalAtlas.ormMap,
      color: '#B8343A',
      emissive: new THREE.Color('#7E0E16'),
      emissiveIntensity: 0.42,
      roughness: 0.42,
      metalness: 0.22,
      transparent: true,
      opacity: 0.84,
      depthWrite: false,
      polygonOffset: true,
      polygonOffsetFactor: -2,
      polygonOffsetUnits: -2,
    });
    this.buildRedFloorArrowRoute(decalAtlas.uvMap['worn_red_exit_decal']);
    this.redArrowGroup.visible = false;
    this.root.add(this.redArrowGroup);

    // 6. Early-Morning Po Lam Dawn Glow behind Southwest Emergency Exit
    const dawnMat = new THREE.MeshBasicMaterial({
      color: '#DCEBFF',
      transparent: true,
      opacity: 0.0,
      side: THREE.DoubleSide,
    });
    this.dawnGlowMesh = new THREE.Mesh(new THREE.PlaneGeometry(1.32, 2.2), dawnMat);
    this.dawnGlowMesh.position.set(0.18, 1.12, 21.8);
    this.dawnGlowMesh.rotation.y = Math.PI / 2;
    this.dawnGlowMesh.visible = false;
    this.root.add(this.dawnGlowMesh);
  }

  private buildBetrayedFloorplanMesh(): THREE.Mesh {
    const c = document.createElement('canvas');
    c.width = 512;
    c.height = 512;
    const ctx = c.getContext('2d')!;

    // Aged anti-blowout acrylic backing so flashlight never washes out map text
    ctx.fillStyle = '#ACA79C';
    ctx.fillRect(0, 0, 512, 512);
    const grime = ctx.createRadialGradient(256, 256, 80, 256, 256, 360);
    grime.addColorStop(0, 'rgba(20, 18, 16, 0.0)');
    grime.addColorStop(1, 'rgba(20, 16, 14, 0.36)');
    ctx.fillStyle = grime;
    ctx.fillRect(0, 0, 512, 512);

    ctx.fillStyle = '#9A181E';
    ctx.fillRect(24, 24, 72, 34);
    ctx.fillStyle = '#ECE8DE';
    ctx.font = `900 24px ${CJK_FONT}`;
    ctx.fillText('←', 48, 49);

    ctx.fillStyle = '#181A1C';
    ctx.font = `700 22px ${CJK_FONT}`;
    ctx.fillText('尚鮮市場 01:44 AM 平面圖', 112, 48);

    // Simplified color zones (desaturated for realistic midnight readability)
    ctx.fillStyle = '#A87D16';
    ctx.fillRect(72, 118, 240, 32);
    ctx.fillStyle = '#6E7F1E';
    ctx.fillRect(72, 166, 232, 92);
    ctx.fillStyle = '#487482';
    ctx.fillRect(54, 274, 164, 72);
    ctx.fillStyle = '#A4546B';
    ctx.fillRect(326, 142, 112, 174);

    // Highlighted 冷氣機房 box at South-Center with BETRAYED RED STAR inside!
    ctx.fillStyle = '#23272D';
    ctx.fillRect(198, 368, 122, 60);
    ctx.strokeStyle = '#C41620';
    ctx.lineWidth = 4;
    ctx.strokeRect(198, 368, 122, 60);

    ctx.fillStyle = '#ECE8DE';
    ctx.font = `700 18px ${CJK_FONT}`;
    ctx.fillText('冷氣機房', 222, 420);

    // Moved ★ inside 冷氣機房
    ctx.fillStyle = '#D41620';
    ctx.font = `900 32px ${CJK_FONT}`;
    ctx.fillText('★', 244, 398);

    // Chilling betrayed warning note beside the star
    ctx.fillStyle = '#A01018';
    ctx.font = `900 24px ${CJK_FONT}`;
    ctx.fillText('★ 佢就喺你身後條巷', 112, 470);

    const tex = new THREE.CanvasTexture(c);
    tex.colorSpace = THREE.SRGBColorSpace;
    const mat = new THREE.MeshStandardMaterial({
      map: tex,
      emissiveMap: tex,
      emissive: new THREE.Color('#D8D2C6'),
      emissiveIntensity: 0.32,
      roughness: 0.62,
      metalness: 0.04,
    });
    const mesh = new THREE.Mesh(new THREE.PlaneGeometry(1.36, 1.06), mat);
    mesh.position.set(27.67, 1.48, 5.0);
    mesh.rotation.y = Math.PI / 2;
    return mesh;
  }

  private buildRaincoatFigure(textures: TextureFactory): void {
    // 100% solid opaque 3D sculpted hooded midnight butcher (ZERO transparent 2D cutout holes!)
    const steelSet = textures.getStainlessSteelSet();
    const darkRubberMat = new THREE.MeshStandardMaterial({
      map: steelSet.map,
      normalMap: steelSet.normalMap,
      normalScale: new THREE.Vector2(0.45, 0.45),
      color: '#111316',
      roughness: 0.88,
      metalness: 0.06,
    });
    const wetApronMat = new THREE.MeshStandardMaterial({
      map: steelSet.map,
      normalMap: steelSet.normalMap,
      normalScale: new THREE.Vector2(0.65, 0.65),
      color: '#1E0D0E', // Damp dark blood-soaked matte rubber butcher apron
      roughness: 0.34,
      metalness: 0.08,
    });
    const pitchFaceMat = new THREE.MeshStandardMaterial({
      color: '#040507',
      roughness: 0.98,
      metalness: 0.0,
    });
    const cleaverMat = new THREE.MeshStandardMaterial({
      map: steelSet.map,
      normalMap: steelSet.normalMap,
      color: '#9BA2A8',
      roughness: 0.24,
      metalness: 0.90,
    });
    const bloodTipMat = new THREE.MeshStandardMaterial({
      color: '#4E0406',
      roughness: 0.06,
      metalness: 0.12,
    });

    const bodyGroup = new THREE.Group();
    bodyGroup.userData.isSolid3DButcher = true;

    // Sculpted draped raincoat torso & flared lower coat (LatheGeometry with organic folds)
    const coatPts = [
      new THREE.Vector2(0.32, 0.24),
      new THREE.Vector2(0.28, 0.62),
      new THREE.Vector2(0.24, 1.02),
      new THREE.Vector2(0.27, 1.36),
      new THREE.Vector2(0.21, 1.48),
      new THREE.Vector2(0.11, 1.54),
    ];
    const coatGeo = new THREE.LatheGeometry(coatPts, 14);
    const cPos = coatGeo.getAttribute('position');
    for (let i = 0; i < cPos.count; i++) {
      const x = cPos.getX(i);
      const y = cPos.getY(i);
      const z = cPos.getZ(i);
      const ang = Math.atan2(z, x);
      const fold = 1.0 + 0.06 * Math.sin(ang * 5.0 + y * 3.0);
      cPos.setXYZ(i, x * 1.08 * fold, y, z * 0.78 * fold);
    }
    coatGeo.computeVertexNormals();
    bodyGroup.add(new THREE.Mesh(coatGeo, darkRubberMat));

    // Wet dark rubber butcher apron front shield
    const apronGeo = new THREE.CylinderGeometry(0.21, 0.25, 1.06, 12, 1, false, -Math.PI * 0.42, Math.PI * 0.84);
    const apronMesh = new THREE.Mesh(apronGeo, wetApronMat);
    apronMesh.position.set(0, 0.92, 0.04);
    bodyGroup.add(apronMesh);

    // Solid opaque hunched hood + recessed pitch-black face core (zero transparency!)
    const hoodGeo = new THREE.SphereGeometry(0.165, 14, 12);
    hoodGeo.scale(0.95, 1.18, 1.12);
    const hoodMesh = new THREE.Mesh(hoodGeo, darkRubberMat);
    hoodMesh.position.set(0, 1.65, -0.02);
    hoodMesh.rotation.x = 0.22;
    bodyGroup.add(hoodMesh);

    const faceCore = new THREE.Mesh(new THREE.SphereGeometry(0.115, 10, 10), pitchFaceMat);
    faceCore.position.set(0, 1.62, 0.06);
    bodyGroup.add(faceCore);

    // Heavy wet rubber boots + trouser legs grounded at y = 0
    for (const sx of [-0.11, 0.11]) {
      const boot = new THREE.Mesh(new THREE.CylinderGeometry(0.062, 0.072, 0.42, 10), darkRubberMat);
      boot.position.set(sx, 0.21, 0.0);
      bodyGroup.add(boot);
      const foot = new THREE.Mesh(new THREE.BoxGeometry(0.11, 0.08, 0.22), darkRubberMat);
      foot.position.set(sx, 0.04, 0.05);
      bodyGroup.add(foot);
    }

    // Broad drooping arms (left arm hanging heavy, right arm clutching bloodstained butcher cleaver)
    const leftArm = new THREE.Mesh(new THREE.CapsuleGeometry(0.062, 0.56, 6, 10), darkRubberMat);
    leftArm.position.set(-0.27, 1.12, 0.03);
    leftArm.rotation.z = 0.14;
    bodyGroup.add(leftArm);

    const rightArm = new THREE.Mesh(new THREE.CapsuleGeometry(0.062, 0.56, 6, 10), darkRubberMat);
    rightArm.position.set(0.27, 1.10, 0.06);
    rightArm.rotation.set(-0.16, 0, -0.12);
    bodyGroup.add(rightArm);

    // 3D Stainless Butcher Cleaver with glistening blood-dipped blade edge in right hand
    const blade = new THREE.Mesh(new THREE.BoxGeometry(0.012, 0.26, 0.11), cleaverMat);
    blade.position.set(0.30, 0.66, 0.16);
    blade.rotation.x = 0.28;
    bodyGroup.add(blade);

    const bloodEdge = new THREE.Mesh(new THREE.BoxGeometry(0.014, 0.13, 0.055), bloodTipMat);
    bloodEdge.position.set(0.30, 0.58, 0.19);
    bloodEdge.rotation.x = 0.28;
    bodyGroup.add(bloodEdge);

    this.raincoatGroup.add(bodyGroup);
  }

  private buildRedFloorArrowRoute(uvRect: UVRect): void {
    // Flush worn scuffed dark-red retroreflective floor evacuation decals from 管理處 (10.5, 20.4) -> 西南角緊急出口 (1.2, 21.8)
    const arrows: Array<{ x: number; z: number; rotY: number }> = [
      { x: 10.5, z: 20.4, rotY: Math.PI },
      { x: 8.6, z: 20.4, rotY: Math.PI },
      { x: 6.7, z: 20.4, rotY: Math.PI },
      { x: 4.8, z: 20.4, rotY: Math.PI },
      { x: 2.9, z: 20.4, rotY: Math.PI * 0.72 },
      { x: 2.05, z: 21.4, rotY: Math.PI },
    ];

    const geo = new THREE.PlaneGeometry(0.68, 0.68);
    remapUV(geo, uvRect);
    geo.rotateX(-Math.PI / 2);
    const inst = new THREE.InstancedMesh(geo, this.redArrowMat, arrows.length);
    inst.renderOrder = 2;
    const dummy = new THREE.Object3D();
    arrows.forEach((a, i) => {
      dummy.position.set(a.x, 0.0045, a.z);
      dummy.rotation.set(0, a.rotY, 0);
      dummy.scale.set(1, 1, 1);
      dummy.updateMatrix();
      inst.setMatrixAt(i, dummy.matrix);
    });
    inst.instanceMatrix.needsUpdate = true;
    this.redArrowGroup.add(inst);
  }

  /**
   * Uses three-mesh-bvh line-of-sight occlusion + camera view frustum dot product
   * to test whether the player is actively staring at the raincoat silhouette.
   */
  public checkPlayerLookingAtRaincoat(
    camera: THREE.PerspectiveCamera,
    collider: BVHCollisionWorld,
    director: MarketDirector
  ): boolean {
    const wp = director.getCurrentRaincoatWaypoint();
    if (!wp) return false;

    this.raincoatTargetScratch.set(wp.x, 1.35, wp.z);
    this.toRaincoatScratch.subVectors(this.raincoatTargetScratch, camera.position);
    const dist = this.toRaincoatScratch.length();
    if (dist > 16.0 || dist < 0.8) return false;

    this.toRaincoatScratch.divideScalar(dist);
    camera.getWorldDirection(this.camDirScratch);
    const dot = this.camDirScratch.dot(this.toRaincoatScratch);
    if (dot < 0.82) return false;

    return collider.hasLineOfSight(camera.position, this.raincoatTargetScratch);
  }

  /**
   * Per-frame visual synchronization driven by MarketDirector state.
   */
  public update(
    dt: number,
    elapsedSec: number,
    director: MarketDirector,
    playerX: number,
    playerZ: number
  ): void {
    // 1. Betrayed 3D Entrance Floorplan Lightbox
    this.betrayedFloorplanMesh.visible = director.floorplanBetrayed;

    // 2. M102 Silent Roller Shutter smooth drop (0.42 -> 1.0)
    const targetShutter = director.m102ShutterDropped ? 1.0 : 0.42;
    if (Math.abs(this.m102ShutterRatio - targetShutter) > 0.004) {
      this.m102ShutterRatio = THREE.MathUtils.lerp(
        this.m102ShutterRatio,
        targetShutter,
        Math.min(1, dt * 2.2)
      );
      this.m102ShutterMesh.scale.set(1, this.m102ShutterRatio, 1);
      this.m102ShutterMesh.position.y = 2.42 - (2.4 * this.m102ShutterRatio) * 0.5;
    }

    // 3. Phase 2 Low-FPS (~4 FPS) B&W Overhead CCTV Feed on the 3 Blue TCL Screens
    this.cctvGroup.visible = director.cctvActive && director.phase < 4;
    if (this.cctvGroup.visible && elapsedSec - this.lastCctvDrawTime >= 0.25) {
      this.lastCctvDrawTime = elapsedSec;
      this.renderCctvFrame(elapsedSec, playerX, playerZ, director.cctvRedDot.x, director.cctvRedDot.z);
    }

    // 4. Phase 2 Raincoat Shadow Silhouette down 日豐豆品 Narrow Alley
    const wp = director.getCurrentRaincoatWaypoint();
    if (wp && director.phase === 2) {
      this.raincoatGroup.visible = true;
      this.raincoatGroup.position.set(wp.x, 0, wp.z);
      // Face toward player silently with eerie subtle breathing sway
      this.raincoatGroup.rotation.y = Math.atan2(playerX - wp.x, playerZ - wp.z);
      this.raincoatGroup.rotation.z = Math.sin(elapsedSec * 0.85) * 0.014;
      const breath = 1.0 + Math.sin(elapsedSec * 1.45) * 0.012;
      this.raincoatGroup.scale.set(1.0, breath, 1.0);
    } else {
      this.raincoatGroup.visible = false;
    }

    // 5. Phase 3 Worn Dark-Red Retroreflective Floor Evacuation Decals catching crimson emergency pulse
    this.redArrowGroup.visible = director.redEmergencyActive && director.phase === 3;
    if (this.redArrowGroup.visible) {
      const wave = 0.5 + 0.5 * Math.sin(elapsedSec * 3.2);
      this.redArrowMat.emissiveIntensity = 0.24 + 0.36 * wave;
      this.redArrowMat.opacity = 0.72 + 0.16 * wave;
    }

    // 6. Phase 4 Dawn Escape Glow at Southwest Emergency Exit
    if (director.phase === 4) {
      this.dawnGlowMesh.visible = true;
      const mat = this.dawnGlowMesh.material as THREE.MeshBasicMaterial;
      mat.opacity = Math.min(0.92, mat.opacity + dt * 0.9);
    }
  }

  /**
   * Draws low-framerate grainy B&W top-down CCTV footage of MCP Fresh aisles,
   * the player's live white blip, and the trailing crimson red dot behind them.
   */
  private renderCctvFrame(
    elapsedSec: number,
    px: number,
    pz: number,
    rx: number,
    rz: number
  ): void {
    const ctx = this.cctvCtx;
    const W = this.cctvCanvas.width;
    const H = this.cctvCanvas.height;
    const sx = W / this.mapData.meta.dimensions.width;
    const sz = H / this.mapData.meta.dimensions.depth;

    ctx.fillStyle = '#0D1012';
    ctx.fillRect(0, 0, W, H);

    // Subtle monochrome market aisle grid
    ctx.strokeStyle = 'rgba(200, 210, 215, 0.12)';
    ctx.lineWidth = 1;
    for (let x = 0; x <= W; x += 32) {
      ctx.beginPath();
      ctx.moveTo(x, 0);
      ctx.lineTo(x, H);
      ctx.stroke();
    }
    for (let y = 0; y <= H; y += 32) {
      ctx.beginPath();
      ctx.moveTo(0, y);
      ctx.lineTo(W, y);
      ctx.stroke();
    }

    // Market stall blocks in grainy CCTV grey
    ctx.fillStyle = '#2B3034';
    for (const blk of this.mapData.blocks) {
      const b = blk.bounds;
      ctx.fillRect(b.minX * sx, b.minZ * sz, (b.maxX - b.minX) * sx, (b.maxZ - b.minZ) * sz);
    }

    // Player live white light dot
    ctx.fillStyle = '#F2F8FF';
    ctx.beginPath();
    ctx.arc(px * sx, pz * sz, 5.5, 0, Math.PI * 2);
    ctx.fill();

    // Trailing red dot slowly following behind the player!
    ctx.fillStyle = '#FF2030';
    ctx.beginPath();
    ctx.arc(rx * sx, rz * sz, 6.0, 0, Math.PI * 2);
    ctx.fill();
    ctx.strokeStyle = 'rgba(255, 32, 48, 0.45)';
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.arc(rx * sx, rz * sz, 10 + (elapsedSec % 1) * 4, 0, Math.PI * 2);
    ctx.stroke();

    // CCTV CRT scanlines + timestamp HUD
    ctx.fillStyle = 'rgba(0, 0, 0, 0.25)';
    for (let y = 0; y < H; y += 4) {
      ctx.fillRect(0, y, W, 1);
    }
    ctx.fillStyle = '#D8E0E5';
    ctx.font = '700 16px monospace';
    ctx.fillText('CAM-02  MCP FRESH  01:44 AM', 14, 24);
    if (Math.floor(elapsedSec * 2) % 2 === 0) {
      ctx.fillStyle = '#FF2A36';
      ctx.fillText('● REC', W - 78, 24);
    }

    this.cctvTexture.needsUpdate = true;
  }

  public getWaypointCount(): number {
    return RAINCOAT_WAYPOINTS.length;
  }
}
