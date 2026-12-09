"""Generates shared/src/maps.generated.ts from simple drawing commands."""
import json, random

W, H = 32, 22  # forest and dungeon; the village is shorter
VW, VH = 32, 13

def grid(w, h, fill):
    return [[fill] * w for _ in range(h)]

def rect(g, x0, y0, x1, y1, c):
    for y in range(y0, y1 + 1):
        for x in range(x0, x1 + 1):
            g[y][x] = c

def border(g, c):
    h, w = len(g), len(g[0])
    for x in range(w):
        g[0][x] = c; g[h - 1][x] = c
    for y in range(h):
        g[y][0] = c; g[y][w - 1] = c

def rows(g):
    return [''.join(r) for r in g]

# ---------- village ----------
# Compact demo map: the two top building rows and the crossroads. The NPCs that
# used to fill the lower half are gone, so there is no reason to keep it.
v = grid(VW, VH, '.')
border(v, 'T')
rect(v, 15, 0, 16, VH - 2, ',')
rect(v, 1, 10, VW - 2, 11, ',')
for (x0, y0, x1, y1, dx) in [(3, 2, 9, 5, 6), (21, 2, 28, 5, 24)]:
    rect(v, x0, y0, x1, y0, 'R')
    rect(v, x0, y0 + 1, x1, y1, 'H')
    v[y1][dx] = 'd'
    rect(v, dx, y1 + 1, dx, 9, ',')
v[6][12] = 'W'
random.seed(7)
for _ in range(26):
    x, y = random.randint(1, VW - 2), random.randint(1, VH - 2)
    if v[y][x] == '.':
        v[y][x] = 'F'
for (x, y) in [(12, 3), (18, 7), (29, 8), (10, 8)]:
    v[y][x] = 'T'

# ---------- forest ----------
f = grid(W, H, '.')
border(f, 'T')
random.seed(42)
for _ in range(110):
    x, y = random.randint(1, W - 2), random.randint(1, H - 2)
    f[y][x] = 'T'
# winding path south->north->cave
path = [(15, 21), (15, 18), (12, 18), (12, 14), (15, 14), (15, 7), (22, 7), (22, 4), (26, 4)]
for (a, b) in zip(path, path[1:]):
    rect(f, min(a[0], b[0]), min(a[1], b[1]), max(a[0], b[0]) + 1, max(a[1], b[1]), ',')
rect(f, 1, 10, W - 2, 11, '~')
rect(f, 15, 10, 16, 11, 'B')
# clearings
for (x0, y0, x1, y1) in [(3, 13, 10, 19), (19, 13, 28, 19), (2, 2, 11, 8), (17, 5, 24, 8)]:
    for y in range(y0, y1 + 1):
        for x in range(x0, x1 + 1):
            if f[y][x] == 'T':
                f[y][x] = '.'
# herbalist hut
rect(f, 4, 14, 7, 14, 'R'); rect(f, 4, 15, 7, 16, 'H'); f[16][6] = 'd'
# cave
rect(f, 24, 1, 29, 3, '^'); f[3][26] = 'C'; f[3][27] = '^'
rect(f, 25, 4, 28, 5, '.'); f[4][26] = ','
for y in range(H):
    for x in range(W):
        if f[y][x] == '.' and random.random() < 0.05:
            f[y][x] = 'F'

# ---------- stitch village + forest into one map ----------
# The forest lies north of the village, so drop the two facing border rows and
# let the road at x=15-16 run straight from one into the other.
VY = H - 2  # village row 1 lands on global row H-1
tiles = rows(f)[:H - 1] + rows(v)[1:]
valley = dict(id='village', name='Thornvale', tiles=tiles,
    doors=[dict(x=26, y=3, to='dungeon', tx=4, ty=19, requiresFlag='quest:main',
                lockedMsg='A cold wind pushes you back. Elder Maren might know what lies inside.')],
    spawns=[dict(id='f_s1', enemy='slime', x=22, y=15), dict(id='f_s2', enemy='slime', x=25, y=18),
            dict(id='f_s3', enemy='slime', x=9, y=18),
            dict(id='f_w1', enemy='wolf', x=5, y=5),
            dict(id='f_w2', enemy='wolf', x=9, y=3), dict(id='f_g1', enemy='goblin', x=27, y=6),
            dict(id='f_g2', enemy='goblin', x=19, y=6)],
    pickups=[dict(id='f_m1', item='glowshroom', x=3, y=3), dict(id='f_m2', item='glowshroom', x=10, y=7),
             dict(id='f_m3', item='glowshroom', x=27, y=13), dict(id='f_m4', item='glowshroom', x=20, y=19),
             dict(id='f_m5', item='glowshroom', x=8, y=13)],
    start=dict(x=15, y=10 + VY),
    props=[dict(id='v_wb1', kind='water_barrel', x=13, y=9 + VY), dict(id='v_cr1', kind='crate', x=26, y=8 + VY),
           dict(id='v_ap1', kind='apple_tree', x=3, y=8 + VY), dict(id='v_ap2', kind='apple_tree', x=28, y=8 + VY),
           dict(id='f_camp', kind='campfire', x=21, y=5), dict(id='f_ob1', kind='oil_barrel', x=23, y=5),
           dict(id='f_cr1', kind='crate', x=18, y=5), dict(id='f_pk1', kind='powder_keg', x=24, y=8),
           dict(id='f_br1', kind='bramble', x=6, y=4), dict(id='f_br2', kind='bramble', x=7, y=4),
           dict(id='f_br3', kind='bramble', x=7, y=5), dict(id='f_br4', kind='bramble', x=7, y=6),
           dict(id='f_br5', kind='bramble', x=4, y=6)],
    surfaces=[dict(x=x, y=y, kind='oil') for (x, y) in [(20, 6), (21, 6), (22, 6), (22, 7), (23, 7)]],
    # Invisible barrier: monsters cannot enter the village half, the player can.
    safeZones=[dict(x0=0, y0=VY + 1, x1=W - 1, y1=len(tiles) - 1)])

