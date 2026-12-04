#!/usr/bin/env python3
"""Generates the modular level kit as .glb files (pure Python, no dependencies).

Usage:  python3 tools/make_kit.py [output_dir]      (default: assets/kit)

Every piece is built on a 2 m x 2 m cell, origin at the centre of the cell's
footprint. One height level = 1 m. Invisible meshes whose name ends in
"_collider" are picked up by Decentraland as colliders.

Edit THEMES to recolour the kit, or PIECES to add new modules, then re-run.
"""
import json, math, os, struct, sys

# ---------------------------------------------------------------- palettes
THEMES = {
    #          side        top        accent     dark
    'dawn':   ('#E39A8B', '#F8E6D2', '#3F9E9B', '#5A3848'),
    'lagoon': ('#58A39B', '#DDF3E6', '#F27A5E', '#21434A'),
    'dusk':   ('#8A82C8', '#F5DCE8', '#F3C350', '#372F63'),
}
MATS = ('side', 'top', 'accent', 'dark', 'glow')  # 'glow' = accent colour, self-lit


def srgb_to_linear(hexcol):
    out = []
    for i in (1, 3, 5):
        c = int(hexcol[i:i + 2], 16) / 255.0
        out.append(c / 12.92 if c <= 0.04045 else ((c + 0.055) / 1.055) ** 2.4)
    return out


# ---------------------------------------------------------------- geometry
def sub(a, b): return (a[0] - b[0], a[1] - b[1], a[2] - b[2])
def cross(a, b): return (a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0])
def dot(a, b): return a[0] * b[0] + a[1] * b[1] + a[2] * b[2]


def norm(a):
    l = math.sqrt(dot(a, a))
    return (a[0] / l, a[1] / l, a[2] / l) if l > 1e-12 else (0.0, 1.0, 0.0)


class Mesh:
    """Flat-shaded triangle soup grouped by material name."""

    def __init__(self):
        self.tris = {}  # material -> list of (p0, p1, p2, normal)

    def tri(self, a, b, c, mat, out):
        n = cross(sub(b, a), sub(c, a))
        if dot(n, n) < 1e-14:
            return
        if dot(n, out) < 0:
            b, c = c, b
            n = (-n[0], -n[1], -n[2])
        self.tris.setdefault(mat, []).append((a, b, c, norm(n)))

    def quad(self, a, b, c, d, mat, out):
        self.tri(a, b, c, mat, out)
        self.tri(a, c, d, mat, out)

    def box(self, x0, x1, y0, y1, z0, z1, mat='side', top=None, bottom=True):
        top = top or mat
        self.quad((x0, y1, z0), (x1, y1, z0), (x1, y1, z1), (x0, y1, z1), top, (0, 1, 0))
        if bottom:
            self.quad((x0, y0, z0), (x1, y0, z0), (x1, y0, z1), (x0, y0, z1), mat, (0, -1, 0))
        self.quad((x0, y0, z1), (x1, y0, z1), (x1, y1, z1), (x0, y1, z1), mat, (0, 0, 1))
        self.quad((x0, y0, z0), (x1, y0, z0), (x1, y1, z0), (x0, y1, z0), mat, (0, 0, -1))
        self.quad((x1, y0, z0), (x1, y0, z1), (x1, y1, z1), (x1, y1, z0), mat, (1, 0, 0))
        self.quad((x0, y0, z0), (x0, y0, z1), (x0, y1, z1), (x0, y1, z0), mat, (-1, 0, 0))
        return self

    def lathe(self, profile, segs, mat, cy):
        """Revolve [(radius, y), ...] around the Y axis. cy = a height inside the solid."""
        for i in range(segs):
            a0, a1 = 2 * math.pi * i / segs, 2 * math.pi * (i + 1) / segs
            for (r0, y0), (r1, y1) in zip(profile, profile[1:]):
                p = [(r0 * math.cos(a0), y0, r0 * math.sin(a0)), (r0 * math.cos(a1), y0, r0 * math.sin(a1)),
                     (r1 * math.cos(a1), y1, r1 * math.sin(a1)), (r1 * math.cos(a0), y1, r1 * math.sin(a0))]
                c = tuple(sum(q[k] for q in p) / 4 for k in range(3))
                self.quad(p[0], p[1], p[2], p[3], mat, sub(c, (0, cy, 0)))
        return self

    def add(self, other, turns=0, dx=0.0, dy=0.0, dz=0.0):
        """Merge another mesh, rotated by quarter turns around Y, then translated."""
        def rot(p):
            x, y, z = p
            for _ in range(turns % 4):
                x, z = z, -x
            return (x, y, z)
        for mat, tris in other.tris.items():
            for a, b, c, n in tris:
                a, b, c, n = rot(a), rot(b), rot(c), rot(n)
                self.tris.setdefault(mat, []).append(
                    ((a[0] + dx, a[1] + dy, a[2] + dz), (b[0] + dx, b[1] + dy, b[2] + dz),
                     (c[0] + dx, c[1] + dy, c[2] + dz), n))
        return self


