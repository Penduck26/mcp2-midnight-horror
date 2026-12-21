import * as THREE from 'three';
import { mergeAndDispose, prepareForMerge } from './GeometryUtils';

export type CorpsePose =
  | 'prone_dragged'
  | 'slumped_eviscerated'
  | 'countertop_slumped'
  | 'suspended_hook';

export interface AnatomyMaterials {
  wetFlesh: THREE.MeshPhysicalMaterial;
  viscera: THREE.MeshPhysicalMaterial;
  paleSkin: THREE.MeshStandardMaterial;
  bone: THREE.MeshStandardMaterial;
  bloodCloth: THREE.MeshStandardMaterial;
  darkHair: THREE.MeshStandardMaterial;
  bloodPool: THREE.MeshStandardMaterial;
  wallSplatter: THREE.MeshStandardMaterial;
  bloodHandprint: THREE.MeshStandardMaterial;
  contactShadow: THREE.MeshBasicMaterial;
  ironHook: THREE.MeshStandardMaterial;
}

export interface AnatomyPropTemplates {
  severedHeadPale: THREE.BufferGeometry;
  severedHeadBloated: THREE.BufferGeometry;
  severedHeadTilted: THREE.BufferGeometry;
  severedArm: THREE.BufferGeometry;
  severedLeg: THREE.BufferGeometry;
  coiledIntestines: THREE.BufferGeometry;
  visceraPile: THREE.BufferGeometry;
  ribcageFragments: THREE.BufferGeometry;
  fleshChunks: THREE.BufferGeometry;
}

function makeProceduralTexture(
  size: number,
  draw: (ctx: CanvasRenderingContext2D, size: number) => void,
  fallbackRgba: [number, number, number, number],
  isSrgb = true
): THREE.Texture {
  if (typeof document === 'undefined') {
    const dt = new THREE.DataTexture(new Uint8Array(fallbackRgba), 1, 1);
    dt.colorSpace = isSrgb ? THREE.SRGBColorSpace : THREE.NoColorSpace;
    dt.needsUpdate = true;
    return dt;
  }
  const c = document.createElement('canvas');
  c.width = size;
  c.height = size;
  const ctx = c.getContext('2d')!;
  draw(ctx, size);
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = isSrgb ? THREE.SRGBColorSpace : THREE.NoColorSpace;
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.needsUpdate = true;
  return tex;
}

function displaceOrganic(geo: THREE.BufferGeometry, amp: number, freq: number, seed: number): void {
  const pos = geo.getAttribute('position');
  for (let i = 0; i < pos.count; i++) {
    const x = pos.getX(i);
    const y = pos.getY(i);
    const z = pos.getZ(i);
    const n =
      Math.sin(x * freq + seed) * Math.cos(y * freq * 1.13 - seed * 0.7) * Math.sin(z * freq * 0.91 + seed * 1.3);
    const scale = 1.0 + n * amp;
    pos.setXYZ(i, x * scale, y * scale, z * scale);
  }
  geo.computeVertexNormals();
}

function push(
  arr: THREE.BufferGeometry[],
  g: THREE.BufferGeometry,
  x: number,
  y: number,
  z: number,
  ry = 0,
  rx = 0,
  rz = 0
): void {
  arr.push(prepareForMerge(g, new THREE.Vector3(x, y, z), ry, rx, rz));
  g.dispose();
}

/**
 * Builds high-detail procedural Wet Flesh, Viscera, Cadaver Skin, Bone, Arterial Blood Pool,
 * Wall Splatter, 5-Finger Blood Handprint, and Contact Shadow PBR materials (100% local, zero API calls).
 */
