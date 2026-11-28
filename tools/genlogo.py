"""Draws the Thornvale logo as pixel art and writes it as crisp-edged SVG.

Usage: python3 tools/genlogo.py client/src/assets
Writes thornvale-logo.svg (crest + wordmark) and thornvale-emblem.svg (crest only).
"""
import sys
from pathlib import Path

# Palette taken from client/src/styles.css and client/src/game/textures.ts.
PAL = {
    'K': '#120d1c',  # outline (night)
    'G': '#fff1a8',  # gold highlight
    'g': '#f2d46b',  # gold (--accent)
    'd': '#c9a24a',  # gold shade (--border)
    'b': '#7a5a1e',  # bronze (button.primary)
    'P': '#5b3fbf',  # violet (title text-shadow)
    'p': '#3b2a7f',  # deep violet (title gradient)
    'n': '#1f173a',  # night sky
    'S': '#e8e2f2',  # blade highlight
    's': '#c9c2d9',  # blade
    'z': '#8f86a8',  # blade shade
    'L': '#7fb04a',  # leaf light
    'l': '#4f8a3a',  # leaf
    'v': '#2f5a2a',  # vine / hill dark
    'h': '#3d6e34',  # hill
    'r': '#e0445a',  # bloom
    'R': '#ff8a9a',  # bloom light
    'm': '#ff4df0',  # gem
}

# --- crest: a shield with a sword driven into a vale, wrapped in thorns -----
CREST = [
    "..........KKK..........",
    ".........KGmdK.........",
    "..........KgK..........",
    "..........KdK..........",
    ".KKKKKKKKKKbKKKKKKKKKK.",
    ".KGgggggggKbKgggggggdK.",
    ".KgKKKKKKKKbKKKKKKKKdK.",
    ".KgKnnKKKKKKKKKKKnnKdK.",
    ".KgKnnKGgggggggdKnnKdK.",
    ".KgKnnKKKKSszKKKKnnKdK.",
    ".KgKnGnnnKSszKnnngnKdK.",
    ".KgKGgnnnllvszlnnnnKdK.",
    ".KgKnGnnpKSvvllpnnnKdK.",
    ".KgKnnpppKSszKvppnnKdK.",
    ".KgKLppppKSszKppppLKdK.",
    ".KgKhLLppKSszKppLLhKdK.",
    ".KgKhhhLLKSszKLLhhhKdK.",
    ".KgKhhhhhKSszKhhhhhKdK.",
    ".KgKvhhhhKSszKhhhhvKdK.",
    ".KgKvvhhhhKsKhhhhvvKdK.",
    "..KdKvvhhhhKhhhhvvKdK..",
    "..KddKvvhhhhhhhvvKddK..",
    "...KddKKvvhhhvvKKddK...",
    "....KKddKKvvvKKddKK....",
    "......KKddKKKddKK......",
    "........KKdddKK........",
    "..........KKK..........",
]

# --- wordmark: a chunky 8x10 pixel face, two-pixel strokes -----------------
FONT = {
    'T': ["########", "########", "...##...", "...##...", "...##...", "...##...", "...##...", "...##...", "...##...", "...##..."],
    'H': ["##....##", "##....##", "##....##", "##....##", "########", "########", "##....##", "##....##", "##....##", "##....##"],
    'O': [".######.", "########", "##....##", "##....##", "##....##", "##....##", "##....##", "##....##", "########", ".######."],
    'R': ["#######.", "########", "##....##", "##....##", "########", "#######.", "##..##..", "##...##.", "##....##", "##....##"],
    'N': ["##....##", "###...##", "####..##", "##.##.##", "##.##.##", "##..####", "##...###", "##....##", "##....##", "##....##"],
    'V': ["##....##", "##....##", "##....##", "##....##", "##....##", ".##..##.", ".##..##.", "..####..", "..####..", "...##..."],
    'A': [".######.", "########", "##....##", "##....##", "########", "########", "##....##", "##....##", "##....##", "##....##"],
    'L': ["##......", "##......", "##......", "##......", "##......", "##......", "##......", "##......", "########", "########"],
    'E': ["########", "########", "##......", "##......", "######..", "######..", "##......", "##......", "########", "########"],
}
WORD = "THORNVALE"
GLYPH_W, GLYPH_H, GAP = 8, 10, 2
# Gold banding down the glyph: bright crown, gold body, shaded foot.
BAND = ['G', 'G', 'g', 'g', 'g', 'g', 'g', 'd', 'd', 'd']