# ---------------------------------------------------------------- the pieces
# Each builder returns (visual_mesh, [collider_meshes]).

def piece_block():
    """Solid 2x1x2 mass. Scale it on Y to make columns of any height."""
    m = Mesh().box(-1, 1, 0, 1, -1, 1, 'side', 'top')
    return m, [Mesh().box(-1, 1, 0, 1, -1, 1)]


def piece_slab():
    """Thin floating walkway. Its top surface is at y = 0."""
    m = Mesh().box(-1, 1, -0.3, 0, -1, 1, 'side', 'top')
    m.box(-0.7, 0.7, -0.45, -0.3, -0.7, 0.7, 'side')
    return m, [Mesh().box(-1, 1, -0.3, 0, -1, 1)]


def piece_stairs():
    """Rises 1 m from the -Z edge (y = 0) to the +Z edge (y = 1)."""
    m = Mesh()
    for i in range(4):
        m.box(-1, 1, 0, (i + 1) * 0.25, -1 + i * 0.5, -0.5 + i * 0.5, 'side', 'top')
    c = Mesh()
    lo_l, lo_r, hi_l, hi_r = (-1, 0, -1), (1, 0, -1), (-1, 1, 1), (1, 1, 1)
    b_l, b_r = (-1, 0, 1), (1, 0, 1)
    c.quad(lo_l, lo_r, hi_r, hi_l, 'side', (0, 1, -1))
    c.quad(b_l, b_r, hi_r, hi_l, 'side', (0, 0, 1))
    c.quad(lo_l, lo_r, b_r, b_l, 'side', (0, -1, 0))
    c.tri(lo_l, b_l, hi_l, 'side', (-1, 0, 0))
    c.tri(lo_r, b_r, hi_r, 'side', (1, 0, 0))
    return m, [c]


def piece_arch():
    """Gateway over a walkway. The passage runs along Z."""
    m = Mesh()
    r, spring, top, d, segs = 0.65, 1.6, 2.6, 0.3, 10
    m.box(-1, -r, 0, top, -d, d, 'side')
    m.box(r, 1, 0, top, -d, d, 'side')
    for i in range(segs):
        t0, t1 = math.pi * i / segs, math.pi * (i + 1) / segs
        x0, y0, x1, y1 = r * math.cos(t0), spring + r * math.sin(t0), r * math.cos(t1), spring + r * math.sin(t1)
        for z, out in ((d, (0, 0, 1)), (-d, (0, 0, -1))):
            m.quad((x0, y0, z), (x1, y1, z), (x1, top, z), (x0, top, z), 'side', out)
        mid = ((x0 + x1) / 2, (y0 + y1) / 2, 0)
        m.quad((x0, y0, -d), (x1, y1, -d), (x1, y1, d), (x0, y0, d), 'dark', sub((0, spring, 0), mid))
    m.box(-1.1, 1.1, top, top + 0.2, -0.42, 0.42, 'top')
    cols = [Mesh().box(-1, -r, 0, top, -d, d), Mesh().box(r, 1, 0, top, -d, d)]
    return m, cols


def _door():
    """Dark arched doorway, a hair proud of the +Z face of the tower."""
    m = Mesh()
    z, w, h, segs = 0.905, 0.32, 0.95, 8
    m.quad((-w, 0, z), (w, 0, z), (w, h, z), (-w, h, z), 'dark', (0, 0, 1))
    for i in range(segs):
        t0, t1 = math.pi * i / segs, math.pi * (i + 1) / segs
        m.tri((0, h, z), (w * math.cos(t0), h + w * math.sin(t0), z), (w * math.cos(t1), h + w * math.sin(t1), z),
              'dark', (0, 0, 1))
    m.quad((-0.08, 1.5, z), (0.08, 1.5, z), (0.08, 1.8, z), (-0.08, 1.8, z), 'dark', (0, 0, 1))
    return m


