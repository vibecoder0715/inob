# Lavars: an ancient volcanic tortoise of the lava caverns, in two forms that share one rig.
#   normal: a sleepy, mossy elder. Basalt carapace with growth-ringed scutes, moss, tiny mushrooms and a
#           dormant mini-volcano on the shell, tan plastron, olive wrinkled skin, half-closed eyes.
#   rage:   Magma Lavars, 18% bigger and bulkier. Obsidian scutes with glowing spikes and lava seams,
#           molten cracks in charcoal skin, horns, blazing eyes, a jagged beak, spiked bracers.
#   blender -b --python slash-it-out/blender/build_lavars.py -- <outdir> --form normal|rage [--preview DIR] [--fast] [--model]
# Output: model.glb (skinned, baked PBR atlases with emission for rage; clips Idle Windup Attack Hit Taunt Death
# plus TransformOut (normal) / TransformIn (rage) and Yawn (normal) / Throw (rage); "aa" mouth morph).
# The transformation is staged by the app: normal plays TransformOut (shudder, withdraw into the shell),
# then the app cross-fades to rage, whose TransformIn starts in that same withdrawn pose and bursts out.
import sys, os, math, random
sys.path.insert(0, os.path.join(os.path.dirname(os.path.abspath(__file__)), "..", "..", "tools", "blender"))
import inob_kit as K
import bpy
from mathutils import Vector, Matrix, Quaternion

ARGS = K.cli_args()
OUT = os.path.abspath(ARGS[0] if ARGS else "slash-it-out/objects/lavars-normal")
PREVIEW = ARGS[ARGS.index("--preview") + 1] if "--preview" in ARGS else None
FORM = ARGS[ARGS.index("--form") + 1] if "--form" in ARGS else "normal"
RAGE = FORM == "rage"
FAST = "--fast" in ARGS
MODEL_ONLY = "--model" in ARGS
R = 1.8 if FAST else 1.0
TEX = 1024 if FAST else 4096
S = 1.18 if RAGE else 1.0           # overall size (applied after modeling)
L = 1.22 if RAGE else 1.0           # limb bulk
K.reset()
V = Vector
SIDES = (("l", 1.0), ("r", -1.0))
pieces = {}                         # name -> (material, bind): bone name (rigid) or list / None (skinned)
rnd = random.Random(7)


def put(ob, mat, bind=None):
    pieces[ob.name] = (mat, bind)
    return ob


def mx(p, s):
    return (p[0] * s, p[1], p[2])


# ---------------------------------------------------------------- anatomy (Z up, facing -Y, left = +X)
HIP_Z = 0.72
TC = V((0, -0.04, 1.05))
TRX, TRY, TRZ = 0.44, 0.36, 0.50                 # torso ellipsoid (true surface half-axes)
NECK = [(0, -0.06, 1.40), (0, -0.16, 1.60), (0, -0.27, 1.74)]
HEAD = V((0, -0.36, 1.80))
JAW_HINGE = V((0, -0.28, 1.755))
EYE_R = 0.031
if RAGE:
    ARM = {s: [mx((0.40, -0.04, 1.40), s), mx((0.66, -0.10, 1.22), s), mx((0.76, -0.22, 0.98), s), mx((0.79, -0.27, 0.86), s)] for _, s in SIDES}
else:
    ARM = {s: [mx((0.40, -0.04, 1.40), s), mx((0.62, -0.10, 1.18), s), mx((0.70, -0.18, 0.92), s), mx((0.72, -0.22, 0.80), s)] for _, s in SIDES}
LEG = {s: [mx((0.26, 0.02, 0.74), s), mx((0.31, -0.08, 0.42), s), mx((0.33, -0.02, 0.13), s), mx((0.34, -0.16, 0.05), s)] for _, s in SIDES}
TAIL = [(0, 0.22, 0.66), (0, 0.36, 0.60), (0, 0.48, 0.55), (0, 0.57, 0.53)]


def eye_center(s):
    return HEAD + V((0.088 * s, -0.112, 0.040))


def gaze(s):
    return V((0.50 * s, -0.86, 0.05)).normalized()


# ---------------------------------------------------------------- shell geometry
SC = V((0, 0.06, 1.08))
SRX, SRY, SRZ = 0.58, 0.40, 0.62
A_MAX, B_MIN, B_MAX = 92.0, -62.0, 84.0          # azimuth (0 = straight back) and elevation, degrees


def shell_dir(a, b):
    a, b = math.radians(a), math.radians(b)
    return V((math.cos(b) * math.sin(a), math.cos(b) * math.cos(a), math.sin(b)))


def shell_pt(a, b, off=0.0):
    d = shell_dir(a, b)
    p = V((SRX * d.x, SRY * d.y, SRZ * d.z))
    return SC + p + shell_nrm(a, b) * off


def shell_nrm(a, b):
    d = shell_dir(a, b)
    return V((d.x / SRX, d.y / SRY, d.z / SRZ)).normalized()


def scute(name, a0, a1, b0, b1, h0, gap=1.4, n=12, rings=7):
    """One horn plate on the carapace: domed, with concentric growth-ring terraces, inset from its
    neighbours by `gap` degrees so the seams between plates read clearly."""
    bm = 0.5 * (b0 + b1)
    ga = gap / max(0.35, math.cos(math.radians(bm)))
    a0, a1, b0, b1 = a0 + ga, a1 - ga, b0 + gap, b1 - gap

    def f(u, v):
        s, t = 2 * u - 1, 2 * v - 1
        r = min(1.0, (s ** 4 + t ** 4) ** 0.25)
        h = 0.006 + h0 * (1 - r * r) ** 0.7
        if rings:
            h += 0.0035 * (0.5 + 0.5 * math.cos(r * math.pi * rings)) * (1 - r) ** 0.5
        a, b = a0 + (a1 - a0) * u, b0 + (b1 - b0) * v
        return tuple(shell_pt(a, b, h))
    ob = K.grid_surface(name, f, n, n)
    return K.solidify(ob, 0.012)


SCUTES = []                                      # (name, a0, a1, b0, b1, kind)


def scute_layout():
    vb = [-50, -22, 6, 32, 56, 74]
    for i in range(5):
        SCUTES.append((f"v{i}", -20, 20, vb[i], vb[i + 1], "vertebral"))
    cb = [-50, -12, 22, 50, 74]
    for sd in (1, -1):
        for i in range(4):
            a0, a1 = (20, 64) if sd > 0 else (-64, -20)
            SCUTES.append((f"c{sd}{i}", a0, a1, cb[i], cb[i + 1], "costal"))
        mb = [-50, -34, -18, -3, 12, 27, 42, 58, 74]
        for i in range(8):
            a0, a1 = (64, A_MAX) if sd > 0 else (-A_MAX, -64)
            SCUTES.append((f"m{sd}{i}", a0, a1, mb[i], mb[i + 1], "marginal"))
    tb = [-A_MAX, -46, 0, 46, A_MAX]
    for i in range(4):
        SCUTES.append((f"t{i}", tb[i], tb[i + 1], 74, B_MAX, "nuchal"))
    bb = [-A_MAX, -64, -32, 0, 32, 64, A_MAX]
    for i in range(6):
        SCUTES.append((f"b{i}", bb[i], bb[i + 1], B_MIN, -50, "marginal"))


