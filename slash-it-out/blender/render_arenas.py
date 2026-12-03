# Headless Blender 5.2 AAA renderer using cached PolyHaven CC0 HDRIs, 2K PBR maps, and 3D models.
# Renders 6 arena backdrops (1600x900 Cycles OPTIX/CUDA) + 2 PBR UI textures (512x512).
# Optional filter: --only <comma-separated task names> (e.g. --only forest-normal,tech-rage).
import glob
import math
import os
import random
import sys
import bpy
from mathutils import Vector

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
CACHE = os.path.join(ROOT, "blender", "cache")
OUT_DIR = os.path.join(ROOT, "public", "art")
os.makedirs(OUT_DIR, exist_ok=True)


def clear_scene():
    bpy.ops.wm.read_factory_settings(use_empty=True)


def get_node_tree(id_block):
    """Return an ID block's node tree without re-triggering Blender 5.2 use_nodes warnings."""
    if id_block.node_tree is None:
        id_block.use_nodes = True
    return id_block.node_tree


def setup_render(width=1600, height=900, transparent=False, samples=24, exposure=-0.35):
    sc = bpy.context.scene
    try:
        sc.render.engine = "CYCLES"
        prefs = bpy.context.preferences.addons["cycles"].preferences
        prefs.refresh_devices()
        chosen_backend = None
        for backend in ("OPTIX", "CUDA"):
            try:
                prefs.compute_device_type = backend
                prefs.refresh_devices()
                gpus = [d for d in prefs.devices if d.type == backend]
                if gpus:
                    for d in prefs.devices:
                        d.use = d.type == backend
                    sc.cycles.device = "GPU"
                    chosen_backend = backend
                    break
            except Exception:
                pass
        if not chosen_backend:
            sc.cycles.device = "CPU"
        sc.cycles.samples = samples
        sc.cycles.use_adaptive_sampling = True
        sc.cycles.use_denoising = True
        try:
            sc.cycles.denoiser = "OPTIX" if chosen_backend == "OPTIX" else "OPENIMAGEDENOISE"
        except Exception:
            pass
        sc.cycles.max_bounces = 4
        sc.cycles.diffuse_bounces = 1
        sc.cycles.glossy_bounces = 2
        sc.cycles.transparent_max_bounces = 4
        print(f"[render] engine=CYCLES device={sc.cycles.device} samples={sc.cycles.samples}", flush=True)
    except Exception:
        sc.render.engine = "BLENDER_EEVEE"
        print("[render] engine=BLENDER_EEVEE", flush=True)

    sc.render.resolution_x = width
    sc.render.resolution_y = height
    sc.render.resolution_percentage = 100
    sc.render.film_transparent = transparent
    sc.render.image_settings.file_format = "PNG"
    sc.render.image_settings.color_mode = "RGBA" if transparent else "RGB"
    sc.view_settings.view_transform = "AgX" if hasattr(sc.view_settings, "view_transform") else "Filmic"
    try:
        sc.view_settings.look = "AgX - Medium High Contrast"
    except Exception:
        pass
    sc.view_settings.exposure = exposure


def find_file(folder, prefix):
    matches = sorted(glob.glob(os.path.join(folder, f"{prefix}.*")))
    return matches[0] if matches else None


def load_image(path, colorspace="sRGB"):
    img = bpy.data.images.load(path, check_existing=True)
    img.colorspace_settings.name = colorspace
    return img


def set_hdri_world(hdri_id=None, strength=0.65, rot_z=0.0, sky_fallback=(0.02, 0.04, 0.08),
                   tint=None):
    sc = bpy.context.scene
    w = bpy.data.worlds.new("World")
    sc.world = w
    nt = get_node_tree(w)
    nt.nodes.clear()
    out = nt.nodes.new("ShaderNodeOutputWorld")
    bg = nt.nodes.new("ShaderNodeBackground")
    bg.inputs["Strength"].default_value = strength

    hdr_path = find_file(os.path.join(CACHE, "hdris"), hdri_id) if hdri_id else None
    if hdr_path:
        tc = nt.nodes.new("ShaderNodeTexCoord")
        mp = nt.nodes.new("ShaderNodeMapping")
        mp.inputs["Rotation"].default_value = (0.0, 0.0, rot_z)
        env = nt.nodes.new("ShaderNodeTexEnvironment")
        env.image = load_image(hdr_path, "Linear Rec.709" if hdr_path.lower().endswith((".hdr", ".exr")) else "sRGB")
        nt.links.new(tc.outputs["Generated"], mp.inputs["Vector"])
        nt.links.new(mp.outputs["Vector"], env.inputs["Vector"])
        if tint:
            mix = nt.nodes.new("ShaderNodeMix")
            mix.data_type = "RGBA"
            mix.blend_type = "MULTIPLY"
            mix.inputs["Factor"].default_value = 0.85
            mix.inputs["B"].default_value = (*tint, 1.0)
            nt.links.new(env.outputs["Color"], mix.inputs["A"])
            nt.links.new(mix.outputs["Result"], bg.inputs["Color"])
        else:
            nt.links.new(env.outputs["Color"], bg.inputs["Color"])
    else:
        bg.inputs["Color"].default_value = (*sky_fallback, 1.0)

    nt.links.new(bg.outputs["Background"], out.inputs["Surface"])


