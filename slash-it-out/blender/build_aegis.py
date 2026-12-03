# Aegis-X: the tech-vault security robot, in two forms that share one skeleton layout.
#   normal:     a sleek, polite humanoid. Pearl-white armour shells with panel seams and bolts over a dark
#               gunmetal frame, cyan light strips, a smooth helmet with a black glass visor and eye line,
#               a cyan chest core, segmented fingers.
#   weaponized: Aegis-X OVERDRIVE, 22% taller and far bulkier. Gunmetal armour with hazard stripes, red
#               lights, a plasma cannon for a right forearm, a laser emitter on the left, missile pods on
#               the shoulders, back thrusters, a crested helmet and knee spikes.
#   blender -b --python slash-it-out/blender/build_aegis.py -- <outdir> --form normal|weaponized [--preview DIR] [--fast] [--model]
# Every piece is a rigid mesh on one bone (hard surface), so parts stay pickable and detachable.
# Clips: Idle Windup Attack Hit Taunt Death + TransformOut (normal) / TransformIn (weaponized),
# Scan and Peace (normal), Laser and Volley (weaponized). "aa" morph: the mouth-grille light bars stretch.
import sys, os, math
sys.path.insert(0, os.path.join(os.path.dirname(os.path.abspath(__file__)), "..", "..", "tools", "blender"))
import inob_kit as K
import bpy
from mathutils import Vector, Matrix, Quaternion

ARGS = K.cli_args()
OUT = os.path.abspath(ARGS[0] if ARGS else "slash-it-out/objects/aegis-normal")
PREVIEW = ARGS[ARGS.index("--preview") + 1] if "--preview" in ARGS else None
FORM = ARGS[ARGS.index("--form") + 1] if "--form" in ARGS else "normal"
W = FORM == "weaponized"
FAST = "--fast" in ARGS
MODEL_ONLY = "--model" in ARGS
R = 1.8 if FAST else 1.0
TEX = 1024 if FAST else 4096
S = 1.22 if W else 1.0              # overall size, applied after modeling
B = 1.38 if W else 1.0              # armour bulk
K.reset()
V = Vector
SIDES = (("l", 1.0), ("r", -1.0))
pieces = {}                         # name -> (material, bone)


def put(ob, mat, bone):
    pieces[ob.name] = (mat, bone)
    return ob


def mx(p, s):
    return (p[0] * s, p[1], p[2])


def side_bone(b, side):
    return f"{b}.{side}"


# ---------------------------------------------------------------- layout (Z up, facing -Y, left = +X)
HIP_Z = 0.98
NECK = [(0, -0.005, 1.53), (0, -0.01, 1.60)]
HEAD = V((0, -0.015, 1.70))
ARM = {s: [mx((0.215, 0.0, 1.45), s), mx((0.40, -0.02, 1.22), s), mx((0.52, -0.08, 0.99), s), mx((0.56, -0.10, 0.91), s)] for _, s in SIDES}
LEG = {s: [mx((0.105, 0.0, 0.95), s), mx((0.12, -0.02, 0.52), s), mx((0.13, 0.02, 0.10), s), mx((0.14, -0.15, 0.03), s)] for _, s in SIDES}


def frame_to(a, b):
    """Matrix that maps local +Z onto the segment a->b, origin at a."""
    a, b = V(a), V(b)
    q = V((0, 0, 1)).rotation_difference((b - a).normalized())
    return Matrix.Translation(a) @ q.to_matrix().to_4x4()


def cyl_between(name, a, b, r1, r2=None, seg=32):
    ln = (V(b) - V(a)).length
    ob = K.cylinder(name, r1, r1 if r2 is None else r2, ln, (0, 0, ln / 2), seg=seg)
    ob.data.transform(frame_to(a, b))
    return ob


def ring_at(name, c, axis, r, thick, seg=40):
    axis = V(axis).normalized()
    u = axis.orthogonal().normalized()
    pts = [tuple(V(c) + (Quaternion(axis, i / seg * 2 * math.pi) @ u) * r) for i in range(seg)]
    return K.tube(name, pts, thick, cyclic=True, res=2, bevel_res=3)


def shell(name, pts, radii, res=0.004, extra=None):
    """Smooth armour shell: blended capsules along pts (plus optional extra ellipsoids)."""
    m = K.MB(name, res * R)
    m.path(pts, radii)
    for co, size, rot in (extra or []):
        m.ell(co, size, rot)
    return m.mesh(name)


def strip_along(name, a, b, off_dir, off, r=0.004):
    """A glowing light strip running along a limb segment, offset onto its surface."""
    a, b, d = V(a), V(b), V(off_dir).normalized()
    pts = [tuple(a.lerp(b, t) + d * off) for t in (0.12, 0.5, 0.88)]
    return K.tube(name, pts, r, res=6, bevel_res=2)