def build_shell():
    scute_layout()
    base = K.grid_surface("shell_base", lambda u, v: tuple(shell_pt(-A_MAX + 2 * A_MAX * u, B_MIN + (B_MAX - B_MIN) * v, -0.004)), 72, 56)
    put(K.solidify(base, 0.03), "seam", "spine")
    # a dark liner just inside, so the open front shows a shadowed shell cavity rather than the glowing seam layer
    liner = K.grid_surface("shell_liner", lambda u, v: tuple(shell_pt(-A_MAX + 2 * A_MAX * u, B_MIN + (B_MAX - B_MIN) * v, -0.024)), 60, 44)
    put(K.solidify(liner, 0.004), "liner", "spine")
    build_bridges()
    plates = []
    for name, a0, a1, b0, b1, kind in SCUTES:
        h0 = {"vertebral": 0.040, "costal": 0.034, "marginal": 0.020, "nuchal": 0.018}[kind] * (1.5 if RAGE else 1.0)
        plates.append(scute("sc_" + name, a0, a1, b0, b1, h0, rings=0 if RAGE else 7))
    put(K.join(plates, "carapace"), "scute", "spine")
    # chunky rolled rim along the open edge of the shell
    loop = [shell_pt(A_MAX, B_MIN + (B_MAX - B_MIN) * i / 30, 0.006) for i in range(31)]
    loop += [shell_pt(A_MAX - 2 * A_MAX * i / 12, B_MAX, 0.006) for i in range(1, 12)]
    loop += [shell_pt(-A_MAX, B_MAX - (B_MAX - B_MIN) * i / 30, 0.006) for i in range(31)]
    loop += [shell_pt(-A_MAX + 2 * A_MAX * i / 24, B_MIN, 0.006) for i in range(1, 24)]
    put(K.tube("shell_rim", [tuple(p) for p in loop], 0.022, cyclic=True, res=2, bevel_res=4), "scute", "spine")
    if RAGE:
        rage_shell()
    else:
        mossy_shell()


def build_bridges():
    """The bony bridge that joins carapace and plastron along each flank, between the arm and leg openings."""
    plates = []
    for sd in (1, -1):
        for i, (z0, z1) in enumerate(((0.84, 0.96), (0.97, 1.09), (1.10, 1.20))):
            def f(u, v, z0=z0, z1=z1):
                z = z0 + (z1 - z0) * v
                b = math.degrees(math.asin(max(-1.0, min(1.0, (z - SC.z) / SRZ))))
                outer = shell_pt(A_MAX * sd, b, 0.004)
                amax = 38 + 20 * min(1.0, (z - 0.62) / 0.3)
                inner = torso_pt(amax * sd, z, 0.040)
                p = inner.lerp(outer, u)
                bulge = math.sin(u * math.pi) * 0.035
                p += V((sd * bulge, -bulge * 0.4, 0))
                return tuple(p)
            plates.append(K.solidify(K.grid_surface("br", f, 10, 6), 0.012))
    put(K.join(plates, "bridges"), "plastron", "spine")


def scute_center(a0, a1, b0, b1):    return 0.5 * (a0 + a1), 0.5 * (b0 + b1)


def rage_shell():
    """Obsidian spikes erupt from every vertebral and costal scute, the marginals grow serrations,
    and molten rock oozes from the spike bases down the seams."""
    spikes, tips, drips = [], [], []
    for name, a0, a1, b0, b1, kind in SCUTES:
        a, b = scute_center(a0, a1, b0, b1)
        if kind in ("vertebral", "costal"):
            ln, r = (0.30, 0.070) if kind == "vertebral" else (0.22, 0.058)
            base = shell_pt(a, b, 0.03)
            d = (shell_nrm(a, b) + V((0, 0, 0.35))).normalized()
            tip = base + d * ln
            spikes.append(K.cone_to("spk", tuple(base), tuple(tip), r, curve=0.12, curl_dir=(0, 0, 1)))
            tb = base.lerp(tip, 0.78)
            tips.append(K.cone_to("tip", tuple(tb), tuple(tip + d * 0.004), r * 0.30, curve=0.0))
            if rnd.random() < 0.55:
                pts, rr = [], []
                bb = b
                aa = a + rnd.uniform(-4, 4)
                for i in range(9):
                    pts.append(tuple(shell_pt(aa, bb, 0.034 - 0.002 * i)))
                    rr.append(0.016 * (1 - i / 10) + 0.004)
                    bb -= 4.0 + rnd.uniform(0, 1.5)
                    aa += rnd.uniform(-1.5, 1.5)
                drips.append(K.tube("drip", pts, rr, res=6, bevel_res=3))
        elif kind == "marginal" and abs(a) > 60:
            base = shell_pt(a, b, 0.02)
            out = (shell_nrm(a, b) + V((math.copysign(0.6, a), 0.25, -0.2))).normalized()
            spikes.append(K.cone_to("ser", tuple(base), tuple(base + out * 0.11), 0.030, curve=0.1, curl_dir=(0, 0, -1)))
    put(K.join(spikes, "shell_spikes"), "obsidian", "spine")
    put(K.join(tips + drips, "shell_lava"), "lava", "spine")


def mossy_shell():
    """Moss cushions on the upward-facing plates, three little mushrooms, and a dormant mini-volcano
    with a faint ember in its crater on the top vertebral plate."""
    m = K.MB("moss", 0.006 * R)
    for name, a0, a1, b0, b1, kind in SCUTES:
        if b1 < 10:
            continue
        for _ in range(5 if kind != "nuchal" else 3):
            a = rnd.uniform(a0 + 3, a1 - 3)
            b = rnd.uniform(max(b0, 0.5 * (b0 + b1)), b1 - 1)
            n = shell_nrm(a, b)
            c = shell_pt(a, b, 0.040 if kind in ("vertebral", "costal") else 0.026)
            q = V((0, 0, 1)).rotation_difference(n)
            m.ell(tuple(c), (rnd.uniform(0.035, 0.07), rnd.uniform(0.03, 0.06), 0.016), q)
    moss = m.mesh("moss")
    K.displace(moss, 0.008, 0.02, "CLOUDS")
    K.displace(moss, 0.003, 0.006, "CLOUDS")
    put(moss, "moss", "spine")
    caps, stems = [], []
    for a, b, h in ((70, -30, 0.06), (75, -20, 0.045), (66, -38, 0.035)):
        base = shell_pt(a, b, 0.02)
        n = (shell_nrm(a, b) + V((0, 0, 0.8))).normalized()
        top = base + n * h
        stems.append(K.tube("stem", [tuple(base), tuple(base.lerp(top, 0.5) + V((0.004, 0, 0))), tuple(top)], [0.009, 0.007, 0.007], res=6))
        cap = K.sphere("cap", 1.0, (0, 0, 0), (h * 0.55, h * 0.55, h * 0.32), seg=24, rings=12)
        q = V((0, 0, 1)).rotation_difference(n)
        cap.data.transform(Matrix.Translation(top) @ q.to_matrix().to_4x4())
        caps.append(cap)
    put(K.join(stems, "mushroom_stems"), "stem", "spine")
    put(K.join(caps, "mushroom_caps"), "mushroom", "spine")
    # dormant mini-volcano on vertebral 4
    a, b = 0.0, 64.0
    base, n = shell_pt(a, b, 0.035), shell_nrm(a, b)
    q = V((0, 0, 1)).rotation_difference(n).to_matrix().to_4x4()

    def cone(u, v):
        ang = u * 2 * math.pi
        rad = 0.085 * (1 - v) + 0.030 * v
        h = 0.075 * (1 - (1 - v) ** 1.6)
        if v > 0.85:
            h -= (v - 0.85) * 0.25                   # crater lip folds inward
        rad *= 1 + 0.08 * math.sin(ang * 5 + v * 3)
        p = V((math.cos(ang) * rad, math.sin(ang) * rad, h))
        return tuple(Matrix.Translation(base) @ q @ p)
    vol = K.solidify(K.grid_surface("volcano", cone, 48, 14, cyclic_u=True), 0.006)
    K.displace(vol, 0.004, 0.015)
    put(vol, "scute", "spine")
    ember = K.sphere("ember", 1.0, (0, 0, 0), (0.026, 0.026, 0.008), seg=24, rings=8)
    ember.data.transform(Matrix.Translation(base) @ q @ Matrix.Translation((0, 0, 0.060)))
    put(ember, "ember", "spine")