class Canvas:
    def __init__(self) -> None:
        self.px: dict[tuple[int, int], str] = {}

    def put(self, x: int, y: int, c: str) -> None:
        self.px[(x, y)] = c

    def put_under(self, x: int, y: int, c: str) -> None:
        self.px.setdefault((x, y), c)

    def blit(self, rows: list[str], ox: int, oy: int) -> None:
        for y, row in enumerate(rows):
            for x, ch in enumerate(row):
                if ch != '.':
                    self.put(ox + x, oy + y, ch)

    def bounds(self) -> tuple[int, int, int, int]:
        xs = [x for x, _ in self.px]
        ys = [y for _, y in self.px]
        return min(xs), min(ys), max(xs), max(ys)

    def svg(self, title: str, margin: int = 1) -> str:
        x0, y0, x1, y1 = self.bounds()
        w, h = x1 - x0 + 1 + 2 * margin, y1 - y0 + 1 + 2 * margin
        # One path per colour, horizontal runs merged, so the file stays small.
        by_col: dict[str, list[str]] = {}
        for y in range(y0, y1 + 1):
            x = x0
            while x <= x1:
                c = self.px.get((x, y))
                if c is None:
                    x += 1
                    continue
                run = 1
                while self.px.get((x + run, y)) == c:
                    run += 1
                by_col.setdefault(c, []).append(f"M{x - x0 + margin} {y - y0 + margin}h{run}v1h-{run}z")
                x += run
        order = list(PAL)
        paths = "\n  ".join(
            f'<path fill="{PAL[c]}" d="{"".join(d)}"/>' for c, d in sorted(by_col.items(), key=lambda kv: order.index(kv[0]))
        )
        return (
            f'<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 {w} {h}" width="{w * 8}" height="{h * 8}" '
            f'shape-rendering="crispEdges" role="img" aria-labelledby="t">\n'
            f'  <title id="t">{title}</title>\n  {paths}\n</svg>\n'
        )


def wordmark(cv: Canvas, ox: int, oy: int) -> int:
    """Draw the word with a dark outline and a two-step violet drop, like the old CSS title. Returns width."""
    mask: set[tuple[int, int]] = set()
    for i, ch in enumerate(WORD):
        gx = ox + i * (GLYPH_W + GAP)
        for y, row in enumerate(FONT[ch]):
            for x, bit in enumerate(row):
                if bit == '#':
                    mask.add((gx + x, oy + y))
                    cv.put(gx + x, oy + y, BAND[y])
    # Highlight the left edge of each stroke a touch, so the strokes read as bevelled.
    for (x, y) in mask:
        if (x - 1, y) not in mask and BAND[y - oy] == 'g':
            cv.put(x, y, 'G')
    # A violet slab extruded straight down from the gold, as the old CSS title's shadow did.
    slab: set[tuple[int, int]] = set()
    for k, c in ((1, 'P'), (2, 'p')):
        for (x, y) in mask:
            p = (x, y + k)
            if p not in mask and p not in slab:
                slab.add(p)
                cv.put(*p, c)
    solid = mask | slab
    for (x, y) in solid:
        for dx in (-1, 0, 1):
            for dy in (-1, 0, 1):
                cv.put_under(x + dx, y + dy, 'K')
    return len(WORD) * (GLYPH_W + GAP) - GAP


