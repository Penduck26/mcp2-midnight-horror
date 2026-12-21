import * as THREE from 'three';
import type { MCPFreshMapData } from '../types/map';
import type { TextureFactory } from '../textures/TextureFactory';

/**
 * True 3D Hong Kong Late-Night Exterior Streetscape (3m to 45m real 3D depth):
 * - ZERO raw ConeGeometry triangles! Uses 3-layer optical streetlamp lighting:
 *   (1) Soft Gaussian head glow sprites (#E88B38 warm sodium & #8EB5CE cool white)
 *   (2) Valve Cylindrical Soft Glow Shader (`pow(abs(dot(N, V)), 3.2)` -> 100% edge fade, <= 0.14 opacity)
 *   (3) Soft radial wet-asphalt reflection pools (0 extra PointLights!)
 * - Dark wet asphalt roadway, HK yellow/black curbs, detailed HK grey-white guardrails,
 *   10 multi-story Kowloon tong-lau apartment silhouettes with sparse dim windows & parked dark delivery vans.
 */
export class ExteriorNightStreet3D {
  public readonly root = new THREE.Group();
  public totalStreetInstances = 0;
  public readonly lampHeadPositions: THREE.Vector3[] = [];

  private readonly hazeUniforms: { uTime: { value: number } };

  constructor(mapData: MCPFreshMapData, textures: TextureFactory) {
    this.root.name = 'ExteriorNightStreet3D';
    const { width, depth } = mapData.meta.dimensions;
    const steelSet = textures.getStainlessSteelSet();
    this.hazeUniforms = { uTime: { value: 0 } };

    const dummy = new THREE.Object3D();
    const tmpCol = new THREE.Color();

    // 1. Exterior Wet Dark Asphalt Roadway Surrounding All 4 Sides
    const roadMat = new THREE.MeshStandardMaterial({
      map: steelSet.map,
      normalMap: steelSet.normalMap,
      roughnessMap: steelSet.ormMap,
      color: '#10141A',
      roughness: 0.18,
      metalness: 0.22,
    });
    const makeRoadStrip = (x: number, z: number, w: number, d: number) => {
      const geo = new THREE.PlaneGeometry(w, d);
      geo.rotateX(-Math.PI / 2);
      const m = new THREE.Mesh(geo, roadMat);
      m.position.set(x, -0.04, z);
      this.root.add(m);
    };
    makeRoadStrip(width / 2, -18, width + 72, 36);
    makeRoadStrip(width / 2, depth + 18, width + 72, 36);
    makeRoadStrip(-18, depth / 2, 36, depth);
    makeRoadStrip(width + 18, depth / 2, 36, depth);

    // 2. Classic HK Yellow/Black Striped Curbs
    const curbGeo = new THREE.BoxGeometry(1.4, 0.15, 0.22);
    const curbMat = new THREE.MeshStandardMaterial({
      map: steelSet.map,
      roughness: 0.72,
      metalness: 0.05,
    });
    const curbSpecs: Array<{ x: number; z: number; ry: number; col: string }> = [];
    for (let x = -8; x <= width + 8; x += 1.45) {
      const alt = Math.floor(x / 1.45) % 2 === 0 ? '#8E7220' : '#22262C';
      curbSpecs.push({ x, z: -3.2, ry: 0, col: alt });
      curbSpecs.push({ x, z: depth + 3.2, ry: 0, col: alt });
    }
    for (let z = -2; z <= depth + 2; z += 1.45) {
      const alt = Math.floor(z / 1.45) % 2 === 0 ? '#8E7220' : '#22262C';
      curbSpecs.push({ x: width + 3.2, z, ry: Math.PI / 2, col: alt });
      curbSpecs.push({ x: -3.2, z, ry: Math.PI / 2, col: alt });
    }
    const curbInst = new THREE.InstancedMesh(curbGeo, curbMat, curbSpecs.length);
    curbInst.name = 'ext_hk_curbs';
    curbSpecs.forEach((c, i) => {
      dummy.position.set(c.x, 0.04, c.z);
      dummy.rotation.set(0, c.ry, 0);
      dummy.scale.set(1, 1, 1);
      dummy.updateMatrix();
      curbInst.setMatrixAt(i, dummy.matrix);
      curbInst.setColorAt(i, tmpCol.set(c.col));
    });
    curbInst.instanceMatrix.needsUpdate = true;
    if (curbInst.instanceColor) curbInst.instanceColor.needsUpdate = true;
    this.totalStreetInstances += curbSpecs.length;
    this.root.add(curbInst);

    // 3. Detailed HK Grey-White Roadside Guardrail Posts & Top Rails
    const railGeo = new THREE.BoxGeometry(1.5, 0.06, 0.05);
    const railMat = new THREE.MeshStandardMaterial({
      map: steelSet.map,
      color: '#7E8890',
      roughness: 0.45,
      metalness: 0.65,
    });
    const railSpecs: Array<[number, number, number]> = [];
    for (let x = -4; x <= width + 4; x += 2.1) {
      railSpecs.push([x, -2.9, 0]);
      railSpecs.push([x, depth + 2.9, 0]);
    }
    for (let z = 0; z <= depth; z += 2.1) {
      railSpecs.push([width + 2.9, z, Math.PI / 2]);
      railSpecs.push([-2.9, z, Math.PI / 2]);
    }
    const railInst = new THREE.InstancedMesh(railGeo, railMat, railSpecs.length * 2);
    railInst.name = 'ext_hk_guardrails';
    let rIdx = 0;
    railSpecs.forEach(([x, z, ry]) => {
      for (const y of [0.88, 0.46]) {
        dummy.position.set(x, y, z);
        dummy.rotation.set(0, ry, 0);
        dummy.scale.set(1, 1, 1);
        dummy.updateMatrix();
        railInst.setMatrixAt(rIdx++, dummy.matrix);
      }
    });
    railInst.instanceMatrix.needsUpdate = true;
    this.totalStreetInstances += railSpecs.length * 2;
    this.root.add(railInst);

    // 4. Opposite 3D Kowloon Tong-Lau / Public Housing Apartment Silhouettes
    const bldgGeo = new THREE.BoxGeometry(1, 1, 1);
    const bldgMat = new THREE.MeshStandardMaterial({
      map: steelSet.map,
      color: '#161B22',
      roughness: 0.90,
      metalness: 0.06,
    });
    const bldgSpecs: Array<{ x: number; z: number; w: number; h: number; d: number; col: string }> = [
      { x: width + 18, z: 2, w: 10, h: 22, d: 11, col: '#181E26' },
      { x: width + 19, z: 14, w: 11, h: 26, d: 10, col: '#141920' },
      { x: width + 18, z: 25, w: 10, h: 19, d: 10, col: '#1B2028' },
      { x: 6, z: -17, w: 12, h: 24, d: 10, col: '#171C24' },
      { x: 20, z: -18, w: 13, h: 28, d: 10, col: '#141921' },
      { x: 33, z: -17, w: 11, h: 21, d: 10, col: '#191E26' },
      { x: 8, z: depth + 16, w: 12, h: 23, d: 10, col: '#161B22' },
      { x: 24, z: depth + 17, w: 14, h: 25, d: 10, col: '#191E26' },
      { x: -16, z: 6, w: 10, h: 22, d: 11, col: '#161B22' },
      { x: -17, z: 18, w: 10, h: 25, d: 11, col: '#1A2028' },
    ];
    const bldgInst = new THREE.InstancedMesh(bldgGeo, bldgMat, bldgSpecs.length);
    bldgInst.name = 'ext_hk_tonglau_buildings';
    bldgSpecs.forEach((b, i) => {
      dummy.position.set(b.x, b.h / 2, b.z);
      dummy.rotation.set(0, 0, 0);
      dummy.scale.set(b.w, b.h, b.d);
      dummy.updateMatrix();
      bldgInst.setMatrixAt(i, dummy.matrix);
      bldgInst.setColorAt(i, tmpCol.set(b.col));
    });
    bldgInst.instanceMatrix.needsUpdate = true;
    if (bldgInst.instanceColor) bldgInst.instanceColor.needsUpdate = true;
    this.totalStreetInstances += bldgSpecs.length;
    this.root.add(bldgInst);

    // 5. Sparse Dim Lit Apartment Windows (90% unlit, realistic 01:44 AM Kowloon mood)
    const winGeo = new THREE.BoxGeometry(0.95, 0.72, 0.10);
    const winMat = new THREE.MeshBasicMaterial({ color: '#FFFFFF' });
    const winSpecs: Array<{ x: number; y: number; z: number; ry: number; col: string }> = [
      { x: width + 12.95, y: 4.5, z: 1.5, ry: Math.PI / 2, col: '#5E4E30' },
      { x: width + 12.95, y: 8.2, z: 4.2, ry: Math.PI / 2, col: '#364A5E' },
      { x: width + 13.45, y: 5.0, z: 13.0, ry: Math.PI / 2, col: '#56462C' },
      { x: width + 13.45, y: 11.4, z: 16.5, ry: Math.PI / 2, col: '#304458' },
      { x: 8.0, y: 5.5, z: -11.95, ry: 0, col: '#544630' },
      { x: 18.5, y: 9.0, z: -12.95, ry: 0, col: '#384C60' },
      { x: 29.5, y: 4.8, z: -11.95, ry: 0, col: '#5C4A2E' },
      { x: 9.5, y: 6.2, z: depth + 10.95, ry: 0, col: '#364A5C' },
      { x: 22.0, y: 5.2, z: depth + 11.95, ry: 0, col: '#56442A' },
      { x: -10.95, y: 5.8, z: 7.0, ry: Math.PI / 2, col: '#5A482E' },
      { x: -11.95, y: 8.5, z: 17.5, ry: Math.PI / 2, col: '#32465A' },
    ];
    const winInst = new THREE.InstancedMesh(winGeo, winMat, winSpecs.length);
    winInst.name = 'ext_hk_dim_windows';
    winSpecs.forEach((w, i) => {
      dummy.position.set(w.x, w.y, w.z);
      dummy.rotation.set(0, w.ry, 0);
      dummy.scale.set(1, 1, 1);
      dummy.updateMatrix();
      winInst.setMatrixAt(i, dummy.matrix);
      winInst.setColorAt(i, tmpCol.set(w.col));
    });
    winInst.instanceMatrix.needsUpdate = true;
    if (winInst.instanceColor) winInst.instanceColor.needsUpdate = true;
    this.totalStreetInstances += winSpecs.length;
    this.root.add(winInst);

    // 6. 3-LAYER ZERO-HARD-EDGE STREETLAMPS (ZERO ConeGeometry triangles!)
    const poleGeo = new THREE.CylinderGeometry(0.075, 0.105, 6.2, 8);
    const poleMat = new THREE.MeshStandardMaterial({ color: '#2E343C', roughness: 0.55, metalness: 0.72 });

    // Soft radial Gaussian texture for lamp head halo sprites & wet road reflection pools
    const softGlowTex = (() => {
      if (typeof document === 'undefined') {
        const dt = new THREE.DataTexture(new Uint8Array([255, 220, 180, 255]), 1, 1);
        dt.needsUpdate = true;
        return dt;
      }
      const c = document.createElement('canvas');
      c.width = 128;
      c.height = 128;
      const ctx = c.getContext('2d')!;
      const g = ctx.createRadialGradient(64, 64, 2, 64, 64, 62);
      g.addColorStop(0.0, 'rgba(255,255,255,0.95)');
      g.addColorStop(0.28, 'rgba(255,255,255,0.42)');
      g.addColorStop(0.65, 'rgba(255,255,255,0.08)');
      g.addColorStop(1.0, 'rgba(255,255,255,0.0)');
      ctx.fillStyle = g;
      ctx.fillRect(0, 0, 128, 128);
      const t = new THREE.CanvasTexture(c);
      t.needsUpdate = true;
      return t;
    })();

    // Layer 2: Valve Cylindrical Soft Glow Shader (pow(abs(dot(N, V)), 3.2) -> 100% invisible edges!)
    const makeValveGlowMat = (hex: string) =>
      new THREE.ShaderMaterial({
        transparent: true,
        depthWrite: false,
        blending: THREE.AdditiveBlending,
        side: THREE.FrontSide,
        uniforms: {
          uTime: this.hazeUniforms.uTime,
          uColor: { value: new THREE.Color(hex) },
        },
        vertexShader: /* glsl */ `
          varying vec2 vUv;
          varying vec3 vNormalW;
          varying vec3 vViewDirW;
          void main() {
            vUv = uv;
            vec4 wp = modelMatrix * vec4(position, 1.0);
            vNormalW = normalize(mat3(modelMatrix) * normal);
            vViewDirW = normalize(cameraPosition - wp.xyz);
            gl_Position = projectionMatrix * viewMatrix * wp;
          }
        `,
        fragmentShader: /* glsl */ `
          uniform float uTime;
          uniform vec3 uColor;
          varying vec2 vUv;
          varying vec3 vNormalW;
          varying vec3 vViewDirW;
          void main() {
            // Edge-dissolve Fresnel: 100% transparent at cylinder silhouette -> ZERO hard cone/triangle edge!
            float edgeFade = pow(abs(dot(normalize(vNormalW), normalize(vViewDirW))), 3.2);
            // Smooth quadratic top-to-bottom atmospheric rain-haze falloff
            float vertFade = smoothstep(0.0, 0.25, vUv.y) * smoothstep(1.0, 0.85, vUv.y) * pow(vUv.y, 1.4);
            float mist = 0.86 + 0.14 * sin(vUv.y * 12.0 + uTime * 0.9 + vUv.x * 6.28);
            float alpha = edgeFade * vertFade * mist * 0.125;
            gl_FragColor = vec4(uColor, alpha);
          }
        `,
      });

    const warmValveMat = makeValveGlowMat('#E88B38');
    const coolValveMat = makeValveGlowMat('#8EB5CE');
    const valveCylGeo = new THREE.CylinderGeometry(0.65, 1.85, 5.4, 16, 1, true);

    const poolGeo = new THREE.PlaneGeometry(5.6, 5.6);
    poolGeo.rotateX(-Math.PI / 2);
    const poolMat = new THREE.MeshBasicMaterial({
      map: softGlowTex,
      color: '#FFFFFF',
      transparent: true,
      opacity: 0.16,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
    });

    const lampPositions: Array<{ x: number; z: number; warm: boolean }> = [
      { x: width + 5.2, z: 5.0, warm: true },
      { x: width + 5.2, z: 18.0, warm: false },
      { x: 28.0, z: -5.2, warm: true },
      { x: 14.0, z: -5.2, warm: false },
      { x: 22.0, z: depth + 5.2, warm: true },
      { x: 6.0, z: depth + 5.2, warm: false },
      { x: -5.2, z: 11.0, warm: true },
    ];
    const poleInst = new THREE.InstancedMesh(poleGeo, poleMat, lampPositions.length);
    poleInst.name = 'ext_streetlamp_poles';
    const poolInst = new THREE.InstancedMesh(poolGeo, poolMat, lampPositions.length);
    poolInst.name = 'ext_streetlamp_road_pools';

    lampPositions.forEach((lp, i) => {
      this.lampHeadPositions.push(new THREE.Vector3(lp.x, 6.0, lp.z));

      dummy.position.set(lp.x, 3.1, lp.z);
      dummy.rotation.set(0, 0, 0);
      dummy.scale.set(1, 1, 1);
      dummy.updateMatrix();
      poleInst.setMatrixAt(i, dummy.matrix);

      // Layer 1: Soft Gaussian Lamp Head Sprite
      const spMat = new THREE.SpriteMaterial({
        map: softGlowTex,
        color: lp.warm ? '#E88B38' : '#8EB5CE',
        transparent: true,
        opacity: 0.72,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
      });
      const sp = new THREE.Sprite(spMat);
      sp.name = `ext_lamp_halo_${i}`;
      sp.position.set(lp.x, 6.05, lp.z);
      sp.scale.set(2.4, 2.4, 1);
      this.root.add(sp);

      // Layer 2: Valve Edge-Dissolved Soft Rain-Haze Column
      const hazeMesh = new THREE.Mesh(valveCylGeo, lp.warm ? warmValveMat : coolValveMat);
      hazeMesh.name = `ext_lamp_soft_haze_${i}`;
      hazeMesh.position.set(lp.x, 3.3, lp.z);
      this.root.add(hazeMesh);

      // Layer 3: Soft Radial Wet Asphalt Reflection Pool
      dummy.position.set(lp.x, 0.01, lp.z);
      dummy.updateMatrix();
      poolInst.setMatrixAt(i, dummy.matrix);
      poolInst.setColorAt(i, tmpCol.set(lp.warm ? '#E88B38' : '#8EB5CE'));
    });
    poleInst.instanceMatrix.needsUpdate = true;
    poolInst.instanceMatrix.needsUpdate = true;
    if (poolInst.instanceColor) poolInst.instanceColor.needsUpdate = true;
    this.totalStreetInstances += lampPositions.length * 3;
    this.root.add(poleInst, poolInst);

    // 7. Parked Dark Delivery Van Silhouettes (no cartoon green cylinders!)
    const vanGeo = new THREE.BoxGeometry(4.4, 2.05, 1.85);
    const vanMat = new THREE.MeshStandardMaterial({ color: '#161B22', roughness: 0.34, metalness: 0.58 });
    const vanLocs: Array<[number, number, number]> = [
      [width + 7.6, 7.5, Math.PI / 2],
      [22.5, -7.6, 0],
      [-7.6, 14.0, Math.PI / 2],
    ];
    const vanInst = new THREE.InstancedMesh(vanGeo, vanMat, vanLocs.length);
    vanInst.name = 'ext_parked_delivery_vans';
    vanLocs.forEach(([x, z, ry], i) => {
      dummy.position.set(x, 1.05, z);
      dummy.rotation.set(0, ry, 0);
      dummy.scale.set(1, 1, 1);
      dummy.updateMatrix();
      vanInst.setMatrixAt(i, dummy.matrix);
    });
    vanInst.instanceMatrix.needsUpdate = true;
    this.totalStreetInstances += vanLocs.length;
    this.root.add(vanInst);
  }

  public update(elapsedSec: number): void {
    this.hazeUniforms.uTime.value = elapsedSec;
  }
}