# ---------------------------------------------------------------- plastron (belly armour)
def torso_pt(al, z, off=0.0):
    k = math.sqrt(max(0.0, 1 - ((z - TC.z) / TRZ) ** 2))
    a = math.radians(al)
    p = V((TRX * k * math.sin(a), TC.y - TRY * k * math.cos(a), z))
    nrm = V(((p.x - TC.x) / TRX ** 2, (p.y - TC.y) / TRY ** 2, (z - TC.z) / TRZ ** 2)).normalized()
    return p + nrm * off


def build_plastron():
    rows = [0.62, 0.76, 0.90, 1.03, 1.15, 1.25, 1.33]
    plates = []
    for i in range(len(rows) - 1):
        z0, z1 = rows[i] + 0.006, rows[i + 1] - 0.006
        amax = 38 + 20 * min(1.0, (z0 - 0.62) / 0.3)
        for sd in (1, -1):
            a0, a1 = (1.6, amax) if sd > 0 else (-amax, -1.6)

            def f(u, v, a0=a0, a1=a1, z0=z0, z1=z1):
                s_, t_ = 2 * u - 1, 2 * v - 1
                r = min(1.0, (s_ ** 4 + t_ ** 4) ** 0.25)
                h = 0.035 + 0.014 * (1 - r * r) ** 0.6 + (0 if RAGE else 0.002 * (0.5 + 0.5 * math.cos(r * math.pi * 5)))
                return tuple(torso_pt(a0 + (a1 - a0) * u, z0 + (z1 - z0) * v, h))
            plates.append(K.solidify(K.grid_surface("pl", f, 12, 8), 0.010))
    put(K.join(plates, "plastron"), "plastron", "spine")


# ---------------------------------------------------------------- body (one seamless skin)
def build_body():
    m = K.MB("body", 0.008 * R)
    m.ell(tuple(TC), (TRX, TRY, TRZ))
    m.ell((0, -0.02, 1.32), (0.40, 0.30, 0.17))                               # shoulders
    m.path(NECK, [0.13, 0.115, 0.105])
    m.ell(tuple(HEAD), (0.135, 0.165, 0.115))
    m.ell(tuple(HEAD + V((0, -0.115, -0.012))), (0.105, 0.10, 0.085))        # snout
    for s in (1, -1):
        brow_lo = -0.012 if RAGE else 0.0
        m.ell(tuple(HEAD + V((0.072 * s, -0.098, 0.074 + brow_lo))), (0.050, 0.046, 0.024), (0, -18 * s if RAGE else 0, 0))
        m.ell(tuple(HEAD + V((0.092 * s, -0.020, -0.030))), (0.058, 0.080, 0.070))   # cheeks
        m.ball(tuple(eye_center(s)), EYE_R * 0.95, neg=True)
    m.ell(tuple(HEAD + V((0, -0.150, -0.088))), (0.105, 0.120, 0.034), neg=True)   # room for the lower jaw
    for _, s in SIDES:
        a, l = ARM[s], LEG[s]
        m.ball(a[0], 0.13 * L)
        m.path(a[:3], [0.115 * L, 0.096 * L, 0.086 * L])
        m.ell(tuple(V(a[1]).lerp(V(a[2]), 0.35)), (0.10 * L, 0.10 * L, 0.12 * L))     # forearm bulk
        m.ell(tuple(V(a[2]).lerp(V(a[3]), 0.55)), (0.085 * L, 0.070 * L, 0.078 * L))
        m.ell(tuple(V(l[0]).lerp(V(l[1]), 0.40)), (0.17 * L, 0.16 * L, 0.20))
        m.path(l[:3], [0.16 * L, 0.13 * L, 0.125 * L])
        m.ell(tuple(V(l[2]).lerp(V(l[3]), 0.5)) , (0.13 * L, 0.17 * L, 0.065))
    m.path(TAIL, [0.080, 0.060, 0.040, 0.016])
    body = m.mesh("body")
    K.displace(body, 0.004, 0.05)
    return put(body, "skin", None)


def surface_hit(ob, origin, direction):
    hit, loc, nrm, _ = ob.ray_cast(V(origin), V(direction).normalized())
    return (loc, nrm) if hit else (None, None)


def build_limb_scales():
    """Big overlapping scales down the front of the forearms and shins, placed by ray casts onto the skin."""
    body = bpy.data.objects["body"]
    out = []
    for _, s in SIDES:
        segs = [(V(ARM[s][1]), V(ARM[s][2]), V((0.2 * s, -1, 0.15))), (V(LEG[s][1]).lerp(V(LEG[s][2]), 0.1), V(LEG[s][2]), V((0.15 * s, -1, 0)))]
        for a, b, front in segs:
            ax = (b - a).normalized()
            side = ax.cross(front).normalized()
            for i in range(8):
                c = a.lerp(b, 0.05 + i * 0.12)
                for j in (-2, -1, 0, 1, 2):
                    j = j + (0.5 if i % 2 else 0.0)                       # staggered rows overlap like shingles
                    d = (front.normalized() + side * j * 0.42).normalized()
                    loc, nrm = surface_hit(body, c + d * 0.4, -d)
                    if loc is None:
                        continue
                    sz = 0.040 * L * (1 - 0.12 * abs(j))
                    sc = K.sphere("ls", 1.0, (0, 0, 0), (sz, sz * 0.9, 0.009), seg=14, rings=6)
                    q = V((0, 0, 1)).rotation_difference(nrm)
                    sc.data.transform(Matrix.Translation(loc + nrm * 0.002) @ q.to_matrix().to_4x4())
                    out.append(sc)
    put(K.join(out, "limb_scales"), "limbscale", None)


def build_digits():
    claws = []
    for side, s in SIDES:
        a = ARM[s]
        hand = V(a[2]).lerp(V(a[3]), 0.6)
        fwd = (V(a[3]) - V(a[2])).normalized()
        for k, spread in enumerate((-0.55, -0.18, 0.18, 0.55)):
            d = (Quaternion((0, 0, 1), spread * s) @ fwd + V((0, -0.35, 0))).normalized()
            base = hand + d * 0.06 * L
            claws.append(K.cone_to("hc", tuple(base), tuple(base + d * (0.07 if RAGE else 0.05) * L + V((0, 0, -0.02))), 0.016 * L, curve=0.25))
        l = LEG[s]
        toe = V(l[3])
        for k, spread in enumerate((-0.5, -0.17, 0.17, 0.5)):
            d = Quaternion((0, 0, 1), spread * s) @ V((0, -1, 0))
            base = toe + d * 0.08 * L + V((0, 0, 0.015))
            claws.append(K.cone_to("tc", tuple(base), tuple(base + d * (0.06 if RAGE else 0.04) + V((0, 0, -0.02))), 0.022 * L, curve=0.2))
    put(K.join(claws, "claws"), "claw", None)


