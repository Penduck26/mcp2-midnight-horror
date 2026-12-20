import * as THREE from 'three';
import { gridSlotToUV, type UVRect } from '../world/GeometryUtils';

export interface PBRTextureSet {
  map: THREE.CanvasTexture;
  roughnessMap?: THREE.CanvasTexture;
  bumpMap?: THREE.CanvasTexture;
}

export interface SignageAtlasResult {
  map: THREE.CanvasTexture;
  emissiveMap: THREE.CanvasTexture;
  uvMap: Record<string, UVRect>;
}

export interface PosterAtlasResult {
  map: THREE.CanvasTexture;
  emissiveMap: THREE.CanvasTexture;
  uvMap: Record<string, UVRect>;
}

export interface CorrugatedAtlasResult {
  map: THREE.CanvasTexture;
  bumpMap: THREE.CanvasTexture;
  uvByColor: Record<string, UVRect>;
}

// Deterministic pseudo-random helper so every texture looks gritty & consistent
function mulberry32(seed: number): () => number {
  let a = seed | 0;
  return () => {
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function makeCanvas(w: number, h: number): [HTMLCanvasElement, CanvasRenderingContext2D] {
  const canvas = document.createElement('canvas');
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext('2d');
  if (!ctx) throw new Error('2D Canvas context unavailable');
  return [canvas, ctx];
}

function finalizeTexture(
  canvas: HTMLCanvasElement,
  repeat = false,
  isColor = true
): THREE.CanvasTexture {
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = isColor ? THREE.SRGBColorSpace : THREE.NoColorSpace;
  tex.wrapS = repeat ? THREE.RepeatWrapping : THREE.ClampToEdgeWrapping;
  tex.wrapT = repeat ? THREE.RepeatWrapping : THREE.ClampToEdgeWrapping;
  tex.anisotropy = 4;
  tex.needsUpdate = true;
  return tex;
}

const CJK_FONT = '"Noto Sans TC", "PingFang HK", "Microsoft JhengHei", "Heiti TC", sans-serif';

export class TextureFactory {
  private cache = new Map<string, unknown>();

  private cached<T>(key: string, builder: () => T): T {
    if (!this.cache.has(key)) {
      this.cache.set(key, builder());
    }
    return this.cache.get(key) as T;
  }

  /**
   * 1. Main market floor: 20x20cm light-beige / taupe / greige checkered mosaic tiles
   * with midnight damp-sheen RoughnessMap (average ~0.24) and recessed grout BumpMap.
   */
  getCheckeredFloorSet(): PBRTextureSet {
    return this.cached('checkered_floor', () => {
      const size = 512;
      const tiles = 8;
      const cell = size / tiles;
      const rand = mulberry32(10144);

      const [dC, dCtx] = makeCanvas(size, size);
      const [rC, rCtx] = makeCanvas(size, size);
      const [bC, bCtx] = makeCanvas(size, size);

      // Grout base
      dCtx.fillStyle = '#47433D';
      dCtx.fillRect(0, 0, size, size);
      rCtx.fillStyle = '#D8D8D8'; // rough grout
      rCtx.fillRect(0, 0, size, size);
      bCtx.fillStyle = '#181818'; // recessed grout
      bCtx.fillRect(0, 0, size, size);

      const palette = ['#D8C7AB', '#C5B4A2', '#B5A38A', '#9E8F78', '#CCBA9B', '#8E8170'];

      for (let ty = 0; ty < tiles; ty++) {
        for (let tx = 0; tx < tiles; tx++) {
          const x = tx * cell + 2;
          const y = ty * cell + 2;
          const w = cell - 4;
          const h = cell - 4;
          const col = palette[Math.floor(rand() * palette.length)];

          dCtx.fillStyle = col;
          dCtx.fillRect(x, y, w, h);

          // Subtle tonal speckle inside tile
          for (let s = 0; s < 14; s++) {
            dCtx.fillStyle = rand() > 0.5 ? 'rgba(255,250,240,0.06)' : 'rgba(30,25,20,0.07)';
            dCtx.fillRect(x + rand() * w, y + rand() * h, 5 + rand() * 8, 5 + rand() * 8);
          }

          // Midnight damp roughness: ~0.18 - 0.30 (centered around 0.24)
          const rVal = Math.floor((0.18 + rand() * 0.12) * 255);
          rCtx.fillStyle = `rgb(${rVal},${rVal},${rVal})`;
          rCtx.fillRect(x, y, w, h);

          // Raised tile face in bump map
          const bVal = 205 + Math.floor(rand() * 30);
          bCtx.fillStyle = `rgb(${bVal},${bVal},${bVal})`;
          bCtx.fillRect(x, y, w, h);
        }
      }

      // Organic damp puddle gloss streaks across tiles
      for (let p = 0; p < 7; p++) {
        const px = rand() * size;
        const py = rand() * size;
        const pr = 40 + rand() * 75;
        const grad = rCtx.createRadialGradient(px, py, 4, px, py, pr);
        grad.addColorStop(0, 'rgba(24,24,24,0.82)');
        grad.addColorStop(1, 'rgba(62,62,62,0)');
        rCtx.fillStyle = grad;
        rCtx.beginPath();
        rCtx.arc(px, py, pr, 0, Math.PI * 2);
        rCtx.fill();
      }

      return {
        map: finalizeTexture(dC, true, true),
        roughnessMap: finalizeTexture(rC, true, false),
        bumpMap: finalizeTexture(bC, true, false),
      };
    });
  }

  /**
   * 2. Central Intersection: Concentric radial stone cobblestone medallion (Ref 02 & Ref 12).
   */
  getRadialFloorSet(): PBRTextureSet {
    return this.cached('radial_floor', () => {
      const size = 1024;
      const cx = size / 2;
      const cy = size / 2;
      const rand = mulberry32(20260);

      const [dC, dCtx] = makeCanvas(size, size);
      const [rC, rCtx] = makeCanvas(size, size);
      const [bC, bCtx] = makeCanvas(size, size);

      dCtx.clearRect(0, 0, size, size);
      rCtx.fillStyle = '#404040';
      rCtx.fillRect(0, 0, size, size);
      bCtx.fillStyle = '#181818';
      bCtx.fillRect(0, 0, size, size);

      // Circular grout backing
      dCtx.fillStyle = '#4D4840';
      dCtx.beginPath();
      dCtx.arc(cx, cy, size * 0.49, 0, Math.PI * 2);
      dCtx.fill();

      const stoneColors = ['#B2A78B', '#A3987E', '#C1B69B', '#928872', '#B9AE93'];
      const rings = 11;
      const maxR = size * 0.48;

      for (let ring = 0; ring < rings; ring++) {
        const rInner = (ring / rings) * maxR;
        const rOuter = ((ring + 1) / rings) * maxR - 4;
        const circumference = 2 * Math.PI * ((rInner + rOuter) / 2);
        const stones = Math.max(8, Math.floor(circumference / 38));
        const dTheta = (Math.PI * 2) / stones;

        for (let i = 0; i < stones; i++) {
          const a0 = i * dTheta + 0.015;
          const a1 = (i + 1) * dTheta - 0.015;
          const col = stoneColors[Math.floor(rand() * stoneColors.length)];

          const drawArcTile = (ctx: CanvasRenderingContext2D, fill: string) => {
            ctx.fillStyle = fill;
            ctx.beginPath();
            ctx.arc(cx, cy, rOuter, a0, a1);
            ctx.arc(cx, cy, Math.max(2, rInner), a1, a0, true);
            ctx.closePath();
            ctx.fill();
          };

          drawArcTile(dCtx, col);
          const rv = Math.floor((0.18 + rand() * 0.14) * 255);
          drawArcTile(rCtx, `rgb(${rv},${rv},${rv})`);
          const bv = 200 + Math.floor(rand() * 38);
          drawArcTile(bCtx, `rgb(${bv},${bv},${bv})`);
        }
      }

      // Damp midnight center specular pool catching the blue TCL TV reflection
      const grad = rCtx.createRadialGradient(cx, cy, 10, cx, cy, maxR * 0.85);
      grad.addColorStop(0, 'rgba(26,26,26,0.75)');
      grad.addColorStop(1, 'rgba(64,64,64,0)');
      rCtx.fillStyle = grad;
      rCtx.beginPath();
      rCtx.arc(cx, cy, maxR, 0, Math.PI * 2);
      rCtx.fill();

      return {
        map: finalizeTexture(dC, false, true),
        roughnessMap: finalizeTexture(rC, false, false),
        bumpMap: finalizeTexture(bC, false, false),
      };
    });
  }

  /**
   * 3. 4-Color Corrugated Steel Fascia Atlas (Red, Green, Orange, Deep Blue) + sinusoidal bump.
   */
  getCorrugatedAtlas(): CorrugatedAtlasResult {
    return this.cached('corrugated_atlas', () => {
      const w = 512;
      const h = 512;
      const [dC, dCtx] = makeCanvas(w, h);
      const [bC, bCtx] = makeCanvas(w, h);

      const colors: Array<{ key: string; base: string; hi: string; lo: string; col: number; row: number }> = [
        { key: '#810C03', base: '#8B160C', hi: '#B42A1B', lo: '#4A0803', col: 0, row: 0 }, // Brick Red
        { key: '#4B7505', base: '#4E7C0A', hi: '#6CA218', lo: '#243C04', col: 1, row: 0 }, // Vibrant Green
        { key: '#C85A17', base: '#C85A17', hi: '#EA7C2D', lo: '#732E08', col: 0, row: 1 }, // Burnt Orange
        { key: '#152549', base: '#182F62', hi: '#294B94', lo: '#0B1630', col: 1, row: 1 }, // Deep Navy Blue
      ];

      for (const item of colors) {
        const x0 = item.col * 256;
        const y0 = item.row * 256;
        const ribs = 16;
        const ribW = 256 / ribs;
        for (let r = 0; r < ribs; r++) {
          const rx = x0 + r * ribW;
          const grad = dCtx.createLinearGradient(rx, y0, rx + ribW, y0);
          grad.addColorStop(0.0, item.lo);
          grad.addColorStop(0.32, item.hi);
          grad.addColorStop(0.65, item.base);
          grad.addColorStop(1.0, item.lo);
          dCtx.fillStyle = grad;
          dCtx.fillRect(rx, y0, ribW + 0.5, 256);

          const bGrad = bCtx.createLinearGradient(rx, y0, rx + ribW, y0);
          bGrad.addColorStop(0.0, '#181818');
          bGrad.addColorStop(0.45, '#F0F0F0');
          bGrad.addColorStop(1.0, '#181818');
          bCtx.fillStyle = bGrad;
          bCtx.fillRect(rx, y0, ribW + 0.5, 256);
        }
        // Subtle vertical soot grime near bottom & top seam
        const grime = dCtx.createLinearGradient(x0, y0, x0, y0 + 256);
        grime.addColorStop(0, 'rgba(0,0,0,0.30)');
        grime.addColorStop(0.15, 'rgba(0,0,0,0)');
        grime.addColorStop(0.85, 'rgba(0,0,0,0)');
        grime.addColorStop(1, 'rgba(0,0,0,0.35)');
        dCtx.fillStyle = grime;
        dCtx.fillRect(x0, y0, 256, 256);
      }

      const uvByColor: Record<string, UVRect> = {};
      for (const item of colors) {
        uvByColor[item.key] = gridSlotToUV(item.col, item.row, 2, 2, 0.01);
      }

      return {
        map: finalizeTexture(dC, false, true),
        bumpMap: finalizeTexture(bC, false, false),
        uvByColor,
      };
    });
  }

  /**
   * 4. Zone 1 Iconic Retro Grey-White 3D Geometric Patterned Entrance Tile (Ref 03 & Ref 08).
   */
  getRetroPatternTileSet(): PBRTextureSet {
    return this.cached('retro_pattern_tile', () => {
      const size = 512;
      const grid = 4;
      const cell = size / grid;
      const [dC, dCtx] = makeCanvas(size, size);
      const [bC, bCtx] = makeCanvas(size, size);

      dCtx.fillStyle = '#383430';
      dCtx.fillRect(0, 0, size, size);
      bCtx.fillStyle = '#202020';
      bCtx.fillRect(0, 0, size, size);

      for (let gy = 0; gy < grid; gy++) {
        for (let gx = 0; gx < grid; gx++) {
          const x = gx * cell + 3;
          const y = gy * cell + 3;
          const s = cell - 6;
          const cx = x + s / 2;
          const cy = y + s / 2;

          dCtx.fillStyle = (gx + gy) % 2 === 0 ? '#D8CDBB' : '#CCC0AC';
          dCtx.fillRect(x, y, s, s);
          bCtx.fillStyle = '#D0D0D0';
          bCtx.fillRect(x, y, s, s);

          dCtx.strokeStyle = '#3A3631';
          dCtx.lineWidth = 4;
          bCtx.strokeStyle = '#606060';
          bCtx.lineWidth = 4;

          const variant = (gx * 3 + gy) % 4;
          const drawMotif = (ctx: CanvasRenderingContext2D) => {
            ctx.strokeRect(x + 8, y + 8, s - 16, s - 16);
            if (variant === 0) {
              // Concentric diamond & dots
              ctx.beginPath();
              ctx.moveTo(cx, y + 14);
              ctx.lineTo(x + s - 14, cy);
              ctx.lineTo(cx, y + s - 14);
              ctx.lineTo(x + 14, cy);
              ctx.closePath();
              ctx.stroke();
              ctx.strokeRect(cx - 14, cy - 14, 28, 28);
            } else if (variant === 1) {
              // Traditional HK fretwork cross
              ctx.strokeRect(x + 20, y + 20, s - 40, s - 40);
              ctx.beginPath();
              ctx.moveTo(cx, y + 8);
              ctx.lineTo(cx, y + s - 8);
              ctx.moveTo(x + 8, cy);
              ctx.lineTo(x + s - 8, cy);
              ctx.stroke();
            } else if (variant === 2) {
              // Geometric floral star
              for (let a = 0; a < 4; a++) {
                ctx.save();
                ctx.translate(cx, cy);
                ctx.rotate((a * Math.PI) / 4);
                ctx.strokeRect(-22, -22, 44, 44);
                ctx.restore();
              }
            } else {
              // Pixel nested frames
              ctx.strokeRect(x + 18, y + 18, s - 36, s - 36);
              ctx.strokeRect(x + 32, y + 32, s - 64, s - 64);
              ctx.fillStyle = ctx === dCtx ? '#3A3631' : '#555555';
              ctx.fillRect(cx - 8, cy - 8, 16, 16);
            }
          };
          drawMotif(dCtx);
          drawMotif(bCtx);
        }
      }

      return {
        map: finalizeTexture(dC, true, true),
        bumpMap: finalizeTexture(bC, true, false),
      };
    });
  }

  /**
   * 5. Red/Yellow/Orange/Cream Pixel Mosaic Pillar & Waist Wall Texture (Zones 2, 4, 5).
   */
  getMosaicTileSet(): PBRTextureSet {
    return this.cached('mosaic_tile', () => {
      const size = 256;
      const n = 12;
      const cell = size / n;
      const rand = mulberry32(44991);
      const [dC, dCtx] = makeCanvas(size, size);
      const [bC, bCtx] = makeCanvas(size, size);

      dCtx.fillStyle = '#524940';
      dCtx.fillRect(0, 0, size, size);
      bCtx.fillStyle = '#242424';
      bCtx.fillRect(0, 0, size, size);

      const palette = ['#E5D8BF', '#E2B74B', '#D97B29', '#B64632', '#C5A982', '#7E563F', '#F0E4CC'];
      for (let y = 0; y < n; y++) {
        for (let x = 0; x < n; x++) {
          dCtx.fillStyle = palette[Math.floor(rand() * palette.length)];
          dCtx.fillRect(x * cell + 1.5, y * cell + 1.5, cell - 3, cell - 3);
          bCtx.fillStyle = '#DCDCDC';
          bCtx.fillRect(x * cell + 1.5, y * cell + 1.5, cell - 3, cell - 3);
        }
      }

      return {
        map: finalizeTexture(dC, true, true),
        bumpMap: finalizeTexture(bC, true, false),
      };
    });
  }

  /**
   * 6. Zone 3 Roast Meat Counter Chinese Red Lattice Panel (#76291F, Ref 16 & Ref 17).
   */
  getChineseRedLatticeSet(): PBRTextureSet {
    return this.cached('chinese_red_lattice', () => {
      const size = 256;
      const [dC, dCtx] = makeCanvas(size, size);
      const [bC, bCtx] = makeCanvas(size, size);

      dCtx.fillStyle = '#5C1B14';
      dCtx.fillRect(0, 0, size, size);
      bCtx.fillStyle = '#303030';
      bCtx.fillRect(0, 0, size, size);

      const cells = 4;
      const s = size / cells;
      for (let y = 0; y < cells; y++) {
        for (let x = 0; x < cells; x++) {
          const px = x * s;
          const py = y * s;
          const drawFret = (ctx: CanvasRenderingContext2D, stroke: string) => {
            ctx.strokeStyle = stroke;
            ctx.lineWidth = 5;
            ctx.strokeRect(px + 4, py + 4, s - 8, s - 8);
            ctx.strokeRect(px + 14, py + 14, s - 28, s - 28);
            ctx.beginPath();
            ctx.moveTo(px + s / 2, py + 4);
            ctx.lineTo(px + s / 2, py + s - 4);
            ctx.moveTo(px + 4, py + s / 2);
            ctx.lineTo(px + s - 4, py + s / 2);
            ctx.stroke();
          };
          drawFret(dCtx, '#9E382C');
          drawFret(bCtx, '#E0E0E0');
        }
      }

      return {
        map: finalizeTexture(dC, true, true),
        bumpMap: finalizeTexture(bC, true, false),
      };
    });
  }

  /**
   * 7. Metal Roller Shutter Texture (Half-dropped & fully dropped market shutters).
   */
  getRollerShutterSet(): PBRTextureSet {
    return this.cached('roller_shutter', () => {
      const w = 256;
      const h = 256;
      const [dC, dCtx] = makeCanvas(w, h);
      const [bC, bCtx] = makeCanvas(w, h);

      const slats = 16;
      const sh = h / slats;
      for (let i = 0; i < slats; i++) {
        const y = i * sh;
        const g = dCtx.createLinearGradient(0, y, 0, y + sh);
        g.addColorStop(0, '#3C4045');
        g.addColorStop(0.28, '#838A92');
        g.addColorStop(0.68, '#666C73');
        g.addColorStop(1, '#2D3035');
        dCtx.fillStyle = g;
        dCtx.fillRect(0, y, w, sh);

        const bg = bCtx.createLinearGradient(0, y, 0, y + sh);
        bg.addColorStop(0, '#101010');
        bg.addColorStop(0.45, '#F0F0F0');
        bg.addColorStop(1, '#101010');
        bCtx.fillStyle = bg;
        bCtx.fillRect(0, y, w, sh);
      }

      return {
        map: finalizeTexture(dC, true, true),
        bumpMap: finalizeTexture(bC, true, false),
      };
    });
  }

  /**
   * 8. Stainless Steel Metal Drainage Grate Strip along aisle edges.
   */
  getDrainGrateTexture(): THREE.CanvasTexture {
    return this.cached('drain_grate', () => {
      const [c, ctx] = makeCanvas(256, 64);
      ctx.fillStyle = '#4E545B';
      ctx.fillRect(0, 0, 256, 64);
      ctx.strokeStyle = '#8F98A2';
      ctx.lineWidth = 4;
      ctx.strokeRect(2, 2, 252, 60);
      ctx.fillStyle = '#121518';
      for (let x = 12; x < 244; x += 16) {
        ctx.fillRect(x, 12, 8, 40);
      }
      return finalizeTexture(c, true, true);
    });
  }

  /**
   * 9. White Subway Tile (Zone 3 M102 kitchen) & Oak Freezer Panels (Zone 2 Ming Fu).
   */
  getSubwayTileTexture(): THREE.CanvasTexture {
    return this.cached('subway_tile', () => {
      const [c, ctx] = makeCanvas(256, 256);
      ctx.fillStyle = '#55585C';
      ctx.fillRect(0, 0, 256, 256);
      const rows = 8;
      const cols = 4;
      const rw = 256 / cols;
      const rh = 256 / rows;
      for (let r = 0; r < rows; r++) {
        const off = (r % 2) * (rw / 2);
        for (let col = -1; col <= cols; col++) {
          ctx.fillStyle = '#E5E7E4';
          ctx.fillRect(col * rw + off + 2, r * rh + 2, rw - 4, rh - 4);
        }
      }
      return finalizeTexture(c, true, true);
    });
  }

  getOakFreezerTexture(): THREE.CanvasTexture {
    return this.cached('oak_freezer', () => {
      const [c, ctx] = makeCanvas(256, 256);
      ctx.fillStyle = '#8E624A';
      ctx.fillRect(0, 0, 256, 256);
      for (let y = 0; y < 256; y += 32) {
        ctx.fillStyle = y % 64 === 0 ? 'rgba(255,220,180,0.08)' : 'rgba(30,15,5,0.12)';
        ctx.fillRect(0, y, 256, 30);
        ctx.fillStyle = '#3B281E';
        ctx.fillRect(0, y + 30, 256, 2);
      }
      // Industrial cold-room metal latches along lower half
      for (let x = 32; x < 256; x += 80) {
        ctx.strokeStyle = '#2A2520';
        ctx.lineWidth = 3;
        ctx.strokeRect(x - 24, 92, 68, 146);
        ctx.fillStyle = '#4B5057';
        ctx.fillRect(x + 28, 146, 10, 34);
        ctx.fillStyle = '#8E959E';
        ctx.fillRect(x + 30, 152, 6, 22);
      }
      return finalizeTexture(c, true, true);
    });
  }

  /**
   * 10. Shared Traditional Chinese Glowing Shop Signage Atlas (2048x1024, 4 cols x 6 rows).
   * Allows ALL 24 illuminated market signs to render in ONE single Draw Call!
   */
  getSignageAtlas(): SignageAtlasResult {
    return this.cached('signage_atlas', () => {
      const W = 2048;
      const H = 1024;
      const cols = 4;
      const rows = 6;
      const cw = W / cols;
      const ch = H / rows;

      const [dC, dCtx] = makeCanvas(W, H);
      const [eC, eCtx] = makeCanvas(W, H);

      dCtx.fillStyle = '#181A1E';
      dCtx.fillRect(0, 0, W, H);
      eCtx.fillStyle = '#000000';
      eCtx.fillRect(0, 0, W, H);

      interface SignSpec {
        key: string;
        text: string;
        tag?: string;
        glowColor?: string;
        textColor?: string;
        bgColor?: string;
        dimFactor?: number;
      }

      const specs: SignSpec[] = [
        { key: '友誠興', text: '友誠興', tag: 'M22', glowColor: '#FF5AA5', textColor: '#FFF0F7', dimFactor: 0.95 },
        { key: '誠信鮮菓', text: '誠信鮮菓', tag: 'M12', glowColor: '#A8D8FF', textColor: '#EEF7FF', dimFactor: 0.72 },
        { key: '日豐豆品', text: '日豐豆品', tag: 'M08', glowColor: '#B8DCFF', textColor: '#F2F8FF', dimFactor: 0.7 },
        { key: '泰富海南雞', text: '泰富海南雞', tag: 'M102', glowColor: '#B8C4FF', textColor: '#F5F7FF', dimFactor: 0.92 },
        { key: '汕頭獅頭鵝', text: '汕頭獅頭鵝', tag: 'M92', glowColor: '#FFCA6B', textColor: '#FFF4DC', dimFactor: 0.85 },
        { key: '潮興滷味', text: '潮興滷味', tag: 'M91', glowColor: '#9AC8FF', textColor: '#EBF5FF', dimFactor: 0.8 },
        { key: '龍興', text: '龍興', tag: 'M32', glowColor: '#8FBFFF', textColor: '#EBF4FF', dimFactor: 0.78 },
        { key: '以琳', text: '以琳', tag: 'M80', glowColor: '#8DC2FF', textColor: '#ECF6FF', dimFactor: 0.65 },
        { key: '海天堂', text: '海天堂', tag: 'M99', glowColor: '#CCE4FF', textColor: '#FFFFFF', dimFactor: 0.95 },
        { key: '新盈', text: '新盈', tag: 'M65', glowColor: '#B4D8FF', textColor: '#F0F7FF', dimFactor: 0.62 },
        { key: '明富凍肉', text: '明富凍肉', tag: 'M78', glowColor: '#C2DCFF', textColor: '#F4F9FF', dimFactor: 0.78 },
        { key: '順發蔬菜', text: '順發蔬菜', tag: 'M38', glowColor: '#B8E8D0', textColor: '#F2FFF8', dimFactor: 0.68 },
        { key: '同興鮮肉', text: '同興鮮肉', tag: 'M16', glowColor: '#FF4B8E', textColor: '#FFEBF3', dimFactor: 0.88 },
        { key: '浩賢蔬菜', text: '浩賢蔬菜', tag: 'M18', glowColor: '#9BD4FF', textColor: '#EDF7FF', dimFactor: 0.6 },
        { key: '唐記包點・巧膳', text: '唐記包點・巧膳', tag: 'M35', glowColor: '#A0D4FF', textColor: '#F0F8FF', dimFactor: 0.55 },
        { key: '麥工坊', text: '麥工坊', tag: 'M96', glowColor: '#FF9AC6', textColor: '#FFF0F7', dimFactor: 0.6 },
        { key: '德生中西藥行', text: '德生中西藥行', tag: 'M77', glowColor: '#669BFF', textColor: '#D6E8FF', dimFactor: 0.45 },
        { key: '麵食文化', text: '麵食文化', tag: 'M85', glowColor: '#76A6FF', textColor: '#DCEBFF', dimFactor: 0.45 },
        { key: '富源', text: '富源', tag: 'M62', glowColor: '#86B6FF', textColor: '#E8F3FF', dimFactor: 0.55 },
        { key: 'SELECTED FOOD 精肉', text: '精肉 SELECTED', glowColor: '#E8C55A', textColor: '#FFF5CC', bgColor: '#5C4A18', dimFactor: 0.5 },
        { key: '管理處', text: '管理處 OFFICE', glowColor: '#D0D6DC', textColor: '#E6ECF2', dimFactor: 0.45 },
        { key: '冷氣機房', text: '冷氣機房 A/C PLANT', glowColor: '#5AE8B8', textColor: '#D8FFF0', dimFactor: 0.55 },
        { key: '洗手間', text: '洗手間 TOILETS', glowColor: '#6BD4E8', textColor: '#E4FAFF', dimFactor: 0.8 },
        { key: '緊急出口', text: '緊急出口 EXIT', glowColor: '#19F078', textColor: '#FFFFFF', bgColor: '#0A5E2C', dimFactor: 1.0 },
      ];

      const uvMap: Record<string, UVRect> = {};

      specs.forEach((spec, idx) => {
        const col = idx % cols;
        const row = Math.floor(idx / cols);
        const x0 = col * cw;
        const y0 = row * ch;

        // Matte charcoal fascia box
        dCtx.fillStyle = spec.bgColor ?? '#1A1C20';
        dCtx.fillRect(x0 + 4, y0 + 4, cw - 8, ch - 8);
        dCtx.strokeStyle = '#2C3038';
        dCtx.lineWidth = 4;
        dCtx.strokeRect(x0 + 6, y0 + 6, cw - 12, ch - 12);

        if (spec.bgColor === '#0A5E2C') {
          eCtx.fillStyle = '#0D7838';
          eCtx.fillRect(x0 + 10, y0 + 10, cw - 20, ch - 20);
        }

        const fontSize = spec.text.length >= 8 ? 50 : spec.text.length >= 6 ? 60 : 76;
        const drawText = (ctx: CanvasRenderingContext2D, isEmissive: boolean) => {
          ctx.save();
          ctx.font = `900 ${fontSize}px ${CJK_FONT}`;
          ctx.textAlign = 'center';
          ctx.textBaseline = 'middle';
          ctx.shadowColor = spec.glowColor ?? '#A8D0FF';
          ctx.shadowBlur = isEmissive ? 22 : 12;
          ctx.globalAlpha = isEmissive ? (spec.dimFactor ?? 0.8) : 1.0;
          ctx.fillStyle = spec.textColor ?? '#FFFFFF';
          ctx.fillText(spec.text, x0 + cw / 2, y0 + ch / 2 + 2, cw - 42);
          ctx.restore();
        };

        drawText(dCtx, false);
        drawText(eCtx, true);

        // Red stall code tag in bottom-left corner (e.g. M102, M99)
        if (spec.tag) {
          dCtx.fillStyle = '#9E1E1A';
          dCtx.fillRect(x0 + 16, y0 + ch - 36, 68, 22);
          dCtx.font = `700 16px monospace`;
          dCtx.fillStyle = '#FFE8E6';
          dCtx.textAlign = 'center';
          dCtx.textBaseline = 'middle';
          dCtx.fillText(spec.tag, x0 + 50, y0 + ch - 25);
        }

        uvMap[spec.key] = gridSlotToUV(col, row, cols, rows, 0.005);
      });

      return {
        map: finalizeTexture(dC, false, true),
        emissiveMap: finalizeTexture(eC, false, true),
        uvMap,
      };
    });
  }

  /**
   * 11. Shared Poster, Price Tag, TV Screen & Official Floorplan Atlas (2048x2048, 4x4 grid).
   * Packs every printed poster, price card, TCL blue screen, and backlit floor plan into ONE Draw Call!
   */
  getPosterAtlas(): PosterAtlasResult {
    return this.cached('poster_atlas', () => {
      const W = 2048;
      const H = 2048;
      const cols = 4;
      const rows = 4;
      const cw = W / cols;
      const ch = H / rows;

      const [dC, dCtx] = makeCanvas(W, H);
      const [eC, eCtx] = makeCanvas(W, H);

      dCtx.fillStyle = '#1A1C1E';
      dCtx.fillRect(0, 0, W, H);
      eCtx.fillStyle = '#000000';
      eCtx.fillRect(0, 0, W, H);

      const uvMap: Record<string, UVRect> = {};

      const registerSlot = (
        key: string,
        col: number,
        row: number,
        emissiveAlpha: number,
        painter: (ctx: CanvasRenderingContext2D, x: number, y: number, w: number, h: number) => void
      ) => {
        const x = col * cw;
        const y = row * ch;
        dCtx.save();
        dCtx.beginPath();
        dCtx.rect(x, y, cw, ch);
        dCtx.clip();
        painter(dCtx, x, y, cw, ch);
        dCtx.restore();

        if (emissiveAlpha > 0) {
          eCtx.save();
          eCtx.beginPath();
          eCtx.rect(x, y, cw, ch);
          eCtx.clip();
          eCtx.globalAlpha = emissiveAlpha;
          painter(eCtx, x, y, cw, ch);
          eCtx.restore();
        }
        uvMap[key] = gridSlotToUV(col, row, cols, rows, 0.005);
      };

      // (0,0) Official Floorplan Lightbox (★ 閣下在此)
      registerSlot('floorplan_lightbox', 0, 0, 0.34, (ctx, x, y, w, h) => {
        ctx.fillStyle = '#EFECE4';
        ctx.fillRect(x, y, w, h);
        // Top header bar
        ctx.fillStyle = '#C82228';
        ctx.fillRect(x + 24, y + 26, 76, 36);
        ctx.fillStyle = '#FFFFFF';
        ctx.font = `900 26px ${CJK_FONT}`;
        ctx.fillText('←', x + 48, y + 53);

        ctx.fillStyle = '#181A1C';
        ctx.font = `700 22px ${CJK_FONT}`;
        ctx.fillText('可作購物手推車或輪椅斜路', x + 114, y + 48);
        ctx.font = `500 14px sans-serif`;
        ctx.fillText('Accessible passageways for shopping cart or wheelchair', x + 114, y + 70);

        // 5 Color-coded MCP Fresh zones
        ctx.fillStyle = '#E0A818'; // North Yellow
        ctx.fillRect(x + 76, y + 126, 250, 32);
        ctx.fillStyle = '#9EB228'; // Central Olive
        ctx.fillRect(x + 76, y + 174, 240, 96);
        ctx.fillStyle = '#629EB0'; // West/South-Mid Teal
        ctx.fillRect(x + 56, y + 286, 170, 74);
        ctx.fillStyle = '#DC7892'; // East Curved Pink
        ctx.fillRect(x + 336, y + 148, 118, 178);
        ctx.fillStyle = '#C090A8'; // SW Lavender
        ctx.fillRect(x + 56, y + 372, 146, 56);

        // Red outer ramp path
        ctx.strokeStyle = '#C82228';
        ctx.lineWidth = 10;
        ctx.beginPath();
        ctx.moveTo(x + 390, y + 140);
        ctx.lineTo(x + 390, y + 104);
        ctx.lineTo(x + 58, y + 104);
        ctx.lineTo(x + 58, y + 188);
        ctx.stroke();

        // You Are Here Red Star
        ctx.fillStyle = '#D91C24';
        ctx.font = `900 28px ${CJK_FONT}`;
        ctx.fillText('★', x + 356, y + 146);
        ctx.font = `700 20px ${CJK_FONT}`;
        ctx.fillText('★ 閣下在此 You Are Here', x + 230, y + 372);

        // Bottom right mcp Fresh logo
        ctx.fillStyle = '#95A127';
        ctx.font = `900 58px sans-serif`;
        ctx.fillText('mcp', x + 296, y + 458);
        ctx.fillStyle = '#038391';
        ctx.beginPath();
        ctx.arc(x + 448, y + 412, 26, 0, Math.PI * 2);
        ctx.fill();
        ctx.fillStyle = '#C8E040';
        ctx.font = `700 15px sans-serif`;
        ctx.fillText('Fresh', x + 428, y + 417);
        ctx.fillStyle = '#038391';
        ctx.font = `800 26px ${CJK_FONT}`;
        ctx.fillText('尚鮮市場', x + 340, y + 492);
      });

      // (1,0) TCL Blue Screen 1 (Aurora Electric Blue)
      registerSlot('tcl_screen_1', 1, 0, 1.0, (ctx, x, y, w, h) => {
        const g = ctx.createLinearGradient(x, y, x + w, y + h);
        g.addColorStop(0, '#021B5E');
        g.addColorStop(0.45, '#0864F0');
        g.addColorStop(0.75, '#02A8D8');
        g.addColorStop(1, '#042572');
        ctx.fillStyle = g;
        ctx.fillRect(x, y, w, h);
        ctx.fillStyle = 'rgba(0,255,210,0.22)';
        ctx.beginPath();
        ctx.ellipse(x + w * 0.55, y + h * 0.4, w * 0.4, h * 0.14, -0.3, 0, Math.PI * 2);
        ctx.fill();
        ctx.fillStyle = 'rgba(255,255,255,0.45)';
        ctx.font = '700 20px sans-serif';
        ctx.fillText('TCL', x + w - 58, y + 34);
      });

      // (2,0) TCL Blue Screen 2 (Glacial Blue + Scanlines)
      registerSlot('tcl_screen_2', 2, 0, 1.0, (ctx, x, y, w, h) => {
        const g = ctx.createLinearGradient(x, y, x, y + h);
        g.addColorStop(0, '#0448D8');
        g.addColorStop(0.55, '#0B7BFF');
        g.addColorStop(1, '#032B85');
        ctx.fillStyle = g;
        ctx.fillRect(x, y, w, h);
        // Glacial wave silhouettes
        ctx.fillStyle = 'rgba(180,230,255,0.25)';
        ctx.beginPath();
        ctx.moveTo(x, y + h * 0.65);
        ctx.lineTo(x + w * 0.35, y + h * 0.42);
        ctx.lineTo(x + w * 0.72, y + h * 0.58);
        ctx.lineTo(x + w, y + h * 0.48);
        ctx.lineTo(x + w, y + h);
        ctx.lineTo(x, y + h);
        ctx.fill();
        ctx.fillStyle = 'rgba(255,255,255,0.55)';
        ctx.font = '700 22px sans-serif';
        ctx.fillText('TCL', x + w - 60, y + 34);
        // Subtle 01:44 ghost burn-in
        ctx.fillStyle = 'rgba(220,245,255,0.16)';
        ctx.font = '700 64px monospace';
        ctx.fillText('01:44', x + 150, y + h - 42);
      });

      // (3,0) TCL Blue Screen 3 (Electric Cyan Promo)
      registerSlot('tcl_screen_3', 3, 0, 1.0, (ctx, x, y, w, h) => {
        const g = ctx.createLinearGradient(x, y, x + w, y + h);
        g.addColorStop(0, '#0168C8');
        g.addColorStop(1, '#0698E8');
        ctx.fillStyle = g;
        ctx.fillRect(x, y, w, h);
        ctx.fillStyle = 'rgba(255,255,255,0.18)';
        ctx.fillRect(x + 80, y + 90, 160, 110);
        ctx.fillRect(x + 260, y + 140, 180, 120);
        ctx.fillStyle = '#E02424';
        ctx.fillRect(x + 170, y + 160, 150, 88);
        ctx.fillStyle = '#FFFFFF';
        ctx.font = '800 24px sans-serif';
        ctx.fillText('MCP FRESH', x + 176, y + 212);
      });

      // (0,1) Entrance Left Screen (復興粥粉麵專家) + Right Screen (Android 01:44)
      registerSlot('entrance_screen_left', 0, 1, 0.55, (ctx, x, y, w, h) => {
        ctx.fillStyle = '#0D1E3D';
        ctx.fillRect(x, y, w, h);
        ctx.fillStyle = '#183A7A';
        ctx.fillRect(x + 18, y + 18, w - 36, 92);
        ctx.fillStyle = '#F5E456';
        ctx.font = `900 48px ${CJK_FONT}`;
        ctx.fillText('復興粥粉麵專家', x + 68, y + 82);
        ctx.fillStyle = '#2B3A4E';
        ctx.fillRect(x + 24, y + 132, w - 48, h - 180);
        // Subtle midnight static scanlines
        ctx.fillStyle = 'rgba(255,255,255,0.09)';
        for (let sy = y; sy < y + h; sy += 8) {
          ctx.fillRect(x, sy, w, 2);
        }
      });

      registerSlot('entrance_screen_android', 1, 1, 0.72, (ctx, x, y, w, h) => {
        ctx.fillStyle = '#11151C';
        ctx.fillRect(x, y, w, h);
        ctx.fillStyle = '#1C222D';
        ctx.fillRect(x + 24, y + 24, w - 48, 54);
        ctx.fillStyle = '#DCE6F2';
        ctx.font = '700 32px monospace';
        ctx.fillText('01:44', x + w - 138, y + 62);
        ctx.fillStyle = '#7A8BA0';
        ctx.font = `600 22px ${CJK_FONT}`;
        ctx.fillText('系統設定・無信號輸入', x + 42, y + 58);
        // Blue icon circle
        ctx.fillStyle = '#1E6BFF';
        ctx.beginPath();
        ctx.arc(x + 76, y + 190, 30, 0, Math.PI * 2);
        ctx.fill();
        ctx.fillStyle = '#252C38';
        ctx.fillRect(x + 130, y + 150, w - 170, 82);
        ctx.fillRect(x + 130, y + 260, w - 170, 82);
      });

      // (2,1) Thai Fu M102 5-Panel Backlit Menu
      registerSlot('taifu_menu_5panel', 2, 1, 0.75, (ctx, x, y, w, h) => {
        ctx.fillStyle = '#151822';
        ctx.fillRect(x, y, w, h);
        // Center blue-violet glowing menu board (Ref 14)
        const g = ctx.createLinearGradient(x, y, x, y + h);
        g.addColorStop(0, '#B5B8EE');
        g.addColorStop(1, '#DCEEFF');
        ctx.fillStyle = g;
        ctx.fillRect(x + 110, y + 18, w - 220, h - 36);
        ctx.fillStyle = '#B81C38';
        ctx.font = `900 38px ${CJK_FONT}`;
        ctx.fillText('招牌必食之選', x + 145, y + 76);
        ctx.fillStyle = '#1C2854';
        ctx.font = `700 26px ${CJK_FONT}`;
        const lines = [
          '招牌海南雞  $118/隻',
          '去骨海南雞  $138/隻',
          '泰式豬脾飯   $36/盒',
          '酸辣鳳爪     $36/盒',
          '所有雞 $100/一隻',
        ];
        lines.forEach((ln, i) => ctx.fillText(ln, x + 134, y + 144 + i * 62));
      });

      // (3,1) Roast Meat Red & Yellow Price Cards (Zone 3)
      registerSlot('roast_prices', 3, 1, 0.12, (ctx, x, y, w, h) => {
        ctx.fillStyle = '#F2CF4A';
        ctx.fillRect(x, y, w, h);
        ctx.strokeStyle = '#9E1A16';
        ctx.lineWidth = 14;
        ctx.strokeRect(x + 10, y + 10, w - 20, h - 20);
        ctx.fillStyle = '#181410';
        ctx.font = `900 54px ${CJK_FONT}`;
        ctx.fillText('汕頭獅頭鵝', x + 112, y + 88);
        ctx.fillStyle = '#C41818';
        ctx.font = `900 84px sans-serif`;
        ctx.fillText('$90/磅', x + 118, y + 190);
        ctx.fillStyle = '#181410';
        ctx.font = `800 40px ${CJK_FONT}`;
        ctx.fillText('燒鵝 $300/隻  燒鴨 $140/隻', x + 28, y + 292);
        ctx.fillStyle = '#C41818';
        ctx.fillText('汕頭沙薑雞 $78/隻  叉燒 $70', x + 26, y + 368);
        ctx.fillStyle = '#18663B';
        ctx.fillRect(x + 36, y + 412, w - 72, 62);
        ctx.fillStyle = '#FFFFFF';
        ctx.font = `700 30px ${CJK_FONT}`;
        ctx.fillText('營業時間 08:00 至 19:15', x + 78, y + 454);
      });

      // (0,2) Butcher Poster: FRESH MEAT FOR SALE 新鮮肉出售 + 本店有黑毛豬出售 (Zone 4)
      registerSlot('butcher_fresh_meat', 0, 2, 0.15, (ctx, x, y, w, h) => {
        ctx.fillStyle = '#F4DCE4';
        ctx.fillRect(x, y, w, h);
        ctx.fillStyle = '#C61C2E';
        ctx.fillRect(x + 16, y + 18, w - 32, 92);
        ctx.fillStyle = '#FFFFFF';
        ctx.font = `900 46px ${CJK_FONT}`;
        ctx.fillText('本店有黑毛豬出售', x + 58, y + 80);

        ctx.fillStyle = '#B81C3E';
        ctx.font = '900 50px sans-serif';
        ctx.fillText('FRESH MEAT', x + 88, y + 204);
        ctx.fillText('FOR SALE', x + 124, y + 266);
        ctx.font = `900 66px ${CJK_FONT}`;
        ctx.fillText('新鮮肉出售', x + 88, y + 360);

        ctx.fillStyle = '#E8DF6E';
        ctx.fillRect(x + 110, y + 394, 290, 90);
        ctx.fillStyle = '#C61E18';
        ctx.font = `900 38px ${CJK_FONT}`;
        ctx.fillText('黑毛豬 $58/斤', x + 132, y + 452);
      });

      // (1,2) Iconic Yellow Plastic Bag Sticker: 如需膠袋 每個$1
      registerSlot('plastic_bag_1dollar', 1, 2, 0.12, (ctx, x, y, w, h) => {
        ctx.fillStyle = '#E8E28A';
        ctx.fillRect(x, y, w, h);
        ctx.strokeStyle = '#C8221A';
        ctx.lineWidth = 18;
        ctx.strokeRect(x + 16, y + 16, w - 32, h - 32);
        ctx.fillStyle = '#C8221A';
        ctx.font = `900 96px ${CJK_FONT}`;
        ctx.fillText('如需膠袋', x + 60, y + 190);
        ctx.font = `900 96px ${CJK_FONT}`;
        ctx.fillText('每個 $1', x + 80, y + 360);
      });

      // (2,2) Yellow Wet Floor Caution Cone Face (小心地滑)
      registerSlot('wet_floor_cone', 2, 2, 0.05, (ctx, x, y, w, h) => {
        ctx.fillStyle = '#E2B01E';
        ctx.fillRect(x, y, w, h);
        ctx.strokeStyle = '#181410';
        ctx.lineWidth = 14;
        ctx.beginPath();
        ctx.moveTo(x + w / 2, y + 64);
        ctx.lineTo(x + w - 96, y + 260);
        ctx.lineTo(x + 96, y + 260);
        ctx.closePath();
        ctx.stroke();
        ctx.fillStyle = '#181410';
        ctx.font = `900 72px ${CJK_FONT}`;
        ctx.fillText('小心地滑', x + 106, y + 365);
        ctx.font = '800 32px sans-serif';
        ctx.fillText('CAUTION WET FLOOR', x + 76, y + 430);
      });

      // (3,2) Glass Door Caution & Lifting Platform 76 Notice
      registerSlot('glass_door_caution', 3, 2, 0.15, (ctx, x, y, w, h) => {
        ctx.fillStyle = '#F2F4F2';
        ctx.fillRect(x, y, w, h);
        ctx.strokeStyle = '#2B8E38';
        ctx.lineWidth = 18;
        ctx.strokeRect(x + 18, y + 18, w - 36, 220);
        ctx.fillStyle = '#242A24';
        ctx.font = `900 66px ${CJK_FONT}`;
        ctx.fillText('小心留意', x + 122, y + 114);
        ctx.fillText('玻璃門', x + 154, y + 196);

        ctx.fillStyle = '#DCD8CC';
        ctx.fillRect(x + 22, y + 264, w - 44, 224);
        ctx.fillStyle = '#1E2226';
        ctx.font = `700 32px ${CJK_FONT}`;
        ctx.fillText('升降平台 Lifting Platform 76', x + 44, y + 324);
        ctx.font = '800 44px monospace';
        ctx.fillText('TEL: 2481 8525', x + 64, y + 392);
        ctx.fillStyle = '#B82020';
        ctx.font = `700 28px ${CJK_FONT}`;
        ctx.fillText('如遇火警切勿使用升降台', x + 84, y + 452);
      });

      // (0,3) Vintage Monochrome Illustrated Ceiling Board (Ref 05, 10, 12, 18)
      registerSlot('illustrated_ceiling', 0, 3, 0.0, (ctx, x, y, w, h) => {
        ctx.fillStyle = '#D4CEC0';
        ctx.fillRect(x, y, w, h);
        ctx.strokeStyle = '#3B362E';
        ctx.lineWidth = 4;
        ctx.strokeRect(x + 14, y + 14, w - 28, h - 28);
        ctx.font = '700 26px serif';
        ctx.fillStyle = '#2F2A22';
        ctx.fillText('HONGKONG DAILY PRESS — FRESH MARKET', x + 28, y + 54);
        // Line-art stylized fish & grid
        ctx.beginPath();
        ctx.moveTo(x + 20, y + 72);
        ctx.lineTo(x + w - 20, y + 72);
        ctx.stroke();
        for (let r = 0; r < 3; r++) {
          const cy = y + 145 + r * 125;
          ctx.beginPath();
          ctx.ellipse(x + 210, cy, 120, 38, 0, 0, Math.PI * 2);
          ctx.stroke();
          ctx.beginPath();
          ctx.moveTo(x + 330, cy);
          ctx.lineTo(x + 395, cy - 34);
          ctx.lineTo(x + 395, cy + 34);
          ctx.closePath();
          ctx.stroke();
        }
      });

      // (1,3) Herbs & Butcher Promo Poster (Zone 2 & Zone 4 columns)
      registerSlot('herbs_and_promo', 1, 3, 0.05, (ctx, x, y, w, h) => {
        ctx.fillStyle = '#F5F2EB';
        ctx.fillRect(x, y, w, h);
        ctx.fillStyle = '#2B7A3B';
        ctx.fillRect(x + 14, y + 14, w - 28, 120);
        ctx.fillStyle = '#F5E450';
        ctx.font = '900 54px sans-serif';
        ctx.fillText('Herbs 新鮮香草', x + 52, y + 92);

        ctx.fillStyle = '#C81E24';
        ctx.font = `900 46px ${CJK_FONT}`;
        ctx.fillText('限時優惠 $100/1份', x + 44, y + 240);
        ctx.fillText('$35/條 豬筒骨', x + 94, y + 332);
        ctx.fillStyle = '#E8BE24';
        ctx.fillRect(x + 48, y + 378, w - 96, 100);
        ctx.fillStyle = '#B81818';
        ctx.fillText('精選優惠 $8/份 $18/3份', x + 56, y + 446);
      });

      // (2,3) Foam Box Side (M2 + Sunkist carton print)
      registerSlot('foam_box_m2', 2, 3, 0.0, (ctx, x, y, w, h) => {
        ctx.fillStyle = '#E6E5DE';
        ctx.fillRect(x, y, w, h);
        // Tape stripe
        ctx.fillStyle = '#D9B642';
        ctx.fillRect(x, y + 38, w, 28);
        ctx.fillStyle = '#22262A';
        ctx.font = '900 120px monospace';
        ctx.fillText('M2', x + 170, y + 290);
        ctx.fillStyle = '#2B6E3A';
        ctx.fillRect(x + 30, y + 390, w - 60, 76);
        ctx.fillStyle = '#FFFFFF';
        ctx.font = '800 38px sans-serif';
        ctx.fillText('MCP FRESH PRODUCE', x + 56, y + 442);
      });

      // (3,3) Butcher Electronic Scale Green LED Readout (0.007 kg)
      registerSlot('scale_led', 3, 3, 0.95, (ctx, x, y, w, h) => {
        ctx.fillStyle = '#0D1412';
        ctx.fillRect(x, y, w, h);
        ctx.strokeStyle = '#384642';
        ctx.lineWidth = 14;
        ctx.strokeRect(x + 14, y + 14, w - 28, h - 28);
        ctx.fillStyle = '#22FF88';
        ctx.font = '900 112px monospace';
        ctx.fillText('0.007', x + 84, y + 240);
        ctx.font = '700 44px monospace';
        ctx.fillText('KG   01:44', x + 116, y + 360);
      });

      return {
        map: finalizeTexture(dC, false, true),
        emissiveMap: finalizeTexture(eC, false, true),
        uvMap,
      };
    });
  }
}
