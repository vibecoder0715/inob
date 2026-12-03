# Dr. Bonez: an anatomically detailed human skeleton (with ligaments, tendons, muscle strands, and
# white sunglasses) as a VRM 1.0 avatar plus .vrma motions.
#   blender -b --python dr-bonez/blender/build_dr_bonez.py -- dr-bonez/objects/dr-bonez [--preview DIR] [--fast]
#   blender -b --python dr-bonez/blender/build_dr_bonez.py -- dr-bonez/objects/dr-bonez --motions   (only Walk, Dance, LookAround, Spooked)
# Every bone is a rigid mesh parented to a humanoid bone, so the app can click, highlight, pop out
# (detach), and X-ray-fade each anatomical part while the VRM still animates.
# Coordinates: Blender Z up, the skeleton faces -Y, T-pose, height ~1.78 m. Character left = +X.
import sys, os, math
sys.path.insert(0, os.path.join(os.path.dirname(os.path.abspath(__file__)), "..", "..", "tools", "blender"))
import inob_kit as K
import bpy
from mathutils import Vector, Matrix, Quaternion, Euler

ARGS = K.cli_args()
OUT = os.path.abspath(ARGS[0] if ARGS else "dr-bonez/objects/dr-bonez")
PREVIEW = ARGS[ARGS.index("--preview") + 1] if "--preview" in ARGS else None
FAST = "--fast" in ARGS
MODEL_ONLY = "--model" in ARGS        # skip baking and export: procedural materials + preview renders only
MOTIONS_ONLY = "--motions" in ARGS    # rig only: export the new .vrma clips, leave model.vrm alone
RES = 2.0 if FAST else 1.0            # metaball resolution multiplier
TEX = 1024 if FAST else 4096          # main bone atlas size
K.reset(vrm=True)

SIDES = (("l", 1.0), ("r", -1.0))
V = Vector
parts = {}                            # object name -> (bone name, material key)


def reg(ob, bone, mat):
    K.origin_to_center(ob)
    parts[ob.name] = (bone, mat)
    return ob


def mb(name, res=0.003):
    return K.MB(name, res * RES)


def mx(p, s):
    """Mirror an x-coordinate by side sign."""
    return (p[0] * s, p[1], p[2])


# =============================================================== skull, jaw, sunglasses
def build_skull():
    m = mb("skull", 0.0022)
    m.ell((0, 0.002, 1.708), (0.074, 0.084, 0.072))              # cranium vault
    m.ell((0, -0.040, 1.722), (0.062, 0.050, 0.062))             # frontal bone
    m.ell((0, 0.046, 1.688), (0.058, 0.040, 0.050))              # occipital
    for s in (1, -1):
        m.ell((0.058 * s, 0.010, 1.690), (0.018, 0.050, 0.040))  # parietal / temporal
        m.ell((0.064 * s, 0.022, 1.650), (0.010, 0.014, 0.012))  # mastoid
        m.cap((0.050 * s, -0.058, 1.660), (0.068 * s, -0.008, 1.655), 0.0075)  # zygomatic arch
        m.ell((0.048 * s, -0.064, 1.650), (0.018, 0.016, 0.018))  # cheekbone
        m.ball((0.032 * s, -0.086, 1.668), 0.021, neg=True)      # orbit
        m.ball((0.040 * s, -0.072, 1.678), 0.012, neg=True)
    m.cap((-0.048, -0.080, 1.690), (0.048, -0.080, 1.690), 0.0085)  # brow ridge
    m.ell((0, -0.060, 1.626), (0.040, 0.022, 0.026))             # maxilla
    m.ell((0, -0.090, 1.661), (0.009, 0.010, 0.012))             # nasal bones
    m.ell((0, -0.084, 1.637), (0.011, 0.020, 0.018), neg=True)   # nasal aperture (piriform)
    m.ell((0, -0.084, 1.628), (0.014, 0.020, 0.008), neg=True)
    for s in (1, -1):
        m.ell((0.018 * s, -0.086, 1.612), (0.006, 0.006, 0.014))    # canine eminences
    m.ell((0, -0.086, 1.604), (0.032, 0.018, 0.010))             # alveolar ridge (upper teeth sockets)
    skull = m.mesh("skull")
    teeth = []
    for side in (1, -1):
        for i in range(8):
            a = (0.06 + i * 0.10) * math.pi / 2
            x, y = math.sin(a) * 0.044 * side, -0.004 - math.cos(a) * 0.082
            w = 0.0040 if i < 2 else 0.0046 if i < 4 else 0.0058
            teeth.append(K.sphere(f"t{i}{side}", 1.0, (x, y, 1.597), (w, w * 0.85, 0.0078 if i < 3 else 0.0066), seg=14, rings=8))
    return K.join([skull, *teeth], "skull")


def build_jaw():
    """Mandible: a U-shaped body plate, rami rising to the condyles (the jaw joint), coronoids, chin."""
    m = mb("jaw", 0.0018)
    N = 18
    for i in range(N + 1):
        a = -1 + 2 * i / N
        th = a * math.pi / 2
        x, y = 0.050 * math.sin(th), 0.008 - 0.090 * math.cos(th)
        tx, ty = 0.050 * math.cos(th), 0.090 * math.sin(th)
        yaw = math.degrees(math.atan2(ty, tx))
        h = 0.016 - 0.003 * abs(a)
        m.ell((x, y, 1.558 + 0.010 * a * a), (0.010, 0.0062, h), (0, 0, yaw))
    for s in (1, -1):
        m.ell((0.052 * s, 0.015, 1.602), (0.0055, 0.014, 0.036), (-12, 0, 0))     # ramus
        m.ell((0.055 * s, 0.022, 1.637), (0.0095, 0.0055, 0.0055))                 # condyle (jaw joint)
        m.ell((0.050 * s, -0.006, 1.626), (0.0035, 0.007, 0.012), (15, 0, 0))     # coronoid process
        m.ball((0.050 * s, 0.010, 1.566), 0.0085)                                   # gonial angle
    m.ell((0, -0.086, 1.546), (0.015, 0.007, 0.010))                               # chin (mental protuberance)
    jaw = m.mesh("skull__jaw")
    teeth = []
    for side in (1, -1):
        for i in range(8):
            a = (0.06 + i * 0.10) * math.pi / 2
            x, y = math.sin(a) * 0.041 * side, 0.000 - math.cos(a) * 0.078
            w = 0.0037 if i < 2 else 0.0044 if i < 4 else 0.0056
            teeth.append(K.sphere(f"lt{i}{side}", 1.0, (x, y, 1.583), (w, w * 0.85, 0.0070), seg=14, rings=8))
    return K.join([jaw, *teeth], "skull__jaw")

def superellipse(cx, cz, a, b, y, n=4.0, steps=40, bulge=0.0):
    pts = []
    for i in range(steps):
        t = i / steps * 2 * math.pi
        c, s = math.cos(t), math.sin(t)
        x = cx + a * math.copysign(abs(c) ** (2 / n), c)
        z = cz + b * math.copysign(abs(s) ** (2 / n), s)
        pts.append((x, y - bulge * (1 - ((x - cx) / a) ** 2), z))
    return pts


def build_sunglasses():
    frames, lenses = [], []
    for s in (1, -1):
        rim = superellipse(0.034 * s, 1.670, 0.030, 0.021, -0.108, 3.2, 48)
        frames.append(K.tube("rim", rim, 0.0032, cyclic=True, res=2, bevel_res=3))
        lens = K.sphere("lens", 1.0, (0.034 * s, -0.106, 1.670), (0.029, 0.0035, 0.020), seg=40, rings=20)
        lenses.append(lens)
        arm = [(0.062 * s, -0.106, 1.680), (0.072 * s, -0.090, 1.682), (0.076 * s, -0.040, 1.680), (0.074 * s, 0.010, 1.668), (0.066 * s, 0.030, 1.650)]
        frames.append(K.tube("arm", arm, 0.0028, res=8, bevel_res=3))
        frames.append(K.sphere("hinge", 0.0048, (0.064 * s, -0.104, 1.681)))
    frames.append(K.tube("bridge", [(-0.006, -0.110, 1.684), (0, -0.114, 1.688), (0.006, -0.110, 1.684)], 0.0030, res=6))
    frames.append(K.tube("brow", [(-0.064, -0.107, 1.692), (-0.034, -0.112, 1.694), (0.0, -0.113, 1.691), (0.034, -0.112, 1.694), (0.064, -0.107, 1.692)], 0.0036, res=8))
    return K.join(frames, "skull__sunglasses"), K.join(lenses, "skull__lenses")


# =============================================================== spine
SPINE_CTRL = [(0.030, 1.060), (0.006, 1.120), (0.014, 1.196), (0.034, 1.256), (0.056, 1.345), (0.050, 1.410), (0.036, 1.455),
              (0.030, 1.480), (0.012, 1.530), (0.004, 1.585)]


def spine_curve(n=200):
    ys = [p[0] for p in SPINE_CTRL]
    zs = [p[1] for p in SPINE_CTRL]
    out = []
    for i in range(n + 1):
        z = zs[0] + (zs[-1] - zs[0]) * i / n
        k = max(j for j in range(len(zs) - 1) if zs[j] <= z + 1e-9) if z < zs[-1] else len(zs) - 2
        t = (z - zs[k]) / (zs[k + 1] - zs[k])
        t = t * t * (3 - 2 * t)
        out.append(V((0, ys[k] + (ys[k + 1] - ys[k]) * t, z)))
    return out


def at_z(curve, z):
    best = min(range(len(curve)), key=lambda i: abs(curve[i].z - z))
    a, b = curve[max(0, best - 1)], curve[min(len(curve) - 1, best + 1)]
    return curve[best], (b - a).normalized()


# (label, z, body w, d, h, kind)
VERTEBRAE = []
_z = 1.066
for i, h in enumerate((0.0145, 0.0145, 0.0140, 0.0135, 0.0130)):          # L5..L1
    VERTEBRAE.append((f"L{5 - i}", _z, 0.026 - i * 0.0008, 0.018, h, "L"))
    _z += h * 2 + 0.0085