# ---------------------------------------------------------------- torso
def build_torso():
    b = B
    # pelvis block + hip joints
    put(K.plate("pelvis", (0.30 * b, 0.20 * b, 0.13), (0, 0.0, 0.97), bevel=0.35, taper=-0.1), "armor", "hips")
    put(K.join([K.sphere("hipj", 0.055 * b, mx(LEG[s][0], 1), seg=24, rings=12) for _, s in SIDES], "hip_joints"), "frame", "hips")
    # abdomen: dark core with three stacked armour rings
    put(cyl_between("core", (0, 0, 1.02), (0, -0.005, 1.26), 0.085 * b, 0.10 * b), "frame", "spine")
    rings = []
    for i, z in enumerate((1.07, 1.13, 1.19)):
        rr = (0.125 + 0.01 * i) * b
        ob = K.cylinder("ab", rr, rr * 1.04, 0.045, (0, -0.01, z), seg=48)
        ob.data.transform(Matrix.Translation((0, -0.01, z)) @ Matrix.Scale(0.8, 4, (0, 1, 0)) @ Matrix.Translation((0, 0.01, -z)))
        rings.append(ob)
    put(K.join(rings, "abdomen"), "armor", "spine")
    # chest shell, pecs, collar, reactor
    m = K.MB("chest", 0.004 * R)
    m.ell((0, -0.005, 1.36), (0.19 * b, 0.135 * b, 0.15))
    # one broad, flattened breastplate (two separate pec lobes read as a bust from the side)
    m.ell((0, -0.06 * b, 1.385), (0.175 * b, 0.085 * b, 0.105))
    m.ell((0, -0.005, 1.47), (0.15 * b, 0.11 * b, 0.05))
    m.ball((0, -0.16 * b, 1.36), 0.055 * b, neg=True)                       # reactor socket
    put(m.mesh("chest"), "armor", "chest")
    rc = (0, -0.125 * b - 0.005, 1.36)
    put(K.join([ring_at("rring", rc, (0, -1, 0), 0.050 * b, 0.010 * b)] +
               [cyl_between("spoke", (rc[0] + math.cos(a) * 0.022 * b, rc[1], rc[2] + math.sin(a) * 0.022 * b),
                            (rc[0] + math.cos(a) * 0.044 * b, rc[1] - 0.004, rc[2] + math.sin(a) * 0.044 * b), 0.004 * b, seg=8)
                for a in (i / 6 * 2 * math.pi for i in range(6))], "core_ring"), "frame", "chest")
    put(K.sphere("core_light", 1.0, rc, (0.030 * b, 0.018 * b, 0.030 * b), seg=32, rings=16), "glow", "chest")
    # back: spine plate with cooling vents
    vents = [K.plate("backplate", (0.22 * b, 0.05, 0.26), (0, 0.13 * b, 1.33), bevel=0.3)]
    for i in range(6):
        vents.append(K.plate("vent", (0.16 * b, 0.012, 0.010), (0, 0.13 * b + 0.028, 1.25 + i * 0.03), bevel=0.4))
    put(K.join(vents, "back_vents"), "frame", "chest")
    # light strips on the chest
    strips = []
    for s in (1, -1):
        strips.append(K.tube("cs", [(0.06 * s * b, -0.14 * b, 1.44), (0.13 * s * b, -0.11 * b, 1.40), (0.17 * s * b, -0.06 * b, 1.31)], 0.0045, res=8))
    put(K.join(strips, "chest_lights"), "glow", "chest")


# ---------------------------------------------------------------- head
def build_head():
    b = 1.0 + (B - 1.0) * 0.4
    put(cyl_between("neck", NECK[0], (0, -0.012, 1.63), 0.045 * b), "frame", "neck")
    put(K.join([K.torus("nr", 0.050 * b, 0.007, (0, -0.008, z), seg=32) for z in (1.55, 1.575, 1.60)], "neck_rings"), "armor", "neck")
    m = K.MB("helmet", 0.003 * R)
    m.ell(tuple(HEAD), (0.100 * b, 0.118 * b, 0.122 * b))
    m.ell(tuple(HEAD + V((0, -0.06, -0.06))), (0.075 * b, 0.07 * b, 0.065 * b))       # jaw / faceplate
    m.ell(tuple(HEAD + V((0, -0.11 * b, 0.005))), (0.088 * b, 0.03, 0.040 * b), neg=True)   # visor recess
    put(m.mesh("helmet"), "armor", "head")
    vis = K.sphere("visor", 1.0, tuple(HEAD + V((0, -0.085 * b, 0.006))), (0.088 * b, 0.050 * b, 0.036 * b), seg=48, rings=24)
    put(vis, "visor", "head")
    eyes = []
    for s in (1, -1):
        c = HEAD + V((0.036 * s * b, -0.136 * b, 0.010))
        eyes.append(K.sphere("eye", 1.0, tuple(c), (0.024 * b, 0.005, 0.0085 if not W else 0.0055), seg=24, rings=12))
    put(K.join(eyes, "eyes"), "glow", "head")
    # mouth grille: five light bars (stretch for "aa")
    bars = []
    for i in range(5):
        x = (i - 2) * 0.011 * b
        y = -0.131 * b + 0.0015 * abs(i - 2)
        bars.append(K.cube("bar", (0.0055 * b, 0.006, 0.010), (x, y, HEAD.z - 0.062)))
    put(K.join(bars, "mouth_grille"), "glow", "head")
    # ear discs with light rings, antenna
    ears = []
    lights = []
    for s in (1, -1):
        c = HEAD + V((0.100 * s * b, 0.005, 0.0))
        ears.append(cyl_between("ear", c - V((0.005 * s, 0, 0)), c + V((0.022 * s, 0, 0)), 0.042 * b, 0.036 * b))
        lights.append(ring_at("earl", c + V((0.023 * s, 0, 0)), (1, 0, 0), 0.026 * b, 0.0035))
    if not W:   # the weaponized helmet trades its antenna for a symmetric pair of horns
        ears.append(cyl_between("ant", HEAD + V((0.110 * b, 0.01, 0.02)), HEAD + V((0.13 * b, 0.05, 0.16)), 0.0045, 0.0025, seg=10))
        lights.append(K.sphere("antl", 0.008, tuple(HEAD + V((0.13 * b, 0.05, 0.165)))))
    put(K.join(ears, "ears"), "frame", "head")
    put(K.join(lights, "ear_lights"), "glow", "head")
    if W:
        # mohawk crest: three swept blades that shrink toward the back, each sunk into the dome
        crest = []
        for i, (y, h, l) in enumerate(((-0.055, 0.060, 0.070), (0.015, 0.075, 0.080), (0.085, 0.055, 0.065))):
            ang = math.atan2(y, 0.11 * b)
            z = 0.122 * b * math.cos(ang) * 0.96
            crest.append(K.plate("crest", (0.012, l, h), tuple(HEAD + V((0, y * b, z + h * 0.30))), (-22 - 10 * i, 0, 0), bevel=0.3, taper=0.65))
        for s in (1, -1):   # horns grow from behind the ear discs and sweep up and back
            crest.append(K.cone_to("horn", tuple(HEAD + V((0.105 * s * b, 0.025, 0.035))), tuple(HEAD + V((0.19 * s * b, 0.11, 0.19))), 0.022,
                                   curve=0.12, curl_dir=(0, 0, 1)))
        put(K.join(crest, "crest"), "frame", "head")