export function createAnatomyMaterials(): AnatomyMaterials {
  const fleshTex = makeProceduralTexture(
    128,
    (ctx, S) => {
      ctx.fillStyle = '#4B0607';
      ctx.fillRect(0, 0, S, S);
      let s = 9187;
      const r = () => ((s = (s * 1664525 + 1013904223) >>> 0) / 0xffffffff);
      for (let i = 0; i < 240; i++) {
        ctx.fillStyle = r() > 0.45 ? 'rgba(110,12,14,0.42)' : 'rgba(32,2,4,0.52)';
        ctx.beginPath();
        ctx.ellipse(r() * S, r() * S, 2 + r() * 14, 1 + r() * 6, r() * Math.PI, 0, Math.PI * 2);
        ctx.fill();
      }
      // Pale sinew / tendon striations
      ctx.strokeStyle = 'rgba(175,118,112,0.22)';
      ctx.lineWidth = 1.2;
      for (let i = 0; i < 36; i++) {
        ctx.beginPath();
        ctx.moveTo(r() * S, r() * S);
        ctx.quadraticCurveTo(r() * S, r() * S, r() * S, r() * S);
        ctx.stroke();
      }
    },
    [82, 10, 12, 255]
  );

  const skinTex = makeProceduralTexture(
    128,
    (ctx, S) => {
      ctx.fillStyle = '#9A8E84';
      ctx.fillRect(0, 0, S, S);
      let s = 3311;
      const r = () => ((s = (s * 1664525 + 1013904223) >>> 0) / 0xffffffff);
      for (let i = 0; i < 180; i++) {
        ctx.fillStyle = r() > 0.65 ? 'rgba(92,56,60,0.25)' : 'rgba(64,60,58,0.18)';
        ctx.beginPath();
        ctx.arc(r() * S, r() * S, 3 + r() * 16, 0, Math.PI * 2);
        ctx.fill();
      }
      // Dried blood smudges on skin
      for (let i = 0; i < 18; i++) {
        ctx.fillStyle = 'rgba(78,8,10,0.38)';
        ctx.beginPath();
        ctx.arc(r() * S, r() * S, 2 + r() * 10, 0, Math.PI * 2);
        ctx.fill();
      }
    },
    [154, 142, 132, 255]
  );

  const clothTex = makeProceduralTexture(
    128,
    (ctx, S) => {
      ctx.fillStyle = '#322E2C';
      ctx.fillRect(0, 0, S, S);
      let s = 7741;
      const r = () => ((s = (s * 1664525 + 1013904223) >>> 0) / 0xffffffff);
      for (let i = 0; i < 120; i++) {
        ctx.fillStyle = r() > 0.4 ? 'rgba(68,6,8,0.58)' : 'rgba(20,16,16,0.38)';
        ctx.beginPath();
        ctx.arc(r() * S, r() * S, 4 + r() * 20, 0, Math.PI * 2);
        ctx.fill();
      }
    },
    [52, 34, 34, 255]
  );

  const boneTex = makeProceduralTexture(
    64,
    (ctx, S) => {
      ctx.fillStyle = '#CFC6B4';
      ctx.fillRect(0, 0, S, S);
      ctx.fillStyle = 'rgba(90,12,12,0.35)';
      ctx.fillRect(0, 0, S, 12);
      ctx.fillRect(0, S - 12, S, 12);
    },
    [207, 198, 180, 255]
  );

  // Irregular glossy arterial blood pool texture (alpha-feathered coagulated edge!)
  const poolTex = makeProceduralTexture(
    256,
    (ctx, S) => {
      ctx.clearRect(0, 0, S, S);
      const cx = S * 0.5;
      const cy = S * 0.5;
      // Layered organic blobs forming a realistic pooled puddle
      const blobs: Array<[number, number, number, number]> = [
        [0, 0, 88, 72], [-34, -18, 56, 44], [38, 16, 62, 48],
        [-22, 38, 48, 36], [24, -36, 44, 34], [58, -14, 30, 22], [-58, 12, 32, 24],
      ];
      for (const [dx, dy, rx, ry] of blobs) {
        const g = ctx.createRadialGradient(cx + dx, cy + dy, rx * 0.15, cx + dx, cy + dy, rx);
        g.addColorStop(0.0, 'rgba(42, 2, 3, 0.96)');
        g.addColorStop(0.62, 'rgba(72, 5, 7, 0.90)');
        g.addColorStop(0.86, 'rgba(92, 8, 10, 0.62)');
        g.addColorStop(1.0, 'rgba(54, 4, 5, 0.0)');
        ctx.fillStyle = g;
        ctx.beginPath();
        ctx.ellipse(cx + dx, cy + dy, rx, ry, 0.3, 0, Math.PI * 2);
        ctx.fill();
      }
      // Fine peripheral spatter droplets
      let s = 5151;
      const r = () => ((s = (s * 1664525 + 1013904223) >>> 0) / 0xffffffff);
      for (let i = 0; i < 45; i++) {
        const a = r() * Math.PI * 2;
        const d = 72 + r() * 48;
        ctx.fillStyle = 'rgba(66, 5, 7, 0.78)';
        ctx.beginPath();
        ctx.arc(cx + Math.cos(a) * d, cy + Math.sin(a) * d, 1.5 + r() * 4.5, 0, Math.PI * 2);
        ctx.fill();
      }
    },
    [64, 5, 6, 230]
  );

  // Arterial wall spray splatter texture
  const sprayTex = makeProceduralTexture(
    256,
    (ctx, S) => {
      ctx.clearRect(0, 0, S, S);
      const cx = S * 0.45;
      const cy = S * 0.42;
      let s = 8821;
      const r = () => ((s = (s * 1664525 + 1013904223) >>> 0) / 0xffffffff);
      // Central arterial impact burst + radial streaks + gravity drips
      for (let i = 0; i < 85; i++) {
        const ang = r() * Math.PI * 2;
        const dist = Math.pow(r(), 1.4) * 112;
        const px = cx + Math.cos(ang) * dist;
        const py = cy + Math.sin(ang) * dist;
        const rad = Math.max(1.2, (1.0 - dist / 120) * 11 * r());
        ctx.fillStyle = `rgba(${56 + Math.floor(r() * 44)}, 4, 6, ${0.55 + r() * 0.38})`;
        ctx.beginPath();
        ctx.ellipse(px, py, rad * 1.8, rad * 0.75, ang, 0, Math.PI * 2);
        ctx.fill();
        // Vertical gravity drip trails
        if (r() > 0.72) {
          ctx.fillRect(px - 1, py, 2.2, 18 + r() * 68);
        }
      }
    },
    [76, 6, 8, 200]
  );

  // Desperate sliding 5-finger blood handprint texture
  const handTex = makeProceduralTexture(
    256,
    (ctx, S) => {
      ctx.clearRect(0, 0, S, S);
      ctx.fillStyle = 'rgba(72, 5, 7, 0.88)';
      // Palm
      ctx.beginPath();
      ctx.ellipse(128, 128, 34, 40, 0, 0, Math.PI * 2);
      ctx.fill();
      // 5 splayed fingers + downward smear streaks!
      const fingers: Array<[number, number, number, number]> = [
        [86, 114, 10, 34],  // thumb
        [104, 64, 9, 44],   // index
        [124, 52, 9, 50],   // middle
        [144, 60, 9, 46],   // ring
        [162, 76, 8, 36],   // pinky
      ];
      for (const [fx, fy, fw, fh] of fingers) {
        ctx.beginPath();
        ctx.ellipse(fx, fy, fw, fh * 0.55, 0, 0, Math.PI * 2);
        ctx.fill();
        // Desperate downward sliding smear
        const sg = ctx.createLinearGradient(fx, fy, fx, fy + 145);
        sg.addColorStop(0, 'rgba(78, 6, 8, 0.72)');
        sg.addColorStop(1, 'rgba(54, 4, 5, 0.0)');
        ctx.fillStyle = sg;
        ctx.fillRect(fx - fw * 0.55, fy, fw * 1.1, 145);
        ctx.fillStyle = 'rgba(72, 5, 7, 0.88)';
      }
    },
    [72, 5, 7, 210]
  );

  // Soft radial contact shadow grounding disc
  const shadowTex = makeProceduralTexture(
    128,
    (ctx, S) => {
      ctx.clearRect(0, 0, S, S);
      const g = ctx.createRadialGradient(S / 2, S / 2, 6, S / 2, S / 2, S * 0.48);
      g.addColorStop(0.0, 'rgba(3, 4, 6, 0.78)');
      g.addColorStop(0.6, 'rgba(3, 4, 6, 0.36)');
      g.addColorStop(1.0, 'rgba(3, 4, 6, 0.0)');
      ctx.fillStyle = g;
      ctx.fillRect(0, 0, S, S);
    },
    [4, 4, 6, 180]
  );

  const wetFlesh = new THREE.MeshPhysicalMaterial({
    map: fleshTex,
    color: '#6E0A0C',
    roughness: 0.12,
    metalness: 0.05,
    clearcoat: 0.95,
    clearcoatRoughness: 0.06,
  });

  const viscera = new THREE.MeshPhysicalMaterial({
    map: fleshTex,
    color: '#7A161E',
    roughness: 0.07,
    metalness: 0.08,
    clearcoat: 1.0,
    clearcoatRoughness: 0.04,
  });

  const paleSkin = new THREE.MeshStandardMaterial({
    map: skinTex,
    color: '#A2968C',
    roughness: 0.52,
    metalness: 0.02,
  });

  const bone = new THREE.MeshStandardMaterial({
    map: boneTex,
    color: '#D2C8B6',
    roughness: 0.40,
    metalness: 0.04,
  });

  const bloodCloth = new THREE.MeshStandardMaterial({
    map: clothTex,
    color: '#524442',
    roughness: 0.78,
    metalness: 0.02,
  });

  const darkHair = new THREE.MeshStandardMaterial({
    map: clothTex,
    color: '#151212',
    roughness: 0.68,
    metalness: 0.04,
  });

  const bloodPool = new THREE.MeshStandardMaterial({
    map: poolTex,
    color: '#760709',
    roughness: 0.04,
    metalness: 0.10,
    transparent: true,
    opacity: 0.94,
    depthWrite: false,
    polygonOffset: true,
    polygonOffsetFactor: -3,
    polygonOffsetUnits: -3,
  });

  const wallSplatter = new THREE.MeshStandardMaterial({
    map: sprayTex,
    color: '#82080A',
    roughness: 0.08,
    metalness: 0.08,
    transparent: true,
    opacity: 0.92,
    depthWrite: false,
    polygonOffset: true,
    polygonOffsetFactor: -2,
    polygonOffsetUnits: -2,
  });

  const bloodHandprint = new THREE.MeshStandardMaterial({
    map: handTex,
    color: '#840A0C',
    roughness: 0.10,
    metalness: 0.06,
    transparent: true,
    opacity: 0.88,
    depthWrite: false,
    polygonOffset: true,
    polygonOffsetFactor: -2,
    polygonOffsetUnits: -2,
  });

  const contactShadow = new THREE.MeshBasicMaterial({
    map: shadowTex,
    transparent: true,
    opacity: 0.82,
    depthWrite: false,
    polygonOffset: true,
    polygonOffsetFactor: -1,
  });

  const ironHook = new THREE.MeshStandardMaterial({
    map: clothTex,
    color: '#464A4E',
    roughness: 0.45,
    metalness: 0.88,
  });

  return {
    wetFlesh,
    viscera,
    paleSkin,
    bone,
    bloodCloth,
    darkHair,
    bloodPool,
    wallSplatter,
    bloodHandprint,
    contactShadow,
    ironHook,
  };
}