def add_atmosphere_compositor(mist_color, mist_strength=0.45, glare_threshold=1.2):
    """Fast depth-mist + subtle fog-glow bloom via Blender 5.2 compositing_node_group."""
    try:
        sc = bpy.context.scene
        bpy.context.view_layer.use_pass_mist = True
        if sc.world:
            sc.world.mist_settings.use_mist = True
            sc.world.mist_settings.start = 7.0
            sc.world.mist_settings.depth = 28.0
            sc.world.mist_settings.falloff = "QUADRATIC"
        sc.render.use_compositing = True
        ng = bpy.data.node_groups.new("ArenaCompositor", "CompositorNodeTree")
        sc.compositing_node_group = ng
        ng.interface.new_socket("Image", in_out="OUTPUT", socket_type="NodeSocketColor")

        rl = ng.nodes.new("CompositorNodeRLayers")
        out = ng.nodes.new("NodeGroupOutput")

        mul = ng.nodes.new("ShaderNodeMath")
        mul.operation = "MULTIPLY"
        mul.inputs[1].default_value = mist_strength
        ng.links.new(rl.outputs["Mist"], mul.inputs[0])

        mix_mist = ng.nodes.new("ShaderNodeMix")
        mix_mist.data_type = "RGBA"
        mix_mist.blend_type = "MIX"
        mix_mist.clamp_factor = True
        mix_mist.inputs["B"].default_value = (*mist_color, 1.0)
        ng.links.new(mul.outputs["Value"], mix_mist.inputs["Factor"])
        ng.links.new(rl.outputs["Image"], mix_mist.inputs["A"])

        glare = ng.nodes.new("CompositorNodeGlare")
        glare.inputs["Type"].default_value = "Fog Glow"
        glare.inputs["Quality"].default_value = "Medium"
        glare.inputs["Threshold"].default_value = glare_threshold
        glare.inputs["Strength"].default_value = 0.28
        glare.inputs["Size"].default_value = 0.5
        ng.links.new(mix_mist.outputs["Result"], glare.inputs["Image"])
        ng.links.new(glare.outputs["Image"], out.inputs["Image"])
    except Exception as e:
        print(f"[compositor] skipped: {e}", flush=True)


def make_polyhaven_pbr(name, tex_id, scale=1.0, tint=None, tint_fac=0.5, rough_offset=0.0,
                       normal_strength=1.25, metallic=0.0, clearcoat=0.0, lava_cracks=False):
    tdir = os.path.join(CACHE, "textures", tex_id)
    m = bpy.data.materials.new(name)
    nt = get_node_tree(m)
    nt.nodes.clear()
    out = nt.nodes.new("ShaderNodeOutputMaterial")
    bsdf = nt.nodes.new("ShaderNodeBsdfPrincipled")
    bsdf.inputs["Metallic"].default_value = metallic
    if "Coat Weight" in bsdf.inputs:
        bsdf.inputs["Coat Weight"].default_value = clearcoat
        bsdf.inputs["Coat Roughness"].default_value = 0.12

    tc = nt.nodes.new("ShaderNodeTexCoord")
    mp = nt.nodes.new("ShaderNodeMapping")
    mp.inputs["Scale"].default_value = (scale, scale, scale)
    nt.links.new(tc.outputs["Object"], mp.inputs["Vector"])

    diff_p = find_file(tdir, "Diffuse")
    if diff_p:
        tex_d = nt.nodes.new("ShaderNodeTexImage")
        tex_d.image = load_image(diff_p, "sRGB")
        tex_d.projection = "BOX"
        tex_d.projection_blend = 0.25
        nt.links.new(mp.outputs["Vector"], tex_d.inputs["Vector"])
        if tint:
            mix = nt.nodes.new("ShaderNodeMix")
            mix.data_type = "RGBA"
            mix.blend_type = "MULTIPLY"
            mix.inputs["Factor"].default_value = tint_fac
            mix.inputs["B"].default_value = (*tint, 1.0)
            nt.links.new(tex_d.outputs["Color"], mix.inputs["A"])
            nt.links.new(mix.outputs["Result"], bsdf.inputs["Base Color"])
        else:
            nt.links.new(tex_d.outputs["Color"], bsdf.inputs["Base Color"])

    rough_p = find_file(tdir, "Rough")
    if rough_p:
        tex_r = nt.nodes.new("ShaderNodeTexImage")
        tex_r.image = load_image(rough_p, "Non-Color")
        tex_r.projection = "BOX"
        tex_r.projection_blend = 0.25
        nt.links.new(mp.outputs["Vector"], tex_r.inputs["Vector"])
        if abs(rough_offset) > 1e-3:
            add_r = nt.nodes.new("ShaderNodeMath")
            add_r.operation = "ADD"
            add_r.use_clamp = True
            add_r.inputs[1].default_value = rough_offset
            nt.links.new(tex_r.outputs["Color"], add_r.inputs[0])
            nt.links.new(add_r.outputs["Value"], bsdf.inputs["Roughness"])
        else:
            nt.links.new(tex_r.outputs["Color"], bsdf.inputs["Roughness"])

    nor_p = find_file(tdir, "nor_gl")
    if nor_p:
        tex_n = nt.nodes.new("ShaderNodeTexImage")
        tex_n.image = load_image(nor_p, "Non-Color")
        tex_n.projection = "BOX"
        tex_n.projection_blend = 0.25
        nmap = nt.nodes.new("ShaderNodeNormalMap")
        nmap.inputs["Strength"].default_value = normal_strength
        nt.links.new(mp.outputs["Vector"], tex_n.inputs["Vector"])
        nt.links.new(tex_n.outputs["Color"], nmap.inputs["Color"])
        nt.links.new(nmap.outputs["Normal"], bsdf.inputs["Normal"])

    if lava_cracks:
        vor = nt.nodes.new("ShaderNodeTexVoronoi")
        vor.feature = "DISTANCE_TO_EDGE"
        vor.inputs["Scale"].default_value = 0.65
        noise = nt.nodes.new("ShaderNodeTexNoise")
        noise.inputs["Scale"].default_value = 0.9
        noise.inputs["Detail"].default_value = 6.0
        mix_c = nt.nodes.new("ShaderNodeMix")
        mix_c.data_type = "FLOAT"
        mix_c.inputs["Factor"].default_value = 0.35
        ramp = nt.nodes.new("ShaderNodeValToRGB")
        ramp.color_ramp.elements[0].position = 0.0
        ramp.color_ramp.elements[0].color = (1.0, 0.35, 0.02, 1.0)
        ramp.color_ramp.elements[1].position = 0.13
        ramp.color_ramp.elements[1].color = (0.0, 0.0, 0.0, 1.0)
        eramp = nt.nodes.new("ShaderNodeValToRGB")
        eramp.color_ramp.elements[0].position = 0.0
        eramp.color_ramp.elements[0].color = (1.0, 1.0, 1.0, 1.0)
        eramp.color_ramp.elements[1].position = 0.13
        eramp.color_ramp.elements[1].color = (0.0, 0.0, 0.0, 1.0)
        emul = nt.nodes.new("ShaderNodeMath")
        emul.operation = "MULTIPLY"
        emul.inputs[1].default_value = 5.0
        nt.links.new(tc.outputs["Object"], vor.inputs["Vector"])
        nt.links.new(tc.outputs["Object"], noise.inputs["Vector"])
        nt.links.new(vor.outputs["Distance"], mix_c.inputs["A"])
        nt.links.new(noise.outputs["Fac"], mix_c.inputs["B"])
        nt.links.new(mix_c.outputs["Result"], ramp.inputs["Fac"])
        nt.links.new(mix_c.outputs["Result"], eramp.inputs["Fac"])
        nt.links.new(ramp.outputs["Color"], bsdf.inputs["Emission Color"])
        nt.links.new(eramp.outputs["Color"], emul.inputs[0])
        nt.links.new(emul.outputs["Value"], bsdf.inputs["Emission Strength"])

    nt.links.new(bsdf.outputs["BSDF"], out.inputs["Surface"])
    return m