for i in range(12):                                                       # T12..T1
    h = 0.0118 - i * 0.00035
    VERTEBRAE.append((f"T{12 - i}", _z, 0.021 - i * 0.0005, 0.0165 - i * 0.0003, h, "T"))
    _z += h * 2 + 0.0055
for i in range(7):                                                        # C7..C1
    h = 0.0062
    VERTEBRAE.append((f"C{7 - i}", _z, 0.0135 - i * 0.0002, 0.0095, h, "C"))
    _z += h * 2 + 0.0035


def vertebra(m, label, p, t, w, d, h, kind):
    f = V((0, -1, 0))
    f = (f - t * f.dot(t)).normalized()
    u = t.cross(f)
    W = lambda x, y, z: tuple(p + u * x + f * y + t * z)
    arch = -(d + 0.010 if kind != "C" else d + 0.006)
    if label != "C1":
        m.ell(W(0, 0, 0), (w, d, h), Quaternion(K.frame_matrix((0, 0, 0), u, f, t).to_3x3().to_quaternion()))
    else:
        m.path([W(0, d * 0.9, 0), W(w * 0.9, 0, 0), W(w, arch * 0.8, 0), W(0, arch, 0), W(-w, arch * 0.8, 0), W(-w * 0.9, 0, 0), W(0, d * 0.9, 0)], 0.0035)
    pr = 0.0035 if kind == "L" else 0.0027 if kind == "T" else 0.0021
    for s in (1, -1):
        m.cap(W(w * 0.55 * s, -d * 0.6, 0), W(w * 0.45 * s, arch * 0.85, 0), pr)                      # pedicle
        m.cap(W(w * 0.45 * s, arch * 0.85, 0), W(0, arch, 0), pr * 0.95)                              # lamina
        span = (0.030 if kind == "L" else 0.022 if kind == "T" else 0.020)
        m.cap(W(w * 0.45 * s, arch * 0.8, 0), W((w * 0.4 + span) * s, arch * 0.9, h * (0.4 if kind == "T" else 0)), pr * 0.8)  # transverse
        m.ball(W(w * 0.4 * s, arch * 0.85, h * 1.15), pr * 0.9)                                         # articular facets
        m.ball(W(w * 0.4 * s, arch * 0.85, -h * 1.15), pr * 0.9)
    if kind == "L":
        m.cap(W(0, arch, 0), W(0, arch - 0.026, -0.006), 0.0055)
    elif kind == "T":
        n = int(label[1:])
        m.cap(W(0, arch, 0), W(0, arch - 0.024, -0.020 - 0.002 * (12 - n) * 0), 0.0034)
    else:
        long = label == "C7"
        tip = W(0, arch - (0.022 if long else 0.012), -0.006)
        m.cap(W(0, arch, 0), tip, 0.0025)
        if not long:
            for s in (1, -1):
                m.ball(W(0.004 * s, arch - 0.013, -0.006), 0.0025)
    if label == "C2":
        m.cap(W(0, 0, h), W(0, 0, h + 0.012), 0.004)                                                    # dens
    return f, u


def build_spine():
    curve = spine_curve()
    regions = {"L": [], "T": [], "C": []}
    discs = {"L": [], "T": [], "C": []}
    for idx, (label, z, w, d, h, kind) in enumerate(VERTEBRAE):
        p, t = at_z(curve, z)
        m = mb(f"v_{label}", 0.0016 if kind == "C" else 0.002)
        vertebra(m, label, p, t, w, d, h, kind)
        regions[kind].append(m.mesh(f"v_{label}"))
        if idx + 1 < len(VERTEBRAE) and label != "C1":
            nz = VERTEBRAE[idx + 1][1]
            gp, gt = at_z(curve, (z + h + nz - VERTEBRAE[idx + 1][4]) / 2)
            gap = (nz - VERTEBRAE[idx + 1][4]) - (z + h)
            if label not in ("C2",):
                f = V((0, -1, 0)); f = (f - gt * f.dot(gt)).normalized(); u = gt.cross(f)
                disc = K.sphere(f"d_{label}", 1.0, seg=24, rings=10)
                K.transformed(disc, K.frame_matrix(gp, u * w * 0.98, f * d * 0.98, gt * max(0.0025, gap * 0.62)))
                discs[kind].append(disc)
    # sacrum + coccyx
    m = mb("sacrum", 0.0022)
    m.ell((0, 0.062, 0.995), (0.050, 0.016, 0.050), (-28, 0, 0))
    m.ell((0, 0.050, 1.035), (0.054, 0.020, 0.016), (-15, 0, 0))     # sacral base / alae
    for s in (1, -1):
        m.ell((0.042 * s, 0.060, 1.010), (0.014, 0.018, 0.026), (-25, 0, 0))   # auricular surfaces
        for k in range(4):
            m.ball((0.016 * s, 0.046 + k * 0.009, 1.020 - k * 0.020), 0.0055, neg=True)  # sacral foramina
    m.path([(0, 0.082, 1.000 - i * 0.012) for i in range(3)], 0.004)                  # median crest
    coc = [(0, 0.090, 0.952), (0, 0.090, 0.940), (0, 0.086, 0.929), (0, 0.078, 0.920)]
    for i in range(3):
        m.cap(coc[i], coc[i + 1], 0.0055 - i * 0.0012)
    sac = m.mesh("spine__sacrum")
    out = {
        "spine__lumbar": (K.join(regions["L"], "spine__lumbar"), "spine"),
        "spine__thoracic": (K.join(regions["T"], "spine__thoracic"), "chest"),
        "spine__cervical": (K.join(regions["C"], "spine__cervical"), "neck"),
        "spine__sacrum": (sac, "hips"),
    }
    for name, (ob, bone) in out.items():
        reg(ob, bone, "bone")
    for kind, bone in (("L", "spine"), ("T", "chest"), ("C", "neck")):
        if discs[kind]:
            reg(K.join(discs[kind], f"spine__discs_{kind.lower()}"), bone, "cartilage")
    return curve


# =============================================================== ribcage, sternum, shoulder girdle
RIB_W = [v * 1.14 for v in (0.058, 0.078, 0.094, 0.106, 0.116, 0.123, 0.128, 0.130, 0.129, 0.124, 0.108, 0.088)]
RIB_D = [0.052, 0.066, 0.077, 0.085, 0.091, 0.096, 0.099, 0.100, 0.098, 0.093, 0.080, 0.064]


def build_ribcage(curve):
    ribs, carts = [], []
    tvs = [v for v in VERTEBRAE if v[5] == "T"]          # T12..T1
    for k in range(12):
        label, z, w, d, h, _ = tvs[11 - k]                # T1 first
        p, _ = at_z(curve, z)
        rw, rd = RIB_W[k], RIB_D[k]
        cy = p.y - rd * 0.78
        drop = 0.050 + 0.006 * k
        bone_end = 132 if k < 7 else 138 if k < 10 else 105
        for s in (1, -1):
            pts = K.arc_pts((0, cy), rw, rd, z + 0.004, 14 * s, bone_end * s, 22, dz=drop * bone_end / 160, sag=-0.012)
            pts = [(x + 0.012 * s * (1 - i / 22) ** 3, y, zz) for i, (x, y, zz) in enumerate(pts)]
            r = 0.0056 if k < 10 else 0.0046
            ribs.append(K.tube(f"rib{k}{s}", pts, [r * (0.9 + 0.2 * math.sin(i / 22 * math.pi)) for i in range(23)], res=4, bevel_res=3, profile=(0.0040, 0.0074)))
            ribs.append(K.sphere("rh", 0.0058, (0.020 * s, p.y + 0.003, z + 0.003)))         # rib head at the vertebra
            if k < 10:
                end = pts[-1]
                if k < 7:
                    tgt = (0.016 * s, -0.112 + 0.0, 1.430 - k * 0.026)
                else:
                    tgt = (0.040 * s + 0.008 * (k - 7) * s, -0.098, 1.250 + 0.012 * (9 - k))
                mid = ((end[0] + tgt[0]) / 2 + 0.006 * s, (end[1] + tgt[1]) / 2 - 0.006, (end[2] + tgt[2]) / 2 + (0.006 if k > 3 else 0))
                carts.append(K.tube(f"cc{k}{s}", [end, mid, tgt], 0.0042, res=6, bevel_res=3))
    m = mb("sternum", 0.0018)
    m.ell((0, -0.112, 1.432), (0.024, 0.007, 0.020), (-10, 0, 0))                     # manubrium
    m.ell((0, -0.118, 1.350), (0.015, 0.007, 0.064), (-12, 0, 0))                     # body
    m.cap((0, -0.112, 1.282), (0, -0.104, 1.258), 0.006)                              # xiphoid
    for s in (1, -1):
        m.ball((0.022 * s, -0.110, 1.446), 0.006)                                     # clavicular notch
    st = m.mesh("st")
    reg(K.join([*ribs, st], "ribcage"), "chest", "bone")
    reg(K.join(carts, "ribcage__cartilage"), "chest", "cartilage")
    # clavicles + scapulae (shoulder girdle) ride on the shoulder bones
    for side, s in SIDES:
        # S-curved clavicle: medial two thirds bow forward, lateral third curves back to the acromion
        clav = K.tube("clav", [(0.024 * s, -0.106, 1.452), (0.058 * s, -0.113, 1.458), (0.100 * s, -0.094, 1.465), (0.134 * s, -0.056, 1.471), (0.166 * s, -0.030, 1.477)],
                      [0.0068, 0.0056, 0.0050, 0.0054, 0.0062], res=10)
        m = mb("scap", 0.0022)
        tri = [(0.075 * s, 0.092, 1.455), (0.165 * s, 0.040, 1.452), (0.085 * s, 0.098, 1.300)]
        for a, b in ((0, 1), (1, 2), (2, 0)):
            m.cap(tri[a], tri[b], 0.0045)
        c = V(tri[0]) / 3 + V(tri[1]) / 3 + V(tri[2]) / 3
        m.ell(tuple(c), (0.040, 0.006, 0.055), (0, 0, -18 * s))
        m.ell(tuple(V(c) * 0.5 + V(tri[1]) * 0.5), (0.030, 0.006, 0.030), (0, 0, -30 * s))
        m.cap((0.078 * s, 0.100, 1.430), (0.168 * s, 0.050, 1.468), 0.0055)           # spine of the scapula
        m.ell((0.168 * s, 0.020, 1.474), (0.016, 0.022, 0.006))                        # acromion
        m.ell((0.172 * s, 0.008, 1.443), (0.006, 0.013, 0.017))                        # glenoid rim
        m.cap((0.150 * s, 0.020, 1.450), (0.150 * s, -0.022, 1.455), 0.0045)           # coracoid
        reg(K.join([clav, m.mesh("sc")], f"shoulder_girdle_{side}"), f"shoulder.{side}", "bone")


