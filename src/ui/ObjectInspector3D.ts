import * as THREE from 'three';
import type { StoryQuestManager } from '../story/StoryQuestManager';

export type InspectPropKind = 'red_bucket' | 'foam_box' | 'electrician_box' | 'fuse_a';

export interface InspectorOpenOptions {
  kind: InspectPropKind;
  onActionComplete?: () => void;
  onClose?: () => void;
}

/**
 * Single-WebGL-Context 3D Floating Object Inspector (`ObjectInspector3D`):
 * - Shares the main `THREE.WebGLRenderer` via `renderer.clearDepth(); renderer.render(inspectScene, inspectCamera)`
 *   (ZERO second WebGL canvas -> prevents Android Chrome context-loss black screen!).
 * - Single-finger 360° quaternion free rotation (zero gimbal lock), portrait-responsive framing,
 *   1.6x enlarged mobile hotspot hit spheres, 5-second auto-hint anti-softlock, and strict `UI_LOCK`.
 */
export class ObjectInspector3D {
  public readonly scene = new THREE.Scene();
  public readonly camera = new THREE.PerspectiveCamera(42, 1, 0.05, 20);
  public isOpen = false;
  public activeKind: InspectPropKind | null = null;

  private readonly quest: StoryQuestManager;
  private readonly hostRoot: HTMLElement | null;
  private readonly overlayEl: HTMLDivElement | null = null;
  private readonly titleEl: HTMLDivElement | null = null;
  private readonly hintEl: HTMLDivElement | null = null;
  private readonly actionBtnEl: HTMLButtonElement | null = null;

  private readonly pivot = new THREE.Group();
  private hotspotMeshes: THREE.Mesh[] = [];
  private animTargets: {
    tapeMesh?: THREE.Object3D;
    keyMesh?: THREE.Object3D;
    lidPivot?: THREE.Object3D;
    claspMeshes?: THREE.Object3D[];
  } = {};

  private actionTriggered = false;
  private animProgress = 0;
  private openElapsed = 0;
  private onActionCompleteCb: (() => void) | null = null;
  private onCloseCb: (() => void) | null = null;

  // Touch / Mouse single-finger quaternion drag state
  private dragPointerId: number | null = null;
  private lastX = 0;
  private lastY = 0;
  private dragDist = 0;
  private readonly raycaster = new THREE.Raycaster();
  private readonly ndc = new THREE.Vector2();