def make_emissive(name, color, strength=3.0):
    m = bpy.data.materials.new(name)
    nt = get_node_tree(m)
    nt.nodes.clear()
    out = nt.nodes.new("ShaderNodeOutputMaterial")
    bsdf = nt.nodes.new("ShaderNodeBsdfPrincipled")
    bsdf.inputs["Base Color"].default_value = (*color, 1.0)
    bsdf.inputs["Emission Color"].default_value = (*color, 1.0)
    bsdf.inputs["Emission Strength"].default_value = strength
    bsdf.inputs["Roughness"].default_value = 0.2
    nt.links.new(bsdf.outputs["BSDF"], out.inputs["Surface"])
    return m


def make_metal(name, color, rough=0.25, metallic=0.92):
    m = bpy.data.materials.new(name)
    nt = get_node_tree(m)
    nt.nodes.clear()
    out = nt.nodes.new("ShaderNodeOutputMaterial")
    bsdf = nt.nodes.new("ShaderNodeBsdfPrincipled")
    bsdf.inputs["Base Color"].default_value = (*color, 1.0)
    bsdf.inputs["Metallic"].default_value = metallic
    bsdf.inputs["Roughness"].default_value = rough
    nt.links.new(bsdf.outputs["BSDF"], out.inputs["Surface"])
    return m


def import_polyhaven_model(model_id):
    mdir = os.path.join(CACHE, "models", model_id)
    matches = sorted(glob.glob(os.path.join(mdir, "*.gltf")))
    if not matches:
        raise RuntimeError(f"Missing cached gltf for {model_id}")
    gltf = matches[0]
    before = set(bpy.data.objects)
    bpy.ops.import_scene.gltf(filepath=gltf)
    added = [o for o in bpy.data.objects if o not in before]
    # Keep only mesh objects (or top-level empties/meshes cleanly)
    meshes = [o for o in added if o.type == "MESH"]
    for o in meshes:
        o.hide_render = True
        o.location = (0, 0, -500)
    return meshes


def place_mesh_copy(src_obj, name, loc, scale=1.0, rot=(0, 0, 0), mat_override=None):
    ob = src_obj.copy()
    ob.data = src_obj.data.copy() if mat_override else src_obj.data
    ob.name = name
    ob.hide_render = False
    ob.location = loc
    if isinstance(scale, (int, float)):
        ob.scale = (scale, scale, scale)
    else:
        ob.scale = scale
    ob.rotation_euler = rot
    bpy.context.collection.objects.link(ob)
    if mat_override:
        ob.data.materials.clear()
        ob.data.materials.append(mat_override)
    return ob


def add_camera(loc, target, lens=28.0, dof_dist=None, fstop=4.0):
    cd = bpy.data.cameras.new("Cam")
    cd.lens = lens
    cd.clip_end = 500.0
    if dof_dist:
        cd.dof.use_dof = True
        cd.dof.focus_distance = dof_dist
        cd.dof.aperture_fstop = fstop
    cam = bpy.data.objects.new("Cam", cd)
    bpy.context.collection.objects.link(cam)
    cam.location = loc
    cam.rotation_euler = (Vector(target) - Vector(loc)).to_track_quat("-Z", "Y").to_euler()
    bpy.context.scene.camera = cam
    return cam


def add_light(name, kind, loc, energy, color, size=2.0, target=None):
    ld = bpy.data.lights.new(name, type=kind)
    ld.energy = energy
    ld.color = color
    if kind == "AREA":
        ld.size = size
    elif kind == "POINT":
        ld.shadow_soft_size = size
    elif kind == "SUN":
        ld.angle = math.radians(4.0)
    ob = bpy.data.objects.new(name, ld)
    bpy.context.collection.objects.link(ob)
    ob.location = loc
    if target is not None:
        ob.rotation_euler = (Vector(target) - Vector(loc)).to_track_quat("-Z", "Y").to_euler()
    return ob


def add_box(name, size, loc, mat, rot=(0, 0, 0), bevel=0.04):
    bpy.ops.mesh.primitive_cube_add(size=1.0, location=loc, rotation=rot)
    ob = bpy.context.active_object
    ob.name = name
    ob.scale = size
    bpy.ops.object.transform_apply(scale=True)
    if bevel > 0:
        mod = ob.modifiers.new("Bevel", "BEVEL")
        mod.width = bevel
        mod.segments = 2
    ob.data.materials.append(mat)
    return ob


def add_cylinder(name, r, h, loc, mat, segs=24, rot=(0, 0, 0)):
    bpy.ops.mesh.primitive_cylinder_add(vertices=segs, radius=r, depth=h, location=loc, rotation=rot)
    ob = bpy.context.active_object
    ob.name = name
    ob.data.materials.append(mat)
    return ob


def add_ruined_column(name, loc, height, mat, rune_mat, broken=False):
    """Sculpted ancient temple column with stepped plinth, fluted stone shaft, bronze/rune collar & capital."""
    x, y, z = loc
    add_box(f"{name}_Base1", (1.6, 1.6, 0.35), (x, y, z + 0.175), mat, bevel=0.05)
    add_box(f"{name}_Base2", (1.3, 1.3, 0.25), (x, y, z + 0.47), mat, bevel=0.04)
    # Fluted drum shaft
    bpy.ops.mesh.primitive_cylinder_add(vertices=16, radius=0.52, depth=height, location=(x, y, z + 0.6 + height / 2))
    col = bpy.context.active_object
    col.name = f"{name}_Shaft"
    col.data.materials.append(mat)
    # Decorative stone/rune bands
    for rz in (1.8, 3.6):
        if rz < height:
            bpy.ops.mesh.primitive_torus_add(major_radius=0.53, minor_radius=0.04, location=(x, y, z + 0.6 + rz))
            t = bpy.context.active_object
            t.name = f"{name}_Ring_{rz}"
            t.data.materials.append(rune_mat)
    if not broken:
        top_z = z + 0.6 + height
        add_box(f"{name}_Cap1", (1.35, 1.35, 0.3), (x, y, top_z + 0.15), mat, bevel=0.05)
        add_box(f"{name}_Cap2", (1.7, 1.7, 0.35), (x, y, top_z + 0.45), mat, bevel=0.06)
    else:
        col.rotation_euler = (0.08, -0.05, 0.2)


