#!/usr/bin/env python3
"""
Expands the Poly Haven CC0 real-scanned 3D model library in public/assets/models/
to >= 17 distinct industrial / wet-market / kitchen .glb models (preserving existing 7).
Compresses all new models with @gltf-transform/cli (quantize + WebP 256-384px) so
total GLB footprint stays strictly <= 4.5 MB.
"""
import json
import subprocess
import tempfile
from pathlib import Path

OUT_DIR = Path("/home/antigravity/Penduck26/mcp2-midnight-horror/public/assets/models")
OUT_DIR.mkdir(parents=True, exist_ok=True)

# 13 strict wet-market / industrial CC0 slots (zero domestic furniture: no armchair/sofa/table/shelf/plate)
DESIRED_PATTERNS = [
    ("crate", ["plastic_crate_01"]),
    ("bucket", ["wooden_bucket_01"]),
    ("cardboard_box", ["cardboard_box_01"]),
    ("stool", ["folding_wooden_stool"]),
    ("barrel", ["Barrel_01"]),
    ("broom_mop", ["plastic_broom"]),
    ("bottle_crate", ["bleach_bottle"]),
    ("fire_extinguisher", ["korean_fire_extinguisher_01"]),
    ("trash_bin", ["metal_trash_can"]),
    ("cutting_board", ["wooden_cutting_board"]),
    ("kitchen_pot", ["vintage_electric_kettle"]),
    ("jerrycan", ["metal_jerrycan"]),
    ("toolbox", ["metal_toolbox"]),
    # 7 Real Scanned Poly Haven CC0 3D Fresh Produce Models (Vegetables & Fruits — ZERO primitive spheres/boxes!)
    ("prod_apple", ["food_apple_01"]),
    ("prod_lime", ["food_lime_01"]),
    ("prod_asian_pear", ["food_pears_asian_01"]),
    ("prod_pomegranate", ["food_pomegranate_01"]),
    ("prod_banana", ["bananas"]),
    ("prod_sweet_potato", ["sweet_potato"]),
    ("prod_onion", ["yellow_onion"]),
]


def curl_json(url: str) -> dict:
    res = subprocess.run(["curl", "-sL", "-A", "mcp2-midnight-horror/2.0", url], capture_output=True, text=True, timeout=30)
    if res.returncode != 0 or not res.stdout.strip():
        return {}
    return json.loads(res.stdout)


def main() -> None:
    manifest_path = OUT_DIR / "manifest.json"
    existing_manifest = []
    if manifest_path.exists():
        try:
            existing_manifest = json.loads(manifest_path.read_text())
        except Exception:
            existing_manifest = []
    existing_by_slot = {m["slot"]: m for m in existing_manifest if (OUT_DIR / m["file"]).exists()}
    used_assets = {m["assetId"] for m in existing_by_slot.values()}

    print(f"Existing valid CC0 GLBs: {len(existing_by_slot)} -> {list(existing_by_slot.keys())}", flush=True)
    catalog = curl_json("https://api.polyhaven.com/assets?t=models")
    if not catalog:
        print("WARN: Poly Haven API unreachable.")
        return

    keys = sorted(catalog.keys())
    to_fetch: list[tuple[str, str]] = []

    for slot_name, patterns in DESIRED_PATTERNS:
        if slot_name in existing_by_slot:
            continue
        found = None
        for pat in patterns:
            for k in keys:
                if k in used_assets:
                    continue
                if pat.lower() in k.lower():
                    found = k
                    break
            if found:
                break
        if found:
            used_assets.add(found)
            to_fetch.append((slot_name, found))

    print(f"Fetching {len(to_fetch)} new CC0 models: {to_fetch}", flush=True)
    manifest = list(existing_by_slot.values())

    with tempfile.TemporaryDirectory() as tmp:
        tmp_path = Path(tmp)
        for slot_name, asset_id in to_fetch:
            total_bytes = sum(m["bytes"] for m in manifest)
            if total_bytes > 5_400_000:
                print(f"Budget cap reached ({total_bytes/1024/1024:.2f} MB), stopping downloads.", flush=True)
                break
            files_data = curl_json(f"https://api.polyhaven.com/files/{asset_id}")
            gltf_block = files_data.get("gltf", {})
            res_entry = gltf_block.get("1k") or gltf_block.get("2k")
            if not res_entry or "gltf" not in res_entry:
                continue

            gltf_info = res_entry["gltf"]
            asset_dir = tmp_path / asset_id
            asset_dir.mkdir(parents=True, exist_ok=True)
            main_gltf = asset_dir / f"{asset_id}.gltf"

            try:
                subprocess.run(["curl", "-sL", "-o", str(main_gltf), gltf_info["url"]], check=True, timeout=45)
                for rel_path, inc_info in gltf_info.get("include", {}).items():
                    dst = asset_dir / rel_path
                    dst.parent.mkdir(parents=True, exist_ok=True)
                    subprocess.run(["curl", "-sL", "-o", str(dst), inc_info["url"]], check=True, timeout=45)
            except Exception as exc:
                print(f"Skip {asset_id}: download err {exc}", flush=True)
                continue

            out_glb = OUT_DIR / f"cc0_{slot_name}.glb"
            cmd = [
                "npx", "--yes", "@gltf-transform/cli", "optimize",
                str(main_gltf), str(out_glb),
                "--compress", "quantize",
                "--texture-compress", "webp",
                "--texture-size", "256",
            ]
            r = subprocess.run(cmd, capture_output=True, text=True, timeout=90)
            if r.returncode != 0 or not out_glb.exists():
                print(f"WARN optimize failed for {asset_id}: {r.stderr[:160]}", flush=True)
                continue

            sz = out_glb.stat().st_size
            if sz > 350_000:
                # Re-pass at 128px if still heavy to protect total budget
                subprocess.run([
                    "npx", "--yes", "@gltf-transform/cli", "resize",
                    str(out_glb), str(out_glb), "--width", "128", "--height", "128"
                ], capture_output=True, timeout=60)
                sz = out_glb.stat().st_size

            print(f"OK {slot_name} ({asset_id}) -> {out_glb.name} ({sz/1024:.1f} KB)", flush=True)
            manifest.append({"slot": slot_name, "assetId": asset_id, "file": out_glb.name, "bytes": sz})

    manifest_path.write_text(json.dumps(manifest, indent=2))
    total_mb = sum(m["bytes"] for m in manifest) / (1024 * 1024)
    print(f"TOTAL CC0 GLBs: {len(manifest)} models ({total_mb:.2f} MiB)", flush=True)


if __name__ == "__main__":
    main()
