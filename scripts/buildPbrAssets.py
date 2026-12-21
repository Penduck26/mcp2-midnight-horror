#!/usr/bin/env python3
"""
Builds all 1024x1024 photorealistic PBR texture sets (Albedo + OpenGL Normal + Packed ORM),
2.5D transparent alpha-cutout wet-market organic stock sprites (roast goose, poached chicken,
crispy pork belly, sausages, raw pork spare ribs, pork belly, pig liver offal, severed fish
tails, staring bighead carp heads, chilled whole fish), and desaturated damp crimson / glaze
residue + worn retroreflective exit floor decals.

Sources:
- Poly Haven CC0 1K photogrammetry scans (Diffuse, nor_gl, Rough, AO)
- Synthetic Nano Banana 3 (gemini-nano-banana-3) generated target render cutouts (where present)
- Strictly ZERO private/uploaded user reference images are read or copied.
"""

import json
import math
import os
import subprocess
from pathlib import Path
from typing import Tuple

import numpy as np
from PIL import Image, ImageDraw, ImageFilter
from scipy.ndimage import distance_transform_edt, gaussian_filter

REPO_ROOT = Path(__file__).resolve().parent.parent
OUT_DIR = REPO_ROOT / "public" / "textures" / "pbr"
DEFAULT_CACHE = Path(
    os.environ.get(
        "POLYHAVEN_CACHE_DIR",
        "/home/antigravity/.gemini/jetski/brain/v1/default/jetski_remote_agents_3p_devbox/"
        "aa3a1c30-980b-4c21-a1a9-a519fbfaca25/scratch/polyhaven_cache",
    )
)
SYNTH_ROAST_RENDER = Path(
    "/home/antigravity/.gemini/jetski/brain/v1/default/jetski_remote_agents_3p_devbox/"
    "aa3a1c30-980b-4c21-a1a9-a519fbfaca25/target_roast_stocked_1797778371561.jpg"
)
SYNTH_ROAST_SHEET = Path(
    "/home/antigravity/.gemini/jetski/brain/v1/default/jetski_remote_agents_3p_devbox/"
    "aa3a1c30-980b-4c21-a1a9-a519fbfaca25/organic_roast_meats_1797806367578.jpg"
)
SYNTH_MEAT_FISH_SHEET = Path(
    "/home/antigravity/.gemini/jetski/brain/v1/default/jetski_remote_agents_3p_devbox/"
    "aa3a1c30-980b-4c21-a1a9-a519fbfaca25/organic_meat_fish_1797806326673.jpg"
)

SIZE = 1024


def fetch_polyhaven_set(asset_id: str) -> Tuple[np.ndarray, np.ndarray, np.ndarray, np.ndarray]:
    """Loads (or downloads) 1024x1024 float32 [0..1] Diffuse, Normal, Roughness, AO from Poly Haven CC0."""
    asset_dir = DEFAULT_CACHE / asset_id
    asset_dir.mkdir(parents=True, exist_ok=True)

    needed = ["Diffuse", "nor_gl", "Rough", "AO"]
    missing = [ch for ch in needed if not list(asset_dir.glob(f"{ch}.*"))]
    if missing:
        meta = json.loads(
            subprocess.check_output(["curl", "-s", f"https://api.polyhaven.com/files/{asset_id}"]).decode()
        )
        for ch in missing:
            info = meta.get(ch, {}).get("1k", {})
            ext = "jpg" if "jpg" in info else ("png" if "png" in info else None)
            if not ext:
                raise RuntimeError(f"Missing 1k channel {ch} for {asset_id}")
            out_file = asset_dir / f"{ch}.{ext}"
            subprocess.check_call(["curl", "-sL", info[ext]["url"], "-o", str(out_file)])

    def load_rgb(ch: str) -> np.ndarray:
        fp = next(asset_dir.glob(f"{ch}.*"))
        im = Image.open(fp).convert("RGB").resize((SIZE, SIZE), Image.Resampling.LANCZOS)
        return np.asarray(im, dtype=np.float32) / 255.0

    def load_gray(ch: str) -> np.ndarray:
        fp = next(asset_dir.glob(f"{ch}.*"))
        im = Image.open(fp).convert("L").resize((SIZE, SIZE), Image.Resampling.LANCZOS)
        return np.asarray(im, dtype=np.float32) / 255.0

    return load_rgb("Diffuse"), load_rgb("nor_gl"), load_gray("Rough"), load_gray("AO")


def height_to_normal(height: np.ndarray, strength: float = 2.5, periodic: bool = True) -> np.ndarray:
    """Computes OpenGL tangent-space normal map [0..1] (+X right, +Y up, +Z out) from height [0..1]."""
    mode = "wrap" if periodic else "nearest"
    dx = (np.roll(height, -1, axis=1) - np.roll(height, 1, axis=1)) * 0.5
    dy = (np.roll(height, -1, axis=0) - np.roll(height, 1, axis=0)) * 0.5
    if not periodic:
        dx[:, 0] = dx[:, 1]
        dx[:, -1] = dx[:, -2]
        dy[0, :] = dy[1, :]
        dy[-1, :] = dy[-2, :]
    _ = mode
    nx = -dx * strength
    ny = dy * strength  # OpenGL +Y is up (row 0 is top, so +dy going down means normal points -Y -> +dy)
    nz = np.ones_like(height)
    length = np.sqrt(nx * nx + ny * ny + nz * nz) + 1e-8
    n = np.stack([nx / length, ny / length, nz / length], axis=-1)
    return n * 0.5 + 0.5


def combine_normals(n_base: np.ndarray, n_detail: np.ndarray, detail_weight: float = 1.0) -> np.ndarray:
    """RNM-style tangent normal blend of two [0..1] normal maps."""
    b = n_base * 2.0 - 1.0
    d = (n_detail * 2.0 - 1.0) * np.array([detail_weight, detail_weight, 1.0], dtype=np.float32)
    rx = b[..., 0] + d[..., 0]
    ry = b[..., 1] + d[..., 1]
    rz = b[..., 2] * np.maximum(0.2, d[..., 2])
    length = np.sqrt(rx * rx + ry * ry + rz * rz) + 1e-8
    out = np.stack([rx / length, ry / length, rz / length], axis=-1)
    return np.clip(out * 0.5 + 0.5, 0.0, 1.0)


def make_periodic_fbm(shape: Tuple[int, int], seed: int, octaves: int = 5) -> np.ndarray:
    """Generates 100% seamlessly tileable periodic multi-octave FBM noise in [0..1]."""
    rng = np.random.default_rng(seed)
    h, w = shape
    acc = np.zeros((h, w), dtype=np.float32)
    amp = 1.0
    total_amp = 0.0
    for o in range(octaves):
        freq = 2 ** (o + 2)
        grid = rng.random((freq, freq), dtype=np.float32)
        # Tile periodic boundary via wrap pad before bicubic upsample
        pad = 2
        padded = np.pad(grid, pad, mode="wrap")
        im = Image.fromarray(np.uint8(padded * 255.0), mode="L")
        up_w = int(round(w * (freq + 2 * pad) / freq))
        up_h = int(round(h * (freq + 2 * pad) / freq))
        up = np.asarray(im.resize((up_w, up_h), Image.Resampling.BICUBIC), dtype=np.float32) / 255.0
        ox = int(round(w * pad / freq))
        oy = int(round(h * pad / freq))
        layer = up[oy : oy + h, ox : ox + w]
        acc += layer * amp
        total_amp += amp
        amp *= 0.52
    acc /= max(total_amp, 1e-6)
    return (acc - acc.min()) / max(acc.max() - acc.min(), 1e-6)


def enforce_toroidal_seam_continuity(arr: np.ndarray, margin: int = 12) -> np.ndarray:
    """Smooths 1-pixel wrap boundary disparity so RepeatWrapping has zero visible seam."""
    out = arr.copy()
    # Horizontal left-right seam blend
    diff_lr = (out[:, 0:1] - out[:, -1:]) * 0.5
    for i in range(margin):
        w = (1.0 - i / margin) ** 2
        out[:, i : i + 1] -= diff_lr * w
        out[:, -(i + 1) : out.shape[1] - i] += diff_lr * w
    # Vertical top-bottom seam blend
    diff_tb = (out[0:1, :] - out[-1:, :]) * 0.5
    for i in range(margin):
        w = (1.0 - i / margin) ** 2
        out[i : i + 1, :] -= diff_tb * w
        out[-(i + 1) : out.shape[0] - i, :] += diff_tb * w
    return np.clip(out, 0.0, 1.0)


def save_pbr_set(
    name: str,
    albedo: np.ndarray,
    normal: np.ndarray,
    ao: np.ndarray,
    roughness: np.ndarray,
    metalness: np.ndarray,
    periodic: bool = True,
    q_albedo: int = 82,
    q_normal: int = 84,
    q_orm: int = 80,
) -> int:
    """Saves *_albedo.webp (RGB or RGBA), *_normal.webp, and *_orm.webp (R=AO, G=Rough, B=Metal)."""
    OUT_DIR.mkdir(parents=True, exist_ok=True)
    if periodic:
        if albedo.shape[-1] == 3:
            albedo = enforce_toroidal_seam_continuity(albedo)
        normal = enforce_toroidal_seam_continuity(normal)
        orm_raw = np.stack([ao, roughness, metalness], axis=-1)
        orm = enforce_toroidal_seam_continuity(orm_raw)
    else:
        orm = np.clip(np.stack([ao, roughness, metalness], axis=-1), 0.0, 1.0)

    alb_mode = "RGBA" if albedo.shape[-1] == 4 else "RGB"
    alb_img = Image.fromarray(np.uint8(np.clip(albedo, 0.0, 1.0) * 255.0), mode=alb_mode)
    nor_img = Image.fromarray(np.uint8(np.clip(normal, 0.0, 1.0) * 255.0), mode="RGB")
    orm_img = Image.fromarray(np.uint8(np.clip(orm, 0.0, 1.0) * 255.0), mode="RGB")

    p_alb = OUT_DIR / f"{name}_albedo.webp"
    p_nor = OUT_DIR / f"{name}_normal.webp"
    p_orm = OUT_DIR / f"{name}_orm.webp"

    alb_img.save(p_alb, "WEBP", quality=q_albedo, method=6)
    nor_img.save(p_nor, "WEBP", quality=q_normal, method=6)
    orm_img.save(p_orm, "WEBP", quality=q_orm, method=6)

    total = p_alb.stat().st_size + p_nor.stat().st_size + p_orm.stat().st_size
    print(f"  [PBR] {name:<26} -> {total / 1024:6.1f} KB")
    return total


