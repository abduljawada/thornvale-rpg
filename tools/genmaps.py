"""Generates shared/src/maps.generated.ts from simple drawing commands."""
import json, random

W, H = 32, 22

def grid(fill):
    return [[fill] * W for _ in range(H)]

def rect(g, x0, y0, x1, y1, c):
    for y in range(y0, y1 + 1):
        for x in range(x0, x1 + 1):
            g[y][x] = c

def border(g, c):
    for x in range(W):
        g[0][x] = c; g[H - 1][x] = c
    for y in range(H):
        g[y][0] = c; g[y][W - 1] = c

def rows(g):
    return [''.join(r) for r in g]

# ---------- village ----------
v = grid('.')
border(v, 'T')
rect(v, 15, 0, 16, H - 2, ',')
rect(v, 1, 10, W - 2, 11, ',')
for (x0, y0, x1, y1, dx) in [(3, 2, 9, 5, 6), (21, 2, 28, 5, 24), (3, 14, 9, 17, 6), (21, 14, 28, 17, 24)]:
    rect(v, x0, y0, x1, y0, 'R')
    rect(v, x0, y0 + 1, x1, y1, 'H')
    door_y = y1 if y0 < 10 else y0 + 1
    v[door_y][dx] = 'd'
    if y0 < 10:
        rect(v, dx, y1 + 1, dx, 9, ',')
    else:
        rect(v, dx, 12, dx, y0, ',')
        v[y0][dx] = 'R'
rect(v, 11, 15, 13, 18, '~')
v[13][2] = 'W'; v[6][12] = 'W'
random.seed(7)
for _ in range(26):
    x, y = random.randint(1, W - 2), random.randint(1, H - 2)
    if v[y][x] == '.':
        v[y][x] = 'F'
for (x, y) in [(12, 3), (18, 7), (19, 18), (2, 19), (29, 8), (10, 8)]:
    v[y][x] = 'T'
v[20][15] = ','; v[20][16] = ','
village = dict(id='village', name='Thornvale Village', tiles=rows(v),
    doors=[dict(x=15, y=0, to='forest', tx=15, ty=19), dict(x=16, y=0, to='forest', tx=16, ty=19)],
    spawns=[], pickups=[], start=dict(x=15, y=12),
    props=[dict(id='v_wb1', kind='water_barrel', x=13, y=13), dict(id='v_cr1', kind='crate', x=26, y=8)], surfaces=[])
v[0][15] = ','; v[0][16] = ','
village['tiles'] = rows(v)

# ---------- forest ----------
f = grid('.')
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
f[21][15] = ','; f[21][16] = ','
for y in range(H):
    for x in range(W):
        if f[y][x] == '.' and random.random() < 0.05:
            f[y][x] = 'F'
forest = dict(id='forest', name='Whisperwood', tiles=rows(f),
    doors=[dict(x=15, y=21, to='village', tx=15, ty=1), dict(x=16, y=21, to='village', tx=16, ty=1),
           dict(x=26, y=3, to='dungeon', tx=4, ty=19, requiresFlag='quest:main',
                lockedMsg='A cold wind pushes you back. Elder Maren might know what lies inside.')],
    spawns=[dict(id='f_s1', enemy='slime', x=22, y=15), dict(id='f_s2', enemy='slime', x=25, y=18),
            dict(id='f_s3', enemy='slime', x=9, y=18), dict(id='f_w1', enemy='wolf', x=5, y=5),
            dict(id='f_w2', enemy='wolf', x=9, y=3), dict(id='f_g1', enemy='goblin', x=27, y=6),
            dict(id='f_g2', enemy='goblin', x=19, y=6)],
    pickups=[dict(id='f_m1', item='glowshroom', x=3, y=3), dict(id='f_m2', item='glowshroom', x=10, y=7),
             dict(id='f_m3', item='glowshroom', x=27, y=13), dict(id='f_m4', item='glowshroom', x=20, y=19),
             dict(id='f_m5', item='glowshroom', x=8, y=13)],
    start=dict(x=15, y=19),
    props=[dict(id='f_camp', kind='campfire', x=21, y=5), dict(id='f_ob1', kind='oil_barrel', x=23, y=5),
           dict(id='f_cr1', kind='crate', x=18, y=5), dict(id='f_pk1', kind='powder_keg', x=24, y=8),
           dict(id='f_br1', kind='bramble', x=6, y=4), dict(id='f_br2', kind='bramble', x=7, y=4),
           dict(id='f_br3', kind='bramble', x=7, y=5), dict(id='f_br4', kind='bramble', x=7, y=6),
           dict(id='f_br5', kind='bramble', x=4, y=6)],
    surfaces=[dict(x=x, y=y, kind='oil') for (x, y) in [(20, 6), (21, 6), (22, 6), (22, 7), (23, 7)]])

# ---------- dungeon ----------
d = grid('#')
rooms = [(2, 16, 7, 20), (11, 15, 20, 19), (24, 14, 29, 19), (2, 7, 9, 12), (22, 6, 29, 11), (11, 1, 20, 6)]
for r in rooms:
    rect(d, *r, '=')
corridors = [(7, 18, 11, 18), (20, 17, 24, 17), (4, 12, 4, 16), (9, 9, 22, 9), (25, 11, 25, 14), (15, 6, 16, 9)]
for c in corridors:
    rect(d, *c, '=')
d[21][4] = 'E'
dungeon = dict(id='dungeon', name='The Hollow Crypt', tiles=rows(d),
    doors=[dict(x=4, y=21, to='forest', tx=26, ty=4)],
    spawns=[dict(id='d_k1', enemy='skeleton', x=15, y=17), dict(id='d_k2', enemy='skeleton', x=27, y=16),
            dict(id='d_k3', enemy='skeleton', x=6, y=9), dict(id='d_g1', enemy='goblin', x=26, y=8),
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
for m in (village, forest, dungeon):
    m['width'] = W; m['height'] = H
    assert len(m['tiles']) == H and all(len(r) == W for r in m['tiles'])
    maps[m['id']] = m

with open('shared/src/maps.generated.ts', 'w') as fh:
    fh.write('// Generated by tools/genmaps.py. Do not edit by hand.\n')
    fh.write("import type { MapDef } from './types.ts';\n\n")
    fh.write('export const MAPS: Record<string, MapDef> = ' + json.dumps(maps, indent=2) + ';\n')
for m in maps.values():
    print(m['id']); print('\n'.join(m['tiles']))