def cap_surface(name, center, r, axis, rho_deg, nu=32, nv=10):
    """A spherical cap (eyelid) of angular radius rho around `axis`."""
    axis = V(axis).normalized()
    u0 = axis.orthogonal().normalized()
    w0 = axis.cross(u0)

    def f(u, v):
        th = math.radians(rho_deg) * (0.04 + 0.96 * v)
        ph = u * 2 * math.pi
        d = axis * math.cos(th) + (u0 * math.cos(ph) + w0 * math.sin(ph)) * math.sin(th)
        return tuple(V(center) + d * r)
    return K.solidify(K.grid_surface(name, f, nu, nv, cyclic_u=True), 0.004)


def build_face():
    eyes, pupils, lids = [], [], []
    for s in (1, -1):
        c = eye_center(s)
        eyes.append(K.sphere("eye", EYE_R, tuple(c), seg=32, rings=16))
        g = gaze(s)
        p = K.sphere("pupil", 1.0, (0, 0, 0), (0.010, 0.010, 0.003) if not RAGE else (0.0035, 0.012, 0.003), seg=20, rings=10)
        rot = V((0, 0, 1)).rotation_difference(g).to_matrix().to_4x4()
        p.data.transform(Matrix.Translation(c + g * (EYE_R - 0.0012)) @ rot)
        pupils.append(p)
        if RAGE:
            # a heavy, slanted upper lid: tilted toward the snout for a scowl
            up = Quaternion(g, math.radians(-28 * s)) @ V((0, 0, 1))
            lids.append(cap_surface("lid", c, EYE_R * 1.12, up, 62))
        else:
            lids.append(cap_surface("lid", c, EYE_R * 1.12, (0, 0, 1), 98))              # sleepy: half closed
            lids.append(cap_surface("lidlo", c, EYE_R * 1.10, (0, 0.2, -1), 55))
    put(K.join(eyes, "eyes"), "eye", "head")
    put(K.join(pupils, "pupils"), "dark", "head")
    put(K.join(lids, "eyelids"), "skin", "head")
    # upper beak: a horn rim along the mouth line of the snout, dipping to a small hook at the front
    def rim(cy, rx, ry, z, drop, r0):
        pts, rr = [], []
        for i in range(25):
            th = math.radians(-78 + 156 * i / 24)
            c4 = math.cos(th) ** 4
            pts.append(tuple(HEAD + V((rx * math.sin(th), cy - ry * math.cos(th), z - drop * c4))))
            rr.append(r0 * (0.55 + 0.45 * c4))
        return K.tube("rim", pts, rr, res=8, bevel_res=4)
    parts_b = [rim(-0.115, 0.094, 0.092, -0.048, 0.016, 0.015)]
    parts_b.append(K.cone_to("hook", tuple(HEAD + V((0, -0.205, -0.055))), tuple(HEAD + V((0, -0.214, -0.085 if RAGE else -0.078))), 0.013, curve=0.2, curl_dir=(0, 1, 0)))
    if RAGE:
        parts_b += [K.cone_to("bt", tuple(HEAD + V((0.075 * math.sin(math.radians(a)), -0.115 - 0.090 * math.cos(math.radians(a)), -0.055))),
                              tuple(HEAD + V((0.075 * math.sin(math.radians(a)), -0.113 - 0.088 * math.cos(math.radians(a)), -0.080))), 0.008) for a in (-50, -30, 30, 50)]
    put(K.join(parts_b, "beak"), "beak", "head")
    nostrils = [K.sphere("n", 0.0062, tuple(HEAD + V((0.020 * s, -0.199, 0.030)))) for s in (1, -1)]
    put(K.join(nostrils, "nostrils"), "dark", "head")
    # lower jaw: skin + lower beak + mouth, rigid on the jaw bone (carries "aa")
    m = K.MB("jaw", 0.005 * R)
    m.ell(tuple(HEAD + V((0, -0.132, -0.070))), (0.088, 0.088, 0.028), (8, 0, 0))
    for s in (1, -1):
        m.cap(tuple(HEAD + V((0.085 * s, -0.04, -0.06))), tuple(HEAD + V((0.066 * s, -0.15, -0.074))), 0.022)
    if not RAGE:
        m.ell(tuple(HEAD + V((0, -0.150, -0.112))), (0.050, 0.060, 0.030))                 # jowl (beard carrier)
    put(m.mesh("jaw"), "skin", "jaw")
    lb = rim(-0.118, 0.080, 0.090, -0.058, -0.004, 0.012)
    lb.name = "lower_beak"
    put(lb, "beak", "jaw")
    # mouth lining: tucked up inside the snout while closed, swings into view when the jaw opens
    put(K.sphere("mouth", 1.0, tuple(HEAD + V((0, -0.130, -0.044))), (0.062, 0.060, 0.006), seg=32, rings=12), "mouth", "jaw")
    if RAGE:
        horns = []
        for s in (1, -1):
            b0 = HEAD + V((0.090 * s, -0.020, 0.075))
            horns.append(K.cone_to("horn", tuple(b0), tuple(b0 + V((0.10 * s, 0.16, 0.12))), 0.034, curve=0.25, curl_dir=(0, 0, 1)))
            for k in range(3):
                bs = HEAD + V((0.0, 0.02 + k * 0.05, 0.11 - k * 0.012))
                horns.append(K.cone_to("crest", tuple(bs), tuple(bs + V((0, 0.03, 0.06 - k * 0.01))), 0.018 - k * 0.003))
        put(K.join(horns, "horns"), "obsidian", "head")
    else:
        # a wispy beard of hanging moss strands under the chin
        strands = []
        for i in range(13):
            x = (i - 6) * 0.010
            top = HEAD + V((x, -0.150 + 0.004 * abs(i - 6), -0.112))
            ln = 0.11 - 0.008 * abs(i - 6) + 0.01 * ((i * 7) % 3)
            pts = [tuple(top + V((x * 0.25 * t + 0.006 * math.sin(t * 5 + i), -0.02 * t, -ln * t))) for t in (0, 0.33, 0.66, 1.0)]
            strands.append(K.tube("bs", pts, [0.0075, 0.006, 0.004, 0.0015], res=6, bevel_res=3))
        put(K.join(strands, "beard"), "moss", "jaw")


def build_accessories():
    if RAGE:
        out = []
        for side, s in SIDES:
            a = ARM[s]
            c = V(a[1]).lerp(V(a[2]), 0.72)
            d = (V(a[2]) - V(a[1])).normalized()
            r = surface_radius(bpy.data.objects["body"], c, d) + 0.012
            ring = [tuple(c + Quaternion(d, j / 32 * 2 * math.pi) @ d.orthogonal().normalized() * r) for j in range(32)]
            out.append(K.tube("brace", ring, 0.022, cyclic=True, res=4, profile=(0.022, 0.034)))
            for j in range(6):
                o = Quaternion(d, j / 6 * 2 * math.pi) @ d.orthogonal().normalized()
                p0 = c + o * (r + 0.01)
                out.append(K.cone_to("bs", tuple(p0), tuple(p0 + o * 0.07), 0.016))
        put(K.join(out, "bracers"), "obsidian", None)
    else:
        # a string of prayer beads (basalt and jade) round the neck
        c0 = V(NECK[1]).lerp(V(NECK[2]), 0.15)
        body = bpy.data.objects["body"]
        ax = (V(NECK[1]) - V(NECK[0])).normalized()
        r = surface_radius(body, c0, ax, reach=0.18) + 0.02
        beads, jade = [], []
        for j in range(30):
            ang = j / 30 * 2 * math.pi
            o = Quaternion(ax, ang) @ V((1, 0, 0))
            p = c0 + o * r + V((0, 0, -0.05 * max(0.0, -o.y)))
            (jade if j % 5 == 0 else beads).append(K.sphere("bd", 0.026 if j % 5 == 0 else 0.020, tuple(p), seg=16, rings=10))
        put(K.join(beads, "beads"), "bead", "neck01")
        put(K.join(jade, "jade_beads"), "jade", "neck01")