def build_floor_checkered() -> int:
    """1. 20x20cm HK damp/grimy beige-taupe checkered wet-market floor tiles (dry base roughness 0.48-0.64)."""
    diff_a, nor_a, rough_a, ao_a = fetch_polyhaven_set("dirty_tiles")
    diff_b, nor_b, rough_b, ao_b = fetch_polyhaven_set("worn_tile_floor")

    # 8x8 tile grid matching Poly Haven dirty_tiles structure + HK warm stone/greige checkered variation
    rng = np.random.default_rng(10144)
    tiles = 8
    cell = SIZE // tiles
    hk_tones = np.array(
        [
            [0.64, 0.59, 0.51],
            [0.57, 0.52, 0.45],
            [0.49, 0.45, 0.39],
            [0.60, 0.55, 0.47],
            [0.52, 0.48, 0.42],
            [0.45, 0.41, 0.36],
        ],
        dtype=np.float32,
    )

    tint_map = np.zeros((SIZE, SIZE, 3), dtype=np.float32)
    grout_mask = np.zeros((SIZE, SIZE), dtype=np.float32)
    tile_rough_jitter = np.zeros((SIZE, SIZE), dtype=np.float32)

    for ty in range(tiles):
        for tx in range(tiles):
            y0, y1 = ty * cell, (ty + 1) * cell
            x0, x1 = tx * cell, (tx + 1) * cell
            tone = hk_tones[rng.integers(0, len(hk_tones))] * rng.uniform(0.93, 1.07)
            tint_map[y0:y1, x0:x1] = tone
            tile_rough_jitter[y0:y1, x0:x1] = rng.uniform(-0.05, 0.06)
            grout_mask[y0 : y0 + 3, x0:x1] = 1.0
            grout_mask[y1 - 3 : y1, x0:x1] = 1.0
            grout_mask[y0:y1, x0 : x0 + 3] = 1.0
            grout_mask[y0:y1, x1 - 3 : x1] = 1.0

    grout_mask = gaussian_filter(grout_mask, sigma=1.1, mode="wrap")
    grout_mask = np.clip(grout_mask * 1.35, 0.0, 1.0)

    # Extract luminance & dirt detail from real scanned dirty_tiles + worn_tile_floor
    lum_a = np.dot(diff_a, [0.299, 0.587, 0.114])
    lum_b = np.dot(diff_b, [0.299, 0.587, 0.114])
    detail = np.clip((lum_a / (np.mean(lum_a) + 1e-5)) * 0.65 + (lum_b / (np.mean(lum_b) + 1e-5)) * 0.35, 0.42, 1.32)

    albedo = tint_map * detail[..., None]
    # Dark grimy wet-market cement grout
    grout_col = np.array([0.19, 0.18, 0.16], dtype=np.float32)
    albedo = albedo * (1.0 - grout_mask[..., None] * 0.78) + grout_col * (grout_mask[..., None] * 0.78)

    grout_n = height_to_normal(1.0 - grout_mask, strength=3.2, periodic=True)
    normal = combine_normals(combine_normals(nor_a, nor_b, 0.45), grout_n, 0.85)

    # Base dry dirty tile roughness strictly 0.46 - 0.65 (grout ~0.82); WetFloorMaterial GLSL lowers puddles to 0.08-0.14!
    roughness = np.clip(0.47 + (rough_a - 0.5) * 0.28 + tile_rough_jitter + grout_mask * 0.28, 0.44, 0.86)
    ao = np.clip(ao_a * ao_b * (1.0 - grout_mask * 0.42), 0.18, 1.0)
    metal = np.full((SIZE, SIZE), 0.04, dtype=np.float32)
    return save_pbr_set("floor_checkered_1k", albedo, normal, ao, roughness, metal, periodic=True)


def build_floor_radial() -> int:
    """2. Zone 2 central concentric radial stone cobblestone medallion (RGBA feathered rim)."""
    diff_c, nor_c, rough_c, ao_c = fetch_polyhaven_set("patterned_cobblestone")
    diff_w, nor_w, _, ao_w = fetch_polyhaven_set("concrete_floor_worn_001")

    yy, xx = np.mgrid[0:SIZE, 0:SIZE].astype(np.float32)
    cx, cy = SIZE * 0.5, SIZE * 0.5
    dx, dy = xx - cx, yy - cy
    r = np.sqrt(dx * dx + dy * dy)
    theta = np.arctan2(dy, dx) + math.pi  # 0..2pi

    max_r = SIZE * 0.485
    rings = 12
    ring_w = max_r / rings
    ring_idx = np.floor(r / ring_w)
    r_in_ring = (r % ring_w) / ring_w

    stone_height = np.zeros((SIZE, SIZE), dtype=np.float32)
    stone_tint = np.full((SIZE, SIZE, 3), [0.54, 0.51, 0.45], dtype=np.float32)
    rng = np.random.default_rng(20260)

    for k in range(rings):
        mask_ring = ring_idx == k
        circum = max(12, int(round(2 * math.pi * ((k + 0.5) * ring_w) / 34.0)))
        ang_step = (2 * math.pi) / circum
        s_idx = np.floor(((theta + (k % 2) * ang_step * 0.5) % (2 * math.pi)) / ang_step).astype(np.int32)
        a_local = (((theta + (k % 2) * ang_step * 0.5) % (2 * math.pi)) % ang_step) / ang_step

        # Soft bevel around each radial cobble
        edge_r = np.minimum(r_in_ring, 1.0 - r_in_ring) * ring_w
        edge_a = np.minimum(a_local, 1.0 - a_local) * ((k + 0.5) * ring_w * ang_step)
        edge_px = np.minimum(edge_r, edge_a)
        bevel = np.clip((edge_px - 2.2) / 3.5, 0.0, 1.0)
        stone_height[mask_ring] = bevel[mask_ring]

        tones = rng.uniform(0.86, 1.12, size=(circum, 1))
        base_cols = np.array([0.56, 0.53, 0.47], dtype=np.float32) * tones
        stone_tint[mask_ring] = base_cols[s_idx[mask_ring] % circum]

    lum_stone = np.dot(diff_c, [0.299, 0.587, 0.114]) * 0.55 + np.dot(diff_w, [0.299, 0.587, 0.114]) * 0.45
    detail = np.clip(lum_stone / (np.mean(lum_stone) + 1e-5), 0.55, 1.30)

    grout_col = np.array([0.20, 0.19, 0.17], dtype=np.float32)
    rgb = stone_tint * detail[..., None] * stone_height[..., None] + grout_col * (1.0 - stone_height[..., None])

    # Circular alpha mask with soft stone-ring outer feather
    alpha = np.clip((max_r - r) / 10.0, 0.0, 1.0)
    albedo = np.concatenate([rgb, alpha[..., None]], axis=-1)

    rad_n = height_to_normal(gaussian_filter(stone_height, sigma=0.9), strength=3.8, periodic=False)
    normal = combine_normals(combine_normals(nor_w, nor_c, 0.4), rad_n, 1.0)
    roughness = np.clip(0.42 + (1.0 - stone_height) * 0.36 + (rough_c - 0.5) * 0.2, 0.36, 0.85)
    ao = np.clip(ao_c * ao_w * (0.42 + 0.58 * stone_height), 0.20, 1.0)
    metal = np.full((SIZE, SIZE), 0.05, dtype=np.float32)
    return save_pbr_set("floor_radial_1k", albedo, normal, ao, roughness, metal, periodic=False)


def build_wall_mosaic() -> int:
    """3. Real scanned 2.5cm HK wet-market mosaic pillars with DESATURATED aged midnight terracotta/ochre tones."""
    diff_m, nor_m, rough_m, ao_m = fetch_polyhaven_set("rounded_square_tiled_wall")
    diff_g, _, _, ao_g = fetch_polyhaven_set("dirty_concrete")

    # Poly Haven rounded_square_tiled_wall has ~32x32 mosaic grid; overlay muted HK aged mosaic variation
    rng = np.random.default_rng(44991)
    cells = 32
    cw = SIZE // cells
    # Heavily desaturated midnight HK wet-market mosaic palette (no toy saturated primary colors!)
    muted_hk_mosaic = np.array(
        [
            [0.58, 0.53, 0.46],  # dirty cream
            [0.55, 0.44, 0.30],  # muted aged mustard
            [0.49, 0.32, 0.25],  # desaturated terracotta
            [0.43, 0.26, 0.21],  # weathered brick brown-red
            [0.51, 0.46, 0.39],  # warm greige
            [0.37, 0.29, 0.24],  # dark umber tile
        ],
        dtype=np.float32,
    )
    cell_tint = np.zeros((SIZE, SIZE, 3), dtype=np.float32)
    for cy in range(cells):
        for cx in range(cells):
            cell_tint[cy * cw : (cy + 1) * cw, cx * cw : (cx + 1) * cw] = muted_hk_mosaic[
                rng.integers(0, len(muted_hk_mosaic))
            ] * rng.uniform(0.92, 1.08)
    cell_tint = gaussian_filter(cell_tint, sigma=(0.8, 0.8, 0), mode="wrap")

    lum_m = np.dot(diff_m, [0.299, 0.587, 0.114])
    lum_g = np.dot(diff_g, [0.299, 0.587, 0.114])
    grime = np.clip(0.74 + 0.36 * (lum_g - np.mean(lum_g)), 0.52, 1.08)

    # Preserve dark grout from AO & scan luminance
    albedo = cell_tint * np.clip(lum_m / (np.mean(lum_m) + 1e-5), 0.35, 1.22)[..., None] * grime[..., None]
    roughness = np.clip(0.34 + rough_m * 0.38 + (1.0 - grime) * 0.22, 0.28, 0.82)
    ao = np.clip(ao_m * (0.75 + 0.25 * ao_g), 0.18, 1.0)
    metal = np.full((SIZE, SIZE), 0.04, dtype=np.float32)
    return save_pbr_set("wall_mosaic_1k", albedo, nor_m, ao, roughness, metal, periodic=True)


def build_wall_retro_relief() -> int:
    """4. Zone 1 iconic 3D pressed geometric grey-white ceramic relief pillar tiles (matching Target 01)."""
    diff_c, nor_c, rough_c, ao_c = fetch_polyhaven_set("concrete_floor_worn_001")
    grid = 4
    cell = SIZE // grid
    height = np.zeros((SIZE, SIZE), dtype=np.float32)
    pattern_dark = np.zeros((SIZE, SIZE), dtype=np.float32)

    for gy in range(grid):
        for gx in range(grid):
            y0, x0 = gy * cell, gx * cell
            yy, xx = np.mgrid[0:cell, 0:cell].astype(np.float32)
            ny = (yy / cell) * 2.0 - 1.0
            nx = (xx / cell) * 2.0 - 1.0
            # Grout border
            border = np.clip((np.minimum(1.0 - np.abs(nx), 1.0 - np.abs(ny)) - 0.035) / 0.04, 0.0, 1.0)
            variant = (gx + gy) % 2
            if variant == 0:
                # Faceted 4-quadrant architectural pyramid relief (as in Target Render 01!)
                facet = 1.0 - np.maximum(np.abs(nx), np.abs(ny)) * 0.65
                inner_frame = np.abs(np.maximum(np.abs(nx), np.abs(ny)) - 0.58) < 0.045
            else:
                # Pressed concentric diamond & recessed coffer relief
                diamond = 1.0 - (np.abs(nx) + np.abs(ny)) * 0.48
                facet = np.clip(diamond, 0.25, 1.0)
                inner_frame = (np.abs((np.abs(nx) + np.abs(ny)) - 0.78) < 0.05) | (
                    np.maximum(np.abs(nx), np.abs(ny)) < 0.14
                )

            h_tile = border * (0.35 + 0.65 * facet - inner_frame.astype(np.float32) * 0.16)
            height[y0 : y0 + cell, x0 : x0 + cell] = h_tile
            pattern_dark[y0 : y0 + cell, x0 : x0 + cell] = (
                (1.0 - border) * 0.55 + inner_frame.astype(np.float32) * 0.28
            )

    height_s = gaussian_filter(height, sigma=1.4, mode="wrap")
    lum_c = np.dot(diff_c, [0.299, 0.587, 0.114])
    ceramic_detail = np.clip(lum_c / (np.mean(lum_c) + 1e-5), 0.72, 1.18)

    base_stone = np.array([0.68, 0.65, 0.59], dtype=np.float32)
    grout_stone = np.array([0.23, 0.22, 0.20], dtype=np.float32)
    p_mask = np.clip(gaussian_filter(pattern_dark, sigma=1.0, mode="wrap"), 0.0, 1.0)
    albedo = (base_stone * (1.0 - p_mask[..., None]) + grout_stone * p_mask[..., None]) * ceramic_detail[..., None]

    relief_n = height_to_normal(height_s, strength=5.2, periodic=True)
    normal = combine_normals(nor_c, relief_n, 1.0)
    roughness = np.clip(0.44 + (rough_c - 0.5) * 0.25 + p_mask * 0.28, 0.38, 0.84)
    ao = np.clip(ao_c * (0.45 + 0.55 * height_s), 0.22, 1.0)
    metal = np.full((SIZE, SIZE), 0.04, dtype=np.float32)
    return save_pbr_set("wall_retro_relief_1k", albedo, normal, ao, roughness, metal, periodic=True)