# ---------------------------------------------------------------- arms and hands
def build_arm(side, s):
    a = [V(p) for p in ARM[s]]
    b = B
    put(K.sphere(f"shoulderj_{side}", 0.060 * b, tuple(a[0]), seg=24, rings=12), "frame", side_bone("shoulder", side))
    # pauldron: a rounded cap over the shoulder, with a light edge
    m = K.MB(f"pauldron_{side}", 0.004 * R)
    m.ell(tuple(a[0] + V((0.02 * s, 0, 0.035))), (0.095 * b, 0.085 * b, 0.065 * b), (0, 20 * s, 0))
    m.ell(tuple(a[0] + V((0.02 * s, 0, -0.02))), (0.08 * b, 0.07 * b, 0.05 * b), neg=True)
    put(m.mesh(f"pauldron_{side}"), "armor", side_bone("upper_arm", side))
    put(cyl_between(f"uarm_core_{side}", a[0], a[1], 0.032 * b), "frame", side_bone("upper_arm", side))
    put(shell(f"upper_arm_{side}", [tuple(a[0].lerp(a[1], 0.22)), tuple(a[0].lerp(a[1], 0.85))], [0.052 * b, 0.045 * b]), "armor", side_bone("upper_arm", side))
    put(K.sphere(f"elbow_{side}", 0.043 * b, tuple(a[1]), seg=24, rings=12), "frame", side_bone("lower_arm", side))
    put(cyl_between(f"farm_core_{side}", a[1], a[2], 0.030 * b), "frame", side_bone("lower_arm", side))
    if W and s < 0:
        build_cannon(side, a)
    elif W and s > 0:
        build_laser(side, a)
    else:
        put(shell(f"forearm_{side}", [tuple(a[1].lerp(a[2], 0.15)), tuple(a[1].lerp(a[2], 0.55)), tuple(a[1].lerp(a[2], 0.92))], [0.045 * b, 0.055 * b, 0.048 * b]),
            "armor", side_bone("lower_arm", side))
        out = (a[2] - a[1]).cross(V((0, 1, 0))).normalized() * s
        put(strip_along(f"forearm_light_{side}", a[1], a[2], out, 0.050 * b), "glow", side_bone("lower_arm", side))
        build_hand(side, s, a)


def build_hand(side, s, a):
    b = B
    wrist, tip = a[2], a[3]
    fwd = (tip - wrist).normalized()
    flat = fwd.cross(V((0, 1, 0))).normalized() * s          # across the knuckles
    palm_c = wrist.lerp(tip, 0.55)
    palm = K.plate(f"palm_{side}", (0.060 * b, 0.030 * b, 0.075 * b), (0, 0, 0), bevel=0.35)
    q = V((0, 0, 1)).rotation_difference(-fwd)
    palm.data.transform(Matrix.Translation(palm_c) @ q.to_matrix().to_4x4())
    put(palm, "armor", side_bone("hand", side))
    parts = [K.sphere("wristj", 0.030 * b, tuple(wrist), seg=16, rings=8)]
    for k in range(4):
        o = flat * ((k - 1.5) * 0.016 * b)
        p0 = tip + o - fwd * 0.005
        p1 = p0 + fwd * 0.026 * b + V((0, -0.006, 0))
        p2 = p1 + fwd * 0.020 * b + V((0, -0.010, -0.004))
        p3 = p2 + fwd * 0.015 * b + V((0, -0.010, -0.006))
        for u, v_, r in ((p0, p1, 0.0105), (p1, p2, 0.0098), (p2, p3, 0.009)):
            parts.append(cyl_between("ph", u, v_, r * b, seg=12))
            parts.append(K.sphere("kn", r * 1.08 * b, tuple(u), seg=12, rings=6))
    th0 = wrist.lerp(tip, 0.45) - flat * 0.030 * b
    th1 = th0 - flat * 0.020 * b + fwd * 0.02 + V((0, -0.02, 0))
    th2 = th1 + fwd * 0.022 + V((0, -0.012, 0))
    parts += [cyl_between("th", th0, th1, 0.009 * b, seg=12), cyl_between("th", th1, th2, 0.008 * b, seg=12), K.sphere("tk", 0.0095 * b, tuple(th1), seg=12, rings=6)]
    put(K.join(parts, f"hand_{side}"), "frame", side_bone("hand", side))