def add_twisted_vine(name, pts, radius, mat):
    curve_data = bpy.data.curves.new(name, type="CURVE")
    curve_data.dimensions = "3D"
    curve_data.bevel_depth = radius
    curve_data.bevel_resolution = 5
    spline = curve_data.splines.new("NURBS")
    spline.points.add(len(pts) - 1)
    for i, (px, py, pz) in enumerate(pts):
        spline.points[i].co = (px, py, pz, 1.0)
    spline.use_endpoint_u = True
    ob = bpy.data.objects.new(name, curve_data)
    bpy.context.collection.objects.link(ob)
    ob.data.materials.append(mat)
    return ob


def render_to(filename):
    path = os.path.join(OUT_DIR, filename)
    bpy.context.scene.render.filepath = path
    bpy.ops.render.render(write_still=True)
    print(f"Rendered {filename}")


# ------------------------------------------------------------------ 1. ACT I: ANCIENT SNAKE TEMPLE & NEST
def build_forest(raged: bool):
    clear_scene()
    setup_render(1600, 900, transparent=False, samples=24, exposure=-0.25 if raged else -0.15)
    set_hdri_world(
        "dark_autumn_forest" if raged else "forest_cave",
        strength=0.38 if raged else 0.78,
        rot_z=0.5,
        tint=(0.25, 0.95, 0.45) if raged else (0.78, 0.95, 0.80),
    )
    add_atmosphere_compositor((0.05, 0.34, 0.14) if raged else (0.06, 0.16, 0.10), 0.35 if raged else 0.25, 1.1)
    add_camera((0.0, -11.4, 2.25), (0.0, 3.0, 2.3), lens=26.0, dof_dist=13.5, fstop=5.6)

    floor_mat = make_polyhaven_pbr("SlateFloor", "slate_floor_02", scale=0.35, tint=(0.55, 0.68, 0.52), tint_fac=0.45, rough_offset=0.05, normal_strength=1.4)
    dais_mat = make_polyhaven_pbr("MossySandstone", "mossy_sandstone", scale=0.45, tint=(0.72, 0.78, 0.65), tint_fac=0.35, normal_strength=1.35)
    pillar_mat = make_polyhaven_pbr("RuinedWall", "rustic_stone_wall_02", scale=0.55, tint=(0.68, 0.72, 0.62), tint_fac=0.38, normal_strength=1.5)
    bronze = make_metal("AncientBronze", (0.55, 0.38, 0.16), rough=0.34, metallic=0.88)
    jade_rune = make_emissive("JadeRune", (0.08, 0.92, 0.30), strength=1.9 if raged else 0.55)
    ember_fire = make_emissive("BrazierFire", (1.0, 0.14, 0.005) if not raged else (0.04, 1.0, 0.16), strength=4.2)
    ember_coals = make_emissive("BrazierCoals", (0.65, 0.06, 0.002) if not raged else (0.02, 0.48, 0.08), strength=1.8)
    vine_mat = make_polyhaven_pbr("VineBark", "rustic_stone_wall_02", scale=0.9, tint=(0.24, 0.20, 0.12), tint_fac=0.8, normal_strength=1.2)

    # Compact mossy temple courtyard floor framed cleanly before the forest canopy horizon
    bpy.ops.mesh.primitive_grid_add(x_subdivisions=40, y_subdivisions=40, size=22, location=(0, 2.5, 0))
    ground = bpy.context.active_object
    ground.name = "CourtyardFloor"
    ground.data.materials.append(floor_mat)

    # Tiered ancient octagonal sanctuary dais
    add_cylinder("DaisBase", 5.8, 0.35, (0, 2.4, 0.175), dais_mat, segs=12)
    add_cylinder("DaisMid", 4.6, 0.28, (0, 2.4, 0.48), dais_mat, segs=12)
    bpy.ops.mesh.primitive_torus_add(major_radius=4.15, minor_radius=0.055, location=(0, 2.4, 0.63))
    ring = bpy.context.active_object
    ring.data.materials.append(jade_rune if raged else bronze)

    # Ruined & intact ancient stone temple pillars
    pillars = [
        (-5.2, -1.8, 6.8, False), (5.2, -1.8, 6.8, False),
        (-6.4, 3.2, 5.2, True), (6.4, 3.2, 7.2, False),
        (-5.0, 8.2, 7.6, False), (5.0, 8.2, 7.6, False),
        (-8.6, 12.0, 6.2, True), (8.6, 12.0, 7.8, False),
    ]
    for i, (px, py, ph, brk) in enumerate(pillars):
        add_ruined_column(f"Col_{i}", (px, py, 0.0), ph, pillar_mat, jade_rune if raged else bronze, broken=brk)

    # Grand Snake Temple Stone Gateway + Sculpted Coiled Serpent Crest
    add_box("GatePillarL", (1.9, 1.9, 7.8), (-3.7, 9.5, 3.9), pillar_mat, bevel=0.08)
    add_box("GatePillarR", (1.9, 1.9, 7.8), (3.7, 9.5, 3.9), pillar_mat, bevel=0.08)
    add_box("GateLintel", (10.4, 2.2, 1.6), (0, 9.5, 8.4), dais_mat, bevel=0.10)
    add_box("GatePediment", (7.4, 2.4, 1.3), (0, 9.5, 9.7), pillar_mat, bevel=0.08)
    # Coiled 3D serpent guardian emblem above gateway
    for c in range(3):
        bpy.ops.mesh.primitive_torus_add(major_radius=1.55 - c * 0.35, minor_radius=0.16 - c * 0.02, location=(0, 8.35 - c * 0.1, 8.3), rotation=(math.pi / 2, 0, 0))
        coil = bpy.context.active_object
        coil.data.materials.append(jade_rune if (raged and c == 1) else bronze)

    # Organic twisted serpent-nest vines & roots framing the dais and pillars
    rng = random.Random(101)
    for v in range(8):
        ang0 = -math.pi * 0.7 + v * 0.65
        pts = []
        for s in range(9):
            a = ang0 + s * 0.28
            rad = 5.3 + 0.55 * math.sin(s * 1.1 + v)
            pts.append((math.cos(a) * rad, 2.4 + math.sin(a) * rad, 0.14 + 0.18 * abs(math.sin(s * 0.8 + v))))
        add_twisted_vine(f"NestVine_{v}", pts, 0.11 + (v % 3) * 0.04, vine_mat)

    # Organic curved hanging jungle vines from lintel & columns
    for hv in range(7):
        hx = -4.2 + hv * 1.4
        pts = [(hx, 8.5, 8.2), (hx + 0.18, 8.3, 6.8), (hx - 0.14, 8.15, 5.4), (hx + 0.12, 8.2, 4.1), (hx - 0.05, 8.25, 3.0 + (hv % 2) * 0.8)]
        add_twisted_vine(f"HangVine_{hv}", pts, 0.045, vine_mat)

    # Import & scatter real PolyHaven 3D photogrammetry rocks, ferns & fallen logs
    rocks = import_polyhaven_model("rock_moss_set_01")
    ferns = import_polyhaven_model("fern_02")
    logs = import_polyhaven_model("dead_tree_trunk_02")

    rock_spots = [
        (-6.2, -3.5, 0.9), (6.4, -3.2, 0.85), (-7.8, 1.5, 1.15), (7.6, 2.2, 1.1),
        (-8.4, 5.2, 1.5), (8.4, 5.4, 1.5), (-11.0, 9.0, 1.8), (11.0, 9.0, 1.8),
        (-4.6, 6.8, 0.85), (4.8, 6.6, 0.9), (0.0, 12.5, 1.3),
        (-7.5, 11.5, 1.7), (-3.2, 12.2, 1.4), (3.2, 12.2, 1.4), (7.5, 11.5, 1.7),
        (-11.5, 12.0, 2.0), (11.5, 12.0, 2.0),
    ]
    for i, (rx, ry, sc) in enumerate(rock_spots):
        if rocks:
            place_mesh_copy(rocks[i % len(rocks)], f"MossRock_{i}", (rx, ry, 0.0), scale=sc, rot=(0, 0, rng.uniform(0, 6.28)))

    fern_spots = [
        (-4.2, -5.0, 1.35), (4.3, -4.8, 1.3), (-5.8, -1.0, 1.45), (5.7, -0.8, 1.45),
        (-8.5, 4.5, 1.6), (8.5, 4.5, 1.6), (-3.5, 5.2, 1.35), (3.8, 5.4, 1.35),
        (-6.8, 6.0, 1.6), (6.8, 6.2, 1.6), (-9.2, 9.8, 1.8), (9.2, 9.8, 1.8),
        (-5.6, 11.4, 1.9), (0.0, 11.8, 1.85), (5.6, 11.4, 1.9),
    ]
    for i, (fx, fy, sc) in enumerate(fern_spots):
        if ferns:
            place_mesh_copy(ferns[i % len(ferns)], f"JungleFern_{i}", (fx, fy, 0.02), scale=sc, rot=(0, 0, rng.uniform(0, 6.28)))

    if logs:
        place_mesh_copy(logs[0], "FallenLog_L", (-7.4, 5.5, 0.18), scale=1.15, rot=(0.05, 0.0, 0.7))
        place_mesh_copy(logs[0], "FallenLog_R", (7.8, 7.2, 0.22), scale=1.3, rot=(-0.04, 0.0, -0.85))

    # Carved Fire Braziers flanking the sanctuary with glowing coal bed and varied flame tongues
    flame_specs = [
        (0.0, 0.0, 0.18, 0.62, (0.08, -0.05, 0.0)),
        (0.14, 0.04, 0.12, 0.44, (-0.12, 0.16, 0.3)),
        (-0.13, 0.06, 0.13, 0.48, (0.14, -0.18, -0.4)),
        (0.05, -0.14, 0.11, 0.38, (-0.18, -0.10, 0.5)),
        (-0.08, -0.12, 0.10, 0.34, (0.10, 0.20, -0.2)),
    ]
    for sx in (-4.1, 4.1):
        add_cylinder(f"BrazBase_{sx}", 0.45, 1.05, (sx, 0.6, 0.52), pillar_mat, segs=8)
        add_cylinder(f"BrazBowl_{sx}", 0.55, 0.24, (sx, 0.6, 1.10), bronze, segs=12)
        add_cylinder(f"BrazCoal_{sx}", 0.40, 0.08, (sx, 0.6, 1.21), ember_coals, segs=12)
        for fi, (dx, dy, r1, depth, tilt) in enumerate(flame_specs):
            bpy.ops.mesh.primitive_cone_add(
                vertices=10,
                radius1=r1,
                radius2=0.008,
                depth=depth,
                location=(sx + dx, 0.6 + dy, 1.21 + depth * 0.42),
                rotation=tilt,
            )
            fl = bpy.context.active_object
            fl.name = f"BrazFlame_{sx}_{fi}"
            fl.data.materials.append(ember_fire)
        add_light(f"BrazGlow_{sx}", "POINT", (sx, 0.6, 1.65), 210.0 if raged else 160.0, (0.18, 1.0, 0.36) if raged else (1.0, 0.52, 0.14), size=0.5)

    # Dramatic Jungle Temple Shafts & Rim Lighting
    add_light("CanopySun", "SUN", (-7, -6, 14), 2.8 if not raged else 1.8, (0.88, 1.0, 0.76) if not raged else (0.35, 1.0, 0.50), target=(0, 2.5, 1.5))
    add_light("GateRim", "AREA", (0, 13.0, 6.5), 1100.0 if raged else 450.0, (0.14, 0.98, 0.40) if raged else (0.45, 0.85, 0.55), size=6.0, target=(0, 2.5, 1.5))

    render_to("arena-forest-rage.png" if raged else "arena-forest-normal.png")


