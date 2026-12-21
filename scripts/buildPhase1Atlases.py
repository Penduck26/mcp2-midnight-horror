#!/usr/bin/env python3
"""
Phase 1 Photo-PBR Atlas & Viscous Dark-Crimson Fluid Exporter.
Strictly additive — does NOT overwrite or re-download existing Poly Haven or organic_stock_1k assets.
Generates:
  1. public/textures/pbr/horror_props_atlas_{albedo,normal,orm}.webp  (RGBA 2x2 cutouts, 1-2px feather, zero white halo)
  2. public/textures/pbr/facade_atlas_a_{albedo,normal,orm}.webp      (RGB  2x2 orthographic facades)
  3. public/textures/pbr/facade_atlas_b_{albedo,normal,orm}.webp      (RGB  2x2 orthographic facades & fascia)
  4. public/textures/pbr/viscous_crimson_1k_{albedo,normal,orm}.webp  (RGBA 2x2 viscous dark-crimson runoff, drip, pool, footprints)
"""
from pathlib import Path
import numpy as np
from PIL import Image, ImageDraw, ImageFilter
from scipy.ndimage import distance_transform_edt, gaussian_filter, sobel

REPO = Path("/home/antigravity/Penduck26/mcp2-midnight-horror")
OUT_DIR = REPO / "public/textures/pbr"
ART_DIR = Path(
    "/home/antigravity/.gemini/jetski/brain/v1/default/jetski_remote_agents_3p_devbox/aa3a1c30-980b-4c21-a1a9-a519fbfaca25"
)
SIZE = 1024


def height_to_normal(h: np.ndarray, strength: float = 3.2) -> np.ndarray:
    gx = sobel(h, axis=1, mode="nearest") * strength
    gy = sobel(h, axis=0, mode="nearest") * strength
    nx = -gx
    ny = gy  # OpenGL +Y up
    nz = np.ones_like(h)
    norm = np.sqrt(nx * nx + ny * ny + nz * nz) + 1e-6
    out = np.stack([(nx / norm) * 0.5 + 0.5, (ny / norm) * 0.5 + 0.5, (nz / norm) * 0.5 + 0.5], axis=-1)
    return np.clip(out, 0.0, 1.0)


def save_webp_set(
    name: str,
    albedo: np.ndarray,
    normal: np.ndarray,
    ao: np.ndarray,
    rough: np.ndarray,
    metal: np.ndarray,
    q_albedo: int = 86,
) -> int:
    OUT_DIR.mkdir(parents=True, exist_ok=True)
    if albedo.shape[-1] == 4:
        im_a = Image.fromarray((np.clip(albedo, 0, 1) * 255).astype(np.uint8), "RGBA")
    else:
        im_a = Image.fromarray((np.clip(albedo, 0, 1) * 255).astype(np.uint8), "RGB")
    im_n = Image.fromarray((np.clip(normal, 0, 1) * 255).astype(np.uint8), "RGB")
    orm = np.stack([np.clip(ao, 0, 1), np.clip(rough, 0, 1), np.clip(metal, 0, 1)], axis=-1)
    im_o = Image.fromarray((orm * 255).astype(np.uint8), "RGB")

    p_a = OUT_DIR / f"{name}_albedo.webp"
    p_n = OUT_DIR / f"{name}_normal.webp"
    p_o = OUT_DIR / f"{name}_orm.webp"
    im_a.save(p_a, "WEBP", quality=q_albedo, method=5)
    im_n.save(p_n, "WEBP", quality=82, method=5)
    im_o.save(p_o, "WEBP", quality=82, method=5)
    total = p_a.stat().st_size + p_n.stat().st_size + p_o.stat().st_size
    print(f"  [{name}] albedo={p_a.stat().st_size/1024:.1f}KB normal={p_n.stat().st_size/1024:.1f}KB orm={p_o.stat().st_size/1024:.1f}KB total={total/1024:.1f}KB")
    return total