/**
 * Generates a realistic coiled 3D intestine bundle using intertwined CatmullRomCurve3 + TubeGeometry.
 */
function createCoiledIntestineGeometry(seed = 1, radiusScale = 1.0): THREE.BufferGeometry {
  const parts: THREE.BufferGeometry[] = [];
  for (let strand = 0; strand < 3; strand++) {
    const pts: THREE.Vector3[] = [];
    const steps = 14;
    for (let i = 0; i < steps; i++) {
      const t = i / (steps - 1);
      const ang = t * Math.PI * 4.2 + strand * 2.1 + seed;
      const rad = (0.045 + 0.115 * Math.sin(t * Math.PI) + 0.025 * Math.cos(t * 9.0 + strand)) * radiusScale;
      const y = (0.024 + 0.042 * Math.sin(t * Math.PI * 2.5 + strand) * 0.5 + 0.022) * radiusScale;
      pts.push(new THREE.Vector3(Math.cos(ang) * rad, Math.max(0.016, y), Math.sin(ang) * rad));
    }
    const curve = new THREE.CatmullRomCurve3(pts);
    const tube = new THREE.TubeGeometry(curve, 36, 0.021 * radiusScale, 7, false);
    displaceOrganic(tube, 0.14, 34.0, seed + strand * 5.1);
    push(parts, tube, 0, 0, 0);
  }
  return mergeAndDispose(parts)!;
}

