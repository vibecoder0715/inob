# Viper: a cobra-headed martial artist of the Emerald Woods. Green scales with a cream belly,
# yellow eyes, fangs and a forked tongue, a black-and-gold robe with a rope sash and jade ring,
# a conical straw hat, flowing bamboo-leaf scarves, bandaged shins, and a long coiled tail.
#   blender -b --python slash-it-out/blender/build_viper.py -- slash-it-out/objects/viper [--preview DIR] [--fast]
# Output: model.glb (skinned, baked PBR atlases, clips: Idle Windup Attack Hit Taunt Death Bow, "aa" mouth morph).
import sys, os, math
sys.path.insert(0, os.path.join(os.path.dirname(os.path.abspath(__file__)), "..", "..", "tools", "blender"))
import inob_kit as K
import bpy
from mathutils import Vector, Matrix, Quaternion, Euler

ARGS = K.cli_args()
OUT = os.path.abspath(ARGS[0] if ARGS else "slash-it-out/objects/viper")
PREVIEW = ARGS[ARGS.index("--preview") + 1] if "--preview" in ARGS else None
FAST = "--fast" in ARGS
MODEL_ONLY = "--model" in ARGS
R = 1.8 if FAST else 1.0
TEX = 1024 if FAST else 4096
K.reset()
V = Vector
SIDES = (("l", 1.0), ("r", -1.0))
pieces = {}          # name -> (material, bind) ; bind = bone name (rigid) or list of bones / None (skinned)


def put(ob, mat, bind=None):
    pieces[ob.name] = (mat, bind)
    return ob


def mx(p, s):
    return (p[0] * s, p[1], p[2])