# ------------------------------------------------------------------ 2. ACT II: VOLCANIC LAVA MOUNTAIN
def build_lava(raged: bool):
    clear_scene()
    setup_render(1600, 900, transparent=False, samples=24, exposure=-0.72 if raged else -0.65)
    # Fiery volcanic sky gradient instead of flat black
    sc = bpy.context.scene
    w = bpy.data.worlds.new("VolcanoWorld")
    sc.world = w
    nt_w = get_node_tree(w)
    nt_w.nodes.clear()
    w_out = nt_w.nodes.new("ShaderNodeOutputWorld")
    w_bg = nt_w.nodes.new("ShaderNodeBackground")
    w_tc = nt_w.nodes.new("ShaderNodeTexCoord")
    w_sep = nt_w.nodes.new("ShaderNodeSeparateXYZ")
    w_ramp = nt_w.nodes.new("ShaderNodeValToRGB")
    w_ramp.color_ramp.elements[0].position = 0.02
    w_ramp.color_ramp.elements[0].color = (0.35, 0.06, 0.01, 1.0) if raged else (0.14, 0.03, 0.01, 1.0)
    w_ramp.color_ramp.elements[1].position = 0.55
    w_ramp.color_ramp.elements[1].color = (0.04, 0.008, 0.004, 1.0)
    nt_w.links.new(w_tc.outputs["Generated"], w_sep.inputs["Vector"])
    nt_w.links.new(w_sep.outputs["Z"], w_ramp.inputs["Fac"])
    nt_w.links.new(w_ramp.outputs["Color"], w_bg.inputs["Color"])
    w_bg.inputs["Strength"].default_value = 1.0
    nt_w.links.new(w_bg.outputs["Background"], w_out.inputs["Surface"])
    add_atmosphere_compositor((0.36, 0.07, 0.01) if raged else (0.14, 0.04, 0.015), 0.35 if raged else 0.25, 1.2)
    add_camera((0.0, -11.8, 2.5), (0.0, 3.0, 2.3), lens=25.0, dof_dist=14.0, fstop=6.3)

    charred_rock = make_polyhaven_pbr("CharredBasalt", "rock_face_03", scale=0.22, tint=(0.20, 0.15, 0.14), tint_fac=0.82, rough_offset=0.1, normal_strength=1.6, lava_cracks=raged)

    # Realistic cooled black crust + deep glowing molten lava ocean
    lava_ocean = bpy.data.materials.new("MoltenCrust")
    nt = get_node_tree(lava_ocean)
    nt.nodes.clear()
    out = nt.nodes.new("ShaderNodeOutputMaterial")
    bsdf = nt.nodes.new("ShaderNodeBsdfPrincipled")
    bsdf.inputs["Roughness"].default_value = 0.7
    tc = nt.nodes.new("ShaderNodeTexCoord")
    noise = nt.nodes.new("ShaderNodeTexNoise")
    noise.inputs["Scale"].default_value = 0.45
    noise.inputs["Detail"].default_value = 8.0
    noise.inputs["Distortion"].default_value = 1.8
    vor = nt.nodes.new("ShaderNodeTexVoronoi")
    vor.feature = "DISTANCE_TO_EDGE"
    vor.inputs["Scale"].default_value = 0.65
    mixf = nt.nodes.new("ShaderNodeMix")
    mixf.data_type = "FLOAT"
    mixf.inputs["Factor"].default_value = 0.5
    ramp = nt.nodes.new("ShaderNodeValToRGB")
    ramp.color_ramp.elements[0].position = 0.12
    ramp.color_ramp.elements[0].color = (1.0, 0.48, 0.04, 1.0)
    mid = ramp.color_ramp.elements.new(0.28)
    mid.color = (0.85, 0.12, 0.01, 1.0)
    ramp.color_ramp.elements[2].position = 0.42
    ramp.color_ramp.elements[2].color = (0.03, 0.015, 0.012, 1.0)
    eramp = nt.nodes.new("ShaderNodeValToRGB")
    eramp.color_ramp.elements[0].position = 0.10
    eramp.color_ramp.elements[0].color = (1.0, 1.0, 1.0, 1.0)
    eramp.color_ramp.elements[1].position = 0.38
    eramp.color_ramp.elements[1].color = (0.0, 0.0, 0.0, 1.0)
    mul = nt.nodes.new("ShaderNodeMath")
    mul.operation = "MULTIPLY"
    mul.inputs[1].default_value = 3.6 if raged else 2.2
    nt.links.new(tc.outputs["Object"], noise.inputs["Vector"])
    nt.links.new(tc.outputs["Object"], vor.inputs["Vector"])
    nt.links.new(vor.outputs["Distance"], mixf.inputs["A"])
    nt.links.new(noise.outputs["Fac"], mixf.inputs["B"])
    nt.links.new(mixf.outputs["Result"], ramp.inputs["Fac"])
    nt.links.new(mixf.outputs["Result"], eramp.inputs["Fac"])
    nt.links.new(ramp.outputs["Color"], bsdf.inputs["Base Color"])
    nt.links.new(ramp.outputs["Color"], bsdf.inputs["Emission Color"])
    nt.links.new(eramp.outputs["Color"], mul.inputs[0])
    nt.links.new(mul.outputs["Value"], bsdf.inputs["Emission Strength"])
    nt.links.new(bsdf.outputs["BSDF"], out.inputs["Surface"])

    lava_stream = make_emissive("LavaStream", (1.0, 0.24, 0.02), strength=2.3 if raged else 1.6)

    add_box("LavaSea", (80, 80, 0.2), (0, 12, 0.0), lava_ocean, bevel=0.0)
    add_cylinder("CombatIsland", 5.0, 0.65, (0, 2.2, 0.32), charred_rock, segs=14)

    mountains = import_polyhaven_model("mountainside")
    cliffs = import_polyhaven_model("rock_face_01")

    rng = random.Random(777)
    # Glowing volcanic fissures across the real mountainside cliffs (no floating pipe)
    cliff_fissure = make_polyhaven_pbr("VolcanoFissure", "rock_face_03", scale=0.14, tint=(0.14, 0.09, 0.08), tint_fac=0.88, normal_strength=1.5, lava_cracks=True)
    if mountains:
        for i, (mx, my, msc, mrot) in enumerate([(-12, 22, 1.55, 0.3), (0, 24, 1.85, -0.2), (13, 21, 1.5, 0.8)]):
            place_mesh_copy(mountains[i % len(mountains)], f"VolcanoMtn_{i}", (mx, my, -0.5), scale=msc, rot=(0, 0, mrot), mat_override=cliff_fissure)
    if cliffs:
        for i, (cx, cy, csc, crot) in enumerate([(-7.8, 5.5, 1.1, 0.4), (8.2, 5.2, 1.15, -0.5), (-9.5, 11.5, 1.35, 1.1), (9.5, 12.0, 1.3, -1.2), (-6.0, -3.0, 0.75, 0.6), (6.5, -2.5, 0.8, -0.7), (-4.2, -5.8, 0.42, 0.9), (4.6, -5.6, 0.45, -0.4)]):
            place_mesh_copy(cliffs[i % len(cliffs)], f"CalderaCliff_{i}", (cx, cy, -0.2), scale=csc, rot=(0, 0, crot), mat_override=charred_rock)

    if raged:
        for e in range(28):
            ex, ey, ez = rng.uniform(-7.5, 7.5), rng.uniform(-1, 14), rng.uniform(1.0, 7.5)
            add_box(f"Ember_{e}", (0.07, 0.07, 0.12), (ex, ey, ez), lava_stream, rot=(rng.uniform(0, 3), rng.uniform(0, 3), 0), bevel=0.01)

    add_light("MagmaUnder", "AREA", (0, 2.0, 0.8), 380.0 if raged else 210.0, (1.0, 0.32, 0.05), size=9.0, target=(0, 2, 4))
    add_light("CalderaBack", "AREA", (0, 15.0, 7.0), 750.0 if raged else 360.0, (1.0, 0.25, 0.04), size=8.0, target=(0, 2, 1))
    add_light("RimSun", "SUN", (-5, -6, 10), 1.9 if raged else 1.3, (1.0, 0.56, 0.30), target=(0, 3, 1))

    render_to("arena-lava-rage.png" if raged else "arena-lava-normal.png")