def build_cannon(side, a):
    """Right forearm becomes a plasma cannon: heavy barrel, coil rings, side vents, glowing muzzle."""
    d = (a[2] - a[1]).normalized()
    base, muzzle = a[1].lerp(a[2], 0.1), a[2] + d * 0.30
    parts = [cyl_between("barrel", base, muzzle, 0.085, 0.070, seg=48), cyl_between("bore", muzzle - d * 0.02, muzzle + d * 0.03, 0.058, 0.060, seg=48)]
    for t in (0.35, 0.5, 0.65, 0.8):
        parts.append(ring_at("coil", base.lerp(muzzle, t), d, 0.088 - 0.014 * t, 0.012))
    put(K.join(parts, f"plasma_cannon_{side}"), "armor", side_bone("lower_arm", side))
    vents = [K.plate("cv", (0.05, 0.012, 0.012), (0, 0, 0), bevel=0.3) for _ in range(5)]
    for i, v in enumerate(vents):
        p = base.lerp(muzzle, 0.2 + i * 0.06) + V((0, 0, 1)).cross(d).normalized() * 0.085
        v.data.transform(Matrix.Translation(p) @ V((1, 0, 0)).rotation_difference(d).to_matrix().to_4x4())
    put(K.join(vents, f"cannon_vents_{side}"), "frame", side_bone("lower_arm", side))
    glow = [cyl_between("muz", muzzle + d * 0.02, muzzle + d * 0.032, 0.050, seg=40)]
    glow += [ring_at("cl", base.lerp(muzzle, t), d, 0.077 - 0.014 * t, 0.004) for t in (0.425, 0.575, 0.725)]
    put(K.join(glow, f"cannon_glow_{side}"), "glow", side_bone("lower_arm", side))


def build_laser(side, a):
    """Left forearm carries a laser emitter mounted along its outer side: an armoured gauntlet housing,
    a short heavy focusing barrel with cooling fins that ends just past the knuckles, and a red lens.
    The hand stays, so the arm still reads as an arm."""
    b = B
    d = (a[2] - a[1]).normalized()
    out = d.cross(V((0, 1, 0))).normalized()            # away from the body (s=+1 side only)
    fwd = d.cross(out).normalized()                       # completes a right-handed (out, fwd, d) frame
    put(shell(f"forearm_{side}", [tuple(a[1].lerp(a[2], 0.15)), tuple(a[1].lerp(a[2], 0.55)), tuple(a[1].lerp(a[2], 0.92))],
              [0.045 * b, 0.055 * b, 0.048 * b]), "armor", side_bone("lower_arm", side))
    axis0 = a[1].lerp(a[2], 0.18) + out * 0.072 * b
    axis1 = a[2] + out * 0.060 * b
    rot = Matrix.Identity(3)
    rot.col[0], rot.col[1], rot.col[2] = out, fwd, d
    house = K.plate("lhouse", (0.070 * b, 0.085 * b, (axis1 - axis0).length), (0, 0, 0), bevel=0.3, taper=0.15)
    house.data.transform(Matrix.Translation(axis0.lerp(axis1, 0.5)) @ rot.to_4x4())
    tip = axis1 + d * 0.13 * b
    parts = [house, cyl_between("lbar", axis1 - d * 0.03, tip, 0.030 * b, 0.026 * b, seg=32),
             cyl_between("lcol", tip - d * 0.012, tip + d * 0.010, 0.034 * b, 0.032 * b, seg=32)]
    for t in (0.2, 0.4, 0.6):
        parts.append(ring_at("fin", (axis1 - d * 0.03).lerp(tip, t), d, 0.038 * b, 0.006))
    put(K.join(parts, f"laser_emitter_{side}"), "armor", side_bone("lower_arm", side))
    put(cyl_between("lens", tip + d * 0.004, tip + d * 0.012, 0.025 * b, 0.019 * b, seg=32), "glow", side_bone("lower_arm", side))
    ls = [strip_along("ls", axis0, axis1, fwd, 0.044 * b, 0.0045), strip_along("ls", axis0, axis1, -fwd, 0.044 * b, 0.0045)]
    put(K.join(ls, f"laser_lights_{side}"), "glow", side_bone("lower_arm", side))
    build_hand(side, 1, a)


def build_shoulder_pods():
    for side, s in SIDES:
        c = V(ARM[s][0]) + V((0.0, 0.03, 0.16))
        pod = K.plate(f"pod", (0.16, 0.20, 0.12), tuple(c), (0, -8 * s, 0), bevel=0.2)
        hz = K.plate("hz", (0.162, 0.05, 0.122), tuple(c + V((0, -0.06, 0))), (0, -8 * s, 0), bevel=0.2)
        put(pod, "armor", side_bone("shoulder", side))
        pod.name = f"missile_pod_{side}"
        pieces[pod.name] = pieces.pop("pod")
        hz.name = f"pod_hazard_{side}"
        put(hz, "hazard", side_bone("shoulder", side))
        holes, tips = [], []
        for i in range(3):
            for j in range(2):
                p = c + V(((i - 1) * 0.045, -0.103, (j - 0.5) * 0.05))
                holes.append(cyl_between("tube", p + V((0, 0.03, 0)), p, 0.018, seg=16))
                tips.append(K.cone_to("mt", tuple(p + V((0, 0.01, 0))), tuple(p + V((0, -0.006, 0))), 0.012))
        put(K.join(holes, f"pod_tubes_{side}"), "frame", side_bone("shoulder", side))
        put(K.join(tips, f"missiles_{side}"), "glow", side_bone("shoulder", side))
    thr, noz = [], []
    for s in (1, -1):
        top = V((0.11 * s, 0.24, 1.42))
        bot = V((0.13 * s, 0.30, 1.16))
        thr.append(cyl_between("thr", top, bot, 0.060, 0.072, seg=32))
        noz.append(cyl_between("noz", bot, bot + (bot - top).normalized() * 0.02, 0.060, 0.064, seg=32))
    put(K.join(thr, "thrusters"), "frame", "chest")
    put(K.join(noz, "thruster_glow"), "glow", "chest")