def piece_tower():
    """2 m tall tower storey with a doorway on each side. Stack it on blocks."""
    m = Mesh().box(-0.9, 0.9, 0, 2, -0.9, 0.9, 'side', 'top')
    for t in range(4):
        m.add(_door(), turns=t)
    return m, [Mesh().box(-0.9, 0.9, 0, 2, -0.9, 0.9)]


def piece_dome():
    """Onion dome with a finial. Sits on a tower."""
    m = Mesh().box(-0.95, 0.95, 0, 0.12, -0.95, 0.95, 'top')
    prof = [(0.0, 0.12), (0.72, 0.12), (0.86, 0.38), (0.82, 0.66), (0.6, 0.95), (0.3, 1.2), (0.1, 1.42), (0.05, 1.75),
            (0.0, 1.8)]
    m.lathe(prof, 16, 'accent', 0.7)
    return m, []


def piece_spire():
    """Pyramid roof. Sits on a tower."""
    m = Mesh().box(-1, 1, 0, 0.15, -1, 1, 'top')
    apex, b, y = (0, 1.9, 0), 0.9, 0.15
    corners = [(-b, y, -b), (b, y, -b), (b, y, b), (-b, y, b)]
    for i in range(4):
        p, q = corners[i], corners[(i + 1) % 4]
        m.tri(p, q, apex, 'accent', ((p[0] + q[0]) / 2, 0.5, (p[2] + q[2]) / 2))
    return m, []


def piece_battlement():
    """Crenellated cap. Sits on a tower or a block."""
    m = Mesh().box(-1, 1, 0, 0.2, -1, 1, 'side', 'top')
    for x in (-0.82, 0, 0.82):
        for z in (-0.82, 0, 0.82):
            if x or z:
                m.box(x - 0.18, x + 0.18, 0.2, 0.55, z - 0.18, z + 0.18, 'side', 'top', bottom=False)
    return m, []


def piece_pillar():
    """Free-standing 2 m column."""
    m = Mesh().box(-0.4, 0.4, 0, 0.2, -0.4, 0.4, 'side', 'top')
    m.lathe([(0.22, 0.2), (0.22, 1.8)], 12, 'side', 1.0)
    m.box(-0.4, 0.4, 1.8, 2.0, -0.4, 0.4, 'side', 'top')
    return m, [Mesh().box(-0.3, 0.3, 0, 2, -0.3, 0.3)]


def piece_goal():
    """Goal marker: a ring on the floor and a gem floating overhead. No collider."""
    m = Mesh()
    m.lathe([(0.5, 0.03), (0.75, 0.03)], 20, 'accent', -1.0)
    c, r = 2.6, 0.32
    top, bot = (0, c + r * 1.5, 0), (0, c - r * 1.5, 0)
    ring = [(r, c, 0), (0, c, r), (-r, c, 0), (0, c, -r)]
    for i in range(4):
        p, q = ring[i], ring[(i + 1) % 4]
        mid = ((p[0] + q[0]) / 2, 0, (p[2] + q[2]) / 2)
        m.tri(p, q, top, 'accent', (mid[0], 0.3, mid[2]))
        m.tri(p, q, bot, 'accent', (mid[0], -0.3, mid[2]))
    return m, []


def piece_walker():
    """The little traveller that walks the level. Feet at the origin, 1.5 m tall, faces +Z."""
    m = Mesh()
    m.lathe([(0.0, 0.0), (0.3, 0.0), (0.38, 0.3), (0.34, 0.7), (0.2, 0.95), (0.0, 1.0)], 12, 'dark', 0.5)
    m.lathe([(0.24, 0.86), (0.3, 0.92), (0.24, 1.0)], 12, 'accent', 0.93)
    m.lathe([(0.0, 0.98), (0.2, 1.06), (0.27, 1.24), (0.2, 1.42), (0.0, 1.5)], 12, 'top', 1.24)
    m.box(-0.14, -0.06, 1.22, 1.3, 0.2, 0.27, 'dark')
    m.box(0.06, 0.14, 1.22, 1.3, 0.2, 0.27, 'dark')
    return m, []


def _gem(m, c, r, h, mat):
    """Small octahedron centred on c."""
    top, bot = (c[0], c[1] + h, c[2]), (c[0], c[1] - h, c[2])
    ring = [(c[0] + r, c[1], c[2]), (c[0], c[1], c[2] + r), (c[0] - r, c[1], c[2]), (c[0], c[1], c[2] - r)]
    for i in range(4):
        p, q = ring[i], ring[(i + 1) % 4]
        mid = ((p[0] + q[0]) / 2 - c[0], 0, (p[2] + q[2]) / 2 - c[2])
        m.tri(p, q, top, mat, (mid[0], 0.3, mid[2]))
        m.tri(p, q, bot, mat, (mid[0], -0.3, mid[2]))


