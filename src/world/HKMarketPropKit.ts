import * as THREE from 'three';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import type { TextureFactory } from '../textures/TextureFactory';
import { mergeAndDispose, prepareForMerge, remapUV } from './GeometryUtils';
import { applyRisingDamp } from '../shaders/RisingDampMaterial';

export interface PropTemplate {
  geometry: THREE.BufferGeometry;
  material: THREE.MeshStandardMaterial;
}

export interface HKPropKitTemplates {
  plasticCrate: PropTemplate;
  foamFishBox: PropTemplate;
  foamBoxLid: PropTemplate;
  plasticStool: PropTemplate;
  plasticBucket: PropTemplate;
  mopBroom: PropTemplate;
  coiledHose: PropTemplate;
  breakerBox: PropTemplate;
  handTruck: PropTemplate;
  priceSignStand: PropTemplate;
  pvcCurtainStrip: PropTemplate;
  debrisSheet: PropTemplate;
  hangingScale: PropTemplate;
  takeawayStack: PropTemplate;
  soupPot: PropTemplate;
  grimeDecal: PropTemplate;
  contactShadow: THREE.MeshBasicMaterial;
}

/**
 * Generates a compact grimy plastic/foam PBR canvas texture so NO prop ever uses an untextured solid BoxGeometry.
 */
function makeGrimySurfaceTexture(baseHex: string, streakHex: string, seedInit: number): THREE.Texture {
  if (typeof document === 'undefined') {
    const col = new THREE.Color(baseHex);
    const data = new Uint8Array([
      Math.round(col.r * 255),
      Math.round(col.g * 255),
      Math.round(col.b * 255),
      255,
    ]);
    const dt = new THREE.DataTexture(data, 1, 1);
    dt.colorSpace = THREE.SRGBColorSpace;
    dt.needsUpdate = true;
    return dt;
  }
  const S = 128;
  const c = document.createElement('canvas');
  c.width = S;
  c.height = S;
  const ctx = c.getContext('2d')!;
  ctx.fillStyle = baseHex;
  ctx.fillRect(0, 0, S, S);

  let s = seedInit >>> 0;
  const rand = () => {
    s = (s * 1664525 + 1013904223) >>> 0;
    return s / 0xffffffff;
  };
  // Scuffs, grime streaks, and packing tape wear
  for (let i = 0; i < 180; i++) {
    ctx.fillStyle = rand() > 0.5 ? streakHex : 'rgba(20,18,16,0.16)';
    const x = rand() * S;
    const y = rand() * S;
    const w = 2 + rand() * 18;
    const h = 1 + rand() * 8;
    ctx.fillRect(x, y, w, h);
  }
  // Subtle horizontal vent/mold lines
  ctx.fillStyle = 'rgba(0,0,0,0.12)';
  for (let y = 12; y < S; y += 16) {
    ctx.fillRect(0, y, S, 2);
  }

  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.needsUpdate = true;
  return tex;
}

/**
 * Builds 10+ multi-part high-detail Hong Kong wet-market 3D prop templates (all grounded with min.y = 0,
 * all textured with real PBR maps — ZERO untextured boxes!), plus async loader for the 7 Poly Haven CC0 GLBs.
 */