# =============================================================== pelvis
def catmull(pts, u):
    n = len(pts) - 1
    f = min(n - 1e-9, max(0.0, u * n))
    i = int(f)
    t = f - i
    p0, p1, p2, p3 = (V(pts[max(0, i - 1)]), V(pts[i]), V(pts[min(n, i + 1)]), V(pts[min(n, i + 2)]))
    return 0.5 * ((2 * p1) + (-p0 + p2) * t + (2 * p0 - 5 * p1 + 4 * p2 - p3) * t * t + (-p0 + 3 * p1 - 3 * p2 + p3) * t ** 3)


def iliac_blade(s, crest):
    bot = [(0.104, -0.034, 0.958), (0.094, 0.000, 0.958), (0.080, 0.030, 0.966), (0.064, 0.056, 0.985)]
    def f(u, v):
        c = catmull(crest, u)
        b = catmull(bot, u)
        p = c.lerp(b, v ** 0.9)
        p.x += 0.010 * math.sin(math.pi * v) * math.sin(math.pi * u)                # lateral bulge (gluteal surface)
        return tuple(mx(p, s))
    ob = K.grid_surface("blade", f, 28, 12)
    if s < 0:
        ob.data.flip_normals()
    ob = K.solidify(ob, 0.0075, 0.0)
    return K.subdivide(ob, 1)


def build_pelvis():
    halves = []
    for side, s in SIDES:
        m = mb("hip", 0.0024)
        crest = [(0.112, -0.062, 1.020), (0.135, -0.040, 1.055), (0.150, -0.005, 1.070), (0.140, 0.035, 1.065), (0.100, 0.062, 1.048), (0.058, 0.074, 1.030)]
        m.path([mx(tuple(catmull(crest, i / 20)), s) for i in range(21)], 0.0080)
        m.ell(mx((0.098, 0.000, 0.958), s), (0.020, 0.040, 0.020))                        # body of the ilium above the hip socket
        m.cap(mx((0.112, -0.062, 1.020), s), mx((0.104, -0.050, 0.975), s), 0.006)     # ASIS -> AIIS
        m.ell(mx((0.060, 0.065, 1.005), s), (0.012, 0.016, 0.026), (-20, 0, 0))         # sacroiliac surface
        m.ball(mx((0.095, -0.004, 0.925), s), 0.030)                                     # acetabulum
        m.ball(mx((0.112, -0.004, 0.925), s), 0.026, neg=True)
        m.cap(mx((0.085, -0.030, 0.912), s), mx((0.017, -0.066, 0.878), s), 0.0125)      # superior pubic ramus
        m.cap(mx((0.017, -0.066, 0.878), s), mx((0.040, -0.040, 0.836), s), 0.0110)      # inferior pubic ramus
        m.cap(mx((0.040, -0.040, 0.836), s), mx((0.066, 0.002, 0.838), s), 0.0115)       # ischial ramus
        m.ell(mx((0.068, 0.010, 0.842), s), (0.014, 0.016, 0.012))                       # ischial tuberosity
        m.cap(mx((0.068, 0.010, 0.842), s), mx((0.085, 0.020, 0.905), s), 0.0130)        # ischium body
        m.ell(mx((0.012, -0.068, 0.876), s), (0.008, 0.008, 0.018))                      # symphysis face
        m.cap(mx((0.085, 0.040, 0.950), s), mx((0.070, 0.055, 0.905), s), 0.007)         # sciatic notch rim
        halves.append(K.fuse([m.mesh("hipmb"), iliac_blade(s, crest)], f"pelvis_{side}", voxel=0.0022 * RES, smooth_iters=3))
    reg(K.join(halves, "pelvis"), "hips", "bone")


# =============================================================== legs
def build_leg(side, s):
    hip = V(mx((0.098, -0.004, 0.925), s))
    knee = V(mx((0.092, 0.000, 0.505), s))
    ankle = V(mx((0.090, 0.012, 0.080), s))
    # femur
    m = mb("femur", 0.0024)
    m.ball(tuple(hip), 0.0235)
    m.cap(tuple(hip), mx((0.128, 0.000, 0.893), s), 0.0145)                    # neck
    m.ell(mx((0.142, 0.010, 0.900), s), (0.016, 0.020, 0.026))                  # greater trochanter
    m.ball(mx((0.112, 0.016, 0.858), s), 0.010)                                 # lesser trochanter
    shaft = [mx((0.133, 0.002, 0.885), s), mx((0.120, -0.008, 0.760), s), mx((0.104, -0.006, 0.630), s), mx((0.094, 0.002, 0.548), s)]
    m.path(shaft, [0.0150, 0.0138, 0.0140, 0.0165])
    m.ell(mx((0.072, 0.010, 0.513), s), (0.017, 0.026, 0.021))                  # medial condyle
    m.ell(mx((0.112, 0.010, 0.513), s), (0.016, 0.025, 0.020))                  # lateral condyle
    m.ell(mx((0.092, -0.016, 0.528), s), (0.022, 0.012, 0.020))                 # patellar surface
    m.ball(mx((0.092, 0.012, 0.512), s), 0.009, neg=True)                        # intercondylar notch
    reg(m.mesh(f"femur_{side}"), f"upper_leg.{side}", "bone")
    # tibia + fibula
    m = mb("tib", 0.0024)
    m.ell(mx((0.092, 0.002, 0.478), s), (0.038, 0.028, 0.012))                  # plateau
    m.ball(mx((0.092, -0.024, 0.452), s), 0.0095)                                # tuberosity
    m.path([mx((0.092, 0.000, 0.465), s), mx((0.091, -0.004, 0.300), s), mx((0.089, 0.006, 0.120), s)], [0.0165, 0.0125, 0.0150])
    m.ell(mx((0.088, 0.010, 0.095), s), (0.020, 0.018, 0.014))                  # distal tibia
    m.ell(mx((0.071, 0.010, 0.083), s), (0.007, 0.010, 0.014))                  # medial malleolus
    m.ball(mx((0.125, 0.010, 0.462), s), 0.0095)                                 # fibular head
    m.path([mx((0.125, 0.010, 0.455), s), mx((0.124, 0.012, 0.280), s), mx((0.120, 0.016, 0.100), s)], [0.0060, 0.0052, 0.0060])
    m.ell(mx((0.119, 0.016, 0.080), s), (0.007, 0.010, 0.016))                  # lateral malleolus
    reg(m.mesh(f"tibia_fibula_{side}"), f"lower_leg.{side}", "bone")
    # knee joint: patella (bone) + menisci (cartilage)
    pat = K.sphere("pat", 1.0, mx((0.093, -0.036, 0.516), s), (0.021, 0.010, 0.025), seg=28, rings=14)
    K.displace(pat, 0.001, 0.01)
    reg(K.join([pat], f"knee_joint_{side}"), f"lower_leg.{side}", "bone")
    men = []
    for cx in (0.074, 0.110):
        # wedge-thick C of fibrocartilage seated on the plateau (thin flat rings read as wires)
        men.append(K.torus("men", 0.0125, 0.0046, mx((cx, 0.002, 0.4915), s), scale=(1, 1.25, 0.75), seg=40, rseg=10))
    reg(K.join(men, f"knee_joint__meniscus_{side}"), f"lower_leg.{side}", "cartilage")
    # knee ligaments: MCL, LCL, ACL, PCL (+ wraps), bone to bone
    lig = []
    for k in range(4):
        o = (k - 1.5) * 0.004
        lig.append(K.tube("mcl", [mx((0.070, o, 0.548), s), mx((0.066, o - 0.002, 0.495), s), mx((0.072, o, 0.430), s)], 0.0022, res=10))
        lig.append(K.tube("lcl", [mx((0.120, 0.006 + o * 0.6, 0.540), s), mx((0.128, 0.006 + o * 0.6, 0.500), s), mx((0.127, 0.010 + o * 0.6, 0.462), s)], 0.0020, res=10))
    for k in range(3):
        o = (k - 1) * 0.0035
        lig.append(K.tube("acl", [mx((0.100 + o, 0.014, 0.512), s), mx((0.094 + o, 0.002, 0.496), s), mx((0.086 + o, -0.010, 0.482), s)], 0.0023, res=8))
        lig.append(K.tube("pcl", [mx((0.084 + o, 0.000, 0.512), s), mx((0.090 + o, 0.012, 0.496), s), mx((0.094 + o, 0.022, 0.480), s)], 0.0023, res=8))
    reg(K.join(lig, f"knee_ligament_{side}"), f"lower_leg.{side}", "ligament")
    # patellar (and quadriceps) tendon: muscle to bone
    ten = []
    for k in range(6):
        o = (k - 2.5) * 0.0034
        ten.append(K.tube("pt", [mx((0.093 + o, -0.040, 0.494), s), mx((0.093 + o * 0.9, -0.040, 0.472), s), mx((0.092 + o * 0.8, -0.030, 0.450), s)], 0.0024, res=8))
        ten.append(K.tube("qt", [mx((0.098 + o * 1.4, -0.030, 0.625), s), mx((0.095 + o * 1.1, -0.038, 0.575), s), mx((0.093 + o, -0.042, 0.540), s)], 0.0025, res=8))
    reg(K.join(ten, f"patellar_tendon_{side}"), f"lower_leg.{side}", "tendon")
    # achilles tendon: calf muscle to heel bone
    ach = []
    for k in range(7):
        o = (k - 3) * 0.0026
        ach.append(K.tube("ach", [mx((0.090 + o * 2.6, 0.038, 0.300), s), mx((0.090 + o * 1.4, 0.038, 0.180), s), mx((0.090 + o, 0.040, 0.085), s), mx((0.091 + o, 0.052, 0.040), s)],
                          [0.0022, 0.0026, 0.0030, 0.0032], res=10))
    reg(K.join(ach, f"achilles_tendon_{side}"), f"lower_leg.{side}", "tendon")
    build_foot(side, s)


