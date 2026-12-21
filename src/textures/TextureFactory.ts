import * as THREE from 'three';
import { gridSlotToUV, type UVRect } from '../world/GeometryUtils';

export interface PBRTextureSet {
  map: THREE.Texture;
  normalMap: THREE.Texture;
  ormMap: THREE.Texture; // Packed R = Cavity AO, G = Roughness, B = Metalness
}

export interface BakedLightmapSet {
  lightMap: THREE.Texture; // channel = 1 (uv1) 3-Bounce Radiosity GI
  aoMap: THREE.Texture; // channel = 1 (uv1) 18-Ray Cosine-Hemisphere Contact AO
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

export interface CorrugatedAtlasResult extends PBRTextureSet {
  uvByColor: Record<string, UVRect>;
}

export interface OrganicStockAtlasResult extends PBRTextureSet {
  uvMap: Record<string, UVRect>;
}

export interface DecalAtlasResult extends PBRTextureSet {
  uvMap: Record<string, UVRect>;
}

export interface UtilityPropsAtlasResult extends PBRTextureSet {
  uvMap: Record<string, UVRect>;
}

const CJK_FONT = '"Noto Sans TC", "PingFang HK", "Microsoft JhengHei", "Heiti TC", sans-serif';

function resolvePublicUrl(relPath: string): string {
  const envBase =
    (import.meta as unknown as { env?: { BASE_URL?: string } }).env?.BASE_URL ?? './';
  const normalizedBase = envBase.endsWith('/') ? envBase : `${envBase}/`;
  return `${normalizedBase}${relPath.replace(/^\/+/, '')}`;
}

function makeCanvas(w: number, h: number): [HTMLCanvasElement, CanvasRenderingContext2D] {
  const canvas = document.createElement('canvas');
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext('2d');
  if (!ctx) throw new Error('2D Canvas context unavailable');
  return [canvas, ctx];
}

function finalizeCanvasTexture(
  canvas: HTMLCanvasElement,
  repeat = false,
  isColor = true
): THREE.CanvasTexture {
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = isColor ? THREE.SRGBColorSpace : THREE.NoColorSpace;
  tex.wrapS = repeat ? THREE.RepeatWrapping : THREE.ClampToEdgeWrapping;
  tex.wrapT = repeat ? THREE.RepeatWrapping : THREE.ClampToEdgeWrapping;
  tex.anisotropy = 8;
  tex.needsUpdate = true;
  return tex;
}

export class TextureFactory {
  private readonly cache = new Map<string, unknown>();
  private readonly loader = new THREE.TextureLoader();
  private readonly ownedTextures: THREE.Texture[] = [];

  private cached<T>(key: string, builder: () => T): T {
    if (!this.cache.has(key)) {
      this.cache.set(key, builder());
    }
    return this.cache.get(key) as T;
  }

  private loadWebP(
    relPath: string,
    options: { repeat?: boolean; isColor?: boolean; channel?: number } = {}
  ): THREE.Texture {
    const { repeat = true, isColor = true, channel = 0 } = options;
    const tex = this.loader.load(resolvePublicUrl(relPath));
    tex.colorSpace = isColor ? THREE.SRGBColorSpace : THREE.NoColorSpace;
    tex.wrapS = repeat ? THREE.RepeatWrapping : THREE.ClampToEdgeWrapping;
    tex.wrapT = repeat ? THREE.RepeatWrapping : THREE.ClampToEdgeWrapping;
    tex.anisotropy = 8;
    tex.channel = channel;
    this.ownedTextures.push(tex);
    return tex;
  }

  private loadPBRSet(baseName: string, repeat = true): PBRTextureSet {
    return this.cached(`pbr_${baseName}_${repeat ? 'rep' : 'clamp'}`, () => ({
      map: this.loadWebP(`textures/pbr/${baseName}_albedo.webp`, {
        repeat,
        isColor: true,
      }),
      normalMap: this.loadWebP(`textures/pbr/${baseName}_normal.webp`, {
        repeat,
        isColor: false,
      }),
      ormMap: this.loadWebP(`textures/pbr/${baseName}_orm.webp`, {
        repeat,
        isColor: false,
      }),
    }));
  }

  /**
   * Offline baked 2048x2048 3-Bounce Radiosity Global Illumination + 18-Ray Contact AO (`uv1` / channel 1).
   */
  public getBakedLightmaps(): BakedLightmapSet {
    return this.cached('baked_lightmaps_2k', () => ({
      lightMap: this.loadWebP('lightmaps/market_gi_lm.webp', {
        repeat: false,
        isColor: true,
        channel: 1,
      }),
      aoMap: this.loadWebP('lightmaps/market_ao.webp', {
        repeat: false,
        isColor: false,
        channel: 1,
      }),
    }));
  }

  /** 1. 20x20cm damp/grimy HK checkered stone floor tiles (dry base roughness 0.46-0.65). */
  public getCheckeredFloorSet(): PBRTextureSet {
    return this.loadPBRSet('floor_checkered_1k', true);
  }

  /** 2. Zone 2 central concentric radial stone cobblestone medallion (feathered RGBA rim). */
  public getRadialFloorSet(): PBRTextureSet {
    return this.loadPBRSet('floor_radial_1k', false);
  }

  /** 3. Desaturated aged midnight HK wet-market 2.5cm mosaic wall/pillar tiles. */
  public getMosaicTileSet(): PBRTextureSet {
    return this.loadPBRSet('wall_mosaic_1k', true);
  }

  /** 4. Zone 1 pressed 3D geometric grey-white ceramic relief pillar tiles. */
  public getRetroPatternTileSet(): PBRTextureSet {
    return this.loadPBRSet('wall_retro_relief_1k', true);
  }

  /** 5. Oil-stained white ceramic stall interior & kitchen tiles. */
  public getSubwayTileSet(): PBRTextureSet {
    return this.loadPBRSet('wall_subway_grime_1k', true);
  }

  /** 6. Water-stained dark raw concrete ceiling soffit (replaces dead fish ceiling 100%). */
  public getCeilingConcreteSet(): PBRTextureSet {
    return this.loadPBRSet('ceiling_concrete_1k', true);
  }

  /** 7. Oxidized galvanized/aluminum roller shutter slats. */
  public getRollerShutterSet(): PBRTextureSet {
    return this.loadPBRSet('metal_shutter_1k', true);
  }

  /** 8. 4-color aged vertical box-profile corrugated steel fascia atlas. */
  public getCorrugatedAtlas(): CorrugatedAtlasResult {
    return this.cached('corrugated_pbr_atlas', () => {
      const set = this.loadPBRSet('metal_corrugated_1k', false);
      const uvByColor: Record<string, UVRect> = {
        '#810C03': gridSlotToUV(0, 0, 2, 2, 0.012),
        '#4B7505': gridSlotToUV(1, 0, 2, 2, 0.012),
        '#C85A17': gridSlotToUV(0, 1, 2, 2, 0.012),
        '#152549': gridSlotToUV(1, 1, 2, 2, 0.012),
      };
      return { ...set, uvByColor };
    });
  }