def piece_boss():
    """The boss: a huge floating diamond with a monster's face on its +Z side. Origin at its centre."""
    m = Mesh()
    a, T, B = 1.7, 2.1, 3.3  # half-width at the waist, height above it, depth below it
    top, bot = (0, T, 0), (0, -B, 0)
    ring = [(a, 0, a), (-a, 0, a), (-a, 0, -a), (a, 0, -a)]
    for i in range(4):
        p, q = ring[i], ring[(i + 1) % 4]
        mid = ((p[0] + q[0]) / 2, 0, (p[2] + q[2]) / 2)
        m.tri(p, q, top, 'dark', (mid[0], 0.5, mid[2]))
        m.tri(p, q, bot, 'dark', (mid[0], -0.5, mid[2]))

    # Points on the upper front facet: u = -1..1 across, v = 0 (waist) .. 1 (top). `lift` raises them off it.
    nl = math.sqrt(a * a + T * T)

    def up(u, v, lift):
        return (u * a * (1 - v), v * T + lift * a / nl, a * (1 - v) + lift * T / nl)

    # ...and on the lower front facet: v = 0 (waist) .. 1 (bottom tip).
    ll = math.sqrt(a * a + B * B)

    def low(u, v, lift):
        return (u * a * (1 - v), -v * B - lift * a / ll, a * (1 - v) + lift * B / ll)

    front = (0, 0.3, 1)
    for s in (-1, 1):  # angry eyes: outer corner high, inner corner low
        m.tri(up(s * 0.95, 0.44, 0.03), up(s * 0.2, 0.3, 0.03), up(s * 0.62, 0.6, 0.03), 'glow', front)
        m.quad(up(s * 0.5, 0.36, 0.05), up(s * 0.4, 0.34, 0.05), up(s * 0.46, 0.5, 0.05), up(s * 0.58, 0.52, 0.05),
               'dark', front)
    # glowing maw across the waist, with two rows of teeth
    m.quad(up(-0.82, 0.04, 0.03), up(0.82, 0.04, 0.03), up(0.82, 0.22, 0.03), up(-0.82, 0.22, 0.03), 'glow', front)
    n = 6
    for i in range(n):
        u0, u1 = -0.82 + 1.64 * i / n, -0.82 + 1.64 * (i + 1) / n
        m.tri(up(u0, 0.22, 0.05), up(u1, 0.22, 0.05), up((u0 + u1) / 2, 0.1, 0.05), 'top', front)
    for i in range(n - 1):
        u0, u1 = -0.82 + 1.64 * (i + 0.5) / n, -0.82 + 1.64 * (i + 1.5) / n
        m.tri(up(u0, 0.04, 0.05), up(u1, 0.04, 0.05), up((u0 + u1) / 2, 0.15, 0.05), 'top', front)
    for s in (-1, 1):  # fangs hanging below the waist
        m.tri(low(s * 0.75, 0.02, 0.04), low(s * 0.4, 0.02, 0.04), low(s * 0.62, 0.3, 0.04), 'top', (0, -0.3, 1))

    for s in (-1, 1):  # horns
        cx, cy, hw = s * 0.85, 1.0, 0.32
        apex = (s * 2.5, 3.1, 0)
        base = [(cx - hw, cy, -hw), (cx + hw, cy, -hw), (cx + hw, cy, hw), (cx - hw, cy, hw)]
        cen = (cx + s * 0.4, cy + 0.5, 0)
        for i in range(4):
            p, q = base[i], base[(i + 1) % 4]
            mid = ((p[0] + q[0] + apex[0]) / 3, (p[1] + q[1] + apex[1]) / 3, (p[2] + q[2] + apex[2]) / 3)
            m.tri(p, q, apex, 'dark', sub(mid, cen))
    # shards drifting around it
    for c, r, h in (((2.9, -0.9, 0), 0.28, 0.6), ((-2.9, -0.9, 0), 0.28, 0.6), ((0, -1.2, -2.8), 0.28, 0.6),
                    ((0, -4.3, 0), 0.22, 0.5), ((1.9, -2.6, -1.2), 0.18, 0.4), ((-1.9, -2.6, -1.2), 0.18, 0.4)):
        _gem(m, c, r, h, 'accent')
    return m, []


