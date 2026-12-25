"""Rebuild the white rabbit yard from a scene dump and render it in Cycles. Args: width samples out.png"""
import bpy, json, base64, math, os, random, re, sys
import numpy as np
import time
from mathutils import noise, Quaternion
from mathutils import Matrix, Vector

S = os.path.dirname(os.path.abspath(__file__))
def save_map(p, data):
    t = f"{p}.{os.getpid()}"; open(t, "wb").write(data); os.replace(t, p)
PLAN = os.path.dirname(os.path.abspath(__file__)) + "/plan"
W, SAMPLES, OUT = int(sys.argv[-3]), int(sys.argv[-2]), sys.argv[-1]
rnd = random.Random(7)
d = json.load(open(f"{S}/scene.json"))
bpy.ops.wm.read_factory_settings(use_empty=True)
sc = bpy.context.scene
C = Matrix(((1, 0, 0, 0), (0, 0, -1, 0), (0, 1, 0, 0), (0, 0, 0, 1)))
M4 = lambda a: Matrix([a[i::4] for i in range(4)])
G = -4.3


many = bpy.data.collections.new("many")  # linked to the scene once, at the end
count = [0]


def link(o):
    many.objects.link(o)
    return o


def uid(kind):
    count[0] += 1
    return f"z{count[0]:07d}"


# ---- Images ----
imgs = {}
def image(key):
    if key not in imgs:
        p = f"{S}/map-{key}.png"
        save_map(p, base64.b64decode(d["maps"][key]["url"].split(",")[1]))
        imgs[key] = bpy.data.images.load(p)
    return imgs[key]


# ---- Materials ----
def mat(name, color, rough=0.7, metal=0.0, noise=0.0, scale=8.0, bump=0.0, stretch=(1, 1, 1), img=None, alpha=False, trans=0.0):
    m = bpy.data.materials.new(name); m.use_nodes = True
    nt = m.node_tree; N = nt.nodes.new; L = nt.links.new
    b = next(n for n in nt.nodes if n.type == "BSDF_PRINCIPLED")
    b.inputs["Roughness"].default_value = rough; b.inputs["Metallic"].default_value = metal
    b.inputs["Base Color"].default_value = (*color, 1)
    if trans:
        b.inputs["Transmission Weight"].default_value = trans; b.inputs["IOR"].default_value = 1.05
    tc = N("ShaderNodeTexCoord"); mp = N("ShaderNodeMapping"); mp.inputs["Scale"].default_value = stretch
    geo = N("ShaderNodeNewGeometry"); L(geo.outputs["Position"], mp.inputs["Vector"])
    if img:
        t = N("ShaderNodeTexImage"); t.image = img
        L(t.outputs["Color"], b.inputs["Base Color"])
        if alpha: L(t.outputs["Alpha"], b.inputs["Alpha"])
    if noise or bump:
        n = N("ShaderNodeTexNoise"); n.inputs["Scale"].default_value = scale; n.inputs["Detail"].default_value = 9
        n.inputs["Roughness"].default_value = 0.68; L(mp.outputs["Vector"], n.inputs["Vector"])
        if noise and not img:
            rmp = N("ShaderNodeValToRGB"); e = rmp.color_ramp.elements
            e[0].position, e[1].position = 0.32, 0.72
            e[0].color = (*[c * (1 - noise) for c in color], 1); e[1].color = (*[min(1, c * (1 + noise * 0.6)) for c in color], 1)
            L(n.outputs["Fac"], rmp.inputs["Fac"]); L(rmp.outputs["Color"], b.inputs["Base Color"])
        if bump:
            bm = N("ShaderNodeBump"); bm.inputs["Distance"].default_value = bump; bm.inputs["Strength"].default_value = 0.8
            L(n.outputs["Fac"], bm.inputs["Height"]); L(bm.outputs["Normal"], b.inputs["Normal"])
    return m