  /** 9. Brushed wet-market 304 stainless steel (counters, doors, frames, ducts). */
  public getStainlessSteelSet(): PBRTextureSet {
    return this.loadPBRSet('metal_stainless_1k', true);
  }

  /** 10. Perforated circular-hole draining stainless fish-counter plate. */
  public getPerforatedFishSteelSet(): PBRTextureSet {
    return this.loadPBRSet('metal_perforated_fish_1k', true);
  }

  /** 11. Top half: knife-scored dark butcher block wood; Bottom half: weathered oak freezer panels. */
  public getButcherOakWoodSet(): PBRTextureSet {
    return this.loadPBRSet('wood_butcher_oak_1k', false);
  }

  /** 12. Zone 3 carved dark-crimson Cantonese fretwork wood counter panels. */
  public getChineseRedLatticeSet(): PBRTextureSet {
    return this.loadPBRSet('wood_red_fretwork_1k', true);
  }

  /**
   * 13. 2x2 Utility Props PBR Atlas (RGBA):
   * - wire_mesh: Alpha-tested galvanized welded wire-mesh grid (no bare wireframe primitives)
   * - frosted_glass: Vertical-fluted frosted obscure glass (Management Office OFFICE window)
   * - acrylic_backing: Weathered backlit acrylic lightbox substrate
   * - drain_grate: Slotted stainless-steel floor drainage grate
   */
  public getUtilityPropsAtlas(): UtilityPropsAtlasResult {
    return this.cached('utility_props_atlas', () => {
      const set = this.loadPBRSet('props_wire_acrylic_1k', false);
      return {
        ...set,
        uvMap: {
          wire_mesh: gridSlotToUV(0, 0, 2, 2, 0.008),
          frosted_glass: gridSlotToUV(1, 0, 2, 2, 0.008),
          acrylic_backing: gridSlotToUV(0, 1, 2, 2, 0.008),
          drain_grate: gridSlotToUV(1, 1, 2, 2, 0.008),
        },
      };
    });
  }

  /**
   * 14. 1024x1024 4x3 Nano Banana 3 Transparent Alpha-Cutout Wet Organic Stock Atlas
   * (roughness 0.10 - 0.20, rounded plump normal map).
   */
  public getOrganicStockAtlas(): OrganicStockAtlasResult {
    return this.cached('organic_stock_atlas', () => {
      const set = this.loadPBRSet('organic_stock_1k', false);
      const keys = [
        // Row 0: Cantonese Siu Mei
        'roast_goose',
        'poached_chicken',
        'crispy_pork_belly',
        'chinese_sausages',
        // Row 1: Fresh Butcher Raw Pork & Offal
        'raw_pork_ribs',
        'raw_pork_belly',
        'pig_liver_offal',
        'pork_shoulder_chunk',
        // Row 2: Chilled Wet-Market Fish
        'severed_fish_tail',
        'staring_fish_head',
        'chilled_whole_fish',
        'pink_fish_fillets',
      ];
      const uvMap: Record<string, UVRect> = {};
      keys.forEach((k, idx) => {
        uvMap[k] = gridSlotToUV(idx % 4, Math.floor(idx / 4), 4, 3, 0.006);
      });
      return { ...set, uvMap };
    });
  }

  /**
   * 15. 1024x1024 2x2 Semi-Transparent PBR Decal Atlas:
   * - crimson_wood_stain: Desaturated dark-crimson / rust residue on chopping block & trays
   * - crimson_drain_seep: Damp blood-water drain seepage along counter lips & floor drain grates
   * - amber_roast_glaze: Congealed dark-amber roast soy/oil pooling
   * - worn_red_exit_decal: Worn scuffed dark-red retroreflective emergency floor chevron decal
   */
  public getButcherDecalAtlas(): DecalAtlasResult {
    return this.cached('butcher_decal_atlas', () => {
      const set = this.loadPBRSet('butcher_decals_1k', false);
      return {
        ...set,
        uvMap: {
          crimson_wood_stain: gridSlotToUV(0, 0, 2, 2, 0.01),
          crimson_drain_seep: gridSlotToUV(1, 0, 2, 2, 0.01),
          amber_roast_glaze: gridSlotToUV(0, 1, 2, 2, 0.01),
          worn_red_exit_decal: gridSlotToUV(1, 1, 2, 2, 0.01),
        },
      };
    });
  }

  /**
   * 16. 1024x1024 2x2 Nano Banana 3 Pure-Black Alpha-Cutout Horror & Market Props Atlas:
   * - butcher_shadow: Ultra-matte (roughness 0.96) shadowy HK butcher silhouette (replaces chess-piece figure!)
   * - orange_bag: Translucent wrinkled red-orange hanging carry bag (replaces glossy red balloon!)
   * - rubber_boots: Cluster of dirty wet black rubber rain boots on rusted hooks (replaces black cans!)
   * - hanging_aprons: Damp worn market work shirts, apron & pouches on wire hooks
   */
  public getHorrorPropsAtlas(): UtilityPropsAtlasResult {
    return this.cached('horror_props_atlas', () => {
      const set = this.loadPBRSet('horror_props_atlas', false);
      return {
        ...set,
        uvMap: {
          butcher_shadow: gridSlotToUV(0, 0, 2, 2, 0.008),
          orange_bag: gridSlotToUV(1, 0, 2, 2, 0.008),
          rubber_boots: gridSlotToUV(0, 1, 2, 2, 0.008),
          hanging_aprons: gridSlotToUV(1, 1, 2, 2, 0.008),
        },
      };
    });
  }

  /**
   * 17. 1024x1024 2x2 Front-Orthographic Photo-PBR Architectural Facade Atlas A:
   * - plant_room_sink_door: Grimy concrete + stained ceramic sink + conduits + PLANT ROOM 機房 door
   * - wire_mesh_boots: Silver wire-mesh wall packed with hanging dirty black rubber boots & slippers
   * - cold_room_doors: Weathered double oak cold-room freezer doors + rusty latches + subway tiles
   * - fire_doors_hose: Matte grey-brown fire-rated double doors with narrow wire-glass slits + hose reel
   */
  public getFacadeAtlasA(): UtilityPropsAtlasResult {
    return this.cached('facade_atlas_a', () => {
      const set = this.loadPBRSet('facade_atlas_a', false);
      return {
        ...set,
        uvMap: {
          plant_room_sink_door: gridSlotToUV(0, 0, 2, 2, 0.008),
          wire_mesh_boots: gridSlotToUV(1, 0, 2, 2, 0.008),
          cold_room_doors: gridSlotToUV(0, 1, 2, 2, 0.008),
          fire_doors_hose: gridSlotToUV(1, 1, 2, 2, 0.008),
        },
      };
    });
  }