def surface_radius(ob, center, axis, n=12, reach=0.25):
    axis = V(axis).normalized()
    u = axis.orthogonal().normalized()
    dist = []
    for i in range(n):
        d = Quaternion(axis, i / n * 2 * math.pi) @ u
        hit, loc, _, _ = ob.ray_cast(V(center) + d * reach, -d)
        if hit:
            dist.append((loc - V(center)).length)
    dist.sort()
    return dist[len(dist) * 3 // 4] if dist else 0.08


# ---------------------------------------------------------------- materials
def geo(n):
    g = n.node("ShaderNodeNewGeometry")
    nrm = n.node("ShaderNodeSeparateXYZ")
    n.link(g.outputs["Normal"], nrm.inputs[0])
    return nrm


def mat_skin():
    base = (0.020, 0.018, 0.016) if RAGE else (0.17, 0.19, 0.07)
    m, n = K.proc_material("skin", base, 0.7)
    b = n.bsdf()
    co = n.coord("Object")
    nrm = geo(n)
    cell = n.voronoi(co, 55.0, "F1")
    edge = n.voronoi(co, 55.0, "DISTANCE_TO_EDGE")
    fine = n.voronoi(co, 95.0, "DISTANCE_TO_EDGE")
    wrinkle = n.noise(n.coord("Object", (1, 1, 6)), 10.0, 6.0, 0.65, distortion=1.2)
    mott = n.noise(co, 5.0, 4.0, 0.6)
    crev = n.ramp(edge.outputs["Distance"], [(0.0, (1, 1, 1)), (0.05, (0, 0, 0))])
    if RAGE:
        col = n.ramp(mott.outputs["Fac"], [(0.3, (0.012, 0.011, 0.010)), (0.7, (0.045, 0.038, 0.032))])
        cracks = n.voronoi(n.noise(co, 2.0, 2.0, 0.5, distortion=0.6).outputs["Color"], 3.5, "DISTANCE_TO_EDGE")
        crack = n.ramp(cracks.outputs["Distance"], [(0.0, (1, 1, 1)), (0.028, (0, 0, 0))])
        heat = n.ramp(n.noise(co, 2.0, 2.0, 0.5).outputs["Fac"], [(0.42, (0.0, 0.0, 0.0)), (0.62, (1, 1, 1))])
        glow = n.math("MULTIPLY", crack, heat)
        col = n.mix(glow, col, (0.9, 0.30, 0.04))
        n.link(n.mix(glow, (0, 0, 0), (1.0, 0.32, 0.04)), b.inputs["Emission Color"])
        b.inputs["Emission Strength"].default_value = 1.0
    else:
        col = n.ramp(mott.outputs["Fac"], [(0.3, (0.10, 0.12, 0.05)), (0.7, (0.22, 0.23, 0.10))])
        under = n.ramp(n.math("MULTIPLY", nrm.outputs[2], -1.0), [(0.1, (0, 0, 0)), (0.6, (1, 1, 1))])
        col = n.mix(under, col, (0.30, 0.27, 0.15))
        dome = n.ramp(cell.outputs["Distance"], [(0.0, (0.25, 0.25, 0.25)), (0.5, (0, 0, 0))])
        col = n.mix(dome, col, (0.30, 0.31, 0.14))
    col = n.mix(n.math("MULTIPLY", crev, 0.6), col, (0.01, 0.01, 0.006))
    n.link(col, b.inputs["Base Color"])
    h = n.math("ADD", n.math("MULTIPLY", n.math("SUBTRACT", 1.0, crev), 0.45), n.math("MULTIPLY", wrinkle.outputs["Fac"], 0.45))
    h = n.math("ADD", h, n.math("MULTIPLY", n.ramp(fine.outputs["Distance"], [(0, (0, 0, 0)), (0.06, (1, 1, 1))]), 0.15))
    n.link(n.bump(h, 0.45, 0.003), b.inputs["Normal"])
    n.link(n.ramp(crev, [(0, (0.55, 0.55, 0.55)), (1, (0.85, 0.85, 0.85))]) if not RAGE else n.ramp(crev, [(0, (0.35, 0.35, 0.35)), (1, (0.7, 0.7, 0.7))]), b.inputs["Roughness"])
    return m


def mat_scute():
    m, n = K.proc_material("scute", (0.08, 0.07, 0.05), 0.6)
    b = n.bsdf()
    co = n.coord("Object")
    nrm = geo(n)
    big = n.noise(co, 6.0, 5.0, 0.6)
    pits = n.voronoi(co, 140.0, "F1")
    streak = n.noise(n.coord("Object", (1, 1, 5)), 18.0, 4.0, 0.6)
    pit = n.ramp(pits.outputs["Distance"], [(0.0, (1, 1, 1)), (0.18, (0, 0, 0))])
    if RAGE:
        col = n.ramp(big.outputs["Fac"], [(0.3, (0.008, 0.008, 0.010)), (0.7, (0.03, 0.028, 0.032))])
        veins = n.voronoi(n.noise(co, 2.0, 2.0, 0.5, distortion=0.5).outputs["Color"], 2.6, "DISTANCE_TO_EDGE")
        vein = n.ramp(veins.outputs["Distance"], [(0.0, (1, 1, 1)), (0.02, (0, 0, 0))])
        col = n.mix(vein, col, (0.9, 0.25, 0.03))
        n.link(n.mix(vein, (0, 0, 0), (1.0, 0.30, 0.03)), b.inputs["Emission Color"])
        b.inputs["Emission Strength"].default_value = 1.0
        n.link(n.mix(vein, 0.12, 0.6), b.inputs["Roughness"])
    else:
        col = n.ramp(big.outputs["Fac"], [(0.3, (0.045, 0.040, 0.032)), (0.55, (0.10, 0.085, 0.062)), (0.8, (0.16, 0.14, 0.10))])
        col = n.mix(n.math("MULTIPLY", streak.outputs["Fac"], 0.5), col, (0.05, 0.04, 0.03))
        up = n.ramp(nrm.outputs[2], [(0.25, (0, 0, 0)), (0.7, (1, 1, 1))])
        moss = n.math("MULTIPLY", up, n.ramp(n.noise(co, 9.0, 4.0, 0.6).outputs["Fac"], [(0.45, (0, 0, 0)), (0.6, (1, 1, 1))]))
        col = n.mix(moss, col, (0.05, 0.10, 0.02))
        n.link(n.mix(moss, 0.62, 0.9), b.inputs["Roughness"])
    col = n.mix(n.math("MULTIPLY", pit, 0.5), col, (0.01, 0.01, 0.01))
    n.link(col, b.inputs["Base Color"])
    h = n.math("ADD", n.math("MULTIPLY", big.outputs["Fac"], 0.4), n.math("MULTIPLY", streak.outputs["Fac"], 0.3))
    h = n.math("SUBTRACT", h, n.math("MULTIPLY", pit, 0.3))
    n.link(n.bump(h, 0.5, 0.003), b.inputs["Normal"])
    return m


def mat_plastron():
    m, n = K.proc_material("plastron", (0.35, 0.25, 0.12), 0.55)
    b = n.bsdf()
    co = n.coord("Object")
    big = n.noise(co, 7.0, 5.0, 0.6)
    streak = n.noise(n.coord("Object", (6, 1, 1)), 14.0, 4.0, 0.6)
    if RAGE:
        col = n.ramp(big.outputs["Fac"], [(0.3, (0.05, 0.030, 0.018)), (0.7, (0.14, 0.08, 0.04))])
        cr = n.voronoi(co, 7.0, "DISTANCE_TO_EDGE")
        crack = n.ramp(cr.outputs["Distance"], [(0.0, (1, 1, 1)), (0.02, (0, 0, 0))])
        col = n.mix(crack, col, (0.9, 0.3, 0.04))
        n.link(n.mix(crack, (0, 0, 0), (1.0, 0.35, 0.04)), b.inputs["Emission Color"])
        b.inputs["Emission Strength"].default_value = 1.0
    else:
        col = n.ramp(big.outputs["Fac"], [(0.3, (0.24, 0.16, 0.07)), (0.7, (0.42, 0.31, 0.15))])
        col = n.mix(n.math("MULTIPLY", streak.outputs["Fac"], 0.4), col, (0.16, 0.10, 0.05))
    n.link(col, b.inputs["Base Color"])
    n.link(n.bump(n.math("ADD", big.outputs["Fac"], streak.outputs["Fac"]), 0.35, 0.002), b.inputs["Normal"])
    return m


def mat_moss():
    m, n = K.proc_material("moss", (0.05, 0.12, 0.02), 0.95)
    b = n.bsdf()
    co = n.coord("Object")
    fuzz = n.noise(co, 220.0, 3.0, 0.7)
    clump = n.noise(co, 25.0, 4.0, 0.6)
    col = n.ramp(clump.outputs["Fac"], [(0.3, (0.025, 0.07, 0.012)), (0.7, (0.10, 0.20, 0.03))])
    col = n.mix(n.math("MULTIPLY", fuzz.outputs["Fac"], 0.5), col, (0.16, 0.26, 0.05))
    n.link(col, b.inputs["Base Color"])
    n.link(n.bump(n.math("ADD", fuzz.outputs["Fac"], clump.outputs["Fac"]), 0.8, 0.003), b.inputs["Normal"])
    b.inputs["Sheen Weight"].default_value = 0.4
    return m


def mat_beak():
    c = (0.015, 0.014, 0.013) if RAGE else (0.09, 0.075, 0.055)
    m, n = K.proc_material("beak", c, 0.35)
    b = n.bsdf()
    streak = n.noise(n.coord("Object", (8, 1, 1)), 20.0, 4.0, 0.6)
    n.link(n.ramp(streak.outputs["Fac"], [(0.3, tuple(x * 0.6 for x in c)), (0.7, tuple(min(1, x * 1.6) for x in c))]), b.inputs["Base Color"])
    n.link(n.bump(streak.outputs["Fac"], 0.25, 0.001), b.inputs["Normal"])
    return m


def materials():
    flat = lambda nm, c, r=0.5, mt=0.0, e=None, es=0.0: (K.flat_material(nm, c, r, mt, e, es), 0, 0)
    mats = {
        "skin": (mat_skin(), TEX, 0.6),
        "scute": (mat_scute(), TEX, 0.7),
        "plastron": (mat_plastron(), TEX // 4, 0.5),
        "beak": (mat_beak(), TEX // 8, 0.4),
        "limbscale": (mat_skin(), TEX // 4, 0.5),
        "claw": flat("claw", (0.012, 0.012, 0.014) if RAGE else (0.20, 0.17, 0.12), 0.3),
        "dark": flat("dark", (0.005, 0.005, 0.005), 0.2),
        "mouth": flat("mouth", (0.6, 0.12, 0.02) if RAGE else (0.22, 0.05, 0.05), 0.4, 0.0, (1.0, 0.22, 0.02) if RAGE else None, 1.4 if RAGE else 0.0),
        "eye": flat("eye", (1.0, 0.55, 0.05) if RAGE else (0.50, 0.30, 0.05), 0.08, 0.0, (1.0, 0.5, 0.04) if RAGE else None, 1.7 if RAGE else 0.0),
        "seam": flat("seam", (1.0, 0.30, 0.03) if RAGE else (0.02, 0.016, 0.013), 0.6, 0.0, (1.0, 0.26, 0.02) if RAGE else (0.35, 0.08, 0.01), 1.6 if RAGE else 0.12),
        "liner": flat("liner", (0.015, 0.012, 0.010), 0.8),
    }
    if RAGE:
        mats["obsidian"] = flat("obsidian", (0.010, 0.010, 0.012), 0.12)
        mats["lava"] = flat("lava", (1.0, 0.45, 0.06), 0.5, 0.0, (1.0, 0.38, 0.05), 2.0)   # stays orange, no clip to white
    else:
        mats["moss"] = (mat_moss(), TEX // 4, 0.5)
        mats["stem"] = flat("stem", (0.55, 0.50, 0.40), 0.7)
        mats["mushroom"] = flat("mushroom", (0.55, 0.10, 0.03), 0.45)
        mats["ember"] = flat("ember", (1.0, 0.35, 0.05), 0.5, 0.0, (1.0, 0.30, 0.04), 2.5)
        mats["bead"] = flat("bead", (0.03, 0.028, 0.025), 0.25)
        mats["jade"] = flat("jade", (0.04, 0.30, 0.15), 0.12)
    return mats


# ---------------------------------------------------------------- rig + clips
def q(p):
    return tuple(V(p) * S)


def build_rig():
    rig = K.Rig("Armature")
    rig.bone("root", (0, 0, 0), q((0, 0, 0.3)), deform=False)
    rig.bone("hips", q((0, 0.02, HIP_Z)), q((0, 0.0, 0.95)), "root")
    rig.bone("spine", q((0, 0.0, 0.95)), q((0, -0.02, 1.20)), "hips")
    rig.bone("chest", q((0, -0.02, 1.20)), q((0, -0.04, 1.40)), "spine")
    rig.bone("neck01", q(NECK[0]), q(NECK[1]), "chest")
    rig.bone("neck02", q(NECK[1]), q(NECK[2]), "neck01")
    rig.bone("head", q(NECK[2]), q(HEAD + V((0, -0.14, 0.02))), "neck02")
    rig.bone("jaw", q(JAW_HINGE), q(HEAD + V((0, -0.22, -0.07))), "head")
    for side, s in SIDES:
        a, l = ARM[s], LEG[s]
        rig.bone(f"shoulder.{side}", q((0.10 * s, -0.04, 1.40)), q(a[0]), "chest")
        rig.bone(f"upper_arm.{side}", q(a[0]), q(a[1]), f"shoulder.{side}")
        rig.bone(f"lower_arm.{side}", q(a[1]), q(a[2]), f"upper_arm.{side}")
        rig.bone(f"hand.{side}", q(a[2]), q(a[3]), f"lower_arm.{side}")
        rig.bone(f"upper_leg.{side}", q(l[0]), q(l[1]), "hips")
        rig.bone(f"lower_leg.{side}", q(l[1]), q(l[2]), f"upper_leg.{side}")
        rig.bone(f"foot.{side}", q(l[2]), q(l[3]), f"lower_leg.{side}")
    tail = rig.chain("tail", [q(p) for p in TAIL], "hips")
    return rig.done(), tail


def m_(*ds):
    out = {}
    for d in ds:
        out.update(d)
    return out


# arm helpers (world-axis Euler degrees): +Y lowers the left arm, -Y lowers the right; -Z swings the left arm
# forward, +Z swings the right arm forward. +X bends a spine/neck forward and swings a leg back.
def arms(lift_l=0.0, fwd_l=0.0, bend_l=0.0, lift_r=None, fwd_r=None, bend_r=None):
    lift_r = lift_l if lift_r is None else lift_r
    fwd_r = fwd_l if fwd_r is None else fwd_r
    bend_r = bend_l if bend_r is None else bend_r
    return {"upper_arm.l": (0, -lift_l, -fwd_l), "lower_arm.l": (0, 0, -bend_l),
            "upper_arm.r": (0, lift_r, fwd_r), "lower_arm.r": (0, 0, bend_r)}


def legs(l=0.0, r=0.0, knee_l=0.0, knee_r=0.0):
    return {"upper_leg.l": (-l, 0, 0), "upper_leg.r": (-r, 0, 0), "lower_leg.l": (knee_l, 0, 0), "lower_leg.r": (knee_r, 0, 0),
            "foot.l": (l - knee_l, 0, 0), "foot.r": (r - knee_r, 0, 0)}


def crouch(k):
    """Withdrawn into the shell: head and neck pulled back, arms tucked, knees bent (k = 0..1)."""
    return m_({"neck01": (-30 * k, 0, 0), "neck02": (55 * k, 0, 0), "head": (-20 * k, 0, 0), "chest": (12 * k, 0, 0), "spine": (10 * k, 0, 0)},
              arms(-35 * k, 40 * k, 70 * k), legs(45 * k, 45 * k, 70 * k, 70 * k))


def clips(rig, tail):
    acts = {}
    rest = m_(arms(-8, 6, 12), legs())
    sleepy = 1.0 if not RAGE else 0.0
    T = lambda amp, ph=0.0: {b: (0, 0, amp * math.sin(ph + i)) for i, b in enumerate(tail)}

    def idle(f):
        t = f / 96 * 2 * math.pi
        return m_(rest, T(6, t), {"spine": (1.5 * math.sin(t), 0, 0), "chest": (1.5 * math.sin(t + 0.5), 0, 0),
                                  "neck01": (6 * sleepy, 0, 3 * math.sin(t * 0.5)), "neck02": (4 * sleepy + 3 * math.sin(t), 0, 0),
                                  "head": (10 * sleepy * (0.6 + 0.4 * math.sin(t)) - 6 * (1 - sleepy), 4 * math.sin(t * 0.5), 0),
                                  "jaw": (2 * (1 - sleepy) * (1 + math.sin(t * 2)), 0, 0)},
                  arms(-8 + 3 * math.sin(t), 6, 12 + 4 * (1 - sleepy) * math.sin(t * 2)))
    acts["Idle"] = K.clip(rig, "Idle", [(f, idle(f), {"hips": (0, 0, -0.008 * (1 - math.cos(f / 96 * 4 * math.pi)) / 2)}) for f in range(1, 98, 12)], loop=True)

    wind = m_(rest, T(10), {"spine": (-14, 0, 12), "chest": (-6, 0, 8), "neck02": (-10, 0, 0), "head": (-8, 0, 0)},
              arms(70, 20, 60, 30, -10, 20) if not RAGE else arms(95, 10, 50))
    acts["Windup"] = K.clip(rig, "Windup", [(1, rest, {"hips": (0, 0, 0)}), (14, wind, {"hips": (0, 0.06, -0.06)}), (22, wind, {"hips": (0, 0.06, -0.07)})])
    if RAGE:
        # shell slam: hop, then slam both fists into the ground (the shockwave lane telegraph)
        up = m_(rest, T(12), {"spine": (-18, 0, 0), "head": (-15, 0, 0), "jaw": (25, 0, 0)}, arms(110, 15, 40))
        slam = m_(rest, T(16), {"spine": (28, 0, 0), "chest": (12, 0, 0), "neck02": (-10, 0, 0), "head": (-10, 0, 0), "jaw": (30, 0, 0)},
                  arms(-20, 85, 10), legs(40, 40, 60, 60))
        acts["Attack"] = K.clip(rig, "Attack", [(1, wind, {"hips": (0, 0.06, -0.06)}), (8, up, {"hips": (0, 0.0, 0.22)}), (14, slam, {"hips": (0, -0.10, -0.20)}),
                                                (22, slam, {"hips": (0, -0.10, -0.21)}), (40, rest, {"hips": (0, 0, 0)})])
        throw0 = m_(rest, {"spine": (-20, 0, 0), "head": (-10, 0, 0)}, arms(150, -10, 70))
        throw1 = m_(rest, {"spine": (24, 0, 0), "head": (5, 0, 0), "jaw": (28, 0, 0)}, arms(60, 70, 0))
        acts["Throw"] = K.clip(rig, "Throw", [(1, rest, None), (16, throw0, None), (22, throw1, None), (30, throw1, None), (46, rest, None)])
    else:
        swipe = m_(rest, T(14), {"spine": (16, 0, -18), "chest": (8, 0, -10), "head": (4, 0, 10)}, arms(30, 20, 60, 20, 80, 0))
        acts["Attack"] = K.clip(rig, "Attack", [(1, wind, {"hips": (0, 0.06, -0.06)}), (8, swipe, {"hips": (0, -0.10, -0.04)}), (14, swipe, {"hips": (0, -0.12, -0.04)}),
                                                (32, rest, {"hips": (0, 0, 0)})])
    hit = m_(rest, T(18), {"spine": (-14, 0, 10), "chest": (-6, 0, 6), "neck02": (-12, 0, 0), "head": (-12, 0, -16), "jaw": (18, 0, 0)}, arms(25, -15, 30))
    acts["Hit"] = K.clip(rig, "Hit", [(1, rest, {"hips": (0, 0, 0)}), (5, hit, {"hips": (0, 0.10, 0.02)}), (20, rest, {"hips": (0, 0, 0)})])
    if RAGE:
        roar = lambda k: m_(rest, T(10, k), {"spine": (-10, 0, 0), "chest": (-10, 0, 0), "neck01": (-10, 0, 0), "neck02": (-20, 0, 6 * (-1) ** k),
                                             "head": (-18, 0, 0), "jaw": (34, 0, 0)}, arms(55, -20, 80))
        acts["Taunt"] = K.clip(rig, "Taunt", [(1, rest, None)] + [(8 + 7 * k, roar(k), None) for k in range(5)] + [(50, rest, None)])
    else:
        wag = lambda k: m_(rest, {"neck02": (4, 0, 14 * (-1) ** k), "head": (0, 0, 10 * (-1) ** k), "jaw": (12 * (k % 2), 0, 0)},
                           arms(-8, 6, 12, 70, 30, 95), {"hand.r": (0, 0, 25 * (-1) ** k)})
        acts["Taunt"] = K.clip(rig, "Taunt", [(1, rest, None)] + [(8 + 7 * k, wag(k), None) for k in range(5)] + [(50, rest, None)])
        yawn = m_(rest, {"spine": (-10, 0, 0), "neck02": (-18, 0, 0), "head": (-25, 0, 0), "jaw": (38, 0, 0)}, arms(60, -15, 50))
        acts["Yawn"] = K.clip(rig, "Yawn", [(1, rest, None), (24, yawn, None), (44, yawn, None), (70, rest, None)])
    # death: topples onto its shell, limbs up, head flops
    fall = m_(T(0), {"hips": (-70, 0, 0), "neck02": (25, 0, 20), "head": (20, 0, 30), "jaw": (20, 0, 0)}, arms(60, 40, 40), legs(70, 60, 30, 20))
    acts["Death"] = K.clip(rig, "Death", [(1, rest, {"hips": (0, 0, 0)}), (10, m_(hit, {"hips": (-15, 0, 0)}), {"hips": (0, 0.05, 0.0)}),
                                          (34, fall, {"hips": (0, 0.30, -0.45)}), (40, m_(fall, {"hips": (-74, 0, 0)}), {"hips": (0, 0.31, -0.48)}),
                                          (70, fall, {"hips": (0, 0.30, -0.47)})])
    shudder = lambda k, a: m_(rest, {"spine": (0, a * (-1) ** k, 0), "chest": (0, -a * (-1) ** k, 0), "head": (0, 0, 2 * a * (-1) ** k), "jaw": (6, 0, 0)})
    if RAGE:
        # bursts out of the withdrawn pose: rises, flings the arms wide, roars, settles to Idle
        burst = m_(rest, T(14), {"spine": (-16, 0, 0), "chest": (-12, 0, 0), "neck01": (-10, 0, 0), "neck02": (-22, 0, 0), "head": (-22, 0, 0), "jaw": (40, 0, 0)}, arms(85, -30, 20))
        acts["TransformIn"] = K.clip(rig, "TransformIn", [(1, crouch(1.0), {"hips": (0, 0, -0.16)}), (10, crouch(0.9), {"hips": (0, 0, -0.18)}),
                                                          (20, burst, {"hips": (0, 0, 0.10)}), (34, burst, {"hips": (0, 0, 0.02)}), (48, rest, {"hips": (0, 0, 0)})])
    else:
        # wakes with a shudder, then withdraws into the shell and holds there (the app cross-fades here)
        keys = [(1, rest, {"hips": (0, 0, 0)})]
        for k in range(6):
            keys.append((4 + k * 3, shudder(k, 6 + k), {"hips": (0, 0, 0)}))
        keys += [(30, crouch(0.6), {"hips": (0, 0, -0.10)}), (40, crouch(1.0), {"hips": (0, 0, -0.16)}), (48, crouch(1.0), {"hips": (0, 0, -0.16)})]
        acts["TransformOut"] = K.clip(rig, "TransformOut", keys)
    return acts


def mouth_morph(objs):
    Rm = Matrix.Translation(JAW_HINGE * S) @ Matrix.Rotation(18 * K.DEG, 4, "X") @ Matrix.Translation(-JAW_HINGE * S)
    for ob in objs:
        ob.shape_key_add(name="Basis")
        k = ob.shape_key_add(name="aa")
        mw, inv = ob.matrix_world, ob.matrix_world.inverted()
        for i, v in enumerate(ob.data.vertices):
            k.data[i].co = inv @ (Rm @ (mw @ v.co))


# ---------------------------------------------------------------- main
def main():
    build_body()
    build_shell()
    build_plastron()
    build_limb_scales()
    build_digits()
    build_face()
    build_accessories()
    caps = {"skin": 150000, "scute": 110000, "seam": 12000, "plastron": 24000, "moss": 50000, "obsidian": 40000, "lava": 20000,
            "limbscale": 20000, "beak": 16000, "claw": 12000}
    for name, (mat, _) in pieces.items():
        ob = bpy.data.objects[name]
        K.budget(ob, caps.get(mat, 12000) // (4 if FAST else 1))
    if S != 1.0:
        for name in pieces:
            bpy.data.objects[name].data.transform(Matrix.Scale(S, 4))
    print("TRIS", sum(K.tris(bpy.data.objects[n]) for n in pieces))
    mats = materials()
    tmp = os.path.join(OUT, "_tex")
    tag = "lavars_rage" if RAGE else "lavars"
    for key, (mat, size, ao) in mats.items():
        objs = [bpy.data.objects[n] for n, (mk, _) in pieces.items() if mk == key]
        if not objs:
            continue
        if mat.get("inob_flat") or MODEL_ONLY:
            for o in objs:
                K.assign(o, mat)
        else:
            emit = RAGE and key in ("skin", "scute", "plastron", "limbscale")
            print("BAKE", key, len(objs), size)
            K.bake_atlas(f"{tag}_{key}", objs, mat, max(256, size), tmp, ao=ao, normal_fmt="JPEG",
                         maps=("color", "rough", "normal", "emit") if emit else ("color", "rough", "normal"), emit_strength=1.8 if emit else 0.0)   # (1, 0.3, 0.04) x 1.8 stays orange in sRGB
    rig, tail = build_rig()
    for name, (_, bind) in pieces.items():
        if isinstance(bind, str):
            rig.attach_rigid(bpy.data.objects[name], bind)
    mouth_morph([bpy.data.objects[n] for n in ("jaw", "lower_beak", "mouth") + (() if RAGE else ("beard",))])
    for name, (_, bind) in pieces.items():
        if not isinstance(bind, str):
            rig.skin(bpy.data.objects[name], bones=bind, power=6.0, max_infl=3)
    acts = clips(rig, tail)
    if not MODEL_ONLY:
        K.report(K.export_glb(os.path.join(OUT, "model.glb"), rig.ob))
    import shutil
    shutil.rmtree(tmp, ignore_errors=True)
    if PREVIEW:
        os.makedirs(PREVIEW, exist_ok=True)
        W = (0.05, 0.02, 0.015)
        P = lambda name, **kw: K.preview(os.path.join(PREVIEW, name + ".png"), rig_ob=rig.ob, world=W, **kw)
        sq = (800, 800)
        z = S
        P("front", target=(0, 0, 1.0 * z), dist=4.6 * z, height=0.3, yaw=-20, act=acts["Idle"], frame=1)
        P("back", target=(0, 0, 1.0 * z), dist=4.6 * z, height=0.6, yaw=150, act=acts["Idle"], frame=1)
        P("side", target=(0, 0, 1.0 * z), dist=4.6 * z, height=0.3, yaw=-90, act=acts["Idle"], frame=1)
        P("head", target=(0, -0.42 * z, 1.70 * z), dist=1.5 * z, height=0.1, yaw=-30, size=sq, act=acts["Idle"], frame=1)
        P("shell", target=(0, 0.2 * z, 1.15 * z), dist=2.4 * z, height=0.9, yaw=200, size=sq, act=acts["Idle"], frame=1)
        P("attack", target=(0, 0, 0.9 * z), dist=5.0 * z, height=0.4, yaw=-50, act=acts["Attack"], frame=12)
        tr = acts["TransformIn"] if RAGE else acts["TransformOut"]
        P("transform", target=(0, 0, 0.9 * z), dist=4.6 * z, height=0.4, yaw=-30, act=tr, frame=1 if RAGE else 48)
        P("death", target=(0, 0.2, 0.5 * z), dist=5.0 * z, height=1.2, yaw=-40, act=acts["Death"], frame=60)


if __name__ == "__main__":
    main()
