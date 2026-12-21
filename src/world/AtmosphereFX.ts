import * as THREE from 'three';

interface DripPoint {
  x: number;
  z: number;
  startY: number;
  y: number;
  vy: number;
  cooldown: number;
  rippleAge: number;
  rippleActive: boolean;
}

/**
 * Cinematic Midnight Atmosphere FX (auto-disabled in Power-Saving mode):
 * 1. 600 GPU floating airborne dust motes illuminated dynamically inside the player's flashlight beam & lamps
 * 2. Slow drifting low-lying cold ground mist (y = 0.06..0.42m)
 * 3. Falling 3D ceiling water droplets triggering concentric puddle ripple bursts + 3D spatial drip echoes
 */
export class AtmosphereFX {
  public readonly root = new THREE.Group();

  private readonly dustPoints: THREE.Points;
  private readonly dustUniforms: {
    uTime: { value: number };
    uLightPos: { value: THREE.Vector3 };
    uLightDir: { value: THREE.Vector3 };
    uLightOn: { value: number };
  };
  private readonly mistMesh: THREE.InstancedMesh;
  private readonly dropMesh: THREE.InstancedMesh;
  private readonly rippleMesh: THREE.InstancedMesh;
  private readonly drips: DripPoint[] = [];
  private readonly dummy = new THREE.Object3D();
  private enabled = true;

  constructor() {
    this.root.name = 'AtmosphereFX';

    // 1. 600 GPU Airborne Dust Motes illuminated inside flashlight beam & damp market lamps
    const count = 600;
    const positions = new Float32Array(count * 3);
    const phases = new Float32Array(count);
    let seed = 710144;
    const rand = () => ((seed = (seed * 1664525 + 1013904223) >>> 0) / 0xffffffff);
    for (let i = 0; i < count; i++) {
      positions[i * 3 + 0] = 1.0 + rand() * 30.5;
      positions[i * 3 + 1] = 0.25 + rand() * 3.05;
      positions[i * 3 + 2] = 1.0 + rand() * 21.0;
      phases[i] = rand() * Math.PI * 2;
    }
    const dustGeo = new THREE.BufferGeometry();
    dustGeo.setAttribute('position', new THREE.BufferAttribute(positions, 3));
    dustGeo.setAttribute('aPhase', new THREE.BufferAttribute(phases, 1));

    this.dustUniforms = {
      uTime: { value: 0 },
      uLightPos: { value: new THREE.Vector3(31, 1.6, 5) },
      uLightDir: { value: new THREE.Vector3(-1, 0, 0) },
      uLightOn: { value: 1.0 },
    };

    const dustMat = new THREE.ShaderMaterial({
      uniforms: this.dustUniforms,
      transparent: true,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
      vertexShader: /* glsl */ `
        attribute float aPhase;
        uniform float uTime;
        uniform vec3 uLightPos;
        uniform vec3 uLightDir;
        uniform float uLightOn;
        varying float vAlpha;
        void main() {
          vec3 p = position;
          p.x += sin(uTime * 0.35 + aPhase) * 0.14;
          p.y += cos(uTime * 0.28 + aPhase * 1.3) * 0.09;
          p.z += sin(uTime * 0.31 + aPhase * 0.8) * 0.14;
          vec3 toP = p - uLightPos;
          float dist = length(toP);
          float cone = max(0.0, dot(normalize(toP + vec3(1e-5)), normalize(uLightDir)));
          float beam = smoothstep(0.84, 0.985, cone) * smoothstep(10.5, 0.8, dist) * uLightOn;
          float ambient = 0.055 * smoothstep(14.0, 2.0, dist);
          vAlpha = clamp(beam * 0.42 + ambient, 0.0, 0.48);
          vec4 mv = modelViewMatrix * vec4(p, 1.0);
          gl_PointSize = clamp(14.0 / max(-mv.z, 0.6), 1.2, 4.2);
          gl_Position = projectionMatrix * mv;
        }
      `,
      fragmentShader: /* glsl */ `
        varying float vAlpha;
        void main() {
          vec2 c = gl_PointCoord - 0.5;
          float d = dot(c, c);
          if (d > 0.25) discard;
          float soft = smoothstep(0.25, 0.0, d);
          gl_FragColor = vec4(0.86, 0.90, 0.92, soft * vAlpha);
        }
      `,
    });
    this.dustPoints = new THREE.Points(dustGeo, dustMat);
    this.dustPoints.frustumCulled = false;
    this.root.add(this.dustPoints);

    // 2. Low-lying cold damp floor mist wisps (y = 0.12..0.38m, subtle & non-obscuring)
    const mistTex = (() => {
      if (typeof document === 'undefined') {
        const dt = new THREE.DataTexture(new Uint8Array([160, 175, 185, 60]), 1, 1);
        dt.needsUpdate = true;
        return dt;
      }
      const c = document.createElement('canvas');
      c.width = 64;
      c.height = 64;
      const ctx = c.getContext('2d')!;
      const g = ctx.createRadialGradient(32, 32, 4, 32, 32, 30);
      g.addColorStop(0, 'rgba(130, 152, 168, 0.14)');
      g.addColorStop(0.55, 'rgba(110, 132, 148, 0.06)');
      g.addColorStop(1, 'rgba(80, 100, 115, 0.0)');
      ctx.fillStyle = g;
      ctx.fillRect(0, 0, 64, 64);
      const t = new THREE.CanvasTexture(c);
      t.needsUpdate = true;
      return t;
    })();

    const mistGeo = new THREE.PlaneGeometry(3.2, 3.2);
    mistGeo.rotateX(-Math.PI / 2);
    const mistMat = new THREE.MeshBasicMaterial({
      map: mistTex,
      transparent: true,
      depthWrite: false,
      opacity: 0.55,
    });
    const mistSpots: Array<[number, number, number]> = [
      [18.2, 0.12, 9.5], [21.5, 0.15, 12.6], [12.4, 0.14, 13.0],
      [7.8, 0.12, 6.2], [12.6, 0.16, 18.2], [6.8, 0.14, 20.6],
      [28.5, 0.12, 5.2], [25.6, 0.15, 13.4], [5.4, 0.14, 10.6],
    ];
    this.mistMesh = new THREE.InstancedMesh(mistGeo, mistMat, mistSpots.length);
    mistSpots.forEach(([x, y, z], i) => {
      this.dummy.position.set(x, y, z);
      this.dummy.rotation.set(0, i * 0.7, 0);
      this.dummy.scale.set(1.0, 1.0, 1.0);
      this.dummy.updateMatrix();
      this.mistMesh.setMatrixAt(i, this.dummy.matrix);
    });
    this.mistMesh.instanceMatrix.needsUpdate = true;
    this.root.add(this.mistMesh);

    // 3. Falling 3D Ceiling Water Droplets + Real-Time Floor Puddle Ripple Rings
    const dripCoords: Array<[number, number]> = [
      [11.2, 15.35], // Washbasin corner
      [18.4, 9.6],   // Central TCL puddle
      [20.2, 12.6],  // Frozen corridor drain
      [12.2, 13.2],  // Butcher drain
      [6.2, 10.2],   // Fish stall wet floor
      [7.9, 6.4],    // Sundries narrow alley
      [12.4, 19.6],  // Plant room corridor
      [5.6, 20.6],   // Emergency escape corridor
    ];
    dripCoords.forEach(([x, z], i) => {
      this.drips.push({
        x,
        z,
        startY: 3.15,
        y: 3.15,
        vy: 0,
        cooldown: 0.6 + i * 0.55,
        rippleAge: 9.0,
        rippleActive: false,
      });
    });

    const dropGeo = new THREE.SphereGeometry(0.014, 6, 5);
    dropGeo.scale(0.8, 1.7, 0.8);
    const dropMat = new THREE.MeshStandardMaterial({
      color: '#C8DCE8',
      roughness: 0.08,
      metalness: 0.15,
      transparent: true,
      opacity: 0.85,
    });
    this.dropMesh = new THREE.InstancedMesh(dropGeo, dropMat, this.drips.length);

    const ringGeo = new THREE.RingGeometry(0.08, 0.11, 20);
    ringGeo.rotateX(-Math.PI / 2);
    const ringMat = new THREE.MeshBasicMaterial({
      color: '#9CB8C8',
      transparent: true,
      opacity: 0.45,
      depthWrite: false,
    });
    this.rippleMesh = new THREE.InstancedMesh(ringGeo, ringMat, this.drips.length);
    this.rippleMesh.renderOrder = 4;
    this.root.add(this.dropMesh, this.rippleMesh);
  }