  /**
   * 18. 1024x1024 2x2 Front-Orthographic Stall Depth, Lightbox & Weathered Fascia Atlas B:
   * - dark_stall_backwall: Dark closed stall interior with stacked dirty foam boxes, crates & wet hose
   * - cooked_5panel_duct: 5-panel cooked-food lightbox (center cold blue-violet) + spiral aluminum duct
   * - weathered_corrugated: Heavily weathered rusted dark brick-red & forest-green corrugated steel fascia
   * - drain_grate_tape: Top-down wet slotted stainless drainage grates + rust + worn dark-red floor arrow
   */
  public getFacadeAtlasB(): UtilityPropsAtlasResult {
    return this.cached('facade_atlas_b', () => {
      const set = this.loadPBRSet('facade_atlas_b', false);
      return {
        ...set,
        uvMap: {
          dark_stall_backwall: gridSlotToUV(0, 0, 2, 2, 0.008),
          cooked_5panel_duct: gridSlotToUV(1, 0, 2, 2, 0.008),
          weathered_corrugated: gridSlotToUV(0, 1, 2, 2, 0.008),
          drain_grate_tape: gridSlotToUV(1, 1, 2, 2, 0.008),
        },
      };
    });
  }

  /**
   * 19. 1024x1024 2x2 Viscous Dark-Crimson Fluid Runoff & Bootprint Decal Atlas (roughness 0.04-0.08):
   * - crimson_pool: Sharp coagulated dark-crimson pool & spatter (#2E0303-#520606)
   * - crimson_lip_drip: Vertical dripping streaks down stainless counter front lips
   * - crimson_drain_runoff: Branching blood-water seepage from drains into aisle puddles
   * - crimson_footprints: Intermittent damp dark-crimson rubber-boot footprints & drag smear
   */
  public getViscousCrimsonAtlas(): DecalAtlasResult {
    return this.cached('viscous_crimson_atlas', () => {
      const set = this.loadPBRSet('viscous_crimson_1k', false);
      return {
        ...set,
        uvMap: {
          crimson_pool: gridSlotToUV(0, 0, 2, 2, 0.01),
          crimson_lip_drip: gridSlotToUV(1, 0, 2, 2, 0.01),
          crimson_drain_runoff: gridSlotToUV(0, 1, 2, 2, 0.01),
          crimson_footprints: gridSlotToUV(1, 1, 2, 2, 0.01),
        },
      };
    });
  }

  /**
   * 20. 1024x1024 4x4 (16-cell) Nano Banana 3 Pure-Black Alpha-Cutout HK Wet Market Organic Clutter Atlas:
   * Row 0: sea_bream, red_snapper, prawns_crabs, mackerel_squid
   * Row 1: fruit_oranges_apples, fruit_bananas_pears, veg_choisum, veg_lettuce_scallion
   * Row 2: sign_38, sign_80, sign_20, bag_roll_redwhite
   * Row 3: butcher_apron_gloves, red_white_blue_bag, debris_veg_foam, debris_cardboard_cans
   */
  public getHkClutterAtlas(): UtilityPropsAtlasResult {
    return this.cached('hk_clutter_atlas', () => {
      const set = this.loadPBRSet('hk_clutter_atlas', false);
      const keys = [
        'sea_bream', 'red_snapper', 'prawns_crabs', 'mackerel_squid',
        'fruit_oranges_apples', 'fruit_bananas_pears', 'veg_choisum', 'veg_lettuce_scallion',
        'sign_38', 'sign_80', 'sign_20', 'bag_roll_redwhite',
        'butcher_apron_gloves', 'red_white_blue_bag', 'debris_veg_foam', 'debris_cardboard_cans',
      ];
      const uvMap: Record<string, UVRect> = {};
      keys.forEach((k, idx) => {
        uvMap[k] = gridSlotToUV(idx % 4, Math.floor(idx / 4), 4, 4, 0.008);
      });
      return { ...set, uvMap };
    });
  }

  /**
   * Procedural high-frequency crushed ice crystal PBR texture (cold damp grey-blue mottled albedo +
   * faceted crystal normal map + wet 0.16..0.30 roughness, strictly zero self-illumination).
   */
  public getCrushedIceSet(): PBRTextureSet {
    return this.cached('crushed_ice_pbr', () => {
      const S = 256;
      const [aC, aCtx] = makeCanvas(S, S);
      const [nC, nCtx] = makeCanvas(S, S);
      const [oC, oCtx] = makeCanvas(S, S);

      aCtx.fillStyle = '#7A8892';
      aCtx.fillRect(0, 0, S, S);
      nCtx.fillStyle = 'rgb(128,128,255)';
      nCtx.fillRect(0, 0, S, S);
      oCtx.fillStyle = 'rgb(200, 62, 18)';
      oCtx.fillRect(0, 0, S, S);

      let seed = 1337;
      const rand = () => {
        seed = (seed * 1664525 + 1013904223) >>> 0;
        return seed / 0xffffffff;
      };
      // Draw 900 crystalline crushed-ice facets
      for (let i = 0; i < 900; i++) {
        const cx = rand() * S;
        const cy = rand() * S;
        const r = 3 + rand() * 9;
        const shade = Math.floor(110 + rand() * 88);
        const blueShift = Math.floor(12 + rand() * 24);
        aCtx.fillStyle = `rgb(${Math.max(70, shade - 12)},${shade},${Math.min(220, shade + blueShift)})`;
        aCtx.beginPath();
        aCtx.moveTo(cx, cy - r);
        aCtx.lineTo(cx + r * 0.85, cy + r * 0.2);
        aCtx.lineTo(cx - r * 0.3, cy + r * 0.9);
        aCtx.lineTo(cx - r * 0.9, cy - r * 0.1);
        aCtx.closePath();
        aCtx.fill();

        const nx = Math.floor(68 + rand() * 120);
        const ny = Math.floor(68 + rand() * 120);
        nCtx.fillStyle = `rgb(${nx},${ny},235)`;
        nCtx.fillRect(cx - r * 0.5, cy - r * 0.5, r, r);

        const rough = Math.floor(38 + rand() * 38); // 0.15..0.30
        const ao = Math.floor(155 + rand() * 95);
        oCtx.fillStyle = `rgb(${ao},${rough},16)`;
        oCtx.fillRect(cx - r * 0.5, cy - r * 0.5, r, r);
      }

      const map = finalizeCanvasTexture(aC, true, true);
      const normalMap = finalizeCanvasTexture(nC, true, false);
      const ormMap = finalizeCanvasTexture(oC, true, false);
      map.repeat.set(2.5, 2.0);
      normalMap.repeat.set(2.5, 2.0);
      ormMap.repeat.set(2.5, 2.0);
      return { map, normalMap, ormMap };
    });
  }