mats = {}
def material_for(line, md, icol=None):
    col = (md["u"] or {}).get("uColor") or md["color"] or [0.5, 0.5, 0.5]
    if icol: col = icol
    col = tuple(round(c, 3) for c in col[:3])
    if 553 <= line < 563: col = (0.11, 0.15, 0.22)
    key = (line // 1, col, md["map"])
    if key in mats: return mats[key]
    img = image(md["map"]) if md["map"] else None
    k = dict(rough=0.65, noise=0.25, scale=14, bump=0.004)
    if 563 <= line < 596 or 606 <= line < 611:  # vinyl fence
        col, k = (0.72, 0.72, 0.69), dict(rough=0.32, noise=0.10, scale=1.4, bump=0.0015)
    elif 596 <= line < 606:  # weathered cedar
        col, k = (0.32, 0.25, 0.18), dict(rough=0.82, noise=0.55, scale=6, bump=0.008, stretch=(5, 5, 0.35))
    elif 611 <= line < 640:  # edging stones
        k = dict(rough=0.9, noise=0.35, scale=30, bump=0.01)
    elif 690 <= line < 776:  # painted deck
        col, k = (0.075, 0.028, 0.026), dict(rough=0.5, noise=0.35, scale=7, bump=0.003, stretch=(6, 0.5, 6))
    elif 900 <= line < 933:  # retaining blocks
        k = dict(rough=0.93, noise=0.45, scale=17, bump=0.022)
    elif 933 <= line < 977:  # moss, dirt
        k = dict(rough=1.0, noise=0.5, scale=45, bump=0.02)
    elif 1093 <= line < 1098 or 1108 <= line < 1113:  # aluminum frame
        col, k = (0.55, 0.57, 0.58), dict(rough=0.38, metal=0.9, noise=0.1, scale=20)
    elif 1098 <= line < 1108:  # polycarbonate
        col, k = (0.84, 0.89, 0.89), dict(rough=0.22, trans=0.45, noise=0.0, bump=0.002, scale=3)
    if img:
        k.update(alpha=True, noise=0.0, bump=0.0)
    mats[key] = mat(f"m{line}", col, img=img, **k)
    if 1098 <= line < 1108:
        nt = mats[key].node_tree
        b = next(n for n in nt.nodes if n.type == "BSDF_PRINCIPLED"); o = next(n for n in nt.nodes if n.type == "OUTPUT_MATERIAL")
        tr = nt.nodes.new("ShaderNodeBsdfTransparent"); tr.inputs["Color"].default_value = (0.86, 0.91, 0.9, 1)
        mx = nt.nodes.new("ShaderNodeMixShader"); mx.inputs["Fac"].default_value = 0.46
        # milky under a low sun from behind: the panel passes some of that light on, scattered
        tl = nt.nodes.new("ShaderNodeBsdfTranslucent"); tl.inputs["Color"].default_value = (0.85, 0.9, 0.92, 1)
        m2 = nt.nodes.new("ShaderNodeMixShader"); m2.inputs["Fac"].default_value = 0.55
        nt.links.new(b.outputs[0], m2.inputs[1]); nt.links.new(tl.outputs[0], m2.inputs[2])
        nt.links.new(tr.outputs[0], mx.inputs[1]); nt.links.new(m2.outputs[0], mx.inputs[2]); nt.links.new(mx.outputs[0], o.inputs["Surface"])
    return mats[key]


A = f"{PLAN}/polyhaven/still"


def pbr(nt, tid, size, gain=(1, 1, 1)):
    """World-projected scanned color, roughness and normal. Returns (color, rough, normal) sockets."""
    N = nt.nodes.new; L = nt.links.new
    geo = N("ShaderNodeNewGeometry"); mp = N("ShaderNodeMapping"); mp.inputs["Scale"].default_value = (1 / size,) * 3
    mp.inputs["Rotation"].default_value = (0, 0, 0.35)
    L(geo.outputs["Position"], mp.inputs["Vector"])
    def tex(kind, data):
        t = N("ShaderNodeTexImage"); t.image = bpy.data.images.load(f"{A}/{tid}/{tid}_{kind}.jpg", check_existing=True)
        if data: t.image.colorspace_settings.name = "Non-Color"
        L(mp.outputs["Vector"], t.inputs["Vector"]); return t.outputs["Color"]
    m = N("ShaderNodeVectorMath"); m.operation = "MULTIPLY"; L(tex("Diffuse", False), m.inputs[0]); m.inputs[1].default_value = gain
    # relief from the photo itself; works on any projection
    bm = N("ShaderNodeBump"); bm.inputs["Distance"].default_value = 0.02
    bw = N("ShaderNodeRGBToBW"); L(tex("Diffuse", False), bw.inputs[0]); L(bw.outputs[0], bm.inputs["Height"])
    return m.outputs[0], tex("Rough", True), bm.outputs["Normal"]


def scanned(name, tid, size, gain=(1, 1, 1)):
    m = bpy.data.materials.new(name); m.use_nodes = True; nt = m.node_tree
    b = next(n for n in nt.nodes if n.type == "BSDF_PRINCIPLED")
    c, r, n = pbr(nt, tid, size, gain)
    nt.links.new(c, b.inputs["Base Color"]); nt.links.new(r, b.inputs["Roughness"]); nt.links.new(n, b.inputs["Normal"])
    return m


def park():
    m = scanned("park", "sparse_grass", 3.5, (0.55, 0.68, 0.32)); nt = m.node_tree; N = nt.nodes.new; L = nt.links.new
    b = next(n for n in nt.nodes if n.type == "BSDF_PRINCIPLED"); grass = b.inputs["Base Color"].links[0].from_socket
    dry = pbr(nt, "forest_leaves_03", 2.5, (1.0, 0.75, 0.55))[0]
    g = N("ShaderNodeNewGeometry"); n = N("ShaderNodeTexNoise"); n.inputs["Scale"].default_value = 0.11; n.inputs["Detail"].default_value = 7; L(g.outputs["Position"], n.inputs["Vector"])
    r = N("ShaderNodeMapRange"); r.inputs["From Min"].default_value = 0.46; r.inputs["From Max"].default_value = 0.6; L(n.outputs["Fac"], r.inputs["Value"])
    x = N("ShaderNodeMix"); x.data_type = "RGBA"; ins = [i for i in x.inputs if i.type == "RGBA"][-2:]
    L(r.outputs[0], x.inputs[0]); L(grass, ins[0]); L(dry, ins[1])
    L(next(o for o in x.outputs if o.type == "RGBA"), b.inputs["Base Color"])
    b.inputs["Specular IOR Level"].default_value = 0.0
    for l_ in list(b.inputs["Roughness"].links): nt.links.remove(l_)
    b.inputs["Roughness"].default_value = 1.0
    out_ = next(o for o in x.outputs if o.type == "RGBA"); dim = N("ShaderNodeVectorMath"); dim.operation = "MULTIPLY"
    L(out_, dim.inputs[0]); dim.inputs[1].default_value = (0.62, 0.66, 0.6); L(dim.outputs[0], b.inputs["Base Color"])
    return m


# ---- Exported meshes ----
def make_mesh(name, g, vcol=False):
    at = g["at"]; pos = np.array(at["position"]["d"]).reshape(-1, 3)
    idx = np.array(g["index"] if g["index"] else range(len(pos))).reshape(-1, 3)
    me = bpy.data.meshes.new(name); me.from_pydata(pos.tolist(), [], idx.tolist())
    if "uv" in at:
        uv = np.array(at["uv"]["d"]).reshape(-1, 2)[idx.ravel()]
        me.uv_layers.new().data.foreach_set("uv", uv.astype(np.float32).ravel())
    me.update()
    return me


def line_of(m):
    hits = [int(a.split(":")[1]) for a in m["at"] if a.startswith("world:") and a != "world:421"]
    return hits[-1] if hits else 0


bills = []
for i, m in enumerate(d["meshes"]):
    if not m["vis"] or not any(a.startswith("world") for a in m["at"]): continue
    g = d["geos"][m["geo"]]; ln = line_of(m)
    if "aBase" in g["at"]:
        bills.append((ln, m, g)); continue
    if ln in (471, 494) or 534 <= ln < 563 or "position" not in g["at"]: continue  # ground and grass are rebuilt below
    me = make_mesh(f"g{i}_{ln}", g)
    if 556 <= ln < 563:
        top = max(v.co.y for v in me.vertices)
        for v in me.vertices:
            if v.co.y > top * 0.2: v.co.y *= 0.55 + 0.25 * math.sin(v.co.x * 0.021 + v.co.z * 0.017) + 0.2 * rnd.random()
    base = M4(m["matrix"])
    if m["inst"]:
        n = len(m["inst"]) // 16
        for j in range(n):
            ic = m["icol"][j * 3:j * 3 + 3] if m["icol"] else None
            o = link(bpy.data.objects.new(f"o{i}_{j}", me))
            if not me.materials: me.materials.append(material_for(ln, m["mat"]))
            if ic:
                o.material_slots[0].link = "OBJECT"; o.material_slots[0].material = material_for(ln, m["mat"], [round(c * 14) / 14 for c in ic])
            o.matrix_world = C @ base @ M4(m["inst"][j * 16:j * 16 + 16])
    else:
        if 534 <= ln < 538:
            me.materials.append(mat("water", (0.012, 0.03, 0.035), rough=0.06, noise=0.0, bump=0.05, scale=1.6))
        else:
            me.materials.append(material_for(ln, m["mat"]))
        o = link(bpy.data.objects.new(f"o{i}_{ln}", me)); o.matrix_world = C @ base
        if 1199 <= ln < 1205: o.location.z += 0.36
        if 900 <= ln < 977 or 611 <= ln < 640:
            bv = o.modifiers.new("b", "BEVEL"); bv.width = 0.008; bv.segments = 2

# ---- Ground, shaped and colored by the scene's own painted ground ----
gimg = bpy.data.images.load(f"{S}/ground.png")
gw, gh = gimg.size
px = np.empty(gw * gh * 4, np.float32); gimg.pixels.foreach_get(px); px = px.reshape(gh, gw, 4)[:, :, :3]
X0, X1, Z0, Z1 = -34, -2, -22, 22


def sample(x, z):
    u = (x - X0) / (X1 - X0); v = (Z1 - z) / (Z1 - Z0)
    if not (0 <= u < 1 and 0 <= v < 1): return None
    return px[int(v * gh), int(u * gw)]


def kind(c):
    r, g, b = c
    if g > r * 1.35 and g > b * 1.2: return "lawn"
    if r > g * 1.5: return "mulch"
    if r > b * 1.25 and g > b * 1.1 and r < 0.2: return "soil"
    return "paved"


def plane(name, x0, x1, z0, z1, y, material):
    me = bpy.data.meshes.new(name)
    me.from_pydata([(x0, -z0, y), (x1, -z0, y), (x1, -z1, y), (x0, -z1, y)], [], [(0, 3, 2, 1)])
    uv = me.uv_layers.new()
    for li, loop in enumerate(me.loops):
        co = me.vertices[loop.vertex_index].co
        uv.data[li].uv = ((co.x - X0) / (X1 - X0), (Z1 + co.y) / (Z1 - Z0))
    me.materials.append(material)
    return link(bpy.data.objects.new(name, me))


gm = bpy.data.materials.new("ground"); gm.use_nodes = True
nt = gm.node_tree; N = nt.nodes.new; L = nt.links.new
b = next(n for n in nt.nodes if n.type == "BSDF_PRINCIPLED"); b.inputs["Roughness"].default_value = 0.88
t = N("ShaderNodeTexImage"); t.image = gimg
gain = N("ShaderNodeGamma"); gain.inputs["Gamma"].default_value = 0.62; L(t.outputs["Color"], gain.inputs["Color"])
pos = N("ShaderNodeNewGeometry")
fine = N("ShaderNodeTexNoise"); fine.inputs["Scale"].default_value = 38; fine.inputs["Detail"].default_value = 8; L(pos.outputs["Position"], fine.inputs["Vector"])
broad = N("ShaderNodeTexNoise"); broad.inputs["Scale"].default_value = 0.9; broad.inputs["Detail"].default_value = 6; L(pos.outputs["Position"], broad.inputs["Vector"])
mul = N("ShaderNodeVectorMath"); mul.operation = "SCALE"
rng = N("ShaderNodeMapRange"); rng.inputs["From Min"].default_value = 0.3; rng.inputs["From Max"].default_value = 0.7; rng.inputs["To Min"].default_value = 0.65; rng.inputs["To Max"].default_value = 1.3
add = N("ShaderNodeMath"); add.operation = "MULTIPLY_ADD"; add.inputs[1].default_value = 0.5
L(fine.outputs["Fac"], add.inputs[0]); half = N("ShaderNodeMath"); half.operation = "MULTIPLY"; half.inputs[1].default_value = 0.5; L(broad.outputs["Fac"], half.inputs[0]); L(half.outputs[0], add.inputs[2])
L(add.outputs[0], rng.inputs["Value"]); L(gain.outputs["Color"], mul.inputs[0]); L(rng.outputs["Result"], mul.inputs["Scale"]); L(mul.outputs[0], b.inputs["Base Color"])
bm = N("ShaderNodeBump"); bm.inputs["Distance"].default_value = 0.012; L(fine.outputs["Fac"], bm.inputs["Height"]); L(bm.outputs["Normal"], b.inputs["Normal"])
mask = np.zeros((gh, gw, 4), np.float32); mask[..., 3] = 1
r_, g_, b_ = px[..., 0], px[..., 1], px[..., 2]
lawn_ = (g_ > r_ * 1.35) & (g_ > b_ * 1.2); mulch_ = ~lawn_ & (r_ > g_ * 1.5)
soil_ = ~lawn_ & ~mulch_ & (r_ > b_ * 1.25) & (g_ > b_ * 1.1) & (r_ < 0.2)
mask[..., 0] = ~(lawn_ | mulch_ | soil_); mask[..., 1] = lawn_; mask[..., 2] = mulch_ | soil_
mimg = bpy.data.images.new("mask", gw, gh, alpha=True, float_buffer=True); mimg.colorspace_settings.name = "Non-Color"; mimg.pixels.foreach_set(mask.ravel())
mt = N("ShaderNodeTexImage"); mt.image = mimg
ms = N("ShaderNodeSeparateColor"); L(mt.outputs["Color"], ms.inputs[0])
colour, rough_, normal_ = mul.outputs[0], None, bm.outputs["Normal"]
rough_ = N("ShaderNodeValue").outputs[0]; rough_.default_value = 0.9
for ch, tid, size, gain in ((0, "cracked_concrete", 4.6, (0.66, 0.7, 0.76)), (1, "sparse_grass", 2.0, (0.7, 0.75, 0.45)), (2, "forest_leaves_03", 1.6, (0.8, 0.65, 0.55))):
    c_, r2, n2 = pbr(nt, tid, size, gain)
    for kind_, a_, b2 in (("RGBA", colour, c_), ("RGBA", normal_, n2), ("RGBA", rough_, r2)):
        x_ = N("ShaderNodeMix"); x_.data_type = "VECTOR" if a_ is normal_ else "RGBA" if a_ is colour else "FLOAT"
        L(ms.outputs[ch], x_.inputs[0])
        if ch == 0 and a_ is colour:
            soft = N("ShaderNodeMix"); soft.data_type = "RGBA"; soft.inputs[0].default_value = 0.6
            si = [i for i in soft.inputs if i.type == "RGBA"][-2:]; L(mul.outputs[0], si[0]); L(b2, si[1])
            b2 = next(o for o in soft.outputs if o.type == "RGBA")
        ins = [i for i in x_.inputs if i.type == x_.data_type.replace("FLOAT", "VALUE")][-2:]
        L(a_, ins[0]); L(b2, ins[1])
        out_ = next(o for o in x_.outputs if o.type == x_.data_type.replace("FLOAT", "VALUE"))
        if a_ is colour: colour = out_
        elif a_ is normal_: normal_ = out_
        else: rough_ = out_
L(colour, b.inputs["Base Color"]); L(normal_, b.inputs["Normal"]); L(rough_, b.inputs["Roughness"])
plane("ground", X0, X1, Z0, Z1, G, gm)
plane("farbank", -1500, 0, -1500, 1500, G - 0.5, mat("farland", (0.06, 0.07, 0.03), rough=1.0))
plane("under", -124, 12, -80, 80, G - 0.03, park())

walk = scanned("walk", "cracked_concrete", 1.8, (1.0, 0.98, 0.94))
tar = scanned("tar", "asphalt_04", 3.0, (0.55, 0.55, 0.57))
paint = mat("yellow", (0.62, 0.4, 0.03), rough=0.5, noise=0.25, scale=30)
white = mat("white", (0.62, 0.62, 0.6), rough=0.5, noise=0.2, scale=30)
zz = -90.0
while zz < 90:
    for a_, b_ in ((-27.6, -25.82), (-36.6, -34.82)):
        plane("walk", a_, b_, zz, zz + 1.485, G + 0.09, walk)
    zz += 1.5
plane("road", -34.8, -27.6, -90, 90, G + 0.03, tar)
for xx, m_ in ((-31.32, paint), (-31.08, paint), (-27.9, white), (-34.5, white)):
    plane("line", xx - 0.06, xx + 0.06, -90, 90, G + 0.036, m_)
for xx in (-27.62, -34.78):
    plane("curb", xx - 0.09, xx + 0.09, -90, 90, G + 0.13, walk)

def flat(name, pts, faces, y, material):
    me = bpy.data.meshes.new(name); me.from_pydata([(x, -z, y) for x, z in pts], [], faces); me.materials.append(material)
    me.update()
    return link(bpy.data.objects.new(name, me))


NP = 720
def ang(i): return 2 * math.pi * i / NP
def shp(a): return 1 + 0.16 * math.sin(2 * a + 0.7) + 0.09 * math.sin(3 * a + 2.1) + 0.05 * math.sin(5 * a + 0.3)
def out_(a, m): r = shp(a) + m / 470; return (-514 + 380 * r * math.cos(a), 3 + 560 * r * math.sin(a))
def ring(name, m0, m1, y, material):
    pts = [out_(ang(i), m0) for i in range(NP)] + [out_(ang(i), m1) for i in range(NP)]
    faces = [(i, (i + 1) % NP, (i + 1) % NP + NP, i + NP) for i in range(NP)]
    flat(name, pts, faces, y, material)
flat("pond", [out_(ang(i), 0) for i in range(NP)], [tuple(range(NP - 1, -1, -1))], G + 0.0, mat("water", (0.02, 0.045, 0.06), rough=0.05, bump=0.05, scale=0.45))
ring("bank", 0.9, 9.0, G - 0.01, scanned("bankgrass", "sparse_grass", 3.0, (0.5, 0.66, 0.3)))
ring("stone", 0.0, 0.9, G + 0.12, scanned("rimstone", "cracked_concrete", 1.3, (0.55, 0.52, 0.46)))
ring("gravel", 2.2, 4.2, G + 0.015, scanned("gravel", "asphalt_04", 1.5, (2.6, 2.35, 1.95)))

rocks_ = []
for k_, c_ in enumerate(((0.2, 0.18, 0.15), (0.11, 0.1, 0.09), (0.26, 0.23, 0.18))):
    V_ = [((x_ + rnd.uniform(-.25, .25)), (y_ + rnd.uniform(-.25, .25)), (z_ + rnd.uniform(-.2, .2))) for x_ in (-.5, .5) for y_ in (-.5, .5) for z_ in (0, .6)]
    me_ = bpy.data.meshes.new(f"rock{k_}"); me_.from_pydata(V_, [], [(0, 1, 3, 2), (4, 6, 7, 5), (0, 4, 5, 1), (2, 3, 7, 6), (0, 2, 6, 4), (1, 5, 7, 3)])
    me_.materials.append(mat(f"rock{k_}", c_, rough=0.95, noise=0.6, scale=5, bump=0.08)); rocks_.append(me_)
for j_ in range(1500):
    a_ = rnd.uniform(-0.45, 0.45); x_, z_ = out_(a_, rnd.uniform(-0.25, 1.1))
    o_ = link(bpy.data.objects.new(f"z9rock{j_}", rnd.choice(rocks_))); o_.location = (x_, -z_, G - 0.02)
    s_ = rnd.uniform(0.25, 0.95); o_.scale = (s_, s_ * rnd.uniform(0.6, 1.5), s_ * rnd.uniform(0.4, 0.9)); o_.rotation_euler = (rnd.uniform(-.2, .2), rnd.uniform(-.2, .2), rnd.uniform(0, 6.283))

# ---- Grass, mulch chips, and fallen leaves as real geometry ----
def proto(name, verts, faces, material):
    me = bpy.data.meshes.new(name); me.from_pydata(verts, [], faces); me.materials.append(material)
    return me


def leafmat(name, color, rough=0.55, through=0.35):
    m = mat(name, color, rough=rough, noise=0.0)
    b = next(n for n in m.node_tree.nodes if n.type == "BSDF_PRINCIPLED")
    tr = m.node_tree.nodes.new("ShaderNodeBsdfTranslucent"); tr.inputs["Color"].default_value = (*[min(1, c * 2.2) for c in color], 1)
    mx = m.node_tree.nodes.new("ShaderNodeMixShader"); mx.inputs["Fac"].default_value = through
    out = next(n for n in m.node_tree.nodes if n.type == "OUTPUT_MATERIAL")
    m.node_tree.links.new(b.outputs[0], mx.inputs[1]); m.node_tree.links.new(tr.outputs[0], mx.inputs[2]); m.node_tree.links.new(mx.outputs[0], out.inputs["Surface"])
    return m


def tuft(name, color):
    V, F = [], []
    for _ in range(22):
        a = rnd.random() * 6.283; r = rnd.random() * 0.045; x, y = math.cos(a) * r, math.sin(a) * r
        h = rnd.uniform(0.035, 0.085); w = rnd.uniform(0.0022, 0.004); lean = rnd.uniform(0.1, 0.75); t = rnd.random() * 6.283
        dx, dy = math.cos(t), math.sin(t); n = len(V)
        for k, (f, ww) in enumerate(((0, 1), (0.55, 0.8), (1.0, 0.08))):
            off = lean * h * f * f
            cx, cy, cz = x + dx * off, y + dy * off, h * f * (1 - 0.25 * lean * f)
            V += [(cx - dy * w * ww, cy + dx * w * ww, cz), (cx + dy * w * ww, cy - dx * w * ww, cz)]
        F += [(n, n + 1, n + 3, n + 2), (n + 2, n + 3, n + 5, n + 4)]
    return proto(name, V, F, leafmat(name, color))


tufts = [tuft(f"tuft{i}", c) for i, c in enumerate(((0.1, 0.17, 0.028), (0.14, 0.22, 0.04), (0.22, 0.26, 0.05), (0.075, 0.125, 0.024), (0.3, 0.24, 0.08)))]
leafv = [(0, -0.045, 0.004), (0.022, -0.012, 0.012), (0.04, 0.012, 0.006), (0.012, 0.016, 0.003), (0, 0.048, 0.016), (-0.014, 0.016, 0.002), (-0.04, 0.01, 0.014), (-0.02, -0.014, 0.008)]
leaves = [proto(f"leaf{i}", leafv, [tuple(range(8))], leafmat(f"leaf{i}", c, 0.6, 0.2)) for i, c in enumerate(((0.3, 0.055, 0.012), (0.45, 0.17, 0.015), (0.5, 0.32, 0.04), (0.17, 0.08, 0.025), (0.1, 0.045, 0.018)))]
chipv = [(-0.03, -0.012, 0), (0.028, -0.016, 0), (0.033, 0.01, 0), (-0.022, 0.015, 0), (-0.025, -0.01, 0.012), (0.024, -0.012, 0.01), (0.027, 0.008, 0.014), (-0.02, 0.012, 0.01)]
chipf = [(0, 3, 2, 1), (4, 5, 6, 7), (0, 1, 5, 4), (1, 2, 6, 5), (2, 3, 7, 6), (3, 0, 4, 7)]
chips = [proto(f"chip{i}", chipv, chipf, mat(f"chip{i}", c, rough=0.85, noise=0.3, scale=60)) for i, c in enumerate(((0.13, 0.028, 0.012), (0.075, 0.02, 0.01), (0.19, 0.055, 0.02)))]


def shape(a):
    return 1 + 0.16 * math.sin(2 * a + 0.7) + 0.09 * math.sin(3 * a + 2.1) + 0.05 * math.sin(5 * a + 0.3)


def pond_edge(x, z):  # meters outside the water's edge
    qx, qz = (x + 514) / 380, (z - 3) / 560
    return (math.hypot(qx, qz) - shape(math.atan2(qz, qx))) * 470


def rim(a, out):  # a point `out` meters outside the edge at angle a
    r = shape(a) + out / 470
    return (-514 + 380 * r * math.cos(a), 3 + 560 * r * math.sin(a))


def put(me, x, z, y, s, tilt=0.0, sz=None):
    if pond_edge(x, z) < 4.5: return
    o = link(bpy.data.objects.new(uid("s"), me))
    o.location = (x, -z, y); o.rotation_euler = (rnd.uniform(-tilt, tilt), rnd.uniform(-tilt, tilt), rnd.uniform(0, 6.283)); o.scale = (s, s, sz or s)


def scatter(x0, x1, z0, z1, step, fn):
    x = x0
    while x < x1:
        z = z0
        while z < z1:
            px_, pz = x + rnd.uniform(-0.5, 0.5) * step, z + rnd.uniform(-0.5, 0.5) * step
            c = sample(px_, pz)
            if c is not None: fn(px_, pz, kind(c))
            z += step
        x += step


def turf(x, z, k):
    if x < -25.6: return
    if k == "lawn":
        v = 2.6 * noise.noise((x * 0.9, z * 0.9, 0.0)) + 1.4 * noise.noise((x * 2.7, z * 2.7, 3.0)) + rnd.uniform(-0.4, 0.4)
        i = 4 if rnd.random() < 0.03 else (2 if v > 0.9 else 3 if v < -0.9 else rnd.choice((0, 0, 1)))
        put(tufts[i], x, z, G, rnd.uniform(0.75, 1.25), 0.12)
        if rnd.random() < 0.035 + 0.12 * max(0, noise.noise((x * 0.5, z * 0.5, 9.0))): put(rnd.choice(leaves), x, z, G + 0.04, rnd.uniform(0.7, 1.15), 0.5)
    elif k == "mulch":
        for _ in range(3): put(rnd.choice(chips), x + rnd.uniform(-.04, .04), z + rnd.uniform(-.04, .04), G + rnd.random() * 0.02, rnd.uniform(0.6, 1.3), 0.5)
        if rnd.random() < 0.09: put(rnd.choice(leaves), x, z, G + 0.045, rnd.uniform(0.8, 1.2), 0.6)
    elif rnd.random() < 0.05:
        put(rnd.choice(chips), x, z, G + 0.004, rnd.uniform(0.12, 0.35), 0.3)
    elif rnd.random() < 0.022:
        put(rnd.choice(leaves), x, z, G + 0.05, rnd.uniform(0.7, 1.1), 0.25)


scatter(-19, -2.1, -10, 9, 0.065, turf)
scatter(-30, -19, -20, 17, 0.11, lambda x, z, k: k == "lawn" and x > -25.6 and put(rnd.choice(tufts[:4]), x, z, G, rnd.uniform(0.9, 1.3), 0.1))


# ---- Plants from pictures: sample the picture's opaque pixels and hang a small leaf at each, spread in depth ----
pix = {}
def pixels(key):
    if key not in pix:
        im = image(key); w, h = im.size
        a = np.empty(w * h * 4, np.float32); im.pixels.foreach_get(a); pix[key] = a.reshape(h, w, 4)
    return pix[key]


lmats = {}
def leaf_of(c):
    k = tuple(int(round(float(v) * 10)) for v in c)
    if k not in lmats:
        col = tuple(min(1.0, (v / 10) ** 2.2 * 1.5) for v in k)
        lmats[k] = proto(f"pl{len(lmats)}", [(0, -.55, 0), (.22, -.22, .09), (.2, .18, .11), (0, .62, -.04), (-.2, .18, .11), (-.22, -.22, .09), (0, -.1, 0), (0, .25, 0)], [(0, 1, 6), (1, 2, 7, 6), (2, 3, 7), (0, 6, 5), (5, 6, 7, 4), (4, 7, 3)], leafmat(f"pl{len(lmats)}", col, 0.55, 0.3))
    return lmats[k]


def hang(c, loc, size):
    o = link(bpy.data.objects.new(uid("l"), leaf_of(c))); o.location = loc; o.scale = (size,) * 3; o["leaf"] = 1
    o.rotation_euler = (rnd.uniform(-0.9, 0.9), rnd.uniform(-0.9, 0.9), rnd.uniform(0, 6.283))


def tint(c, pink, fu, fv):
    # The live scene's own recolors for each plant, worked in linear light
    k = np.power(c, 2.2)
    if pink == 1 and fv > 0.12 and rnd.random() < 0.65: k = np.array((0.95, 0.42, 0.66)) * (0.45 + 0.4 * rnd.random())
    elif pink == 2: k = k * (2.4, 1.6, 1.6) + (0.06, 0.0, 0.01)
    elif pink == 3:
        k = k * (0.6, 0.85, 0.55)
        if fv > 0.25 and rnd.random() < 0.015: k = np.array((0.75, 0.74, 0.68))
    elif pink == 4: k = np.array((0.97, 0.45, 0.62)) * 0.75 if c[0] - c[1] > 0.06 else k * (1.5, 2.0, 1.4)
    elif pink >= 5: k = k * (0.42, 0.55, 0.4)
    return np.power(np.clip(k, 0, 1), 1 / 2.2)


def raggy(lobes, p, x, dp, z, wd, h):
    # Push each leaf out or in by the clump it is nearest, so no crown is a smooth ball
    u, w_, v = x / max(wd / 2, 1e-3), dp / max(wd / 2, 1e-3), z / max(h, 1e-3)
    k = min(lobes, key=lambda l: (u - l[0]) ** 2 + (w_ - l[1]) ** 2 + 4 * (v - l[2]) ** 2)[3]
    j = 0.04 * wd
    return (p.x + dp * k + rnd.gauss(0, j), -p.z - x * k + rnd.gauss(0, j), p.y + z * (0.55 + 0.45 * k) + rnd.gauss(0, j))


def grow(key, cell, p, wd, h, pink=0, n=1500):
    n = int(n * max(1.0, wd * h * 0.8) * 1.9)
    a = pixels(key); H, W_, _ = a.shape; u0, v0, u1, v1 = cell; got = 0; tries = 0
    size = max(0.036, min(0.078, h * 0.05))
    lobes = [(rnd.uniform(-1, 1), rnd.uniform(-1, 1), rnd.uniform(0.2, 1.0), rnd.uniform(0.8, 1.35)) for _ in range(9)]
    while got < n and tries < n * 6:
        tries += 1; fu, fv = rnd.random(), rnd.random()
        c = a[min(H - 1, int((v0 + (v1 - v0) * fv) * H)), min(W_ - 1, int((u0 + (u1 - u0) * fu) * W_))]
        if c[3] < 0.6: continue
        got += 1
        x = (fu - 0.5) * wd; depth = math.sqrt(max(0.05, 1 - (2 * fu - 1) ** 2)) * wd * 0.5
        hang(tint(np.clip(c[:3] / max(c[3], 1e-3), 0, 1), pink, fu, fv), raggy(lobes, p, x, rnd.uniform(-depth, depth), fv * h, wd, h), size * rnd.uniform(0.7, 1.35))


def grow_card(o, key, n=9000):
    a = pixels(key); H, W_, _ = a.shape
    me = o.data; me.calc_loop_triangles()
    uvs = me.uv_layers[0].data
    tris = [([o.matrix_basis @ me.vertices[v].co for v in t.vertices], [uvs[l].uv.copy() for l in t.loops]) for t in me.loop_triangles]
    got = 0
    for _ in range(n * 6):
        if got >= n: break
        V, U = rnd.choice(tris); r1, r2 = math.sqrt(rnd.random()), rnd.random()
        w0, w1, w2 = 1 - r1, r1 * (1 - r2), r1 * r2
        uv = U[0] * w0 + U[1] * w1 + U[2] * w2
        c = a[int(uv.y % 1 * H) % H, int(uv.x % 1 * W_) % W_]
        if c[3] < 0.6: continue
        got += 1
        p = V[0] * w0 + V[1] * w1 + V[2] * w2
        hang(np.clip(c[:3] / max(c[3], 1e-3), 0, 1), p + Vector((rnd.uniform(-0.18, 0.18), rnd.uniform(-0.06, 0.06), 0)), rnd.uniform(0.035, 0.07))
    bpy.data.objects.remove(o)

# Rough turf and drifts of leaves across the park past the road
far = [tuft(f"far{i}", c) for i, c in enumerate(((0.07, 0.13, 0.015), (0.13, 0.17, 0.025), (0.2, 0.15, 0.04)))]
x = -36.8
while x > -53:
    z = -40.0
    while z < 34:
        put(rnd.choice(far), x + rnd.uniform(-.2, .2), z + rnd.uniform(-.2, .2), G - 0.03, rnd.uniform(1.6, 2.6), 0.15)
        if rnd.random() < 0.08: put(rnd.choice(leaves), x, z, G + 0.05, 2.2, 0.3)
        z += 0.3
    x -= 0.3

# ---- Trees: scanned 3D models where the flat cards stood ----
exec(open(os.path.dirname(os.path.abspath(__file__)) + "/autumn.py").read())


def load_tree(name, obj):
    with bpy.data.libraries.load(f"{PLAN}/polyhaven/{name}.blend") as (a, bb):
        bb.objects = [obj]
    o = bb.objects[0]
    for s in o.material_slots:
        if s.material and "leaves" in s.material.name.lower(): autumn(s.material)
    bpy.context.view_layer.update()
    co = [Vector(c) for c in o.bound_box]
    return o.data, min(c.z for c in co), max(c.z for c in co), [s.material for s in o.material_slots], o.modifiers


trees = [load_tree("tree_small_02", "tree_small_02_LOD1"), load_tree("jacaranda_tree", "jacaranda_tree_LOD1")]


def bill_rows(m, g):
    at = g["at"]; n = g["count"] if isinstance(g["count"], int) else len(at["aBase"]["d"]) // 3
    off = Vector(m["matrix"][12:15])
    for j in range(n):
        bx, by, bz = at["aBase"]["d"][j * 3:j * 3 + 3]
        yield Vector((bx, by, bz)) + off, at["aSize"]["d"][j * 2:j * 2 + 2], at["aCell"]["d"][j * 4:j * 4 + 4]


for ln, m, g in bills:
    if ln == 457:
        for j, (p, (wd, h), cell) in enumerate(bill_rows(m, g)):
            me, lo, hi, _, _m = trees[j % 2]
            o = link(bpy.data.objects.new("tree", me))
            s = h / (hi - lo)
            o.scale = (s, s, s); o.rotation_euler = (0, 0, rnd.random() * 6.283); o.location = (p.x, -p.z, p.y - lo * s)
    else:  # garden plants: each plant's picture grown into a volume of real leaves
        if not m["mat"]["map"]: continue
        flags = g["at"].get("aPink", {}).get("d")
        for j, (p, (wd, h), cell) in enumerate(bill_rows(m, g)):
            grow(m["mat"]["map"], cell, p, wd, h, int(flags[j]) if flags else 0)

# The long garden row along the back fence is one flat picture in the live scene: grow it the same way
for i, m in enumerate(d["meshes"]):
    if m["vis"] and line_of(m) == 900 and m["mat"]["map"]:
        bpy.context.view_layer.update()
        o = many.objects.get(f"o{i}_900")
        if o: pass  # the rendered sunflower and trellis card already reads true at this distance
# A wooded far shore: hundreds of small trees in an irregular line past the water
shore = [leafmat(f"shore{i}", tuple(v * 0.45 for v in c), 0.95, 0.0) for i, c in enumerate(((0.06, 0.08, 0.03), (0.22, 0.09, 0.02), (0.28, 0.17, 0.03), (0.1, 0.05, 0.025)))]
def blob(name, m):
    V, F = [], []
    for _ in range(700):
        c = Vector((max(-.6, min(.6, rnd.gauss(0, .27))), max(-.6, min(.6, rnd.gauss(0, .27))), max(0, min(.95, rnd.gauss(.45, .2))))); n = len(V)
        V += [tuple(c + Vector((rnd.uniform(-.13, .13), rnd.uniform(-.13, .13), rnd.uniform(-.13, .13)))) for _ in range(3)]
        F.append((n, n + 1, n + 2))
    return proto(name, V, F, m)


crowns = [blob(f"crown{i}", m) for i, m in enumerate(shore)]
for row, (off, n, sz) in enumerate(((12, 620, 14.0), (45, 460, 22.0), (100, 320, 34.0))):
    for j in range(n):
        a_ = 1.2 + 3.9 * (j + rnd.uniform(-.5, .5)) / n
        x_, z_ = rim(a_, off + rnd.uniform(-8, 8))
        k = max(0, min(3, int(2 + 3 * noise.noise((z_ * 0.05, row * 7.0, 0)) + rnd.uniform(-1, 1))))
        put(crowns[k], x_, z_, G, sz * (0.7 + 0.5 * abs(noise.noise((z_ * 0.03, row, 1.0))) + rnd.uniform(0, 0.35)))

# ---- Scanned grasses, weeds, shrubs and trees ----
def scans(tid, names):
    with bpy.data.libraries.load(f"{A}/{tid}/{tid}.blend") as (a, bb):
        bb.objects = [n for n in names if n in a.objects]
    assert bb.objects, tid
    return [o.data for o in bb.objects]


gs = scans("grass_medium_01", [f"grass_medium_01_{s_}_{c}_LOD2" for s_ in ("small", "mid") for c in "abc"])
gt = scans("grass_medium_01", [f"grass_medium_01_{s_}_{c}_LOD1" for s_ in ("tiny", "small") for c in "ab"])
g2 = scans("grass_medium_02", [f"grass_medium_02_{c}" for c in "abcde"])
wp = scans("weed_plant_02", [f"weed_plant_02_{c}_LOD1" for c in "abcde"])
dl = scans("dandelion_01", [f"dandelion_01_{c}_LOD1" for c in "bcde"])
s1 = scans("shrub_01", [f"shrub_01_{c}_LOD2" for c in "abcde"])
s2 = scans("shrub_02", [f"shrub_02_{c}_LOD1" for c in "abcd"])
s34 = scans("shrub_03", [f"shrub_03_{c}_LOD1" for c in "abcd"]) + scans("shrub_04", [f"shrub_04_{c}_LOD2" for c in "abcd"])
isl = scans("island_tree_02", ["island_tree_02_LOD1"])[0]


def untidy(x, z, k):
    if x < -25.6: return
    q = rnd.random()
    if k == "lawn":
        if q < 0.012: put(rnd.choice(gt), x, z, G, rnd.uniform(0.6, 1.1), 0.08)
        elif q < 0.016: put(rnd.choice(wp), x, z, G + 0.01, rnd.uniform(0.6, 1.0), 0.08)
        elif q < 0.0175: put(rnd.choice(dl), x, z, G + 0.01, rnd.uniform(0.6, 0.9), 0.08)
    elif k in ("mulch", "soil"):
        if q < 0.035: put(rnd.choice(s34), x, z, G, rnd.uniform(0.7, 1.5), 0.15)
        elif q < 0.06: put(rnd.choice(g2), x, z, G, rnd.uniform(0.6, 1.2), 0.12)
        elif q < 0.09: put(rnd.choice(wp), x, z, G + 0.01, rnd.uniform(0.7, 1.3), 0.2)
    elif q < 0.004: put(rnd.choice(wp + gt), x, z, G, rnd.uniform(0.3, 0.6), 0.1)


scatter(-25, -2.6, -10, 9, 0.09, untidy)
# Each garden plant gets real stems and clumps in and around it
for ln, m, g in bills:
    if ln == 457 or not m["mat"]["map"]: continue
    for p, (wd, h), cell in bill_rows(m, g):
        for _ in range(3):
            x, z = p.x + rnd.uniform(-0.6, 0.6) * wd, p.z + rnd.uniform(-0.6, 0.6) * wd
            put(rnd.choice(s34 + g2 + s1), x, z, p.y, rnd.uniform(0.7, 1.4) * max(0.7, min(1.5, h)), 0.2)
        if h > 0.6 and rnd.random() < 0.45:
            s_ = h * rnd.uniform(0.55, 0.8)
            put(rnd.choice(s2), p.x + rnd.uniform(-.2, .2), p.z + rnd.uniform(-.2, .2), p.y, min(s_, wd * 0.9), 0.05)
# The park past the road: clumped rough grass, weeds, bushes and a few trees
x = -37.0
while x > -122:
    step = 0.3 if x > -52 else 0.55 if x > -80 else 0.9
    z = -55.0
    while z < 45:
        px_, pz = x + rnd.uniform(-.4, .4) * step * 2, z + rnd.uniform(-.4, .4) * step * 2
        v = noise.noise((px_ * 0.12, pz * 0.12, 5.0))
        if v > -0.15 or rnd.random() < 0.25:
            put(rnd.choice(gs), px_, pz, G - 0.03, rnd.uniform(1.0, 1.7) * (1 + max(0, v)), 0.15)
        if rnd.random() < 0.02: put(rnd.choice(wp), px_, pz, G, rnd.uniform(1.2, 2.5), 0.1)
        z += step
    x -= step
for _ in range(90):
    x, z = rnd.uniform(-118, -42), rnd.uniform(-70, 60)
    for _j in range(rnd.randint(1, 4)):
        put(rnd.choice(s2), x + rnd.uniform(-1.5, 1.5), z + rnd.uniform(-1.5, 1.5), G - 0.05, rnd.uniform(0.5, 1.2), 0.05)
for x, z, s_ in ((-52, -16, 0.9), (-57, -11, 0.6), (-60, 14, 1.1), (-76, 2, 1.0), (-84, 22, 1.5), (-88, -18, 1.2), (-72, -38, 2.2), (-80, -30, 1.6), (-95, 6, 1.4), (-104, 16, 2.0), (-66, 34, 1.9), (-112, -8, 1.3), (-58, -52, 2.4), (-118, 40, 2.6), (-100, -46, 2.2)):
    put(isl, x, z, G - 0.1, s_)
for _ in range(420):
    x, z = rnd.uniform(-123, -108) if rnd.random() < 0.65 else rnd.uniform(-108, -55), rnd.uniform(-90, 80)
    if noise.noise((x * 0.09, z * 0.09, 11.0)) > -0.1:
        put(rnd.choice(s2), x, z, G - 0.15, rnd.uniform(0.35, 1.2), 0.08)
# The far shore: real tree shapes in front, a low wooded ridge behind
for j in range(260):
    x_, z_ = rim(1.2 + 3.9 * (j + rnd.uniform(-.4, .4)) / 260, 8 + rnd.uniform(-3, 6))
    put(isl, x_, z_, G - 0.3, rnd.uniform(2.5, 6.5) * (1 + noise.noise((z_ * 0.02, 0.0, 2.0))))
RV, RF = [], []
NX, NZ = 14, 260
for i in range(NX):
    x = -1000 - i * 22
    for j in range(NZ):
        z = -900 + 1800 * j / (NZ - 1)
        hgt = math.sin(math.pi * i / (NX - 1)) * max(4, 34 + 30 * noise.noise((z * 0.006, i * 0.13, 0.0)) + 8 * noise.noise((z * 0.05, i * 0.7, 3.0)))
        RV.append((x, -z, G - 0.2 + hgt + rnd.uniform(-0.8, 0.8) * (hgt > 2)))
for i in range(NX - 1):
    for j in range(NZ - 1):
        a_ = i * NZ + j; RF.append((a_, a_ + 1, a_ + NZ + 1, a_ + NZ))
link(bpy.data.objects.new("ridge", proto("ridge", RV, RF, mat("ridge", (0.042, 0.03, 0.012), rough=1.0, noise=0.75, scale=0.05, bump=0.6))))

# ---- Sky: a scanned one, turned so its sun matches the lamp ----
sun = Vector((-30.2, 11.3, -12.4)).normalized()
bsun = Vector((sun.x, -sun.z, sun.y))
w = bpy.data.worlds.new("w"); sc.world = w; w.use_nodes = True
nt = w.node_tree; N = nt.nodes.new; L = nt.links.new
bg = next(n for n in nt.nodes if n.type == "BACKGROUND")
hdr = bpy.data.images.load(f"{A}/kloofendal_48d_partly_cloudy_puresky_4k.hdr")
hw, hh = hdr.size
hp = np.empty(hw * hh * 4, np.float32); hdr.pixels.foreach_get(hp); lum = hp.reshape(hh, hw, 4)[:, :, :3].sum(2)
iy, ix = np.unravel_index(np.argmax(lum), lum.shape)
hdr_az = -((ix + 0.5) / hw - 0.5) * 2 * math.pi
def math_(op, a_, b_=None):
    n_ = N("ShaderNodeMath"); n_.operation = op
    for i_, v_ in enumerate((a_, b_)):
        if v_ is None: continue
        if isinstance(v_, (int, float)): n_.inputs[i_].default_value = v_
        else: L(v_, n_.inputs[i_])
    return n_.outputs[0]
# Turn the sky photo so its sun has the scene sun's bearing, and lower it to the same height (horizon stays put)
el_s, el_h = math.asin(bsun.z), math.asin((iy + 0.5) / hh * 2 - 1) if False else ((iy + 0.5) / hh - 0.5) * math.pi
tc = N("ShaderNodeTexCoord"); mp = N("ShaderNodeMapping"); L(tc.outputs["Generated"], mp.inputs["Vector"])
mp.inputs["Rotation"].default_value = (0, 0, hdr_az - math.atan2(bsun.y, bsun.x))
sp_ = N("ShaderNodeSeparateXYZ"); L(mp.outputs[0], sp_.inputs[0])
el = math_("ARCSINE", math_("MINIMUM", math_("MAXIMUM", sp_.outputs[2], -1.0), 1.0))
low = math_("MULTIPLY", el, el_h / el_s)
high = math_("ADD", el_h, math_("MULTIPLY", math_("SUBTRACT", el, el_s), (math.pi / 2 - el_h) / (math.pi / 2 - el_s)))
up = math_("GREATER_THAN", el, el_s)
new_el = math_("ADD", low, math_("MULTIPLY", up, math_("SUBTRACT", high, low)))
horiz = math_("MAXIMUM", math_("SQRT", math_("ADD", math_("MULTIPLY", sp_.outputs[0], sp_.outputs[0]), math_("MULTIPLY", sp_.outputs[1], sp_.outputs[1]))), 1e-5)
k_ = math_("DIVIDE", math_("COSINE", new_el), horiz)
cb = N("ShaderNodeCombineXYZ"); L(math_("MULTIPLY", sp_.outputs[0], k_), cb.inputs[0]); L(math_("MULTIPLY", sp_.outputs[1], k_), cb.inputs[1]); L(math_("SINE", new_el), cb.inputs[2])
env = N("ShaderNodeTexEnvironment"); env.image = hdr; L(cb.outputs[0], env.inputs["Vector"])
cap = N("ShaderNodeVectorMath"); cap.operation = "MINIMUM"; L(env.outputs[0], cap.inputs[0]); cap.inputs[1].default_value = (4, 4, 4)
# the sun itself, drawn exactly where the light comes from
dt = N("ShaderNodeVectorMath"); dt.operation = "DOT_PRODUCT"; L(tc.outputs["Generated"], dt.inputs[0]); dt.inputs[1].default_value = bsun
d0 = math_("MAXIMUM", dt.outputs["Value"], 0.0)
seen_ = N("ShaderNodeLightPath").outputs["Is Camera Ray"]
glow = math_("MULTIPLY", math_("ADD", math_("MULTIPLY", math_("POWER", d0, 6000.0), 300.0), math_("MULTIPLY", math_("POWER", d0, 500.0), 3.0)), seen_)
col_ = N("ShaderNodeVectorMath"); col_.operation = "SCALE"; col_.inputs[0].default_value = (1.0, 0.86, 0.62); L(glow, col_.inputs["Scale"]); glow_node = glow.node
tot = N("ShaderNodeVectorMath"); tot.operation = "ADD"; L(cap.outputs[0], tot.inputs[0]); L(col_.outputs[0], tot.inputs[1])
L(tot.outputs[0], bg.inputs["Color"]); bg.inputs["Strength"].default_value = 0.85
sl = bpy.data.lights.new("sun", "SUN"); sl.energy = 6.0; sl.color = (1.0, 0.78, 0.52); sl.angle = math.radians(0.53)
so = link(bpy.data.objects.new("sun", sl)); so.rotation_euler = bsun.to_track_quat("Z", "Y").to_euler()

if True:
    frame_ = mat("sashframe", (0.62, 0.64, 0.62), rough=0.35, noise=0.08, scale=4)
    glass_ = mat("pane", (0.9, 0.94, 0.96), rough=0.02)
    nt_ = glass_.node_tree; out_ = next(n for n in nt_.nodes if n.type == "OUTPUT_MATERIAL")
    tr_ = nt_.nodes.new("ShaderNodeBsdfTransparent"); tr_.inputs["Color"].default_value = (0.96, 0.98, 0.98, 1)
    nt_.links.new(tr_.outputs[0], out_.inputs["Surface"])
    brass_ = mat("latch", (0.2, 0.11, 0.035), rough=0.35, metal=0.8)
    wall_ = mat("room", (0.11, 0.12, 0.11), rough=0.8, noise=0.15, scale=3, bump=0.002)
    for i in (501, 502, 503, 504, 505, 506):
        m = d["meshes"][i]; me = make_mesh(f"w{i}", d["geos"][m["geo"]])
        me.materials.append(glass_ if i in (502, 505) else brass_ if i in (503, 506) else frame_)
        o = link(bpy.data.objects.new(f"w{i}", me)); o.matrix_world = C @ M4(m["matrix"])
        if os.environ.get("ANIM") and i in (504, 505, 506): o.location.z += 0.22; o["sash"] = o.location.z
    def slab(z0, z1, y0, y1):
        x0, x1 = -2.06, -1.94
        V = [(x, -z, y) for x in (x0, x1) for z in (z0, z1) for y in (y0, y1)]
        F = [(0, 1, 3, 2), (4, 6, 7, 5), (0, 4, 5, 1), (2, 3, 7, 6), (0, 2, 6, 4), (1, 5, 7, 3)]
        link(bpy.data.objects.new("wall", proto("wall", V, F, wall_)))
    slab(-9, -0.03, -0.2, 9); slab(1.23, 10, -0.2, 9); slab(-0.03, 1.23, -0.2, 0.77); slab(-0.03, 1.23, 2.2, 9)
    floor_ = mat("floor", (0.11, 0.06, 0.03), rough=0.45, noise=0.5, scale=3, bump=0.002, stretch=(1, 6, 1))
    link(bpy.data.objects.new("floor", proto("floor", [(-1.94, -6, 0), (3, -6, 0), (3, 6, 0), (-1.94, 6, 0)], [(0, 1, 2, 3)], floor_)))

# ---- The Camaro on the sill, from the scene's own model, at the scene's own place, turn and size (not running) ----
before_ = set(bpy.data.objects)
bpy.ops.import_scene.gltf(filepath=f"{S}/site/src/app/public/media/white-rabbit/car.glb")
car_ = [o for o in bpy.data.objects if o not in before_]
at_ = Matrix.Translation((-1.872, 1.45 - 1.3 / 2 + 0.028, 0.9)) @ Matrix.Rotation(0.1, 4, "Y") @ Matrix.Scale(1.25, 4)
move_ = C @ at_ @ C.inverted()
# colors are the scene's (white-rabbit-car.js), turned from sRGB to linear
def hex_(h): return tuple((int(h[i:i + 2], 16) / 255) ** 2.2 for i in (0, 2, 4))
looks = {"paint": ("0D0E10", 0.28, 0.5, 1), "window": ("05070A", 0.03, 0, 1), "trim": ("060607", 0.25, 0, 0.6), "matte": ("0A0A0B", 0.8, 0, 0),
         "chrome": ("16171A", 0.28, 1, 0), "lens": ("DDE3EA", 0.05, 0, 0), "lamp": ("C8CED6", 0.15, 0.2, 0), "marker": ("060708", 0.05, 0, 1),
         "tail": ("5E0806", 0.2, 0, 0), "tire": ("0B0B0B", 0.88, 0, 0), "rim": ("08080A", 0.18, 0.4, 1), "rotor": ("55575B", 0.35, 0.85, 0), "caliper": ("C8150C", 0.35, 0, 0)}
made_ = {}
def car_mat(n):
    if n not in made_:
        col, rough, metal, coat = looks.get(n, looks["trim"])
        m = mat("car_" + n, hex_(col), rough=rough, metal=metal, noise=0.0)
        b = next(x for x in m.node_tree.nodes if x.type == "BSDF_PRINCIPLED")
        b.inputs["Coat Weight"].default_value = coat; b.inputs["Coat Roughness"].default_value = 0.03
        if n == "lens": b.inputs["Alpha"].default_value = 0.3
        made_[n] = m
    return made_[n]
for o in car_:
    if o.parent is None: o.matrix_world = move_ @ o.matrix_world
    if o.type == "MESH":
        for sl_ in o.material_slots:
            sl_.material = car_mat(sl_.material.name.split(".")[0])
bpy.context.view_layer.update()
pts_ = [o.matrix_world @ Vector(c) for o in car_ if o.type == "MESH" for c in o.bound_box]
print("CAR", len(car_), sorted(made_), [[round(min(p[i] for p in pts_), 3), round(max(p[i] for p in pts_), 3)] for i in range(3)], flush=True)

ROOMF = f"{S}/" + os.environ.get("ROOMF", "room.json")
if os.environ.get("MODE") == "window" or os.environ.get("ANIM"):
    R = json.load(open(ROOMF))
    for o in [o for o in many.objects if o.name.startswith(("w5", "wall", "floor"))]:
        bpy.data.objects.remove(o)  # the stand-in wall and frame give way to the real room
    rimg = {}
    def room_image(key):
        if key not in rimg:
            p = f"{S}/rmap-{key}.png"; save_map(p, base64.b64decode(R["maps"][key]["url"].split(",")[1])); rimg[key] = bpy.data.images.load(p)
        return rimg[key]
    rmats = {}
    def room_mat(md, vc):
        key = (tuple(md["color"] or (1, 1, 1)), md["map"], vc, md.get("roughness"), md.get("metal"), md["transparent"], md.get("opacity"))
        if key in rmats: return rmats[key]
        m = bpy.data.materials.new(f"room{len(rmats)}"); m.use_nodes = True; nt = m.node_tree; L = nt.links.new
        b = next(n for n in nt.nodes if n.type == "BSDF_PRINCIPLED"); out_ = next(n for n in nt.nodes if n.type == "OUTPUT_MATERIAL")
        col = list(md["color"] or (0.8, 0.8, 0.8))[:3]
        b.inputs["Base Color"].default_value = (*col, 1)
        b.inputs["Roughness"].default_value = md.get("roughness") if md.get("roughness") is not None else 0.85
        b.inputs["Metallic"].default_value = md.get("metal") or 0
        src = None
        if md["map"]:
            t = nt.nodes.new("ShaderNodeTexImage"); t.image = room_image(md["map"])
            mu = nt.nodes.new("ShaderNodeVectorMath"); mu.operation = "MULTIPLY"; L(t.outputs["Color"], mu.inputs[0]); mu.inputs[1].default_value = col; src = mu.outputs[0]
            if md.get("alphaTest"): L(t.outputs["Alpha"], b.inputs["Alpha"])
        if vc:
            at = nt.nodes.new("ShaderNodeAttribute"); at.attribute_name = "vc"
            mu = nt.nodes.new("ShaderNodeVectorMath"); mu.operation = "MULTIPLY"; L(at.outputs["Color"], mu.inputs[0])
            if src: L(src, mu.inputs[1])
            else: mu.inputs[1].default_value = col
            src = mu.outputs[0]
        if src: L(src, b.inputs["Base Color"])
        if md["transparent"] and (md.get("opacity", 1) < 0.6 and not md["map"]):
            tr = nt.nodes.new("ShaderNodeBsdfTransparent"); tr.inputs["Color"].default_value = (0.96, 0.98, 0.98, 1); L(tr.outputs[0], out_.inputs["Surface"])
        rmats[key] = m
        return m
    def finish(m, scale, dist, vary, rough=None, coat=0.0, tone=1.0):
        nt = m.node_tree; N = nt.nodes.new; L = nt.links.new
        b = next((n for n in nt.nodes if n.type == "BSDF_PRINCIPLED"), None)
        if b is None or m.get("finished"): return
        m["finished"] = True
        g = N("ShaderNodeNewGeometry")
        fine = N("ShaderNodeTexNoise"); fine.inputs["Scale"].default_value = scale; fine.inputs["Detail"].default_value = 6; L(g.outputs["Position"], fine.inputs["Vector"])
        broad = N("ShaderNodeTexNoise"); broad.inputs["Scale"].default_value = 1.3; broad.inputs["Detail"].default_value = 5; L(g.outputs["Position"], broad.inputs["Vector"])
        bm = N("ShaderNodeBump"); bm.inputs["Distance"].default_value = dist; bm.inputs["Strength"].default_value = 0.7; L(fine.outputs["Fac"], bm.inputs["Height"]); L(bm.outputs["Normal"], b.inputs["Normal"])
        r = N("ShaderNodeMapRange"); r.inputs["From Min"].default_value = 0.35; r.inputs["From Max"].default_value = 0.65; r.inputs["To Min"].default_value = tone * (1 - vary); r.inputs["To Max"].default_value = tone * (1 + vary * 0.4); L(broad.outputs["Fac"], r.inputs["Value"])
        mu = N("ShaderNodeVectorMath"); mu.operation = "SCALE"; base_ = b.inputs["Base Color"]
        if base_.links: L(base_.links[0].from_socket, mu.inputs[0])
        else: mu.inputs[0].default_value = base_.default_value[:3]
        L(r.outputs[0], mu.inputs["Scale"]); L(mu.outputs[0], base_)
        if rough is not None: b.inputs["Roughness"].default_value = rough
        b.inputs["Coat Weight"].default_value = coat; b.inputs["Coat Roughness"].default_value = 0.18
    # mesh index in the export: walls, ceiling, window woodwork, wainscot panels, trim, the two chairs
    FINISH = {498: (90, 0.004, 0.09, 0.9, 0, 0.82), 499: (90, 0.003, 0.05, 0.9, 0, 0.85), 501: (45, 0.0015, 0.1, 0.38, 0.25, 0.8), 504: (45, 0.0015, 0.1, 0.38, 0.25, 0.8),
              509: (45, 0.002, 0.08, 0.55, 0.1, 0.84), 510: (60, 0.001, 0.12, 0.35, 0.3, 1.0), 511: (60, 0.001, 0.12, 0.35, 0.3, 1.0),
              525: (140, 0.004, 0.45, 0.36, 0.35, 1.15), 526: (140, 0.004, 0.45, 0.36, 0.35, 1.15), 527: (110, 0.002, 0.35, 0.3, 0.5, 1.0)}
    used = 0
    for i, m in enumerate(R["meshes"]):
        md = m["mat"]
        if not m["vis"] or any(a.startswith("world") for a in m["at"]) or md["type"] in ("ShaderMaterial", "MeshBasicMaterial"): continue
        g = R["geos"][m["geo"]]; at_ = g["at"]
        if "position" not in at_: continue
        base = M4(m["matrix"])
        p_ = np.array(at_["position"]["d"]).reshape(-1, 3); q_ = p_ @ np.array(base)[:3, :3].T + np.array(base)[:3, 3]
        lo_, hi_ = q_.min(0), q_.max(0)
        if lo_[0] > -2.02 and hi_[0] < -1.7 and lo_[1] > 0.78 and hi_[1] < 0.95 and lo_[2] > 0.68 and hi_[2] < 1.14: continue  # the live car
        me = make_mesh(f"r{i}", g)
        if i in (501, 504):
            up = list(range(len(me.vertices)))
            def top(a):
                while up[a] != a: up[a] = up[up[a]]; a = up[a]
                return a
            for pg in me.polygons:
                for v_ in pg.vertices[1:]: up[top(v_)] = top(pg.vertices[0])
            jit = {}
            if i == 504 and os.environ.get("SECTION"):  # the lower sash is whole boxes: move each as one, so overlaps never share a face
                for v_ in me.vertices: v_.co.x += (v_.index // 24 * 7 % 11) * 0.0003
            else:
                for v_ in me.vertices: v_.co.x += jit.setdefault(top(v_.index), (len(jit) * 7 % 23) * 0.00004)
        vc = bool(md.get("vc")) and "color" in at_
        if vc:
            k_ = at_["color"]["n"]; c_ = np.array(at_["color"]["d"], np.float32).reshape(-1, k_)
            rgba = np.ones((len(c_), 4), np.float32); rgba[:, :k_] = c_
            me.color_attributes.new("vc", "FLOAT_COLOR", "POINT").data.foreach_set("color", rgba.ravel())
        me.materials.append(room_mat(md, vc))
        insts = [M4(m["inst"][j * 16:j * 16 + 16]) for j in range(len(m["inst"]) // 16)] if m["inst"] else [Matrix()]
        for k_, im in enumerate(insts):
            o = link(bpy.data.objects.new(f"r{i}_{k_}", me)); o.matrix_world = C @ base @ im
            if os.environ.get("ANIM") and i in (504, 505, 506): o.location.z += 0.22; o["sash"] = o.location.z  # sash fully up, so the view passes clean under it
        if i in FINISH: finish(me.materials[0], *FINISH[i])
        used += 1
    print("ROOM meshes", used, flush=True)

# ---- Camera: the scene's own ----
cam = bpy.data.cameras.new("c"); co = link(bpy.data.objects.new("c", cam)); sc.camera = co
co.matrix_world = C @ M4(d["cam"]["matrix"])
cam.sensor_fit = "VERTICAL"; cam.angle_y = math.radians(d["cam"]["fov"]); cam.clip_end = 3000
sc.render.resolution_x, sc.render.resolution_y = W, int(W / d["cam"]["aspect"])
sc.render.engine = "CYCLES"; sc.cycles.samples = SAMPLES; sc.cycles.use_denoising = True
if os.environ.get("GPU"):
    cp_ = bpy.context.preferences.addons["cycles"].preferences; cp_.compute_device_type = "METAL"; cp_.get_devices()
    for d_ in cp_.devices: d_.use = d_.type == "METAL" and "AMD" in d_.name
    sc.cycles.device = "GPU"; print("GPU", [(d_.name, d_.use) for d_ in cp_.devices], flush=True)
sc.cycles.max_bounces = 6; sc.cycles.transparent_max_bounces = 24; sc.cycles.use_adaptive_sampling = True; sc.cycles.adaptive_threshold = 0.02
sc.render.threads_mode = "FIXED"; sc.render.threads = int(os.environ.get("THREADS", "8"))
sc.view_settings.view_transform = "AgX"; sc.view_settings.look = "AgX - Medium High Contrast"; sc.view_settings.exposure = 1.0
sc.view_layers[0].use_pass_mist = True
for m in bpy.data.materials:
    nt = m.node_tree
    o = next((n for n in nt.nodes if n.type == "OUTPUT_MATERIAL" and n.inputs["Surface"].links), None) if nt else None
    if o is None: continue
    src_ = o.inputs["Surface"].links[0].from_socket
    cd = nt.nodes.new("ShaderNodeCameraData"); mr = nt.nodes.new("ShaderNodeMapRange")
    mr.inputs["From Min"].default_value = 24; mr.inputs["From Max"].default_value = 760; mr.inputs["To Max"].default_value = 0.3
    em = nt.nodes.new("ShaderNodeEmission"); em.inputs["Color"].default_value = (0.32, 0.43, 0.62, 1); em.inputs["Strength"].default_value = 0.9
    lp = nt.nodes.new("ShaderNodeLightPath"); fc = nt.nodes.new("ShaderNodeMath"); fc.operation = "MULTIPLY"
    mx = nt.nodes.new("ShaderNodeMixShader")
    nt.links.new(cd.outputs["View Distance"], mr.inputs["Value"]); nt.links.new(mr.outputs["Result"], fc.inputs[0]); nt.links.new(lp.outputs["Is Camera Ray"], fc.inputs[1])
    nt.links.new(fc.outputs[0], mx.inputs["Fac"]); nt.links.new(src_, mx.inputs[1]); nt.links.new(em.outputs[0], mx.inputs[2]); nt.links.new(mx.outputs[0], o.inputs["Surface"])
sc.use_nodes = True
ct = sc.node_tree; ct.nodes.clear()
rl = ct.nodes.new("CompositorNodeRLayers"); out = ct.nodes.new("CompositorNodeComposite")
gl = ct.nodes.new("CompositorNodeGlare"); gl.glare_type = "FOG_GLOW"; gl.threshold = 1.6; gl.mix = -0.7
ct.links.new(rl.outputs["Image"], gl.inputs[0]); ct.links.new(gl.outputs[0], out.inputs[0])
sc.render.filepath = OUT
sc.render.image_settings.file_format = "PNG"
sc.collection.children.link(many)
print("objects", len(many.objects), flush=True)
if os.environ.get("NOCAR"):
    for o in car_:
        if o.type == "MESH": o.visible_camera = False
if os.environ.get("MODE") == "window":
    sc.render.use_persistent_data = True
    co.matrix_world = C @ M4(R["cam"]["matrix"]); cam.angle_y = math.radians(R["cam"]["fov"]); sc.view_settings.exposure = 0.75
    # the room's own soft light (today's scene has a sky-and-floor fill; the path tracer only has what comes in the window)
    al = bpy.data.lights.new("roomfill", "AREA"); al.size = 3.5; al.energy = 42; al.color = (0.93, 0.95, 1.0)
    ao_ = link(bpy.data.objects.new("roomfill", al)); ao_.location = (1.6, -0.2, 2.35)
    ao_.rotation_euler = Vector((0.85, 0.0, 0.5)).to_track_quat("Z", "Y").to_euler()
    sc.render.filepath = OUT[:-4] + "-sun.png"; bpy.ops.render.render(write_still=True)
    # a cloud over the sun: the lamp all but gone, the sky photo's disk with it
    al.energy = 30; sl.energy = 0.5; sl.angle = math.radians(12); glow_node.inputs[1].default_value = 0.0
    sc.render.filepath = OUT[:-4] + "-cloud.png"; bpy.ops.render.render(write_still=True)
elif os.environ.get("ANIM"):
    N_ = int(os.environ["ANIM"]); todo = [int(v) for v in os.environ.get("FRAMES", "").split(",") if v] or range(N_)
    sc.render.use_persistent_data = True
    al = bpy.data.lights.new("roomfill", "AREA"); al.size = 3.5; al.color = (0.93, 0.95, 1.0)
    ao_ = link(bpy.data.objects.new("roomfill", al)); ao_.location = (1.6, -0.2, 2.35)
    ao_.rotation_euler = Vector((0.85, 0.0, 0.5)).to_track_quat("Z", "Y").to_euler()
    disk_ = glow_node.inputs[1].default_value
    P0, L0, P1, L1 = Vector((-0.95, 1.5, 0.6)), Vector((-2.4, 1.0, 0.6)), Vector((-2.25, 1.35, 0.6)), Vector((-4.6, 0.55, 0.6))
    CARONLY = os.environ.get("CARONLY")
    if CARONLY:  # the sill car alone on a clear background; the room still lights and reflects in it
        from bpy_extras.object_utils import world_to_camera_view
        keep_ = set(car_)
        for o in sc.objects:
            if o not in keep_: o.visible_camera = False
        sc.render.film_transparent = True; sc.render.image_settings.color_mode = "RGBA"
        sc.render.use_border = True; sc.render.use_crop_to_border = False
    SECTION = json.load(open(f"{S}/{os.environ['SECTION']}")) if os.environ.get("SECTION") else None
    LOOP = int(os.environ.get("LOOP", "0"))
    if LOOP:  # wind at the walk's end: the same view, posed around one seamless cycle. Pose 0 is frame 39.
        todo = []
        bpy.context.view_layer.update()
        trees_ = [o for o in sc.objects if o.name.startswith("tree")]
        leaves_ = [o for o in sc.objects if "leaf" in o]
        waters = [m for m in bpy.data.materials if m.name.startswith("water")]
        seat_ = [o for o in sc.objects if o.type == "MESH" and (h := re.match(r"g(\d+)_", o.data.name)) and 292 <= int(h[1]) <= 316]
        base = {o: o.matrix_world.copy() for o in trees_ + leaves_ + seat_}
        pivot = Vector((-8.7, 8.6, -2.25))
        def wave(a, phi): return math.sin(a + phi) - math.sin(phi)
        co.matrix_world = Matrix.LocRotScale(Vector((P1.x, -P1.z, P1.y)), (Vector((L1.x, -L1.z, L1.y)) - Vector((P1.x, -P1.z, P1.y))).to_track_quat("-Z", "Y"), None)
        cam.angle_y = math.radians(60)
        for k in [int(v) for v in os.environ.get("POSES", "").split(",") if v] or range(LOOP):
            a = 2 * math.pi * k / LOOP; t0 = time.time()
            for o in trees_:
                m = base[o]; c = m.to_translation(); phi = c.x * 0.7 + c.y * 0.4
                o.matrix_world = Matrix.Translation(c) @ Matrix.Rotation(0.014 * wave(a, phi), 4, "X") @ Matrix.Rotation(0.008 * wave(2 * a, phi * 1.7), 4, "Y") @ Matrix.Translation(-c) @ m
            for o in leaves_:
                c = base[o].to_translation(); up = max(0.0, min(2.5, c.z - G))
                phi = noise.noise((c.x * 0.9, c.y * 0.9, 3.0)) * 6.0
                o.matrix_world = Matrix.Translation((0.012 * up * wave(a, phi * 0.6), 0.022 * up * wave(a, phi) + 0.006 * wave(2 * a, phi * 2.3), 0)) @ base[o]
            for m_ in waters:
                mp_ = next(n for n in m_.node_tree.nodes if n.type == "MAPPING")
                mp_.inputs["Location"].default_value = (0.9 * (math.cos(a) - 1), 0.9 * math.sin(a), 0)
            for o in seat_:
                o.matrix_world = Matrix.Translation(pivot) @ Matrix.Rotation(0.07 * math.sin(a), 4, "X") @ Matrix.Translation(-pivot) @ base[o]
            for state, lamp, ang, fill, dsk in (("sun", 6.0, 0.53, 42, disk_), ("cloud", 0.5, 12, 30, 0.0)):
                sl.energy = lamp; sl.angle = math.radians(ang); al.energy = fill; glow_node.inputs[1].default_value = dsk
                sc.view_settings.exposure = 1.0
                sc.render.filepath = f"{OUT}-{state}-w{k:02d}.png"; bpy.ops.render.render(write_still=True)
            print("FRAME", k, round(time.time() - t0, 1), len(trees_), len(leaves_), len(waters), len(seat_), flush=True)
    for f in todo:
        t = f / (N_ - 1); e = t * t * (3 - 2 * t)
        p, l = P0.lerp(P1, e), L0.lerp(L1, e)
        cp, cl = Vector((p.x, -p.z, p.y)), Vector((l.x, -l.z, l.y))
        fov_ = 62 - 2 * e
        if SECTION:  # the walk before the window: the scene's own beats, with the sash still going up
            k_ = SECTION[f]; p, l, fov_, e = Vector(k_["p"]), Vector(k_["l"]), k_["fov"], 0.0
            cp, cl = Vector((p.x, -p.z, p.y)), Vector((l.x, -l.z, l.y))
            lift = (k_["open"] - 1) * 0.57 + 0.22 * ((k_["open"] - 0.3) / 0.7 - 1)  # 0 once fully up, as the yard frames have it
            for o in sc.objects:
                if "sash" in o: o.location.z = o["sash"] + lift; o.location.x = 0.0025  # a hair toward the room: no shared faces
        q_ = (cl - cp).to_track_quat("-Z", "Y") @ Quaternion((0, 0, 1), SECTION[f].get("roll", 0) if SECTION else 0)
        co.matrix_world = Matrix.LocRotScale(cp, q_, None)
        cam.angle_y = math.radians(fov_)
        t0 = time.time()
        if CARONLY:
            bpy.context.view_layer.update()
            uv = [world_to_camera_view(sc, co, v) for v in pts_]
            x0, x1 = max(0, min(v.x for v in uv) - 0.03), min(1, max(v.x for v in uv) + 0.03)
            y0, y1 = max(0, min(v.y for v in uv) - 0.04), min(1, max(v.y for v in uv) + 0.04)
            if x1 - x0 < 0.02 or y1 - y0 < 0.02 or min(v.z for v in uv) <= 0: print("FRAME", f, "car out of view", flush=True); continue
            sc.render.border_min_x, sc.render.border_max_x, sc.render.border_min_y, sc.render.border_max_y = x0, x1, y0, y1
        for state, lamp, ang, fill, dsk in (("sun", 6.0, 0.53, 42, disk_), ("cloud", 0.5, 12, 30, 0.0)):
            sl.energy = lamp; sl.angle = math.radians(ang); al.energy = fill; glow_node.inputs[1].default_value = dsk
            sc.view_settings.exposure = 0.75 + 0.25 * e
            sc.render.filepath = f"{OUT}-{'car-' if CARONLY else ''}{state}-{f:03d}.png"
            if not os.path.exists(sc.render.filepath): bpy.ops.render.render(write_still=True)
        print("FRAME", f, round(time.time() - t0, 1), flush=True)
else:
    sc.render.use_persistent_data = True
    bpy.ops.render.render(write_still=True)
    P_, L_ = (0.92, 0.56, 1.6), (-2.27, 1.41, 0.78)  # the walk's own view of the window, 49% along
    cp, cl = Vector((P_[0], -P_[2], P_[1])), Vector((L_[0], -L_[2], L_[1]))
    keep_ = co.matrix_world.copy()
    co.matrix_world = Matrix.LocRotScale(cp, (cl - cp).to_track_quat("-Z", "Y"), None)
    cam.angle_y = math.radians(54); sc.view_settings.exposure = 0.35
    sc.render.filepath = OUT[:-4] + "-window.png"; bpy.ops.render.render(write_still=True)
    co.matrix_world = keep_; cam.angle_y = math.radians(d["cam"]["fov"]); sc.view_settings.exposure = 1.0
if not os.environ.get("ANIM"): bpy.ops.wm.save_as_mainfile(filepath=f"{S}/yard-still-{bpy.app.version[0]}{bpy.app.version[1]}.blend", compress=True)