/**
 * Generates a sculpted 3D severed head geometry (cranium + jawline + brow + nose + neck stump).
 */
function createSeveredHeadGeometry(variant: 'pale' | 'bloated' | 'tilted'): THREE.BufferGeometry {
  const parts: THREE.BufferGeometry[] = [];
  const wScale = variant === 'bloated' ? 1.14 : 0.96;
  const cranium = new THREE.SphereGeometry(0.112, 14, 12);
  cranium.scale(wScale * 0.92, 1.12, 1.04);
  displaceOrganic(cranium, 0.055, 18.0, variant === 'pale' ? 1.2 : 4.7);
  push(parts, cranium, 0, 0.125, 0);

  // Sculpted cheekbones & jaw
  const jaw = new THREE.CylinderGeometry(0.082 * wScale, 0.055 * wScale, 0.09, 10);
  push(parts, jaw, 0, 0.068, 0.024, 0, 0.14, 0);

  // Nose bridge
  const nose = new THREE.ConeGeometry(0.018, 0.042, 6);
  push(parts, nose, 0, 0.125, 0.112, 0, Math.PI * 0.42, 0);

  // Torn neck stump grounded at y = 0
  const neck = new THREE.CylinderGeometry(0.048, 0.062, 0.065, 10);
  displaceOrganic(neck, 0.12, 26.0, 2.3);
  push(parts, neck, 0, 0.032, -0.008);

  const merged = mergeAndDispose(parts)!;
  if (variant === 'tilted') {
    merged.rotateZ(1.18);
    merged.translate(0, 0.095, 0);
  }
  return merged;
}