def build_wall_subway_grime() -> int:
    """5. Oil-stained white ceramic stall interior & kitchen tiles (rotated real glazed tile scan + rust/grease)."""
    diff_t, nor_t, rough_t, ao_t = fetch_polyhaven_set("long_white_tiles")
    diff_r, _, _, _ = fetch_polyhaven_set("rust_coarse_01")
    diff_d, _, _, ao_d = fetch_polyhaven_set("dirty_concrete")

    # Rotate 90 deg for classic horizontal Hong Kong wet-market stall wall tiles
    diff_h = np.rot90(diff_t)
    # Rotate tangent normal 90 deg CCW: (nx, ny) -> (-ny, nx)
    n_raw = np.rot90(nor_t) * 2.0 - 1.0
    nor_h = np.stack([-n_raw[..., 1], n_raw[..., 0], n_raw[..., 2]], axis=-1) * 0.5 + 0.5
    rough_h = np.rot90(rough_t)
    ao_h = np.rot90(ao_t)

    # Add realistic grease & rust streaks along lower/grout areas (matching Target 03, 04, 08)
    fbm = make_periodic_fbm((SIZE, SIZE), seed=3041, octaves=5)
    stain_mask = np.clip((fbm - 0.54) * 2.2 + (1.0 - ao_h) * 0.45, 0.0, 0.72)
    grease_col = diff_r * np.array([0.75, 0.62, 0.45], dtype=np.float32)
    albedo = (diff_h * 0.84) * (1.0 - stain_mask[..., None] * 0.62) + grease_col * (stain_mask[..., None] * 0.62)
    albedo *= np.clip(0.75 + 0.35 * np.dot(diff_d, [0.3, 0.6, 0.1]), 0.62, 1.05)[..., None]

    roughness = np.clip(0.22 + rough_h * 0.32 + stain_mask * 0.25, 0.20, 0.78)
    ao = np.clip(ao_h * (0.78 + 0.22 * ao_d), 0.20, 1.0)
    metal = np.full((SIZE, SIZE), 0.04, dtype=np.float32)
    return save_pbr_set("wall_subway_grime_1k", albedo, nor_h, ao, roughness, metal, periodic=True)


def build_ceiling_concrete() -> int:
    """6. Water-stained dark raw concrete ceiling soffit (100% replaces MS Paint dead fish ceiling!)."""
    diff_c, nor_c, rough_c, ao_c = fetch_polyhaven_set("dirty_concrete")
    seep = make_periodic_fbm((SIZE, SIZE), seed=9912, octaves=5)
    leak_mask = np.clip((seep - 0.52) * 2.5, 0.0, 1.0)

    # Deep grey-charcoal damp Hong Kong indoor market concrete ceiling
    lum = np.dot(diff_c, [0.299, 0.587, 0.114])
    base = np.stack([lum * 0.40, lum * 0.42, lum * 0.44], axis=-1)
    albedo = base * (1.0 - leak_mask[..., None] * 0.48)
    roughness = np.clip(0.82 - leak_mask * 0.26 + (rough_c - 0.5) * 0.18, 0.48, 0.94)
    ao = np.clip(ao_c * (1.0 - leak_mask * 0.22), 0.22, 1.0)
    metal = np.full((SIZE, SIZE), 0.06, dtype=np.float32)
    return save_pbr_set("ceiling_concrete_1k", albedo, nor_c, ao, roughness, metal, periodic=True)


def build_metal_shutter() -> int:
    """7. Oxidized galvanized/aluminum roller shutter slats with subtle bottom rust & grease patina."""
    diff_s, nor_s, rough_s, ao_s = fetch_polyhaven_set("painted_metal_shutter")
    diff_r, nor_r, rough_r, _ = fetch_polyhaven_set("rusted_shutter")

    patina = np.clip((make_periodic_fbm((SIZE, SIZE), seed=7721, octaves=4) - 0.58) * 2.1, 0.0, 0.55)
    albedo = (diff_s * 0.72) * (1.0 - patina[..., None]) + (diff_r * 0.65) * patina[..., None]
    normal = combine_normals(nor_s, nor_r, 0.25)
    roughness = np.clip(0.38 + rough_s * 0.25 + patina * 0.22, 0.32, 0.78)
    ao = np.clip(ao_s, 0.20, 1.0)
    metal = np.clip(0.72 - patina * 0.35, 0.25, 0.78).astype(np.float32)
    return save_pbr_set("metal_shutter_1k", albedo, normal, ao, roughness, metal, periodic=True)


def build_metal_corrugated() -> int:
    """8. 2x2 4-color aged vertical corrugated steel fascia atlas built from real scanned box_profile_metal_sheet."""
    diff_m, nor_m, rough_m, ao_m = fetch_polyhaven_set("box_profile_metal_sheet")
    diff_r, _, _, _ = fetch_polyhaven_set("rust_coarse_01")

    half = SIZE // 2
    sub_lum = np.asarray(
        Image.fromarray(np.uint8(np.dot(diff_m, [0.3, 0.59, 0.11]) * 255)).resize((half, half), Image.Resampling.LANCZOS),
        dtype=np.float32,
    ) / 255.0
    sub_lum = np.clip(sub_lum / (np.mean(sub_lum) + 1e-5), 0.48, 1.32)

    def resize_ch(arr: np.ndarray) -> np.ndarray:
        mode = "RGB" if arr.ndim == 3 else "L"
        im = Image.fromarray(np.uint8(np.clip(arr, 0, 1) * 255), mode=mode).resize((half, half), Image.Resampling.LANCZOS)
        return np.asarray(im, dtype=np.float32) / 255.0

    sub_nor = resize_ch(nor_m)
    sub_rough = resize_ch(rough_m)
    sub_ao = resize_ch(ao_m)
    sub_rust = resize_ch(diff_r)

    # Muted aged midnight HK market corrugated paint colors: (0,0) Brick Red, (1,0) Forest Green, (0,1) Burnt Ochre, (1,1) Deep Navy
    quads = [
        (0, 0, np.array([0.42, 0.11, 0.08], dtype=np.float32)),
        (1, 0, np.array([0.19, 0.31, 0.11], dtype=np.float32)),
        (0, 1, np.array([0.52, 0.25, 0.10], dtype=np.float32)),
        (1, 1, np.array([0.10, 0.17, 0.31], dtype=np.float32)),
    ]

    albedo = np.zeros((SIZE, SIZE, 3), dtype=np.float32)
    normal = np.zeros((SIZE, SIZE, 3), dtype=np.float32)
    rough = np.zeros((SIZE, SIZE), dtype=np.float32)
    ao = np.zeros((SIZE, SIZE), dtype=np.float32)
    metal = np.full((SIZE, SIZE), 0.52, dtype=np.float32)

    yy = np.linspace(0.0, 1.0, half, dtype=np.float32)[:, None]
    edge_soot = 1.0 - 0.38 * (np.exp(-yy * 9.0) + np.exp(-(1.0 - yy) * 9.0))
    rust_chip = np.clip((np.dot(sub_rust, [0.5, 0.3, 0.2]) - 0.42) * 1.6, 0.0, 0.38)

    for col, row, base_c in quads:
        x0, y0 = col * half, row * half
        painted = base_c * sub_lum[..., None] * edge_soot[..., None]
        painted = painted * (1.0 - rust_chip[..., None]) + (sub_rust * 0.55) * rust_chip[..., None]
        albedo[y0 : y0 + half, x0 : x0 + half] = painted
        normal[y0 : y0 + half, x0 : x0 + half] = sub_nor
        rough[y0 : y0 + half, x0 : x0 + half] = np.clip(0.42 + sub_rough * 0.28 + rust_chip * 0.25, 0.34, 0.85)
        ao[y0 : y0 + half, x0 : x0 + half] = sub_ao

    return save_pbr_set("metal_corrugated_1k", albedo, normal, ao, rough, metal, periodic=False)


def build_metal_stainless_and_perforated() -> int:
    """9 & 10. Brushed wet-market 304 stainless steel + perforated draining fish counter steel."""
    diff_m, nor_m, rough_m, ao_m = fetch_polyhaven_set("metal_plate_02")

    # Directional brushed 304 stainless grain (horizontal micro-brush + real plate wear)
    rng = np.random.default_rng(304304)
    streaks = gaussian_filter(rng.random((SIZE, SIZE), dtype=np.float32), sigma=(0.7, 16.0), mode="wrap")
    streaks = (streaks - streaks.mean()) / (streaks.std() + 1e-6)

    lum = np.dot(diff_m, [0.299, 0.587, 0.114])
    wear = np.clip(lum / (np.mean(lum) + 1e-5), 0.68, 1.22)
    steel_col = np.array([0.66, 0.69, 0.72], dtype=np.float32)
    albedo = np.clip(steel_col * wear[..., None] + streaks[..., None] * 0.035, 0.25, 0.92)

    brush_n = height_to_normal(streaks * 0.12, strength=1.2, periodic=True)
    normal = combine_normals(nor_m, brush_n, 0.7)
    roughness = np.clip(0.24 + (rough_m - 0.5) * 0.24 + np.abs(streaks) * 0.03, 0.18, 0.52)
    ao = np.clip(ao_m, 0.35, 1.0)
    metal = np.full((SIZE, SIZE), 0.86, dtype=np.float32)
    b1 = save_pbr_set("metal_stainless_1k", albedo, normal, ao, roughness, metal, periodic=True)

    # 10. Perforated circular-hole draining stainless fish counter plate (Ref-Fish-02!)
    holes = 32
    step = SIZE / holes
    yy, xx = np.mgrid[0:SIZE, 0:SIZE].astype(np.float32)
    lx = (xx % step) - step * 0.5
    ly = (yy % step) - step * 0.5
    dist = np.sqrt(lx * lx + ly * ly)
    hole_r = step * 0.22
    hole_core = np.clip((hole_r - dist) / 1.5, 0.0, 1.0)
    rim_ring = np.exp(-((dist - hole_r - 1.2) ** 2) / 3.0) * 0.45

    perf_albedo = albedo * (1.0 - hole_core[..., None] * 0.88)
    perf_h = rim_ring - hole_core * 1.2
    perf_n = combine_normals(normal, height_to_normal(perf_h, strength=4.2, periodic=True), 1.0)
    # Wet melting-ice surface sheen on perforated fish table!
    perf_rough = np.clip(roughness * 0.68 + hole_core * 0.55, 0.13, 0.85)
    perf_ao = np.clip(ao * (1.0 - hole_core * 0.86), 0.08, 1.0)
    perf_metal = metal * (1.0 - hole_core * 0.8)
    b2 = save_pbr_set("metal_perforated_fish_1k", perf_albedo, perf_n, perf_ao, perf_rough, perf_metal, periodic=True)
    return b1 + b2