  /**
   * Soft optical Cree LED flashlight cookie projection texture (warm center hotspot +
   * realistic reflector ring + feathered spill, strictly black outer border).
   */
  public getFlashlightCookieTexture(): THREE.CanvasTexture {
    return this.cached('flashlight_cookie', () => {
      const S = 256;
      const [c, ctx] = makeCanvas(S, S);
      ctx.fillStyle = '#000000';
      ctx.fillRect(0, 0, S, S);

      const cx = S / 2;
      const cy = S / 2;
      const g = ctx.createRadialGradient(cx, cy, 4, cx, cy, S * 0.48);
      g.addColorStop(0.0, 'rgba(255, 250, 238, 1.0)');
      g.addColorStop(0.24, 'rgba(255, 244, 224, 0.92)');
      g.addColorStop(0.42, 'rgba(235, 222, 198, 0.44)');
      g.addColorStop(0.56, 'rgba(245, 235, 212, 0.52)'); // subtle optical reflector halo ring
      g.addColorStop(0.76, 'rgba(185, 178, 165, 0.16)');
      g.addColorStop(0.96, 'rgba(40, 38, 35, 0.02)');
      g.addColorStop(1.0, 'rgba(0, 0, 0, 0.0)');
      ctx.fillStyle = g;
      ctx.fillRect(0, 0, S, S);

      return finalizeCanvasTexture(c, false, true);
    });
  }

  /**
   * Shared Traditional Chinese Backlit Acrylic Shop Signage Atlas (2048x1024, 4x6 grid).
   * Renders weathered fluorescent tube uneven falloff, internal dust edge vignetting,
   * anodized aluminum frame bevels, and crisp HK typography in 1 Draw Call.
   */
  public getSignageAtlas(): SignageAtlasResult {
    return this.cached('signage_atlas', () => {
      const W = 2048;
      const H = 1024;
      const cols = 4;
      const rows = 6;
      const cw = W / cols;
      const ch = H / rows;

      const [dC, dCtx] = makeCanvas(W, H);
      const [eC, eCtx] = makeCanvas(W, H);

      dCtx.fillStyle = '#131519';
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
        { key: '友誠興', text: '友誠興', tag: 'M22', glowColor: '#FF4E9A', textColor: '#FFF0F7', dimFactor: 0.9 },
        { key: '誠信鮮菓', text: '誠信鮮菓', tag: 'M12', glowColor: '#9AC8F5', textColor: '#EEF6FF', dimFactor: 0.65 },
        { key: '日豐豆品', text: '日豐豆品', tag: 'M08', glowColor: '#A8D0F5', textColor: '#F0F7FF', dimFactor: 0.62 },
        { key: '泰富海南雞', text: '泰富海南雞', tag: 'M102', glowColor: '#AEB8FF', textColor: '#F4F6FF', dimFactor: 0.88 },
        { key: '汕頭獅頭鵝', text: '汕頭獅頭鵝', tag: 'M92', glowColor: '#F5BE62', textColor: '#FFF3DC', dimFactor: 0.8 },
        { key: '潮興滷味', text: '潮興滷味', tag: 'M91', glowColor: '#94C2F8', textColor: '#EBF4FF', dimFactor: 0.75 },
        { key: '龍興', text: '龍興', tag: 'M32', glowColor: '#86B6F5', textColor: '#EBF3FF', dimFactor: 0.72 },
        { key: '以琳', text: '以琳', tag: 'M80', glowColor: '#84B8F5', textColor: '#ECF5FF', dimFactor: 0.58 },
        { key: '海天堂', text: '海天堂', tag: 'M99', glowColor: '#C4DCF8', textColor: '#F8FBFF', dimFactor: 0.88 },
        { key: '新盈', text: '新盈', tag: 'M65', glowColor: '#A8CEF8', textColor: '#EFF6FF', dimFactor: 0.58 },
        { key: '明富凍肉', text: '明富凍肉', tag: 'M78', glowColor: '#B8D4F8', textColor: '#F2F8FF', dimFactor: 0.74 },
        { key: '順發蔬菜', text: '順發蔬菜', tag: 'M38', glowColor: '#ADE0C8', textColor: '#F0FFF7', dimFactor: 0.64 },
        { key: '同興鮮肉', text: '同興鮮肉', tag: 'M16', glowColor: '#FF4688', textColor: '#FFEAF2', dimFactor: 0.82 },
        { key: '浩賢蔬菜', text: '浩賢蔬菜', tag: 'M18', glowColor: '#92CAF8', textColor: '#ECF6FF', dimFactor: 0.55 },
        { key: '唐記包點・巧膳', text: '唐記包點・巧膳', tag: 'M35', glowColor: '#96C8F8', textColor: '#EEF6FF', dimFactor: 0.5 },
        { key: '麥工坊', text: '麥工坊', tag: 'M96', glowColor: '#F28EB8', textColor: '#FFF0F6', dimFactor: 0.55 },
        { key: '德生中西藥行', text: '德生中西藥行', tag: 'M77', glowColor: '#5F90E8', textColor: '#D4E4F8', dimFactor: 0.4 },
        { key: '麵食文化', text: '麵食文化', tag: 'M85', glowColor: '#6E9CE8', textColor: '#D8E8F8', dimFactor: 0.4 },
        { key: '富源', text: '富源', tag: 'M62', glowColor: '#7EAEE8', textColor: '#E4F0FC', dimFactor: 0.48 },
        { key: 'SELECTED FOOD 精肉', text: '精肉 SELECTED', glowColor: '#DEC062', textColor: '#FAF0D0', bgColor: '#3A2E14', dimFactor: 0.55 },
        { key: '管理處', text: '管理處 OFFICE', glowColor: '#D6C89E', textColor: '#F4EFE0', bgColor: '#1E242B', dimFactor: 0.68 },
        { key: '冷氣機房', text: '冷氣機房 PLANT ROOM', glowColor: '#52D8AC', textColor: '#D8FAF0', dimFactor: 0.5 },
        { key: '洗手間', text: '洗手間 TOILETS', glowColor: '#64C8DC', textColor: '#E4F8FC', dimFactor: 0.72 },
        { key: '緊急出口', text: 'EXIT 緊急出口', glowColor: '#16E26E', textColor: '#F6FFF9', bgColor: '#0A4E26', dimFactor: 0.95 },
      ];

      const uvMap: Record<string, UVRect> = {};

      specs.forEach((spec, idx) => {
        const col = idx % cols;
        const row = Math.floor(idx / cols);
        const x0 = col * cw;
        const y0 = row * ch;

        // Weathered matte metal / aged acrylic sign housing with internal tube falloff & dust corners
        const baseBg = spec.bgColor ?? '#17191D';
        dCtx.fillStyle = baseBg;
        dCtx.fillRect(x0 + 4, y0 + 4, cw - 8, ch - 8);

        const tubeGrad = dCtx.createLinearGradient(x0, y0 + 12, x0, y0 + ch - 12);
        tubeGrad.addColorStop(0, 'rgba(0, 0, 0, 0.42)');
        tubeGrad.addColorStop(0.5, 'rgba(255, 255, 255, 0.06)');
        tubeGrad.addColorStop(1, 'rgba(0, 0, 0, 0.48)');
        dCtx.fillStyle = tubeGrad;
        dCtx.fillRect(x0 + 6, y0 + 6, cw - 12, ch - 12);

        // Anodized aluminum outer trim bevel
        dCtx.strokeStyle = '#383E47';
        dCtx.lineWidth = 5;
        dCtx.strokeRect(x0 + 6, y0 + 6, cw - 12, ch - 12);
        dCtx.strokeStyle = '#0D0F12';
        dCtx.lineWidth = 2;
        dCtx.strokeRect(x0 + 11, y0 + 11, cw - 22, ch - 22);

        if (spec.bgColor === '#0A4E26') {
          const exitG = eCtx.createRadialGradient(
            x0 + cw / 2,
            y0 + ch / 2,
            18,
            x0 + cw / 2,
            y0 + ch / 2,
            cw * 0.48
          );
          exitG.addColorStop(0, '#148A42');
          exitG.addColorStop(1, '#08421E');
          eCtx.fillStyle = exitG;
          eCtx.fillRect(x0 + 12, y0 + 12, cw - 24, ch - 24);
        }

        const fontSize = spec.text.length >= 11 ? 42 : spec.text.length >= 8 ? 50 : spec.text.length >= 6 ? 60 : 74;
        const drawText = (ctx: CanvasRenderingContext2D, isEmissive: boolean) => {
          ctx.save();
          ctx.font = `900 ${fontSize}px ${CJK_FONT}`;
          ctx.textAlign = 'center';
          ctx.textBaseline = 'middle';
          ctx.shadowColor = spec.glowColor ?? '#A0C8F5';
          ctx.shadowBlur = isEmissive ? 18 : 10;
          ctx.globalAlpha = isEmissive ? (spec.dimFactor ?? 0.72) : 0.96;
          ctx.fillStyle = spec.textColor ?? '#F6F9FC';
          ctx.fillText(spec.text, x0 + cw / 2, y0 + ch / 2 + 2, cw - 48);
          ctx.restore();
        };

        drawText(dCtx, false);
        drawText(eCtx, true);

        if (spec.tag) {
          dCtx.fillStyle = '#851A16';
          dCtx.fillRect(x0 + 18, y0 + ch - 38, 68, 22);
          dCtx.strokeStyle = '#B8403A';
          dCtx.lineWidth = 1;
          dCtx.strokeRect(x0 + 18, y0 + ch - 38, 68, 22);
          dCtx.font = '700 15px monospace';
          dCtx.fillStyle = '#F6E4E2';
          dCtx.textAlign = 'center';
          dCtx.textBaseline = 'middle';
          dCtx.fillText(spec.tag, x0 + 52, y0 + ch - 27);
        }

        uvMap[spec.key] = gridSlotToUV(col, row, cols, rows, 0.006);
      });

      return {
        map: finalizeCanvasTexture(dC, false, true),
        emissiveMap: finalizeCanvasTexture(eC, false, true),
        uvMap,
      };
    });
  }