def build_horror_props_atlas() -> int:
    src_path = ART_DIR / "horror_props_atlas_1797824558273.jpg"
    im = Image.open(src_path).convert("RGB").resize((SIZE, SIZE), Image.Resampling.LANCZOS)
    rgb = np.asarray(im, dtype=np.float32) / 255.0

    # Key out pure jet-black studio background with 1.5px anti-aliased feather & zero white fringe
    lum = np.max(rgb, axis=-1)
    half = SIZE // 2
    alpha = np.zeros((SIZE, SIZE), dtype=np.float32)

    # Per-quadrant tailored threshold (butcher silhouette is very dark, keep dark folds solid!)
    thresholds = [
        (0, half, 0, half, 0.032, 0.085),       # TL: Shadowy butcher figure (keep deep matte dark fabric)
        (0, half, half, SIZE, 0.045, 0.130),    # TR: Translucent red-orange plastic bag
        (half, SIZE, 0, half, 0.038, 0.110),    # BL: Dirty wet black rubber boots
        (half, SIZE, half, SIZE, 0.038, 0.110), # BR: Damp market work shirts & apron
    ]
    for y0, y1, x0, x1, lo, hi in thresholds:
        sub = lum[y0:y1, x0:x1]
        m = np.clip((sub - lo) / (hi - lo), 0.0, 1.0)
        # Close tiny dark interior holes inside silhouette (e.g. butcher hood shadow)
        solid = (m > 0.35).astype(np.float32)
        filled = gaussian_filter(solid, sigma=3.5) > 0.22
        if y0 == 0 and x0 == 0:
            # Extra interior hole fill for the shadowy hooded face
            filled = gaussian_filter(filled.astype(np.float32), sigma=6.0) > 0.32
        dist_in = distance_transform_edt(filled)
        a_quad = np.where(dist_in > 2.0, np.maximum(m, 0.96), m)
        a_quad = gaussian_filter(a_quad, sigma=1.15)
        a_quad = np.clip((a_quad - 0.14) / 0.72, 0.0, 1.0)
        # Keep 4px clean black border around each quadrant so atlas bleeding never occurs
        a_quad[:4, :] = 0
        a_quad[-4:, :] = 0
        a_quad[:, :4] = 0
        a_quad[:, -4:] = 0
        alpha[y0:y1, x0:x1] = a_quad

    # Slightly darken dark butcher silhouette so it merges into midnight gloom (zero shiny specular!)
    rgb_out = rgb.copy()
    rgb_out[:half, :half] *= 0.72

    albedo = np.concatenate([rgb_out, alpha[..., None]], axis=-1)

    # Normal map from silhouette volume + fabric/wrinkle luminance micro-detail
    inside = alpha > 0.2
    dist = distance_transform_edt(inside).astype(np.float32)
    dist = np.clip(dist / 28.0, 0.0, 1.0)
    lum_f = np.dot(rgb, [0.299, 0.587, 0.114])
    h = dist * 0.45 + lum_f * 0.55
    normal = height_to_normal(gaussian_filter(h, sigma=0.8), strength=3.0)
    neutral = np.array([0.5, 0.5, 1.0], dtype=np.float32)
    normal = normal * inside[..., None] + neutral * (~inside)[..., None]

    ao = np.clip(0.55 + 0.45 * lum_f, 0.35, 1.0)
    rough = np.full((SIZE, SIZE), 0.65, dtype=np.float32)
    metal = np.full((SIZE, SIZE), 0.03, dtype=np.float32)

    # TL: Butcher silhouette -> ultra-matte roughness 0.96 (ZERO glossy black plastic!)
    rough[:half, :half] = 0.96
    metal[:half, :half] = 0.0
    # TR: Crumpled translucent plastic bag -> subtle thin-film sheen 0.34..0.46
    rough[:half, half:] = np.clip(0.32 + (1.0 - lum_f[:half, half:]) * 0.18, 0.30, 0.55)
    # BL: Dirty damp rubber boots -> 0.42..0.64
    rough[half:, :half] = np.clip(0.42 + (1.0 - lum_f[half:, :half]) * 0.24, 0.38, 0.72)
    # BR: Damp market work shirts & apron -> matte cloth 0.82..0.92
    rough[half:, half:] = np.clip(0.80 + (1.0 - lum_f[half:, half:]) * 0.14, 0.78, 0.95)

    return save_webp_set("horror_props_atlas", albedo, normal, ao, rough, metal, q_albedo=88)