def build_foot(side, s):
    bones = []
    m = mb("tars", 0.0016)
    m.ell(mx((0.090, 0.006, 0.064), s), (0.017, 0.024, 0.013))                 # talus
    m.ball(mx((0.090, -0.016, 0.062), s), 0.010)                                 # talar head
    m.ell(mx((0.094, 0.030, 0.033), s), (0.016, 0.030, 0.020), (12, 0, 0))     # calcaneus
    m.ball(mx((0.094, 0.052, 0.026), s), 0.017)                                  # heel
    m.ell(mx((0.077, -0.028, 0.052), s), (0.013, 0.008, 0.012))                 # navicular
    m.ell(mx((0.110, -0.022, 0.034), s), (0.012, 0.014, 0.011))                 # cuboid
    for k, x in enumerate((0.066, 0.080, 0.094)):                                # cuneiforms
        m.ell(mx((x, -0.046, 0.044 - k * 0.004), s), (0.0065, 0.010, 0.011 - k * 0.0015))
    bones.append(m.mesh("tarsals"))
    # metatarsals + phalanges
    rays = [(0.066, 0.040, 0.0062, 2), (0.080, 0.036, 0.0046, 3), (0.093, 0.032, 0.0043, 3), (0.106, 0.029, 0.0041, 3), (0.118, 0.025, 0.0040, 3)]
    for k, (x, z0, r, nph) in enumerate(rays):
        base = V(mx((x + (k - 2) * 0.001, -0.056 + abs(k - 0) * 0.002 + (0.006 if k == 4 else 0), z0), s))
        head = V(mx((x + (k - 2) * 0.004 + (0.004 if k == 0 else 0) - 0.0, -0.122 + k * 0.006, 0.014), s))
        mm = mb("mt", 0.0014)
        mm.cap(tuple(base), tuple(head), r)
        mm.ball(tuple(base), r * 1.35)
        mm.ball(tuple(head), r * 1.30)
        bones.append(mm.mesh("mt"))
        d = (head - base).normalized()
        d = V((d.x, d.y, 0)).normalized()
        cur = head + d * r * 1.4
        lens = (0.030, 0.022) if nph == 2 else (0.022 - k * 0.001, 0.010, 0.008)
        for j, L in enumerate(lens):
            nxt = cur + d * L + V((0, 0, -0.002 if j == len(lens) - 1 else 0.001))
            pm = mb("ph", 0.0012)
            rr = (r * (0.95 - 0.14 * j)) if nph == 3 else r * (1.05 - 0.12 * j)
            pm.cap(tuple(cur), tuple(nxt), rr * 0.92)
            pm.ball(tuple(cur), rr * 1.10)
            pm.ball(tuple(nxt), rr * 0.85)
            bones.append(pm.mesh("ph"))
            cur = nxt + d * rr * 0.30
    reg(K.join(bones, f"foot_{side}"), f"foot.{side}", "bone")


# =============================================================== arms + hands (T-pose along +-X, palms down)
SH_Z = 1.445


def build_arm(side, s):
    m = mb("hum", 0.0022)
    m.ball(mx((0.195, 0.004, SH_Z), s), 0.0225)                                  # humeral head
    m.ell(mx((0.205, -0.012, SH_Z + 0.008), s), (0.012, 0.010, 0.012))          # greater tubercle
    m.ball(mx((0.210, -0.016, SH_Z - 0.004), s), 0.008)                          # lesser tubercle
    m.path([mx((0.208, 0.002, SH_Z), s), mx((0.300, 0.000, SH_Z + 0.001), s), mx((0.400, 0.002, SH_Z), s), mx((0.470, 0.002, SH_Z), s)], [0.0125, 0.0112, 0.0108, 0.0140])
    m.ell(mx((0.488, 0.002, SH_Z), s), (0.012, 0.030, 0.012))                   # condyles
    m.ball(mx((0.486, 0.029, SH_Z), s), 0.009)                                   # medial epicondyle
    m.ball(mx((0.486, -0.025, SH_Z), s), 0.007)                                  # lateral epicondyle
    m.ball(mx((0.478, 0.002, SH_Z + 0.010), s), 0.0085, neg=True)                # olecranon fossa
    reg(m.mesh(f"humerus_{side}"), f"upper_arm.{side}", "bone")
    m = mb("ru", 0.0018)
    m.ell(mx((0.492, 0.010, SH_Z + 0.008), s), (0.014, 0.010, 0.011))           # olecranon
    m.path([mx((0.500, 0.012, SH_Z + 0.002), s), mx((0.620, 0.012, SH_Z + 0.001), s), mx((0.742, 0.014, SH_Z - 0.002), s)], [0.0088, 0.0068, 0.0060])  # ulna
    m.ball(mx((0.746, 0.016, SH_Z - 0.002), s), 0.0065)                          # ulnar head
    m.ball(mx((0.746, 0.023, SH_Z - 0.003), s), 0.0035)                          # ulnar styloid
    rad = mb("rad", 0.0018)
    rad.ell(mx((0.502, -0.014, SH_Z), s), (0.006, 0.0095, 0.0095))             # radial head
    rad.path([mx((0.507, -0.014, SH_Z), s), mx((0.620, -0.012, SH_Z - 0.002), s), mx((0.735, -0.014, SH_Z - 0.003), s)], [0.0060, 0.0070, 0.0095])
    rad.ell(mx((0.742, -0.012, SH_Z - 0.003), s), (0.008, 0.015, 0.009))       # distal radius
    reg(K.join([m.mesh("ulna"), rad.mesh("radius")], f"radius_ulna_{side}"), f"lower_arm.{side}", "bone")
    build_hand(side, s)


def build_hand(side, s):
    bones = []
    carp = [(0.760, -0.012, 0.0065), (0.759, 0.000, 0.0060), (0.758, 0.010, 0.0050), (0.762, 0.017, 0.0040),
            (0.773, -0.016, 0.0055), (0.774, -0.006, 0.0050), (0.775, 0.004, 0.0060), (0.774, 0.014, 0.0058)]
    for x, y, r in carp:
        cm = mb("cp", 0.0012)
        cm.ell(mx((x, y, SH_Z - 0.002), s), (r * 1.05, r * 0.95, r * 0.8))
        bones.append(cm.mesh("carpal"))
    # fingers: (y, metacarpal len, phalanx lens, radius, curl)
    fingers = [(-0.016, 0.058, (0.040, 0.024, 0.018), 0.0042), (-0.005, 0.056, (0.044, 0.028, 0.020), 0.0042),
               (0.006, 0.052, (0.041, 0.026, 0.019), 0.0039), (0.016, 0.045, (0.033, 0.019, 0.016), 0.0035)]
    fingers = [(y, ml, lens, r * 1.22) for y, ml, lens, r in fingers]
    for k, (y, ml, lens, r) in enumerate(fingers):
        a = V(mx((0.781, y * 0.7, SH_Z - 0.002), s))
        b = V(mx((0.781 + ml, y * 1.15, SH_Z - 0.004), s))
        mm = mb("mc", 0.0011)
        mm.cap(tuple(a), tuple(b), r * 0.92)
        mm.ball(tuple(a), r * 1.05)
        mm.ball(tuple(b), r * 1.15)
        bones.append(mm.mesh("mc"))
        cur, d = b, (b - a).normalized()
        for j, L in enumerate(lens):
            ang = (8 + 6 * j) * K.DEG                                              # gentle curl down
            d = (d * math.cos(ang) + V((0, 0, -1)) * math.sin(ang)).normalized()
            cur = cur + d * r * 0.30
            nxt = cur + d * L
            pm = mb("ph", 0.0010)
            rr = r * (0.86 - 0.12 * j)
            pm.cap(tuple(cur), tuple(nxt), rr * 0.92)
            pm.ball(tuple(cur), rr * 1.12)
            pm.ball(tuple(nxt), rr * (0.95 if j < 2 else 0.78))
            bones.append(pm.mesh("ph"))
            cur = nxt
    # thumb: metacarpal + 2 phalanges, angled forward (-Y) and down
    a = V(mx((0.772, -0.022, SH_Z - 0.004), s))
    d = V(mx((0.60, -0.78, -0.12), s)).normalized()
    cur = a
    for j, (L, r) in enumerate(((0.040, 0.0048), (0.030, 0.0044), (0.022, 0.0038))):
        nxt = cur + d * L
        pm = mb("th", 0.0011)
        pm.cap(tuple(cur), tuple(nxt), r * 0.92)
        pm.ball(tuple(cur), r * 1.05)
        pm.ball(tuple(nxt), r * 0.95)
        bones.append(pm.mesh("th"))
        cur = nxt + d * r * 0.30
        d = (d + V(mx((0.20, 0.10, -0.05), s))).normalized()
    reg(K.join(bones, f"hand_{side}"), f"hand.{side}", "bone")
    # shoulder ligaments (glenohumeral capsule + coracoacromial band): bone to bone
    lig = []
    for k in range(10):
        a = k / 10 * 2 * math.pi
        p0 = mx((0.172, 0.006 + math.cos(a) * 0.018, SH_Z + math.sin(a) * 0.020), s)
        p1 = mx((0.192, 0.004 + math.cos(a + 0.5) * 0.027, SH_Z + math.sin(a + 0.5) * 0.027), s)
        p2 = mx((0.218, 0.002 + math.cos(a + 0.9) * 0.016, SH_Z + math.sin(a + 0.9) * 0.016), s)
        lig.append(K.tube("gh", [p0, p1, p2], 0.0019, res=8, bevel_res=2))
    for k in range(3):
        o = (k - 1) * 0.004
        lig.append(K.tube("ca", [mx((0.150, -0.022 + o, 1.456), s), mx((0.162, -0.008 + o, 1.472), s), mx((0.172, 0.012 + o, 1.478), s)], 0.0022, res=8))
    reg(K.join(lig, f"shoulder_ligament_{side}"), f"shoulder.{side}", "ligament")