/**
 * Creates 9 distinct sculpted 3D dismembered / anatomical prop templates (grounded at min.y = 0)
 * for InstancedMesh scattering across all 6 market zones.
 */
export function createAnatomyPropTemplates(): AnatomyPropTemplates {
  // 1-3: Three distinct 3D severed heads
  const severedHeadPale = createSeveredHeadGeometry('pale');
  const severedHeadBloated = createSeveredHeadGeometry('bloated');
  const severedHeadTilted = createSeveredHeadGeometry('tilted');

  // 4: Severed bent arm with 5 clawed fingers & exposed ulna bone stump
  const armParts: THREE.BufferGeometry[] = [];
  push(armParts, new THREE.CapsuleGeometry(0.042, 0.24, 5, 8), -0.14, 0.045, 0, 0, 0, Math.PI * 0.48);
  push(armParts, new THREE.CapsuleGeometry(0.034, 0.22, 5, 8), 0.08, 0.042, 0.04, 0.28, 0, Math.PI * 0.48);
  // Palm + 5 curled claw fingers
  push(armParts, new THREE.BoxGeometry(0.085, 0.028, 0.078), 0.22, 0.032, 0.075, 0.28);
  for (let f = 0; f < 5; f++) {
    const fz = 0.042 + f * 0.017;
    push(armParts, new THREE.CylinderGeometry(0.007, 0.005, 0.065, 5), 0.275, 0.028, fz, 0.28, 0, Math.PI * 0.38);
  }
  // Protruding bone stump at shoulder/upper cut
  push(armParts, new THREE.CylinderGeometry(0.014, 0.012, 0.07, 6), -0.29, 0.048, 0, 0, 0, Math.PI / 2);
  const severedArm = mergeAndDispose(armParts)!;

  // 5: Severed leg with torn trouser cuff & wet rubber rainboot
  const legParts: THREE.BufferGeometry[] = [];
  push(legParts, new THREE.CapsuleGeometry(0.062, 0.34, 5, 8), -0.16, 0.064, 0, 0, 0, Math.PI * 0.49);
  push(legParts, new THREE.CylinderGeometry(0.056, 0.068, 0.32, 9), 0.16, 0.062, 0.02, 0.14, 0, Math.PI * 0.49);
  push(legParts, new THREE.BoxGeometry(0.11, 0.10, 0.22), 0.34, 0.055, 0.06, 0.14);
  push(legParts, new THREE.CylinderGeometry(0.018, 0.016, 0.08, 6), -0.37, 0.064, 0, 0, 0, Math.PI / 2);
  const severedLeg = mergeAndDispose(legParts)!;

  // 6: Coiled 3D glistening intestine bundle
  const coiledIntestines = createCoiledIntestineGeometry(2.4, 1.05);

  // 7: Viscera / organ mound (sculpted liver, heart, stomach lobes)
  const viscParts: THREE.BufferGeometry[] = [];
  const lobe1 = new THREE.SphereGeometry(0.10, 12, 10);
  lobe1.scale(1.35, 0.62, 0.92);
  displaceOrganic(lobe1, 0.14, 16.0, 1.1);
  push(viscParts, lobe1, -0.04, 0.055, 0.02, 0.3);
  const lobe2 = new THREE.SphereGeometry(0.082, 10, 8);
  lobe2.scale(1.1, 0.72, 1.2);
  displaceOrganic(lobe2, 0.15, 20.0, 3.7);
  push(viscParts, lobe2, 0.07, 0.048, -0.03, -0.4);
  const lobe3 = new THREE.SphereGeometry(0.065, 10, 8);
  lobe3.scale(1.2, 0.55, 0.85);
  push(viscParts, lobe3, 0.02, 0.038, 0.08, 0.8);
  const visceraPile = mergeAndDispose(viscParts)!;

  // 8: Curved white ribcage & spine bone fragments
  const boneParts: THREE.BufferGeometry[] = [];
  push(boneParts, new THREE.CylinderGeometry(0.024, 0.028, 0.34, 7), 0, 0.032, 0, 0, 0, Math.PI / 2);
  for (let r = -2; r <= 2; r++) {
    const ribPts = [
      new THREE.Vector3(r * 0.055, 0.028, 0),
      new THREE.Vector3(r * 0.058, 0.085, 0.075),
      new THREE.Vector3(r * 0.052, 0.055, 0.16),
    ];
    const ribGeo = new THREE.TubeGeometry(new THREE.CatmullRomCurve3(ribPts), 10, 0.0085, 5, false);
    push(boneParts, ribGeo, 0, 0, 0);
  }
  const ribcageFragments = mergeAndDispose(boneParts)!;

  // 9: Scattered irregular wet flesh chunks
  const chunkParts: THREE.BufferGeometry[] = [];
  for (let c = 0; c < 4; c++) {
    const g = new THREE.IcosahedronGeometry(0.048 + (c % 2) * 0.022, 1);
    g.scale(1.3, 0.55, 1.0);
    displaceOrganic(g, 0.18, 22.0, c * 2.1);
    push(chunkParts, g, (c - 1.5) * 0.09, 0.032, ((c % 2) - 0.5) * 0.08, c * 0.9);
  }
  const fleshChunks = mergeAndDispose(chunkParts)!;

  return {
    severedHeadPale,
    severedHeadBloated,
    severedHeadTilted,
    severedArm,
    severedLeg,
    coiledIntestines,
    visceraPile,
    ribcageFragments,
    fleshChunks,
  };
}