  constructor(quest: StoryQuestManager, hostRoot: HTMLElement | null = null) {
    this.quest = quest;
    this.hostRoot = hostRoot;

    this.camera.position.set(0, 0.05, 1.55);
    this.camera.lookAt(0, 0, 0);

    // 1. WebGL Dark Vignette Backdrop (rendered inside inspectScene behind pivot -> 100% RAZOR-SHARP 3D prop, ZERO CSS blur!)
    const backdropMat = new THREE.ShaderMaterial({
      transparent: true,
      depthTest: false,
      depthWrite: false,
      uniforms: {},
      vertexShader: /* glsl */ `
        varying vec2 vUv;
        void main() {
          vUv = uv;
          gl_Position = vec4(position.xy, 0.999, 1.0);
        }
      `,
      fragmentShader: /* glsl */ `
        varying vec2 vUv;
        void main() {
          float d = length((vUv - 0.5) * vec2(1.15, 1.35));
          float alpha = clamp(0.76 + smoothstep(0.25, 0.88, d) * 0.18, 0.0, 0.94);
          gl_FragColor = vec4(0.015, 0.022, 0.032, alpha);
        }
      `,
    });
    const backdropQuad = new THREE.Mesh(new THREE.PlaneGeometry(2, 2), backdropMat);
    backdropQuad.frustumCulled = false;
    backdropQuad.renderOrder = -10;

    // 2. Dramatic 3-point horror studio lighting (0 dynamic PointLights -> zero impact on main world budget!)
    const amb = new THREE.AmbientLight('#5C6E7E', 0.65);
    const keyLight = new THREE.DirectionalLight('#EEF4FA', 2.05);
    keyLight.position.set(1.8, 2.4, 2.6);
    const rimTeal = new THREE.DirectionalLight('#2EA89E', 1.05);
    rimTeal.position.set(-2.4, 0.8, -1.6);
    const rimAmber = new THREE.DirectionalLight('#C86A28', 0.65);
    rimAmber.position.set(1.6, -1.8, -1.4);
    this.scene.add(backdropQuad, amb, keyLight, rimTeal, rimAmber, this.pivot);

    if (typeof document !== 'undefined' && this.hostRoot) {
      const ov = document.createElement('div');
      ov.id = 'story-inspector-overlay';
      ov.style.cssText =
        'position:fixed;inset:0;z-index:45;display:none;flex-direction:column;justify-content:space-between;' +
        'pointer-events:auto;background:transparent;' +
        'touch-action:none;user-select:none;';

      const topBar = document.createElement('div');
      topBar.style.cssText =
        'display:flex;align-items:center;justify-content:space-between;padding:18px 18px 8px;color:#F0ECE2;';
      const title = document.createElement('div');
      title.style.cssText = 'font-size:17px;font-weight:700;letter-spacing:0.06em;text-shadow:0 2px 8px #000;';
      const closeBtn = document.createElement('button');
      closeBtn.textContent = '關閉 ✕';
      closeBtn.style.cssText =
        'background:rgba(24,28,36,0.88);color:#F2ECE4;border:1px solid rgba(255,255,255,0.28);' +
        'border-radius:10px;padding:8px 14px;font-size:14px;font-weight:600;cursor:pointer;';
      closeBtn.addEventListener('click', (e) => {
        e.stopPropagation();
        this.close();
      });
      topBar.append(title, closeBtn);

      const bottomBar = document.createElement('div');
      bottomBar.style.cssText =
        'display:flex;flex-direction:column;align-items:center;gap:10px;padding:12px 18px 28px;text-align:center;';
      const hint = document.createElement('div');
      hint.style.cssText =
        'font-size:14px;color:#E6DEC8;background:rgba(10,14,20,0.82);padding:8px 14px;border-radius:10px;' +
        'border:1px solid rgba(255,255,255,0.16);max-width:340px;line-height:1.45;transition:opacity 0.4s;';
      const actBtn = document.createElement('button');
      actBtn.style.cssText =
        'display:none;background:#A61E26;color:#FFF;border:1px solid rgba(255,220,200,0.45);border-radius:12px;' +
        'padding:10px 20px;font-size:15px;font-weight:700;cursor:pointer;box-shadow:0 4px 16px rgba(166,30,38,0.45);';
      actBtn.addEventListener('click', (e) => {
        e.stopPropagation();
        this.triggerPrimaryAction();
      });
      bottomBar.append(hint, actBtn);

      ov.append(topBar, bottomBar);
      this.hostRoot.appendChild(ov);

      this.overlayEl = ov;
      this.titleEl = title;
      this.hintEl = hint;
      this.actionBtnEl = actBtn;

      this.bindPointerEvents(ov);
    }
  }