# =============================================================== soft tissue strands (decorative, poster style)
def strand_bundle(name, a, b, n, spread, r, bow=0.010, axis_bias=(0, -1, 0), twist=0.0):
    a, b = V(a), V(b)
    d = (b - a).normalized()
    side = d.cross(V(axis_bias)).normalized()
    if side.length < 0.1:
        side = d.cross(V((1, 0, 0))).normalized()
    up = d.cross(side).normalized()
    out = []
    for k in range(n):
        t = (k / max(1, n - 1)) - 0.5
        off = side * t * spread
        pts = []
        for i in range(7):
            u = i / 6
            belly = math.sin(u * math.pi)
            p = a.lerp(b, u) + off * (0.35 + 0.65 * belly) + up * (-bow * belly) + side * math.sin(u * math.pi * 2 + k) * twist
            pts.append(tuple(p))
        out.append(K.tube(name, pts, [r * (0.5 + 0.7 * math.sin(i / 6 * math.pi)) for i in range(7)], res=6, bevel_res=2))
    return out


def build_soft_tissue():
    for side, s in SIDES:
        mus = []
        # thigh: quadriceps (front) + hamstrings (back) + sartorius
        mus += strand_bundle("q", mx((0.118, -0.030, 0.880), s), mx((0.098, -0.038, 0.600), s), 6, 0.032, 0.0036, 0.012)
        mus += strand_bundle("h", mx((0.070, 0.022, 0.840), s), mx((0.092, 0.026, 0.540), s), 5, 0.034, 0.0040, -0.012, (0, 1, 0))
        mus += strand_bundle("sa", mx((0.112, -0.060, 1.010), s), mx((0.070, 0.004, 0.470), s), 2, 0.006, 0.0032, 0.020)
        # calf: gastrocnemius / soleus (back), tibialis anterior (front)
        mus += strand_bundle("g", mx((0.090, 0.024, 0.500), s), mx((0.090, 0.036, 0.290), s), 6, 0.034, 0.0050, -0.022, (0, 1, 0))
        mus += strand_bundle("ta", mx((0.104, -0.012, 0.450), s), mx((0.084, -0.014, 0.120), s), 3, 0.010, 0.0030, 0.006)
        # upper arm: biceps (front), triceps (back), deltoid
        mus += strand_bundle("b", mx((0.215, -0.020, SH_Z), s), mx((0.470, -0.018, SH_Z - 0.004), s), 4, 0.020, 0.0040, 0.012, (0, 0, 1))
        mus += strand_bundle("t", mx((0.200, 0.020, SH_Z + 0.004), s), mx((0.480, 0.012, SH_Z + 0.006), s), 4, 0.020, 0.0040, -0.010, (0, 0, 1))
        mus += strand_bundle("d", mx((0.150, -0.030, 1.472), s), mx((0.290, -0.004, SH_Z + 0.004), s), 4, 0.040, 0.0036, -0.012, (0, 0, 1))
        # forearm flexors / extensors
        mus += strand_bundle("f", mx((0.500, -0.010, SH_Z - 0.008), s), mx((0.730, -0.006, SH_Z - 0.008), s), 4, 0.018, 0.0030, 0.006, (0, 0, 1))
        # neck (sternocleidomastoid) + pectoral fibers
        mus += strand_bundle("scm", mx((0.020, -0.100, 1.450), s), mx((0.058, 0.010, 1.640), s), 2, 0.008, 0.0030, 0.010)
        mus += strand_bundle("pec", mx((0.030, -0.118, 1.400), s), mx((0.205, -0.024, SH_Z - 0.006), s), 4, 0.040, 0.0028, 0.010)
        # split by bone so they follow the motion
        groups = {
            f"muscles__thigh_{side}": (mus[0:13], f"upper_leg.{side}"),
            f"muscles__calf_{side}": (mus[13:22], f"lower_leg.{side}"),
            f"muscles__arm_{side}": (mus[22:30], f"upper_arm.{side}"),
            f"muscles__shoulder_{side}": (mus[30:34], f"shoulder.{side}"),
            f"muscles__forearm_{side}": (mus[34:38], f"lower_arm.{side}"),
            f"muscles__neck_{side}": (mus[38:40], "neck"),
            f"muscles__chest_{side}": (mus[40:44], "chest"),
        }
        for name, (objs, bone) in groups.items():
            reg(K.join(objs, name), bone, "muscle")
        # joint ligaments as fibrous straps that bridge bone to bone across each joint (no floating rings)
        Z = SH_Z
        elbow = []
        for dz in (0.0135, -0.0135):                                             # collateral fans on both sides
            elbow += strand_bundle("ecl", mx((0.474, 0.0, Z + dz), s), mx((0.512, 0.0, Z + dz * 0.75), s), 4, 0.014, 0.0016, 0.002, (0, 0, 1))
        ring = [mx((0.503, math.cos(a) * 0.0105, Z + 0.004 + math.sin(a) * 0.0105), s) for a in (i / 24 * 2 * math.pi for i in range(24))]
        elbow.append(K.tube("annular", ring, 0.0016, cyclic=True, res=4, bevel_res=2, profile=(0.0010, 0.0026)))
        reg(K.join(elbow, f"ligaments__elbow_{side}"), f"lower_arm.{side}", "ligament")
        wrist = []
        for dz in (0.0085, -0.0085):                                             # dorsal + palmar radiocarpal straps
            wrist += strand_bundle("rc", mx((0.741, -0.006, Z + dz), s), mx((0.771, 0.004, Z + dz * 0.8), s), 5, 0.020, 0.0013, 0.0015, (0, 0, 1))
        reg(K.join(wrist, f"ligaments__wrist_{side}"), f"hand.{side}", "ligament")
        ankle = strand_bundle("delt", mx((0.071, 0.010, 0.078), s), mx((0.074, 0.012, 0.046), s), 5, 0.032, 0.0016, 0.002, (1, 0, 0))
        ankle += strand_bundle("atfl", mx((0.120, 0.008, 0.074), s), mx((0.112, -0.014, 0.058), s), 3, 0.008, 0.0016, 0.001, (1, 0, 0))
        ankle += strand_bundle("cfl", mx((0.120, 0.020, 0.068), s), mx((0.118, 0.034, 0.040), s), 3, 0.008, 0.0016, 0.001, (1, 0, 0))
        reg(K.join(ankle, f"ligaments__ankle_{side}"), f"foot.{side}", "ligament")
        hipl = []
        for k in range(5):
            o = (k - 2) * 0.006
            hipl.append(K.tube("if", [mx((0.104, -0.048, 0.985 + o * 0.3), s), mx((0.116 + o * 0.3, -0.036, 0.930), s), mx((0.130 + o * 0.4, -0.020, 0.885), s)], 0.0022, res=8))
        reg(K.join(hipl, f"ligaments__hip_{side}"), "hips", "ligament")
    spl = []
    curve = spine_curve()
    pts = [tuple(p + V((0, 0.042 if p.z < 1.21 else 0.038, 0))) for p in curve[::12]]
    spl.append(K.tube("ssl", pts, 0.0016, res=4, bevel_res=2))
    for s in (1, -1):
        spl.append(K.tube("al", [tuple(p + V((0.006 * s, -0.020, 0))) for p in curve[::12]], 0.0014, res=4, bevel_res=2))
    reg(K.join(spl, "ligaments__spine"), "spine", "ligament")


# =============================================================== materials
def suture_lines(n, width=0.0011):
    """The three cranial sutures a student learns, as thin zig-zag lines in world space (rest pose):
    coronal (temple to temple across the top, slanting forward as it descends), sagittal (midline from
    bregma back to lambda), and lambdoid (an inverted V over the back of the skull)."""
    g = n.node("ShaderNodeNewGeometry")
    pos = n.node("ShaderNodeSeparateXYZ")
    n.link(g.outputs["Position"], pos.inputs[0])
    x, y, z = pos.outputs[0], pos.outputs[1], pos.outputs[2]
    zig = n.noise(g.outputs["Position"], 140.0, 2.0, 0.7)
    wig = n.math("MULTIPLY", n.math("SUBTRACT", zig.outputs["Fac"], 0.5), 0.010)

    def band(dist, lo_hi_masks):
        on = n.math("LESS_THAN", n.math("ABSOLUTE", n.math("ADD", dist, wig)), width)
        for m in lo_hi_masks:
            on = n.math("MULTIPLY", on, m)
        return on
    # coronal: y = -0.020 - 0.15 * (1.78 - z), on the upper vault
    coronal = band(n.math("SUBTRACT", y, n.math("SUBTRACT", -0.020, n.math("MULTIPLY", n.math("SUBTRACT", 1.78, z), 0.15))),
                   [n.math("GREATER_THAN", z, 1.668)])
    sagittal = band(x, [n.math("GREATER_THAN", y, -0.024), n.math("LESS_THAN", y, 0.062), n.math("GREATER_THAN", z, 1.735)])
    # lambdoid: z = 1.765 - 1.4 |x| on the back of the vault
    lambdoid = band(n.math("ADD", n.math("SUBTRACT", z, 1.765), n.math("MULTIPLY", n.math("ABSOLUTE", x), 1.4)),
                    [n.math("GREATER_THAN", y, 0.036), n.math("GREATER_THAN", z, 1.645)])
    return n.math("MAXIMUM", n.math("MAXIMUM", coronal, sagittal), lambdoid)