def build_wood_sets() -> int:
    """11 & 12. Knife-scored butcher block + oak walk-in freezer wood, and Zone 3 carved dark-crimson Chinese fretwork."""
    diff_b, nor_b, rough_b, ao_b = fetch_polyhaven_set("wood_table_worn")
    diff_k, nor_k, rough_k, ao_k = fetch_polyhaven_set("kitchen_wood")

    # Top half: worn dark end-grain butcher block scored with criss-cross cleaver chop marks
    half = SIZE // 2
    im_cuts = Image.new("L", (SIZE, half), 128)
    draw = ImageDraw.Draw(im_cuts)
    rng = np.random.default_rng(580144)
    for _ in range(190):
        cx = rng.uniform(40, SIZE - 40)
        cy = rng.uniform(30, half - 30)
        ang = rng.uniform(-0.65, 0.65)
        ln = rng.uniform(28, 130)
        dx, dy = math.cos(ang) * ln, math.sin(ang) * ln
        draw.line([(cx - dx, cy - dy), (cx + dx, cy + dy)], fill=int(rng.integers(25, 85)), width=int(rng.integers(1, 4)))
    cuts_h = (np.asarray(im_cuts.filter(ImageFilter.GaussianBlur(0.8)), dtype=np.float32) / 255.0 - 0.5) * 2.0

    albedo = np.zeros((SIZE, SIZE, 3), dtype=np.float32)
    normal = np.zeros((SIZE, SIZE, 3), dtype=np.float32)
    rough = np.zeros((SIZE, SIZE), dtype=np.float32)
    ao = np.zeros((SIZE, SIZE), dtype=np.float32)

    # Top half (v = 0.5..1.0 -> rows 0..half): scored dark butcher wood
    chop_dark = np.clip(1.0 + cuts_h * 0.45, 0.52, 1.05)
    albedo[0:half] = diff_b[0:half] * np.array([0.78, 0.66, 0.58], dtype=np.float32) * chop_dark[..., None]
    normal[0:half] = combine_normals(nor_b[0:half], height_to_normal(cuts_h, strength=3.5, periodic=False), 0.95)
    rough[0:half] = np.clip(0.32 + rough_b[0:half] * 0.26 - cuts_h * 0.12, 0.22, 0.68)
    ao[0:half] = np.clip(ao_b[0:half] * chop_dark, 0.20, 1.0)

    # Bottom half (v = 0.0..0.5 -> rows half..SIZE): weathered light-oak walk-in freezer door planks (Ming Fu)
    frost_grime = make_periodic_fbm((half, SIZE), seed=6612, octaves=4)
    albedo[half:SIZE] = diff_k[0:half] * np.array([0.82, 0.72, 0.60], dtype=np.float32) * (0.76 + 0.28 * frost_grime[..., None])
    normal[half:SIZE] = nor_k[0:half]
    rough[half:SIZE] = np.clip(0.42 + rough_k[0:half] * 0.28, 0.34, 0.76)
    ao[half:SIZE] = ao_k[0:half]

    metal = np.full((SIZE, SIZE), 0.04, dtype=np.float32)
    b1 = save_pbr_set("wood_butcher_oak_1k", albedo, normal, ao, rough, metal, periodic=False)

    # 12. Zone 3 Roast-Meat Showcase Carved Dark-Crimson Chinese Fretwork Wood (real scanned dark_paneled_wood!)
    diff_p, nor_p, rough_p, ao_p = fetch_polyhaven_set("dark_paneled_wood")
    lum_p = np.dot(diff_p, [0.299, 0.587, 0.114])
    fret_wear = make_periodic_fbm((SIZE, SIZE), seed=9102, octaves=4)
    crimson_lacquer = np.array([0.42, 0.11, 0.09], dtype=np.float32)
    worn_edge = np.array([0.56, 0.26, 0.19], dtype=np.float32)
    wear_m = np.clip((fret_wear - 0.62) * 2.4, 0.0, 0.55)
    red_alb = (crimson_lacquer * (1.0 - wear_m[..., None]) + worn_edge * wear_m[..., None]) * np.clip(
        lum_p / (np.mean(lum_p) + 1e-5), 0.38, 1.45
    )[..., None]
    red_rough = np.clip(0.28 + rough_p * 0.32 + wear_m * 0.22, 0.24, 0.74)
    b2 = save_pbr_set("wood_red_fretwork_1k", red_alb, nor_p, ao_p, red_rough, metal, periodic=True)
    return b1 + b2


def build_props_wire_acrylic() -> int:
    """13. 2x2 Utility PBR Atlas (RGBA):
    (0,0) Alpha-tested galvanized wire-mesh grid (replaces wireframe:true!)
    (1,0) Frosted/fluted obscure glass (Management Office & cage lamp diffuser)
    (0,1) Weathered backlit acrylic lightbox substrate (under shop signage)
    (1,1) Slotted stainless-steel floor drainage grate
    """
    diff_m, nor_m, rough_m, _ = fetch_polyhaven_set("metal_plate_02")
    half = SIZE // 2
    albedo = np.zeros((SIZE, SIZE, 4), dtype=np.float32)
    normal = np.full((SIZE, SIZE, 3), [0.5, 0.5, 1.0], dtype=np.float32)
    rough = np.full((SIZE, SIZE), 0.4, dtype=np.float32)
    ao = np.ones((SIZE, SIZE), dtype=np.float32)
    metal = np.zeros((SIZE, SIZE), dtype=np.float32)

    # (0,0) Top-Left: Alpha-tested galvanized welded wire-mesh grid (16x16 wires)
    yy, xx = np.mgrid[0:half, 0:half].astype(np.float32)
    pitch = half / 16.0
    dx = np.abs((xx % pitch) - pitch * 0.5)
    dy = np.abs((yy % pitch) - pitch * 0.5)
    wire_r = 2.35
    wx = np.clip(1.0 - (dx / wire_r) ** 2, 0.0, 1.0)
    wy = np.clip(1.0 - (dy / wire_r) ** 2, 0.0, 1.0)
    w_height = np.sqrt(np.maximum(wx, wy))
    w_alpha = (w_height > 0.18).astype(np.float32)
    steel_sub = diff_m[:half, :half]
    albedo[0:half, 0:half, :3] = (0.52 + 0.30 * w_height[..., None]) * np.clip(steel_sub + 0.35, 0.5, 1.1)
    albedo[0:half, 0:half, 3] = w_alpha
    normal[0:half, 0:half] = height_to_normal(w_height, strength=3.4, periodic=True)
    rough[0:half, 0:half] = 0.32
    ao[0:half, 0:half] = np.clip(0.55 + 0.45 * w_height, 0.3, 1.0)
    metal[0:half, 0:half] = 0.82

    # (1,0) Top-Right: Frosted vertical-fluted obscure glass (Management Office OFFICE window)
    flute = 0.5 + 0.5 * np.sin(xx * (2.0 * math.pi / 14.0))
    frost_noise = make_periodic_fbm((half, half), seed=8810, octaves=4)
    albedo[0:half, half:SIZE, :3] = np.array([0.74, 0.78, 0.77], dtype=np.float32) * (0.85 + 0.15 * frost_noise[..., None])
    albedo[0:half, half:SIZE, 3] = 0.88
    normal[0:half, half:SIZE] = height_to_normal(flute * 0.45 + frost_noise * 0.18, strength=2.4, periodic=False)
    rough[0:half, half:SIZE] = np.clip(0.38 + frost_noise * 0.24, 0.32, 0.68)
    metal[0:half, half:SIZE] = 0.05

    # (0,1) Bottom-Left: Weathered acrylic lightbox & fluorescent tube uneven backing
    ny = yy / half
    nx = xx / half
    tube_glow = 0.72 + 0.28 * np.sin(ny * math.pi) * (0.82 + 0.18 * np.sin(ny * math.pi * 3.0))
    frame_vignette = np.clip(np.minimum(np.minimum(nx, 1.0 - nx), np.minimum(ny, 1.0 - ny)) * 14.0, 0.38, 1.0)
    acrylic_dirt = make_periodic_fbm((half, half), seed=1998, octaves=4)
    albedo[half:SIZE, 0:half, :3] = (tube_glow * frame_vignette * (0.84 + 0.20 * acrylic_dirt))[..., None]
    albedo[half:SIZE, 0:half, 3] = 1.0
    rough[half:SIZE, 0:half] = np.clip(0.24 + (1.0 - acrylic_dirt) * 0.22, 0.18, 0.52)
    ao[half:SIZE, 0:half] = frame_vignette

    # (1,1) Bottom-Right: Recessed stainless-steel slotted floor drainage grate
    slot_x = ((xx % 24.0) > 7.0) & ((xx % 24.0) < 19.0) & (yy > 44.0) & (yy < half - 44.0)
    cross_bar = np.abs(yy - half * 0.5) < 14.0
    is_slot = (slot_x & (~cross_bar)).astype(np.float32)
    is_slot_s = gaussian_filter(is_slot, sigma=1.0)
    grate_rgb = (diff_m[:half, :half] * 0.55 + 0.28) * (1.0 - is_slot_s[..., None] * 0.90)
    albedo[half:SIZE, half:SIZE, :3] = grate_rgb
    albedo[half:SIZE, half:SIZE, 3] = 1.0
    normal[half:SIZE, half:SIZE] = combine_normals(
        nor_m[:half, :half], height_to_normal(1.0 - is_slot_s, strength=4.8, periodic=False), 1.0
    )
    rough[half:SIZE, half:SIZE] = np.clip(0.24 + rough_m[:half, :half] * 0.22 + is_slot_s * 0.52, 0.20, 0.88)
    ao[half:SIZE, half:SIZE] = np.clip(1.0 - is_slot_s * 0.88, 0.08, 1.0)
    metal[half:SIZE, half:SIZE] = 0.85 * (1.0 - is_slot_s * 0.85)

    return save_pbr_set("props_wire_acrylic_1k", albedo, normal, ao, rough, metal, periodic=False)