  private bindPointerEvents(el: HTMLElement): void {
    el.addEventListener('pointerdown', (e) => {
      if ((e.target as HTMLElement).tagName === 'BUTTON') return;
      this.dragPointerId = e.pointerId;
      this.lastX = e.clientX;
      this.lastY = e.clientY;
      this.dragDist = 0;
    });
    el.addEventListener('pointermove', (e) => {
      if (!this.isOpen || e.pointerId !== this.dragPointerId) return;
      const dx = e.clientX - this.lastX;
      const dy = e.clientY - this.lastY;
      this.lastX = e.clientX;
      this.lastY = e.clientY;
      this.dragDist += Math.hypot(dx, dy);

      // True gimbal-lock-free quaternion trackball rotation
      const qY = new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 1, 0), dx * 0.011);
      const qX = new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(1, 0, 0), dy * 0.011);
      this.pivot.quaternion.premultiply(qY);
      this.pivot.quaternion.premultiply(qX);
    });
    const finishPointer = (e: PointerEvent) => {
      if (e.pointerId !== this.dragPointerId) return;
      const wasTap = this.dragDist < 12;
      this.dragPointerId = null;
      if (wasTap && this.isOpen && !this.actionTriggered) {
        this.tryTapHotspot(e.clientX, e.clientY);
      }
    };
    el.addEventListener('pointerup', finishPointer);
    el.addEventListener('pointercancel', finishPointer);
  }

  private tryTapHotspot(clientX: number, clientY: number): void {
    if (typeof window === 'undefined' || this.hotspotMeshes.length === 0) return;
    this.ndc.x = (clientX / Math.max(1, window.innerWidth)) * 2 - 1;
    this.ndc.y = -(clientY / Math.max(1, window.innerHeight)) * 2 + 1;
    this.raycaster.setFromCamera(this.ndc, this.camera);
    const hits = this.raycaster.intersectObjects(this.hotspotMeshes, false);
    if (hits.length > 0) {
      this.triggerPrimaryAction();
    }
  }

  public triggerPrimaryAction(): void {
    if (!this.isOpen || this.actionTriggered) return;
    this.actionTriggered = true;
    this.animProgress = 0;
    if (this.actionBtnEl) this.actionBtnEl.style.display = 'none';
    if (this.hintEl) {
      if (this.activeKind === 'red_bucket') this.hintEl.textContent = '撕開透明封箱膠紙……獲得【管理處銀匙】！';
      if (this.activeKind === 'foam_box') this.hintEl.textContent = '撥開生鏽鐵扣掀開箱蓋……獲得【Fuse B】！';
      if (this.activeKind === 'electrician_box') this.hintEl.textContent = '解開金屬扣揭蓋……獲得【Fuse C】與【01:44 停格手錶】！';
      if (this.activeKind === 'fuse_a') this.hintEl.textContent = '確認標籤：FUSE-A 60A（陶瓷管身有焦黑電弧痕）。';
    }
    this.onActionCompleteCb?.();
  }

  public open(opts: InspectorOpenOptions): void {
    this.activeKind = opts.kind;
    this.isOpen = true;
    this.actionTriggered = false;
    this.animProgress = 0;
    this.openElapsed = 0;
    this.dragPointerId = null;
    this.onActionCompleteCb = opts.onActionComplete ?? null;
    this.onCloseCb = opts.onClose ?? null;

    this.quest.setUiLock('inspector3d', true);
    this.buildPropModel(opts.kind);

    if (this.overlayEl && this.titleEl && this.hintEl && this.actionBtnEl) {
      this.overlayEl.style.display = 'flex';
      const meta: Record<InspectPropKind, { title: string; initHint: string; btn: string }> = {
        red_bucket: {
          title: '舊紅色膠水桶',
          initHint: '單指滑動檢視物件',
          btn: '撕開膠紙取銀匙',
        },
        foam_box: {
          title: '封箱發泡膠箱',
          initHint: '單指滑動檢視物件',
          btn: '撥開鐵扣掀開箱蓋',
        },
        electrician_box: {
          title: '生鏽金屬電工盒',
          initHint: '單指滑動檢視物件',
          btn: '解開金屬扣打開鐵盒',
        },
        fuse_a: {
          title: '高壓陶瓷保險絲 FUSE-A',
          initHint: '單指滑動檢視物件',
          btn: '收進道具欄',
        },
      };
      this.titleEl.textContent = meta[opts.kind].title;
      this.hintEl.textContent = meta[opts.kind].initHint;
      this.actionBtnEl.textContent = meta[opts.kind].btn;
      this.actionBtnEl.style.display = opts.kind === 'fuse_a' ? 'inline-block' : 'none';
    }
  }

  public close(): void {
    if (!this.isOpen) return;
    this.isOpen = false;
    this.activeKind = null;
    this.dragPointerId = null;
    if (this.overlayEl) this.overlayEl.style.display = 'none';
    this.quest.setUiLock('inspector3d', false);
    const cb = this.onCloseCb;
    this.onCloseCb = null;
    cb?.();
  }

  private clearPivot(): void {
    while (this.pivot.children.length > 0) {
      this.pivot.remove(this.pivot.children[0]);
    }
    this.hotspotMeshes = [];
    this.animTargets = {};
    this.pivot.rotation.set(0.25, 0.35, 0);
  }

  private addHotspotSphere(parent: THREE.Object3D, pos: THREE.Vector3, baseRadius: number): void {
    // 1.6x enlarged invisible hit sphere for effortless mobile tapping!
    const hs = new THREE.Mesh(
      new THREE.SphereGeometry(baseRadius * 1.6, 10, 10),
      new THREE.MeshBasicMaterial({ visible: false })
    );
    hs.position.copy(pos);
    parent.add(hs);
    this.hotspotMeshes.push(hs);
  }

  private makeGrimeTexture(baseHex: string, stainHex: string, speckleCount = 220): THREE.CanvasTexture | null {
    if (typeof document === 'undefined') return null;
    const c = document.createElement('canvas');
    c.width = 256;
    c.height = 256;
    const ctx = c.getContext('2d');
    if (!ctx) return null;
    ctx.fillStyle = baseHex;
    ctx.fillRect(0, 0, 256, 256);
    for (let i = 0; i < 36; i++) {
      const x = (i * 53) % 256;
      const y = (i * 97) % 256;
      const r = 10 + (i % 24);
      const grad = ctx.createRadialGradient(x, y, 1, x, y, r);
      grad.addColorStop(0, stainHex);
      grad.addColorStop(1, 'rgba(0,0,0,0)');
      ctx.fillStyle = grad;
      ctx.fillRect(x - r, y - r, r * 2, r * 2);
    }
    for (let i = 0; i < speckleCount; i++) {
      const x = (i * 71 + 13) % 256;
      const y = (i * 43 + 29) % 256;
      ctx.fillStyle = i % 3 === 0 ? 'rgba(255,255,255,0.09)' : 'rgba(12,8,6,0.22)';
      ctx.fillRect(x, y, i % 5 === 0 ? 8 : 2, 1.5);
    }
    const tex = new THREE.CanvasTexture(c);
    tex.colorSpace = THREE.SRGBColorSpace;
    tex.wrapS = tex.wrapT = THREE.RepeatWrapping;
    return tex;
  }

  private buildPropModel(kind: InspectPropKind): void {
    this.clearPivot();

    if (kind === 'red_bucket') {
      const grimeTex = this.makeGrimeTexture('#9C191F', 'rgba(22, 12, 10, 0.42)', 260);
      const bucketMat = new THREE.MeshStandardMaterial({
        map: grimeTex,
        bumpMap: grimeTex,
        bumpScale: 0.014,
        roughness: 0.56,
        metalness: 0.06,
      });
      const bucket = new THREE.Mesh(
        new THREE.CylinderGeometry(0.22, 0.28, 0.42, 28, 1, false),
        bucketMat
      );
      const rimTop = new THREE.Mesh(new THREE.TorusGeometry(0.282, 0.015, 10, 28), bucketMat);
      rimTop.rotation.x = Math.PI / 2;
      rimTop.position.y = -0.195;
      const rimMid = new THREE.Mesh(new THREE.TorusGeometry(0.272, 0.009, 8, 28), bucketMat);
      rimMid.rotation.x = Math.PI / 2;
      rimMid.position.y = -0.155;
      const handle = new THREE.Mesh(
        new THREE.TorusGeometry(0.26, 0.006, 8, 24, Math.PI),
        new THREE.MeshStandardMaterial({ color: '#7C868E', roughness: 0.48, metalness: 0.85 })
      );
      handle.position.set(0, -0.16, 0.04);
      handle.rotation.x = 0.72;
      this.pivot.add(bucket, rimTop, rimMid, handle);

      // Bottom recessed base with translucent packing tape + serrated 3D silver key!
      const keyGroup = new THREE.Group();
      const keyMat = new THREE.MeshStandardMaterial({ color: '#CFD8E0', roughness: 0.24, metalness: 0.94 });
      const keyHead = new THREE.Mesh(new THREE.TorusGeometry(0.036, 0.01, 10, 18), keyMat);
      const keyShaft = new THREE.Mesh(new THREE.BoxGeometry(0.115, 0.014, 0.008), keyMat);
      keyShaft.position.x = 0.072;
      const tooth1 = new THREE.Mesh(new THREE.BoxGeometry(0.014, 0.018, 0.007), keyMat);
      tooth1.position.set(0.095, -0.014, 0);
      const tooth2 = new THREE.Mesh(new THREE.BoxGeometry(0.012, 0.015, 0.007), keyMat);
      tooth2.position.set(0.116, -0.012, 0);
      keyGroup.add(keyHead, keyShaft, tooth1, tooth2);
      keyGroup.position.set(-0.02, -0.214, 0);
      keyGroup.rotation.x = Math.PI / 2;
      this.pivot.add(keyGroup);

      const tape = new THREE.Mesh(
        new THREE.PlaneGeometry(0.24, 0.09),
        new THREE.MeshStandardMaterial({
          color: '#E6DEC4',
          transparent: true,
          opacity: 0.52,
          roughness: 0.25,
          side: THREE.DoubleSide,
        })
      );
      tape.position.set(0.01, -0.222, 0);
      tape.rotation.x = Math.PI / 2;
      this.pivot.add(tape);

      this.animTargets.tapeMesh = tape;
      this.animTargets.keyMesh = keyGroup;
      this.addHotspotSphere(this.pivot, new THREE.Vector3(0, -0.22, 0), 0.14);
    } else if (kind === 'foam_box') {
      const boxBody = new THREE.Mesh(
        new THREE.BoxGeometry(0.56, 0.28, 0.40),
        new THREE.MeshStandardMaterial({ color: '#D2CDC2', roughness: 0.88 })
      );
      boxBody.position.y = -0.06;
      this.pivot.add(boxBody);

      const lidPivot = new THREE.Group();
      lidPivot.position.set(0, 0.08, -0.20);
      const lid = new THREE.Mesh(
        new THREE.BoxGeometry(0.58, 0.05, 0.42),
        new THREE.MeshStandardMaterial({ color: '#DCD6CA', roughness: 0.86 })
      );
      lid.position.set(0, 0.025, 0.20);
      lidPivot.add(lid);
      this.pivot.add(lidPivot);

      // Fuse B tucked inside the box
      const fuseB = this.createFuseMesh('#C84426');
      fuseB.position.set(0, 0.02, 0);
      this.pivot.add(fuseB);

      // 2 Rusted side clasps
      const claspMat = new THREE.MeshStandardMaterial({ color: '#6E3B26', roughness: 0.72, metalness: 0.75 });
      const c1 = new THREE.Mesh(new THREE.BoxGeometry(0.04, 0.10, 0.03), claspMat);
      c1.position.set(-0.16, 0.06, 0.215);
      const c2 = new THREE.Mesh(new THREE.BoxGeometry(0.04, 0.10, 0.03), claspMat);
      c2.position.set(0.16, 0.06, 0.215);
      this.pivot.add(c1, c2);

      this.animTargets.lidPivot = lidPivot;
      this.animTargets.claspMeshes = [c1, c2];
      this.addHotspotSphere(this.pivot, new THREE.Vector3(0, 0.06, 0.22), 0.16);
    } else if (kind === 'electrician_box') {
      const rustMat = new THREE.MeshStandardMaterial({ color: '#583A2C', roughness: 0.74, metalness: 0.72 });
      const base = new THREE.Mesh(new THREE.BoxGeometry(0.52, 0.18, 0.34), rustMat);
      base.position.y = -0.05;
      this.pivot.add(base);

      // Underside scratched text `11.14 開門`
      if (typeof document !== 'undefined') {
        const c = document.createElement('canvas');
        c.width = 256;
        c.height = 128;
        const ctx = c.getContext('2d')!;
        ctx.fillStyle = '#4A3024';
        ctx.fillRect(0, 0, 256, 128);
        ctx.fillStyle = '#D8CFC2';
        ctx.font = 'bold 34px serif';
        ctx.textAlign = 'center';
        ctx.fillText('11.14  開門', 128, 74);
        const tex = new THREE.CanvasTexture(c);
        const bottomPlate = new THREE.Mesh(
          new THREE.PlaneGeometry(0.46, 0.26),
          new THREE.MeshBasicMaterial({ map: tex })
        );
        bottomPlate.position.set(0, -0.143, 0);
        bottomPlate.rotation.x = Math.PI / 2;
        this.pivot.add(bottomPlate);
      }

      const lidPivot = new THREE.Group();
      lidPivot.position.set(0, 0.04, -0.17);
      const lid = new THREE.Mesh(new THREE.BoxGeometry(0.53, 0.05, 0.35), rustMat);
      lid.position.set(0, 0.025, 0.17);
      lidPivot.add(lid);
      this.pivot.add(lidPivot);

      // Fuse C + stopped 01:44 wristwatch inside
      const fuseC = this.createFuseMesh('#2A8E62');
      fuseC.position.set(-0.08, 0.01, 0);
      const watch = new THREE.Mesh(
        new THREE.CylinderGeometry(0.055, 0.055, 0.018, 16),
        new THREE.MeshStandardMaterial({ color: '#C8B89A', roughness: 0.32, metalness: 0.85 })
      );
      watch.position.set(0.12, 0.01, 0.02);
      this.pivot.add(fuseC, watch);

      const latch = new THREE.Mesh(
        new THREE.BoxGeometry(0.07, 0.09, 0.03),
        new THREE.MeshStandardMaterial({ color: '#9EA6AC', roughness: 0.4, metalness: 0.85 })
      );
      latch.position.set(0, 0.03, 0.185);
      this.pivot.add(latch);

      this.animTargets.lidPivot = lidPivot;
      this.animTargets.claspMeshes = [latch];
      this.addHotspotSphere(this.pivot, new THREE.Vector3(0, 0.03, 0.19), 0.15);
    } else {
      const fuseA = this.createFuseMesh('#D89E28');
      fuseA.scale.setScalar(1.45);
      this.pivot.add(fuseA);
      this.addHotspotSphere(this.pivot, new THREE.Vector3(0, 0, 0), 0.18);
    }
  }

  private createFuseMesh(bandHex: string): THREE.Group {
    const g = new THREE.Group();
    const ceramic = new THREE.Mesh(
      new THREE.CylinderGeometry(0.042, 0.042, 0.24, 16),
      new THREE.MeshStandardMaterial({ color: '#E2DDD2', roughness: 0.55, metalness: 0.05 })
    );
    ceramic.rotation.z = Math.PI / 2;
    const band = new THREE.Mesh(
      new THREE.CylinderGeometry(0.044, 0.044, 0.055, 16),
      new THREE.MeshStandardMaterial({ color: bandHex, roughness: 0.42 })
    );
    band.rotation.z = Math.PI / 2;
    const brassMat = new THREE.MeshStandardMaterial({ color: '#B88C38', roughness: 0.28, metalness: 0.88 });
    const capL = new THREE.Mesh(new THREE.CylinderGeometry(0.045, 0.045, 0.045, 16), brassMat);
    capL.rotation.z = Math.PI / 2;
    capL.position.x = -0.125;
    const capR = capL.clone();
    capR.position.x = 0.125;
    g.add(ceramic, band, capL, capR);
    return g;
  }

  public update(dt: number, width: number, height: number): void {
    if (!this.isOpen) return;
    const safeDt = Math.min(dt, 0.05);
    this.openElapsed += safeDt;

    this.camera.aspect = width / Math.max(1, height);
    // Keep object comfortably framed on portrait mobile (390x844) without overlapping top/bottom bars
    const isPortrait = height > width;
    this.camera.position.z = isPortrait ? 1.88 : 1.42;
    this.camera.updateProjectionMatrix();

    // Gentle non-spoiler nudge ONLY after 12 seconds without tapping hotspot
    if (!this.actionTriggered && this.openElapsed >= 12.0 && this.actionBtnEl) {
      this.actionBtnEl.style.display = 'inline-block';
      if (this.hintEl) {
        this.hintEl.textContent = '不妨翻轉四周睇吓';
      }
    }

    if (this.actionTriggered && this.animProgress < 1.0) {
      this.animProgress = Math.min(1.0, this.animProgress + safeDt * 1.8);
      const t = this.animProgress;
      if (this.animTargets.tapeMesh) {
        this.animTargets.tapeMesh.position.y = -0.222 - t * 0.12;
        this.animTargets.tapeMesh.rotation.z = t * 0.85;
      }
      if (this.animTargets.keyMesh) {
        this.animTargets.keyMesh.position.y = -0.215 - t * 0.06;
      }
      if (this.animTargets.lidPivot) {
        this.animTargets.lidPivot.rotation.x = -t * 1.45;
      }
      if (this.animTargets.claspMeshes) {
        for (const c of this.animTargets.claspMeshes) {
          c.rotation.x = t * 0.9;
        }
      }
    }
  }

  /**
   * Renders the 3D inspected prop directly on top of the main WebGL canvas using the SAME WebGL context!
   */
  public renderOverlay(renderer: THREE.WebGLRenderer): void {
    if (!this.isOpen) return;
    const prevAutoClear = renderer.autoClear;
    renderer.autoClear = false;
    renderer.clearDepth();
    renderer.render(this.scene, this.camera);
    renderer.autoClear = prevAutoClear;
  }
}