# ------------------------------------------------------------------ 3. ACT III: FUTURISTIC CYBER CITY
def build_tech(raged: bool):
    clear_scene()
    setup_render(1600, 900, transparent=False, samples=24, exposure=-0.35 if raged else -0.25)
    set_hdri_world(
        "modern_buildings_night",
        strength=0.22 if raged else 0.34,
        rot_z=0.3,
        tint=(0.85, 0.14, 0.20) if raged else (0.18, 0.42, 0.85),
    )
    add_atmosphere_compositor((0.28, 0.03, 0.06) if raged else (0.04, 0.14, 0.30), 0.34 if raged else 0.25, 1.0)
    add_camera((0.0, -11.5, 2.5), (0.0, 4.0, 2.8), lens=24.0, dof_dist=14.0, fstop=5.6)

    deck_mat = make_polyhaven_pbr("CyberDeck", "metal_plate", scale=0.45, tint=(0.45, 0.50, 0.62), tint_fac=0.55, rough_offset=-0.25, normal_strength=1.1, metallic=0.85, clearcoat=0.65)
    tower_mat = make_polyhaven_pbr("CyberTower", "blue_metal_plate", scale=0.25, tint=(0.20, 0.24, 0.32), tint_fac=0.78, rough_offset=-0.1, metallic=0.88)
    neon_main = make_emissive("NeonMain", (1.0, 0.06, 0.14) if raged else (0.06, 0.78, 1.0), strength=2.8)
    neon_alt = make_emissive("NeonAlt", (1.0, 0.34, 0.04) if raged else (0.58, 0.20, 1.0), strength=2.2)

    # Procedural skyscraper facade mapping (X+Y, Z) onto 2D Brick UVs so vertical walls show window grids
    win_mat = bpy.data.materials.new("SkyscraperWindows")
    nt = get_node_tree(win_mat)
    nt.nodes.clear()
    out = nt.nodes.new("ShaderNodeOutputMaterial")
    bsdf = nt.nodes.new("ShaderNodeBsdfPrincipled")
    bsdf.inputs["Base Color"].default_value = (0.02, 0.025, 0.04, 1.0)
    bsdf.inputs["Metallic"].default_value = 0.88
    bsdf.inputs["Roughness"].default_value = 0.20
    tc = nt.nodes.new("ShaderNodeTexCoord")
    sep = nt.nodes.new("ShaderNodeSeparateXYZ")
    add_xy = nt.nodes.new("ShaderNodeMath")
    add_xy.operation = "ADD"
    comb = nt.nodes.new("ShaderNodeCombineXYZ")
    brick = nt.nodes.new("ShaderNodeTexBrick")
    brick.inputs["Scale"].default_value = 2.2
    brick.inputs["Mortar Size"].default_value = 0.09
    brick.inputs["Brick Width"].default_value = 0.30
    brick.inputs["Row Height"].default_value = 0.22
    brick.inputs["Color1"].default_value = (1.0, 0.16, 0.22, 1.0) if raged else (0.28, 0.85, 1.0, 1.0)
    brick.inputs["Color2"].default_value = (0.04, 0.02, 0.03, 1.0) if raged else (0.04, 0.06, 0.12, 1.0)
    brick.inputs["Mortar"].default_value = (0.0, 0.0, 0.0, 1.0)
    nt.links.new(tc.outputs["Object"], sep.inputs["Vector"])
    nt.links.new(sep.outputs["X"], add_xy.inputs[0])
    nt.links.new(sep.outputs["Y"], add_xy.inputs[1])
    nt.links.new(add_xy.outputs["Value"], comb.inputs["X"])
    nt.links.new(sep.outputs["Z"], comb.inputs["Y"])
    nt.links.new(comb.outputs["Vector"], brick.inputs["Vector"])
    nt.links.new(brick.outputs["Color"], bsdf.inputs["Emission Color"])
    bsdf.inputs["Emission Strength"].default_value = 2.4 if raged else 2.2
    nt.links.new(bsdf.outputs["BSDF"], out.inputs["Surface"])

    # Rain-slicked armored sky-deck & combat octagon
    add_box("SkyDeck", (72, 60, 0.3), (0, 10, -0.15), deck_mat, bevel=0.0)
    add_box("CenterSkylineFill", (7.5, 3.0, 26.0), (-3.4, 24.0, 13.0), win_mat, bevel=0.04)
    add_box("CenterSkylineFill2", (3.6, 2.8, 20.0), (-5.2, 19.5, 10.0), tower_mat, bevel=0.04)
    add_cylinder("CenterPad", 4.6, 0.24, (0, 2.2, 0.12), tower_mat, segs=8)
    bpy.ops.mesh.primitive_torus_add(major_radius=4.7, minor_radius=0.04, location=(0, 2.2, 0.25))
    bpy.context.active_object.data.materials.append(neon_main)
    bpy.ops.mesh.primitive_torus_add(major_radius=3.5, minor_radius=0.025, location=(0, 2.2, 0.26))
    bpy.context.active_object.data.materials.append(neon_alt)

    # Sleek armored foreground guard pylons with crisp recessed neon accent strips (no giant white slabs)
    for sx in (-5.6, 5.6):
        for py in (-1.2, 4.2, 9.2):
            add_box(f"Pylon_{sx}_{py}", (0.85, 1.1, 7.6), (sx, py, 3.8), tower_mat, bevel=0.06)
            add_box(f"PylonTrim_{sx}_{py}", (0.06, 0.14, 6.8), (sx - (0.43 if sx > 0 else -0.43), py, 3.8), neon_main, bevel=0.01)
    add_box("PortalTop", (12.0, 1.0, 0.9), (0, 9.2, 7.8), tower_mat, bevel=0.05)
    add_box("PortalLight", (11.0, 0.18, 0.12), (0, 8.72, 7.45), neon_main, bevel=0.01)

    # Dense multi-depth Cyberpunk Skyline (55 terraced towers filling the entire horizon)
    rng = random.Random(2099)
    for i in range(54):
        bx = -30 + i * 1.12 + rng.uniform(-0.2, 0.2)
        by = rng.uniform(15.0, 42.0)
        bw = rng.uniform(1.6, 3.2)
        bd = rng.uniform(1.6, 3.0)
        bh = rng.uniform(12.0, 32.0)
        add_box(f"Tower_{i}", (bw, bd, bh), (bx, by, bh * 0.5), win_mat if i % 3 != 0 else tower_mat, bevel=0.04)
        if bh > 16:
            add_box(f"Spire_{i}", (bw * 0.52, bd * 0.52, bh * 0.28), (bx, by, bh + bh * 0.14), tower_mat, bevel=0.02)
        mat_s = neon_main if (i % 2 == 0 or raged) else neon_alt
        add_box(f"TowerCrown_{i}", (bw * 1.02, bd * 1.02, 0.14), (bx, by, bh + 0.05), mat_s, bevel=0.01)
        if i % 7 == 0:
            add_box(f"HoloFrame_{i}", (bw * 1.15, 0.18, 1.4), (bx, by - bd * 0.55, bh * 0.62), tower_mat, bevel=0.02)
            add_box(f"HoloRim_{i}", (bw * 1.02, 0.20, 0.12), (bx, by - bd * 0.56, bh * 0.62 + 0.58), mat_s, bevel=0.01)

    add_light("CyberKey", "AREA", (-4, -6, 7), 340.0, (0.65, 0.88, 1.0) if not raged else (1.0, 0.32, 0.35), size=5.0, target=(0, 2, 1))
    add_light("CyberRim", "AREA", (0, 14, 6), 880.0 if raged else 560.0, (1.0, 0.08, 0.18) if raged else (0.14, 0.72, 1.0), size=7.0, target=(0, 2, 1))

    render_to("arena-tech-rage.png" if raged else "arena-tech-normal.png")


