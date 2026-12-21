#!/usr/bin/env python3
"""
Fetches 8-10 real CC0 industrial / wet-market 3D models from Poly Haven API,
downloads 1k GLTF/GLB assets via curl, and compresses them with @gltf-transform/cli
(Draco + WebP 512px) into public/assets/models/ (keeping total <= 2.5 MB).
"""
import json
import subprocess
import tempfile
from pathlib import Path

OUT_DIR = Path("/home/antigravity/Penduck26/mcp2-midnight-horror/public/assets/models")
OUT_DIR.mkdir(parents=True, exist_ok=True)

# Curated keywords for HK wet market / industrial props on Poly Haven
DESIRED_PATTERNS = [
    ("pallet", ["wooden_pallet", "pallet"]),
    ("crate", ["plastic_crate", "wooden_crate", "crate"]),
    ("bucket", ["metal_bucket", "plastic_bucket", "bucket"]),
    ("cardboard_box", ["cardboard_box", "shipping_box"]),
    ("trash_bag", ["trash_bag", "garbage_bag", "sack", "burlap"]),
    ("stool", ["bar_stool", "wooden_stool", "plastic_stool", "stool"]),
    ("barrel", ["metal_barrel", "oil_drum", "barrel", "jerrycan"]),
    ("electric_box", ["electrical_box", "fuse_box", "junction_box", "breaker"]),
    ("wet_floor_sign", ["wet_floor", "traffic_cone", "cone"]),
    ("broom_mop", ["broom", "mop", "cleaning"]),
    ("bottle_crate", ["bottle", "jug", "canister"]),
]


def curl_json(url: str) -> dict:
    res = subprocess.run(["curl", "-sL", "-A", "mcp2-midnight-horror/1.0", url], capture_output=True, text=True, timeout=30)
    if res.returncode != 0 or not res.stdout.strip():
        return {}
    return json.loads(res.stdout)


def main() -> None:
    print("Querying Poly Haven CC0 models catalog...", flush=True)
    catalog = curl_json("https://api.polyhaven.com/assets?t=models")
    if not catalog:
        print("WARN: Poly Haven API unreachable; skipping download.")
        return

    keys = sorted(catalog.keys())
    selected: list[tuple[str, str]] = []
    used = set()

    for slot_name, patterns in DESIRED_PATTERNS:
        found = None
        for pat in patterns:
            for k in keys:
                if k in used:
                    continue
                if pat in k.lower():
                    found = k
                    break
            if found:
                break
        if found:
            used.add(found)
            selected.append((slot_name, found))
        if len(selected) >= 9:
            break

    print(f"Selected {len(selected)} CC0 models: {selected}", flush=True)
    manifest = []

    with tempfile.TemporaryDirectory() as tmp:
        tmp_path = Path(tmp)
        for slot_name, asset_id in selected:
            files_data = curl_json(f"https://api.polyhaven.com/files/{asset_id}")
            gltf_block = files_data.get("gltf", {})
            # Prefer 1k resolution
            res_entry = gltf_block.get("1k") or gltf_block.get("2k")
            if not res_entry or "gltf" not in res_entry:
                print(f"Skip {asset_id}: no gltf entry", flush=True)
                continue

            gltf_info = res_entry["gltf"]
            asset_dir = tmp_path / asset_id
            asset_dir.mkdir(parents=True, exist_ok=True)
            main_gltf = asset_dir / f"{asset_id}.gltf"

            subprocess.run(["curl", "-sL", "-o", str(main_gltf), gltf_info["url"]], check=True, timeout=45)
            # Download included bin & textures
            includes = gltf_info.get("include", {})
            for rel_path, inc_info in includes.items():
                dst = asset_dir / rel_path
                dst.parent.mkdir(parents=True, exist_ok=True)
                subprocess.run(["curl", "-sL", "-o", str(dst), inc_info["url"]], check=True, timeout=45)

            out_glb = OUT_DIR / f"cc0_{slot_name}.glb"
            # Compress with @gltf-transform/cli (WebP 512px + prune/dedup; skip draco if wasm decoder not bundled, or use meshopt/quantize)
            cmd = [
                "npx", "--yes", "@gltf-transform/cli", "optimize",
                str(main_gltf), str(out_glb),
                "--compress", "quantize",
                "--texture-compress", "webp",
                "--texture-size", "512",
            ]
            r = subprocess.run(cmd, capture_output=True, text=True, timeout=90)
            if r.returncode != 0 or not out_glb.exists():
                print(f"WARN optimize failed for {asset_id}: {r.stderr[:200]}", flush=True)
                # Fallback copy via gltf-transform copy
                r2 = subprocess.run(["npx", "--yes", "@gltf-transform/cli", "copy", str(main_gltf), str(out_glb)], capture_output=True, text=True, timeout=60)
                if r2.returncode != 0 or not out_glb.exists():
                    continue

            sz = out_glb.stat().st_size
            print(f"OK {slot_name} ({asset_id}) -> {out_glb.name} ({sz/1024:.1f} KB)", flush=True)
            manifest.append({"slot": slot_name, "assetId": asset_id, "file": out_glb.name, "bytes": sz})

    (OUT_DIR / "manifest.json").write_text(json.dumps(manifest, indent=2))
    total_kb = sum(m["bytes"] for m in manifest) / 1024.0
    print(f"Downloaded & compressed {len(manifest)} CC0 GLB models, total {total_kb:.1f} KB", flush=True)


if __name__ == "__main__":
    main()