def _extract_nano_banana_cutout(
    src_img: Image.Image,
    crop_box: Tuple[int, int, int, int],
    polygon_norm: list,
    target_size: Tuple[int, int],
    mode: str = "warm",
) -> np.ndarray:
    """Extracts a tight, background-free RGBA cutout from our synthetic gemini-nano-banana-3 roast render."""
    w, h = target_size
    sub = src_img.crop(crop_box).resize((w, h), Image.Resampling.LANCZOS)
    rgb = np.asarray(sub, dtype=np.float32) / 255.0

    mask_im = Image.new("L", (w, h), 0)
    pts = [(p[0] * w, p[1] * h) for p in polygon_norm]
    ImageDraw.Draw(mask_im).polygon(pts, fill=255)
    poly_m = np.asarray(mask_im.filter(ImageFilter.GaussianBlur(1.8)), dtype=np.float32) / 255.0

    # Background foggy wall/tile behind glass has low saturation & warm-neutral grey ~(0.52, 0.47, 0.40)
    bg_ref = np.array([0.53, 0.48, 0.41], dtype=np.float32)
    bg_dist = np.linalg.norm(rgb - bg_ref, axis=-1)
    max_c = np.max(rgb, axis=-1)
    min_c = np.min(rgb, axis=-1)
    sat = (max_c - min_c) / (max_c + 1e-4)

    if mode == "belly":
        # Crispy pork belly has golden-brown crust + bright white/grey-pink layered fat, reject flat mid-tan wall
        not_wall = np.clip((bg_dist - 0.085) * 8.5 + (sat - 0.22) * 3.5, 0.0, 1.0)
        alpha = poly_m * np.clip(0.25 + 0.95 * not_wall, 0.0, 1.0)
    elif mode == "sausage":
        # Dark crimson-brown sausages: high red-to-green ratio & darker than beige tile wall
        dark_red = np.clip((0.46 - rgb[..., 1]) * 5.5 + (sat - 0.18) * 4.0, 0.0, 1.0)
        alpha = poly_m * dark_red
    else:
        fg = np.clip((sat - 0.19) * 5.0 + (bg_dist - 0.11) * 5.5, 0.0, 1.0)
        core = gaussian_filter((poly_m > 0.86).astype(np.float32), sigma=2.0)
        alpha = np.maximum(core * 0.92, poly_m * fg * 1.25)

    alpha = gaussian_filter(np.where(poly_m < 0.12, 0.0, alpha), sigma=0.85)
    alpha = np.clip((alpha - 0.26) / 0.56, 0.0, 1.0)
    return np.concatenate([rgb, alpha[..., None]], axis=-1)


def _organic_volume_normal_from_alpha(rgba: np.ndarray, micro_grain: np.ndarray) -> np.ndarray:
    """Builds plump 3D rounded organic surface normals + glistening micro-bumps from silhouette distance field."""
    alpha = rgba[..., 3]
    inside = alpha > 0.2
    dist = distance_transform_edt(inside).astype(np.float32)
    if dist.max() > 1e-4:
        dist = dist / dist.max()
    plump = np.sqrt(np.clip(1.0 - (1.0 - dist) ** 2, 0.0, 1.0))
    lum = np.dot(rgba[..., :3], [0.35, 0.45, 0.20])
    h = plump * 0.68 + lum * 0.20 + micro_grain * 0.12
    n = height_to_normal(gaussian_filter(h, sigma=0.95), strength=4.8, periodic=False)
    neutral = np.array([0.5, 0.5, 1.0], dtype=np.float32)
    return n * inside[..., None] + neutral * (~inside)[..., None]


def _shade_organic_3d(
    rgb: np.ndarray,
    alpha: np.ndarray,
    micro_h: np.ndarray,
    wet_glint: float = 0.28,
) -> np.ndarray:
    """Applies realistic 3D volumetric form shading, cavity darkening, and wet serum specular catchlights."""
    inside = alpha > 0.18
    dist = distance_transform_edt(inside).astype(np.float32)
    if dist.max() > 1e-4:
        dist /= dist.max()
    dome = np.sqrt(np.clip(1.0 - (1.0 - dist) ** 2, 0.0, 1.0))
    surf_h = gaussian_filter(dome * 0.72 + micro_h * 0.28, sigma=0.9)
    n = height_to_normal(surf_h, strength=5.0, periodic=False) * 2.0 - 1.0

    # Key light from upper-front-left (overhead stall lamp) + soft rim bounce
    l_dir = np.array([-0.32, 0.58, 0.75], dtype=np.float32)
    l_dir /= np.linalg.norm(l_dir)
    v_dir = np.array([0.0, 0.08, 0.99], dtype=np.float32)
    h_vec = l_dir + v_dir
    h_vec /= np.linalg.norm(h_vec)

    ndotl = np.clip(np.sum(n * l_dir, axis=-1), 0.0, 1.0)
    ndoth = np.clip(np.sum(n * h_vec, axis=-1), 0.0, 1.0)
    rim = np.clip(1.0 - n[..., 2], 0.0, 1.0) ** 2.2

    diffuse_form = 0.42 + 0.74 * ndotl
    spec = (ndoth ** 42.0) * wet_glint + (ndoth ** 11.0) * (wet_glint * 0.24)
    shaded = rgb * diffuse_form[..., None] + spec[..., None] * np.array([1.0, 0.94, 0.95], dtype=np.float32)
    shaded += rim[..., None] * rgb * 0.22
    return np.clip(shaded, 0.0, 1.0)