def surface_radius(ob, center, axis, n=12):
    """Largest distance from an axis point to the mesh surface, by ray casts from outside inward."""
    axis = V(axis).normalized()
    u = axis.orthogonal().normalized()
    dist = []
    for i in range(n):
        d = Quaternion(axis, i / n * 2 * math.pi) @ u
        hit, loc, _, _ = ob.ray_cast(V(center) + d * 0.15, -d)
        if hit:
            dist.append((loc - V(center)).length)
    dist.sort()
    return dist[len(dist) * 3 // 4] if dist else 0.05        # upper quartile: ignores the odd ray that hits the tail


# ---------------------------------------------------------------- anatomy reference points
SH = 1.40            # shoulder height
HIP = 0.95
# skirt panels as angle ranges (0 = front, 90 = character's left): open front, slit at the back for the tail
SKIRT_PANELS = ((-150, -100), (-95, -15), (15, 95), (100, 150), (152, 167), (193, 208))
# the tail leaves the robe's back slit, drops behind the legs, and lies in a loose coil behind the
# character's left side (kept clear of the feet so the stance reads), with the tip curling up
TAIL = [(0, 0.10, 0.93), (0, 0.26, 0.82), (0.03, 0.40, 0.62), (0.12, 0.52, 0.42), (0.26, 0.64, 0.24), (0.46, 0.72, 0.13),
        (0.68, 0.66, 0.11), (0.80, 0.48, 0.11), (0.74, 0.28, 0.12), (0.56, 0.20, 0.13), (0.40, 0.28, 0.15),
        (0.36, 0.44, 0.18), (0.46, 0.54, 0.22), (0.58, 0.50, 0.27), (0.60, 0.40, 0.33), (0.54, 0.34, 0.40)]
TAIL_R = [0.105 * (1 - i / (len(TAIL) - 1)) ** 0.85 + 0.010 for i in range(len(TAIL))]
ARM = {s: [mx((0.16, 0.00, SH), s), mx((0.36, -0.04, 1.22), s), mx((0.52, -0.16, 1.10), s), mx((0.60, -0.22, 1.06), s)] for _, s in SIDES}
LEG = {s: [mx((0.10, 0.00, 0.92), s), mx((0.20, -0.12, 0.52), s), mx((0.22, -0.02, 0.12), s), mx((0.24, -0.16, 0.04), s)] for _, s in SIDES}
NECK = [(0, -0.01, 1.47), (0, -0.03, 1.58), (0, -0.07, 1.68), (0, -0.11, 1.75)]
HEAD = V((0, -0.16, 1.80))
JAW_HINGE = V((0, -0.08, 1.785))
HS = 1.5                                   # head scale (cartoon proportions), applied after modeling
HP = V((0, -0.07, 1.745))                  # head scale pivot (top of the neck)


def hs(p, w=1.0):
    p = V(p)
    return HP + (p - HP) * (1 + (HS - 1) * w)


def head_weight(z):
    t = max(0.0, min(1.0, (z - 1.70) / 0.06))
    return t * t * (3 - 2 * t)


def scale_head(objs):
    for ob in objs:
        for v in ob.data.vertices:
            v.co = hs(v.co, head_weight(v.co.z))
        ob.data.update()


# ---------------------------------------------------------------- body (one seamless scaled skin)
def build_body():
    m = K.MB("body", 0.006 * R)
    m.ell((0, 0.01, HIP), (0.15, 0.12, 0.11))
    m.cap((0, 0.0, HIP), (0, -0.01, 1.30), 0.115)
    m.ell((0, -0.02, 1.30), (0.17, 0.12, 0.12))
    m.ell((0, -0.03, 1.38), (0.19, 0.11, 0.08))
    m.path(NECK, [0.085, 0.070, 0.064, 0.060])
    m.ell((0, -0.06, 1.62), (0.10, 0.06, 0.08))                    # cobra hood flare
    # head (upper skull + snout)
    m.ell(tuple(HEAD), (0.078, 0.105, 0.055), (8, 0, 0))
    m.ell(tuple(HEAD + V((0, -0.080, -0.004))), (0.058, 0.075, 0.040), (10, 0, 0))
    for s in (1, -1):
        m.ell(tuple(HEAD + V((0.050 * s, -0.035, 0.030))), (0.026, 0.034, 0.018), (0, 0, 10 * s))   # brow ridges
        m.ell(tuple(HEAD + V((0.060 * s, 0.040, -0.010))), (0.032, 0.050, 0.040))                   # jaw muscles
        m.ball(tuple(HEAD + V((0.052 * s, -0.050, 0.012))), 0.020, neg=True)                         # eye sockets
    m.ell(tuple(HEAD + V((0, -0.06, -0.058))), (0.052, 0.085, 0.014), neg=True)                      # mouth gap
    for _, s in SIDES:
        a = ARM[s]
        m.path(a[:3], [0.060, 0.046, 0.036])
        m.ell(a[0], (0.075, 0.07, 0.07))
        palm = V(a[2]).lerp(V(a[3]), 0.6)
        m.ell(tuple(palm), (0.035, 0.040, 0.020), (0, 0, -30 * s))
        l = LEG[s]
        m.path(l[:3], [0.085, 0.056, 0.042])
        m.ell(tuple(V(l[0]).lerp(V(l[1]), 0.35)), (0.085, 0.085, 0.13), (-15, 0, 10 * s))       # thigh
        m.ell(tuple(V(l[1]).lerp(V(l[2]), 0.3) + V((0, 0.025, 0))), (0.05, 0.055, 0.10))          # calf
        m.ell(tuple(V(l[2]).lerp(V(l[3]), 0.5) + V((0, 0, 0.0))), (0.05, 0.09, 0.035))           # foot
    m.path(TAIL, TAIL_R)
    body = m.mesh("body")
    K.displace(body, 0.0025, 0.03)
    return put(body, "scales", None)


def build_digits():
    out = []
    for _, s in SIDES:
        a = ARM[s]
        hand = V(a[2]).lerp(V(a[3]), 0.6)
        fwd = (V(a[3]) - V(a[2])).normalized()
        for k, spread in enumerate((-0.45, -0.1, 0.25)):
            d = (Quaternion((0, 0, 1), spread * s) @ fwd)
            base = hand + d * 0.03
            mid = base + d * 0.045 + V((0, 0, -0.012))
            tip = mid + d * 0.035 + V((0, 0, -0.022))
            out.append(K.tube("fg", [tuple(base), tuple(mid), tuple(tip)], [0.012, 0.010, 0.008], res=6, bevel_res=3))
            put(K.cone_to(f"claw_h{s}{k}", tuple(tip - d * 0.005), tuple(tip + d * 0.03 + V((0, 0, -0.02))), 0.007, curve=0.25), "claw", f"hand.{'l' if s > 0 else 'r'}")
        thumb = hand + V(mx((-0.015, -0.02, -0.01), s))
        tt = thumb + V(mx((-0.03, -0.035, -0.02), s))
        out.append(K.tube("th", [tuple(thumb), tuple(tt)], [0.012, 0.009], res=6))
        put(K.cone_to(f"claw_t{s}", tuple(tt), tuple(tt + V(mx((-0.012, -0.025, -0.018), s))), 0.0065, curve=0.25), "claw", f"hand.{'l' if s > 0 else 'r'}")
        l = LEG[s]
        heel, toe = V(l[2]), V(l[3])
        for k, spread in enumerate((-0.35, 0.0, 0.35)):
            d = Quaternion((0, 0, 1), spread * s) @ V((0, -1, 0))
            base = toe + d * 0.02 + V((0, 0, 0.0))
            tip = base + d * 0.06 + V((0, 0, -0.015))
            out.append(K.tube("toe", [tuple(base), tuple(tip)], [0.018, 0.012], res=6))
            put(K.cone_to(f"claw_f{s}{k}", tuple(tip), tuple(tip + d * 0.045 + V((0, 0, -0.025))), 0.011, curve=0.3), "claw", f"foot.{'l' if s > 0 else 'r'}")
    ob = K.join(out, "digits")
    return put(ob, "scales", None)


def build_face():
    eyes = []
    for s in (1, -1):
        c = HEAD + V((0.052 * s, -0.050, 0.012))
        eyes.append(K.sphere("eye", 0.019, tuple(c), seg=32, rings=16))
    ey = K.join(eyes, "eyes")
    put(ey, "eye", "head")
    # vertical slit pupils sit on the eyeball surface where it looks out (sideways and forward),
    # flattened along the gaze so they read as slits rather than beads buried inside the eye
    pupils = []
    for s in (1, -1):
        c = HEAD + V((0.052 * s, -0.050, 0.012))
        gaze = V((0.62 * s, -0.78, 0.06)).normalized()
        p = K.sphere("pupil", 1.0, (0, 0, 0), (0.0032, 0.0016, 0.0125), seg=16, rings=10)
        rot = V((0, -1, 0)).rotation_difference(gaze).to_matrix().to_4x4()
        p.data.transform(Matrix.Translation(c + gaze * 0.0185) @ rot)
        pupils.append(p)
    put(K.join(pupils, "pupils"), "dark", "head")
    # lower jaw (rigid on the jaw bone, carries the "aa" mouth morph)
    m = K.MB("jaw", 0.004 * R)
    m.ell(tuple(HEAD + V((0, -0.050, -0.052))), (0.058, 0.090, 0.020), (10, 0, 0))
    for s in (1, -1):
        m.cap(tuple(HEAD + V((0.05 * s, 0.04, -0.035))), tuple(HEAD + V((0.04 * s, -0.10, -0.060))), 0.016)
    jaw = put(m.mesh("jaw"), "scales", "jaw")
    mouth = K.sphere("mouth", 1.0, tuple(HEAD + V((0, -0.05, -0.050))), (0.046, 0.080, 0.012), seg=32, rings=12)
    put(mouth, "mouth", "jaw")
    teeth = []
    for s in (1, -1):
        base = HEAD + V((0.034 * s, -0.135, -0.022))
        teeth.append(K.cone_to("fang", tuple(base), tuple(base + V((0, 0.006, -0.050))), 0.0075, curve=0.15, curl_dir=(0, 1, 0)))
        for k in range(5):
            b = HEAD + V((0.044 * s - k * 0.002 * s, -0.11 + k * 0.025, -0.028))
            teeth.append(K.cone_to("tooth", tuple(b), tuple(b + V((0, 0.002, -0.012))), 0.0035))
    put(K.join(teeth, "fangs"), "fang", "head")
    lower = []
    for s in (1, -1):
        for k in range(5):
            b = HEAD + V((0.040 * s - k * 0.002 * s, -0.10 + k * 0.025, -0.045))
            lower.append(K.cone_to("lt", tuple(b), tuple(b + V((0, 0, 0.012))), 0.0032))
    put(K.join(lower, "lower_teeth"), "fang", "jaw")
    t0 = HEAD + V((0, -0.06, -0.052))
    tongue = [K.tube("tg", [tuple(t0), tuple(t0 + V((0, -0.06, -0.006))), tuple(t0 + V((0, -0.12, -0.030)))], [0.008, 0.007, 0.0055], res=8)]
    fork = t0 + V((0, -0.12, -0.030))
    for s in (1, -1):
        tongue.append(K.tube("tf", [tuple(fork), tuple(fork + V((0.012 * s, -0.025, -0.020))), tuple(fork + V((0.022 * s, -0.040, -0.045)))], [0.005, 0.0035, 0.0015], res=8))
    put(K.join(tongue, "tongue"), "tongue", "jaw")
    nostrils = [K.sphere("n", 0.0055, tuple(HEAD + V((0.017 * s, -0.135, 0.002)))) for s in (1, -1)]
    put(K.join(nostrils, "nostrils"), "dark", "head")


# ---------------------------------------------------------------- clothing
def robe():
    # jacket: a shell slightly larger than the torso, cut at the waist and shoulders
    m = K.MB("jacket", 0.006 * R)
    m.ell((0, 0.01, 1.00), (0.18, 0.145, 0.10))
    m.cap((0, 0.0, 1.0), (0, -0.01, 1.30), 0.14)
    m.ell((0, -0.02, 1.30), (0.20, 0.145, 0.13))
    m.ell((0, -0.03, 1.39), (0.23, 0.13, 0.08))
    for _, s in SIDES:                                   # wide sleeves to the elbow
        a = ARM[s]
        m.cap(a[0], tuple(V(a[0]).lerp(V(a[1]), 1.05)), 0.085)
        m.ball(tuple(V(a[0]).lerp(V(a[1]), 1.05)), 0.10)
    m.ell((0, -0.16, 1.40), (0.06, 0.08, 0.16), (-12, 0, 0), neg=True)  # V neckline
    jk = m.mesh("jacket")
    K.displace(jk, 0.008, 0.08)
    cut = K.cube("cut", (2, 2, 1), (0, 0, 0.42))
    K.boolean(jk, cut)
    put(jk, "robe", ["hips", "spine", "chest", "upper_arm.l", "upper_arm.r", "shoulder.l", "shoulder.r"])
    # flared skirt panels (front split, back, sides), wind-blown to the character's right
    panels = []
    for k, (a0, a1) in enumerate(SKIRT_PANELS):
        def f(u, v, a0=a0, a1=a1):
            a = math.radians(a0 + (a1 - a0) * u)
            rad = 0.17 + v * 0.20
            sway = v * v * 0.16
            wave = math.sin(u * math.pi * 3 + k) * 0.02 * v
            return (math.sin(a) * rad - sway + wave, -math.cos(a) * rad * 0.9 + wave, 0.93 - v * 0.55 + abs(math.sin(a)) * v * 0.06)
        p = K.grid_surface("panel", f, 18, 14)
        panels.append(K.solidify(p, 0.006))
    sk = K.join(panels, "skirt")
    put(sk, "robe", ["hips", "upper_leg.l", "upper_leg.r"])
    # gold trims: collar, hems, sleeve cuffs
    trims = []
    col = [(0.11, 0.06, 1.44), (0.06, -0.10, 1.38), (0.0, -0.15, 1.24), (-0.05, -0.14, 1.10), (-0.08, -0.13, 0.95)]
    trims.append(K.tube("collar", col, 0.012, res=10, profile=(0.006, 0.016)))
    trims.append(K.tube("collar2", [(-p[0], p[1] - 0.002, p[2]) for p in col[:3]], 0.012, res=10, profile=(0.006, 0.016)))
    for _, s in SIDES:
        a = ARM[s]
        c = V(a[0]).lerp(V(a[1]), 1.05)
        d = (V(a[1]) - V(a[0])).normalized()
        ring = [tuple(c + (Quaternion(d, t / 24 * 2 * math.pi) @ d.cross(V((0, 0, 1))).normalized()) * 0.11) for t in range(24)]
        trims.append(K.tube("cuff", ring, 0.008, cyclic=True, res=2, profile=(0.004, 0.014)))
    put(K.join(trims, "robe_trim"), "gold", ["chest", "upper_arm.l", "upper_arm.r", "spine"])
    hem = []
    for k, (a0, a1) in enumerate(SKIRT_PANELS):
        pts = []
        for i in range(20):
            u = i / 19
            a = math.radians(a0 + (a1 - a0) * u)
            rad = 0.37
            wave = math.sin(u * math.pi * 3 + k) * 0.02
            pts.append((math.sin(a) * rad - 0.16 + wave, -math.cos(a) * rad * 0.9 + wave, 0.38 + abs(math.sin(a)) * 0.06))
        hem.append(K.tube("hem", pts, 0.009, res=3, profile=(0.004, 0.016)))
    put(K.join(hem, "skirt_trim"), "gold", ["hips", "upper_leg.l", "upper_leg.r"])
    # rope sash with knot, tassels, and jade ring
    sash = [K.torus("sash", 0.175, 0.020, (0, 0.0, 0.97), scale=(1, 0.85, 1), seg=64, rseg=12)]
    knot = V((0.02, -0.165, 0.95))
    sash.append(K.sphere("knot", 0.03, tuple(knot), (1.2, 0.8, 1)))
    for s in (1, -1):
        sash.append(K.tube("loop", [tuple(knot), tuple(knot + V((0.04 * s, -0.02, 0.02))), tuple(knot + V((0.05 * s, -0.01, -0.03))), tuple(knot)], 0.009, res=8))
    for k, dx in enumerate((-0.03, 0.035)):
        top = knot + V((dx, -0.01, -0.02))
        end = top + V((dx * 0.3, -0.01, -0.22 - k * 0.04))
        sash.append(K.tube("cord", [tuple(top), tuple(top.lerp(end, 0.5) + V((0, -0.01, 0))), tuple(end)], 0.005, res=8))
    put(K.join(sash, "sash"), "rope", ["hips", "spine"])
    tas = []
    for k, dx in enumerate((-0.03, 0.035)):
        end = knot + V((dx * 1.3, -0.02, -0.24 - k * 0.04))
        tas.append(K.cylinder("tcap", 0.012, 0.016, 0.03, tuple(end)))
        for j in range(12):
            a = j / 12 * 2 * math.pi
            p0 = end + V((math.cos(a) * 0.012, math.sin(a) * 0.012, -0.012))
            tas.append(K.tube("tf", [tuple(p0), tuple(p0 + V((math.cos(a) * 0.012, math.sin(a) * 0.012, -0.08)))], 0.0028, res=4, bevel_res=2))
    put(K.join(tas, "tassels"), "gold", ["hips"])
    jade = K.torus("jade", 0.035, 0.011, tuple(knot + V((0.002, -0.018, -0.09))), rot=(90, 0, 0), scale=(1, 1, 1), seg=48, rseg=16)
    put(jade, "jade", ["hips"])
    # bracers (black with gold bands) and shin wraps
    for side, s in SIDES:
        a = ARM[s]
        p0, p1 = V(a[1]).lerp(V(a[2]), 0.25), V(a[1]).lerp(V(a[2]), 0.95)
        d = (p1 - p0)
        br = K.cylinder("bracer", 0.050, 0.044, d.length, tuple((p0 + p1) / 2), seg=40)
        br.data.transform(Matrix.Translation((p0 + p1) / 2) @ V((0, 0, 1)).rotation_difference(d.normalized()).to_matrix().to_4x4() @ Matrix.Translation(-(p0 + p1) / 2))
        put(br, "robe", f"lower_arm.{side}")
        bands = []
        for t in (0.05, 0.5, 0.95):
            c = p0.lerp(p1, t)
            ring = [tuple(c + (Quaternion(d.normalized(), j / 24 * 2 * math.pi) @ d.normalized().cross(V((0, 0, 1))).normalized()) * (0.050 - 0.006 * t)) for j in range(24)]
            bands.append(K.tube("band", ring, 0.006, cyclic=True, res=2, profile=(0.004, 0.009)))
        put(K.join(bands, f"bracer_bands_{side}"), "gold", f"lower_arm.{side}")
        l = LEG[s]
        k0, k1 = V(l[1]).lerp(V(l[2]), 0.12), V(l[1]).lerp(V(l[2]), 0.92)
        # one bandage strip spirals down the shin. Its face normal points away from the leg axis so the
        # strip lies flat on the leg (a single shared normal turns the helix into stacked washers).
        dd = k1 - k0
        q = V((0, 0, 1)).rotation_difference(dd.normalized())
        loc = K.helix((0, 0, 0), "Z", 1.0, 0, 1, 8.0, 320, 0.0)        # pitch < strip width: turns overlap
        r0, r1 = (surface_radius(bpy.data.objects["body"], k0.lerp(k1, t), dd) + 0.005 for t in (0.0, 1.0))
        rad = lambda z, r0=r0, r1=r1: r0 + (r1 - r0) * z                # measured: calf wider than ankle
        pts = [tuple(k0 + q @ V((x * rad(z), y * rad(z), z * dd.length))) for x, y, z in loc]
        nrm = [tuple(q @ V((x, y, 0.0))) for x, y, z in loc]
        wr = K.ribbon(f"shin_wrap_{side}", pts, 0.052, normal=nrm, thickness=0.0025)
        put(wr, "bandage", [f"lower_leg.{side}"])
        guard = K.plate("guard", (0.05, 0.022, 0.13), tuple(V(l[1]).lerp(V(l[2]), 0.4) + V((0, -0.06, 0))), (8, 0, 0), bevel=0.3)
        put(guard, "robe", f"lower_leg.{side}")


def hat():
    top = hs(HEAD + V((0, 0.025, 0.062)))
    rim_r, height = 0.30, 0.11
    def f(u, v):
        a = u * 2 * math.pi
        r = rim_r * v
        droop = -0.03 * v ** 3
        return (top.x + math.sin(a) * r, top.y + math.cos(a) * r, top.z + height * (1 - v) ** 1.1 + droop - 0.012 * math.sin(a) * v)
    h = K.grid_surface("hat", f, 96, 18, cyclic_u=True)
    h = K.solidify(h, 0.006)
    put(h, "straw", "head")
    bits = [K.sphere("knob", 0.032, tuple(top + V((0, 0, height + 0.01))), (1, 1, 0.8)),
            K.torus("knobring", 0.030, 0.006, tuple(top + V((0, 0, height - 0.005))), seg=32, rseg=8)]
    rim = [tuple(top + V((math.sin(u / 96 * 2 * math.pi) * rim_r, math.cos(u / 96 * 2 * math.pi) * rim_r, -0.03 - 0.012 * math.sin(u / 96 * 2 * math.pi)))) for u in range(96)]
    bits.append(K.tube("hatrim", rim, 0.006, cyclic=True, res=2))
    for k in range(16):                                          # gold ribs
        a = k / 16 * 2 * math.pi
        bits.append(K.tube("rib", [tuple(top + V((math.sin(a) * rim_r * v, math.cos(a) * rim_r * v, height * (1 - v) ** 1.1 - 0.03 * v ** 3 + 0.004 - 0.012 * math.sin(a) * v))) for v in (0.12, 0.5, 0.98)], 0.0028, res=8))
    chin = hs(HEAD + V((0, -0.02, -0.08)))
    for s in (1, -1):                                            # chin cord with tassel
        bits.append(K.tube("cord", [tuple(top + V((0.13 * s, 0.02, 0.0))), tuple(hs(HEAD + V((0.075 * s, 0.03, -0.03)))), tuple(chin)], 0.0035, res=10))
    put(K.join(bits, "hat_trim"), "gold", "head")
    # long cord + tassel swinging behind the hat (like the reference)
    c0 = top + V((0.10, 0.10, 0.08))
    cord = K.tube("hcord", [tuple(c0), tuple(c0 + V((0.10, 0.10, 0.10))), tuple(c0 + V((0.22, 0.05, 0.16))), tuple(c0 + V((0.30, -0.05, 0.10)))], 0.004, res=10)
    tas = [cord, K.cylinder("tc", 0.012, 0.016, 0.03, tuple(c0 + V((0.30, -0.05, 0.08))))]
    for j in range(12):
        a = j / 12 * 2 * math.pi
        p0 = c0 + V((0.30 + math.cos(a) * 0.012, -0.05 + math.sin(a) * 0.012, 0.065))
        tas.append(K.tube("tf", [tuple(p0), tuple(p0 + V((math.cos(a) * 0.01, math.sin(a) * 0.01, -0.07)))], 0.0026, res=4, bevel_res=2))
    put(K.join(tas, "hat_tassel"), "gold", "head")
    tilt = Matrix.Translation(top) @ Matrix.Rotation(-14 * K.DEG, 4, "X") @ Matrix.Translation(-top)
    for nm in ("hat", "hat_trim", "hat_tassel"):
        bpy.data.objects[nm].data.transform(tilt)


def scarves():
    """A scarf wrapped twice round the neck base, knotted at the back, with three long tails that
    stream behind and to the character's right and sag under their own weight."""
    body = bpy.data.objects["body"]
    c0, c1 = V(NECK[0]), V(NECK[1])
    axis = (c1 - c0).normalized()
    out = []
    for k, (t, extra) in enumerate(((0.15, 0.014), (0.55, 0.010))):
        c = c0.lerp(c1, t)
        r = surface_radius(body, c, axis) + extra
        ring = [tuple(c + (Quaternion(axis, j / 48 * 2 * math.pi) @ V((r, 0, 0))) + axis * 0.008 * math.sin(j / 48 * 6 * math.pi + k)) for j in range(48)]
        out.append(K.tube("wrap", ring, 0.020, cyclic=True, res=6, profile=(0.012, 0.022)))
    knot = c0.lerp(c1, 0.3) + V((0, surface_radius(body, c0, axis) + 0.03, 0))
    out.append(K.sphere("sknot", 0.032, tuple(knot), (1.1, 0.8, 0.9)))
    for k, (dx, dz, amp, length, w) in enumerate(((0.03, 0.02, 0.05, 1.10, 0.10), (-0.03, -0.01, 0.07, 1.30, 0.11), (0.0, -0.04, 0.04, 0.85, 0.08))):
        pts, ws = [], []
        n = 32
        for i in range(n):
            t = i / (n - 1)
            x = knot.x + dx - t * length * 0.62
            y = knot.y + 0.02 + t * length * 0.42 + math.sin(t * 6 + k) * 0.05 * t
            z = knot.z + dz - t * length * 0.38 - 0.18 * t * t + math.sin(t * 5.0 + k * 1.7) * amp * t
            pts.append((x, y, z))
            ws.append(w * (0.55 + 0.45 * math.sin(min(1.0, t * 1.6) * math.pi * 0.5)) * (1 - 0.35 * t ** 3))
        out.append(K.ribbon("scarf", pts, ws, normal=(0.35, 0.5, 0.8), twist=1.4 + k * 0.5, thickness=0.004))
    put(K.join(out, "scarves"), "scarf", ["chest", "neck01"])


# ---------------------------------------------------------------- materials (procedural -> baked)
def geo_parts(n):
    g = n.node("ShaderNodeNewGeometry")
    sep = n.node("ShaderNodeSeparateXYZ")
    n.link(g.outputs["Normal"], sep.inputs[0])
    pos = n.node("ShaderNodeSeparateXYZ")
    n.link(g.outputs["Position"], pos.inputs[0])
    return sep, pos


def mat_scales():
    m, n = K.proc_material("scales", (0.1, 0.6, 0.15), 0.35)
    b = n.bsdf()
    co = n.coord("Object")
    sep, pos = geo_parts(n)
    sc = n.voronoi(co, 85.0, "F1", "EUCLIDEAN", 0.6)
    edge = n.voronoi(co, 85.0, "DISTANCE_TO_EDGE", "EUCLIDEAN", 0.6)
    fine = n.noise(co, 300.0, 3.0, 0.6)
    mottle = n.noise(co, 6.0, 4.0, 0.6)
    # belly: front of the torso/neck (normal -Y) and the underside of the tail (normal -Z)
    front = n.math("MAXIMUM", n.math("MULTIPLY", sep.outputs[1], -1.0), 0.0)
    # throat strip only: front-facing, near the midline, between the chest and the jaw
    strip = n.ramp(n.math("ABSOLUTE", pos.outputs[0]), [(0.035, (1, 1, 1)), (0.06, (0, 0, 0))])
    front_hi = n.math("MULTIPLY", n.ramp(front, [(0.6, (0, 0, 0)), (0.85, (1, 1, 1))]), n.math("GREATER_THAN", pos.outputs[2], 1.30))
    front_hi = n.math("MULTIPLY", front_hi, strip)
    # undersides only where a snake has belly plates: the tail on the ground and under the jaw
    zone = n.math("MAXIMUM", n.math("LESS_THAN", pos.outputs[2], 0.45), n.math("GREATER_THAN", pos.outputs[2], 1.70))
    under = n.math("MULTIPLY", n.ramp(n.math("MULTIPLY", sep.outputs[2], -1.0), [(0.25, (0, 0, 0)), (0.65, (1, 1, 1))]), zone)
    belly = n.math("MAXIMUM", front_hi, under, clamp=True)
    plates = n.wave(n.coord("Object"), 70.0, 0.4, 1.0, "BANDS", "Z")
    # dorsal emerald with darker cobra chevrons, lighter lime flanks; every scale is slightly domed
    # (lighter centre, darker rim) and the grooves between scales are a soft dark green, not white
    bands = n.wave(n.coord("Object"), 9.0, 2.0, 1.5, "BANDS", "Z")
    green = n.ramp(mottle.outputs["Fac"], [(0.3, (0.018, 0.13, 0.025)), (0.55, (0.04, 0.26, 0.045)), (0.8, (0.12, 0.40, 0.06))])
    green = n.mix(n.ramp(bands.outputs["Fac"], [(0.75, (0, 0, 0)), (0.9, (0.55, 0.55, 0.55))]), green, (0.012, 0.09, 0.025))
    dome = n.ramp(sc.outputs["Distance"], [(0.0, (0.35, 0.35, 0.35)), (0.55, (0, 0, 0))])
    green = n.mix(dome, green, (0.12, 0.34, 0.05))
    cream = n.ramp(plates.outputs["Fac"], [(0.2, (0.40, 0.40, 0.22)), (0.8, (0.60, 0.56, 0.34))])
    col = n.mix(belly, green, cream)
    crev = n.ramp(edge.outputs["Distance"], [(0.0, (1, 1, 1)), (0.09, (0, 0, 0))])
    col = n.mix(n.math("MULTIPLY", crev, 0.8), col, (0.008, 0.05, 0.015))
    n.link(col, b.inputs["Base Color"])
    n.link(n.mix(belly, n.ramp(crev, [(0, (0.38, 0.38, 0.38)), (1, (0.75, 0.75, 0.75))]), (0.55, 0.55, 0.55)), b.inputs["Roughness"])
    domeh = n.ramp(sc.outputs["Distance"], [(0.0, (1, 1, 1)), (0.6, (0, 0, 0))])
    h = n.math("ADD", n.math("MULTIPLY", n.math("SUBTRACT", 1.0, crev), 0.35), n.math("MULTIPLY", domeh, 0.35))
    h = n.math("ADD", h, n.math("MULTIPLY", fine.outputs["Fac"], 0.12))
    h = n.math("ADD", h, n.math("MULTIPLY", n.math("MULTIPLY", plates.outputs["Fac"], belly), 0.4))
    n.link(n.bump(h, 0.35, 0.002), b.inputs["Normal"])
    b.inputs["Coat Weight"].default_value = 0.15
    return m


def mat_robe():
    m, n = K.proc_material("robe", (0.02, 0.02, 0.025), 0.55)
    b = n.bsdf()
    co = n.coord("Object")
    weave = n.wave(n.coord("Object", (1, 1, 1)), 420.0, 0.3, 0.5, "BANDS", "X")
    weave2 = n.wave(n.coord("Object", (1, 1, 1)), 420.0, 0.3, 0.5, "BANDS", "Z")
    w = n.math("MULTIPLY", weave.outputs["Fac"], weave2.outputs["Fac"])
    swirl = n.noise(co, 9.0, 6.0, 0.6, distortion=4.0)
    pat = n.math("MULTIPLY", n.math("LESS_THAN", n.math("ABSOLUTE", n.math("SUBTRACT", swirl.outputs["Fac"], 0.5)), 0.006),
                 n.math("GREATER_THAN", n.noise(co, 3.0, 2.0, 0.5).outputs["Fac"], 0.52))
    col = n.mix(n.math("MULTIPLY", w, 0.15), (0.015, 0.016, 0.02), (0.09, 0.09, 0.1))
    col = n.mix(pat, col, (0.55, 0.42, 0.14))
    n.link(col, b.inputs["Base Color"])
    n.link(n.mix(pat, 0.6, 0.3), b.inputs["Metallic"])
    n.link(n.mix(pat, (0.62, 0.62, 0.62), (0.3, 0.3, 0.3)), b.inputs["Roughness"])
    n.link(n.bump(n.math("ADD", w, pat), 0.3, 0.001), b.inputs["Normal"])
    b.inputs["Sheen Weight"].default_value = 0.2
    return m


def mat_gold():
    m, n = K.proc_material("gold", (0.85, 0.62, 0.22), 0.3, 1.0)
    b = n.bsdf()
    co = n.coord("Object")
    sc = n.noise(co, 60.0, 5.0, 0.6)
    n.link(n.ramp(sc.outputs["Fac"], [(0.3, (0.55, 0.38, 0.10)), (0.7, (0.95, 0.75, 0.32))]), b.inputs["Base Color"])
    n.link(n.ramp(sc.outputs["Fac"], [(0.3, (0.18, 0.18, 0.18)), (0.7, (0.42, 0.42, 0.42))]), b.inputs["Roughness"])
    n.link(n.bump(sc.outputs["Fac"], 0.25, 0.001), b.inputs["Normal"])
    return m


def mat_straw():
    m, n = K.proc_material("straw", (0.05, 0.045, 0.03), 0.85)
    b = n.bsdf()
    tc = n.node("ShaderNodeTexCoord")
    g = n.node("ShaderNodeNewGeometry")
    rings = n.wave(n.coord("Object"), 90.0, 1.0, 1.0, "RINGS", "Z")
    fibers = n.noise(n.coord("Object", (400, 400, 400)), 1.0, 2.0, 0.5)
    col = n.ramp(rings.outputs["Fac"], [(0.3, (0.12, 0.07, 0.022)), (0.7, (0.32, 0.21, 0.07))])
    col = n.mix(n.math("MULTIPLY", fibers.outputs["Fac"], 0.35), col, (0.45, 0.32, 0.12))
    n.link(col, b.inputs["Base Color"])
    n.link(n.bump(n.math("ADD", rings.outputs["Fac"], n.math("MULTIPLY", fibers.outputs["Fac"], 0.5)), 0.6, 0.002), b.inputs["Normal"])
    return m


def mat_scarf():
    """Silk in bamboo greens: a pale jade ground printed with darker, pointed bamboo leaves."""
    m, n = K.proc_material("scarf", (0.40, 0.62, 0.30), 0.5)
    b = n.bsdf()
    co = n.coord("Object")
    # stretched voronoi cells read as long pointed leaves; a second, rotated layer breaks the grid
    leaves = n.voronoi(n.coord("Object", (30, 30, 7)), 1.0, "F1", "EUCLIDEAN", 1.0)
    leaves2 = n.voronoi(n.coord("Object", (8, 26, 26)), 1.0, "F1", "EUCLIDEAN", 1.0)
    leaf = n.math("MAXIMUM", n.math("LESS_THAN", leaves.outputs["Distance"], 0.22), n.math("LESS_THAN", leaves2.outputs["Distance"], 0.18))
    tint = n.noise(co, 4.0, 3.0, 0.5)
    base = n.ramp(tint.outputs["Fac"], [(0.3, (0.10, 0.24, 0.06)), (0.7, (0.20, 0.40, 0.12))])     # linear values
    col = n.mix(leaf, base, (0.02, 0.08, 0.02))
    n.link(col, b.inputs["Base Color"])
    silk = n.wave(n.coord("Object", (1, 1, 1)), 300.0, 0.5, 0.5, "BANDS", "X")
    n.link(n.bump(silk.outputs["Fac"], 0.15, 0.0005), b.inputs["Normal"])
    b.inputs["Sheen Weight"].default_value = 0.25
    return m


def mat_bandage():
    """Linen wraps: warm off-white with a coarse weave and grime collecting toward the ankle."""
    m, n = K.proc_material("bandage", (0.45, 0.40, 0.30), 0.85)
    b = n.bsdf()
    co = n.coord("Object")
    w1 = n.wave(n.coord("Object", (1, 1, 1)), 600.0, 0.2, 0.5, "BANDS", "X")
    w2 = n.wave(n.coord("Object", (1, 1, 1)), 600.0, 0.2, 0.5, "BANDS", "Z")
    weave = n.math("MULTIPLY", w1.outputs["Fac"], w2.outputs["Fac"])
    grime = n.noise(co, 14.0, 4.0, 0.6)
    col = n.ramp(grime.outputs["Fac"], [(0.35, (0.50, 0.45, 0.33)), (0.7, (0.30, 0.26, 0.18))])
    col = n.mix(n.math("MULTIPLY", weave, 0.3), col, (0.18, 0.15, 0.10))
    n.link(col, b.inputs["Base Color"])
    n.link(n.bump(weave, 0.4, 0.0008), b.inputs["Normal"])
    return m


def materials():
    flat = lambda nm, c, r=0.5, mt=0.0, e=None, es=0.0: (K.flat_material(nm, c, r, mt, e, es), 0, 0)
    return {
        "scales": (mat_scales(), TEX, 0.6),
        "robe": (mat_robe(), TEX // 2, 0.6),
        "gold": (mat_gold(), TEX // 4, 0.5),
        "straw": (mat_straw(), TEX // 4, 0.5),
        "scarf": (mat_scarf(), TEX // 4, 0.3),
        "rope": (mat_gold(), TEX // 8, 0.4),
        "bandage": (mat_bandage(), TEX // 8, 0.6),
        "jade": flat("jade", (0.04, 0.32, 0.16), 0.12),
        "eye": flat("eye", (0.95, 0.85, 0.05), 0.08, 0.0, (0.9, 0.75, 0.0), 1.2),
        "dark": flat("dark", (0.01, 0.01, 0.01), 0.2),
        "mouth": flat("mouth", (0.45, 0.08, 0.12), 0.35),
        "tongue": flat("tongue", (0.75, 0.15, 0.30), 0.3),
        "fang": flat("fang", (0.96, 0.94, 0.86), 0.25),
        "claw": flat("claw", (0.88, 0.86, 0.74), 0.35),
    }


# ---------------------------------------------------------------- rig + clips
def build_rig():
    rig = K.Rig("Armature")
    rig.bone("root", (0, 0, 0), (0, 0, 0.3), deform=False)
    rig.bone("hips", (0, 0.0, 0.90), (0, 0.0, 1.05), "root")
    rig.bone("spine", (0, 0.0, 1.05), (0, -0.01, 1.22), "hips")
    rig.bone("chest", (0, -0.01, 1.22), (0, -0.02, 1.44), "spine")
    rig.chain("neck", NECK, "chest")
    rig.bone("head", tuple(NECK[-1]), tuple(hs(HEAD + V((0, -0.12, 0.02)))), "neck03")
    rig.bone("jaw", tuple(JAW_HINGE), tuple(hs(HEAD + V((0, -0.14, -0.05)))), "head")
    for side, s in SIDES:
        a, l = ARM[s], LEG[s]
        rig.bone(f"shoulder.{side}", (0.04 * s, 0, SH), a[0], "chest")
        rig.bone(f"upper_arm.{side}", a[0], a[1], f"shoulder.{side}")
        rig.bone(f"lower_arm.{side}", a[1], a[2], f"upper_arm.{side}")
        rig.bone(f"hand.{side}", a[2], a[3], f"lower_arm.{side}")
        rig.bone(f"upper_leg.{side}", l[0], l[1], "hips")
        rig.bone(f"lower_leg.{side}", l[1], l[2], f"upper_leg.{side}")
        rig.bone(f"foot.{side}", l[2], l[3], f"lower_leg.{side}")
    tail = rig.chain("tail", TAIL, "hips")
    return rig.done(), tail


def tail_wave(tail, t, amp=6.0, phase=0.0, coil=0.0):
    return {b: (0, 0, amp * math.sin(t * 2 * math.pi + phase + i * 0.55) + coil * (i / len(tail))) for i, b in enumerate(tail)}


def clips(rig, tail):
    L, Rr = "l", "r"
    guard = {f"upper_arm.{L}": (0, 30, -35), f"lower_arm.{L}": (0, 10, -75), f"hand.{L}": (0, 0, -20),
             f"upper_arm.{Rr}": (0, -20, 45), f"lower_arm.{Rr}": (0, -10, 60), f"hand.{Rr}": (0, 0, 25),
             f"upper_leg.{L}": (-8, 0, 0), f"upper_leg.{Rr}": (12, 0, 0), f"lower_leg.{Rr}": (-10, 0, 0)}

    def m(*ds):
        out = {}
        for d in ds:
            out.update(d)
        return out
    acts = {}
    acts["Idle"] = K.clip(rig, "Idle", [
        (f, m(guard, tail_wave(tail, f / 80), {"chest": (2 * math.sin(f / 80 * 2 * math.pi), 0, 4 * math.sin(f / 80 * 2 * math.pi)),
                                              "neck02": (0, 0, -6 * math.sin(f / 80 * 2 * math.pi + 1)), "head": (3 * math.sin(f / 40 * 2 * math.pi), 0, 5 * math.sin(f / 80 * 2 * math.pi + 2))}),
         {"hips": (0, 0, -0.012 * (1 - math.cos(f / 80 * 4 * math.pi)) / 2)})
        for f in range(1, 82, 10)], loop=True)
    wind = m(guard, tail_wave(tail, 0.25, 10, coil=-25), {"chest": (-16, 0, 18), "neck02": (-18, 0, 0), "head": (10, 0, 0), "jaw": (10, 0, 0),
                                                         f"upper_arm.{Rr}": (0, -60, -30), f"lower_arm.{Rr}": (0, 0, -70)})
    acts["Windup"] = K.clip(rig, "Windup", [(1, m(guard, tail_wave(tail, 0)), {"hips": (0, 0, 0)}), (16, wind, {"hips": (0, 0.10, -0.05)}), (24, wind, {"hips": (0, 0.11, -0.06)})])
    lunge = m(tail_wave(tail, 0.5, 14, coil=30), {"chest": (28, 0, -10), "neck02": (20, 0, 0), "neck03": (10, 0, 0), "head": (-8, 0, 0), "jaw": (32, 0, 0),
                                                 f"upper_arm.{Rr}": (0, 10, 60), f"lower_arm.{Rr}": (0, 0, 10), f"upper_arm.{L}": (0, 20, -40),
                                                 f"upper_leg.{L}": (25, 0, 0), f"lower_leg.{L}": (-30, 0, 0)})
    acts["Attack"] = K.clip(rig, "Attack", [(1, wind, {"hips": (0, 0.10, -0.05)}), (7, lunge, {"hips": (0, -0.45, -0.10)}), (14, lunge, {"hips": (0, -0.50, -0.10)}),
                                            (30, m(guard, tail_wave(tail, 0)), {"hips": (0, 0, 0)})])
    hit = m(guard, tail_wave(tail, 0.1, 18), {"chest": (-20, 0, 12), "neck02": (-15, 0, 10), "head": (-10, 0, -20), "jaw": (18, 0, 0)})
    acts["Hit"] = K.clip(rig, "Hit", [(1, m(guard, tail_wave(tail, 0)), {"hips": (0, 0, 0)}), (5, hit, {"hips": (0, 0.12, 0.02)}), (18, m(guard, tail_wave(tail, 0)), {"hips": (0, 0, 0)})])
    taunt = lambda k: m(tail_wave(tail, k * 0.2, 10), {"neck02": (0, 0, 20 * (-1) ** k), "head": (-10, 15 * (-1) ** k, 0), "jaw": (28, 0, 0),
                                                       f"upper_arm.{L}": (0, -30, -30), f"lower_arm.{L}": (0, 0, -80), f"hand.{L}": (0, 0, 30 * (-1) ** k), "chest": (-6, 0, 0)})
    acts["Taunt"] = K.clip(rig, "Taunt", [(1, m(guard, tail_wave(tail, 0)), None)] + [(6 + 8 * k, taunt(k), None) for k in range(5)] + [(52, m(guard, tail_wave(tail, 0)), None)])
    dead = m(tail_wave(tail, 0, 0, coil=-10), {"chest": (-30, 0, 0), "neck02": (-20, 0, 20), "head": (-10, 0, 30), "jaw": (22, 0, 0),
                                               f"upper_arm.{L}": (0, 40, 30), f"upper_arm.{Rr}": (0, -40, -30), f"upper_leg.{L}": (-60, 0, 0), f"upper_leg.{Rr}": (-50, 0, 0),
                                               f"lower_leg.{L}": (90, 0, 0), f"lower_leg.{Rr}": (80, 0, 0)})
    acts["Death"] = K.clip(rig, "Death", [(1, m(guard, tail_wave(tail, 0)), {"hips": (0, 0, 0)}), (12, m(hit, {"chest": (-25, 0, 20)}), {"hips": (0, 0.10, -0.15)}),
                                          (36, dead, {"hips": (0, 0.25, -0.78)}), (60, dead, {"hips": (0, 0.25, -0.80)})])
    bow = m(tail_wave(tail, 0, 4), {"chest": (30, 0, 0), "neck02": (15, 0, 0), "head": (15, 0, 0), f"upper_arm.{L}": (0, 30, 50), f"lower_arm.{L}": (0, 0, 90),
                                    f"upper_arm.{Rr}": (0, -30, -50), f"lower_arm.{Rr}": (0, 0, -90)})
    acts["Bow"] = K.clip(rig, "Bow", [(1, m(guard, tail_wave(tail, 0)), None), (18, bow, None), (40, bow, None), (56, m(guard, tail_wave(tail, 0)), None)])
    return acts


def mouth_morph(objs):
    """'aa': the lower jaw swings open around the hinge (driven by lip sync)."""
    R = Matrix.Translation(JAW_HINGE) @ Matrix.Rotation(20 * K.DEG, 4, "X") @ Matrix.Translation(-JAW_HINGE)   # +X = jaw opens (down)
    for ob in objs:
        ob.shape_key_add(name="Basis")
        k = ob.shape_key_add(name="aa")
        mw, inv = ob.matrix_world, ob.matrix_world.inverted()
        for i, v in enumerate(ob.data.vertices):
            k.data[i].co = inv @ (R @ (mw @ v.co))


def main():
    build_body()
    build_digits()
    build_face()
    scale_head([bpy.data.objects[n] for n in ("body", "eyes", "pupils", "jaw", "mouth", "fangs", "lower_teeth", "tongue", "nostrils")])
    global JAW_HINGE
    JAW_HINGE = hs(JAW_HINGE)
    robe()
    hat()
    scarves()
    caps = {"scales": 260000, "robe": 90000, "gold": 70000, "straw": 40000, "scarf": 40000, "rope": 20000, "bandage": 30000}
    for name, (mat, _) in pieces.items():
        ob = bpy.data.objects[name]
        c = caps.get(mat, 30000)
        K.budget(ob, c // (4 if FAST else 1))
    print("TRIS", sum(K.tris(bpy.data.objects[n]) for n in pieces))
    mats = materials()
    tmp = os.path.join(OUT, "_tex")
    for key, (mat, size, ao) in mats.items():
        objs = [bpy.data.objects[n] for n, (mk, _) in pieces.items() if mk == key]
        if not objs:
            continue
        if mat.get("inob_flat") or MODEL_ONLY:
            for o in objs:
                K.assign(o, mat)
        else:
            print("BAKE", key, len(objs), size)
            K.bake_atlas(f"viper_{key}", objs, mat, max(256, size), tmp, ao=ao, normal_fmt="JPEG")
    rig, tail = build_rig()
    for name, (_, bind) in pieces.items():
        ob = bpy.data.objects[name]
        if isinstance(bind, str):
            rig.attach_rigid(ob, bind)
    mouth_morph([bpy.data.objects[n] for n in ("jaw", "mouth", "tongue", "lower_teeth")])
    for name, (_, bind) in pieces.items():
        ob = bpy.data.objects[name]
        if not isinstance(bind, str):
            rig.skin(ob, bones=bind, power=6.0, max_infl=3)
    acts = clips(rig, tail)
    if not MODEL_ONLY:
        K.report(K.export_glb(os.path.join(OUT, "model.glb"), rig.ob))
    import shutil
    shutil.rmtree(tmp, ignore_errors=True)
    if PREVIEW:
        os.makedirs(PREVIEW, exist_ok=True)
        W = (0.02, 0.05, 0.03)
        P = lambda name, **kw: K.preview(os.path.join(PREVIEW, name + ".png"), rig_ob=rig.ob, world=W, **kw)
        sq = (800, 800)
        P("front", target=(0.1, 0, 0.95), dist=4.3, height=0.3, yaw=-20, act=acts["Idle"], frame=1)
        P("back", target=(0.1, 0, 0.95), dist=4.3, height=0.3, yaw=160, act=acts["Idle"], frame=1)
        P("head", target=(0, -0.2, 1.82), dist=1.5, height=0.1, yaw=-30, size=sq, act=acts["Idle"], frame=1)
        P("side", target=(0, -0.2, 1.80), dist=1.5, height=0.0, yaw=-90, size=sq, act=acts["Taunt"], frame=14)
        P("torso", target=(0, -0.05, 1.15), dist=2.2, height=0.1, yaw=-15, size=sq, act=acts["Idle"], frame=1)
        P("legs", target=(0.1, -0.05, 0.35), dist=2.2, height=0.2, yaw=-25, size=sq, act=acts["Idle"], frame=1)
        P("attack", target=(0.1, -0.3, 0.9), dist=6.0, height=0.3, yaw=-60, act=acts["Attack"], frame=10)
        P("death", target=(0.1, 0, 0.6), dist=6.0, height=0.5, yaw=-40, act=acts["Death"], frame=50)



if __name__ == "__main__":
    main()
