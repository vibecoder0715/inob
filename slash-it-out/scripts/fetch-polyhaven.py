import json
import os
import urllib.request

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
CACHE = os.path.join(ROOT, "blender", "cache")
UA = {"User-Agent": "SlashItOut-Blender/1.0"}

HDRIS = ["forest_cave", "dark_autumn_forest", "modern_buildings_night"]
TEXTURES = ["mossy_sandstone", "rustic_stone_wall_02", "slate_floor_02", "rock_face_03", "metal_plate", "blue_metal_plate"]
MODELS = ["rock_moss_set_01", "fern_02", "dead_tree_trunk_02", "mountainside", "rock_face_01"]


def fetch_json(url: str) -> dict:
    req = urllib.request.Request(url, headers=UA)
    with urllib.request.urlopen(req, timeout=30) as resp:
        return json.loads(resp.read().decode("utf-8"))


def download_file(url: str, dst: str) -> None:
    if os.path.exists(dst) and os.path.getsize(dst) > 0:
        return
    os.makedirs(os.path.dirname(dst), exist_ok=True)
    req = urllib.request.Request(url, headers=UA)
    with urllib.request.urlopen(req, timeout=60) as resp:
        data = resp.read()
    with open(dst, "wb") as f:
        f.write(data)
    print(f"  + {os.path.relpath(dst, CACHE)} ({len(data)/1024:.0f} KB)")


def pick_tex_entry(section: dict, res: str = "2k") -> dict | None:
    if res not in section:
        return None
    node = section[res]
    for fmt in ("jpg", "png", "exr"):
        if fmt in node:
            return node[fmt]
    return None


def main() -> None:
    for hid in HDRIS:
        data = fetch_json(f"https://api.polyhaven.com/files/{hid}")
        entry = data.get("hdri", {}).get("2k", {}).get("hdr") or data.get("hdri", {}).get("2k", {}).get("exr")
        if not entry:
            raise RuntimeError(f"No 2k hdri for {hid}")
        ext = "hdr" if "hdr" in data.get("hdri", {}).get("2k", {}) else "exr"
        download_file(entry["url"], os.path.join(CACHE, "hdris", f"{hid}.{ext}"))

    for tid in TEXTURES:
        data = fetch_json(f"https://api.polyhaven.com/files/{tid}")
        for map_key in ("Diffuse", "nor_gl", "Rough", "Displacement"):
            sec = data.get(map_key)
            if not sec:
                continue
            entry = pick_tex_entry(sec, "2k") or pick_tex_entry(sec, "1k")
            if not entry:
                continue
            ext = os.path.splitext(entry["url"])[1] or ".jpg"
            download_file(entry["url"], os.path.join(CACHE, "textures", tid, f"{map_key}{ext}"))

    for mid in MODELS:
        data = fetch_json(f"https://api.polyhaven.com/files/{mid}")
        gltf_node = data.get("gltf", {}).get("2k", {}).get("gltf") or data.get("gltf", {}).get("1k", {}).get("gltf")
        if not gltf_node:
            raise RuntimeError(f"No gltf for {mid}")
        base_dir = os.path.join(CACHE, "models", mid)
        main_name = os.path.basename(gltf_node["url"])
        download_file(gltf_node["url"], os.path.join(base_dir, main_name))
        for rel_path, inc in (gltf_node.get("include") or {}).items():
            download_file(inc["url"], os.path.join(base_dir, rel_path))

    print("ALL POLYHAVEN ASSETS CACHED")


if __name__ == "__main__":
    main()