# ---------- dungeon ----------
d = grid(W, H, '#')
rooms = [(2, 16, 7, 20), (11, 15, 20, 19), (24, 14, 29, 19), (2, 7, 9, 12), (22, 6, 29, 11), (11, 1, 20, 6)]
for r in rooms:
    rect(d, *r, '=')
corridors = [(7, 18, 11, 18), (20, 17, 24, 17), (4, 12, 4, 16), (9, 9, 22, 9), (25, 11, 25, 14), (15, 6, 16, 9)]
for c in corridors:
    rect(d, *c, '=')
d[21][4] = 'E'
dungeon = dict(id='dungeon', name='The Hollow Crypt', tiles=rows(d),
    doors=[dict(x=4, y=21, to='village', tx=26, ty=4)],
    spawns=[dict(id='d_k1', enemy='skeleton', x=15, y=17), dict(id='d_k2', enemy='skeleton', x=27, y=16),
            dict(id='d_k3', enemy='skeleton', x=6, y=9),
            dict(id='d_g1', enemy='goblin', x=26, y=8),
            dict(id='d_g2', enemy='goblin', x=13, y=9), dict(id='d_boss', enemy='hollow_king', x=15, y=3)],
    pickups=[dict(id='d_p1', item='potion', x=3, y=8), dict(id='d_p2', item='ether', x=28, y=7)],
    start=dict(x=4, y=19),
    props=[*[dict(id=f'd_t{i}', kind='wall_torch', x=x, y=y) for i, (x, y) in enumerate(
               [(12, 0), (19, 0), (10, 3), (21, 3), (13, 14), (18, 14), (1, 9), (26, 5), (3, 15)])],
           *[dict(id=f'd_pl{i}', kind='cracked_pillar', x=x, y=y) for i, (x, y) in enumerate(
               [(13, 16), (18, 18), (26, 16), (5, 9), (13, 3), (18, 3)])],
           dict(id='d_ob1', kind='oil_barrel', x=19, y=16), dict(id='d_wb1', kind='water_barrel', x=3, y=17),
           dict(id='d_cr1', kind='crate', x=6, y=17), dict(id='d_pk1', kind='powder_keg', x=28, y=10),
           dict(id='d_cr2', kind='crate', x=23, y=7),
           dict(id='d_bz1', kind='brazier', x=12, y=5), dict(id='d_bz2', kind='brazier', x=19, y=5),
           dict(id='d_ch1', kind='chandelier', x=15, y=3)],
    surfaces=[*[dict(x=x, y=y, kind='oil') for (x, y) in [(14, 17), (15, 17), (16, 17), (15, 18), (16, 18), (17, 18), (14, 16)]],
              *[dict(x=x, y=y, kind='oil') for x in range(12, 20) for y in (6,)],
              *[dict(x=x, y=y, kind='web') for (x, y) in [(7, 8), (8, 8), (8, 9), (2, 11), (3, 11)]]])

maps = {}
for m in (valley, dungeon):
    m['width'] = len(m['tiles'][0]); m['height'] = len(m['tiles'])
    assert all(len(r) == m['width'] for r in m['tiles'])
    maps[m['id']] = m

with open('shared/src/maps.generated.ts', 'w') as fh:
    fh.write('// Generated by tools/genmaps.py. Do not edit by hand.\n')
    fh.write("import type { MapDef } from './types.ts';\n\n")
    fh.write('export const MAPS: Record<string, MapDef> = ' + json.dumps(maps, indent=2) + ';\n')
for m in maps.values():
    print(m['id']); print('\n'.join(m['tiles']))