def bramble(cv: Canvas, x0: int, x1: int, y: int, mirror: bool) -> None:
    """A thorny vine from x0 to x1 that curls into a rose bud at the outer end."""
    step = -1 if mirror else 1
    xs = list(range(x0, x1 + step, step))
    wave = [0, 0, 0, 1, 1, 1, 1, 0, 0, 0, -1, -1, -1, -1]
    for i, x in enumerate(xs):
        yy = y + wave[i % len(wave)]
        cv.put(x, yy, 'l')
        cv.put(x, yy + 1, 'v')
        cv.put_under(x, yy - 1, 'K')
        cv.put_under(x, yy + 2, 'K')
        if i % 7 == 3 and i < len(xs) - 4:  # thorns alternate up and down, curved back toward the stem
            up = (i // 7) % 2 == 0
            tip = [(0, -1, 'z'), (-step, -2, 'S')] if up else [(0, 2, 'z'), (-step, 3, 'S')]
            for (ax, ay, c) in tip:
                cv.put(x + ax, yy + ay, c)
            for (ax, ay, _) in tip:
                for ddx in (-1, 0, 1):
                    for ddy in (-1, 0, 1):
                        cv.put_under(x + ax + ddx, yy + ay + ddy, 'K')
        if i % 14 == 10 and i < len(xs) - 6:  # a leaf hanging under the stem
            leaf = [(0, 2, 'l'), (step, 2, 'L'), (step, 3, 'l'), (2 * step, 3, 'L'), (2 * step, 4, 'l')]
            for (ax, ay, c) in leaf:
                cv.put(x + ax, yy + ay, c)
            for (ax, ay, _) in leaf:
                for ddx in (-1, 0, 1):
                    for ddy in (-1, 0, 1):
                        cv.put_under(x + ax + ddx, yy + ay + ddy, 'K')
    # curl and a rose bud at the outer end
    end = x1
    curl = [(0, -1), (0, -2), (-step, -3), (-2 * step, -3), (-3 * step, -2), (-3 * step, -1)]
    for (ax, ay) in curl:
        cv.put(end + ax, y + ay, 'l')
    bud = [(-2 * step, -1, 'r'), (-1 * step, -1, 'R'), (-2 * step, 0, 'r'), (-1 * step, 0, 'r')]
    for (ax, ay, c) in bud:
        cv.put(end + ax, y + ay, c)
    for (ax, ay, _) in bud + [(a, b, '') for a, b in curl]:
        for ddx in (-1, 0, 1):
            for ddy in (-1, 0, 1):
                cv.put_under(end + ax + ddx, y + ay + ddy, 'K')


def main() -> None:
    out = Path(sys.argv[1])
    out.mkdir(parents=True, exist_ok=True)

    emb = Canvas()
    emb.blit(CREST, 0, 0)
    (out / 'thornvale-emblem.svg').write_text(emb.svg('Thornvale crest'))

    cv = Canvas()
    word_w = len(WORD) * (GLYPH_W + GAP) - GAP
    crest_w = len(CREST[0])
    cx = (word_w - crest_w) // 2 + 1
    word_y = len(CREST) + 3
    wordmark(cv, 0, word_y)
    vine_y = word_y + GLYPH_H + 7
    mid = word_w // 2
    bramble(cv, mid - 2, -4, vine_y, mirror=True)
    bramble(cv, mid + 2, word_w + 4, vine_y, mirror=False)
    # a gold gem clasp where the two vines meet
    for (ax, ay, c) in ((0, -1, 'G'), (-1, 0, 'g'), (0, 0, 'm'), (1, 0, 'd'), (0, 1, 'd')):
        cv.put(mid + ax, vine_y + ay, c)
    for ax in range(-2, 3):
        for ay in range(-2, 3):
            if abs(ax) + abs(ay) <= 3:
                cv.put_under(mid + ax, vine_y + ay, 'K')
    cv.blit(CREST, cx, 0)
    (out / 'thornvale-logo.svg').write_text(cv.svg('Thornvale'))


if __name__ == '__main__':
    main()