  /**
   * Shared Poster, Price Card, Commercial LCD TV Screen & Official Floorplan Atlas (2048x2048, 4x4).
   * Legacy cartoon ceiling panels are permanently removed (HB-01);
   * slot (0,3) holds authentic stained wet-market Seafood/Fish Foam Price Cards (`靚魚頭 $80/個`).
   */
  public getPosterAtlas(): PosterAtlasResult {
    return this.cached('poster_atlas', () => {
      const W = 2048;
      const H = 2048;
      const cols = 4;
      const rows = 4;
      const cw = W / cols;
      const ch = H / rows;

      const [dC, dCtx] = makeCanvas(W, H);
      const [eC, eCtx] = makeCanvas(W, H);

      dCtx.fillStyle = '#16181B';
      dCtx.fillRect(0, 0, W, H);
      eCtx.fillStyle = '#000000';
      eCtx.fillRect(0, 0, W, H);

      const uvMap: Record<string, UVRect> = {};

      const addPaperAgingAndScanlines = (
        ctx: CanvasRenderingContext2D,
        x: number,
        y: number,
        w: number,
        h: number,
        isScreen: boolean
      ) => {
        if (isScreen) {
          // Subtle commercial LCD horizontal micro-scanlines & inner bezel vignette
          ctx.fillStyle = 'rgba(0, 0, 0, 0.16)';
          for (let sy = y; sy < y + h; sy += 4) {
            ctx.fillRect(x, sy, w, 1);
          }
          const vg = ctx.createRadialGradient(x + w / 2, y + h / 2, w * 0.2, x + w / 2, y + h / 2, w * 0.65);
          vg.addColorStop(0, 'rgba(0,0,0,0)');
          vg.addColorStop(1, 'rgba(0,0,0,0.38)');
          ctx.fillStyle = vg;
          ctx.fillRect(x, y, w, h);
        } else {
          // Damp market humidity yellowing & edge grime on paper/acrylic posters
          const pg = ctx.createRadialGradient(x + w / 2, y + h / 2, w * 0.22, x + w / 2, y + h / 2, w * 0.7);
          pg.addColorStop(0, 'rgba(0,0,0,0)');
          pg.addColorStop(1, 'rgba(38, 30, 20, 0.28)');
          ctx.fillStyle = pg;
          ctx.fillRect(x, y, w, h);
        }
      };

      const registerSlot = (
        key: string,
        col: number,
        row: number,
        emissiveAlpha: number,
        isScreen: boolean,
        painter: (ctx: CanvasRenderingContext2D, x: number, y: number, w: number, h: number) => void
      ) => {
        const x = col * cw;
        const y = row * ch;
        dCtx.save();
        dCtx.beginPath();
        dCtx.rect(x, y, cw, ch);
        dCtx.clip();
        painter(dCtx, x, y, cw, ch);
        addPaperAgingAndScanlines(dCtx, x, y, cw, ch, isScreen);
        dCtx.restore();

        if (emissiveAlpha > 0) {
          eCtx.save();
          eCtx.beginPath();
          eCtx.rect(x, y, cw, ch);
          eCtx.clip();
          eCtx.globalAlpha = emissiveAlpha;
          painter(eCtx, x, y, cw, ch);
          addPaperAgingAndScanlines(eCtx, x, y, cw, ch, isScreen);
          eCtx.restore();
        }
        uvMap[key] = gridSlotToUV(col, row, cols, rows, 0.006);
      };

      // (0,0) Official Floorplan Lightbox (★ 閣下在此) — anti-blowout aged acrylic patina
      registerSlot('floorplan_lightbox', 0, 0, 0.24, false, (ctx, x, y, w, h) => {
        ctx.fillStyle = '#B4AFA4';
        ctx.fillRect(x, y, w, h);
        // Subtle aged acrylic dirt & corner vignette so flashlight never blows it out to pure white
        const grimeGrad = ctx.createRadialGradient(x + w * 0.5, y + h * 0.5, w * 0.18, x + w * 0.5, y + h * 0.5, w * 0.72);
        grimeGrad.addColorStop(0, 'rgba(30, 28, 24, 0.0)');
        grimeGrad.addColorStop(1, 'rgba(26, 22, 18, 0.34)');
        ctx.fillStyle = grimeGrad;
        ctx.fillRect(x, y, w, h);
        ctx.fillStyle = '#9E1A20';
        ctx.fillRect(x + 24, y + 26, 76, 36);
        ctx.fillStyle = '#EAE6DC';
        ctx.font = `900 26px ${CJK_FONT}`;
        ctx.fillText('←', x + 48, y + 53);

        ctx.fillStyle = '#181A1C';
        ctx.font = `700 22px ${CJK_FONT}`;
        ctx.fillText('可作購物手推車或輪椅斜路', x + 114, y + 48);
        ctx.font = '500 14px sans-serif';
        ctx.fillText('Accessible passageways for shopping cart or wheelchair', x + 114, y + 70);

        ctx.fillStyle = '#A87D16';
        ctx.fillRect(x + 76, y + 126, 250, 32);
        ctx.fillStyle = '#708020';
        ctx.fillRect(x + 76, y + 174, 240, 96);
        ctx.fillStyle = '#487482';
        ctx.fillRect(x + 56, y + 286, 170, 74);
        ctx.fillStyle = '#A4546B';
        ctx.fillRect(x + 336, y + 148, 118, 178);
        ctx.fillStyle = '#8A667A';
        ctx.fillRect(x + 56, y + 372, 146, 56);

        ctx.strokeStyle = '#A01820';
        ctx.lineWidth = 10;
        ctx.beginPath();
        ctx.moveTo(x + 390, y + 140);
        ctx.lineTo(x + 390, y + 104);
        ctx.lineTo(x + 58, y + 104);
        ctx.lineTo(x + 58, y + 188);
        ctx.stroke();

        ctx.fillStyle = '#B8141C';
        ctx.font = `900 28px ${CJK_FONT}`;
        ctx.fillText('★', x + 356, y + 146);
        ctx.font = `700 20px ${CJK_FONT}`;
        ctx.fillText('★ 閣下在此 You Are Here', x + 230, y + 372);

        ctx.fillStyle = '#6C781C';
        ctx.font = '900 56px sans-serif';
        ctx.fillText('mcp', x + 296, y + 458);
        ctx.fillStyle = '#05606A';
        ctx.beginPath();
        ctx.arc(x + 448, y + 412, 26, 0, Math.PI * 2);
        ctx.fill();
        ctx.fillStyle = '#A8BE34';
        ctx.font = '700 15px sans-serif';
        ctx.fillText('Fresh', x + 428, y + 417);
        ctx.fillStyle = '#05606A';
        ctx.font = `800 26px ${CJK_FONT}`;
        ctx.fillText('尚鮮市場', x + 340, y + 492);
      });

      // (1,0), (2,0), (3,0) Low-Contrast Moody Cold-Blue Commercial TCL Screens with Micro-Scanlines (Target 02!)
      registerSlot('tcl_screen_1', 1, 0, 0.78, true, (ctx, x, y, w, h) => {
        const g = ctx.createLinearGradient(x, y, x + w, y + h);
        g.addColorStop(0, '#0C2C5C');
        g.addColorStop(0.5, '#2A6EC2');
        g.addColorStop(1, '#10356B');
        ctx.fillStyle = g;
        ctx.fillRect(x, y, w, h);
        ctx.fillStyle = 'rgba(190, 225, 255, 0.14)';
        ctx.fillRect(x + 36, y + 34, w - 72, 2);
        ctx.fillStyle = 'rgba(210, 232, 255, 0.38)';
        ctx.font = '600 18px monospace';
        ctx.fillText('HDMI-1  NO SIGNAL', x + 38, y + 66);
      });

      registerSlot('tcl_screen_2', 2, 0, 0.82, true, (ctx, x, y, w, h) => {
        const g = ctx.createLinearGradient(x, y, x, y + h);
        g.addColorStop(0, '#133B78');
        g.addColorStop(0.52, '#347AD0');
        g.addColorStop(1, '#0F2E60');
        ctx.fillStyle = g;
        ctx.fillRect(x, y, w, h);
        ctx.fillStyle = 'rgba(220, 240, 255, 0.16)';
        ctx.font = '700 54px monospace';
        ctx.fillText('01:44', x + 168, y + h * 0.56);
      });

      registerSlot('tcl_screen_3', 3, 0, 0.78, true, (ctx, x, y, w, h) => {
        const g = ctx.createLinearGradient(x, y, x + w, y + h);
        g.addColorStop(0, '#10346A');
        g.addColorStop(0.55, '#2C72C6');
        g.addColorStop(1, '#0D2954');
        ctx.fillStyle = g;
        ctx.fillRect(x, y, w, h);
        ctx.fillStyle = 'rgba(215, 236, 255, 0.32)';
        ctx.font = '600 18px monospace';
        ctx.fillText('STANDBY  01:44 AM', x + 38, y + h - 42);
      });

      // (0,1) Entrance Left TV: Realistic monochrome analog static snow + horizontal sync bar (Target 01!)
      registerSlot('entrance_screen_left', 0, 1, 0.58, true, (ctx, x, y, w, h) => {
        ctx.fillStyle = '#1E242E';
        ctx.fillRect(x, y, w, h);
        const imgData = ctx.getImageData(x, y, w, h);
        const d = imgData.data;
        let seed = 14426;
        for (let i = 0; i < d.length; i += 4) {
          seed = (seed * 1664525 + 1013904223) >>> 0;
          const v = 55 + ((seed >>> 24) % 145);
          d[i] = Math.floor(v * 0.92);
          d[i + 1] = Math.floor(v * 0.96);
          d[i + 2] = Math.min(255, Math.floor(v * 1.08));
          d[i + 3] = 255;
        }
        ctx.putImageData(imgData, x, y);
        // Bright horizontal CRT rolling sync bar matching Target Render 01!
        const barG = ctx.createLinearGradient(0, y + h * 0.42, 0, y + h * 0.54);
        barG.addColorStop(0, 'rgba(220,235,255,0)');
        barG.addColorStop(0.5, 'rgba(235,245,255,0.68)');
        barG.addColorStop(1, 'rgba(220,235,255,0)');
        ctx.fillStyle = barG;
        ctx.fillRect(x, y + h * 0.42, w, h * 0.12);
      });

      // (1,1) Entrance Right TV: Dark frozen system terminal displaying `01:44:26 AM` (Target 01!)
      registerSlot('entrance_screen_android', 1, 1, 0.68, true, (ctx, x, y, w, h) => {
        ctx.fillStyle = '#0F131A';
        ctx.fillRect(x, y, w, h);
        ctx.strokeStyle = '#263040';
        ctx.lineWidth = 3;
        ctx.strokeRect(x + 22, y + 22, w - 44, h - 44);
        ctx.fillStyle = '#DCE8F8';
        ctx.font = '600 56px monospace';
        ctx.textAlign = 'center';
        ctx.fillText('01:44:26 AM', x + w / 2, y + h * 0.48);
        ctx.fillStyle = '#6A7D96';
        ctx.font = `500 20px ${CJK_FONT}`;
        ctx.fillText('MCP-DISPLAY-03  •  SYSTEM HALTED', x + w / 2, y + h * 0.64);
        ctx.textAlign = 'start';
      });

      // (2,1) Thai Fu M102 5-Panel Backlit Menu (ONLY center blue-violet panel lit dimly, outer 4 dark unlit!)
      registerSlot('taifu_menu_5panel', 2, 1, 0.72, false, (ctx, x, y, w, h) => {
        ctx.fillStyle = '#181A1F';
        ctx.fillRect(x, y, w, h);
        const pw = (w - 36) / 5;
        for (let p = 0; p < 5; p++) {
          const px = x + 18 + p * pw;
          if (p === 2) {
            const g = ctx.createLinearGradient(px, y + 20, px, y + h - 20);
            g.addColorStop(0, '#9FA6E8');
            g.addColorStop(1, '#C8DCFA');
            ctx.fillStyle = g;
            ctx.fillRect(px + 4, y + 22, pw - 8, h - 44);
            ctx.fillStyle = '#9E1C34';
            ctx.font = `900 18px ${CJK_FONT}`;
            ctx.fillText('招牌必食', px + 10, y + 66);
            ctx.fillStyle = '#1B254B';
            ctx.font = `700 14px ${CJK_FONT}`;
            ctx.fillText('海南雞 $108', px + 8, y + 128);
            ctx.fillText('去骨雞 $138', px + 8, y + 178);
            ctx.fillText('豬脾飯 $36', px + 8, y + 228);
            ctx.fillText('滷牛肚 $28', px + 8, y + 278);
          } else {
            // Unlit grime-covered dark menu panes
            ctx.fillStyle = '#25282E';
            ctx.fillRect(px + 4, y + 22, pw - 8, h - 44);
            ctx.fillStyle = 'rgba(180,185,195,0.14)';
            ctx.fillRect(px + 12, y + 54, pw - 24, 24);
            ctx.fillRect(px + 12, y + 105, pw - 24, 150);
          }
          ctx.strokeStyle = '#0D0E12';
          ctx.lineWidth = 6;
          ctx.strokeRect(px + 2, y + 20, pw - 4, h - 40);
        }
      });

      // (3,1) Roast Meat Handwritten Orange-Red & Yellow Price Cards (Zone 3)
      registerSlot('roast_prices', 3, 1, 0.08, false, (ctx, x, y, w, h) => {
        ctx.fillStyle = '#D96428';
        ctx.fillRect(x, y, w, h);
        ctx.strokeStyle = '#5E1810';
        ctx.lineWidth = 12;
        ctx.strokeRect(x + 10, y + 10, w - 20, h - 20);
        ctx.fillStyle = '#18120E';
        ctx.font = `900 52px ${CJK_FONT}`;
        ctx.fillText('汕頭獅頭鵝', x + 108, y + 88);
        ctx.fillStyle = '#6E0D0D';
        ctx.font = '900 80px sans-serif';
        ctx.fillText('$90/磅', x + 118, y + 186);
        ctx.fillStyle = '#18120E';
        ctx.font = `800 38px ${CJK_FONT}`;
        ctx.fillText('燒鵝 $300/隻  燒鴨 $140/隻', x + 32, y + 286);
        ctx.fillText('沙薑雞 $78/隻  脆皮腩 $70', x + 32, y + 360);
        ctx.fillStyle = '#185432';
        ctx.fillRect(x + 36, y + 412, w - 72, 60);
        ctx.fillStyle = '#EAECE8';
        ctx.font = `700 28px ${CJK_FONT}`;
        ctx.fillText('營業時間 08:00 至 19:15', x + 84, y + 452);
      });

      // (0,2) Butcher Poster: FRESH MEAT FOR SALE 新鮮肉出售 + 本店有黑毛豬出售 (Zone 4)
      registerSlot('butcher_fresh_meat', 0, 2, 0.1, false, (ctx, x, y, w, h) => {
        ctx.fillStyle = '#DFC8D0';
        ctx.fillRect(x, y, w, h);
        ctx.fillStyle = '#9E1A28';
        ctx.fillRect(x + 16, y + 18, w - 32, 90);
        ctx.fillStyle = '#F6F0F2';
        ctx.font = `900 44px ${CJK_FONT}`;
        ctx.fillText('本店有黑毛豬出售', x + 64, y + 78);
        ctx.fillStyle = '#8E1832';
        ctx.font = '900 48px sans-serif';
        ctx.fillText('FRESH MEAT', x + 94, y + 202);
        ctx.fillText('FOR SALE', x + 128, y + 262);
        ctx.font = `900 62px ${CJK_FONT}`;
        ctx.fillText('新鮮肉出售', x + 96, y + 356);
        ctx.fillStyle = '#D2C864';
        ctx.fillRect(x + 110, y + 394, 290, 86);
        ctx.fillStyle = '#9C1C16';
        ctx.font = `900 36px ${CJK_FONT}`;
        ctx.fillText('黑毛豬 $58/斤', x + 136, y + 450);
      });

      // (1,2) Iconic Yellow Plastic Bag Sticker: 如需膠袋 每個$1
      registerSlot('plastic_bag_1dollar', 1, 2, 0.08, false, (ctx, x, y, w, h) => {
        ctx.fillStyle = '#CFC878';
        ctx.fillRect(x, y, w, h);
        ctx.strokeStyle = '#A42018';
        ctx.lineWidth = 16;
        ctx.strokeRect(x + 16, y + 16, w - 32, h - 32);
        ctx.fillStyle = '#A42018';
        ctx.font = `900 92px ${CJK_FONT}`;
        ctx.fillText('如需膠袋', x + 66, y + 190);
        ctx.fillText('每個 $1', x + 86, y + 356);
      });

      // (2,2) Yellow Wet Floor Caution Cone Face (小心地滑)
      registerSlot('wet_floor_cone', 2, 2, 0.03, false, (ctx, x, y, w, h) => {
        ctx.fillStyle = '#C99B1A';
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
        ctx.font = `900 70px ${CJK_FONT}`;
        ctx.fillText('小心地滑', x + 110, y + 365);
        ctx.font = '800 30px sans-serif';
        ctx.fillText('CAUTION WET FLOOR', x + 82, y + 428);
      });

      // (3,2) Glass Door Caution & Lifting Platform 76 Notice
      registerSlot('glass_door_caution', 3, 2, 0.1, false, (ctx, x, y, w, h) => {
        ctx.fillStyle = '#DFE2DE';
        ctx.fillRect(x, y, w, h);
        ctx.strokeStyle = '#247430';
        ctx.lineWidth = 16;
        ctx.strokeRect(x + 18, y + 18, w - 36, 220);
        ctx.fillStyle = '#202620';
        ctx.font = `900 64px ${CJK_FONT}`;
        ctx.fillText('小心留意', x + 126, y + 114);
        ctx.fillText('玻璃門', x + 158, y + 194);

        ctx.fillStyle = '#CCC8BC';
        ctx.fillRect(x + 22, y + 264, w - 44, 224);
        ctx.fillStyle = '#1E2226';
        ctx.font = `700 30px ${CJK_FONT}`;
        ctx.fillText('升降平台 Lifting Platform 76', x + 48, y + 324);
        ctx.font = '800 42px monospace';
        ctx.fillText('TEL: 2481 8525', x + 68, y + 392);
        ctx.fillStyle = '#9E1E1E';
        ctx.font = `700 26px ${CJK_FONT}`;
        ctx.fillText('如遇火警切勿使用升降台', x + 90, y + 452);
      });

      // (0,3) Stained Wet-Market Styrofoam Handwritten Fish-Head Price Stake (Ref-Fish-03: 靚頭 100元個 / 魚頭 80元個!)
      registerSlot('fish_foam_price_card', 0, 3, 0.04, false, (ctx, x, y, w, h) => {
        ctx.fillStyle = '#DCD6CA';
        ctx.fillRect(x, y, w, h);
        ctx.strokeStyle = '#ABA292';
        ctx.lineWidth = 12;
        ctx.strokeRect(x + 12, y + 12, w - 24, h - 24);
        // Rust/blood-water speckles on styrofoam price board
        ctx.fillStyle = 'rgba(95, 32, 26, 0.22)';
        ctx.beginPath();
        ctx.arc(x + 92, y + 410, 46, 0, Math.PI * 2);
        ctx.arc(x + 390, y + 360, 58, 0, Math.PI * 2);
        ctx.fill();
        ctx.fillStyle = '#B2221E';
        ctx.font = `900 88px ${CJK_FONT}`;
        ctx.fillText('靚魚頭', x + 112, y + 135);
        ctx.font = '900 108px sans-serif';
        ctx.fillText('$80', x + 148, y + 275);
        ctx.font = `800 68px ${CJK_FONT}`;
        ctx.fillText('元 / 個', x + 146, y + 395);
      });

      // (1,3) Herbs & Butcher Promo Poster
      registerSlot('herbs_and_promo', 1, 3, 0.04, false, (ctx, x, y, w, h) => {
        ctx.fillStyle = '#E4E0D6';
        ctx.fillRect(x, y, w, h);
        ctx.fillStyle = '#256432';
        ctx.fillRect(x + 14, y + 14, w - 28, 116);
        ctx.fillStyle = '#E6D448';
        ctx.font = '900 50px sans-serif';
        ctx.fillText('Herbs 新鮮香草', x + 56, y + 90);

        ctx.fillStyle = '#A81C22';
        ctx.font = `900 44px ${CJK_FONT}`;
        ctx.fillText('限時優惠 $100/1份', x + 48, y + 240);
        ctx.fillText('$35/條 豬筒骨', x + 98, y + 332);
        ctx.fillStyle = '#D2AC22';
        ctx.fillRect(x + 48, y + 378, w - 96, 98);
        ctx.fillStyle = '#9C1818';
        ctx.fillText('精選優惠 $8/份 $18/3份', x + 58, y + 444);
      });

      // (2,3) Styrofoam Produce Box Side (M2 + packing tape)
      registerSlot('foam_box_m2', 2, 3, 0.0, false, (ctx, x, y, w, h) => {
        ctx.fillStyle = '#DAD8D0';
        ctx.fillRect(x, y, w, h);
        ctx.fillStyle = '#C4A038';
        ctx.fillRect(x, y + 38, w, 26);
        ctx.fillStyle = '#24282C';
        ctx.font = '900 116px monospace';
        ctx.fillText('M2', x + 172, y + 288);
        ctx.fillStyle = '#245A30';
        ctx.fillRect(x + 30, y + 390, w - 60, 74);
        ctx.fillStyle = '#ECEEEB';
        ctx.font = '800 36px sans-serif';
        ctx.fillText('MCP FRESH PRODUCE', x + 60, y + 440);
      });

      // (3,3) Butcher Electronic Scale Green LED Readout (0.007 kg)
      registerSlot('scale_led', 3, 3, 0.9, true, (ctx, x, y, w, h) => {
        ctx.fillStyle = '#0B1110';
        ctx.fillRect(x, y, w, h);
        ctx.strokeStyle = '#323E3A';
        ctx.lineWidth = 14;
        ctx.strokeRect(x + 14, y + 14, w - 28, h - 28);
        ctx.fillStyle = '#20F080';
        ctx.font = '900 108px monospace';
        ctx.fillText('0.007', x + 88, y + 238);
        ctx.font = '700 42px monospace';
        ctx.fillText('KG   01:44', x + 120, y + 358);
      });

      return {
        map: finalizeCanvasTexture(dC, false, true),
        emissiveMap: finalizeCanvasTexture(eC, false, true),
        uvMap,
      };
    });
  }

  public dispose(): void {
    for (const t of this.ownedTextures) {
      t.dispose();
    }
    this.ownedTextures.length = 0;
  }
}