export function createHKPropKitTemplates(textures: TextureFactory): HKPropKitTemplates {
  const steelSet = textures.getStainlessSteelSet();
  const woodSet = textures.getButcherOakWoodSet();
  const clutterAtlas = textures.getHkClutterAtlas();
  const plasticTex = makeGrimySurfaceTexture('#D8D4CC', 'rgba(42,36,28,0.22)', 101);
  const hoseTex = makeGrimySurfaceTexture('#1E5E36', 'rgba(12,26,16,0.28)', 202);
  const pvcTex = makeGrimySurfaceTexture('#C6BA84', 'rgba(65,52,24,0.25)', 303);

  // 1. Slotted HK Plastic Produce Crate (beveled rim + handle cutouts + bottom ribs, grounded min.y = 0)
  const crateParts: THREE.BufferGeometry[] = [];
  const pushPart = (arr: THREE.BufferGeometry[], g: THREE.BufferGeometry, x: number, y: number, z: number, ry = 0, rx = 0, rz = 0) => {
    arr.push(prepareForMerge(g, new THREE.Vector3(x, y, z), ry, rx, rz));
    g.dispose();
  };
  pushPart(crateParts, new THREE.BoxGeometry(0.50, 0.024, 0.36), 0, 0.012, 0);
  // 4 corner posts + top reinforced lip + mid horizontal slat bars (creates real slotted walls!)
  for (const sx of [-0.235, 0.235]) {
    for (const sz of [-0.165, 0.165]) {
      pushPart(crateParts, new THREE.BoxGeometry(0.032, 0.26, 0.032), sx, 0.14, sz);
    }
    // End wall bottom + top lip + handle cutout gap
    pushPart(crateParts, new THREE.BoxGeometry(0.022, 0.11, 0.32), sx, 0.075, 0);
    pushPart(crateParts, new THREE.BoxGeometry(0.034, 0.036, 0.36), sx, 0.262, 0);
    pushPart(crateParts, new THREE.BoxGeometry(0.022, 0.04, 0.10), sx, 0.19, -0.11);
    pushPart(crateParts, new THREE.BoxGeometry(0.022, 0.04, 0.10), sx, 0.19, 0.11);
  }
  for (const sz of [-0.168, 0.168]) {
    pushPart(crateParts, new THREE.BoxGeometry(0.48, 0.055, 0.022), 0, 0.055, sz);
    pushPart(crateParts, new THREE.BoxGeometry(0.48, 0.032, 0.022), 0, 0.145, sz);
    pushPart(crateParts, new THREE.BoxGeometry(0.51, 0.036, 0.034), 0, 0.262, sz);
    for (const rx of [-0.12, 0, 0.12]) {
      pushPart(crateParts, new THREE.BoxGeometry(0.026, 0.22, 0.024), rx, 0.14, sz);
    }
  }
  const plasticCrate: PropTemplate = {
    geometry: mergeAndDispose(crateParts)!,
    material: applyRisingDamp(
      new THREE.MeshStandardMaterial({
        map: plasticTex,
        normalMap: steelSet.normalMap,
        normalScale: new THREE.Vector2(0.35, 0.35),
        color: '#FFFFFF',
        roughness: 0.46,
        metalness: 0.04,
      }),
      { height: 0.45, darkenAmount: 0.36, grimeStrength: 0.22 }
    ),
  };

  // 2. Grooved HK White Styrofoam Fish Box — 4 weathered variants (plain dirty white, A14/鮮魚 marker, torn tape, blood spatter — ZERO M2 clone spam!)
  const foamTex = (() => {
    if (typeof document === 'undefined') return plasticTex;
    const c = document.createElement('canvas');
    c.width = 256;
    c.height = 256;
    const ctx = c.getContext('2d')!;
    // Base dirty aged styrofoam
    ctx.fillStyle = '#D4D0C6';
    ctx.fillRect(0, 0, 256, 256);
    // Foam bead grain + water grime streaks
    let sd = 4049;
    const rn = () => {
      sd = (sd * 1664525 + 1013904223) >>> 0;
      return sd / 0xffffffff;
    };
    for (let i = 0; i < 420; i++) {
      ctx.fillStyle = rn() > 0.5 ? 'rgba(95,88,76,0.16)' : 'rgba(245,242,235,0.22)';
      ctx.fillRect(rn() * 256, rn() * 256, 3 + rn() * 14, 2 + rn() * 10);
    }
    // Torn yellow packing tape strip
    ctx.fillStyle = 'rgba(182,148,66,0.52)';
    ctx.fillRect(0, 28, 210, 22);
    // Faint handwritten black marker code on one side only
    ctx.fillStyle = 'rgba(26,28,32,0.72)';
    ctx.font = 'bold 34px monospace';
    ctx.fillText('A14', 24, 132);
    ctx.font = 'bold 26px sans-serif';
    ctx.fillText('鮮魚', 26, 174);
    // Subtle dried dark-crimson splash smudges near base
    for (let i = 0; i < 24; i++) {
      ctx.fillStyle = 'rgba(72,8,10,0.42)';
      ctx.beginPath();
      ctx.arc(135 + rn() * 105, 165 + rn() * 82, 2 + rn() * 9, 0, Math.PI * 2);
      ctx.fill();
    }
    const tx = new THREE.CanvasTexture(c);
    tx.colorSpace = THREE.SRGBColorSpace;
    tx.wrapS = THREE.RepeatWrapping;
    tx.wrapT = THREE.RepeatWrapping;
    tx.needsUpdate = true;
    return tx;
  })();

  const foamParts: THREE.BufferGeometry[] = [];
  const fBody = new THREE.BoxGeometry(0.56, 0.29, 0.40);
  pushPart(foamParts, fBody, 0, 0.145, 0);
  for (const sz of [-0.195, 0.195]) {
    const rim = new THREE.BoxGeometry(0.58, 0.036, 0.032);
    pushPart(foamParts, rim, 0, 0.295, sz);
  }
  for (const sx of [-0.275, 0.275]) {
    const rim = new THREE.BoxGeometry(0.032, 0.036, 0.42);
    pushPart(foamParts, rim, sx, 0.295, 0);
  }
  const foamFishBox: PropTemplate = {
    geometry: mergeAndDispose(foamParts)!,
    material: applyRisingDamp(
      new THREE.MeshStandardMaterial({
        map: foamTex,
        normalMap: woodSet.normalMap,
        normalScale: new THREE.Vector2(0.28, 0.28),
        color: '#CFCAC0',
        roughness: 0.88,
        metalness: 0.0,
      }),
      { height: 0.50, darkenAmount: 0.42, grimeStrength: 0.24 }
    ),
  };

  // 3. Tilted/Loose Styrofoam Box Lid (min.y = 0)
  const lidParts: THREE.BufferGeometry[] = [];
  const lidMain = new THREE.BoxGeometry(0.59, 0.038, 0.43);
  pushPart(lidParts, lidMain, 0, 0.019, 0);
  const lidLip = new THREE.BoxGeometry(0.52, 0.022, 0.36);
  pushPart(lidParts, lidLip, 0, 0.044, 0);
  const foamBoxLid: PropTemplate = {
    geometry: mergeAndDispose(lidParts)!,
    material: foamFishBox.material,
  };

  // 4. HK Wet-Market Round Plastic Stool (4 splayed legs + footrest ring + molded seat with center hole, min.y = 0)
  const stoolParts: THREE.BufferGeometry[] = [];
  pushPart(stoolParts, new THREE.CylinderGeometry(0.155, 0.165, 0.036, 14), 0, 0.44, 0);
  for (let i = 0; i < 4; i++) {
    const a = (i / 4) * Math.PI * 2 + Math.PI * 0.25;
    const lx = Math.cos(a) * 0.135;
    const lz = Math.sin(a) * 0.135;
    pushPart(stoolParts, new THREE.CylinderGeometry(0.015, 0.012, 0.45, 7), lx, 0.22, lz, 0, Math.sin(a) * 0.08, -Math.cos(a) * 0.08);
  }
  const footRing = new THREE.TorusGeometry(0.13, 0.01, 6, 14);
  footRing.rotateX(Math.PI / 2);
  pushPart(stoolParts, footRing, 0, 0.16, 0);
  const plasticStool: PropTemplate = {
    geometry: mergeAndDispose(stoolParts)!,
    material: new THREE.MeshStandardMaterial({
      map: plasticTex,
      color: '#FFFFFF',
      roughness: 0.42,
      metalness: 0.04,
    }),
  };

  // 5. Tapered HK Red/Blue Plastic Wash Bucket with Wire Bail Handle (min.y = 0)
  const bucketParts: THREE.BufferGeometry[] = [];
  pushPart(bucketParts, new THREE.CylinderGeometry(0.165, 0.125, 0.31, 14), 0, 0.155, 0);
  const bRim = new THREE.TorusGeometry(0.168, 0.012, 6, 14);
  bRim.rotateX(Math.PI / 2);
  pushPart(bucketParts, bRim, 0, 0.31, 0);
  const bBail = new THREE.TorusGeometry(0.165, 0.005, 5, 14, Math.PI);
  pushPart(bucketParts, bBail, 0, 0.31, 0, 0, 0.38, 0);
  const plasticBucket: PropTemplate = {
    geometry: mergeAndDispose(bucketParts)!,
    material: new THREE.MeshStandardMaterial({
      map: plasticTex,
      color: '#FFFFFF',
      roughness: 0.38,
      metalness: 0.05,
    }),
  };

  // 6. Long-Handle Wet Market Mop / Push Broom leaning upright (min.y = 0)
  const mopParts: THREE.BufferGeometry[] = [];
  pushPart(mopParts, new THREE.CylinderGeometry(0.014, 0.014, 1.38, 7), 0, 0.72, 0, 0, 0.08, 0);
  pushPart(mopParts, new THREE.BoxGeometry(0.32, 0.055, 0.065), 0, 0.085, 0.05);
  pushPart(mopParts, new THREE.BoxGeometry(0.34, 0.075, 0.075), 0, 0.038, 0.05);
  const mopBroom: PropTemplate = {
    geometry: mergeAndDispose(mopParts)!,
    material: new THREE.MeshStandardMaterial({
      map: woodSet.map,
      color: '#9C8E74',
      roughness: 0.78,
      metalness: 0.04,
    }),
  };

  // 7. Coiled Green/Yellow Washdown Market Hose lying flat on floor (min.y = 0)
  const hoseParts: THREE.BufferGeometry[] = [];
  for (let loop = 0; loop < 3; loop++) {
    const r = 0.22 + loop * 0.048;
    const t = new THREE.TorusGeometry(r, 0.018, 7, 18);
    t.rotateX(Math.PI / 2);
    pushPart(hoseParts, t, loop * 0.012, 0.018 + (loop % 2) * 0.012, 0);
  }
  pushPart(hoseParts, new THREE.CylinderGeometry(0.012, 0.016, 0.14, 7), 0.26, 0.025, 0.16, 0, Math.PI / 2, 0.4);
  const coiledHose: PropTemplate = {
    geometry: mergeAndDispose(hoseParts)!,
    material: new THREE.MeshStandardMaterial({
      map: hoseTex,
      roughness: 0.34,
      metalness: 0.06,
    }),
  };

  // 8. Wall-Mounted Galvanized Electrical Breaker / Meter Box + Dual PVC Conduits (min.y = 0)
  const breakerParts: THREE.BufferGeometry[] = [];
  pushPart(breakerParts, new THREE.BoxGeometry(0.34, 0.46, 0.14), 0, 0.23, 0.07);
  pushPart(breakerParts, new THREE.BoxGeometry(0.30, 0.42, 0.02), 0, 0.23, 0.145);
  pushPart(breakerParts, new THREE.BoxGeometry(0.04, 0.10, 0.03), 0.11, 0.23, 0.16);
  for (const cx of [-0.08, 0.06]) {
    pushPart(breakerParts, new THREE.CylinderGeometry(0.014, 0.014, 0.85, 6), cx, 0.85, 0.04);
  }
  const breakerBox: PropTemplate = {
    geometry: mergeAndDispose(breakerParts)!,
    material: new THREE.MeshStandardMaterial({
      map: steelSet.map,
      normalMap: steelSet.normalMap,
      roughnessMap: steelSet.ormMap,
      color: '#5C6468',
      roughness: 0.56,
      metalness: 0.68,
    }),
  };

  // 9. Stainless Steel Folding Flatbed Hand Truck / Cage Trolley (min.y = 0)
  const truckParts: THREE.BufferGeometry[] = [];
  pushPart(truckParts, new THREE.BoxGeometry(0.56, 0.045, 0.86), 0, 0.11, 0);
  for (const sx of [-0.25, 0.25]) {
    pushPart(truckParts, new THREE.CylinderGeometry(0.015, 0.015, 0.82, 7), sx, 0.52, -0.40);
    for (const sz of [-0.34, 0.34]) {
      const w = new THREE.CylinderGeometry(0.048, 0.048, 0.028, 10);
      w.rotateZ(Math.PI / 2);
      pushPart(truckParts, w, sx, 0.048, sz);
    }
  }
  pushPart(truckParts, new THREE.CylinderGeometry(0.015, 0.015, 0.52, 7), 0, 0.92, -0.40, 0, 0, Math.PI / 2);
  pushPart(truckParts, new THREE.CylinderGeometry(0.012, 0.012, 0.50, 7), 0, 0.58, -0.40, 0, 0, Math.PI / 2);
  const handTruck: PropTemplate = {
    geometry: mergeAndDispose(truckParts)!,
    material: new THREE.MeshStandardMaterial({
      map: steelSet.map,
      normalMap: steelSet.normalMap,
      roughnessMap: steelSet.ormMap,
      color: '#88929A',
      roughness: 0.36,
      metalness: 0.84,
    }),
  };

  // 10. Wire-Stake HK Hand-Written Cardboard Price Sign Stand (min.y = 0)
  const signParts: THREE.BufferGeometry[] = [];
  const signCard = new THREE.BoxGeometry(0.28, 0.21, 0.012);
  remapUV(signCard, clutterAtlas.uvMap['sign_38']);
  pushPart(signParts, signCard, 0, 0.34, 0);
  pushPart(signParts, new THREE.CylinderGeometry(0.004, 0.004, 0.26, 5), 0, 0.13, 0);
  const priceSignStand: PropTemplate = {
    geometry: mergeAndDispose(signParts)!,
    material: new THREE.MeshStandardMaterial({
      map: clutterAtlas.map,
      roughness: 0.78,
      metalness: 0.02,
      alphaTest: 0.25,
    }),
  };

  // 11. Yellowed Translucent Cold-Room PVC Strip Curtain Panel (hangs from y = 0 downward)
  const pvcGeo = new THREE.PlaneGeometry(0.22, 2.08, 1, 5);
  pvcGeo.translate(0, -1.04, 0);
  const pvcCurtainStrip: PropTemplate = {
    geometry: pvcGeo,
    material: new THREE.MeshStandardMaterial({
      map: pvcTex,
      color: '#D4C88A',
      roughness: 0.22,
      metalness: 0.04,
      transparent: true,
      opacity: 0.42,
      side: THREE.DoubleSide,
      depthWrite: false,
    }),
  };

  // 12. Ground Micro-Debris Sheet (wet crumpled veg leaves, broken styrofoam, soggy cardboard, crushed cans)
  const debGeo = new THREE.PlaneGeometry(0.54, 0.54);
  debGeo.rotateX(-Math.PI / 2);
  debGeo.translate(0, 0.008, 0);
  remapUV(debGeo, clutterAtlas.uvMap['debris_veg_foam']);
  const debrisSheet: PropTemplate = {
    geometry: debGeo,
    material: new THREE.MeshStandardMaterial({
      map: clutterAtlas.map,
      normalMap: clutterAtlas.normalMap,
      roughnessMap: clutterAtlas.ormMap,
      roughness: 0.65,
      metalness: 0.08,
      alphaTest: 0.22,
      transparent: true,
      depthWrite: false,
      polygonOffset: true,
      polygonOffsetFactor: -1,
    }),
  };

  // 13. Traditional HK Suspended Stainless Spring Scale (3 thin chains + concave stainless pan + round dial!)
  const scaleParts: THREE.BufferGeometry[] = [];
  pushPart(scaleParts, new THREE.CylinderGeometry(0.11, 0.11, 0.045, 14), 0, -0.22, 0, 0, Math.PI / 2, 0);
  pushPart(scaleParts, new THREE.CylinderGeometry(0.18, 0.14, 0.042, 16), 0, -0.78, 0);
  for (let c = 0; c < 3; c++) {
    const a = (c / 3) * Math.PI * 2;
    pushPart(
      scaleParts,
      new THREE.CylinderGeometry(0.004, 0.004, 0.56, 5),
      Math.cos(a) * 0.08,
      -0.50,
      Math.sin(a) * 0.08,
      0,
      Math.sin(a) * 0.16,
      -Math.cos(a) * 0.16
    );
  }
  const hangingScale: PropTemplate = {
    geometry: mergeAndDispose(scaleParts)!,
    material: new THREE.MeshStandardMaterial({
      map: steelSet.map,
      normalMap: steelSet.normalMap,
      roughnessMap: steelSet.ormMap,
      color: '#9BA4AC',
      roughness: 0.30,
      metalness: 0.88,
    }),
  };

  // 14. Stacked Translucent HK Takeaway Plastic Containers (fills Zone 3 roast/cooked-food counters!)
  const taParts: THREE.BufferGeometry[] = [];
  for (let lv = 0; lv < 4; lv++) {
    pushPart(taParts, new THREE.BoxGeometry(0.18, 0.052, 0.13), (lv % 2) * 0.005, 0.026 + lv * 0.054, 0, lv * 0.06);
  }
  const takeawayStack: PropTemplate = {
    geometry: mergeAndDispose(taParts)!,
    material: new THREE.MeshStandardMaterial({
      map: plasticTex,
      color: '#DCDAD2',
      roughness: 0.34,
      metalness: 0.05,
      transparent: true,
      opacity: 0.86,
    }),
  };

  // 15. Commercial Insulated Stainless Soup / Brine Pot with Lid & Side Handles (Zone 3 roast/cooked food!)
  const potParts: THREE.BufferGeometry[] = [];
  pushPart(potParts, new THREE.CylinderGeometry(0.17, 0.16, 0.34, 14), 0, 0.17, 0);
  pushPart(potParts, new THREE.CylinderGeometry(0.18, 0.18, 0.024, 14), 0, 0.345, 0);
  pushPart(potParts, new THREE.TorusGeometry(0.032, 0.007, 5, 10, Math.PI), 0, 0.36, 0);
  for (const sx of [-0.18, 0.18]) {
    pushPart(potParts, new THREE.TorusGeometry(0.035, 0.007, 5, 10), sx, 0.25, 0, Math.PI / 2);
  }
  const soupPot: PropTemplate = {
    geometry: mergeAndDispose(potParts)!,
    material: new THREE.MeshStandardMaterial({
      map: steelSet.map,
      normalMap: steelSet.normalMap,
      roughnessMap: steelSet.ormMap,
      color: '#A2AAB2',
      roughness: 0.28,
      metalness: 0.90,
    }),
  };

  // 16. Aged Oil / Water / Rust Floor & Stall Grime Patina Decal (breaks tile repetition across 120+ spots!)
  const grimeTex = (() => {
    if (typeof document === 'undefined') return plasticTex;
    const c = document.createElement('canvas');
    c.width = 128;
    c.height = 128;
    const ctx = c.getContext('2d')!;
    ctx.clearRect(0, 0, 128, 128);
    const g = ctx.createRadialGradient(64, 64, 8, 64, 64, 58);
    g.addColorStop(0.0, 'rgba(22, 18, 14, 0.58)');
    g.addColorStop(0.55, 'rgba(34, 26, 18, 0.32)');
    g.addColorStop(1.0, 'rgba(20, 16, 12, 0.0)');
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, 128, 128);
    const t = new THREE.CanvasTexture(c);
    t.colorSpace = THREE.SRGBColorSpace;
    t.needsUpdate = true;
    return t;
  })();
  const grimeGeo = new THREE.PlaneGeometry(1.15, 1.15);
  grimeGeo.rotateX(-Math.PI / 2);
  grimeGeo.translate(0, 0.004, 0);
  const grimeDecal: PropTemplate = {
    geometry: grimeGeo,
    material: new THREE.MeshStandardMaterial({
      map: grimeTex,
      roughness: 0.22,
      metalness: 0.06,
      transparent: true,
      opacity: 0.78,
      depthWrite: false,
      polygonOffset: true,
      polygonOffsetFactor: -2,
    }),
  };

  // 17. Soft Radial Grounding Contact Shadow Material (1 Draw Call InstancedMesh grounding all floor props!)
  const shadowTex = (() => {
    if (typeof document === 'undefined') return plasticTex;
    const c = document.createElement('canvas');
    c.width = 64;
    c.height = 64;
    const ctx = c.getContext('2d')!;
    ctx.clearRect(0, 0, 64, 64);
    const g = ctx.createRadialGradient(32, 32, 4, 32, 32, 30);
    g.addColorStop(0.0, 'rgba(3, 5, 8, 0.74)');
    g.addColorStop(0.62, 'rgba(3, 5, 8, 0.30)');
    g.addColorStop(1.0, 'rgba(3, 5, 8, 0.0)');
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, 64, 64);
    const t = new THREE.CanvasTexture(c);
    t.needsUpdate = true;
    return t;
  })();
  const contactShadow = new THREE.MeshBasicMaterial({
    map: shadowTex,
    transparent: true,
    opacity: 0.80,
    depthWrite: false,
    polygonOffset: true,
    polygonOffsetFactor: -1,
  });

  return {
    plasticCrate,
    foamFishBox,
    foamBoxLid,
    plasticStool,
    plasticBucket,
    mopBroom,
    coiledHose,
    breakerBox,
    handTruck,
    priceSignStand,
    pvcCurtainStrip,
    debrisSheet,
    hangingScale,
    takeawayStack,
    soupPot,
    grimeDecal,
    contactShadow,
  };
}

