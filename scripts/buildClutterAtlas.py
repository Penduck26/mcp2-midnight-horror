#!/usr/bin/env python3
"""
Converts the 4x4 hk_clutter_atlas source image into alpha-cutout WebP Albedo + Normal + ORM
with 1-2px anti-aliased dark-matte feathering (zero white halos).
"""
from pathlib import Path
import numpy as np
from PIL import Image
from scipy.ndimage import binary_erosion, gaussian_filter

SRC = Path("/home/antigravity/.gemini/jetski/brain/v1/default/jetski_remote_agents_3p_devbox/aa3a1c30-980b-4c21-a1a9-a519fbfaca25/hk_clutter_atlas_1797829518384.jpg")
OUT_DIR = Path("/home/antigravity/Penduck26/mcp2-midnight-horror/public/textures/pbr")
OUT_DIR.mkdir(parents=True, exist_ok=True)


def sobel_normal(gray: np.ndarray, strength: float = 2.6) -> Image.Image:
    gx = np.zeros_like(gray)
    gy = np.zeros_like(gray)
    gx[:, 1:-1] = (gray[:, 2:] - gray[:, :-2]) * 0.5
    gy[1:-1, :] = (gray[2:, :] - gray[:-2, :]) * 0.5
    nx = -gx * strength
    ny = gy * strength  # OpenGL +Y
    nz = np.ones_like(gray)
    inv = 1.0 / np.sqrt(nx * nx + ny * ny + nz * nz + 1e-8)
    rgb = np.stack([(nx * inv) * 0.5 + 0.5, (ny * inv) * 0.5 + 0.5, (nz * inv) * 0.5 + 0.5], axis=-1)
    return Image.fromarray(np.clip(rgb * 255.0, 0, 255).astype(np.uint8), "RGB")


def main() -> None:
    img = Image.open(SRC).convert("RGB").resize((1024, 1024), Image.Resampling.LANCZOS)
    arr = np.asarray(img, dtype=np.float32) / 255.0
    max_ch = arr.max(axis=-1)
    luma = 0.2126 * arr[..., 0] + 0.7152 * arr[..., 1] + 0.0722 * arr[..., 2]

    # Pure solid black background cutout with smooth 1-2px feather
    mask = np.clip((max_ch - 0.045) / (0.12 - 0.045), 0.0, 1.0)
    hard = mask > 0.5
    eroded = binary_erosion(hard, iterations=1)
    edge = hard & (~eroded)
    alpha = gaussian_filter(mask, sigma=0.75)
    alpha = np.where(mask < 0.05, 0.0, alpha)
    alpha = np.clip(alpha, 0.0, 1.0)

    # Slight edge de-fringe (prevent dark/bright rim)
    rgb = arr.copy()
    rgb[edge] *= 0.94

    rgba = np.concatenate([np.clip(rgb * 255.0, 0, 255), np.clip(alpha * 255.0, 0, 255)[..., None]], axis=-1).astype(np.uint8)
    Image.fromarray(rgba, "RGBA").save(OUT_DIR / "hk_clutter_atlas_albedo.webp", quality=86, method=6)

    # Normal map from luma
    norm = sobel_normal(gaussian_filter(luma, sigma=0.6), strength=2.4)
    norm.save(OUT_DIR / "hk_clutter_atlas_normal.webp", quality=84, method=6)

    # Per-row ORM: Row 1 (seafood) ultra wet glistening rough 0.14..0.24, Row 2 (produce) damp 0.34,
    # Row 3 (cardboard signs & plastic bags) 0.58 / 0.28, Row 4 (apron/bag/debris) 0.48..0.72
    H, W = 1024, 1024
    ao = np.clip(0.55 + luma * 0.45, 0.35, 1.0)
    rough = np.full((H, W), 0.52, dtype=np.float32)
    metal = np.full((H, W), 0.04, dtype=np.float32)
    # Row 0 (top 0..256): glistening seafood
    rough[0:256, :] = np.clip(0.14 + (1.0 - luma[0:256, :]) * 0.12, 0.12, 0.26)
    metal[0:256, :] = 0.18
    # Row 1 (256..512): damp produce
    rough[256:512, :] = np.clip(0.28 + (1.0 - luma[256:512, :]) * 0.16, 0.24, 0.48)
    # Row 2 (512..768): cardboard signs (cols 0..2) vs shiny plastic bag roll (col 3)
    rough[512:768, 0:768] = 0.78
    rough[512:768, 768:1024] = 0.28
    # Row 3 (768..1024): wet rubber apron, nylon bag, wet debris
    rough[768:1024, 0:256] = 0.32
    rough[768:1024, 256:512] = 0.42
    rough[768:1024, 512:1024] = 0.56

    orm = np.stack([ao, rough, metal], axis=-1)
    Image.fromarray(np.clip(orm * 255.0, 0, 255).astype(np.uint8), "RGB").save(OUT_DIR / "hk_clutter_atlas_orm.webp", quality=82, method=6)
    print("Built hk_clutter_atlas_{albedo,normal,orm}.webp OK!")


if __name__ == "__main__":
    main()