  public setEnabled(on: boolean): void {
    this.enabled = on;
    this.root.visible = on;
  }

  public update(
    dt: number,
    elapsedSec: number,
    cameraPos: THREE.Vector3,
    cameraDir: THREE.Vector3,
    flashlightOn: boolean,
    onDripHit?: (pos: THREE.Vector3) => void
  ): void {
    if (!this.enabled) return;
    this.dustUniforms.uTime.value = elapsedSec;
    this.dustUniforms.uLightPos.value.copy(cameraPos);
    this.dustUniforms.uLightDir.value.copy(cameraDir);
    this.dustUniforms.uLightOn.value = flashlightOn ? 1.0 : 0.0;

    const hitPos = new THREE.Vector3();
    for (let i = 0; i < this.drips.length; i++) {
      const d = this.drips[i];
      if (d.cooldown > 0) {
        d.cooldown -= dt;
        this.dummy.position.set(d.x, -10, d.z);
        this.dummy.scale.setScalar(0.01);
        this.dummy.updateMatrix();
        this.dropMesh.setMatrixAt(i, this.dummy.matrix);
      } else {
        d.vy += 9.2 * dt;
        d.y -= d.vy * dt;
        if (d.y <= 0.02) {
          d.y = d.startY;
          d.vy = 0;
          d.cooldown = 1.6 + ((i * 37) % 10) * 0.35;
          d.rippleActive = true;
          d.rippleAge = 0;
          if (onDripHit) {
            hitPos.set(d.x, 0.02, d.z);
            onDripHit(hitPos);
          }
        }
        this.dummy.position.set(d.x, d.y, d.z);
        this.dummy.rotation.set(0, 0, 0);
        this.dummy.scale.setScalar(1.0);
        this.dummy.updateMatrix();
        this.dropMesh.setMatrixAt(i, this.dummy.matrix);
      }

      if (d.rippleActive) {
        d.rippleAge += dt;
        if (d.rippleAge > 0.95) {
          d.rippleActive = false;
          this.dummy.position.set(d.x, -10, d.z);
          this.dummy.scale.setScalar(0.01);
        } else {
          const s = 0.25 + d.rippleAge * 3.8;
          this.dummy.position.set(d.x, 0.011, d.z);
          this.dummy.rotation.set(0, 0, 0);
          this.dummy.scale.set(s, 1, s);
        }
        this.dummy.updateMatrix();
        this.rippleMesh.setMatrixAt(i, this.dummy.matrix);
      } else {
        this.dummy.position.set(d.x, -10, d.z);
        this.dummy.scale.setScalar(0.01);
        this.dummy.updateMatrix();
        this.rippleMesh.setMatrixAt(i, this.dummy.matrix);
      }
    }
    this.dropMesh.instanceMatrix.needsUpdate = true;
    this.rippleMesh.instanceMatrix.needsUpdate = true;
  }
}