def mat_bone(name, sutures=False):
    m, n = K.proc_material(name, (0.85, 0.77, 0.60), 0.6)
    b = n.bsdf()
    co = n.coord("Object")
    big = n.noise(co, 7.0, 6.0, 0.62)
    fine = n.noise(co, 110.0, 5.0, 0.7)
    pores = n.voronoi(co, 220.0, "F1")
    stain = n.noise(co, 2.2, 3.0, 0.5)
    col = n.ramp(big.outputs["Fac"], [(0.30, (0.62, 0.51, 0.34)), (0.52, (0.82, 0.73, 0.55)), (0.75, (0.93, 0.88, 0.74))])
    col = n.mix(n.ramp(stain.outputs["Fac"], [(0.45, (0, 0, 0)), (0.75, (0.35, 0.35, 0.35))]), col, (0.55, 0.44, 0.28))
    pore = n.math("LESS_THAN", pores.outputs["Distance"], 0.14)
    col = n.mix(n.math("MULTIPLY", pore, 0.45), col, (0.42, 0.33, 0.22))
    height = n.math("ADD", n.math("MULTIPLY", big.outputs["Fac"], 0.35), n.math("MULTIPLY", fine.outputs["Fac"], 0.5))
    height = n.math("SUBTRACT", height, n.math("MULTIPLY", pore, 0.35))
    if sutures:
        line = suture_lines(n)
        col = n.mix(n.math("MULTIPLY", line, 0.75), col, (0.36, 0.27, 0.17))
        height = n.math("SUBTRACT", height, n.math("MULTIPLY", line, 0.6))
    n.link(col, b.inputs["Base Color"])
    n.link(n.ramp(fine.outputs["Fac"], [(0.3, (0.48, 0.48, 0.48)), (0.7, (0.78, 0.78, 0.78))]), b.inputs["Roughness"])
    n.link(n.bump(height, 0.55, 0.0025), b.inputs["Normal"])
    return m


def mat_soft(name, base, stripe, rough, fiber_scale=180.0, sheen=None):
    m, n = K.proc_material(name, base, rough)
    b = n.bsdf()
    co = n.coord("Object")
    fib = n.noise(n.coord("Object", (fiber_scale, fiber_scale, fiber_scale * 0.15)), 1.0, 4.0, 0.6)
    var = n.noise(co, 25.0, 3.0, 0.5)
    col = n.ramp(fib.outputs["Fac"], [(0.35, base), (0.7, stripe)])
    col = n.mix(n.math("MULTIPLY", var.outputs["Fac"], 0.35), col, sheen or stripe)
    n.link(col, b.inputs["Base Color"])
    n.link(n.bump(fib.outputs["Fac"], 0.45, 0.002), b.inputs["Normal"])
    b.inputs["Coat Weight"].default_value = 0.25
    return m