def build_orthographic_facade_atlas(src_name: str, out_name: str, is_atlas_a: bool) -> int:
    src_path = ART_DIR / src_name
    im = Image.open(src_path).convert("RGB").resize((SIZE, SIZE), Image.Resampling.LANCZOS)
    rgb = np.asarray(im, dtype=np.float32) / 255.0
    lum = np.dot(rgb, [0.299, 0.587, 0.114])

    # Derive crisp PBR normal, cavity AO, roughness, and metallic hint from orthographic photo
    highpass = lum - gaussian_filter(lum, sigma=6.0)
    h = np.clip(lum * 0.65 + (highpass + 0.5) * 0.35, 0.0, 1.0)
    normal = height_to_normal(gaussian_filter(h, sigma=0.7), strength=3.4)
    ao = np.clip(0.38 + 0.68 * gaussian_filter(lum, sigma=2.0), 0.25, 1.0)

    half = SIZE // 2
    rough = np.clip(0.48 + (1.0 - lum) * 0.34, 0.28, 0.88)
    metal = np.full((SIZE, SIZE), 0.12, dtype=np.float32)

    if is_atlas_a:
        # TL: Plant room concrete + porcelain sink + steel door
        rough[:half, :half] = np.clip(0.45 + (1.0 - lum[:half, :half]) * 0.35, 0.26, 0.88)
        metal[:half, :half] = 0.24
        # TR: Wire mesh + hanging boots over mosaic
        rough[:half, half:] = np.clip(0.38 + (1.0 - lum[:half, half:]) * 0.36, 0.28, 0.82)
        metal[:half, half:] = 0.32
        # BL: Weathered oak cold-room doors + chrome latches + subway tile
        rough[half:, :half] = np.clip(0.34 + (1.0 - lum[half:, :half]) * 0.42, 0.20, 0.84)
        metal[half:, :half] = 0.22
        # BR: Matte grey-brown fire doors + hose reel
        rough[half:, half:] = np.clip(0.52 + (1.0 - lum[half:, half:]) * 0.30, 0.34, 0.88)
        metal[half:, half:] = 0.26
    else:
        # TL: Dark stall back wall with foam boxes & crates
        rough[:half, :half] = np.clip(0.54 + (1.0 - lum[:half, :half]) * 0.32, 0.36, 0.90)
        metal[:half, :half] = 0.08
        # TR: 5-panel lightbox + spiral exhaust duct
        rough[:half, half:] = np.clip(0.30 + (1.0 - lum[:half, half:]) * 0.36, 0.18, 0.78)
        metal[:half, half:] = 0.42
        # BL: Weathered rusted red/green corrugated awning fascia
        rough[half:, :half] = np.clip(0.42 + (1.0 - lum[half:, :half]) * 0.34, 0.26, 0.84)
        metal[half:, :half] = 0.58
        # BR: Wet drain grates + rust + scuffed dark-red floor arrow tape
        rough[half:, half:] = np.clip(0.18 + (1.0 - lum[half:, half:]) * 0.34, 0.10, 0.64)
        metal[half:, half:] = 0.45

    return save_webp_set(out_name, rgb, normal, ao, rough, metal, q_albedo=86)


