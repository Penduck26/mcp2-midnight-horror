import * as THREE from 'three';
import type { StoryQuestManager } from '../story/StoryQuestManager';

export type InspectPropKind = 'red_bucket' | 'foam_box' | 'electrician_box' | 'fuse_a';

export interface InspectorOpenOptions {
  kind: InspectPropKind;
  onActionComplete?: () => void;
  onClose?: () => void;
}

// ───────────────────────── Procedural PBR toolkit (domain-warped FBM, zero circles/squares) ─────────────────────────
const hash2 = (x: number, y: number): number => {
  let h = Math.imul(x | 0, 374761393) + Math.imul(y | 0, 668265263);
  h = Math.imul(h ^ (h >>> 13), 1274126177);
  return ((h ^ (h >>> 16)) >>> 0) / 4294967295;
};
const vnoise = (x: number, y: number): number => {
  const xi = Math.floor(x);
  const yi = Math.floor(y);
  const xf = x - xi;
  const yf = y - yi;
  const sx = xf * xf * (3 - 2 * xf);
  const sy = yf * yf * (3 - 2 * yf);
  const a = hash2(xi, yi);
  const b = hash2(xi + 1, yi);
  const c = hash2(xi, yi + 1);
  const d = hash2(xi + 1, yi + 1);
  return a + (b - a) * sx + (c - a) * sy + (a - b - c + d) * sx * sy;
};
const fbm = (x: number, y: number, oct = 5): number => {
  let s = 0;
  let a = 0.5;
  let f = 1;
  let norm = 0;
  for (let i = 0; i < oct; i++) {
    s += a * vnoise(x * f, y * f);
    norm += a;
    f *= 2.03;
    a *= 0.5;
  }
  return s / norm;
};
/** Domain-warped FBM: organic, bleeding stain shapes. */
const warpNoise = (x: number, y: number): number =>
  fbm(x + 3.1 * fbm(x + 1.7, y + 9.2, 3), y + 3.1 * fbm(x + 8.3, y + 2.8, 3), 5);
const ss = (a: number, b: number, x: number): number => {
  const t = Math.min(1, Math.max(0, (x - a) / (b - a)));
  return t * t * (3 - 2 * t);
};
const mixN = (a: number, b: number, t: number): number => a + (b - a) * t;

type Pix = [number, number, number, number, number, number?]; // r,g,b (0-255), height 0-1, roughness 0-1, alpha 0-1
interface PBRSet {
  map?: THREE.CanvasTexture;
  bump?: THREE.CanvasTexture;
  rough?: THREE.CanvasTexture;
  alpha?: THREE.CanvasTexture;
}

function makeMask(size: number, draw: (ctx: CanvasRenderingContext2D) => void): (u: number, v: number) => number {
  if (typeof document === 'undefined') return () => 0;
  const c = document.createElement('canvas');
  c.width = c.height = size;
  const ctx = c.getContext('2d');
  if (!ctx) return () => 0;
  draw(ctx);
  const data = ctx.getImageData(0, 0, size, size).data;
  return (u, v) => {
    const x = Math.min(size - 1, Math.max(0, Math.floor(u * size)));
    const y = Math.min(size - 1, Math.max(0, Math.floor(v * size)));
    return data[(y * size + x) * 4 + 3] / 255;
  };
}

function paintPBR(size: number, fn: (u: number, v: number) => Pix, wantAlpha = false): PBRSet {
  if (typeof document === 'undefined') return {};
  const mk = (): [HTMLCanvasElement, CanvasRenderingContext2D | null] => {
    const c = document.createElement('canvas');
    c.width = c.height = size;
    return [c, c.getContext('2d')];
  };
  const [cMap, xMap] = mk();
  const [cBump, xBump] = mk();
  const [cRough, xRough] = mk();
  const [cAlpha, xAlpha] = wantAlpha ? mk() : [null, null];
  if (!xMap || !xBump || !xRough) return {};
  const iMap = xMap.createImageData(size, size);
  const iBump = xBump.createImageData(size, size);
  const iRough = xRough.createImageData(size, size);
  const iAlpha = xAlpha ? xAlpha.createImageData(size, size) : null;
  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      const p = fn((x + 0.5) / size, (y + 0.5) / size);
      const i = (y * size + x) * 4;
      iMap.data[i] = p[0];
      iMap.data[i + 1] = p[1];
      iMap.data[i + 2] = p[2];
      iMap.data[i + 3] = 255;
      const h = Math.round(Math.min(1, Math.max(0, p[3])) * 255);
      iBump.data[i] = iBump.data[i + 1] = iBump.data[i + 2] = h;
      iBump.data[i + 3] = 255;
      const r = Math.round(Math.min(1, Math.max(0, p[4])) * 255);
      iRough.data[i] = iRough.data[i + 1] = iRough.data[i + 2] = r;
      iRough.data[i + 3] = 255;
      if (iAlpha) {
        const a = Math.round(Math.min(1, Math.max(0, p[5] ?? 1)) * 255);
        iAlpha.data[i] = iAlpha.data[i + 1] = iAlpha.data[i + 2] = a;
        iAlpha.data[i + 3] = 255;
      }
    }
  }
  xMap.putImageData(iMap, 0, 0);
  xBump.putImageData(iBump, 0, 0);
  xRough.putImageData(iRough, 0, 0);
  if (xAlpha && iAlpha) xAlpha.putImageData(iAlpha, 0, 0);
  const finish = (c: HTMLCanvasElement, srgb: boolean): THREE.CanvasTexture => {
    const t = new THREE.CanvasTexture(c);
    t.wrapS = t.wrapT = THREE.RepeatWrapping;
    t.anisotropy = 8;
    t.magFilter = THREE.LinearFilter;
    t.minFilter = THREE.LinearMipmapLinearFilter;
    if (srgb) t.colorSpace = THREE.SRGBColorSpace;
    return t;
  };
  return {
    map: finish(cMap, true),
    bump: finish(cBump, false),
    rough: finish(cRough, false),
    alpha: cAlpha ? finish(cAlpha, false) : undefined,
  };
}