# ---------------------------------------------------------------- legs
def build_leg(side, s):
    l = [V(p) for p in LEG[s]]
    b = B
    ul, ll, ft = side_bone("upper_leg", side), side_bone("lower_leg", side), side_bone("foot", side)
    put(cyl_between(f"thigh_core_{side}", l[0], l[1], 0.040 * b), "frame", ul)
    put(shell(f"thigh_{side}", [tuple(l[0].lerp(l[1], 0.12)), tuple(l[0].lerp(l[1], 0.45)), tuple(l[0].lerp(l[1], 0.85))], [0.070 * b, 0.075 * b, 0.058 * b]), "armor", ul)
    put(K.sphere(f"knee_{side}", 0.050 * b, tuple(l[1]), seg=24, rings=12), "frame", ll)
    cap = K.plate(f"kneecap_{side}", (0.07 * b, 0.03, 0.09 * b), tuple(l[1] + V((0, -0.05 * b, 0.01))), (-8, 0, 0), bevel=0.45, taper=0.2)
    if W:
        cap = K.join([cap, K.cone_to("ks", tuple(l[1] + V((0, -0.07 * b, 0.02))), tuple(l[1] + V((0, -0.17 * b, 0.07))), 0.026, curve=0.1)], f"kneecap_{side}")
    put(cap, "armor", ll)
    put(cyl_between(f"shin_core_{side}", l[1], l[2], 0.035 * b), "frame", ll)
    put(shell(f"shin_{side}", [tuple(l[1].lerp(l[2], 0.12)), tuple(l[1].lerp(l[2], 0.5)), tuple(l[1].lerp(l[2], 0.88))], [0.060 * b, 0.064 * b, 0.050 * b]), "armor", ll)
    put(strip_along(f"shin_light_{side}", l[1], l[2], (0.15 * s, -1, 0), 0.062 * b), "glow", ll)
    m = K.MB(f"boot_{side}", 0.004 * R)
    m.ell(tuple(l[2] + V((0, 0.0, -0.02))), (0.060 * b, 0.075 * b, 0.055))
    m.ell(tuple(l[2].lerp(l[3], 0.6) + V((0, 0, -0.005))), (0.058 * b, 0.10 * b, 0.032))
    put(m.mesh(f"boot_{side}"), "armor", ft)
    put(K.plate(f"sole_{side}", (0.12 * b, 0.27 * b, 0.025), tuple(V((l[2].x, (l[2].y + l[3].y) / 2 - 0.01, 0.0125))), bevel=0.4), "frame", ft)


# ---------------------------------------------------------------- materials
def mat_armor():
    if W:
        m, n = K.proc_material("armor", (0.10, 0.11, 0.12), 0.35, 0.75)
    else:
        m, n = K.proc_material("armor", (0.78, 0.80, 0.83), 0.22, 0.25)
    b = n.bsdf()
    co = n.coord("Object")
    # axis-aligned rectangular panels (Chebyshev cells with no jitter), taller than wide
    panels = n.voronoi(n.coord("Object", (1.0, 1.0, 0.55)), 7.0, "DISTANCE_TO_EDGE", "CHEBYCHEV", 0.0)
    seam = n.ramp(panels.outputs["Distance"], [(0.0, (1, 1, 1)), (0.012, (0, 0, 0))])
    bolts = n.voronoi(co, 55.0, "F1", "EUCLIDEAN", 0.4)
    bolt = n.math("MULTIPLY", n.math("LESS_THAN", bolts.outputs["Distance"], 0.12), n.math("GREATER_THAN", panels.outputs["Distance"], 0.03))
    bolt = n.math("MULTIPLY", bolt, n.math("LESS_THAN", panels.outputs["Distance"], 0.06))
    wear = n.noise(co, 30.0, 5.0, 0.6)
    smudge = n.noise(co, 4.0, 3.0, 0.5)
    if W:
        col = n.ramp(smudge.outputs["Fac"], [(0.3, (0.06, 0.065, 0.07)), (0.7, (0.14, 0.15, 0.16))])
        scratches = n.ramp(n.noise(n.coord("Object", (1, 1, 30)), 6.0, 4.0, 0.7).outputs["Fac"], [(0.62, (0, 0, 0)), (0.66, (1, 1, 1))])
        col = n.mix(n.math("MULTIPLY", scratches, 0.6), col, (0.35, 0.36, 0.38))
    else:
        col = n.ramp(smudge.outputs["Fac"], [(0.3, (0.70, 0.72, 0.75)), (0.7, (0.85, 0.86, 0.89))])
    col = n.mix(n.math("MULTIPLY", seam, 0.85), col, (0.02, 0.022, 0.025))
    col = n.mix(bolt, col, (0.25, 0.26, 0.28) if not W else (0.5, 0.5, 0.52))
    n.link(col, b.inputs["Base Color"])
    n.link(n.mix(seam, n.ramp(wear.outputs["Fac"], [(0.3, (0.18, 0.18, 0.18)), (0.7, (0.32, 0.32, 0.32))]) if not W else
                 n.ramp(wear.outputs["Fac"], [(0.3, (0.25, 0.25, 0.25)), (0.7, (0.5, 0.5, 0.5))]), 0.7), b.inputs["Roughness"])
    h = n.math("SUBTRACT", n.math("MULTIPLY", n.math("SUBTRACT", 1.0, seam), 0.6), n.math("MULTIPLY", bolt, -0.4))
    n.link(n.bump(h, 0.6, 0.0015), b.inputs["Normal"])
    b.inputs["Coat Weight"].default_value = 0.0 if W else 0.5
    return m