PIECES = {
    'block': piece_block, 'slab': piece_slab, 'stairs': piece_stairs, 'arch': piece_arch, 'tower': piece_tower,
    'dome': piece_dome, 'spire': piece_spire, 'battlement': piece_battlement, 'pillar': piece_pillar,
    'goal': piece_goal, 'walker': piece_walker, 'boss': piece_boss,
}


# ---------------------------------------------------------------- GLB writer
def write_glb(path, name, visual, colliders, theme):
    bin_, views, accessors = bytearray(), [], []

    def add_view(data, target):
        while len(bin_) % 4:
            bin_.append(0)
        views.append({'buffer': 0, 'byteOffset': len(bin_), 'byteLength': len(data), 'target': target})
        bin_.extend(data)
        return len(views) - 1

    def add_prim(tris, material):
        pos, nor = [], []
        for a, b, c, n in tris:
            pos += [a, b, c]
            nor += [n, n, n]
        flat = lambda vs: struct.pack('<%df' % (len(vs) * 3), *[round(v, 5) for p in vs for v in p])
        unpacked = lambda vs: [struct.unpack('<3f', flat([p])) for p in vs]
        fp = unpacked(pos)
        accessors.append({'bufferView': add_view(flat(pos), 34962), 'componentType': 5126, 'count': len(pos),
                          'type': 'VEC3', 'min': [min(p[k] for p in fp) for k in range(3)],
                          'max': [max(p[k] for p in fp) for k in range(3)]})
        accessors.append({'bufferView': add_view(flat(nor), 34962), 'componentType': 5126, 'count': len(nor),
                          'type': 'VEC3'})
        idx = struct.pack('<%dH' % len(pos), *range(len(pos)))
        accessors.append({'bufferView': add_view(idx, 34963), 'componentType': 5123, 'count': len(pos),
                          'type': 'SCALAR'})
        prim = {'attributes': {'POSITION': len(accessors) - 3, 'NORMAL': len(accessors) - 2},
                'indices': len(accessors) - 1}
        if material is not None:
            prim['material'] = material
        return prim

    used = [m for m in MATS if m in visual.tris]
    materials = []
    for m in used:
        col = srgb_to_linear(THEMES[theme][2 if m == 'glow' else MATS.index(m)])
        mat = {'name': '%s_%s' % (theme, m),
               'pbrMetallicRoughness': {'baseColorFactor': col + [1.0], 'metallicFactor': 0.0, 'roughnessFactor': 1.0}}
        if m == 'glow':
            mat['emissiveFactor'] = col
        materials.append(mat)
    meshes = [{'name': name, 'primitives': [add_prim(visual.tris[m], i) for i, m in enumerate(used)]}]
    nodes = [{'name': name, 'mesh': 0}]
    for i, col in enumerate(colliders):
        cname = '%s_%d_collider' % (name, i)
        tris = [t for ts in col.tris.values() for t in ts]
        meshes.append({'name': cname, 'primitives': [add_prim(tris, None)]})
        nodes.append({'name': cname, 'mesh': len(meshes) - 1})
    while len(bin_) % 4:
        bin_.append(0)
    gltf = {'asset': {'version': '2.0', 'generator': 'boss-fight-2 make_kit.py'}, 'scene': 0,
            'scenes': [{'nodes': list(range(len(nodes)))}], 'nodes': nodes, 'meshes': meshes, 'materials': materials,
            'accessors': accessors, 'bufferViews': views, 'buffers': [{'byteLength': len(bin_)}]}
    js = json.dumps(gltf, separators=(',', ':')).encode()
    js += b' ' * (-len(js) % 4)
    with open(path, 'wb') as f:
        f.write(struct.pack('<III', 0x46546C67, 2, 12 + 8 + len(js) + 8 + len(bin_)))
        f.write(struct.pack('<II', len(js), 0x4E4F534A) + js)
        f.write(struct.pack('<II', len(bin_), 0x004E4942) + bytes(bin_))
    return sum(len(t) for t in visual.tris.values())


def main():
    out = sys.argv[1] if len(sys.argv) > 1 else os.path.join('assets', 'kit')
    for theme in THEMES:
        os.makedirs(os.path.join(out, theme), exist_ok=True)
        for name, build in PIECES.items():
            visual, cols = build()
            n = write_glb(os.path.join(out, theme, name + '.glb'), name, visual, cols, theme)
            if theme == next(iter(THEMES)):
                print('%-11s %4d triangles' % (name, n))
    print('wrote %d files to %s' % (len(THEMES) * len(PIECES), out))


if __name__ == '__main__':
    main()