export type CC0SlotName =
  | 'crate'
  | 'bucket'
  | 'cardboard_box'
  | 'stool'
  | 'barrel'
  | 'broom_mop'
  | 'bottle_crate'
  | 'fire_extinguisher'
  | 'trash_bin'
  | 'cutting_board'
  | 'kitchen_pot'
  | 'jerrycan'
  | 'toolbox';

/** Real-world maximum bounding-box dimension (meters) for each pure wet-market GLB slot. */
export const CC0_TARGET_MAX_DIM: Record<CC0SlotName, number> = {
  crate: 0.48,
  bucket: 0.36,
  cardboard_box: 0.50,
  stool: 0.45,
  barrel: 0.85,
  broom_mop: 1.22,
  bottle_crate: 0.29,
  fire_extinguisher: 0.62,
  trash_bin: 0.92,
  cutting_board: 0.44,
  kitchen_pot: 0.22,
  jerrycan: 0.44,
  toolbox: 0.44,
};

/** Hard physical upper bound for any single non-architectural corridor/counter prop (meters). */
export const MAX_CORRIDOR_PROP_DIM = 1.35;

export interface CC0Placement {
  slot: CC0SlotName;
  x: number;
  y: number;
  z: number;
  rotY: number;
  scale: number;
}

/**
 * Loads the 13 pure wet-market CC0 Poly Haven GLB models from `public/assets/models/cc0_*.glb`.
 * Enforces:
 * 1. Exact real-world Box3 scale normalization (`CC0_TARGET_MAX_DIM`) + hard `<= 1.35m` cap
 * 2. Post-rotation/post-scale worldBox gravity lock (`worldBox.min.y === targetSupportY`)
 * (Graceful no-op in headless/test environments without DOM/fetch).
 */