def mat_frame():
    m, n = K.proc_material("frame", (0.035, 0.038, 0.045), 0.38, 0.85)
    b = n.bsdf()
    co = n.coord("Object")
    knurl = n.wave(n.coord("Object", (1, 1, 1)), 260.0, 0.0, 0.0, "BANDS", "Z")
    grime = n.noise(co, 12.0, 4.0, 0.6)
    n.link(n.ramp(grime.outputs["Fac"], [(0.3, (0.02, 0.022, 0.026)), (0.7, (0.07, 0.075, 0.085))]), b.inputs["Base Color"])
    n.link(n.ramp(grime.outputs["Fac"], [(0.3, (0.3, 0.3, 0.3)), (0.7, (0.55, 0.55, 0.55))]), b.inputs["Roughness"])
    n.link(n.bump(knurl.outputs["Fac"], 0.25, 0.0006), b.inputs["Normal"])
    return m


def mat_hazard():
    m, n = K.proc_material("hazard", (0.8, 0.6, 0.02), 0.45, 0.2)
    b = n.bsdf()
    stripes = n.wave(n.coord("Object", (1, 1, 1)), 22.0, 0.0, 0.0, "BANDS", "X", "SAW")
    st = n.math("GREATER_THAN", stripes.outputs["Fac"], 0.5)
    wear = n.ramp(n.noise(n.coord("Object"), 40.0, 4.0, 0.6).outputs["Fac"], [(0.6, (0, 0, 0)), (0.7, (1, 1, 1))])
    col = n.mix(st, (0.85, 0.55, 0.01), (0.015, 0.015, 0.015))
    col = n.mix(n.math("MULTIPLY", wear, 0.7), col, (0.2, 0.2, 0.2))
    n.link(col, b.inputs["Base Color"])
    return m