def materials():
    return {
        "bone": (mat_bone("bone"), TEX, 0.6),
        "skull": (mat_bone("skull", sutures=True), TEX // 2 if not FAST else 512, 0.7),
        "cartilage": (mat_soft("cartilage", (0.70, 0.79, 0.92), (0.86, 0.90, 0.98), 0.28, 60.0), 1024 if not FAST else 256, 0.3),
        "ligament": (mat_soft("ligament", (0.80, 0.80, 0.93), (0.95, 0.95, 1.00), 0.35, 220.0, (0.70, 0.74, 0.95)), 2048 if not FAST else 512, 0.4),
        "tendon": (mat_soft("tendon", (0.90, 0.72, 0.72), (0.98, 0.90, 0.88), 0.33, 220.0), 1024 if not FAST else 256, 0.4),
        "muscle": (mat_soft("muscle", (0.62, 0.17, 0.22), (0.86, 0.42, 0.46), 0.42, 160.0, (0.50, 0.12, 0.18)), 2048 if not FAST else 512, 0.5),
    }


# =============================================================== rig (VRM humanoid, T-pose)
HUMANOID = {"hips": "hips", "spine": "spine", "chest": "chest", "neck": "neck", "head": "head"}
for _sd, _side in (("l", "left"), ("r", "right")):
    for _b in ("shoulder", "upper_arm", "lower_arm", "hand", "upper_leg", "lower_leg", "foot", "toes"):
        HUMANOID[f"{_b}.{_sd}"] = f"{_side}_{_b}"


def build_rig():
    rig = K.Rig("Armature")
    rig.bone("hips", (0, 0.020, 0.930), (0, 0.025, 1.050))
    rig.bone("spine", (0, 0.025, 1.050), (0, 0.020, 1.215), "hips")
    rig.bone("chest", (0, 0.020, 1.215), (0, 0.040, 1.455), "spine")
    rig.bone("neck", (0, 0.035, 1.462), (0, 0.004, 1.590), "chest")
    rig.bone("head", (0, 0.004, 1.590), (0, 0.004, 1.800), "neck")
    for side, s in SIDES:
        rig.bone(f"shoulder.{side}", (0.020 * s, 0.000, 1.455), (0.172 * s, 0.004, SH_Z), "chest")
        rig.bone(f"upper_arm.{side}", (0.195 * s, 0.004, SH_Z), (0.488 * s, 0.002, SH_Z), f"shoulder.{side}")
        rig.bone(f"lower_arm.{side}", (0.488 * s, 0.002, SH_Z), (0.752 * s, 0.002, SH_Z), f"upper_arm.{side}")
        rig.bone(f"hand.{side}", (0.752 * s, 0.002, SH_Z), (0.850 * s, 0.000, SH_Z - 0.004), f"lower_arm.{side}")
        rig.bone(f"upper_leg.{side}", (0.098 * s, -0.004, 0.925), (0.092 * s, 0.000, 0.505), "hips")
        rig.bone(f"lower_leg.{side}", (0.092 * s, 0.000, 0.505), (0.090 * s, 0.012, 0.075), f"upper_leg.{side}")
        rig.bone(f"foot.{side}", (0.090 * s, 0.012, 0.075), (0.095 * s, -0.110, 0.020), f"lower_leg.{side}")
        rig.bone(f"toes.{side}", (0.095 * s, -0.110, 0.020), (0.095 * s, -0.190, 0.012), f"foot.{side}")
    return rig.done()


def setup_vrm(rig, expressions=True):
    ext = rig.ob.data.vrm_addon_extension
    ext.spec_version = "1.0"
    hb = ext.vrm1.humanoid.human_bones
    for bone, prop in HUMANOID.items():
        getattr(hb, prop).node.bone_name = bone
    meta = ext.vrm1.meta
    meta.vrm_name = "Dr. Bonez"
    meta.version = "1.0"
    a = meta.authors.add()
    a.value = "inob (generated in Blender)"
    meta.copyright_information = "CC0 1.0 (generated asset)"
    meta.other_license_url = "https://creativecommons.org/publicdomain/zero/1.0/"
    try:
        meta.commercial_usage = "corporation"
        meta.modification = "allowModificationRedistribution"
        meta.allow_redistribution = True
    except Exception:
        pass
    if not expressions:
        return
    ex = ext.vrm1.expressions
    for preset in ("aa", "ih", "ou", "ee", "oh", "happy", "surprised", "angry"):
        e = getattr(ex.preset, preset)
        bind = e.morph_target_binds.add()
        bind.node.mesh_object_name = "skull"           # the jaw is merged into the skull mesh
        bind.index = preset
        bind.weight = 1.0


def jaw_shapes(jaw):
    """Mouth shapes: the mandible swings open around the jaw joint (condyles)."""
    jaw.shape_key_add(name="Basis")
    pivot = V((0, 0.022, 1.636))
    mw = jaw.matrix_world
    inv = mw.inverted()
    for name, deg, fwd, wide in (("aa", 22, 0.004, 0.0), ("ih", 8, 0.002, 0.004), ("ou", 13, 0.0, -0.004), ("ee", 6, 0.001, 0.005),
                                 ("oh", 17, 0.002, -0.002), ("happy", 5, 0.003, 0.003), ("surprised", 30, 0.002, 0.0), ("angry", 3, -0.002, 0.0)):
        k = jaw.shape_key_add(name=name)
        R = Matrix.Rotation(deg * K.DEG, 4, "X")
        for i, v in enumerate(jaw.data.vertices):
            w = mw @ v.co
            p = R @ (w - pivot) + pivot + V((0, -fwd, 0))
            p.x *= 1 + wide * 4
            k.data[i].co = inv @ p


# =============================================================== motions (.vrma)
def motions(rig):
    L, R = "l", "r"
    acts = {}

    def arms_down(t=1.0, spread=0.0):
        return {f"upper_arm.{L}": (0, 72 * t - spread, 0), f"upper_arm.{R}": (0, -72 * t + spread, 0),
                f"lower_arm.{L}": (0, 0, -12 * t), f"lower_arm.{R}": (0, 0, 12 * t),
                f"hand.{L}": (0, 8 * t, 0), f"hand.{R}": (0, -8 * t, 0)}

    def merged(*ds):
        out = {}
        for d in ds:
            out.update(d)
        return out
    rest = arms_down()
    acts["Idle"] = K.clip(rig, "Idle", [
        (1, merged(rest, {"chest": (0, 0, 0), "head": (0, 0, 0), "spine": (0, 0, 0)}), {"hips": (0, 0, 0)}),
        (30, merged(arms_down(1.0, 3), {"chest": (-2, 0, 1.5), "head": (3, 2, -4), "spine": (0, 1, 0)}), {"hips": (0, 0, -0.006)}),
        (60, merged(arms_down(1.0, -2), {"chest": (1, 0, -1.5), "head": (-2, -3, 5), "spine": (0, -1, 0)}), {"hips": (0, 0, 0.002)}),
        (90, merged(rest, {"chest": (0, 0, 0), "head": (0, 0, 0), "spine": (0, 0, 0)}), {"hips": (0, 0, 0)}),
    ], loop=True)
    point = merged(rest, {f"upper_arm.{R}": (0, -10, 55), f"lower_arm.{R}": (0, 0, 8), f"hand.{R}": (0, 0, 10), "head": (6, 0, -18), "chest": (0, 0, -8)})
    acts["Point"] = K.clip(rig, "Point", [(1, rest, None), (12, point, None), (34, point, None), (48, rest, None)])
    acts["Nod"] = K.clip(rig, "Nod", [(1, merged(rest, {"head": (0, 0, 0)}), None), (8, {"head": (18, 0, 0)}, None), (16, {"head": (-6, 0, 0)}, None),
                                      (24, {"head": (16, 0, 0)}, None), (34, {"head": (0, 0, 0)}, None)])
    think = merged(rest, {f"upper_arm.{R}": (0, -62, 48), f"lower_arm.{R}": (0, 0, 135), f"hand.{R}": (0, 0, -20), "head": (8, -10, 12), "chest": (4, 0, 0)})
    acts["Think"] = K.clip(rig, "Think", [(1, rest, None), (15, think, None), (40, merged(think, {"head": (10, 8, 8)}), None), (60, rest, None)])
    up = merged({f"upper_arm.{L}": (0, -55, -10), f"upper_arm.{R}": (0, 55, -10), f"lower_arm.{L}": (0, -25, 0), f"lower_arm.{R}": (0, 25, 0), "head": (-14, 0, 0)})
    acts["Cheer"] = K.clip(rig, "Cheer", [(1, rest, {"hips": (0, 0, 0)}), (10, up, {"hips": (0, 0, -0.03)}), (18, up, {"hips": (0, 0, 0.05)}),
                                          (26, up, {"hips": (0, 0, -0.02)}), (34, up, {"hips": (0, 0, 0.04)}), (50, rest, {"hips": (0, 0, 0)})])
    wave_a = merged(rest, {f"upper_arm.{R}": (0, 70, 10), f"lower_arm.{R}": (0, 0, 70), "head": (0, 0, -6)})
    wave_b = merged(wave_a, {f"lower_arm.{R}": (0, 0, 40)})
    acts["Wave"] = K.clip(rig, "Wave", [(1, rest, None), (10, wave_a, None), (18, wave_b, None), (26, wave_a, None), (34, wave_b, None), (42, wave_a, None), (58, rest, None)])
    flinch = merged(arms_down(0.7), {f"lower_arm.{L}": (0, -10, -60), f"lower_arm.{R}": (0, 10, 60), "head": (-10, 0, 8), "chest": (-6, 0, 0), "spine": (-4, 0, 0)})
    acts["Oops"] = K.clip(rig, "Oops", [(1, rest, {"hips": (0, 0, 0)}), (6, flinch, {"hips": (0, 0.02, -0.01)}), (12, merged(flinch, {"head": (-10, 0, -8)}), None),
                                        (18, merged(flinch, {"head": (-10, 0, 8)}), None), (36, rest, {"hips": (0, 0, 0)})])
    dab = {f"upper_arm.{L}": (0, -38, -8), f"lower_arm.{L}": (0, 0, -6), f"hand.{L}": (0, -10, 0),
           f"upper_arm.{R}": (0, 28, 62), f"lower_arm.{R}": (0, 0, 128), f"hand.{R}": (0, 0, 15),
           "head": (24, 10, 26), "chest": (6, 0, 8), "spine": (4, 0, 6),
           f"upper_leg.{L}": (0, -10, 0), f"upper_leg.{R}": (0, 7, 0)}
    acts["Dab"] = K.clip(rig, "Dab", [(1, rest, {"hips": (0, 0, 0)}), (10, dab, {"hips": (0.02, 0, -0.02)}), (36, dab, None), (50, rest, {"hips": (0, 0, 0)})])
    laugh_a = merged(arms_down(0.85), {"head": (-22, 0, 0), "chest": (-8, 0, 0), f"lower_arm.{L}": (0, 0, -40), f"lower_arm.{R}": (0, 0, 40)})
    laugh_b = merged(laugh_a, {"head": (-14, 0, 4), "chest": (-4, 0, 0)})
    acts["Laugh"] = K.clip(rig, "Laugh", [(1, rest, None), (8, laugh_a, None), (13, laugh_b, None), (18, laugh_a, None), (23, laugh_b, None), (28, laugh_a, None),
                                          (33, laugh_b, None), (45, rest, None)])
    acts.update(locomotion(rig, rest, merged))
    return acts


def comp(*eulers):
    """One Euler (world rest axes, degrees) for several rotations applied in order: comp(a, b) = a, then b."""
    q = Quaternion()
    for e in eulers:
        q = Euler([v * K.DEG for v in e], "XYZ").to_quaternion() @ q
    return tuple(v / K.DEG for v in q.to_euler("XYZ"))


def locomotion(rig, rest, merged):
    """Walk (loop), Dance, LookAround, and Spooked. The app moves and turns the body; these move the bones.
    Leg swing is a rotation about world X (negative = forward); arm swing is applied after the arm hangs down."""
    L, R = "l", "r"

    def arm(side, swing, elbow):
        s = 1 if side == L else -1
        return {f"upper_arm.{side}": comp((0, 72 * s, 0), (swing, 0, 0)), f"lower_arm.{side}": (0, 0, -elbow * s), f"hand.{side}": (0, 8 * s, 0)}

    def stride(lead, k):
        """Contact pose: `lead` leg forward, the other back; arms swing opposite. k=1 left lead, -1 mirrored."""
        back = R if lead == L else L
        return merged(rest, {
            f"upper_leg.{lead}": (-24, 0, 0), f"lower_leg.{lead}": (6, 0, 0), f"foot.{lead}": (-12, 0, 0),
            f"upper_leg.{back}": (18, 0, 0), f"lower_leg.{back}": (14, 0, 0), f"foot.{back}": (14, 0, 0),
            "hips": (0, 0, -5 * k), "chest": (0, 0, 7 * k), "spine": (2, 0, 0), "head": (0, 3 * k, -2 * k),
        }, arm(lead, 20, 28), arm(back, -20, 22))

    def passing(plant, k):
        swing = R if plant == L else L
        return merged(rest, {
            f"upper_leg.{plant}": (-2, 0, 0), f"lower_leg.{plant}": (4, 0, 0), f"foot.{plant}": (0, 0, 0),
            f"upper_leg.{swing}": (-16, 0, 0), f"lower_leg.{swing}": (50, 0, 0), f"foot.{swing}": (8, 0, 0),
            "hips": (0, 0, 0), "chest": (0, 0, 0), "spine": (2, 0, 0), "head": (0, -2 * k, 0),
        }, arm(L, 0, 25), arm(R, 0, 25))

    acts = {}
    acts["Walk"] = K.clip(rig, "Walk", [
        (1, stride(L, 1), {"hips": (0, 0, -0.022)}),
        (9, passing(L, 1), {"hips": (0.012, 0, 0.010)}),
        (17, stride(R, -1), {"hips": (0, 0, -0.022)}),
        (25, passing(R, -1), {"hips": (-0.012, 0, 0.010)}),
        (33, stride(L, 1), {"hips": (0, 0, -0.022)}),
    ], loop=True)

    # spooky jig: zombie arms with floppy hands, knees popping up in turn, hips swaying
    zombie = {f"upper_arm.{L}": (0, 8, -78), f"upper_arm.{R}": (0, -8, 78), f"lower_arm.{L}": (0, 0, -10), f"lower_arm.{R}": (0, 0, 10),
              f"hand.{L}": (0, 45, 0), f"hand.{R}": (0, -45, 0)}
    knee_l = {f"upper_leg.{L}": (-38, 0, 0), f"lower_leg.{L}": (62, 0, 0), f"upper_leg.{R}": (0, 0, 0), f"lower_leg.{R}": (0, 0, 0), "spine": (0, -7, 0), "head": (0, 10, 6)}
    knee_r = {f"upper_leg.{R}": (-38, 0, 0), f"lower_leg.{R}": (62, 0, 0), f"upper_leg.{L}": (0, 0, 0), f"lower_leg.{L}": (0, 0, 0), "spine": (0, 7, 0), "head": (0, -10, -6)}
    boo = {f"upper_arm.{L}": (0, -50, -18), f"upper_arm.{R}": (0, 50, -18), f"lower_arm.{L}": (0, -30, 0), f"lower_arm.{R}": (0, 30, 0),
           f"hand.{L}": (0, 0, 0), f"hand.{R}": (0, 0, 0), f"upper_leg.{L}": (0, 0, 0), f"lower_leg.{L}": (0, 0, 0), f"upper_leg.{R}": (0, 0, 0), f"lower_leg.{R}": (0, 0, 0),
           "spine": (0, 0, 0), "head": (-16, 0, 0), "chest": (-6, 0, 0)}
    acts["Dance"] = K.clip(rig, "Dance", [
        (1, rest, {"hips": (0, 0, 0)}),
        (8, merged(rest, zombie, knee_l), {"hips": (0.035, 0, -0.01)}),
        (16, merged(rest, zombie, knee_r), {"hips": (-0.035, 0, -0.01)}),
        (24, merged(rest, zombie, knee_l), {"hips": (0.035, 0, -0.01)}),
        (32, merged(rest, zombie, knee_r), {"hips": (-0.035, 0, -0.01)}),
        (42, merged(rest, boo), {"hips": (0, 0, 0.05)}),
        (50, merged(rest, boo, {"head": (-10, 0, 0)}), {"hips": (0, 0, -0.01)}),
        (62, rest, {"hips": (0, 0, 0)}),
    ])

    # hand at the brow, scanning left and right
    brow = {f"upper_arm.{R}": (0, -38, 52), f"lower_arm.{R}": (0, 0, 142), f"hand.{R}": (0, 0, -15)}
    acts["LookAround"] = K.clip(rig, "LookAround", [
        (1, rest, None),
        (12, merged(rest, brow, {"head": (-4, 0, 0), "chest": (0, 0, 0)}), None),
        (28, merged(rest, brow, {"head": (-4, 0, 38), "chest": (0, 0, 12)}), None),
        (36, merged(rest, brow, {"head": (-4, 0, 38), "chest": (0, 0, 12)}), None),
        (54, merged(rest, brow, {"head": (-4, 0, -38), "chest": (0, 0, -12)}), None),
        (62, merged(rest, brow, {"head": (-4, 0, -38), "chest": (0, 0, -12)}), None),
        (74, merged(rest, brow, {"head": (0, 0, 0), "chest": (0, 0, 0)}), None),
        (84, rest, None),
    ])

    # jump scare: hop with flailing arms, then a rattling shiver
    flail = {f"upper_arm.{L}": (0, -40, -25), f"upper_arm.{R}": (0, 40, -25), f"lower_arm.{L}": (0, -45, 0), f"lower_arm.{R}": (0, 45, 0),
             "head": (-18, 0, 0), "chest": (-8, 0, 0), f"upper_leg.{L}": (-20, 0, 0), f"lower_leg.{L}": (40, 0, 0)}
    shiver_a = merged(rest, {f"lower_arm.{L}": (0, 0, -70), f"lower_arm.{R}": (0, 0, 70), "chest": (6, 0, 4), "head": (10, 0, 6), "spine": (4, 0, 0),
                             f"upper_leg.{L}": (-6, 0, 0), f"lower_leg.{L}": (12, 0, 0), f"upper_leg.{R}": (-6, 0, 0), f"lower_leg.{R}": (12, 0, 0)})
    shiver_b = merged(shiver_a, {"chest": (6, 0, -4), "head": (10, 0, -6)})
    acts["Spooked"] = K.clip(rig, "Spooked", [
        (1, rest, {"hips": (0, 0, 0)}),
        (5, merged(rest, flail), {"hips": (0, 0, 0.09)}),
        (12, merged(rest, flail), {"hips": (0, 0, 0.05)}),
        (17, shiver_a, {"hips": (0, 0, -0.03)}),
        (20, shiver_b, {"hips": (0.006, 0, -0.03)}),
        (23, shiver_a, {"hips": (-0.006, 0, -0.03)}),
        (26, shiver_b, {"hips": (0.006, 0, -0.03)}),
        (29, shiver_a, {"hips": (-0.006, 0, -0.03)}),
        (32, shiver_b, {"hips": (0, 0, -0.03)}),
        (46, rest, {"hips": (0, 0, 0)}),
    ])
    return acts


NEW_MOTIONS = ("Walk", "Dance", "LookAround", "Spooked")


# =============================================================== naming
CANON = ["skull", "spine", "ribcage", "pelvis", "humerus", "radius_ulna", "hand", "femur", "tibia_fibula", "foot",
         "knee_joint", "knee_ligament", "patellar_tendon", "achilles_tendon", "shoulder_ligament", "shoulder_girdle"]


def canonical_names():
    """Left side keeps the canonical part name; every other piece is <part>__<detail>.
    The app treats any mesh named <part> or <part>__* as that anatomical part."""
    ren = {"spine__thoracic": "spine"}
    for c in CANON:
        ren[f"{c}_l"] = c
        ren[f"{c}_r"] = f"{c}__r"
    for old, new in ren.items():
        ob = bpy.data.objects.get(old)
        if ob:
            ob.name = new
            ob.data.name = new
            parts[new] = parts.pop(old)


def merge_details():
    """Join each rigid detail piece (<part>__<detail>: skull__jaw, skull__sunglasses, ribcage__cartilage,
    knee_joint__meniscus_r, ...) into its own part's mesh when both ride the same bone, so the part pops
    out of the body whole. (The VRM exporter drops meshes parented to meshes, so they are merged, not
    nested.) Materials stay separate primitives; the jaw's mouth shape keys carry over by name.
    Side pieces (<part>__r), muscles, and the loose ligament straps stay separate parts."""
    for name in list(parts):
        if "__" not in name or name.endswith("__r") or name.startswith(("muscles", "ligaments")):
            continue
        base, detail = name.split("__", 1)
        owner = f"{base}__r" if detail.endswith("_r") else base
        if owner not in parts or parts[owner][0] != parts[name][0] or parts[owner][1] == "muscle":
            continue
        ob, own = bpy.data.objects[name], bpy.data.objects[owner]
        keys = ob.data.shape_keys
        if keys and not own.data.shape_keys:
            for kb in keys.key_blocks:              # same names on the owner, so join matches them
                own.shape_key_add(name=kb.name, from_mix=False)
        K.join([own, ob], owner)
        parts.pop(name)
        print("MERGE", name, "->", owner)

# =============================================================== main
def motions_only():
    """--motions: rebuild only the rig and export the NEW_MOTIONS clips (model.vrm and older clips are untouched)."""
    rig = build_rig()
    setup_vrm(rig, expressions=False)
    acts = motions(rig)
    animdir = os.path.join(OUT, "animations")
    os.makedirs(animdir, exist_ok=True)
    for name in NEW_MOTIONS:
        print("EXPORT_VRMA", name, K.export_vrma(os.path.join(animdir, f"{name}.vrma"), rig.ob, acts[name]))


def main():
    if MOTIONS_ONLY:
        motions_only()
        return
    skull = build_skull()
    jaw = build_jaw()
    frames, lenses = build_sunglasses()
    curve = build_spine()
    build_ribcage(curve)
    build_pelvis()
    for side, s in SIDES:
        build_leg(side, s)
        build_arm(side, s)
    build_soft_tissue()
    reg(skull, "head", "skull")
    reg(jaw, "head", "skull")
    reg(frames, "head", "flat")
    reg(lenses, "head", "flat")
    K.assign(frames, K.flat_material("glasses_frame", (0.93, 0.94, 0.96), 0.18, 0.0))
    K.assign(lenses, K.flat_material("glasses_lens", (0.015, 0.017, 0.022), 0.04, 0.85))
    # polygon budgets (triangles) by material
    caps = {"bone": 12000, "skull": 70000, "cartilage": 5000, "ligament": 12000, "tendon": 8000, "muscle": 16000, "flat": 16000}
    if FAST:
        caps = {k: v // 3 for k, v in caps.items()}
    for name, (_, mat) in parts.items():
        ob = bpy.data.objects[name]
        cap = caps[mat] * (3 if name.startswith(("ribcage", "spine__thoracic", "hand_", "foot_", "pelvis")) else 1)
        K.budget(ob, cap)
    total = sum(K.tris(bpy.data.objects[n]) for n in parts)
    print(f"TRIS total={total}")
    mats = materials()
    texdir = os.path.join(OUT, "_textures_tmp")
    for key, (mat, size, ao) in mats.items():
        objs = [bpy.data.objects[n] for n, (_, m) in parts.items() if m == key]
        if not objs:
            continue
        if MODEL_ONLY:
            for o in objs:
                K.assign(o, mat)
        else:
            print(f"BAKE {key} objects={len(objs)} size={size}")
            K.bake_atlas(f"bonez_{key}", objs, mat, size, texdir, ao=ao, normal_fmt="JPEG")
    jaw_shapes(jaw)
    rig = build_rig()
    for name, (bone, mat) in parts.items():
        ob = bpy.data.objects[name]
        if mat == "muscle":
            rig.skin(ob, power=5.0, max_infl=3)          # muscles stretch across joints
        else:
            rig.attach_rigid(ob, bone)                  # rigid: clickable, detachable, fadeable
    canonical_names()
    merge_details()
    setup_vrm(rig)
    acts = motions(rig)
    if not MODEL_ONLY:
        r = K.export_vrm(os.path.join(OUT, "model.vrm"), rig.ob)
        print("EXPORT_VRM", r)
        animdir = os.path.join(OUT, "animations")
        os.makedirs(animdir, exist_ok=True)
        for name, act in acts.items():
            print("EXPORT_VRMA", name, K.export_vrma(os.path.join(animdir, f"{name}.vrma"), rig.ob, act))
        K.report(os.path.join(OUT, "model.vrm"))
        import shutil
        shutil.rmtree(texdir, ignore_errors=True)
    if PREVIEW:
        previews(rig, acts)


def previews(rig, acts):
    os.makedirs(PREVIEW, exist_ok=True)
    P = lambda name, **kw: K.preview(os.path.join(PREVIEW, name + ".png"), rig_ob=rig.ob, **kw)
    P("front", target=(0, 0, 0.92), dist=4.6, height=0.08, act=acts["Idle"], frame=1)
    P("back", target=(0, 0, 0.92), dist=4.6, height=0.08, yaw=180, act=acts["Idle"], frame=1)
    P("dab", target=(0, 0, 0.95), dist=4.6, height=0.08, act=acts["Dab"], frame=20)
    P("think", target=(0, 0, 0.95), dist=4.6, height=0.08, act=acts["Think"], frame=30)
    # anatomy close-ups in the T-pose (rest)
    for pb in rig.ob.pose.bones:
        pb.rotation_quaternion = (1, 0, 0, 0)
        pb.location = (0, 0, 0)
    sq = (800, 800)
    P("skull", target=(0, -0.02, 1.66), dist=0.75, height=0.02, lens=60, yaw=-25, size=sq)
    P("skull_front", target=(0, -0.02, 1.66), dist=0.7, height=0.0, lens=60, yaw=0, size=sq)
    P("skull_side", target=(0, -0.0, 1.66), dist=0.7, height=0.0, lens=60, yaw=-90, size=sq)
    P("torso", target=(0, -0.02, 1.30), dist=1.6, height=0.05, lens=60, yaw=-15, size=sq)
    P("torso_side", target=(0, 0.0, 1.25), dist=1.8, height=0.0, lens=60, yaw=-90, size=sq)
    P("pelvis", target=(0, 0, 0.95), dist=1.2, height=0.1, lens=60, yaw=-10, size=sq)
    P("knee", target=(0.092, 0, 0.50), dist=0.6, height=0.0, lens=60, yaw=20, size=sq)
    P("knee_side", target=(0.092, 0, 0.50), dist=0.6, height=0.0, lens=60, yaw=-90, size=sq)
    P("hand", target=(0.80, -0.0, SH_Z), dist=0.5, height=0.25, lens=60, yaw=0, size=sq)
    P("foot", target=(0.09, -0.06, 0.05), dist=0.6, height=0.15, lens=60, yaw=35, size=sq)
    P("shoulder", target=(0.17, 0.0, 1.43), dist=0.7, height=0.05, lens=60, yaw=-20, size=sq)


main()