const PBR_CACHE = new Map<string, PBRSet>();
function getPBR(key: string): PBRSet {
  const hit = PBR_CACHE.get(key);
  if (hit) return hit;
  const set = buildPBR(key);
  PBR_CACHE.set(key, set);
  return set;
}

function buildPBR(key: string): PBRSet {
  switch (key) {
    case 'bucket':
      return paintPBR(512, (u, v) => {
        const w = warpNoise(u * 6 + 1.3, v * 6 + 4.1);
        const m = fbm(u * 14, v * 14, 4);
        let r = 158 * (0.78 + 0.34 * m);
        let g = 26 * (0.78 + 0.34 * m);
        let b = 32 * (0.78 + 0.34 * m);
        const mud = ss(0.5, 0.68, warpNoise(u * 3.2 + 7, v * 3.2 + 2));
        r = mixN(r, 74, mud * 0.62);
        g = mixN(g, 56, mud * 0.62);
        b = mixN(b, 40, mud * 0.62);
        const pool = ss(0.58, 0.74, warpNoise(u * 2.4 + 11, v * 2.4 + 5));
        const drip = ss(0.56, 0.68, fbm(u * 38, v * 1.6 + 0.4 * w, 3)) * ss(0.7, 0.02, v);
        const blood = Math.min(1, pool * 0.75 + drip * 0.7);
        r = mixN(r, 60, blood * 0.85);
        g = mixN(g, 8, blood * 0.85);
        b = mixN(b, 10, blood * 0.85);
        const ridged = 1 - Math.abs(2 * fbm(u * 60 + 4, v * 9, 3) - 1);
        const scratch = ss(0.93, 0.985, ridged) * ss(0.5, 0.62, fbm(u * 5 + 2, v * 5, 3));
        r = mixN(r, 214, scratch * 0.7);
        g = mixN(g, 150, scratch * 0.7);
        b = mixN(b, 148, scratch * 0.7);
        const h = 0.5 + 0.22 * m - 0.22 * scratch + 0.06 * mud - 0.05 * blood;
        const rough = 0.5 + 0.2 * mud - 0.22 * blood - 0.15 * scratch;
        return [r, g, b, h, rough];
      });
    case 'rust':
    case 'rust_scratch': {
      const mask =
        key === 'rust_scratch'
          ? makeMask(512, (ctx) => {
              ctx.strokeStyle = '#fff';
              ctx.lineCap = 'round';
              ctx.textAlign = 'center';
              ctx.textBaseline = 'middle';
              ctx.font = 'bold 112px sans-serif';
              for (let k = 0; k < 4; k++) {
                ctx.save();
                ctx.translate(256 + (hash2(k, 3) - 0.5) * 5, 256 + (hash2(k, 7) - 0.5) * 5);
                ctx.rotate((hash2(k, 11) - 0.5) * 0.05);
                ctx.globalAlpha = 0.55 + 0.4 * hash2(k, 5);
                ctx.lineWidth = 1.1 + hash2(k, 9) * 1.3;
                ctx.strokeText('11.14 開門', 0, 0);
                ctx.restore();
              }
              ctx.globalAlpha = 0.8;
              ctx.lineWidth = 1;
              for (let k = 0; k < 60; k++) {
                const x0 = 50 + hash2(k, 21) * 412;
                const y0 = 150 + hash2(k, 23) * 212;
                const a = (hash2(k, 25) - 0.5) * 1.2;
                const len = 12 + hash2(k, 27) * 50;
                ctx.beginPath();
                ctx.moveTo(x0, y0);
                ctx.lineTo(x0 + Math.cos(a) * len, y0 + Math.sin(a) * len);
                ctx.stroke();
              }
            })
          : () => 0;
      return paintPBR(512, (u, v) => {
        const w = warpNoise(u * 5 + 2, v * 5 + 8);
        const ridge = 1 - Math.abs(2 * fbm(u * 9 + w * 2, v * 9, 5) - 1);
        const rustAmt = ss(0.35, 0.78, w * 0.7 + ridge * 0.4);
        const f2 = fbm(u * 22, v * 22, 4);
        let r = mixN(58, mixN(98, 140, f2), rustAmt);
        let g = mixN(50, mixN(46, 70, f2), rustAmt);
        let b = mixN(48, mixN(24, 30, f2), rustAmt);
        const oil = ss(0.6, 0.76, warpNoise(u * 2.5 + 5, v * 2.5 + 9));
        r = mixN(r, 22, oil * 0.75);
        g = mixN(g, 18, oil * 0.75);
        b = mixN(b, 16, oil * 0.75);
        const s = mask(u, v);
        r = mixN(r, 128, s * 0.32);
        g = mixN(g, 126, s * 0.32);
        b = mixN(b, 124, s * 0.32);
        const h = 0.55 + 0.25 * f2 + 0.12 * rustAmt - 0.5 * s;
        const rough = mixN(0.82 - 0.55 * oil, 0.16, s);
        return [r, g, b, h, rough];
      });
    }
    case 'foam':
      return paintPBR(512, (u, v) => {
        const bead = vnoise(u * 150, v * 150) * 0.6 + vnoise(u * 300 + 9, v * 300 + 4) * 0.4;
        const yellow = ss(0.4, 0.8, warpNoise(u * 2 + 3, v * 2 + 1)) * 0.6;
        let r = mixN(214, 212, yellow) - (1 - bead) * 10;
        let g = mixN(210, 192, yellow) - (1 - bead) * 10;
        let b = mixN(198, 146, yellow) - (1 - bead) * 12;
        const sn = warpNoise(u * 3 + 4, v * 3 + 1);
        const stain = ss(0.52, 0.64, sn);
        const tide = ss(0.5, 0.56, sn) * (1 - ss(0.6, 0.66, sn));
        r = mixN(r, 92, stain * 0.5 + tide * 0.2);
        g = mixN(g, 82, stain * 0.5 + tide * 0.2);
        b = mixN(b, 62, stain * 0.5 + tide * 0.2);
        const seep = ss(0.62, 0.78, warpNoise(u * 2.4 + 9, v * 2.4 + 3)) * ss(0.45, 1, v);
        r = mixN(r, 112, seep * 0.4);
        g = mixN(g, 22, seep * 0.4);
        b = mixN(b, 22, seep * 0.4);
        return [r, g, b, 0.45 + 0.4 * bead, 0.9 - 0.1 * stain];
      });
    case 'ceramic': {
      const print = makeMask(256, (ctx) => {
        ctx.fillStyle = '#fff';
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        ctx.font = 'bold 70px sans-serif';
        if ('filter' in ctx) (ctx as CanvasRenderingContext2D).filter = 'blur(1.4px)';
        ctx.fillText('60A', 128, 128);
      });
      return paintPBR(256, (u, v) => {
        const n = fbm(u * 12, v * 12, 4);
        let r = 226 * (0.92 + 0.08 * n);
        let g = 216 * (0.92 + 0.08 * n);
        let b = 196 * (0.92 + 0.08 * n);
        const w = fbm(u * 6, v * 6, 3);
        const rid = Math.abs(fbm(u * 26 + w * 3, v * 26, 4) - 0.5);
        const crack = 1 - ss(0.004, 0.02, rid);
        const soot = ss(0.4, 0.8, v) * (0.55 + 0.6 * fbm(u * 8, v * 5, 3));
        const sootC = Math.min(1, soot);
        r = mixN(r, 22, sootC * 0.85);
        g = mixN(g, 20, sootC * 0.85);
        b = mixN(b, 20, sootC * 0.85);
        r = mixN(r, 52, crack * 0.8);
        g = mixN(g, 44, crack * 0.8);
        b = mixN(b, 38, crack * 0.8);
        const pr = print(u, v) * ss(0.35, 0.6, fbm(u * 30, v * 30, 3)) * (1 - sootC * 0.7);
        r = mixN(r, 70, pr * 0.75);
        g = mixN(g, 58, pr * 0.75);
        b = mixN(b, 52, pr * 0.75);
        return [r, g, b, 0.55 + 0.1 * n - 0.3 * crack, 0.5 + 0.25 * sootC + 0.2 * crack];
      });
    }
    case 'copper':
      return paintPBR(256, (u, v) => {
        const br = fbm(u * 3, v * 180, 3);
        const ox = ss(0.55, 0.72, warpNoise(u * 4 + 3, v * 4 + 1));
        const k = 0.65 + 0.55 * br;
        let r = 172 * k;
        let g = 98 * k;
        let b = 56 * k;
        r = mixN(r, 74, ox * 0.55);
        g = mixN(g, 118, ox * 0.55);
        b = mixN(b, 98, ox * 0.55);
        return [r, g, b, 0.5 + 0.12 * br, 0.34 + 0.32 * ox + 0.1 * br];
      });
    case 'oilpaper':
      return paintPBR(256, (u, v) => {
        const k = 0.8 + 0.4 * fbm(u * 20, v * 20, 4);
        const ice = ss(0.55, 0.66, warpNoise(u * 3 + 6, v * 3 + 2));
        const r = mixN(30 * k, 150, ice * 0.55);
        const g = mixN(32 * k, 168, ice * 0.55);
        const b = mixN(30 * k, 178, ice * 0.55);
        return [r, g, b, 0.5 + 0.2 * fbm(u * 34, v * 34, 4), 0.32 + 0.25 * ice];
      });
    case 'tape':
      return paintPBR(
        256,
        (u, v) => {
          const wr = 1 - Math.abs(2 * fbm(u * 10 + 3, v * 4 + 1, 4) - 1);
          const n = fbm(u * 12, v * 12, 3);
          const d = Math.min(u, 1 - u, v, 1 - v);
          const edge = ss(0.03 + 0.07 * n, 0.09 + 0.08 * n, d);
          const glue = 0.5 + 0.5 * fbm(u * 5 + 9, v * 5, 3);
          const a = edge * (0.34 + 0.4 * wr) * (0.8 + 0.2 * glue);
          return [228 - 14 * glue, 222 - 14 * glue, 200 - 12 * glue, 0.3 + 0.7 * wr, 0.62 - 0.25 * wr, a];
        },
        true
      );
    default:
      return {};
  }
}