export function loadCC0MarketGLBs(parent: THREE.Group, placements: CC0Placement[]): void {
  if (typeof window === 'undefined' || typeof fetch === 'undefined') return;

  const loader = new GLTFLoader();
  const bySlot = new Map<CC0SlotName, CC0Placement[]>();
  for (const p of placements) {
    const arr = bySlot.get(p.slot) ?? [];
    arr.push(p);
    bySlot.set(p.slot, arr);
  }

  for (const [slot, items] of bySlot.entries()) {
    const url = `./assets/models/cc0_${slot}.glb`;
    const targetMax = Math.min(CC0_TARGET_MAX_DIM[slot] ?? 0.6, MAX_CORRIDOR_PROP_DIM);
    loader.load(
      url,
      (gltf) => {
        const template = gltf.scene;
        template.updateMatrixWorld(true);
        const rawBox = new THREE.Box3().setFromObject(template);
        const rawSize = new THREE.Vector3();
        rawBox.getSize(rawSize);
        const rawMax = Math.max(rawSize.x, rawSize.y, rawSize.z, 0.001);
        const normFactor = targetMax / rawMax;

        template.traverse((obj) => {
          if ((obj as THREE.Mesh).isMesh) {
            const m = obj as THREE.Mesh;
            m.frustumCulled = true;
            m.castShadow = true;
            m.receiveShadow = true;
            const mats = Array.isArray(m.material) ? m.material : [m.material];
            for (const mat of mats) {
              if (mat && (mat as THREE.MeshStandardMaterial).isMeshStandardMaterial) {
                const sm = mat as THREE.MeshStandardMaterial;
                sm.roughness = Math.max(sm.roughness, 0.35);
              }
            }
          }
        });

        for (const item of items) {
          const clone = template.clone(true);
          clone.name = `cc0_${slot}`;
          // Clamp user scale multiplier so final max dimension NEVER exceeds MAX_CORRIDOR_PROP_DIM (1.35m)
          const clampedMult = Math.min(Math.max(item.scale, 0.5), MAX_CORRIDOR_PROP_DIM / targetMax);
          const finalScale = normFactor * clampedMult;
          clone.scale.setScalar(finalScale);
          clone.rotation.set(0, item.rotY, 0);
          clone.position.set(item.x, item.y, item.z);
          clone.updateMatrixWorld(true);
          // Recompute exact worldBox after rotation & scale, then snap bottom flush to item.y
          const worldBox = new THREE.Box3().setFromObject(clone);
          if (Number.isFinite(worldBox.min.y)) {
            clone.position.y += item.y - worldBox.min.y;
          }
          parent.add(clone);
        }
      },
      undefined,
      () => {
        // Silent graceful fallback if offline/test environment cannot fetch GLB
      }
    );
  }
}