def _synthesize_photoreal_meat_or_fish_slot(
    kind: str,
    w: int,
    h: int,
    concrete_scan: np.ndarray,
    rust_scan: np.ndarray,
    photo_meat_patch: np.ndarray,
) -> Tuple[np.ndarray, np.ndarray]:
    """Synthesizes gritty, photographic-grade wet-market meat & seafood cutouts using domain-warped organic
    boundaries (zero straight polygon edges), real high-frequency photogrammetry detail, and 3D wet serum shading."""
    yy, xx = np.mgrid[0:h, 0:w].astype(np.float32)
    nx = xx / w
    ny = yy / h

    def res_scan(arr: np.ndarray) -> np.ndarray:
        im = Image.fromarray(np.uint8(np.clip(arr, 0, 1) * 255)).resize((w, h), Image.Resampling.LANCZOS)
        return np.asarray(im, dtype=np.float32) / 255.0

    sc_conc = np.dot(res_scan(concrete_scan), [0.3, 0.59, 0.11])
    sc_rust = res_scan(rust_scan)
    sc_rust_g = np.dot(sc_rust, [0.45, 0.35, 0.20])
    sc_photo = np.dot(res_scan(photo_meat_patch), [0.45, 0.35, 0.20])
    sc_photo = np.clip((sc_photo - sc_photo.mean()) / (sc_photo.std() + 1e-5) * 0.24 + 0.5, 0.1, 0.95)

    fbm1 = make_periodic_fbm((h, w), seed=(abs(hash(kind)) + 17) & 0xFFFF, octaves=5)
    fbm2 = make_periodic_fbm((h, w), seed=(abs(hash(kind)) // 13 + 91) & 0xFFFF, octaves=5)
    # Ragged organic tissue warp so NO silhouette edge ever looks like a straight vector line!
    wx = nx + (fbm1 - 0.5) * 0.075 + (sc_conc - 0.5) * 0.035
    wy = ny + (fbm2 - 0.5) * 0.065 + (sc_rust_g - 0.5) * 0.03

    if kind == "raw_pork_ribs":
        # Teardrop/rack organic silhouette of hanging raw pork spare-ribs + ragged intercostal meat tips
        half_w = 0.10 + 0.24 * np.sin(np.clip((wy - 0.03) / 0.92, 0.0, 1.0) ** 0.72 * math.pi)
        rib_scallop = 0.024 * np.sin(wy * 38.0) * (wy > 0.2)
        sdf = (half_w + rib_scallop) - np.abs(wx - 0.50 + 0.03 * np.sin(wy * 4.5))
        in_y = np.minimum(wy - 0.04, 0.94 - wy)
        alpha = np.clip(np.minimum(sdf, in_y) * 24.0, 0.0, 1.0)

        # Diagonal curved spare-rib bones + rich fibrous marbled raw pork muscle
        rib_coord = wy * 6.4 + 0.42 * (wx - 0.5) ** 2 + (fbm1 - 0.5) * 0.18
        rib_bone = np.exp(-(((rib_coord % 1.0) - 0.5) ** 2) / 0.018) * np.clip(1.3 - np.abs(wx - 0.5) * 2.5, 0.0, 1.0)
        fibers = 0.5 + 0.5 * np.sin((wx * 36.0 - wy * 18.0) + fbm2 * 5.5)
        marbling = np.clip((sc_rust_g * 0.55 + fbm1 * 0.45 - 0.55) * 3.6, 0.0, 1.0)

        deep_meat = np.array([0.34, 0.055, 0.07], dtype=np.float32) * (0.55 + 0.95 * sc_photo[..., None])
        rose_meat = np.array([0.54, 0.13, 0.14], dtype=np.float32) * (0.65 + 0.75 * sc_conc[..., None])
        fat_fascia = np.array([0.82, 0.69, 0.65], dtype=np.float32) * (0.75 + 0.38 * sc_photo[..., None])
        bone_col = np.array([0.80, 0.68, 0.63], dtype=np.float32)

        rgb = deep_meat * (1.0 - fibers[..., None] * 0.45) + rose_meat * (fibers[..., None] * 0.45)
        rgb = rgb * (1.0 - marbling[..., None] * 0.72) + fat_fascia * (marbling[..., None] * 0.72)
        rgb = rgb * (1.0 - rib_bone[..., None] * 0.62) + bone_col * (rib_bone[..., None] * 0.62)
        micro_h = sc_photo * 0.5 + rib_bone * 0.35 + marbling * 0.25
        rgb = _shade_organic_3d(rgb, alpha, micro_h, wet_glint=0.34)
        rough = np.full((h, w), 0.13, dtype=np.float32)

    elif kind == "raw_pork_belly":
        # Long curved strip of raw five-layer pork belly hanging from hook
        center_x = 0.50 + 0.045 * np.sin(wy * 5.0)
        half_w = 0.08 + 0.11 * np.sin(np.clip((wy - 0.02) / 0.95, 0.0, 1.0) ** 0.6 * math.pi)
        sdf = half_w - np.abs(wx - center_x)
        alpha = np.clip(np.minimum(sdf, np.minimum(wy - 0.03, 0.96 - wy)) * 26.0, 0.0, 1.0)

        rel_x = (wx - center_x) / (half_w + 1e-4)  # -1..1 across strip width
        layers = np.sin(rel_x * 7.2 + (fbm1 - 0.5) * 1.4)
        fat_mask = np.clip(layers * 1.4 + 0.25, 0.0, 1.0)
        rind_mask = np.clip((rel_x - 0.62) * 5.0, 0.0, 1.0)

        lean = np.array([0.42, 0.08, 0.095], dtype=np.float32) * (0.60 + 0.85 * sc_photo[..., None])
        fat = np.array([0.84, 0.74, 0.69], dtype=np.float32) * (0.78 + 0.32 * sc_conc[..., None])
        rind = np.array([0.66, 0.51, 0.43], dtype=np.float32)
        rgb = lean * (1.0 - fat_mask[..., None]) + fat * fat_mask[..., None]
        rgb = rgb * (1.0 - rind_mask[..., None]) + rind * rind_mask[..., None]
        rgb = _shade_organic_3d(rgb, alpha, sc_photo * 0.6 + fat_mask * 0.3, wet_glint=0.30)
        rough = np.full((h, w), 0.15, dtype=np.float32)

    elif kind == "pig_liver_offal":
        # Glistening dark-maroon bilobed pig liver + hanging aorta/tendon cord at top
        lobe_l = 1.0 - (((wx - 0.41) / 0.15) ** 2 + ((wy - 0.58) / 0.31) ** 2)
        lobe_r = 1.0 - (((wx - 0.58) / 0.16) ** 2 + ((wy - 0.50) / 0.33) ** 2)
        cord = 1.0 - (((wx - 0.49) / 0.055) ** 2 + ((wy - 0.18) / 0.16) ** 2)
        alpha = np.clip(np.maximum(np.maximum(lobe_l, lobe_r), cord) * 8.0, 0.0, 1.0)

        liver_base = np.array([0.21, 0.035, 0.055], dtype=np.float32) * (0.55 + 0.95 * sc_photo[..., None])
        mottling = np.clip((sc_rust_g - 0.46) * 2.5, 0.0, 1.0)
        tendon = np.clip((0.26 - wy) * 6.0, 0.0, 1.0)
        rgb = liver_base + np.array([0.14, 0.025, 0.035], dtype=np.float32) * mottling[..., None]
        rgb = rgb * (1.0 - tendon[..., None] * 0.65) + np.array([0.70, 0.56, 0.52], dtype=np.float32) * (
            tendon[..., None] * 0.65
        )
        rgb = _shade_organic_3d(rgb, alpha, sc_photo * 0.55 + mottling * 0.35, wet_glint=0.45)
        rough = np.full((h, w), 0.10, dtype=np.float32)

    elif kind == "red_meat_bag_and_chunk":
        # Thick butchered pork shoulder cut with pork rind cap resting on counter
        body = 1.0 - (((wx - 0.50) / 0.36) ** 2 + ((wy - 0.58) / 0.24) ** 2 + 0.18 * np.sin(wx * 9.0))
        alpha = np.clip(body * 7.5, 0.0, 1.0)
        fat_cap = np.clip((0.46 - wy + (fbm1 - 0.5) * 0.10) * 7.0, 0.0, 1.0)
        marb = np.clip((sc_rust_g * 0.6 + fbm2 * 0.4 - 0.54) * 3.5, 0.0, 0.85)
        lean = np.array([0.44, 0.095, 0.11], dtype=np.float32) * (0.62 + 0.82 * sc_photo[..., None])
        fat = np.array([0.82, 0.71, 0.65], dtype=np.float32) * (0.78 + 0.32 * sc_conc[..., None])
        rgb = lean * (1.0 - marb[..., None]) + fat * marb[..., None]
        rgb = rgb * (1.0 - fat_cap[..., None] * 0.85) + fat * (fat_cap[..., None] * 0.85)
        rgb = _shade_organic_3d(rgb, alpha, sc_photo * 0.6 + marb * 0.3, wet_glint=0.32)
        rough = np.full((h, w), 0.15, dtype=np.float32)

    elif kind == "severed_fish_tail":
        # Smooth anatomical grass-carp tail overhanging perforated steel edge + crimson spinal cross-section
        # Peduncle narrows from y=0.12 (width 0.22) -> y=0.58 (width 0.09), then flares into forked caudal fin (y=0.93)
        t_ped = np.clip((ny - 0.12) / 0.46, 0.0, 1.0)
        ped_w = (0.21 - 0.115 * np.sin(t_ped * math.pi * 0.65)) * (ny < 0.60)
        t_fin = np.clip((ny - 0.54) / 0.40, 0.0, 1.0)
        fin_outer = (0.095 + 0.30 * (t_fin ** 0.85)) * (ny >= 0.54)
        # Forked V-notch at bottom center of caudal fin
        fork_notch = np.clip((ny - (0.73 + np.abs(nx - 0.50) * 0.68)) * 22.0, 0.0, 1.0)
        half_span = np.maximum(ped_w, fin_outer) + (fbm1 - 0.5) * 0.016
        in_span = np.clip((half_span - np.abs(nx - 0.50)) * 32.0, 0.0, 1.0)
        top_cut_edge = np.clip((ny - (0.12 + 0.025 * (nx - 0.5) ** 2 + (fbm2 - 0.5) * 0.018)) * 34.0, 0.0, 1.0)
        bot_edge = np.clip((0.95 - ny + (fbm1 - 0.5) * 0.02) * 28.0, 0.0, 1.0)
        alpha = in_span * top_cut_edge * bot_edge * (1.0 - fork_notch)

        # Top transverse cut oval (3D perspective ellipse showing dark-red flank muscle & white vertebra)
        cut_oval = 1.0 - (((nx - 0.50) / 0.205) ** 2 + ((ny - 0.155) / 0.052) ** 2)
        cut_mask = np.clip(cut_oval * 6.5, 0.0, 1.0)
        spine = np.exp(-(((nx - 0.50) ** 2) / 0.0022 + ((ny - 0.155) ** 2) / 0.0007))
        cut_flesh = np.array([0.46, 0.08, 0.095], dtype=np.float32) * (0.65 + 0.75 * sc_photo[..., None])
        cut_flesh = cut_flesh * (1.0 - spine[..., None] * 0.85) + np.array([0.86, 0.80, 0.76], dtype=np.float32) * (
            spine[..., None] * 0.85
        )

        # Overlapping imbricated carp scales + cylindrical metallic silver-olive body
        cyl_x = np.clip((nx - 0.50) / (ped_w + 0.05), -1.0, 1.0)
        cyl_z = np.sqrt(np.clip(1.0 - cyl_x ** 2, 0.0, 1.0))
        su = (nx * 26.0) + (np.floor(ny * 30.0) % 2) * 0.5
        sv = (ny * 30.0) % 1.0
        scale_crescent = np.clip(1.0 - ((su % 1.0 - 0.5) ** 2 * 3.2 + (sv - 0.35) ** 2 * 2.8), 0.0, 1.0)
        scale_rim = np.exp(-((scale_crescent - 0.25) ** 2) / 0.025)
        olive_silver = (
            np.array([0.22, 0.23, 0.19], dtype=np.float32) * (1.0 - cyl_z[..., None] * 0.55)
            + np.array([0.62, 0.61, 0.53], dtype=np.float32) * (cyl_z[..., None] * 0.68)
        )
        body_rgb = olive_silver * (0.62 + 0.52 * scale_crescent[..., None] + 0.32 * scale_rim[..., None]) * (
            0.78 + 0.35 * sc_conc[..., None]
        )

        # Fibrous dark caudal fin rays
        fin_m = np.clip((ny - 0.56) * 11.0, 0.0, 1.0)
        ang = np.arctan2(ny - 0.50, nx - 0.50)
        fin_rays = 0.5 + 0.5 * np.sin(ang * 64.0 + fbm2 * 1.8)
        fin_rgb = np.array([0.13, 0.14, 0.13], dtype=np.float32) * (0.55 + 0.72 * fin_rays[..., None])

        rgb = body_rgb * (1.0 - fin_m[..., None]) + fin_rgb * fin_m[..., None]
        rgb = rgb * (1.0 - cut_mask[..., None]) + cut_flesh * cut_mask[..., None]
        rgb = _shade_organic_3d(rgb, alpha, scale_crescent * 0.5 + cut_mask * 0.3, wet_glint=0.38)
        rough = np.full((h, w), 0.11, dtype=np.float32)

    elif kind == "staring_fish_head":
        # Smooth anatomical severed bighead carp head tilted upward on ice (zero polygonal corners!)
        # Rotated egg/conical head profile + curved operculum gill cover cut
        u_rot = (nx - 0.50) * 0.86 + (ny - 0.54) * 0.50
        v_rot = -(nx - 0.50) * 0.50 + (ny - 0.54) * 0.86
        taper = 1.0 - 0.32 * np.clip(-u_rot * 2.2, -0.5, 0.8)
        ell = (u_rot / 0.35) ** 2 + (v_rot / (0.28 * taper)) ** 2 + (fbm1 - 0.5) * 0.07
        cut_base = np.clip((0.86 - ny + 0.06 * np.sin(nx * 5.0) + (fbm2 - 0.5) * 0.03) * 26.0, 0.0, 1.0)
        alpha = np.clip((1.0 - ell) * 9.0, 0.0, 1.0) * cut_base

        # Slick wet dark-charcoal dorsal skull transitioning to mottled silver-ivory jaw & cheek plate
        dorsal_t = np.clip((0.56 - ny + (nx - 0.5) * 0.35) * 2.2, 0.0, 1.0)
        dorsal_col = np.array([0.13, 0.15, 0.14], dtype=np.float32) * (0.65 + 0.75 * sc_conc[..., None])
        cheek_col = np.array([0.56, 0.55, 0.50], dtype=np.float32) * (0.72 + 0.45 * sc_photo[..., None])
        rgb = cheek_col * (1.0 - dorsal_t[..., None]) + dorsal_col * dorsal_t[..., None]

        # Curved operculum gill plate ridge + dark crimson gill filaments at severed neck base
        operc_arc = np.exp(-((((nx - 0.44) ** 2 + (ny - 0.55) ** 2) ** 0.5 - 0.21) ** 2) / 0.00045) * (nx > 0.46)
        rgb += operc_arc[..., None] * np.array([0.16, 0.16, 0.15], dtype=np.float32)
        gill_cut = np.exp(-(((nx - 0.67) ** 2) / 0.018 + ((ny - 0.74) ** 2) / 0.010))
        rgb = rgb * (1.0 - gill_cut[..., None] * 0.85) + np.array([0.42, 0.065, 0.08], dtype=np.float32) * (
            gill_cut[..., None] * 0.85
        )

        # Parted thick fish lips / gaping dark mouth at upper-left snout
        lip_ring = np.exp(-((((nx - 0.27) * 0.9 + (ny - 0.33) * 0.4) ** 2 / 0.009 + ((ny - 0.33) - (nx - 0.27) * 0.4) ** 2 / 0.0025 - 0.75) ** 2) / 0.35)
        mouth_cav = np.exp(-(((nx - 0.265) ** 2) / 0.007 + ((ny - 0.33) ** 2) / 0.0019))
        rgb = rgb + lip_ring[..., None] * 0.14
        rgb = rgb * (1.0 - mouth_cav[..., None] * 0.92) + np.array([0.05, 0.03, 0.04], dtype=np.float32) * (
            mouth_cav[..., None] * 0.92
        )

        rgb = _shade_organic_3d(rgb, alpha, sc_photo * 0.45 + operc_arc * 0.4, wet_glint=0.38)

        # Uncanny glossy staring dead fish eye recessed in orbital rim
        ex, ey = 0.46, 0.46
        eye_d = np.sqrt((nx - ex) ** 2 + ((ny - ey) * 1.22) ** 2)
        socket_ao = np.exp(-((eye_d - 0.072) ** 2) / 0.00035)
        iris = np.clip((0.066 - eye_d) * 75.0, 0.0, 1.0)
        pupil = np.clip((0.039 - eye_d) * 95.0, 0.0, 1.0)
        glint1 = np.exp(-(((nx - (ex - 0.014)) ** 2) + ((ny - (ey - 0.016)) ** 2)) / 0.00010)
        glint2 = np.exp(-(((nx - (ex + 0.016)) ** 2) + ((ny - (ey + 0.012)) ** 2)) / 0.00005) * 0.45

        rgb *= (1.0 - socket_ao * 0.55)[..., None]
        iris_col = np.array([0.58, 0.54, 0.42], dtype=np.float32) * (0.65 + 0.55 * (eye_d / 0.07)[..., None])
        rgb = rgb * (1.0 - iris[..., None]) + iris_col * iris[..., None]
        rgb = rgb * (1.0 - pupil[..., None]) + np.array([0.02, 0.025, 0.03], dtype=np.float32) * pupil[..., None]
        rgb = np.clip(rgb + (glint1 + glint2)[..., None] * 0.92, 0.0, 1.0)
        rough = np.where(iris > 0.2, 0.04, 0.10).astype(np.float32)

    elif kind == "chilled_whole_fish":
        # Smooth fusiform chilled sea-bream / pomfret on crushed ice (anatomical spline silhouette!)
        u_f = np.clip((nx - 0.07) / 0.72, 0.0, 1.0)
        body_half_h = 0.21 * np.sin(u_f ** 0.76 * math.pi) * (nx >= 0.07) * (nx <= 0.79)
        t_tail = np.clip((nx - 0.74) / 0.20, 0.0, 1.0)
        tail_half_h = (0.045 + 0.17 * t_tail) * (nx > 0.74) * (nx <= 0.94)
        tail_v_notch = np.clip((nx - (0.83 + np.abs(ny - 0.50) * 0.62)) * 28.0, 0.0, 1.0)
        span_h = np.maximum(body_half_h, tail_half_h)
        alpha = np.clip((span_h - np.abs(ny - 0.50)) * 34.0, 0.0, 1.0) * (1.0 - tail_v_notch)

        # Cylindrical body cross-section + fine diamond metallic scales + lateral line + gill arc
        cyl_y = np.clip((ny - 0.50) / (body_half_h + 0.03), -1.0, 1.0)
        cyl_z = np.sqrt(np.clip(1.0 - cyl_y ** 2, 0.0, 1.0))
        dorsal = np.clip((0.50 - ny) * 4.5, 0.0, 1.0)
        su = nx * 36.0 + (np.floor(ny * 28.0) % 2) * 0.5
        sv = (ny * 28.0) % 1.0
        sc_pat = np.clip(1.0 - ((su % 1.0 - 0.5) ** 2 * 2.8 + (sv - 0.5) ** 2 * 2.8), 0.15, 1.0)

        belly_col = np.array([0.74, 0.76, 0.78], dtype=np.float32)
        back_col = np.array([0.19, 0.24, 0.28], dtype=np.float32)
        rgb = (belly_col * (1.0 - dorsal[..., None]) + back_col * dorsal[..., None]) * (0.55 + 0.52 * cyl_z[..., None])
        rgb *= (0.76 + 0.34 * sc_pat[..., None]) * (0.82 + 0.28 * sc_conc[..., None])

        gill_arc = np.exp(-((((nx - 0.20) ** 2 + ((ny - 0.50) * 0.85) ** 2) ** 0.5 - 0.11) ** 2) / 0.00022) * (nx > 0.21)
        rgb *= (1.0 - gill_arc * 0.45)[..., None]
        tail_m = np.clip((nx - 0.75) * 14.0, 0.0, 1.0)
        fin_rays = 0.55 + 0.45 * np.sin((ny - 0.5) * 95.0)
        rgb = rgb * (1.0 - tail_m[..., None] * 0.65) + (np.array([0.24, 0.26, 0.27]) * fin_rays[..., None]) * (
            tail_m[..., None] * 0.65
        )
        rgb = _shade_organic_3d(rgb, alpha, sc_pat * 0.4 + cyl_z * 0.5, wet_glint=0.40)

        # Crisp glossy eye
        ed = np.sqrt((nx - 0.175) ** 2 + ((ny - 0.475) * 1.25) ** 2)
        iris = np.clip((0.036 - ed) * 95.0, 0.0, 1.0)
        pupil = np.clip((0.021 - ed) * 120.0, 0.0, 1.0)
        glint = np.exp(-(((nx - 0.168) ** 2) + ((ny - 0.466) ** 2)) / 0.00005)
        rgb = rgb * (1.0 - iris[..., None]) + np.array([0.66, 0.63, 0.52], dtype=np.float32) * iris[..., None]
        rgb = rgb * (1.0 - pupil[..., None]) + np.array([0.02, 0.02, 0.03], dtype=np.float32) * pupil[..., None]
        rgb = np.clip(rgb + glint[..., None] * 0.88, 0.0, 1.0)
        rough = np.where(iris > 0.2, 0.04, 0.11).astype(np.float32)

    else:  # pink_fish_fillets — organic rounded carp belly fillets with chevron myomere muscle bands & silver skin strip
        fillet1 = 1.0 - ((((wx - 0.40) * 0.92 + (wy - 0.36) * 0.35) / 0.26) ** 2 + (((wy - 0.36) * 0.92 - (wx - 0.40) * 0.35) / 0.13) ** 2)
        fillet2 = 1.0 - ((((wx - 0.58) * 0.94 - (wy - 0.65) * 0.32) / 0.28) ** 2 + (((wy - 0.65) * 0.94 + (wx - 0.58) * 0.32) / 0.14) ** 2)
        alpha = np.clip(np.maximum(fillet1, fillet2) * 8.5, 0.0, 1.0)

        chev_stripe = np.exp(-(((np.abs(wy - 0.5) * 12.0 + wx * 14.0 + fbm1 * 1.4) % 1.0 - 0.5) ** 2) / 0.035)
        pink_meat = np.array([0.56, 0.17, 0.18], dtype=np.float32) * (0.68 + 0.68 * sc_photo[..., None])
        bloodline = np.exp(-((wy - 0.36) ** 2) / 0.0025) * (fillet1 > 0) + np.exp(-((wy - 0.65) ** 2) / 0.0025) * (fillet2 > 0)
        septum = np.array([0.84, 0.66, 0.62], dtype=np.float32)
        rgb = pink_meat * (1.0 - chev_stripe[..., None] * 0.42) + septum * (chev_stripe[..., None] * 0.42)
        rgb = rgb * (1.0 - np.clip(bloodline, 0, 1)[..., None] * 0.55) + np.array([0.30, 0.04, 0.06], dtype=np.float32) * (
            np.clip(bloodline, 0, 1)[..., None] * 0.55
        )
        rgb = _shade_organic_3d(rgb, alpha, sc_photo * 0.5 + chev_stripe * 0.3, wet_glint=0.35)
        rough = np.full((h, w), 0.13, dtype=np.float32)

    alpha = gaussian_filter(alpha, sigma=0.8)
    alpha = np.clip((alpha - 0.14) / 0.74, 0.0, 1.0)
    rgba = np.concatenate([np.clip(rgb, 0.0, 1.0), alpha[..., None]], axis=-1)
    return rgba, rough


def _extract_black_bg_studio_cell(
    sheet: Image.Image,
    cell_box: Tuple[int, int, int, int],
    target_size: Tuple[int, int],
    pad_ratio: float = 0.06,
) -> np.ndarray:
    """Extracts an isolated item from a pure pitch-black (#000000) Nano Banana 3 studio sprite cell,
    trims tightly to its non-black bounding box, centers uniformly, and removes any dark fringe."""
    tw, th = target_size
    sub = np.asarray(sheet.crop(cell_box).convert("RGB"), dtype=np.float32) / 255.0
    val = np.max(sub, axis=-1)
    fg = gaussian_filter((val > 0.055).astype(np.float32), sigma=1.0) > 0.35

    ys, xs = np.where(fg)
    if len(xs) > 20:
        x0, x1 = max(0, int(xs.min()) - 4), min(sub.shape[1], int(xs.max()) + 5)
        y0, y1 = max(0, int(ys.min()) - 4), min(sub.shape[0], int(ys.max()) + 5)
        sub = sub[y0:y1, x0:x1]

    # Fit inside target_size preserving aspect ratio, pinned near top for hanging hooks (pad_top small)
    sh, sw = sub.shape[:2]
    avail_w = int(tw * (1.0 - pad_ratio * 2))
    avail_h = int(th * (1.0 - pad_ratio * 1.5))
    scale = min(avail_w / max(1, sw), avail_h / max(1, sh))
    nw, nh = max(1, int(round(sw * scale))), max(1, int(round(sh * scale)))

    resized = np.asarray(
        Image.fromarray(np.uint8(np.clip(sub, 0, 1) * 255)).resize((nw, nh), Image.Resampling.LANCZOS),
        dtype=np.float32,
    ) / 255.0

    canvas_rgb = np.zeros((th, tw, 3), dtype=np.float32)
    ox = (tw - nw) // 2
    oy = max(4, int(th * 0.035))
    if oy + nh > th:
        oy = max(0, th - nh)
    canvas_rgb[oy : oy + nh, ox : ox + nw] = resized

    vmax = np.max(canvas_rgb, axis=-1)
    lum = np.dot(canvas_rgb, [0.299, 0.587, 0.114])
    raw_alpha = np.clip((np.maximum(vmax, lum * 1.15) - 0.042) / 0.085, 0.0, 1.0)
    alpha = gaussian_filter(raw_alpha, sigma=0.75)
    alpha = np.clip((alpha - 0.12) / 0.80, 0.0, 1.0)
    # Un-premultiply dark edge fringe so alphaTest / cutout border has pure meat color
    safe_a = np.maximum(alpha[..., None], 0.25)
    clean_rgb = np.where(alpha[..., None] < 0.85, np.clip(canvas_rgb / safe_a, 0.0, 1.0), canvas_rgb)
    return np.concatenate([clean_rgb * (alpha[..., None] > 0.01), alpha[..., None]], axis=-1)


def build_organic_stock_atlas() -> int:
    """14. 1024x1024 4x3 2.5D Transparent Alpha-Cutout Wet-Market Stock Atlas (roughness 0.10 - 0.20)."""
    conc_diff, _, _, _ = fetch_polyhaven_set("dirty_concrete")
    rust_diff, _, _, _ = fetch_polyhaven_set("rust_coarse_01")

    cols, rows = 4, 3
    cw, ch = SIZE // cols, SIZE // rows  # 256 x 341
    albedo = np.zeros((SIZE, SIZE, 4), dtype=np.float32)
    normal = np.full((SIZE, SIZE, 3), [0.5, 0.5, 1.0], dtype=np.float32)
    rough = np.full((SIZE, SIZE), 0.16, dtype=np.float32)
    ao = np.ones((SIZE, SIZE), dtype=np.float32)
    metal = np.full((SIZE, SIZE), 0.04, dtype=np.float32)

    micro_grain = make_periodic_fbm((ch, cw), seed=7144, octaves=4)
    photo_meat_patch = rust_diff

    def place_slot(col: int, row: int, rgba: np.ndarray, slot_rough: np.ndarray, slot_metal: float = 0.04) -> None:
        x0, y0 = col * cw, row * ch
        h_s, w_s = rgba.shape[:2]
        albedo[y0 : y0 + h_s, x0 : x0 + w_s] = rgba
        normal[y0 : y0 + h_s, x0 : x0 + w_s] = _organic_volume_normal_from_alpha(rgba, micro_grain[:h_s, :w_s])
        rough[y0 : y0 + h_s, x0 : x0 + w_s] = slot_rough
        lum = np.dot(rgba[..., :3], [0.3, 0.5, 0.2])
        ao[y0 : y0 + h_s, x0 : x0 + w_s] = np.clip(0.55 + 0.55 * lum, 0.35, 1.0)
        metal[y0 : y0 + h_s, x0 : x0 + w_s] = slot_metal

    # Row 0: Cantonese Siu Mei from pure-black Nano Banana 3 studio sheet (2x2 -> 4 slots)
    if SYNTH_ROAST_SHEET.exists():
        rs = Image.open(SYNTH_ROAST_SHEET).convert("RGB")
        rw, rh = rs.size
        cells_r0 = [
            ((0, 0, rw // 2, rh // 2), 0.13),         # (0,0) Roast Goose
            ((rw // 2, 0, rw, rh // 2), 0.18),        # (1,0) Poached White-Cut Chicken
            ((0, rh // 2, rw // 2, rh), 0.16),        # (2,0) Crispy Roasted Pork Belly Crescent
            ((rw // 2, rh // 2, rw, rh), 0.15),       # (3,0) Cantonese Cured Sausages
        ]
        for col, (box, r_val) in enumerate(cells_r0):
            rgba = _extract_black_bg_studio_cell(rs, box, (cw, ch))
            place_slot(col, 0, rgba, np.full((ch, cw), r_val, dtype=np.float32))
    else:
        for c_idx, fallback_kind in enumerate(["raw_pork_ribs", "raw_pork_belly", "pig_liver_offal", "red_meat_bag_and_chunk"]):
            rgba, r_map = _synthesize_photoreal_meat_or_fish_slot(
                fallback_kind, cw, ch, conc_diff, rust_diff, photo_meat_patch
            )
            place_slot(c_idx, 0, rgba, r_map)

    # Rows 1 & 2: Raw Pork Cuts & Chilled Wet-Market Fish from pure-black Nano Banana 3 studio sheet (4x2 -> 8 slots)
    if SYNTH_MEAT_FISH_SHEET.exists():
        mf = Image.open(SYNTH_MEAT_FISH_SHEET).convert("RGB")
        mw, mh = mf.size
        qw = mw // 4
        hh = mh // 2
        pork_rough = [0.14, 0.15, 0.11, 0.16]
        for col in range(4):
            rgba = _extract_black_bg_studio_cell(mf, (col * qw, 0, (col + 1) * qw, hh), (cw, ch))
            place_slot(col, 1, rgba, np.full((ch, cw), pork_rough[col], dtype=np.float32))

        fish_rough_metal = [(0.11, 0.24), (0.09, 0.14), (0.11, 0.26), (0.13, 0.08)]
        for col in range(4):
            r_val, m_val = fish_rough_metal[col]
            rgba = _extract_black_bg_studio_cell(mf, (col * qw, hh, (col + 1) * qw, mh), (cw, ch))
            place_slot(col, 2, rgba, np.full((ch, cw), r_val, dtype=np.float32), slot_metal=m_val)
    else:
        for col, kind in enumerate(["raw_pork_ribs", "raw_pork_belly", "pig_liver_offal", "red_meat_bag_and_chunk"]):
            rgba, r_map = _synthesize_photoreal_meat_or_fish_slot(kind, cw, ch, conc_diff, rust_diff, photo_meat_patch)
            place_slot(col, 1, rgba, r_map)
        fish_specs = [("severed_fish_tail", 0.24), ("staring_fish_head", 0.12), ("chilled_whole_fish", 0.26), ("pink_fish_fillets", 0.08)]
        for col, (kind, met) in enumerate(fish_specs):
            rgba, r_map = _synthesize_photoreal_meat_or_fish_slot(kind, cw, ch, conc_diff, rust_diff, photo_meat_patch)
            place_slot(col, 2, rgba, r_map, slot_metal=met)

    return save_pbr_set("organic_stock_1k", albedo, normal, ao, rough, metal, periodic=False, q_albedo=86)


def build_butcher_and_exit_decals() -> int:
    """15. 1024x1024 2x2 Semi-Transparent PBR Decal Atlas (RGBA):
    (0,0) Desaturated dark-crimson / oxidized rust residue pool & chop splatter (chopping blocks & trays)
    (1,0) Damp rust-crimson blood-water drain seepage streak (counter lips & floor tiles beside drain grates)
    (0,1) Congealed dark-amber soy/maltose roast grease & oil pooling (Zone 3 roast showcase trays)
    (1,1) Worn scuffed dark-red retroreflective Hong Kong emergency evacuation floor chevron decal (Phase 3)
    """
    rust_diff, _, _, _ = fetch_polyhaven_set("rust_coarse_01")
    half = SIZE // 2
    albedo = np.zeros((SIZE, SIZE, 4), dtype=np.float32)
    normal = np.full((SIZE, SIZE, 3), [0.5, 0.5, 1.0], dtype=np.float32)
    rough = np.full((SIZE, SIZE), 0.10, dtype=np.float32)
    ao = np.ones((SIZE, SIZE), dtype=np.float32)
    metal = np.full((SIZE, SIZE), 0.04, dtype=np.float32)

    yy, xx = np.mgrid[0:half, 0:half].astype(np.float32)
    nx = (xx / half) * 2.0 - 1.0
    ny = (yy / half) * 2.0 - 1.0
    rad = np.sqrt(nx * nx + ny * ny)
    fbm_a = make_periodic_fbm((half, half), seed=4091, octaves=5)
    fbm_b = make_periodic_fbm((half, half), seed=8123, octaves=5)
    rust_sub = rust_diff[:half, :half]

    # (0,0) Desaturated dark-crimson / iron-rust wet residue on wood block (#3F0C11 ~ #5A171C)
    pool = np.clip(1.18 - rad * 1.35 + (fbm_a - 0.5) * 0.85, 0.0, 1.0)
    pool = gaussian_filter((pool > 0.36).astype(np.float32) * pool, sigma=2.2)
    crimson_col = np.array([0.29, 0.055, 0.075], dtype=np.float32) * (0.7 + 0.6 * rust_sub)
    albedo[0:half, 0:half, :3] = crimson_col
    albedo[0:half, 0:half, 3] = np.clip(pool * 0.86, 0.0, 0.88)
    normal[0:half, 0:half] = height_to_normal(pool * 0.35, strength=1.8, periodic=False)
    rough[0:half, 0:half] = 0.07  # catches oblique pink lamp & flashlight sheen!

    # (1,0) Elongated washdown blood-water seepage along floor drain grates
    seep = np.clip(1.0 - np.abs(nx) * 1.25, 0.0, 1.0) * np.clip(1.0 - np.abs(ny) * 1.08, 0.0, 1.0)
    seep = np.clip((seep * 0.85 + (fbm_b - 0.45) * 0.75) * np.clip(1.15 - rad, 0.0, 1.0), 0.0, 1.0)
    albedo[0:half, half:SIZE, :3] = np.array([0.26, 0.06, 0.07], dtype=np.float32) * (0.75 + 0.5 * fbm_a[..., None])
    albedo[0:half, half:SIZE, 3] = np.clip((seep - 0.22) * 1.15, 0.0, 0.76)
    normal[0:half, half:SIZE] = height_to_normal(seep * 0.25, strength=1.5, periodic=False)
    rough[0:half, half:SIZE] = 0.06

    # (0,1) Congealed dark-amber roast soy/oil glaze (#3A1F0D)
    glaze = np.clip(1.15 - rad * 1.3 + (fbm_b - 0.5) * 0.8, 0.0, 1.0)
    albedo[half:SIZE, 0:half, :3] = np.array([0.27, 0.14, 0.06], dtype=np.float32) * (0.8 + 0.4 * rust_sub)
    albedo[half:SIZE, 0:half, 3] = np.clip((glaze - 0.25) * 1.15, 0.0, 0.82)
    rough[half:SIZE, 0:half] = 0.11

    # (1,1) Worn scuffed dark-red retroreflective Hong Kong emergency evacuation floor chevron tape (Target 10!)
    im_c = Image.new("L", (half, half), 0)
    dc = ImageDraw.Draw(im_c)
    # Sharp architectural industrial double chevron pointing +X (matching existing rotation convention)
    chev1 = [(150, 76), (275, 76), (402, 256), (275, 436), (150, 436), (276, 256)]
    chev2 = [(38, 130), (118, 130), (208, 256), (118, 382), (38, 382), (128, 256)]
    dc.polygon(chev1, fill=255)
    dc.polygon(chev2, fill=235)
    tape_m = np.asarray(im_c.filter(ImageFilter.GaussianBlur(1.1)), dtype=np.float32) / 255.0

    # Boot scuffs, peeled scratches, and retroreflective micro-prism honeycomb grid
    scuff = np.clip(1.0 - np.clip((fbm_a - 0.62) * 3.8, 0.0, 0.85), 0.18, 1.0)
    prism = 0.86 + 0.14 * np.sin((xx + yy) * (2.0 * math.pi / 8.0)) * np.sin((xx - yy) * (2.0 * math.pi / 8.0))
    tape_rgb = np.array([0.48, 0.075, 0.095], dtype=np.float32) * prism[..., None] * (0.72 + 0.35 * fbm_b[..., None])
    tape_alpha = np.clip(tape_m * scuff * 0.86, 0.0, 0.88)

    albedo[half:SIZE, half:SIZE, :3] = tape_rgb
    albedo[half:SIZE, half:SIZE, 3] = tape_alpha
    normal[half:SIZE, half:SIZE] = height_to_normal(tape_m * prism * 0.4, strength=2.2, periodic=False)
    rough[half:SIZE, half:SIZE] = np.clip(0.16 + (1.0 - scuff) * 0.42, 0.14, 0.65)
    metal[half:SIZE, half:SIZE] = 0.18

    return save_pbr_set("butcher_decals_1k", albedo, normal, ao, rough, metal, periodic=False, q_albedo=85)


def main() -> None:
    print("Building 1024x1024 photorealistic HK wet-market PBR sets + 2.5D organic cutouts + decals...")
    total = 0
    total += build_floor_checkered()
    total += build_floor_radial()
    total += build_wall_mosaic()
    total += build_wall_retro_relief()
    total += build_wall_subway_grime()
    total += build_ceiling_concrete()
    total += build_metal_shutter()
    total += build_metal_corrugated()
    total += build_metal_stainless_and_perforated()
    total += build_wood_sets()
    total += build_props_wire_acrylic()
    total += build_organic_stock_atlas()
    total += build_butcher_and_exit_decals()
    print(f"Done! Total PBR + 2.5D organic + decal WebP payload: {total / (1024 * 1024):.2f} MB")


if __name__ == "__main__":
    main()