function pbrMat(
  key: string,
  extra: THREE.MeshStandardMaterialParameters & { bumpScale?: number } = {}
): THREE.MeshStandardMaterial {
  const s = getPBR(key);
  return new THREE.MeshStandardMaterial({
    map: s.map,
    bumpMap: s.bump,
    roughnessMap: s.rough,
    bumpScale: 0.02,
    roughness: 1,
    metalness: 0.05,
    ...extra,
  });
}

/**
 * Single-WebGL-Context 3D Floating Object Inspector (`ObjectInspector3D`):
 * - Shares the main `THREE.WebGLRenderer` via `renderer.clearDepth(); renderer.render(inspectScene, inspectCamera)`
 *   (ZERO second WebGL canvas -> prevents Android Chrome context-loss black screen!).
 * - Single-finger 360° quaternion free rotation (zero gimbal lock), portrait-responsive framing,
 *   1.6x enlarged mobile hotspot hit spheres, 12-second gentle hint anti-softlock, and strict `UI_LOCK`.
 * - Flashlight SpotLight + cold fill/rim, procedural FBM PBR stains, true hollow boxes with two-stage extraction.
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
  private readonly flashlight: THREE.SpotLight;
  private hotspotMeshes: THREE.Mesh[] = [];
  private fuseHotspots: THREE.Mesh[] = [];
  private animTargets: {
    tapeMesh?: THREE.Object3D;
    keyMesh?: THREE.Object3D;
    lidPivot?: THREE.Object3D;
    boxGroup?: THREE.Object3D;
    claspMeshes?: THREE.Object3D[];
    extractables?: THREE.Object3D[];
    glow?: THREE.Mesh;
  } = {};
  private extractBaseY: number[] = [];
  private hollowPartCount = 0;

  private actionTriggered = false;
  private lidOpened = false;
  private lidProgress = 0;
  private extractProgress = 0;
  private extractDone = false;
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

    // 1. WebGL Dark Vignette Backdrop (rendered inside inspectScene behind pivot -> RAZOR-SHARP 3D prop, ZERO CSS blur!)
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

    // 2. Zero-decay bright 3-point studio lighting (immune to distance falloff & main-scene blackouts; 0 PointLights)
    const hemi = new THREE.HemisphereLight(0xe2e8f0, 0x334155, 1.4);
    const keyLight = new THREE.DirectionalLight('#F4F8FF', 2.8);
    keyLight.position.set(-1.4, 2.0, 2.4);
    const rimCyan = new THREE.DirectionalLight('#7DD3FC', 1.3);
    rimCyan.position.set(2.2, 1.2, -2.4);
    this.flashlight = new THREE.SpotLight('#F8FBFF', 1.8, 0, 0.72, 0.7, 0);
    this.flashlight.position.set(-0.85, 1.15, 1.5);
    this.flashlight.target.position.set(0, 0, 0);
    this.scene.add(backdropQuad, hemi, keyLight, rimCyan, this.flashlight, this.flashlight.target, this.pivot);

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

  private isBoxKind(): boolean {
    return this.activeKind === 'foam_box' || this.activeKind === 'electrician_box';
  }

  /** Stage 1 of the two-stage box interaction: unlatch + swing the hinged lid open. */
  public openLid(): void {
    if (!this.isOpen || !this.isBoxKind() || this.lidOpened) return;
    this.lidOpened = true;
    this.hotspotMeshes = this.fuseHotspots;
    if (this.hintEl) this.hintEl.textContent = '蓋已打開，內裏有東西';
    if (this.actionBtnEl) {
      this.actionBtnEl.textContent = '取出裏面嘅物件';
      this.actionBtnEl.style.display = 'none';
    }
    this.openElapsed = 0;
  }

  /** Stage 2: lift the Fuse (and extras) out of the open cavity, then fire the quest callback after 0.5 s. */
  public extractFuse(): void {
    if (!this.isOpen || !this.isBoxKind() || !this.lidOpened || this.actionTriggered) return;
    this.actionTriggered = true;
    this.extractProgress = 0;
    this.extractDone = false;
    if (this.actionBtnEl) this.actionBtnEl.style.display = 'none';
    if (this.hintEl) this.hintEl.textContent = '……';
  }

  private finishExtraction(): void {
    if (this.extractDone) return;
    this.extractDone = true;
    if (this.hintEl) {
      if (this.activeKind === 'foam_box') this.hintEl.textContent = '獲得【Fuse B】！';
      if (this.activeKind === 'electrician_box') this.hintEl.textContent = '獲得【Fuse C】與【01:44 停格手錶】！';
    }
    this.onActionCompleteCb?.();
  }

  public triggerPrimaryAction(): void {
    if (!this.isOpen || this.actionTriggered) return;
    if (this.isBoxKind()) {
      if (!this.lidOpened) this.openLid();
      else this.extractFuse();
      return;
    }
    this.actionTriggered = true;
    this.animProgress = 0;
    if (this.actionBtnEl) this.actionBtnEl.style.display = 'none';
    if (this.hintEl) {
      if (this.activeKind === 'red_bucket') this.hintEl.textContent = '撕開透明封箱膠紙……獲得【管理處銀匙】！';
      if (this.activeKind === 'fuse_a') this.hintEl.textContent = '確認標籤：FUSE-A 60A（陶瓷管身有焦黑電弧痕）。';
    }
    this.onActionCompleteCb?.();
  }

  /** Test / diagnostics hook. */
  public getDebugState(): {
    lidOpened: boolean;
    extracting: boolean;
    extractDone: boolean;
    hollowPartCount: number;
  } {
    return {
      lidOpened: this.lidOpened,
      extracting: this.actionTriggered && this.isBoxKind(),
      extractDone: this.extractDone,
      hollowPartCount: this.hollowPartCount,
    };
  }

  public open(opts: InspectorOpenOptions): void {
    this.activeKind = opts.kind;
    this.isOpen = true;
    this.actionTriggered = false;
    this.lidOpened = false;
    this.lidProgress = 0;
    this.extractProgress = 0;
    this.extractDone = false;
    this.animProgress = 0;
    this.openElapsed = 0;
    this.dragPointerId = null;
    this.onActionCompleteCb = opts.onActionComplete ?? null;
    this.onCloseCb = opts.onClose ?? null;

    this.quest.setUiLock('inspector3d', true);
    if (typeof document !== 'undefined') document.body.classList.add('modal-ui-active');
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
    // Never lose a pending extraction (anti-softlock): complete it before closing.
    if (this.isBoxKind() && this.actionTriggered) this.finishExtraction();
    this.isOpen = false;
    this.activeKind = null;
    this.dragPointerId = null;
    if (this.overlayEl) this.overlayEl.style.display = 'none';
    this.quest.setUiLock('inspector3d', false);
    if (typeof document !== 'undefined') document.body.classList.remove('modal-ui-active');
    const cb = this.onCloseCb;
    this.onCloseCb = null;
    cb?.();
  }

  private clearPivot(): void {
    while (this.pivot.children.length > 0) {
      this.pivot.remove(this.pivot.children[0]);
    }
    this.hotspotMeshes = [];
    this.fuseHotspots = [];
    this.animTargets = {};
    this.extractBaseY = [];
    this.hollowPartCount = 0;
    this.pivot.rotation.set(0.25, 0.35, 0);
    this.pivot.quaternion.setFromEuler(this.pivot.rotation);
  }

  private makeHotspot(parent: THREE.Object3D, pos: THREE.Vector3, baseRadius: number): THREE.Mesh {
    // 1.6x enlarged invisible hit sphere for effortless mobile tapping!
    const hs = new THREE.Mesh(
      new THREE.SphereGeometry(baseRadius * 1.6, 10, 10),
      new THREE.MeshBasicMaterial({ visible: false })
    );
    hs.position.copy(pos);
    parent.add(hs);
    return hs;
  }

  private addHotspotSphere(parent: THREE.Object3D, pos: THREE.Vector3, baseRadius: number): void {
    this.hotspotMeshes.push(this.makeHotspot(parent, pos, baseRadius));
  }

  /**
   * TRUE 5-face hollow box: 1 floor + 4 real-thickness walls + inner lip. Top fully open. Origin = bottom centre.
   */
  private buildHollowBox(
    w: number,
    h: number,
    d: number,
    t: number,
    wallMat: THREE.Material,
    floorMat: THREE.Material
  ): THREE.Group {
    const g = new THREE.Group();
    g.name = 'hollow_box';
    const add = (name: string, sx: number, sy: number, sz: number, x: number, y: number, z: number, m: THREE.Material) => {
      const mesh = new THREE.Mesh(new THREE.BoxGeometry(sx, sy, sz), m);
      mesh.name = name;
      mesh.position.set(x, y, z);
      g.add(mesh);
      this.hollowPartCount++;
    };
    add('floor', w, t, d, 0, t / 2, 0, floorMat);
    add('wall_back', w, h, t, 0, h / 2, -d / 2 + t / 2, wallMat);
    add('wall_front', w, h, t, 0, h / 2, d / 2 - t / 2, wallMat);
    add('wall_left', t, h, d - 2 * t, -w / 2 + t / 2, h / 2, 0, wallMat);
    add('wall_right', t, h, d - 2 * t, w / 2 - t / 2, h / 2, 0, wallMat);
    // Inner lip (a slightly inward ledge around the open mouth)
    const lip = 0.016;
    const lh = 0.014;
    add('lip_back', w - 2 * t, lh, lip, 0, h - lh / 2 - 0.012, -d / 2 + t + lip / 2, wallMat);
    add('lip_front', w - 2 * t, lh, lip, 0, h - lh / 2 - 0.012, d / 2 - t - lip / 2, wallMat);
    add('lip_left', lip, lh, d - 2 * t - 2 * lip, -w / 2 + t + lip / 2, h - lh / 2 - 0.012, 0, wallMat);
    add('lip_right', lip, lh, d - 2 * t - 2 * lip, w / 2 - t - lip / 2, h - lh / 2 - 0.012, 0, wallMat);
    return g;
  }

  /** 3D folded metal clasp: backplate + swinging hook bar + pivot pin + wire loop on the lid. */
  private buildClasp(mat: THREE.Material): THREE.Group {
    const g = new THREE.Group();
    const plate = new THREE.Mesh(new THREE.BoxGeometry(0.06, 0.075, 0.008), mat);
    const hook = new THREE.Group();
    const bar = new THREE.Mesh(new THREE.BoxGeometry(0.034, 0.085, 0.007), mat);
    bar.position.set(0, 0.035, 0.012);
    const foldTop = new THREE.Mesh(new THREE.BoxGeometry(0.034, 0.008, 0.02), mat);
    foldTop.position.set(0, 0.078, 0.006);
    hook.add(bar, foldTop);
    hook.position.set(0, -0.025, 0.004);
    const pin = new THREE.Mesh(new THREE.CylinderGeometry(0.006, 0.006, 0.05, 8), mat);
    pin.rotation.z = Math.PI / 2;
    pin.position.set(0, -0.025, 0.008);
    const loop = new THREE.Mesh(new THREE.TorusGeometry(0.014, 0.004, 6, 12, Math.PI * 1.6), mat);
    loop.position.set(0, 0.1, 0.012);
    g.add(plate, hook, pin, loop);
    g.userData.hook = hook;
    return g;
  }

  private buildPropModel(kind: InspectPropKind): void {
    this.clearPivot();

    if (kind === 'red_bucket') {
      const bucketMat = pbrMat('bucket', { bumpScale: 0.03, metalness: 0.04 });
      const bucket = new THREE.Mesh(new THREE.CylinderGeometry(0.22, 0.28, 0.42, 36, 1, false), bucketMat);
      const rimTop = new THREE.Mesh(new THREE.TorusGeometry(0.282, 0.015, 10, 36), bucketMat);
      rimTop.rotation.x = Math.PI / 2;
      rimTop.position.y = -0.195;
      const rimMid = new THREE.Mesh(new THREE.TorusGeometry(0.272, 0.009, 8, 36), bucketMat);
      rimMid.rotation.x = Math.PI / 2;
      rimMid.position.y = -0.155;
      const handle = new THREE.Mesh(
        new THREE.TorusGeometry(0.26, 0.006, 8, 24, Math.PI),
        new THREE.MeshStandardMaterial({ color: '#7C868E', roughness: 0.48, metalness: 0.85 })
      );
      handle.position.set(0, -0.16, 0.04);
      handle.rotation.x = 0.72;
      this.pivot.add(bucket, rimTop, rimMid, handle);

      // Bottom recessed base with frosted wrinkled packing tape + serrated 3D silver key
      const keyGroup = new THREE.Group();
      const keyMat = new THREE.MeshStandardMaterial({ color: '#D6DEE6', roughness: 0.22, metalness: 0.96 });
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

      const tapeSet = getPBR('tape');
      const tapeGeo = new THREE.PlaneGeometry(0.27, 0.11, 16, 8);
      const tp = tapeGeo.attributes.position;
      for (let i = 0; i < tp.count; i++) {
        const x = tp.getX(i);
        const y = tp.getY(i);
        tp.setZ(i, (fbm(x * 18 + 3, y * 18, 3) - 0.5) * 0.012);
      }
      tapeGeo.computeVertexNormals();
      const tape = new THREE.Mesh(
        tapeGeo,
        new THREE.MeshPhysicalMaterial({
          map: tapeSet.map,
          bumpMap: tapeSet.bump,
          bumpScale: 0.03,
          roughnessMap: tapeSet.rough,
          roughness: 1,
          alphaMap: tapeSet.alpha,
          color: '#EFE9D6',
          transparent: true,
          opacity: tapeSet.alpha ? 1 : 0.5,
          clearcoat: 0.45,
          clearcoatRoughness: 0.5,
          side: THREE.DoubleSide,
          depthWrite: false,
        })
      );
      tape.position.set(0.01, -0.222, 0);
      tape.rotation.x = Math.PI / 2;
      tape.rotation.z = 0.06;
      this.pivot.add(tape);

      this.animTargets.tapeMesh = tape;
      this.animTargets.keyMesh = keyGroup;
      this.addHotspotSphere(this.pivot, new THREE.Vector3(0, -0.22, 0), 0.14);
    } else if (kind === 'foam_box') {
      const W = 0.56;
      const H = 0.26;
      const D = 0.4;
      const T = 0.032;
      const foamMat = pbrMat('foam', { bumpScale: 0.05, roughness: 1, metalness: 0 });
      const box = this.buildHollowBox(W, H, D, T, foamMat, foamMat);
      box.position.y = -H / 2;
      this.pivot.add(box);

      // Dark oilpaper with ice-stain shadow lining the cavity floor
      const paper = new THREE.Mesh(
        new THREE.PlaneGeometry(W - 2 * T - 0.012, D - 2 * T - 0.012),
        pbrMat('oilpaper', { bumpScale: 0.02, metalness: 0.0 })
      );
      paper.rotation.x = -Math.PI / 2;
      paper.position.y = T + 0.003;
      box.add(paper);

      // Hinged lid
      const lidPivot = new THREE.Group();
      lidPivot.position.set(0, H, -D / 2);
      const lid = new THREE.Mesh(new THREE.BoxGeometry(W + 0.016, 0.038, D + 0.016), foamMat);
      lid.position.set(0, 0.019, D / 2 + 0.008);
      lidPivot.add(lid);
      box.add(lidPivot);

      // Fuse B on the oilpaper
      const fuseB = this.createFuseMesh('#C84426');
      fuseB.position.set(0, T + 0.05, 0.02);
      box.add(fuseB);
      const glow = this.createGlow();
      glow.position.copy(fuseB.position);
      box.add(glow);

      // 3D rusted folded clasps
      const claspMat = pbrMat('rust', { bumpScale: 0.04, metalness: 0.7, roughness: 1 });
      const clasps: THREE.Object3D[] = [];
      for (const sx of [-0.16, 0.16]) {
        const c = this.buildClasp(claspMat);
        c.position.set(sx, H - 0.07, D / 2 + 0.006);
        box.add(c);
        clasps.push(c.userData.hook as THREE.Object3D);
      }

      this.animTargets.boxGroup = box;
      this.animTargets.lidPivot = lidPivot;
      this.animTargets.claspMeshes = clasps;
      this.animTargets.extractables = [fuseB];
      this.animTargets.glow = glow;
      this.extractBaseY = [fuseB.position.y];
      this.addHotspotSphere(box, new THREE.Vector3(0, H - 0.04, D / 2 + 0.01), 0.15);
      this.fuseHotspots.push(this.makeHotspot(box, fuseB.position.clone(), 0.13));
    } else if (kind === 'electrician_box') {
      const W = 0.52;
      const H = 0.2;
      const D = 0.34;
      const T = 0.028;
      const rustMat = pbrMat('rust', { bumpScale: 0.05, metalness: 0.68, roughness: 1 });
      const box = this.buildHollowBox(W, H, D, T, rustMat, rustMat);
      box.position.y = -H / 2;
      this.pivot.add(box);

      // Underside: SAME rust surface, but with messy carved scratches (`11.14 開門`) only readable by flashlight glints
      const under = new THREE.Mesh(
        new THREE.PlaneGeometry(W, D),
        pbrMat('rust_scratch', { bumpScale: 0.09, metalness: 0.72, roughness: 1 })
      );
      under.rotation.x = Math.PI / 2;
      under.position.y = -0.001;
      box.add(under);

      // Inner rusted divider forming a second compartment
      const divider = new THREE.Mesh(new THREE.BoxGeometry(0.02, 0.13, D - 2 * T), rustMat);
      divider.position.set(0.095, T + 0.065, 0);
      box.add(divider);
      this.hollowPartCount++;

      // Hinged lid + barrel hinge
      const lidPivot = new THREE.Group();
      lidPivot.position.set(0, H, -D / 2);
      const lid = new THREE.Mesh(new THREE.BoxGeometry(W + 0.014, 0.03, D + 0.014), rustMat);
      lid.position.set(0, 0.015, D / 2 + 0.007);
      lidPivot.add(lid);
      const barrel = new THREE.Mesh(new THREE.CylinderGeometry(0.011, 0.011, W, 10), rustMat);
      barrel.rotation.z = Math.PI / 2;
      barrel.position.set(0, 0.006, -0.004);
      lidPivot.add(barrel);
      box.add(lidPivot);

      // Fuse C (left compartment) + cracked 01:44 ladies' watch (right compartment)
      const fuseC = this.createFuseMesh('#2A8E62');
      fuseC.scale.setScalar(0.95);
      fuseC.rotation.y = 0.15;
      fuseC.position.set(-0.075, T + 0.045, 0.0);
      box.add(fuseC);
      const watch = this.createWatchMesh();
      watch.position.set(0.168, T + 0.02, 0.02);
      box.add(watch);
      const glow = this.createGlow();
      glow.position.copy(fuseC.position);
      box.add(glow);

      // Front latch
      const latchMat = new THREE.MeshStandardMaterial({ color: '#8E948A', roughness: 0.5, metalness: 0.85 });
      const latch = this.buildClasp(latchMat);
      latch.position.set(0, H - 0.065, D / 2 + 0.006);
      box.add(latch);

      this.animTargets.boxGroup = box;
      this.animTargets.lidPivot = lidPivot;
      this.animTargets.claspMeshes = [latch.userData.hook as THREE.Object3D];
      this.animTargets.extractables = [fuseC, watch];
      this.animTargets.glow = glow;
      this.extractBaseY = [fuseC.position.y, watch.position.y];
      this.addHotspotSphere(box, new THREE.Vector3(0, H - 0.045, D / 2 + 0.012), 0.14);
      this.fuseHotspots.push(this.makeHotspot(box, fuseC.position.clone(), 0.13));
      this.fuseHotspots.push(this.makeHotspot(box, watch.position.clone(), 0.08));
    } else {
      const fuseA = this.createFuseMesh('#D89E28');
      fuseA.scale.setScalar(1.45);
      this.pivot.add(fuseA);
      this.addHotspotSphere(this.pivot, new THREE.Vector3(0, 0, 0), 0.18);
    }
  }

  /** Very faint cold additive cue hovering over the extractable Fuse (revealed once the lid is open). */
  private createGlow(): THREE.Mesh {
    const m = new THREE.Mesh(
      new THREE.SphereGeometry(1, 14, 10),
      new THREE.MeshBasicMaterial({
        color: '#7FC8E8',
        transparent: true,
        opacity: 0,
        depthWrite: false,
        blending: THREE.AdditiveBlending,
      })
    );
    m.scale.set(0.17, 0.06, 0.06);
    return m;
  }

  private createWatchMesh(): THREE.Group {
    const g = new THREE.Group();
    const caseMesh = new THREE.Mesh(
      new THREE.CylinderGeometry(0.05, 0.052, 0.016, 28),
      new THREE.MeshStandardMaterial({ color: '#C8B89A', roughness: 0.32, metalness: 0.88 })
    );
    g.add(caseMesh);
    let faceTex: THREE.CanvasTexture | undefined;
    if (typeof document !== 'undefined') {
      const c = document.createElement('canvas');
      c.width = c.height = 128;
      const ctx = c.getContext('2d');
      if (ctx) {
        ctx.fillStyle = '#D9D2BE';
        ctx.fillRect(0, 0, 128, 128);
        ctx.strokeStyle = '#2A2622';
        ctx.lineCap = 'round';
        ctx.lineWidth = 4;
        // hands at 01:44
        ctx.beginPath();
        ctx.moveTo(64, 64);
        ctx.lineTo(64 + Math.sin(0.87) * 24, 64 - Math.cos(0.87) * 24);
        ctx.stroke();
        ctx.lineWidth = 2.5;
        ctx.beginPath();
        ctx.moveTo(64, 64);
        ctx.lineTo(64 + Math.sin(4.6) * 40, 64 - Math.cos(4.6) * 40);
        ctx.stroke();
        // cracked glass: thin branching hairlines
        ctx.strokeStyle = 'rgba(255,255,255,0.85)';
        ctx.lineWidth = 1;
        for (let k = 0; k < 9; k++) {
          const a = hash2(k, 31) * Math.PI * 2;
          let x = 82;
          let y = 40;
          ctx.beginPath();
          ctx.moveTo(x, y);
          for (let s = 0; s < 4; s++) {
            x += Math.cos(a + (hash2(k, s + 40) - 0.5) * 0.9) * 14;
            y += Math.sin(a + (hash2(k, s + 50) - 0.5) * 0.9) * 14;
            ctx.lineTo(x, y);
          }
          ctx.stroke();
        }
        faceTex = new THREE.CanvasTexture(c);
        faceTex.colorSpace = THREE.SRGBColorSpace;
      }
    }
    const face = new THREE.Mesh(
      new THREE.CircleGeometry(0.043, 28),
      new THREE.MeshStandardMaterial({ map: faceTex, color: faceTex ? '#FFFFFF' : '#D9D2BE', roughness: 0.4 })
    );
    face.rotation.x = -Math.PI / 2;
    face.position.y = 0.0085;
    g.add(face);
    const strapMat = new THREE.MeshStandardMaterial({ color: '#3A2A22', roughness: 0.8 });
    const s1 = new THREE.Mesh(new THREE.BoxGeometry(0.03, 0.006, 0.07), strapMat);
    s1.position.set(0, -0.004, 0.092);
    const s2 = s1.clone();
    s2.position.z = -0.092;
    g.add(s1, s2);
    return g;
  }

  private createFuseMesh(bandHex: string): THREE.Group {
    const g = new THREE.Group();
    const ceramic = new THREE.Mesh(
      new THREE.CylinderGeometry(0.042, 0.042, 0.24, 24),
      pbrMat('ceramic', { bumpScale: 0.025, metalness: 0.02, roughness: 1 })
    );
    ceramic.rotation.z = Math.PI / 2;
    const band = new THREE.Mesh(
      new THREE.CylinderGeometry(0.0435, 0.0435, 0.05, 24),
      new THREE.MeshStandardMaterial({ color: bandHex, roughness: 0.5, metalness: 0.05 })
    );
    band.rotation.z = Math.PI / 2;
    band.position.x = -0.03;
    const capMat = pbrMat('copper', { bumpScale: 0.02, metalness: 0.85, roughness: 1 });
    const capL = new THREE.Mesh(new THREE.CylinderGeometry(0.045, 0.045, 0.045, 24), capMat);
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

    // Flashlight "breathing" sway: the light-spot drifts so highlights flow over stains and scratches
    const t = this.openElapsed;
    this.flashlight.position.set(-0.85 + Math.sin(t * 0.9) * 0.1, 1.15 + Math.sin(t * 1.3 + 1.2) * 0.07, 1.5 + Math.cos(t * 0.7) * 0.06);
    this.flashlight.intensity = 1.8 * (0.96 + 0.04 * Math.sin(t * 2.1));

    // Gentle non-spoiler nudge ONLY after 12 seconds without progressing
    if (!this.actionTriggered && this.openElapsed >= 12.0 && this.actionBtnEl) {
      this.actionBtnEl.style.display = 'inline-block';
      if (this.hintEl) {
        this.hintEl.textContent = '不妨翻轉四周睇吓';
      }
    }

    if (this.isBoxKind()) {
      if (this.lidOpened && this.lidProgress < 1) {
        this.lidProgress = Math.min(1, this.lidProgress + safeDt * 1.6);
      }
      const lp = 1 - Math.pow(1 - this.lidProgress, 3);
      if (this.animTargets.lidPivot) this.animTargets.lidPivot.rotation.x = -lp * 1.83; // ~105°
      if (this.animTargets.boxGroup) this.animTargets.boxGroup.rotation.x = lp * 0.32; // tilt toward camera
      if (this.animTargets.claspMeshes) {
        for (const c of this.animTargets.claspMeshes) c.rotation.x = Math.min(1, lp * 2) * 0.95;
      }
      if (this.animTargets.glow) {
        const mat = this.animTargets.glow.material as THREE.MeshBasicMaterial;
        mat.opacity = this.lidOpened && !this.actionTriggered ? lp * (0.1 + 0.07 * Math.sin(t * 3.2)) : 0;
      }
      if (this.actionTriggered && this.extractProgress < 1) {
        this.extractProgress = Math.min(1, this.extractProgress + safeDt * 2.0); // 0.5 s
        const e = 1 - Math.pow(1 - this.extractProgress, 3);
        const ex = this.animTargets.extractables ?? [];
        for (let i = 0; i < ex.length; i++) {
          ex[i].position.y = this.extractBaseY[i] + e * 0.24;
          ex[i].scale.setScalar(1 + e * 0.12);
        }
        if (this.extractProgress >= 1) this.finishExtraction();
      }
      return;
    }

    if (this.actionTriggered && this.animProgress < 1.0) {
      this.animProgress = Math.min(1.0, this.animProgress + safeDt * 1.8);
      const a = this.animProgress;
      if (this.animTargets.tapeMesh) {
        this.animTargets.tapeMesh.position.y = -0.222 - a * 0.12;
        this.animTargets.tapeMesh.rotation.z = 0.06 + a * 0.85;
      }
      if (this.animTargets.keyMesh) {
        this.animTargets.keyMesh.position.y = -0.215 - a * 0.06;
      }
    }
  }

  /**
   * Renders the 3D inspected prop directly on top of the main WebGL canvas using the SAME WebGL context!
   * Isolates exposure so inspectScene is 100% immune to any main-scene blackout or darkening.
   */
  public renderOverlay(renderer: THREE.WebGLRenderer): void {
    if (!this.isOpen) return;
    const prevAutoClear = renderer.autoClear;
    const prevExposure = renderer.toneMappingExposure;
    renderer.autoClear = false;
    renderer.toneMappingExposure = Math.max(prevExposure, 1.25);
    renderer.clearDepth();
    renderer.render(this.scene, this.camera);
    renderer.toneMappingExposure = prevExposure;
    renderer.autoClear = prevAutoClear;
  }
}