def _fbm(shape, seed, octaves=5):
    rng = np.random.default_rng(seed)
    h, w = shape
    acc = np.zeros((h, w), dtype=np.float32)
    amp = 0.5
    norm = 0.0
    for o in range(octaves):
        f = 2 ** (o + 2)
        small = rng.random((f, f), dtype=np.float32)
        im = Image.fromarray((small * 255).astype(np.uint8), "L").resize((w, h), Image.Resampling.BICUBIC)
        acc += (np.asarray(im, dtype=np.float32) / 255.0) * amp
        norm += amp
        amp *= 0.52
    return acc / max(norm, 1e-5)


def build_viscous_crimson_decal_atlas() -> int:
    """
    1024x1024 2x2 RGBA Viscous Dark-Crimson Blood-Water / Roast-Oil Runoff Atlas:
      (0,0) Sharp-edged viscous crimson pool & spatter (butcher wood chopping block & counter)
      (1,0) Vertical dripping dark-crimson streaks (hanging down stainless counter front lips)
      (0,1) Branching drain-seepage crimson runoff (creeping from butcher/fish drains into aisle puddles)
      (1,1) Intermittent damp dark-crimson rubber-boot footprints & smear trail (corridor to Plant Room / Exit)
    Palette strictly deep coagulated #2E0303 .. #520606, glossy clearcoat roughness 0.04..0.08.
    """
    half = SIZE // 2
    albedo = np.zeros((SIZE, SIZE, 4), dtype=np.float32)
    normal = np.full((SIZE, SIZE, 3), [0.5, 0.5, 1.0], dtype=np.float32)
    rough = np.full((SIZE, SIZE), 0.06, dtype=np.float32)
    ao = np.ones((SIZE, SIZE), dtype=np.float32)
    metal = np.full((SIZE, SIZE), 0.04, dtype=np.float32)

    yy, xx = np.mgrid[0:half, 0:half].astype(np.float32)
    nx = (xx / half) * 2.0 - 1.0
    ny = (yy / half) * 2.0 - 1.0
    rad = np.sqrt(nx * nx + ny * ny)
    n1 = _fbm((half, half), 7711, 5)
    n2 = _fbm((half, half), 3391, 5)
    n3 = _fbm((half, half), 9187, 4)

    def paint_viscous_fluid(mask_raw: np.ndarray, y0: int, x0: int, base_rgb=(0.24, 0.015, 0.018), edge_dark=0.55):
        # Sharp coagulated meniscus contour (NO blurry soft blobs!)
        sharp = np.clip((mask_raw - 0.42) * 14.0, 0.0, 1.0)
        sharp = gaussian_filter(sharp, sigma=0.75)
        edge = np.clip(sharp * (1.0 - sharp) * 4.0, 0.0, 1.0)
        thick = np.clip((mask_raw - 0.42) / 0.58, 0.0, 1.0) * sharp

        c = np.zeros((half, half, 3), dtype=np.float32)
        c[..., 0] = base_rgb[0] * (0.65 + 0.65 * n2 - edge * 0.25)
        c[..., 1] = base_rgb[1] * (0.60 + 0.50 * n3)
        c[..., 2] = base_rgb[2] * (0.60 + 0.50 * n3)
        # Coagulated meniscus rim darkens to #2E0303
        c *= 1.0 - edge[..., None] * edge_dark * 0.45

        albedo[y0 : y0 + half, x0 : x0 + half, :3] = np.clip(c, 0.0, 1.0)
        albedo[y0 : y0 + half, x0 : x0 + half, 3] = np.clip(sharp * 0.94, 0.0, 0.95)
        # Meniscus thickness produces crisp raised specular rim in normal map
        meniscus_h = np.sqrt(np.clip(thick, 0.0, 1.0)) * 0.65 + edge * 0.25 + n1 * 0.10
        normal[y0 : y0 + half, x0 : x0 + half] = height_to_normal(meniscus_h, strength=3.8)
        rough[y0 : y0 + half, x0 : x0 + half] = np.clip(0.045 + (1.0 - thick) * 0.035, 0.04, 0.085)

    # (0,0) Viscous chopping-block pool + sharp micro-droplets
    pool = (1.05 - rad * 1.15) * 0.62 + n1 * 0.58 + (n2 - 0.5) * 0.24
    drops = ((n3 > 0.77) & (rad < 0.92)).astype(np.float32) * 0.65
    paint_viscous_fluid(np.maximum(pool, drops), 0, 0, base_rgb=(0.28, 0.018, 0.020))

    # (1,0) Vertical dripping streaks running down stainless counter front lip
    u_drip = (xx / half)
    v_drip = (yy / half)  # 0 at top edge -> 1 at bottom
    ribs = np.sin(u_drip * 31.4 + n1 * 4.5) * 0.5 + 0.5
    drip_len = 0.25 + 0.68 * (ribs ** 2.2) * (0.4 + 0.8 * n2[0:1, :])
    top_band = np.clip(1.0 - v_drip * 6.5, 0.0, 1.0) * 0.85
    streaks = np.clip((drip_len - v_drip) * 4.5, 0.0, 1.0) * (0.42 + 0.55 * (ribs ** 1.6))
    paint_viscous_fluid(np.maximum(top_band, streaks), 0, half, base_rgb=(0.26, 0.016, 0.018))

    # (0,1) Branching drain-seepage runoff creeping out into wet aisle tiles
    tendril = np.clip(1.0 - np.abs(ny) * 1.15, 0.0, 1.0) * np.clip(1.12 - np.abs(nx) * 1.05, 0.0, 1.0)
    runoff = tendril * 0.55 + n1 * 0.52 + (np.sin(nx * 9.0 + n2 * 6.0) * 0.5 + 0.5) * 0.22
    paint_viscous_fluid(runoff, half, 0, base_rgb=(0.24, 0.016, 0.019))

    # (1,1) Intermittent damp dark-crimson rubber-boot footprints & wet drag smear
    fp = Image.new("L", (half, half), 0)
    d = ImageDraw.Draw(fp)
    # Left & right rubber boot sole prints with lug treads + slight heel drag smear
    boots = [
        (160, 145, -8),
        (335, 345, 5),
    ]
    for cx, cy, tilt in boots:
        # Forefoot oval
        d.ellipse([cx - 38, cy - 82, cx + 38, cy + 8], fill=235)
        # Heel block
        d.rounded_rectangle([cx - 30, cy + 20, cx + 30, cy + 86], radius=14, fill=225)
        # Lug tread gaps
        for ty in range(cy - 66, cy + 4, 16):
            d.rectangle([cx - 34, ty, cx + 34, ty + 5], fill=95)
        for ty in range(cy + 30, cy + 78, 16):
            d.rectangle([cx - 26, ty, cx + 26, ty + 5], fill=95)
    # Thin wet drag smear connecting steps
    d.line([(168, 225), (255, 295), (320, 340)], fill=135, width=26)
    fp_arr = np.asarray(fp.filter(ImageFilter.GaussianBlur(1.4)), dtype=np.float32) / 255.0
    fp_noisy = fp_arr * (0.68 + 0.55 * n1)
    paint_viscous_fluid(fp_noisy, half, half, base_rgb=(0.26, 0.016, 0.018), edge_dark=0.35)

    return save_webp_set("viscous_crimson_1k", albedo, normal, ao, rough, metal, q_albedo=85)


if __name__ == "__main__":
    print("Exporting Phase 1 Photo-PBR Atlases & Viscous Crimson Decals...")
    total = 0
    total += build_horror_props_atlas()
    total += build_orthographic_facade_atlas("facade_atlas_a_1797824561356.jpg", "facade_atlas_a", True)
    total += build_orthographic_facade_atlas("facade_atlas_b_1797824570746.jpg", "facade_atlas_b", False)
    total += build_viscous_crimson_decal_atlas()
    print(f"Done! Added Phase 1 atlases total = {total / (1024 * 1024):.2f} MB")