# ------------------------------------------------------------------ 4. PBR UI PANEL TEXTURES
def build_ui_texture(ancient: bool):
    clear_scene()
    setup_render(512, 512, transparent=False, samples=24, exposure=-0.1)
    set_hdri_world(None, sky_fallback=(0.02, 0.02, 0.02))
    cd = bpy.data.cameras.new("Ortho")
    cd.type = "ORTHO"
    cd.ortho_scale = 3.2
    cam = bpy.data.objects.new("Ortho", cd)
    bpy.context.collection.objects.link(cam)
    cam.location = (0, 0, 5)
    bpy.context.scene.camera = cam

    if ancient:
        mat = make_polyhaven_pbr("UIAncient", "mossy_sandstone", scale=0.8, tint=(0.30, 0.20, 0.10), tint_fac=0.80, normal_strength=1.5)
        add_box("Plane", (4.0, 4.0, 0.2), (0, 0, 0), mat, bevel=0.0)
        add_light("L1", "AREA", (-1.4, 1.4, 4.0), 180.0, (1.0, 0.85, 0.60), size=4.0, target=(0, 0, 0))
        render_to("ui-ancient-tex.png")
    else:
        mat = make_polyhaven_pbr("UITech", "metal_plate", scale=1.4, tint=(0.24, 0.28, 0.34), tint_fac=0.75, rough_offset=-0.15, normal_strength=1.35, metallic=0.88)
        add_box("Plane", (4.0, 4.0, 0.2), (0, 0, 0), mat, bevel=0.0)
        add_light("L1", "AREA", (-1.4, 1.4, 4.0), 180.0, (0.85, 0.94, 1.0), size=4.0, target=(0, 0, 0))
        add_light("L2", "AREA", (1.6, -1.4, 3.5), 80.0, (1.0, 0.22, 0.26), size=3.0, target=(0, 0, 0))
        render_to("ui-futuristic-tex.png")


if __name__ == "__main__":
    tasks = {
        "forest-normal": lambda: build_forest(False),
        "forest-rage": lambda: build_forest(True),
        "lava-normal": lambda: build_lava(False),
        "lava-rage": lambda: build_lava(True),
        "tech-normal": lambda: build_tech(False),
        "tech-rage": lambda: build_tech(True),
        "ui-ancient": lambda: build_ui_texture(True),
        "ui-tech": lambda: build_ui_texture(False),
    }
    only = None
    if "--only" in sys.argv:
        idx = sys.argv.index("--only")
        if idx + 1 >= len(sys.argv) or not sys.argv[idx + 1].strip() or sys.argv[idx + 1].startswith("-"):
            raise SystemExit(f"Usage: --only <comma-separated tasks> (valid: {', '.join(tasks)})")
        requested = [x.strip() for x in sys.argv[idx + 1].split(",") if x.strip()]
        unknown = [x for x in requested if x not in tasks]
        if unknown:
            raise SystemExit(f"Unknown task(s): {', '.join(unknown)} (valid: {', '.join(tasks)})")
        only = set(requested)
    for k, fn in tasks.items():
        if only is None or k in only:
            fn()
    print("ALL POLYHAVEN BLENDER RENDERS COMPLETE")