def materials():
    glow_c = (1.0, 0.035, 0.015) if W else (0.08, 0.80, 1.0)
    flat = lambda nm, c, r=0.5, mt=0.0, e=None, es=0.0: (K.flat_material(nm, c, r, mt, e, es), 0, 0)
    mats = {
        "armor": (mat_armor(), TEX, 0.5),
        "frame": (mat_frame(), TEX // 2, 0.6),
        "glow": flat("glow", glow_c, 0.3, 0.0, glow_c, 2.2),   # low enough not to clip to white/peach
        "visor": flat("visor", (0.008, 0.010, 0.014), 0.05, 0.6),
    }
    if W:
        mats["hazard"] = (mat_hazard(), TEX // 8, 0.4)
    return mats


# ---------------------------------------------------------------- rig + clips
def q(p):
    return tuple(V(p) * S)


def build_rig():
    rig = K.Rig("Armature")
    rig.bone("root", (0, 0, 0), q((0, 0, 0.3)), deform=False)
    rig.bone("hips", q((0, 0, 0.92)), q((0, 0, 1.04)), "root")
    rig.bone("spine", q((0, 0, 1.04)), q((0, -0.005, 1.26)), "hips")
    rig.bone("chest", q((0, -0.005, 1.26)), q(NECK[0]), "spine")
    rig.bone("neck", q(NECK[0]), q(NECK[1]), "chest")
    rig.bone("head", q(NECK[1]), q(HEAD + V((0, 0, 0.13))), "neck")
    for side, s in SIDES:
        a, l = ARM[s], LEG[s]
        rig.bone(f"shoulder.{side}", q((0.05 * s, 0, 1.45)), q(a[0]), "chest")
        rig.bone(f"upper_arm.{side}", q(a[0]), q(a[1]), f"shoulder.{side}")
        rig.bone(f"lower_arm.{side}", q(a[1]), q(a[2]), f"upper_arm.{side}")
        rig.bone(f"hand.{side}", q(a[2]), q(a[3]), f"lower_arm.{side}")
        rig.bone(f"upper_leg.{side}", q(l[0]), q(l[1]), "hips")
        rig.bone(f"lower_leg.{side}", q(l[1]), q(l[2]), f"upper_leg.{side}")
        rig.bone(f"foot.{side}", q(l[2]), q(l[3]), f"lower_leg.{side}")
    return rig.done()


def m_(*ds):
    out = {}
    for d in ds:
        out.update(d)
    return out


# world-axis Euler degrees: +Y lowers the left arm / -Y lowers the right; -Z swings the left arm forward,
# +Z the right; +X bends the spine forward and swings a leg back.
def arms(lift_l=0.0, fwd_l=0.0, bend_l=0.0, lift_r=None, fwd_r=None, bend_r=None):
    lift_r = lift_l if lift_r is None else lift_r
    fwd_r = fwd_l if fwd_r is None else fwd_r
    bend_r = bend_l if bend_r is None else bend_r
    return {"upper_arm.l": (0, -lift_l, -fwd_l), "lower_arm.l": (0, 0, -bend_l),
            "upper_arm.r": (0, lift_r, fwd_r), "lower_arm.r": (0, 0, bend_r)}


def legs(l=0.0, r=0.0, knee_l=0.0, knee_r=0.0):
    return {"upper_leg.l": (-l, 0, 0), "upper_leg.r": (-r, 0, 0), "lower_leg.l": (knee_l, 0, 0), "lower_leg.r": (knee_r, 0, 0),
            "foot.l": (l - knee_l, 0, 0), "foot.r": (r - knee_r, 0, 0)}


def folded(k):
    """Shutdown crouch: knees bent, torso folded, forearms crossed in front of the chest (k = 0..1)."""
    return m_({"spine": (18 * k, 0, 0), "chest": (10 * k, 0, 0), "neck": (10 * k, 0, 0), "head": (12 * k, 0, 0)},
              arms(-20 * k, 55 * k, 95 * k), legs(55 * k, 55 * k, 95 * k, 95 * k))


def clips(rig):
    acts = {}
    rest = m_(arms(-6, 4, 10), legs())

    def idle(f):
        t = f / 90 * 2 * math.pi
        return m_(rest, {"chest": (1.2 * math.sin(t), 0, 2 * math.sin(t * 0.5)), "head": (2 * math.sin(t), 0, 14 * math.sin(t * 0.5)), "neck": (0, 0, 4 * math.sin(t * 0.5))},
                  arms(-6 + 2 * math.sin(t), 4, 10 + 3 * math.sin(t)))
    acts["Idle"] = K.clip(rig, "Idle", [(f, idle(f), {"hips": (0, 0, 0.006 * math.sin(f / 90 * 4 * math.pi))}) for f in range(1, 92, 10)], loop=True)
    if W:
        aim = m_(rest, {"spine": (0, 0, 10), "chest": (0, 0, 8), "head": (4, 0, -6)}, arms(-6, 4, 10, 70, 70, -10))
        acts["Windup"] = K.clip(rig, "Windup", [(1, rest, {"hips": (0, 0, 0)}), (14, aim, {"hips": (0, 0.03, -0.03)}), (20, aim, {"hips": (0, 0.03, -0.03)})])
        recoil = m_(aim, {"spine": (-6, 0, 10), "chest": (-6, 0, 8)}, arms(-6, 4, 10, 78, 62, -18))
        acts["Attack"] = K.clip(rig, "Attack", [(1, aim, {"hips": (0, 0.03, -0.03)}), (4, recoil, {"hips": (0, 0.08, -0.03)}), (10, aim, {"hips": (0, 0.04, -0.03)}),
                                                (26, rest, {"hips": (0, 0, 0)})])
        keys = [(1, rest, None)]
        for k in range(3):
            keys += [(8 + k * 8, aim, None), (11 + k * 8, recoil, None)]
        keys.append((40, rest, None))
        acts["Volley"] = K.clip(rig, "Volley", keys)
        sweep = lambda z: m_(rest, {"spine": (0, 0, z * 0.4), "chest": (0, 0, z * 0.6), "head": (0, 0, z * 0.3)}, arms(70, 75, -5, -6, 4, 10))
        acts["Laser"] = K.clip(rig, "Laser", [(1, rest, None), (12, sweep(-40), None), (40, sweep(40), None), (52, sweep(40), None), (64, rest, None)])
        roar = lambda k: m_(rest, {"chest": (-8, 0, 0), "head": (-12, 0, 8 * (-1) ** k)}, arms(60, -15, 40, 60, -15, 40))
        acts["Taunt"] = K.clip(rig, "Taunt", [(1, rest, None)] + [(8 + 7 * k, roar(k), None) for k in range(4)] + [(44, rest, None)])
        burst = m_(rest, {"chest": (-10, 0, 0), "head": (-10, 0, 0)}, arms(80, -25, 30))
        acts["TransformIn"] = K.clip(rig, "TransformIn", [(1, folded(1.0), {"hips": (0, 0, -0.30)}), (10, folded(0.95), {"hips": (0, 0, -0.29)}),
                                                          (22, burst, {"hips": (0, 0, 0.04)}), (34, burst, {"hips": (0, 0, 0.0)}), (48, rest, {"hips": (0, 0, 0)})])
    else:
        guard = m_(rest, {"spine": (-4, 0, -12), "chest": (0, 0, -6)}, arms(-6, 4, 10, 30, 45, 70))
        acts["Windup"] = K.clip(rig, "Windup", [(1, rest, {"hips": (0, 0, 0)}), (12, guard, {"hips": (0, 0.03, -0.03)}), (18, guard, {"hips": (0, 0.03, -0.03)})])
        push = m_(rest, {"spine": (8, 0, 12), "chest": (4, 0, 8)}, arms(-6, 4, 10, 80, 85, 0))
        acts["Attack"] = K.clip(rig, "Attack", [(1, guard, {"hips": (0, 0.03, -0.03)}), (7, push, {"hips": (0, -0.12, -0.02)}), (13, push, {"hips": (0, -0.13, -0.02)}),
                                                (28, rest, {"hips": (0, 0, 0)})])
        bow = m_(rest, {"spine": (22, 0, 0), "chest": (8, 0, 0), "head": (10, 0, 0)}, arms(-6, 4, 10, 40, 60, 100))
        acts["Taunt"] = K.clip(rig, "Taunt", [(1, rest, None), (14, bow, None), (34, bow, None), (48, rest, None)])
        scan = lambda z: m_(rest, {"head": (6, 0, z), "neck": (0, 0, z * 0.3)}, arms(40, 70, 70, -6, 4, 10))
        acts["Scan"] = K.clip(rig, "Scan", [(1, rest, None), (12, scan(-35), None), (36, scan(35), None), (48, scan(0), None), (60, rest, None)])
        peace = m_(rest, {"head": (4, 0, 0)}, arms(-6, 4, 10, 95, 40, 60))
        acts["Peace"] = K.clip(rig, "Peace", [(1, rest, None), (14, peace, None), (50, peace, None), (64, rest, None)])
        keys = [(1, rest, {"hips": (0, 0, 0)})]
        for k in range(6):
            j = 3 + k
            keys.append((3 + k * 3, m_(rest, {"chest": (0, j * (-1) ** k, 0), "head": (0, 0, 2 * j * (-1) ** k)}), {"hips": (0, 0, 0)}))
        keys += [(30, folded(0.6), {"hips": (0, 0, -0.18)}), (40, folded(1.0), {"hips": (0, 0, -0.30)}), (48, folded(1.0), {"hips": (0, 0, -0.30)})]
        acts["TransformOut"] = K.clip(rig, "TransformOut", keys)
    hit = m_(rest, {"spine": (-12, 0, 8), "chest": (-6, 0, 8), "head": (-10, 0, -18)}, arms(25, -10, 25))
    acts["Hit"] = K.clip(rig, "Hit", [(1, rest, {"hips": (0, 0, 0)}), (4, hit, {"hips": (0, 0.08, 0.0)}), (18, rest, {"hips": (0, 0, 0)})])
    kneel = m_({"spine": (25, 0, 0), "chest": (10, 0, 0), "head": (25, 0, 15)}, arms(-30, 20, 20), legs(-5, -5, 95, 95))
    down = m_({"hips": (70, 0, 0), "spine": (10, 0, 0), "head": (10, 0, 25)}, arms(-60, -10, 10), legs(-70, -70, 10, 10))
    acts["Death"] = K.clip(rig, "Death", [(1, rest, {"hips": (0, 0, 0)}), (8, hit, {"hips": (0, 0.05, 0)}), (24, kneel, {"hips": (0, 0.05, -0.42)}),
                                          (44, down, {"hips": (0, -0.35, -0.80)}), (70, down, {"hips": (0, -0.36, -0.82)})])
    return acts


def mouth_morph(ob):
    """'aa': each grille bar stretches vertically around its own centre (lip sync drives it)."""
    ob.shape_key_add(name="Basis")
    k = ob.shape_key_add(name="aa")
    zc = sum(v.co.z for v in ob.data.vertices) / len(ob.data.vertices)
    for i, v in enumerate(ob.data.vertices):
        k.data[i].co = V((v.co.x, v.co.y, zc + (v.co.z - zc) * 2.6))


# ---------------------------------------------------------------- main
def main():
    build_torso()
    build_head()
    for side, s in SIDES:
        build_arm(side, s)
        build_leg(side, s)
    if W:
        build_shoulder_pods()
    caps = {"armor": 60000, "frame": 30000, "glow": 12000, "visor": 6000, "hazard": 2000}
    for name, (mat, _) in pieces.items():
        K.budget(bpy.data.objects[name], caps.get(mat, 20000) // (4 if FAST else 1))
    if S != 1.0:
        for name in pieces:
            bpy.data.objects[name].data.transform(Matrix.Scale(S, 4))
    print("TRIS", sum(K.tris(bpy.data.objects[n]) for n in pieces))
    mats = materials()
    tmp = os.path.join(OUT, "_tex")
    tag = "aegis_w" if W else "aegis"
    for key, (mat, size, ao) in mats.items():
        objs = [bpy.data.objects[n] for n, (mk, _) in pieces.items() if mk == key]
        if not objs:
            continue
        if mat.get("inob_flat") or MODEL_ONLY:
            for o in objs:
                K.assign(o, mat)
        else:
            print("BAKE", key, len(objs), size)
            K.bake_atlas(f"{tag}_{key}", objs, mat, max(256, size), tmp, ao=ao, normal_fmt="JPEG", metal_map=key in ("armor", "frame"))
    rig = build_rig()
    for name, (_, bone) in pieces.items():
        K.origin_to_center(bpy.data.objects[name])
        rig.attach_rigid(bpy.data.objects[name], bone)
    mouth_morph(bpy.data.objects["mouth_grille"])
    acts = clips(rig)
    if not MODEL_ONLY:
        K.report(K.export_glb(os.path.join(OUT, "model.glb"), rig.ob))
    import shutil
    shutil.rmtree(tmp, ignore_errors=True)
    if PREVIEW:
        os.makedirs(PREVIEW, exist_ok=True)
        Wc = (0.01, 0.025, 0.05)
        P = lambda name, **kw: K.preview(os.path.join(PREVIEW, name + ".png"), rig_ob=rig.ob, world=Wc, **kw)
        sq = (800, 800)
        z = S
        P("front", target=(0, 0, 1.0 * z), dist=4.4 * z, height=0.3, yaw=-20, act=acts["Idle"], frame=1)
        P("back", target=(0, 0, 1.0 * z), dist=4.4 * z, height=0.5, yaw=160, act=acts["Idle"], frame=1)
        P("side", target=(0, 0, 1.0 * z), dist=4.4 * z, height=0.3, yaw=-90, act=acts["Idle"], frame=1)
        P("head", target=(0, -0.05 * z, 1.68 * z), dist=1.2 * z, height=0.05, yaw=-30, size=sq, act=acts["Idle"], frame=1)
        P("torso", target=(0, 0, 1.25 * z), dist=2.0 * z, height=0.1, yaw=-25, size=sq, act=acts["Idle"], frame=1)
        P("arms", target=(0.0, -0.1 * z, 1.0 * z), dist=2.2 * z, height=0.2, yaw=-35, size=sq, act=acts["Idle"], frame=1)
        P("attack", target=(0, 0, 1.0 * z), dist=4.6 * z, height=0.3, yaw=-50, act=acts["Attack"], frame=8)
        tr = acts["TransformIn"] if W else acts["TransformOut"]
        P("transform", target=(0, 0, 0.8 * z), dist=4.4 * z, height=0.3, yaw=-30, act=tr, frame=1 if W else 48)


if __name__ == "__main__":
    main()