/**
 * Builds one of 4 articulated Hero 3D Corpse dioramas (each grounded at min.y = 0 or anchored to hook,
 * with realistic head, torso, torn clothes, bent limbs, exposed bones/ribs & 3D TubeGeometry intestines!).
 */
export function buildHeroCorpseGroup(
  pose: CorpsePose,
  mats: AnatomyMaterials,
  seed: number
): THREE.Group {
  const grp = new THREE.Group();
  grp.userData.isHeroCorpse = true;
  grp.userData.corpsePose = pose;

  const clothGeos: THREE.BufferGeometry[] = [];
  const skinGeos: THREE.BufferGeometry[] = [];
  const fleshGeos: THREE.BufferGeometry[] = [];
  const visceraGeos: THREE.BufferGeometry[] = [];
  const boneGeos: THREE.BufferGeometry[] = [];
  const hairGeos: THREE.BufferGeometry[] = [];
  const hookGeos: THREE.BufferGeometry[] = [];

  if (pose === 'prone_dragged') {
    // Sprawled face-down victim reaching forward across wet market floor
    const torso = new THREE.CapsuleGeometry(0.175, 0.44, 6, 12);
    torso.scale(1.22, 1.0, 0.66);
    push(clothGeos, torso, 0, 0.12, 0, 0, Math.PI * 0.5);
    const pelvis = new THREE.CapsuleGeometry(0.155, 0.18, 5, 10);
    pelvis.scale(1.15, 1.0, 0.68);
    push(clothGeos, pelvis, 0, 0.11, -0.34, 0, Math.PI * 0.5);
    // Splayed legs
    push(clothGeos, new THREE.CapsuleGeometry(0.075, 0.62, 5, 8), -0.14, 0.078, -0.78, 0.18, Math.PI * 0.5);
    push(clothGeos, new THREE.CapsuleGeometry(0.075, 0.60, 5, 8), 0.18, 0.078, -0.74, -0.26, Math.PI * 0.5);
    // Reaching right arm + bent left arm
    push(clothGeos, new THREE.CapsuleGeometry(0.052, 0.46, 5, 8), 0.24, 0.065, 0.42, -0.28, Math.PI * 0.5);
    push(skinGeos, new THREE.BoxGeometry(0.085, 0.032, 0.11), 0.34, 0.025, 0.72, -0.28);
    push(clothGeos, new THREE.CapsuleGeometry(0.052, 0.40, 5, 8), -0.28, 0.065, 0.14, 0.75, Math.PI * 0.5);
    // Head turned sideways on wet tiles + wet matted hair
    const head = new THREE.SphereGeometry(0.115, 12, 10);
    head.scale(0.95, 1.08, 1.1);
    push(skinGeos, head, -0.02, 0.105, 0.46, 0.65);
    push(hairGeos, new THREE.SphereGeometry(0.118, 10, 8, 0, Math.PI * 2, 0, Math.PI * 0.58), -0.02, 0.112, 0.45, 0.65, -0.4);
    // Deep slashed back wound exposing wet crimson flesh
    const wound = new THREE.SphereGeometry(0.12, 10, 8);
    wound.scale(1.1, 0.35, 1.45);
    push(fleshGeos, wound, 0.02, 0.215, 0.05, 0.1);
  } else if (pose === 'slumped_eviscerated') {
    // Seated slumped against stall wall/shutter with torn open abdomen, exposed white ribs & 3D spilled intestines!
    const torso = new THREE.CapsuleGeometry(0.18, 0.46, 6, 12);
    torso.scale(1.18, 1.0, 0.78);
    push(clothGeos, torso, 0, 0.44, -0.06, 0, -0.24);
    // Recessed torn crimson chest/abdomen cavity
    const cavity = new THREE.SphereGeometry(0.155, 12, 10);
    cavity.scale(0.95, 1.35, 0.58);
    push(fleshGeos, cavity, 0, 0.44, 0.07, 0, -0.24);
    // 6 Curved exposed white 3D ribs framing the open chest!
    for (let r = 0; r < 6; r++) {
      const side = r % 2 === 0 ? -1 : 1;
      const row = Math.floor(r / 2);
      const yR = 0.58 - row * 0.055;
      const ribCurve = new THREE.CatmullRomCurve3([
        new THREE.Vector3(side * 0.02, yR, 0.08),
        new THREE.Vector3(side * 0.12, yR - 0.01, 0.14),
        new THREE.Vector3(side * 0.14, yR - 0.02, 0.04),
      ]);
      push(boneGeos, new THREE.TubeGeometry(ribCurve, 8, 0.009, 5, false), 0, 0, 0);
    }
    // Thick 3D coiled glistening intestines spilling from abdomen onto lap & wet floor!
    const guts = createCoiledIntestineGeometry(seed + 3.1, 1.15);
    push(visceraGeos, guts, 0.02, 0.06, 0.26);
    const spillCurve = new THREE.CatmullRomCurve3([
      new THREE.Vector3(0, 0.36, 0.12),
      new THREE.Vector3(0.05, 0.20, 0.22),
      new THREE.Vector3(-0.04, 0.07, 0.32),
    ]);
    push(visceraGeos, new THREE.TubeGeometry(spillCurve, 14, 0.024, 7, false), 0, 0, 0);

    // Splayed seated legs + boots
    push(clothGeos, new THREE.CapsuleGeometry(0.08, 0.56, 5, 8), -0.18, 0.10, 0.34, -0.35, Math.PI * 0.48);
    push(clothGeos, new THREE.CapsuleGeometry(0.08, 0.56, 5, 8), 0.20, 0.10, 0.36, 0.42, Math.PI * 0.48);
    // Limp drooping arms
    push(clothGeos, new THREE.CapsuleGeometry(0.055, 0.44, 5, 8), -0.25, 0.32, 0.08, 0.2, 0.3, 0.25);
    push(clothGeos, new THREE.CapsuleGeometry(0.055, 0.44, 5, 8), 0.25, 0.30, 0.10, -0.2, 0.35, -0.28);
    // Tilted pale head slumped onto shoulder + dark hair
    const head = new THREE.SphereGeometry(0.115, 12, 10);
    head.scale(0.95, 1.12, 1.0);
    push(skinGeos, head, 0.08, 0.80, 0.02, 0.25, 0.35, -0.45);
    push(hairGeos, new THREE.SphereGeometry(0.12, 10, 8, 0, Math.PI * 2, 0, Math.PI * 0.55), 0.08, 0.82, 0.01, 0.25, 0.35, -0.45);
  } else if (pose === 'countertop_slumped') {
    // Draped face-down over Zone 3 roast / Zone 2 empty stall counter with arm hanging over the edge!
    const torso = new THREE.CapsuleGeometry(0.17, 0.46, 6, 12);
    torso.scale(1.18, 1.0, 0.72);
    push(clothGeos, torso, 0, 0.12, 0, 0, Math.PI * 0.5);
    push(clothGeos, new THREE.CapsuleGeometry(0.072, 0.52, 5, 8), -0.12, 0.08, -0.52, 0.1, Math.PI * 0.5);
    push(clothGeos, new THREE.CapsuleGeometry(0.072, 0.50, 5, 8), 0.14, 0.08, -0.48, -0.15, Math.PI * 0.5);
    // Dangling arm hanging DOWN off the stainless counter lip (y < 0)!
    push(clothGeos, new THREE.CapsuleGeometry(0.05, 0.48, 5, 8), 0.24, -0.16, 0.28, 0, 0.18, -0.12);
    push(skinGeos, new THREE.BoxGeometry(0.075, 0.10, 0.035), 0.28, -0.44, 0.33);
    // Severed/slashed neck & crimson flesh spill on counter
    push(fleshGeos, new THREE.CylinderGeometry(0.068, 0.082, 0.08, 10), 0, 0.11, 0.34, 0, Math.PI * 0.5);
    push(boneGeos, new THREE.CylinderGeometry(0.018, 0.018, 0.06, 6), 0, 0.11, 0.39, 0, Math.PI * 0.5);
    // Spilled viscera beside torso on counter
    push(visceraGeos, createCoiledIntestineGeometry(seed + 7.2, 0.82), -0.18, 0.04, 0.24);
  } else {
    // 'suspended_hook': Inverted torso hung from overhead 3D iron meat-hook & steel chain!
    // Anchor y = 0 is the overhead rail; hangs DOWNWARD to y = -1.35m!
    push(hookGeos, new THREE.CylinderGeometry(0.008, 0.008, 0.38, 6), 0, -0.19, 0);
    push(hookGeos, new THREE.TorusGeometry(0.038, 0.008, 6, 10, Math.PI * 1.4), 0, -0.40, 0);
    // Inverted blood-drenched butchered torso
    const torso = new THREE.CapsuleGeometry(0.18, 0.52, 6, 12);
    torso.scale(1.16, 1.0, 0.78);
    push(fleshGeos, torso, 0, -0.72, 0);
    // Torn hanging clothing shreds around chest
    push(clothGeos, new THREE.CylinderGeometry(0.19, 0.22, 0.32, 10), 0, -0.84, 0);
    // Exposed rib bars on torn chest
    for (let r = 0; r < 4; r++) {
      const side = r % 2 === 0 ? -1 : 1;
      const yR = -0.62 - Math.floor(r / 2) * 0.07;
      const rc = new THREE.CatmullRomCurve3([
        new THREE.Vector3(side * 0.02, yR, 0.12),
        new THREE.Vector3(side * 0.13, yR, 0.15),
        new THREE.Vector3(side * 0.16, yR, 0.04),
      ]);
      push(boneGeos, new THREE.TubeGeometry(rc, 8, 0.01, 5, false), 0, 0, 0);
    }
    // Limp downward-hanging arms + dangling viscera strands
    push(skinGeos, new THREE.CapsuleGeometry(0.048, 0.44, 5, 8), -0.20, -1.04, 0.02, 0, 0, 0.10);
    push(skinGeos, new THREE.CapsuleGeometry(0.048, 0.44, 5, 8), 0.20, -1.04, -0.02, 0, 0, -0.10);
    const hangGut = new THREE.CatmullRomCurve3([
      new THREE.Vector3(0.02, -0.92, 0.06),
      new THREE.Vector3(-0.04, -1.14, 0.09),
      new THREE.Vector3(0.03, -1.34, 0.04),
    ]);
    push(visceraGeos, new THREE.TubeGeometry(hangGut, 12, 0.02, 6, false), 0, 0, 0);
  }

  const addBatch = (geos: THREE.BufferGeometry[], mat: THREE.Material) => {
    const m = mergeAndDispose(geos);
    if (m) grp.add(new THREE.Mesh(m, mat));
  };
  addBatch(clothGeos, mats.bloodCloth);
  addBatch(skinGeos, mats.paleSkin);
  addBatch(fleshGeos, mats.wetFlesh);
  addBatch(visceraGeos, mats.viscera);
  addBatch(boneGeos, mats.bone);
  addBatch(hairGeos, mats.darkHair);
  addBatch(hookGeos, mats.ironHook);

  return grp;
}
